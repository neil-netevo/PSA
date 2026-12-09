import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { sendSms } from '../../shared/sms.ts';

function replacePlaceholders(text, vars) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] || '');
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (user && !['admin', 'manager', 'technician', 'billing', 'sales'].includes(user.role)) {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { to: providedTo, message, ticket_id, note_id, client_id, invoice_id, _skip_quiet_hours, bulk, retry_of } = await req.json();
  // Normalise to an array of recipient numbers (string or string[] accepted)
  let to = Array.isArray(providedTo) ? providedTo.filter(Boolean) : providedTo;

  // If no user (service-role / scheduled invoke), derive recipient from the record
  // to prevent open SMS relay to arbitrary numbers.
  if (!user) {
    if (!ticket_id && !client_id) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    let derivedClient = null;
    if (ticket_id) {
      try {
        const t = await base44.asServiceRole.entities.Ticket.get(ticket_id);
        if (t?.client_id) derivedClient = await base44.asServiceRole.entities.Client.get(t.client_id).catch(() => null);
      } catch {}
    }
    if (!derivedClient && client_id) {
      derivedClient = await base44.asServiceRole.entities.Client.get(client_id).catch(() => null);
    }
    const derivedPhone = derivedClient?.mobile || derivedClient?.phone;
    // Keep any requested numbers that belong to this client or its contacts
    // (so a quiet-hours send still reaches every recipient chosen); anything else is dropped.
    const norm = (n: string) => String(n || '').replace(/\D/g, '').replace(/^44/, '0').replace(/^0+/, '');
    const allowed = new Set<string>();
    for (const n of [derivedClient?.mobile, derivedClient?.phone]) if (n) allowed.add(norm(n));
    if (derivedClient?.id) {
      const cs = await base44.asServiceRole.entities.ClientContact.filter({ client_id: derivedClient.id }).catch(() => []);
      for (const c of cs) for (const n of [c?.mobile, c?.phone]) if (n) allowed.add(norm(n));
    }
    allowed.delete('');
    const requested = (Array.isArray(to) ? to : [to]).filter(Boolean).map((x: string) => String(x).trim());
    const kept = requested.filter((x: string) => allowed.has(norm(x)));
    if (kept.length) {
      to = kept;
    } else if (derivedPhone) {
      to = derivedPhone;
    } else {
      return Response.json({ error: 'Could not derive recipient' }, { status: 400 });
    }
  }

  const toList = Array.isArray(to) ? to.filter(Boolean) : [to].filter(Boolean);
  if (toList.length === 0) {
    return Response.json({ success: false, error: "No recipient phone number provided." }, { status: 400 });
  }
  to = toList;

  // Resolve ticket and client data for variable replacement
  let vars = {};
  if (ticket_id) {
    let ticket = null;
    try { ticket = await base44.asServiceRole.entities.Ticket.get(ticket_id); } catch (_) {}
    if (ticket) {
      vars = {
        ticket_number: ticket.ticket_number || ticket.id?.slice(0, 6) || '',
        ticket_ref: ticket.title || '',
        ticket_title: ticket.title || '',
        ticket_url: `${Deno.env.get('APP_URL') || ''}/tickets/${ticket.id}`,
        ticket_status: ticket.status || '',
        ticket_priority: ticket.priority || '',
        ticket_description: ticket.description || '',
        due_date: ticket.due_date ? new Date(ticket.due_date).toLocaleDateString('en-GB') : '',
        // Legacy tickets can hold a numeric id here; don't send that to a customer
        assigned_to: /^\d+$/.test(String(ticket.assigned_to || '').trim()) ? '' : (ticket.assigned_to || ''),
        assignee: /^\d+$/.test(String(ticket.assigned_to || '').trim()) ? '' : (ticket.assigned_to || ''),
        items_left: (ticket.parts && ticket.parts.length > 0)
          ? ticket.parts.map(p => `• ${p.product_name || p.description || p.name || ''}`).join('\n')
          : '',
      };

      if (ticket.client_id) {
        let client = null;
        try { client = await base44.asServiceRole.entities.Client.get(ticket.client_id); } catch (_) {}
        if (client) {
          const clientName = client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim();
          vars.client_name = clientName;
          vars.client_first_name = client.first_name || clientName;
          vars.client_last_name = client.last_name || '';
          vars.client_phone = client.phone || client.mobile || '';
          vars.client_email = client.email || '';
          vars.company_name = clientName;
          vars.contact_name = client.first_name || clientName;
        }
      }

      if (ticket.contact_id) {
        try {
          const contact = await base44.asServiceRole.entities.ClientContact.get(ticket.contact_id);
          const n = `${contact?.first_name || ''} ${contact?.last_name || ''}`.trim();
          if (n) vars.contact_name = n;
        } catch (_) {}
      }

      if (ticket.asset_id) {
        let asset = null;
        try { asset = await base44.asServiceRole.entities.Asset.get(ticket.asset_id); } catch (_) {}
        if (asset) {
          vars.asset_name = asset.name || '';
          vars.asset_type = asset.asset_type || '';
          vars.asset_make = asset.manufacturer || asset.make || '';
          vars.asset_model = asset.model || '';
          vars.asset_model_no = asset.model || '';
          vars.asset_serial = asset.serial_number || '';
        }
      }
    }
  }

  // Resolve invoice data for variable replacement
  if (invoice_id) {
    let invoice = null;
    try { invoice = await base44.asServiceRole.entities.Invoice.get(invoice_id); } catch (_) {}
    if (invoice) {
      vars.invoice_number = invoice.invoice_number || invoice.id?.slice(0, 6) || '';
      vars.invoice_total = invoice.total ? `£${invoice.total.toFixed(2)}` : '';
      vars.invoice_due_date = invoice.due_date ? new Date(invoice.due_date).toLocaleDateString('en-GB') : '';
      vars.amount_outstanding = invoice.total && invoice.amount_paid != null
        ? `£${(invoice.total - invoice.amount_paid).toFixed(2)}` : '';
    }
  }

  // Replace variables in message
  let finalMessage = replacePlaceholders(message, vars);

  // Ensure the ticket reference appears at the start of the SMS for reply matching
  if (vars.ticket_number && !finalMessage.includes(vars.ticket_number)) {
    finalMessage = `Ticket Ref #${vars.ticket_number}: ${finalMessage}`;
  }

  // Quiet hours check — stores the RESOLVED message so placeholders are visible in the queue
  if (!_skip_quiet_hours) {
    const qhSettings = await base44.asServiceRole.entities.AppSetting.filter({ category: "quiet_hours" }).catch(() => []);
    const qhMap = {};
    qhSettings.forEach(s => { qhMap[s.key] = s.value; });
    if (qhMap["quiet_hours_enabled"] === "true") {
      const quietFrom = qhMap["quiet_hours_from"] || "22:00";
      const quietUntil = qhMap["quiet_hours_until"] || "06:00";
      // Use sv-SE locale for reliable ISO-format parsing (en-GB DD/MM is misread as MM/DD)
      const londonStr = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/London', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const nowLondon = new Date(londonStr);
      // Calculate London UTC offset (0 = GMT, 1 = BST)
      const _utcNow = new Date();
      let _offsetHours = parseInt(londonStr.split(' ')[1].split(':')[0], 10) - _utcNow.getUTCHours();
      if (_offsetHours < -12) _offsetHours += 24;
      if (_offsetHours > 12) _offsetHours -= 24;
      const [fromH, fromM] = quietFrom.split(":").map(Number);
      const [untilH, untilM] = quietUntil.split(":").map(Number);
      const nowMins = nowLondon.getHours() * 60 + nowLondon.getMinutes();
      const fromMins = fromH * 60 + fromM;
      const untilMins = untilH * 60 + untilM;
      const isQuiet = fromMins > untilMins
        ? (nowMins >= fromMins || nowMins < untilMins)
        : (nowMins >= fromMins && nowMins < untilMins);
      if (isQuiet) {
        // Load working days from settings
        const workingHours = await base44.asServiceRole.entities.WorkingHours.list().catch(() => []);
        const workingDays = new Set(workingHours.filter(w => w.is_working_day).map(w => w.day_of_week));
        const validDays = workingDays.size > 0 ? workingDays : new Set([1, 2, 3, 4, 5]);
        const sendAfter = new Date(nowLondon);
        // Determine when the current quiet period ends (same-day for post-midnight, next day for pre-midnight)
        if (fromMins > untilMins && nowMins >= fromMins) {
          sendAfter.setDate(sendAfter.getDate() + 1);
        }
        sendAfter.setHours(untilH, untilM, 0, 0);
        while (!validDays.has(sendAfter.getDay())) {
          sendAfter.setDate(sendAfter.getDate() + 1);
        }
        // Convert London time to UTC by subtracting the offset
        sendAfter.setHours(sendAfter.getHours() - _offsetHours);
        await base44.asServiceRole.entities.ScheduledMessage.create({
          channel: "sms",
          send_after: sendAfter.toISOString(),
          status: "pending",
          payload: { to, message: finalMessage, ticket_id, note_id, client_id, invoice_id, bulk, retry_of },
          queued_by: user?.email || 'system'
        });
        // Audit log — queued during quiet hours
        if (ticket_id) {
          try {
            await base44.asServiceRole.entities.AuditLog.create({
              entity_type: "Ticket", entity_id: ticket_id, action: "update",
              changed_by: user?.email || 'system', changed_at: new Date().toISOString(),
              summary: `Queued SMS to ${Array.isArray(to) ? to.join(", ") : to} (quiet hours)`,
            });
          } catch (_) {}
        }
        return Response.json({ success: true, queued: true, send_after: sendAfter.toISOString() });
      }
    }
  }

  // Sent from the business mobile (SMS Gateway) or Twilio — see shared/sms.ts.
  const { provider, results } = await sendSms(toList, finalMessage, { bulk: !!bulk });
  const sids = results.filter((r) => r.ok).map((r) => r.id || '');
  const errors = results.filter((r) => !r.ok).map((r) => `${r.to}: ${r.error}`);

  // Every send, good or bad, goes on the client's Communication log so a failed one can be resent from there.
  const logSms = async (extra: Record<string, unknown>) => {
    try {
      let cid = client_id;
      if (!cid && ticket_id) cid = (await base44.asServiceRole.entities.Ticket.get(ticket_id).catch(() => null))?.client_id;
      if (!cid) return;
      await base44.asServiceRole.entities.ClientCommsLog.create({
        client_id: cid,
        channel: "SMS",
        direction: "Outbound",
        subject: `SMS to ${toList.join(", ")}`,
        body: finalMessage || "",
        recipient: toList.join(", "),
        sent_at: new Date().toISOString(),
        related_entity_type: ticket_id ? "Ticket" : "None",
        related_entity_id: ticket_id || "",
        sent_by: user?.full_name || user?.email || 'system',
        source: "Auto - SMS",
        ...(retry_of ? { retry_of } : {}),
        ...extra,
      });
    } catch (e) {
      console.warn("Failed to log comms:", (e as Error).message);
    }
  };

  if (sids.length === 0) {
    const error = errors.join("; ") || "SMS failed";
    await logSms({ delivery_status: "failed", delivery_error: error.slice(0, 500) });
    return Response.json({ success: false, error });
  }

  // Remember the gateway's message id so delivery / failure reports can update the note.
  if (note_id && sids[0]) {
    await base44.asServiceRole.entities.TicketNote.update(note_id, { sms_message_id: sids[0], sms_provider: provider }).catch(() => {});
  }

  // The business mobile sends it when it next collects texts; delivery reports update this.
  await logSms({ sms_message_id: sids[0] || null, delivery_status: provider === 'phone' ? 'waiting' : 'sent' });
  if (retry_of) {
    await base44.asServiceRole.entities.ClientCommsLog.update(retry_of, { resent_at: new Date().toISOString(), resent_by: user?.full_name || user?.email || 'system' }).catch(() => {});
  }

  // Audit log — SMS sent
  if (ticket_id) {
    try {
      await base44.asServiceRole.entities.AuditLog.create({
        entity_type: "Ticket", entity_id: ticket_id, action: "update",
        changed_by: user?.email || 'system', changed_at: new Date().toISOString(),
        summary: `Sent SMS to ${Array.isArray(to) ? to.join(", ") : to}`,
      });
    } catch (_) {}
  }

  return Response.json({ success: true, provider, waiting_on_phone: provider === 'phone', sid: sids[0], sids, sent_count: sids.length, errors: errors.length ? errors : undefined });
});
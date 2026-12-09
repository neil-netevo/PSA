import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { encodeBase64 } from 'https://deno.land/std@0.208.0/encoding/base64.ts';
import { isSafeFetchUrl } from '../../shared/urlValidation.ts';
import { companyFor, companyFrom } from '../../shared/company.ts';
import { checkQuietHours } from '../../shared/quietHours.ts';
import { inboundAddress } from '../../shared/inboundEmail.ts';

function replacePlaceholders(text, vars) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] || '');
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (user && !['admin', 'manager', 'technician', 'billing', 'sales'].includes(user.role)) {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { to: providedTo, subject, body, ticket_id, client_id, invoice_id, attachment_urls, _skip_quiet_hours, retry_of } = await req.json();

  // Quiet hours (Settings → Quiet Hours): ticket emails written then wait until the quiet time ends.
  // When it's sent later it comes back without a user, so the addresses are checked against the
  // ticket's client again below (the queue can't be used to relay mail).
  if (user || ticket_id || client_id) {
    const qh = await checkQuietHours(base44.asServiceRole, 'email', 'sendTicketEmail', { to: providedTo, subject, body, ticket_id, client_id, invoice_id, attachment_urls }, user?.email || 'system', _skip_quiet_hours);
    if (qh.queued) return Response.json({ success: true, queued: true, send_after: qh.send_after });
  }
  // Normalise to an array of recipient addresses (string or string[] accepted)
  let to = Array.isArray(providedTo) ? providedTo.filter(Boolean) : providedTo;

  // If no user (service-role / scheduled invoke), derive recipient from the record
  // to prevent open email relay to arbitrary addresses.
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
    // Keep any requested addresses that belong to this client or its contacts
    // (so a quiet-hours send still reaches every recipient chosen); anything else is dropped.
    const allowed = new Set<string>();
    if (derivedClient?.email) allowed.add(String(derivedClient.email).trim().toLowerCase());
    if (derivedClient?.id) {
      const cs = await base44.asServiceRole.entities.ClientContact.filter({ client_id: derivedClient.id }).catch(() => []);
      for (const c of cs) if (c?.email) allowed.add(String(c.email).trim().toLowerCase());
    }
    const requested = (Array.isArray(to) ? to : [to]).filter(Boolean).map((x: string) => String(x).trim());
    const kept = requested.filter((x: string) => allowed.has(x.toLowerCase()));
    if (kept.length) {
      to = kept;
    } else if (derivedClient?.email) {
      to = derivedClient.email;
    } else {
      return Response.json({ error: 'Could not derive recipient' }, { status: 400 });
    }
  }

  const toList = Array.isArray(to) ? to.filter(Boolean) : [to].filter(Boolean);
  if (toList.length === 0) {
    return Response.json({ success: false, error: "No recipient email address provided." }, { status: 400 });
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
        ticket_status: ticket.status || '',
        ticket_priority: ticket.priority || '',
        ticket_description: ticket.description || '',
        due_date: ticket.due_date ? new Date(ticket.due_date).toLocaleDateString('en-GB') : '',
        // Legacy tickets can hold a numeric id here; don't send that to a customer
        assigned_to: /^\d+$/.test(String(ticket.assigned_to || '').trim()) ? '' : (ticket.assigned_to || ''),
        assignee: /^\d+$/.test(String(ticket.assigned_to || '').trim()) ? '' : (ticket.assigned_to || ''),
        ticket_url: `${Deno.env.get('APP_URL') || ''}/tickets/${ticket.id}`,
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

  // Replace variables in subject and body
  let finalSubject = replacePlaceholders(subject, vars);
  const finalBody = replacePlaceholders(body, vars);

  // Ensure the ticket reference appears in the subject line for reply matching
  if (vars.ticket_number && !finalSubject.includes(vars.ticket_number)) {
    finalSubject = `Ticket Ref #${vars.ticket_number}: ${finalSubject}`;
  } else if (vars.invoice_number && !finalSubject.includes(vars.invoice_number)) {
    finalSubject = `[Invoice #${vars.invoice_number}] ${finalSubject}`;
  }

  // Quiet hours check — stores the RESOLVED subject/body so placeholders are visible in the queue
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
        // Fall back to Mon-Fri if nothing configured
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
          channel: "email",
          send_after: sendAfter.toISOString(),
          status: "pending",
          payload: { to, subject: finalSubject, body: finalBody, ticket_id, client_id, invoice_id, attachment_urls, retry_of },
          queued_by: user?.email || 'system'
        });
        // Audit log — queued during quiet hours
        if (ticket_id) {
          try {
            await base44.asServiceRole.entities.AuditLog.create({
              entity_type: "Ticket", entity_id: ticket_id, action: "update",
              changed_by: user?.email || 'system', changed_at: new Date().toISOString(),
              summary: `Queued email to ${Array.isArray(to) ? to.join(", ") : to} (quiet hours)`,
            });
          } catch (_) {}
        }
        return Response.json({ success: true, queued: true, send_after: sendAfter.toISOString() });
      }
    }
  }

  const apiKey = Deno.env.get("RESEND_API_KEY");
  const fromEmail = Deno.env.get("RESEND_FROM_EMAIL");

  if (!apiKey || !fromEmail) {
    return Response.json({ success: false, error: "Resend credentials not configured. Add RESEND_API_KEY and RESEND_FROM_EMAIL in Settings → Secrets." });
  }

  // Build attachments array if file URLs provided
  let attachments = [];
  if (attachment_urls?.length) {
    for (const url of attachment_urls) {
      if (!isSafeFetchUrl(url)) continue;
      const fileName = url.split("/").pop()?.split("?")[0] || "attachment";
      const fileRes = await fetch(url);
      if (fileRes.ok) {
        const buffer = await fileRes.arrayBuffer();
        const base64 = encodeBase64(new Uint8Array(buffer));
        attachments.push({ filename: fileName, content: base64 });
      }
    }
  }

  const emailPayload = {
    from: companyFrom(await companyFor(base44)),
    to: toList,
    subject: finalSubject || (vars.ticket_number ? `[Ticket #${vars.ticket_number}] Update` : "Ticket Update"),
    text: finalBody,
    // Replies come back to the PSA inbox, where the ticket number in the subject files them on the ticket
    ...(ticket_id ? { reply_to: inboundAddress() } : {}),
  };
  if (attachments.length > 0) emailPayload.attachments = attachments;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
    // Ticket emails are never held back by the same-person spacing (server/lib/emailguard.ts).
    body: JSON.stringify({ ...(emailPayload), headers: { ...((emailPayload).headers || {}), 'X-PSA-Urgent': '1' } })
  });

  // Every send, good or bad, goes on the client's Communication log so a failed one can be resent from there.
  const logEmail = async (extra: Record<string, unknown>) => {
    try {
      let cid = client_id;
      if (!cid && ticket_id) cid = (await base44.asServiceRole.entities.Ticket.get(ticket_id).catch(() => null))?.client_id;
      if (!cid) return null;
      return await base44.asServiceRole.entities.ClientCommsLog.create({
        client_id: cid,
        channel: "Email",
        direction: "Outbound",
        subject: finalSubject,
        body: finalBody || "",
        recipient: toList.join(", "),
        ...(attachment_urls?.length ? { attachment_urls } : {}),
        sent_at: new Date().toISOString(),
        related_entity_type: ticket_id ? "Ticket" : "None",
        related_entity_id: ticket_id || "",
        sent_by: user?.full_name || user?.email || "system",
        source: "Auto - Email",
        ...(retry_of ? { retry_of } : {}),
        ...extra,
      });
    } catch (e) {
      console.warn("Failed to log comms:", (e as Error).message);
      return null;
    }
  };

  if (!res.ok) {
    const raw = await res.text();
    let msg = raw;
    try { const j = JSON.parse(raw); msg = j.message || j.error || raw; } catch { /* plain text */ }
    await logEmail({ delivery_status: "failed", delivery_error: String(msg).slice(0, 500) });
    return Response.json({ success: false, error: msg });
  }

  const data = await res.json();
  await logEmail({ delivery_status: "sent", email_message_id: data?.id || null, delivered_at: new Date().toISOString() });
  if (retry_of) {
    await base44.asServiceRole.entities.ClientCommsLog.update(retry_of, { resent_at: new Date().toISOString(), resent_by: user?.full_name || user?.email || "system" }).catch(() => {});
  }

  // Audit log — email sent
  if (ticket_id) {
    try {
      await base44.asServiceRole.entities.AuditLog.create({
        entity_type: "Ticket", entity_id: ticket_id, action: "update",
        changed_by: user?.email || 'system', changed_at: new Date().toISOString(),
        summary: `Sent email to ${Array.isArray(to) ? to.join(", ") : to}`,
      });
    } catch (_) {}
  }

  return Response.json({ success: true, id: data.id });
});
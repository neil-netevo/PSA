import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

function replacePlaceholders(text, vars) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] || '');
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { to, subject, body, ticket_id, client_id, invoice_id, attachment_urls, _skip_quiet_hours } = await req.json();

  if (!to || !to.trim()) {
    return Response.json({ success: false, error: "No recipient email address provided." }, { status: 400 });
  }

  // Quiet hours check
  if (!_skip_quiet_hours) {
    const qhSettings = await base44.asServiceRole.entities.AppSetting.filter({ category: "quiet_hours" }).catch(() => []);
    const qhMap = {};
    qhSettings.forEach(s => { qhMap[s.key] = s.value; });
    if (qhMap["quiet_hours_enabled"] === "true") {
      const quietFrom = qhMap["quiet_hours_from"] || "22:00";
      const quietUntil = qhMap["quiet_hours_until"] || "06:00";
      const nowLondon = new Date(new Date().toLocaleString("en-GB", { timeZone: "Europe/London" }));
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
        sendAfter.setDate(sendAfter.getDate() + 1);
        sendAfter.setHours(untilH, untilM, 0, 0);
        while (!validDays.has(sendAfter.getDay())) {
          sendAfter.setDate(sendAfter.getDate() + 1);
        }
        await base44.asServiceRole.entities.ScheduledMessage.create({
          channel: "email",
          send_after: sendAfter.toISOString(),
          status: "pending",
          payload: { to, subject, body, ticket_id, client_id, invoice_id, attachment_urls },
          queued_by: user.email
        });
        return Response.json({ success: true, queued: true, send_after: sendAfter.toISOString() });
      }
    }
  }

  // Resolve ticket and client data for variable replacement
  let vars = {};
  if (ticket_id) {
    const tickets = await base44.asServiceRole.entities.Ticket.filter({ id: ticket_id });
    const ticket = tickets[0];
    if (ticket) {
      vars = {
        ticket_number: ticket.ticket_number || ticket.id?.slice(0, 6) || '',
        ticket_ref: ticket.title || vars.ticket_number,
        ticket_title: ticket.title || '',
        ticket_status: ticket.status || '',
        ticket_priority: ticket.priority || '',
        ticket_description: ticket.description || '',
        due_date: ticket.due_date ? new Date(ticket.due_date).toLocaleDateString('en-GB') : '',
        assigned_to: ticket.assigned_to || '',
        ticket_url: `https://app.base44.com/tickets/${ticket.id}`,
        items_left: (ticket.parts && ticket.parts.length > 0)
          ? ticket.parts.map(p => `• ${p.product_name || p.description || p.name || ''}`).join('\n')
          : '',
      };

      if (ticket.client_id) {
        const clients = await base44.asServiceRole.entities.Client.filter({ id: ticket.client_id });
        const client = clients[0];
        if (client) {
          const clientName = client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim();
          vars.client_name = clientName;
          vars.client_first_name = client.first_name || clientName;
          vars.client_last_name = client.last_name || '';
          vars.client_phone = client.phone || client.mobile || '';
          vars.client_email = client.email || '';

          if (ticket.asset_id) {
            const assets = await base44.asServiceRole.entities.Asset.filter({ id: ticket.asset_id });
            const asset = assets[0];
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
    }
  }

  // Resolve invoice data for variable replacement
  if (invoice_id) {
    const invoices = await base44.asServiceRole.entities.Invoice.filter({ id: invoice_id });
    const invoice = invoices[0];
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

  // Ensure the reference number appears in the subject line
  if (vars.ticket_number && !finalSubject.includes(vars.ticket_number)) {
    finalSubject = `[Ticket #${vars.ticket_number}] ${finalSubject}`;
  } else if (vars.invoice_number && !finalSubject.includes(vars.invoice_number)) {
    finalSubject = `[Invoice #${vars.invoice_number}] ${finalSubject}`;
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
      const fileName = url.split("/").pop()?.split("?")[0] || "attachment";
      const fileRes = await fetch(url);
      if (fileRes.ok) {
        const buffer = await fileRes.arrayBuffer();
        const base64 = btoa(String.fromCharCode(...new Uint8Array(buffer)));
        attachments.push({ filename: fileName, content: base64 });
      }
    }
  }

  const emailPayload = {
    from: fromEmail,
    to: [to],
    subject: finalSubject || (vars.ticket_number ? `[Ticket #${vars.ticket_number}] Update` : "Ticket Update"),
    text: finalBody,
  };
  if (attachments.length > 0) emailPayload.attachments = attachments;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(emailPayload)
  });

  if (!res.ok) {
    const err = await res.text();
    return Response.json({ success: false, error: err });
  }

  const data = await res.json();

  // Auto-log to ClientCommsLog if client_id provided
  if (client_id) {
    const resolvedClientId = client_id;
    // If ticket_id but no client_id, try to resolve from ticket
    try {
      await base44.asServiceRole.entities.ClientCommsLog.create({
        client_id: resolvedClientId,
        channel: "Email",
        direction: "Outbound",
        subject: finalSubject,
        body: finalBody || "",
        sent_at: new Date().toISOString(),
        related_entity_type: ticket_id ? "Ticket" : "None",
        related_entity_id: ticket_id || "",
        sent_by: user.full_name || user.email,
        source: "Auto - Email",
      });
    } catch (e) {
      console.warn("Failed to log comms:", e.message);
    }
  } else if (ticket_id) {
    // Resolve client_id from ticket
    try {
      const tickets = await base44.asServiceRole.entities.Ticket.filter({ id: ticket_id });
      const cid = tickets[0]?.client_id;
      if (cid) {
        await base44.asServiceRole.entities.ClientCommsLog.create({
          client_id: cid,
          channel: "Email",
          direction: "Outbound",
          subject: finalSubject,
          body: finalBody || "",
          sent_at: new Date().toISOString(),
          related_entity_type: "Ticket",
          related_entity_id: ticket_id,
          sent_by: user.full_name || user.email,
          source: "Auto - Email",
        });
      }
    } catch (e) {
      console.warn("Failed to log comms:", e.message);
    }
  }

  return Response.json({ success: true, id: data.id });
});
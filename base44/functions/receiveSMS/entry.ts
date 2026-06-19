import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Twilio webhook for inbound SMS replies.
// Configure in Twilio console: Phone Numbers → Active Numbers → Messaging → Webhook URL
// URL: https://<your-app>.base44.app/api/functions/receiveSMS

async function getOrCreateUnknownClient(base44) {
  const existing = await base44.asServiceRole.entities.Client.filter({ company_name: 'Unknown Client' });
  if (existing.length > 0) return existing[0];
  return await base44.asServiceRole.entities.Client.create({
    company_name: 'Unknown Client',
    client_type: 'Retail',
    status: 'Active',
    notes: 'Auto-created placeholder for unmatched inbound messages.',
  });
}

// Log an inbound SMS that couldn't be matched to a ticket.
// Try to match a client by phone number; otherwise associate to "Unknown Client".
async function logUnmatchedSMS(base44, from, body, fromNormalized) {
  try {
    const possible = [`0${fromNormalized}`, `+44${fromNormalized}`, `44${fromNormalized}`, fromNormalized];
    const allClients = await base44.asServiceRole.entities.Client.list();
    const norm = (p) => {
      if (!p) return "";
      let d = String(p).replace(/\D/g, "");
      if (d.startsWith("44") && d.length >= 12) d = d.slice(2);
      if (d.startsWith("0") && d.length === 11) d = d.slice(1);
      return d;
    };
    let client = allClients.find(c => possible.includes(c.phone) || possible.includes(c.mobile)
      || norm(c.phone) === fromNormalized || norm(c.mobile) === fromNormalized);

    let source = "Auto - SMS";
    if (!client) {
      client = await getOrCreateUnknownClient(base44);
      source = "Auto - SMS (unmatched)";
    }

    await base44.asServiceRole.entities.ClientCommsLog.create({
      client_id: client.id,
      channel: "SMS",
      direction: "Inbound",
      subject: `Inbound SMS from ${from}`,
      body: body,
      sent_at: new Date().toISOString(),
      related_entity_type: "None",
      contact_name: from,
      source,
    });

    const users = await base44.asServiceRole.entities.User.list();
    await Promise.all(users.map(u =>
      base44.asServiceRole.entities.Notification.create({
        user_email: u.email,
        type: "inbound_sms",
        title: client.company_name === 'Unknown Client' ? `New SMS from Unknown ${from}` : `New SMS from ${client.company_name}`,
        message: body.substring(0, 100) + (body.length > 100 ? "..." : ""),
        link: `/clients/${client.id}`,
        is_read: false,
      }).catch(() => {})
    )).catch(() => {});

    console.log(`[receiveSMS] Unmatched SMS from ${from} logged to client ${client.id} (${client.company_name}).`);
  } catch (e) {
    console.warn("[receiveSMS] Failed to log unmatched SMS:", e.message);
  }
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let from, body;

  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    from = formData.get("From");
    body = formData.get("Body");
  } else {
    const json = await req.json();
    from = json.From;
    body = json.Body;
  }

  const twimlOk = new Response("<?xml version='1.0' encoding='UTF-8'?><Response></Response>", {
    headers: { "Content-Type": "text/xml" }
  });

  if (!from || !body) {
    return twimlOk;
  }

  // Normalise to bare digits without leading 0 or 44
  const normalizePhone = (p) => {
    if (!p) return "";
    let digits = String(p).replace(/\D/g, "");
    if (digits.startsWith("44") && digits.length >= 12) digits = digits.slice(2);
    if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
    return digits;
  };

  const fromNormalized = normalizePhone(from);
  console.log(`[receiveSMS] from=${from} normalized=${fromNormalized} body="${body}"`);

  // Build all possible stored formats for this number and query each
  const possibleFormats = [
    `0${fromNormalized}`,     // 07484838679
    `+44${fromNormalized}`,   // +447484838679
    `44${fromNormalized}`,    // 447484838679
    fromNormalized,            // 7484838679
  ];

  const noteResults = await Promise.all(
    possibleFormats.map(fmt =>
      base44.asServiceRole.entities.TicketNote.filter({ recipient_address: fmt }, "-created_date", 50).catch(() => [])
    )
  );

  const seen = new Set();
  const recentNotes = noteResults.flat().filter(n => {
    if (seen.has(n.id)) return false;
    seen.add(n.id);
    return true;
  });

  console.log(`[receiveSMS] found ${recentNotes.length} notes for this number`);

  const matchedNote = recentNotes.find(n => n.send_status !== "received");

  if (!matchedNote) {
    console.log(`[receiveSMS] No outbound note found for ${from} — trying client phone match / Unknown Client.`);
    await logUnmatchedSMS(base44, from, body, fromNormalized);
    return twimlOk;
  }

  console.log(`[receiveSMS] Matched to ticket ${matchedNote.ticket_id} via note ${matchedNote.id}`);

  // Dedup guard: check if we already received this exact message from this number in the last 60 seconds
  const recentReceived = await base44.asServiceRole.entities.TicketNote.filter({
    ticket_id: matchedNote.ticket_id,
    send_status: "received",
  }, "-created_date", 5).catch(() => []);
  const isDuplicate = recentReceived.some(n => {
    const age = Date.now() - new Date(n.created_date).getTime();
    return n.content === body && n.recipient_address === from && age < 60000;
  });
  if (isDuplicate) {
    console.log(`[receiveSMS] Duplicate webhook detected for ${from} — skipping.`);
    return twimlOk;
  }

  // Create inbound SMS note on the matched ticket
  await base44.asServiceRole.entities.TicketNote.create({
    ticket_id: matchedNote.ticket_id,
    content: body,
    note_type: "sms",
    is_public: true,
    author_name: `${from} (Customer Reply)`,
    recipient_name: from,
    recipient_address: from,
    send_status: "received",
  });

  // Fetch the ticket
  const ticket = await base44.asServiceRole.entities.Ticket.get(matchedNote.ticket_id).catch(() => null);

  // Check for APPROVED keyword
  const isApproval = body.trim().toUpperCase().includes("APPROVED");
  if (isApproval && ticket) {
    await base44.asServiceRole.entities.Ticket.update(ticket.id, {
      parts_approval_received: true,
    });
    console.log(`[receiveSMS] Ticket ${ticket.id} parts approved via SMS from ${from}`);
  }

  // Auto-log to ClientCommsLog
  try {
    const cid = ticket?.client_id;
    if (cid) {
      await base44.asServiceRole.entities.ClientCommsLog.create({
        client_id: cid,
        channel: "SMS",
        direction: "Inbound",
        subject: isApproval ? `APPROVAL received via SMS from ${from}` : `Inbound SMS from ${from}`,
        body: body,
        sent_at: new Date().toISOString(),
        related_entity_type: "Ticket",
        related_entity_id: matchedNote.ticket_id,
        contact_name: from,
        source: "Auto - SMS",
      });
    }
  } catch (e) {
    console.warn("[receiveSMS] Failed to log inbound SMS comms:", e.message);
  }

  // Create notifications for all users
  try {
    const users = await base44.asServiceRole.entities.User.list();
    const ticketInfo = ticket?.ticket_number ? `#${ticket.ticket_number}` : "";
    const title = isApproval
      ? `✅ Parts APPROVED ${ticketInfo} from ${from}`
      : `New SMS ${ticketInfo} from ${from}`;
    const message = body.substring(0, 100) + (body.length > 100 ? "..." : "");

    await Promise.all(users.map(async u => {
      // Dedup: always update existing notification for this ticket+user (acknowledged or not)
      const existing = await base44.asServiceRole.entities.Notification.filter({
        user_email: u.email,
        type: "inbound_sms",
        link: `/tickets/${matchedNote.ticket_id}`,
      }, '-created_date', 1).catch(() => []);

      if (existing.length > 0) {
        return base44.asServiceRole.entities.Notification.update(existing[0].id, {
          title, message, is_read: false, acknowledged_by: null,
        }).catch(() => {});
      }

      return base44.asServiceRole.entities.Notification.create({
        user_email: u.email,
        type: "inbound_sms",
        title,
        message,
        link: `/tickets/${matchedNote.ticket_id}`,
        is_read: false,
      }).catch(() => {});
    })).catch(() => {});
  } catch (e) {
    console.warn("[receiveSMS] Failed to create notifications:", e.message);
  }

  console.log(`[receiveSMS] Inbound SMS from ${from} logged on ticket ${matchedNote.ticket_id}${isApproval ? " — APPROVED" : ""}`);

  return twimlOk;
});
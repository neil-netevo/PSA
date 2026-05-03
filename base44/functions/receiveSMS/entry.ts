import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Twilio webhook for inbound SMS replies.
// Configure in Twilio console: Phone Numbers → Active Numbers → Messaging → Webhook URL
// URL: https://<your-app>.base44.app/api/functions/receiveSMS

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let from, body;

  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    from = formData.get("From");
    body = formData.get("Body");
  } else {
    // JSON fallback (for testing)
    const json = await req.json();
    from = json.From;
    body = json.Body;
  }

  if (!from || !body) {
    return new Response("<?xml version='1.0' encoding='UTF-8'?><Response></Response>", {
      headers: { "Content-Type": "text/xml" }
    });
  }

  const normalizePhone = (p) => p ? p.replace(/\s+/g, "").replace(/^0/, "+44") : "";
  const fromNormalized = normalizePhone(from);

  // Find the most recent outbound SMS note sent to this phone number
  const recentNotes = await base44.asServiceRole.entities.TicketNote.filter(
    { note_type: "sms" },
    "-created_date",
    100
  );

  const matchedNote = recentNotes.find(n => {
    const addr = normalizePhone(n.recipient_address);
    return addr && addr === fromNormalized && n.send_status !== "received";
  });

  if (!matchedNote) {
    console.log(`Incoming SMS from ${from} could not be matched to a ticket.`);
    return new Response("<?xml version='1.0' encoding='UTF-8'?><Response></Response>", {
      headers: { "Content-Type": "text/xml" }
    });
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

  // Fetch the ticket for further processing
  const tickets = await base44.asServiceRole.entities.Ticket.filter({ id: matchedNote.ticket_id });
  const ticket = tickets[0] || null;

  // Check if SMS body contains APPROVED (case-insensitive) and update ticket status
  const isApproval = body.trim().toUpperCase().includes("APPROVED");
  if (isApproval && ticket) {
    await base44.asServiceRole.entities.Ticket.update(ticket.id, {
      status: "Approved",
      parts_approval_received: true,
    });
    console.log(`Ticket ${ticket.id} approved via inbound SMS from ${from}`);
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
    console.warn("Failed to log inbound SMS comms:", e.message);
  }

  // Create notification for all users
  try {
    const users = await base44.asServiceRole.entities.User.list();
    const ticketInfo = ticket?.ticket_number ? `#${ticket.ticket_number}` : "";
    const title = isApproval
      ? `✅ Parts APPROVED ${ticketInfo} from ${from}`
      : `New SMS ${ticketInfo} from ${from}`;
    const message = body.substring(0, 100) + (body.length > 100 ? "..." : "");

    await Promise.all(users.map(user =>
      base44.asServiceRole.entities.Notification.create({
        user_email: user.email,
        type: "inbound_sms",
        title: title,
        message: message,
        link: `/tickets/${matchedNote.ticket_id}`,
        is_read: false,
      })
    )).catch(() => {});
  } catch (e) {
    console.warn("Failed to create notifications:", e.message);
  }

  console.log(`Inbound SMS from ${from} logged on ticket ${matchedNote.ticket_id}${isApproval ? " — APPROVED" : ""}`);

  return new Response("<?xml version='1.0' encoding='UTF-8'?><Response></Response>", {
    headers: { "Content-Type": "text/xml" }
  });
});
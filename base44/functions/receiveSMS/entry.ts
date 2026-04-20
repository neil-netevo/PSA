import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// This endpoint is called by Twilio as a webhook when an SMS reply is received.
// Configure it in Twilio console: Phone Numbers → Active Numbers → Messaging → A message comes in → Webhook URL
// URL: https://your-app-id.base44.app/api/functions/receiveSMS

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  const formData = await req.formData();
  const from = formData.get("From");
  const body = formData.get("Body");
  const inReplyToSid = formData.get("OriginalRepliedMessageSid") || null;

  if (!from || !body) {
    return new Response("<?xml version='1.0' encoding='UTF-8'?><Response></Response>", {
      headers: { "Content-Type": "text/xml" }
    });
  }

  // Normalize phone number for matching
  const normalizePhone = (p) => p ? p.replace(/\s+/g, "").replace(/^0/, "+44") : "";
  const fromNormalized = normalizePhone(from);

  // Try to find the most recent ticket linked to this phone number
  // by looking for the most recent outbound SMS note to/from that number
  let ticketId = null;

  const recentNotes = await base44.asServiceRole.entities.TicketNote.filter(
    { note_type: "sms" },
    "-created_date",
    50
  );

  // Find a note that was sent to this phone number
  const matchedNote = recentNotes.find(n => {
    const addr = normalizePhone(n.recipient_address);
    return addr && addr === fromNormalized;
  });

  if (matchedNote) {
    ticketId = matchedNote.ticket_id;
  }

  if (!ticketId) {
    // Could not match to a ticket — still log it
    console.log(`Incoming SMS from ${from} could not be matched to a ticket.`);
    return new Response("<?xml version='1.0' encoding='UTF-8'?><Response></Response>", {
      headers: { "Content-Type": "text/xml" }
    });
  }

  // Fetch ticket for context
  const tickets = await base44.asServiceRole.entities.Ticket.filter({ id: ticketId });
  const ticket = tickets[0];

  // Create an inbound SMS note on the ticket
  await base44.asServiceRole.entities.TicketNote.create({
    ticket_id: ticketId,
    content: body,
    note_type: "sms",
    is_public: true,
    author_name: `${from} (Customer Reply)`,
    recipient_name: from,
    recipient_address: from,
    send_status: "received",
  });

  // Respond with empty TwiML (no auto-reply)
  return new Response("<?xml version='1.0' encoding='UTF-8'?><Response></Response>", {
    headers: { "Content-Type": "text/xml" }
  });
});
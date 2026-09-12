import { base44 } from "@/api/base44Client";

/**
 * Log an outbound phone call to the ClientCommsLog.
 * If ticketId is provided, also creates a TicketNote so it appears in
 * the ticket's Communications & Notes section.
 *
 * @param {string} clientId
 * @param {string} phone  - the number being called
 * @param {string} [contactName] - optional name of the person being called
 * @param {string} [ticketId] - optional ticket to log the call against
 */
export async function logOutboundCall(clientId, phone, contactName, ticketId) {
  if (!clientId || !phone) return;
  try {
    // Get user name upfront to pass to backend (avoids auth.me() in backend function)
    const user = await base44.auth.me().catch(() => null);
    const sentBy = user?.full_name || user?.email || "Unknown";

    // Log to ClientCommsLog (always)
    await base44.functions.invoke("incomingCall", {
      action: "outbound",
      client_id: clientId,
      phone,
      contact_name: contactName || phone,
      sent_by: sentBy,
    });

    // If called from within a ticket, also log to TicketNotes
    if (ticketId) {
      const user = await base44.auth.me().catch(() => null);
      await base44.entities.TicketNote.create({
        ticket_id: ticketId,
        content: `Outbound call to ${contactName || phone} (${phone})`,
        note_type: "call",
        is_public: false,
        author_name: user?.full_name || user?.email || "Unknown",
        send_status: "sent",
        recipient_name: contactName || phone,
        recipient_address: phone,
      });
    }
  } catch (e) {
    console.warn("logOutboundCall failed:", e.message);
  }
}
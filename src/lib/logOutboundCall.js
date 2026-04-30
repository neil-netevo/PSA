import { base44 } from "@/api/base44Client";

/**
 * Log an outbound phone call to the ClientCommsLog.
 * Call this whenever a tel: link is clicked and the client is known.
 *
 * @param {string} clientId
 * @param {string} phone  - the number being called
 * @param {string} [contactName] - optional name of the person being called
 */
export async function logOutboundCall(clientId, phone, contactName) {
  if (!clientId || !phone) return;
  try {
    await base44.functions.invoke("incomingCall", {
      action: "outbound",
      client_id: clientId,
      phone,
      contact_name: contactName || phone,
    });
  } catch (e) {
    console.warn("logOutboundCall failed:", e.message);
  }
}
// Standard chat replies (CannedReply entity): placeholders and the starter set.

export const REPLY_PLACEHOLDERS = [
  { var: "{{client_first_name}}", desc: "Client's first name (falls back to the signed-in user on the PC)" },
  { var: "{{client_name}}", desc: "Client / company name" },
  { var: "{{user_name}}", desc: "Signed-in user on the PC (from NetLock)" },
  { var: "{{device_name}}", desc: "Device name" },
  { var: "{{technician_name}}", desc: "Your full name" },
  { var: "{{technician_first_name}}", desc: "Your first name" },
  { var: "{{company_name}}", desc: "Your company name" },
];

const GENERIC_USERS = /^(owner|user|admin|administrator|pc|guest)$/i;

/** Context for a chat request and the current staff member. */
export function replyContext({ request, user, companyName }) {
  const winUser = request?.username && !GENERIC_USERS.test(request.username) ? request.username : "";
  const tech = user?.full_name || user?.email?.split("@")[0] || "";
  return {
    client_first_name: request?.client_first_name || winUser || "there",
    client_name: request?.client_name || request?.tenant_name || "",
    user_name: request?.username || "",
    device_name: request?.device_name || "your PC",
    technician_name: tech,
    technician_first_name: tech.split(" ")[0],
    company_name: companyName || "Netevo",
  };
}

export function fillReply(body, ctx) {
  return String(body || "").replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (ctx && ctx[k] != null && ctx[k] !== "" ? ctx[k] : m));
}

export const STARTER_REPLIES = [
  { category: "Greeting", title: "Hello", sort_order: 10, body: "Hi {{client_first_name}}, this is {{technician_first_name}} from {{company_name}}. How can I help today?" },
  { category: "Greeting", title: "Looking now", sort_order: 20, body: "Thanks {{client_first_name}}, I'm taking a look at {{device_name}} now. Bear with me a moment." },
  { category: "Remote", title: "Ask to connect", sort_order: 30, body: "Is it OK if I connect to your screen to have a look? You'll see a prompt pop up. Just click Allow." },
  { category: "Remote", title: "Save your work", sort_order: 40, body: "Before I start, please save anything you're working on. I may need to restart {{device_name}}." },
  { category: "Remote", title: "Restarting", sort_order: 50, body: "I'm restarting {{device_name}} now. It should be back in a couple of minutes and I'll check in again." },
  { category: "Follow-up", title: "Ticket raised", sort_order: 60, body: "I've logged this as a ticket so we can keep track. We'll be in touch with an update shortly." },
  { category: "Follow-up", title: "Call you", sort_order: 70, body: "It'll be quicker to talk this through. What's the best number to call you on?" },
  { category: "Closing", title: "Anything else?", sort_order: 80, body: "That should be sorted now. Is there anything else I can help with, {{client_first_name}}?" },
  { category: "Closing", title: "Goodbye", sort_order: 90, body: "Thanks {{client_first_name}}, have a great day. Just click the tray icon again if you need us. {{technician_first_name}}, {{company_name}}" },
];

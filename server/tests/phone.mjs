// End-to-end check of the business-mobile integration against a mock SMS Gateway.
// Needs the server started with SMS_GATEWAY_URL pointing at the mock (see README).
import { createClient } from "@base44/sdk";
import crypto from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:3999";
const SECRET = process.env.HOOK_SECRET || "hooksecret";
const SIGNKEY = process.env.SIGN_KEY || "signkey123";
const b = createClient({ appId: "clickit-support", serverUrl: BASE, appBaseUrl: BASE, requiresAuth: false });
const { access_token } = await (await fetch(`${BASE}/api/apps/clickit-support/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: process.env.EMAIL, password: process.env.PASSWORD }) })).json();
b.auth.setToken(access_token, false);
let fails = 0;
const check = (name, ok, extra = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  " + extra : ""}`); if (!ok) fails++; };
const fn = async (name, args) => (await b.functions.invoke(name, args)).data;
const signed = async (event, payload, { sign = true, secret = null } = {}) => {
  const raw = JSON.stringify({ deviceId: "dev1", event, id: crypto.randomUUID(), payload, webhookId: "wh" });
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = crypto.createHmac("sha256", SIGNKEY).update(raw + ts).digest("hex");
  const headers = { "content-type": "application/json", ...(sign ? { "x-signature": sig, "x-timestamp": ts } : {}) };
  const r = await fetch(`${BASE}/functions/receiveSMS${secret ? `?secret=${secret}` : ""}`, { method: "POST", headers, body: raw });
  return r.status;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const st = await fn("phoneGateway", { action: "status" });
check("status: phone configured", st.phone_configured && st.sms_provider === "phone");
check("status: device online", !!st.device, JSON.stringify(st.device));
check("status: dial configured", st.dial_configured);
const reg = await fn("phoneGateway", { action: "register_webhooks" });
check("register webhooks", reg.ok, JSON.stringify(reg.results?.map((r) => r.event)));
const reg2 = await fn("phoneGateway", { action: "register_webhooks" });
const st2 = await fn("phoneGateway", { action: "status" });
check("re-register does not duplicate", reg2.ok && st2.webhooks.length === 4, `${st2.webhooks.length} hooks`);
const t = await fn("phoneGateway", { action: "test_sms", to: "07700 900123" });
check("test sms via phone", t.ok && t.provider === "phone" && t.to === "+447700900123", JSON.stringify(t));

const client = await b.entities.Client.create({ first_name: "Pat", last_name: "Phone", mobile: "07700 900456", email: "pat@example.com" });
const ticket = await b.entities.Ticket.create({ title: "Phone test", client_id: client.id, status: "Open", ticket_number: "4321" });
const note = await b.entities.TicketNote.create({ ticket_id: ticket.id, content: "Your laptop is ready", note_type: "sms" });
const s1 = await fn("sendTicketSMS", { to: "07700900456", message: "Your laptop is ready", ticket_id: ticket.id, note_id: note.id });
check("ticket sms sent via phone", s1.success && s1.provider === "phone", JSON.stringify(s1));
const n1 = await b.entities.TicketNote.get(note.id);
check("note has gateway id", n1.sms_message_id === s1.sid, n1.sms_message_id);

check("unsigned, no secret rejected", (await signed("sms:delivered", { messageId: s1.sid }, { sign: false })) === 401);
check("signed delivered accepted", (await signed("sms:delivered", { messageId: s1.sid, recipient: "+447700900456" })) === 200);
check("note marked delivered", (await b.entities.TicketNote.get(note.id)).send_status === "delivered");
check("secret-only accepted", (await signed("sms:failed", { messageId: s1.sid, recipient: "+447700900456", reason: "No signal" }, { sign: false, secret: SECRET })) === 200);
const n3 = await b.entities.TicketNote.get(note.id);
check("note marked failed with reason", n3.send_status === "failed" && /No signal/.test(n3.send_error || ""), n3.send_error);

check("inbound text accepted", (await signed("sms:received", { messageId: "in1", message: "Thanks, ref #4321 - can I collect at 5?", sender: "+447700900456", recipient: null, simNumber: 1, receivedAt: new Date().toISOString() })) === 200);
const notes = await b.entities.TicketNote.filter({ ticket_id: ticket.id, send_status: "received" });
check("inbound text on ticket", notes.some((x) => /collect at 5/.test(x.content)), `${notes.length} received notes`);
check("inbound text without ref accepted", (await signed("sms:received", { messageId: "in2", message: "Hello are you open today?", sender: "+447700900456" })) === 200);
await sleep(300);
const log = await b.entities.ClientCommsLog.filter({ client_id: client.id, channel: "SMS", direction: "Inbound" });
check("inbound texts logged against client", log.length >= 2, `${log.length}`);

const call = (ev, num) => fetch(`${BASE}/functions/incomingCall?secret=${SECRET}&action=phone&event=${ev}&number=${encodeURIComponent(num)}`).then((r) => r.status);
check("call ringing", (await call("ringing", "+447700900456")) === 200);
const q = await b.entities.CLIQueue.filter({ status: "pending" });
check("pop-up queued", q.some((x) => x.from.includes("7700900456")), JSON.stringify(q.map((x) => x.from)));
check("call missed", (await call("missed", "07700900456")) === 200);
const notif = await b.entities.Notification.filter({ type: "missed_call" });
check("missed-call notification names client", notif.some((x) => /Pat Phone/.test(x.title)), notif[0]?.title);
check("call outgoing", (await call("outgoing", "07700900456")) === 200);
check("withheld caller", (await call("ringing", "Private")) === 200);
check("wrong secret rejected", (await fetch(`${BASE}/functions/incomingCall?secret=nope&action=phone&event=ringing&number=0123`)).status === 401);
const calls = await b.entities.ClientCommsLog.filter({ client_id: client.id, channel: "Phone Call" });
check("calls logged against client", calls.length >= 3, calls.map((c) => c.subject).join(" | "));

const d = await fn("phoneGateway", { action: "dial", number: "07700 900456" });
check("click-to-call", d.ok, JSON.stringify(d));
const bulk = await fn("sendTicketSMS", { to: "07700900456", message: "Offer", client_id: client.id, bulk: true });
check("bulk falls back to phone without Twilio", bulk.success && bulk.provider === "phone", JSON.stringify(bulk));
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);

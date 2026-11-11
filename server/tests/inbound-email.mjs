// receiveInboundEmail: mail is filed against the client whose email matches the sender,
// otherwise against "Unknown"; every email raises a notification.
//   BASE=http://127.0.0.1:3000 EMAIL=... PASSWORD=... SECRET=<INBOUND_WEBHOOK_SECRET> node server/tests/inbound-email.mjs
import { createClient } from "@base44/sdk";
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
const anon = createClient({ appId: "clickit-support", serverUrl: BASE });
const login = await anon.auth.loginViaEmailPassword(process.env.EMAIL, process.env.PASSWORD);
const b = createClient({ appId: "clickit-support", serverUrl: BASE, token: login.access_token });
const made = [];
const mk = async (e, d) => { const r = await b.entities[e].create(d); made.push([e, r.id]); return r; };
const tag = Date.now();
const send = async (from, subject, id) => {
  const r = await fetch(`${BASE}/functions/receiveInboundEmail?secret=${process.env.SECRET}`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "email.received", data: { email_id: `t-${id}-${tag}`, from, to: ["psa@netevo.co.uk"], subject, text: "Hello, my printer is broken." } }),
  });
  return r.json();
};
const c = await mk("Client", { company_name: `Acme ${tag}`, email: `boss${tag}@acme.test`, status: "Active" });
const c2 = await mk("Client", { company_name: `Beta ${tag}`, email: "", status: "Active" });
await mk("ClientContact", { client_id: c2.id, first_name: "Jo", email: `Jo${tag}@Beta.test` });

const r1 = await send(`"The Boss" <BOSS${tag}@acme.test>`, "Printer", 1);
ok(r1.client_id === c.id, `client email match (${r1.routed})`);
const r2 = await send(`jo${tag}@beta.test`, "VPN", 2);
ok(r2.client_id === c2.id, `contact email match (${r2.routed})`);
const r3 = await send(`Stranger <who${tag}@nowhere.test>`, "Acme quote please", 3);
const unknown = (await b.entities.Client.filter({ company_name: "Unknown" }))[0];
ok(r3.routed === "unknown_client" && unknown && r3.client_id === unknown.id, "unknown sender → client 'Unknown' (not matched by a name in the subject)");
const r4 = await send(`Stranger <who${tag}@nowhere.test>`, "Acme quote please", 3);
ok(r4.routed === "duplicate", "the same email twice is only filed once");
const r5 = await send(`x${tag}@nowhere.test`, "", 5);
ok(r5.routed === "unknown_client", "an email with no subject is still filed");
const c3 = await mk("Client", { company_name: `Gamma ${tag}`, email: ` Sam Smith <Sam${tag}@Gamma.test>; accounts${tag}@gamma.test `, status: "Active" });
const r6 = await send(`sam${tag}@gamma.test`, "Laptop", 6);
ok(r6.client_id === c3.id, `client email stored as "Name <address>" with spaces still matches (${r6.routed})`);
const r7 = await send(`Accounts <accounts${tag}+billing@gamma.test>`, "Invoice", 7);
ok(r7.client_id === c3.id, `"+tag" sender matches the plain address (${r7.routed})`);
const logs = await b.entities.ClientCommsLog.filter({ client_id: c.id });
ok(logs.some((l) => l.subject === "Printer" && l.direction === "Inbound"), "appears in the client's communications log");
const notes = await b.entities.Notification.list("-created_date", 20);
ok(notes.some((n) => n.title.includes(`Acme ${tag}`)), "notification for the matched email");
ok(notes.some((n) => n.title.includes(`who${tag}@nowhere.test`)), "notification for the unknown sender");
const bad = await fetch(`${BASE}/functions/receiveInboundEmail?secret=wrong`, { method: "POST", body: "{}" });
ok(bad.status === 401, "wrong secret refused");

for (const l of await b.entities.ClientCommsLog.filter({ client_id: unknown.id })) if (String(l.subject).includes("Acme quote") || l.subject === "(no subject)") await b.entities.ClientCommsLog.delete(l.id);
for (const [e, id] of made.reverse()) await b.entities[e].delete(id).catch(() => {});
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);

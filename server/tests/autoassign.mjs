// Settings → Company → "Assign new work to": new tickets/appointments/CRM tasks without an
// assignee get the chosen user; explicit assignees are kept; existing open items can be assigned.
//   BASE=http://127.0.0.1:3000 EMAIL=... PASSWORD=... node server/tests/autoassign.mjs
import { createClient } from "@base44/sdk";
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
const anon = createClient({ appId: "clickit-support", serverUrl: BASE });
const login = await anon.auth.loginViaEmailPassword(process.env.EMAIL, process.env.PASSWORD);
const b = createClient({ appId: "clickit-support", serverUrl: BASE, token: login.access_token });
const me = await b.auth.me();
const made = [];
const mk = async (e, d) => { const r = await b.entities[e].create(d); made.push([e, r.id]); return r; };
const cap = (s) => s.split(" ").map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w)).join(" ");
const want = cap(me.full_name || me.email);

// Off: nothing assigned. (An old unassigned ticket to pick up later.)
const prev = (await b.entities.AppSetting.filter({ category: "assignment", key: "default_assignee" }))[0];
if (prev) await b.entities.AppSetting.update(prev.id, { value: "" });
const old = await mk("Ticket", { title: "Old unassigned", status: "Open", priority: "Normal" });
ok(!old.assigned_to, "no setting: left unassigned");

const s = prev ? await b.entities.AppSetting.update(prev.id, { value: me.email })
  : await mk("AppSetting", { category: "assignment", key: "default_assignee", value: me.email });
const t = await mk("Ticket", { title: "Auto", status: "Open", priority: "Normal", assigned_to: "" });
ok(t.assigned_to === want, `new ticket assigned to ${t.assigned_to}`);
const a = await mk("Appointment", { title: "Auto appt", start_time: new Date(Date.now() + 864e5).toISOString(), end_time: new Date(Date.now() + 9e7).toISOString() });
ok(a.assigned_to === want, "new appointment assigned");
const k = await mk("CRMTask", { title: "Auto task", status: "Pending" });
ok(k.assigned_to === (me.full_name || me.email), "new CRM task assigned");
const x = await mk("Ticket", { title: "Explicit", status: "Open", priority: "Normal", assigned_to: "Someone Else" });
ok(x.assigned_to === "Someone Else", "an explicit assignee is kept");
const n = await mk("Client", { company_name: "AA test", status: "Active" });
ok(!("assigned_to" in n), "other entities untouched");

const chk = (await b.functions.invoke("assignUnassigned", { action: "check" })).data;
ok(chk.tickets >= 1, `check finds open unassigned tickets (${chk.tickets})`);
const app = (await b.functions.invoke("assignUnassigned", { action: "apply" })).data;
ok(app.applied && (await b.entities.Ticket.filter({ id: old.id }))[0].assigned_to === want, "apply assigns existing unassigned tickets");

if (!prev) await b.entities.AppSetting.update(s.id, { value: "" });
for (const [e, id] of made.reverse()) if (e !== "AppSetting") await b.entities[e].delete(id).catch(() => {});
console.log(fails ? `\n${fails} failed` : "\nall passed");
process.exit(fails ? 1 : 0);

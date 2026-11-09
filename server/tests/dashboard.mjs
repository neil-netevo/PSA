// Checks dashboardInsights (main dashboard warnings, KPIs and task list).
//   BASE=http://127.0.0.1:3000 EMAIL=... PASSWORD=... SEED=1 node server/tests/dashboard.mjs
// SEED=1 adds test tickets/invoices/contracts (tagged dash-test) and removes them afterwards.
import { createClient } from "@base44/sdk";
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
const anon = createClient({ appId: "clickit-support", serverUrl: BASE });
const login = await anon.auth.loginViaEmailPassword(process.env.EMAIL, process.env.PASSWORD);
const b = createClient({ appId: "clickit-support", serverUrl: BASE, token: login.access_token });
const made = [];
const mk = async (e, d) => { const r = await b.entities[e].create(d); made.push([e, r.id]); return r; };
if (process.env.SEED) {
  const c = (await b.entities.Client.filter({ client_type: "Managed Services" }))[0] || await mk("Client", { company_name: "Dash Test Ltd", client_type: "Managed Services", status: "Active" });
  const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const d = (days) => new Date(Date.now() + days * 86400e3).toISOString().slice(0, 10);
  await mk("Ticket", { title: "Server won't boot", ticket_type: "Managed Services", status: "New", priority: "Critical", client_id: c.id, sla_due_date: ago(3), tags: ["dash-test"] });
  await mk("Ticket", { title: "Printer offline", ticket_type: "Managed Services", status: "New", priority: "Normal", client_id: c.id, tags: ["dash-test"] });
  await mk("Ticket", { title: "Laptop repair", ticket_type: "Workshop Repair", status: "Waiting on Client", priority: "Normal", client_id: c.id, assigned_to: "admin", tags: ["dash-test"] });
  await mk("Invoice", { invoice_number: "DT-1", client_id: c.id, status: "Sent", invoice_date: d(-70), due_date: d(-40), total: 480, amount_paid: 0 });
  await mk("Invoice", { invoice_number: "DT-2", client_id: c.id, status: "Paid", invoice_date: d(0), due_date: d(30), total: 1200, amount_paid: 1200 });
  await mk("Contract", { title: "Managed IT – Dash Test", client_id: c.id, status: "Active", end_date: d(10), value: 250, billing_period: "Monthly" });
  await mk("CRMTask", { title: "Quarterly review call", client_id: c.id, status: "Pending", priority: "High", due_date: d(-2), task_type: "Follow-up" });
  await mk("MalwarebytesClient", { client_id: c.id, malwarebytes_site_name: "Dash", active_threats: 2 });
}
const o = (await b.functions.invoke("dashboardInsights", { action: "overview" })).data;
ok(o.success, `overview: ${o.items?.length} items`);
const kinds = new Set(o.items.map((i) => i.kind));
for (const k of process.env.SEED ? ["sla_breached", "critical_ticket", "overdue_invoice", "contract_ending", "crm", "threat", "rmm_alert"] : ["rmm_alert"]) {
  ok(kinds.has(k), `warning of kind ${k}`);
}
ok(o.items[0]?.severity === "critical", `most urgent first: ${o.items[0]?.title}`);
ok(o.kpis?.tickets && o.kpis?.money && "rmm" in o.kpis, `KPIs: ${JSON.stringify(o.kpis.tickets)} ${JSON.stringify(o.kpis.money)}`);
const g = (await b.functions.invoke("dashboardInsights", { action: "generate_tasks" })).data;
ok(g.success && g.tasks?.tasks?.length > 0, `task list: ai=${g.ai} ${g.ai_error ? `(${g.ai_error})` : ""} — ${g.tasks.tasks.length} tasks; "${g.tasks.summary}"`);
const s = (await b.functions.invoke("dashboardInsights", { action: "get_tasks" })).data;
ok(s.generatedAt === g.generatedAt, "saved list is returned to everyone");
if (!process.env.KEEP) for (const [e, id] of made.reverse()) await b.entities[e].delete(id).catch(() => {});
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);

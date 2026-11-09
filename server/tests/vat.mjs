// VAT switch: off by default for the current company, on for the previous (ClickIT) one.
// Checks the company profiles, recurring invoices and the clean-up of existing documents.
//   BASE=http://127.0.0.1:3000 EMAIL=... PASSWORD=... node server/tests/vat.mjs
import { createClient } from "@base44/sdk";
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
const anon = createClient({ appId: "clickit-support", serverUrl: BASE });
const login = await anon.auth.loginViaEmailPassword(process.env.EMAIL, process.env.PASSWORD);
const b = createClient({ appId: "clickit-support", serverUrl: BASE, token: login.access_token });
const made = [];
const mk = async (e, d) => { const r = await b.entities[e].create(d); made.push([e, r.id]); return r; };

const p = (await b.functions.invoke("getCompanyProfiles", {})).data;
ok(!String(p.current.company_vat_registered || "").match(/true/i), "current company is not VAT registered by default");
ok(String(p.legacy.company_vat_registered) === "true", "previous company (ClickIT) stays VAT registered for old documents");
const pub = (await anon.functions.invoke("getCompanyProfiles", {})).data;
ok("company_vat_registered" in pub.legacy, "public pages (quote view) can see the VAT setting");

const today = new Date().toISOString().slice(0, 10);
const client = await mk("Client", { company_name: "VAT Test Ltd", status: "Active" });
// Recurring schedule due today → invoice must have no VAT
const sch = await mk("RecurringSchedule", {
  name: "VAT test schedule", client_id: client.id, reference_entity_type: "Invoice", frequency: "monthly", is_active: true,
  next_run_date: today, start_date: today, auto_email: false,
  line_items: [{ description: "Managed IT", qty: 1, price: 100, vat_rate: 20 }],
});
await b.functions.invoke("processRecurringSchedules", {}).catch((e) => console.log("recurring:", e.response?.data || e.message));
const inv = (await b.entities.Invoice.filter({ recurring_schedule_id: sch.id }))[0];
if (inv) made.push(["Invoice", inv.id]);
ok(inv && inv.vat_amount === 0 && inv.total === 100, `recurring invoice has no VAT (vat ${inv?.vat_amount}, total ${inv?.total})`);

// Clean-up: a post-cutover unpaid invoice and an open quote with VAT, plus a paid one
const bad = await mk("Invoice", { invoice_number: "VT-1", client_id: client.id, status: "Sent", invoice_date: today, subtotal: 50, vat_amount: 10, total: 60, amount_paid: 0, items: [{ description: "x", qty: 1, price: 50, vat_rate: 20 }] });
const paid = await mk("Invoice", { invoice_number: "VT-2", client_id: client.id, status: "Paid", invoice_date: today, subtotal: 50, vat_amount: 10, total: 60, amount_paid: 60 });
const old = await mk("Invoice", { invoice_number: "VT-OLD", client_id: client.id, status: "Sent", invoice_date: "2026-06-01", subtotal: 50, vat_amount: 10, total: 60, amount_paid: 0 });
const q = await mk("Quote", { quote_number: "VQ-1", client_id: client.id, status: "draft", quote_date: today, subtotal: 200, vat_rate: 20, vat_amount: 40, total: 240,
  sections: [{ id: "s1", title: "Kit", section_total: 200, section_total_inc_vat: 240, items: [{ id: "i1", name: "PC", unit_price: 200, unit_price_inc_vat: 240, quantity: 1, total_price: 200, total_price_inc_vat: 240 }] }] });
const chk = (await b.functions.invoke("vatCleanup", { action: "check" })).data;
const ids = (l) => l.map((x) => x.id);
ok(ids(chk.fixed_or_fixable).includes(bad.id) && ids(chk.fixed_or_fixable).includes(q.id), "check finds the unpaid invoice and open quote");
ok(ids(chk.needs_credit_note).includes(paid.id), "paid invoice listed for a credit note, not changed");
ok(![...ids(chk.fixed_or_fixable), ...ids(chk.needs_credit_note)].includes(old.id), "pre-cutover (ClickIT) invoice left alone");
await b.functions.invoke("vatCleanup", { action: "apply" });
const bad2 = await b.entities.Invoice.get(bad.id), paid2 = await b.entities.Invoice.get(paid.id), old2 = await b.entities.Invoice.get(old.id), q2 = await b.entities.Quote.get(q.id);
ok(bad2.vat_amount === 0 && bad2.total === 50, "unpaid invoice: VAT removed, total = subtotal");
ok(paid2.vat_amount === 10, "paid invoice unchanged");
ok(old2.vat_amount === 10, "ClickIT invoice unchanged");
ok(q2.vat_amount === 0 && q2.total === 200 && q2.sections[0].items[0].total_price_inc_vat === 200, "quote: VAT removed from totals and lines");

for (const [e, id] of made.reverse()) await b.entities[e].delete(id).catch(() => {});
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);

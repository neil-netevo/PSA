// Recurring invoice prices: 'apply' puts each line's VAT into its price once so customers pay
// what they did with VAT; percentage discounts unchanged, fixed discounts scaled; generated
// invoices match; apply is idempotent; undo restores.
//   BASE=http://127.0.0.1:3000 EMAIL=... PASSWORD=... node server/tests/recurringvat.mjs
import { createClient } from "@base44/sdk";
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
const anon = createClient({ appId: "clickit-support", serverUrl: BASE });
const login = await anon.auth.loginViaEmailPassword(process.env.EMAIL, process.env.PASSWORD);
const b = createClient({ appId: "clickit-support", serverUrl: BASE, token: login.access_token });
const made = [];
const mk = async (e, d) => { const r = await b.entities[e].create(d); made.push([e, r.id]); return r; };
const today = new Date().toISOString().slice(0, 10);

const c = await mk("Client", { company_name: "RV test", status: "Active" });
const base = { reference_entity_type: "Invoice", client_id: c.id, frequency: "Monthly", start_date: "2026-01-01", next_run_date: "2099-01-01", is_active: true };
// Mixed rates + fixed £10 off: was (100*1 + 50*2 = 200 net; VAT 20 on the first 100 only → 20) → (200-10) * (220/200) = 209.00
const s1 = await mk("RecurringSchedule", { ...base, name: "RV fixed", discount_type: "fixed", discount_value: 10,
  line_items: [{ description: "Support", price: 100, qty: 1, vat_rate: 20 }, { description: "Zero-rated", price: 50, qty: 2, vat_rate: 0 }] });
// 10% off: 300 net + 60 VAT = 360 → 324.00
const s2 = await mk("RecurringSchedule", { ...base, name: "RV pct", discount_type: "percentage", discount_value: 10,
  line_items: [{ description: "M365", price: 12.5, qty: 24, vat_rate: 20 }] });
const s3 = await mk("RecurringSchedule", { ...base, name: "RV none", line_items: [{ description: "Backup", price: 9.99, qty: 3 }] }); // no vat_rate → 20%

const chk = (await b.functions.invoke("recurringVatPrices", { action: "check" })).data;
const ex = Object.fromEntries(chk.examples.map(x => [x.name, x]));
ok(ex["RV fixed"]?.was === 209 && ex["RV fixed"].after === 209, `fixed discount, mixed rates: was ${ex["RV fixed"]?.was}, after ${ex["RV fixed"]?.after}`);
ok(ex["RV pct"]?.was === 324 && ex["RV pct"].after === 324, `percentage discount: was ${ex["RV pct"]?.was}, after ${ex["RV pct"]?.after}`);
ok(Math.abs(ex["RV none"]?.after - ex["RV none"]?.was) <= 0.03 && ex["RV none"].was === 35.96, `no discount, rate missing → 20%: was ${ex["RV none"]?.was}, after ${ex["RV none"]?.after} (unit price rounds to the penny)`);

await b.functions.invoke("recurringVatPrices", { action: "apply" });
const a1 = (await b.entities.RecurringSchedule.filter({ id: s1.id }))[0];
ok(a1.line_items[0].price === 120 && a1.line_items[1].price === 50 && a1.discount_value === 11, `stored: 120, 50 (zero-rated unchanged), discount £${a1.discount_value}`);
ok(a1.prices_include_vat && a1.pre_vat_line_items?.[0]?.price === 100, "original kept");
await b.functions.invoke("recurringVatPrices", { action: "apply" });
ok((await b.entities.RecurringSchedule.filter({ id: s2.id }))[0].line_items[0].price === 15, "second apply doesn't add VAT twice");

// Generate the invoice for real.
await b.entities.RecurringSchedule.update(s1.id, { next_run_date: today });
await b.functions.invoke("processRecurringSchedules", {});
const inv = (await b.entities.Invoice.filter({ client_id: c.id }))[0];
if (inv) made.push(["Invoice", inv.id]);
ok(inv && Math.abs(inv.total - 209) < 0.005 && !(inv.vat_amount > 0), `generated invoice total £${inv?.total} (VAT £${inv?.vat_amount ?? 0})`);

await b.functions.invoke("recurringVatPrices", { action: "undo" });
const u1 = (await b.entities.RecurringSchedule.filter({ id: s1.id }))[0];
ok(u1.line_items[0].price === 100 && u1.discount_value === 10 && !u1.prices_include_vat, `undo: ${u1.line_items[0].price}, discount £${u1.discount_value}`);

for (const [e, id] of made.reverse()) await b.entities[e].delete(id).catch(() => {});
console.log(fails ? `\n${fails} failed` : "\nall passed");
process.exit(fails ? 1 : 0);

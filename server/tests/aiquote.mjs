// AI quote: catalogue products are matched and priced from the database, brief prices used,
// unknown items left at £0 and listed, invented refs ignored; web search offered.
//   BASE=... EMAIL=... PASSWORD=... node server/tests/aiquote.mjs   (needs an LLM, or the mock)
import { createClient } from "@base44/sdk";
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
const anon = createClient({ appId: "clickit-support", serverUrl: BASE });
const login = await anon.auth.loginViaEmailPassword(process.env.EMAIL, process.env.PASSWORD);
const b = createClient({ appId: "clickit-support", serverUrl: BASE, token: login.access_token });
const made = [];
const mk = async (e, d) => { const r = await b.entities[e].create(d); made.push([e, r.id]); return r; };
const c = await mk("Client", { company_name: "AIQ Accountants Ltd" });
const lap = await mk("Product", { name: "Lenovo ThinkPad E14 Gen 6 i5 16GB", sku: "21JR0001UK", sell_price: 799, cost_price: 640, photo_url: "https://img/x.png", is_active: true, stock_quantity: 4, maintain_stock: true });
const m365 = await mk("Product", { name: "Microsoft 365 Business Standard (monthly)", sell_price: 12.6, cost_price: 9.4, is_active: true });
await mk("Product", { name: "HP LaserJet toner 59A", sell_price: 90, is_active: true });
const r = (await b.functions.invoke("generateAIQuote", { client_id: c.id, title: "Laptops", brief: "3 new ThinkPad laptops for the accounts team with M365 Business Standard at £10.50 each and USB-C docks" })).data;
const items = r.sections.flatMap(s => s.items);
const L = items.find(i => i.product_id === lap.id);
ok(L && L.unit_price === 799 && L.cost_price_ex_vat === 640 && L.total_price === 2397 && L.image_url === "https://img/x.png" && L.name === lap.name, `catalogue laptop priced from the database (${L?.unit_price} x ${L?.quantity})`);
const M = items.find(i => i.product_id && /365/.test(i.name));
ok(M && M.unit_price === 10.5, `price in the brief wins over the catalogue (£${M?.unit_price})`);
const D = items.find(i => /Dock/.test(i.name));
ok(D && !D.product_id && D.unit_price === 0 && D.supplier_url && r.unpriced.includes(D.name), "non-catalogue item: £0, supplier link, listed as unpriced");
const X = items.find(i => i.name === "Made-up ref");
ok(X && !X.product_id, "an invented catalogue reference is ignored");
ok(r.subtotal === 2397 + 31.5 && r.matched === 2, `totals £${r.subtotal}, ${r.matched} catalogue matches`);
ok(r.searched.catalogue_matches >= 2 && !items.some(i => /toner/i.test(i.name)), `catalogue search found ${r.searched.catalogue_matches} candidates, no toner`);
for (const [e, id] of made.reverse()) await b.entities[e].delete(id).catch(() => {});
console.log(fails ? `\n${fails} failed` : "\nall passed");
process.exit(fails ? 1 : 0);

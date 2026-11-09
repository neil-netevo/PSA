// productVatPrices: add VAT to product cost/sell prices once, and take it back out.
//   BASE=http://127.0.0.1:3000 EMAIL=... PASSWORD=... node server/tests/productvat.mjs
import { createClient } from "@base44/sdk";
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
const anon = createClient({ appId: "clickit-support", serverUrl: BASE });
const login = await anon.auth.loginViaEmailPassword(process.env.EMAIL, process.env.PASSWORD);
const b = createClient({ appId: "clickit-support", serverUrl: BASE, token: login.access_token });
const fn = async (action) => (await b.functions.invoke("productVatPrices", { action })).data;
const P = b.entities.Product;
const a = await P.create({ name: "PVT Laptop", cost_price: 500, sell_price: 650, vat_rate: 20 });
const z = await P.create({ name: "PVT Book", cost_price: 10, sell_price: 15, vat_rate: 0 });
const n = await P.create({ name: "PVT Service", cost_price: 0, sell_price: 60, taxable: false });
const r5 = await P.create({ name: "PVT Energy", cost_price: 100, sell_price: 100, vat_rate: 5 });
const pre = await P.create({ name: "PVT Already", cost_price: 120, sell_price: 180, vat_rate: 20, prices_include_vat: true });
const chk = await fn("check");
ok(chk.will_change >= 2 && chk.already_done >= 1, `check: ${chk.will_change} change, ${chk.already_done} already done`);
await fn("apply");
const g = async (x) => P.get(x.id);
let A = await g(a), Z = await g(z), N = await g(n), R = await g(r5), PRE = await g(pre);
ok(A.cost_price === 600 && A.sell_price === 780 && A.prices_include_vat, `20%: cost 500→${A.cost_price}, sell 650→${A.sell_price}`);
ok(Z.cost_price === 10 && Z.sell_price === 15, "0% item unchanged");
ok(N.sell_price === 60, "non-taxable item unchanged");
ok(R.cost_price === 105 && R.sell_price === 105, "5% item gets 5%");
ok(PRE.cost_price === 120 && PRE.sell_price === 180, "product already including VAT is skipped");
await fn("apply");
A = await g(a);
ok(A.sell_price === 780, "running it again doesn't add VAT twice");
await P.update(a.id, { sell_price: 840 }); // a later price change
await fn("undo");
A = await g(a); R = await g(r5); PRE = await g(pre);
ok(A.cost_price === 500 && A.sell_price === 700 && !A.prices_include_vat, `undo takes VAT out of current prices (840→${A.sell_price})`);
ok(R.cost_price === 100 && PRE.sell_price === 150, "undo covers every VAT-inclusive product");
for (const x of [a, z, n, r5, pre]) await P.delete(x.id).catch(() => {});
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);

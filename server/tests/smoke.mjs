// End-to-end check of the self-hosted server using the real @base44/sdk, the same way the
// app uses it. Run from the repo root after `npm install`:
//   BASE=https://psa.netevo.co.uk APP_ID=clickit-support EMAIL=... PASSWORD=... node server/tests/smoke.mjs
// It creates and then deletes a few test records.

import { createClient } from "@base44/sdk";

const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
const APP_ID = process.env.APP_ID ?? "clickit-support";
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) failures++; };
const tryIt = async (msg, fn) => { try { await fn(); } catch (e) { ok(false, `${msg}: ${e.message}`); } };

const anon = createClient({ appId: APP_ID, serverUrl: BASE });
const login = await anon.auth.loginViaEmailPassword(process.env.EMAIL, process.env.PASSWORD);
ok(!!login.access_token, `login as ${process.env.EMAIL}`);
const b = createClient({ appId: APP_ID, serverUrl: BASE, token: login.access_token });

await tryIt("auth.me", async () => {
  const me = await b.auth.me();
  ok(me.email === process.env.EMAIL?.toLowerCase(), `auth.me returns ${me.email} (${me.role})`);
});

const tag = `smoke-${Date.now()}`;
let created = [];
await tryIt("entities", async () => {
  const c1 = await b.entities.Client.create({ name: `${tag} A`, notes: tag, tags: ["x", "y"], balance: 10 });
  const c2 = await b.entities.Client.create({ name: `${tag} B`, notes: tag, balance: 25 });
  created = [c1, c2];
  ok(c1.id && c1.created_date && c1.created_by, "create returns id, created_date, created_by");
  const got = await b.entities.Client.get(c1.id);
  ok(got.name === `${tag} A`, "get by id");
  const f = await b.entities.Client.filter({ notes: tag }, "-balance");
  ok(f.length === 2 && f[0].balance === 25, "filter + sort desc");
  const gt = await b.entities.Client.filter({ notes: tag, balance: { $gt: 15 } });
  ok(gt.length === 1, "$gt operator");
  const inq = await b.entities.Client.filter({ notes: tag, name: { $in: [`${tag} A`, "nope"] } });
  ok(inq.length === 1, "$in operator");
  const arr = await b.entities.Client.filter({ notes: tag, tags: "y" });
  ok(arr.length === 1, "match inside array field");
  const or = await b.entities.Client.filter({ $or: [{ name: `${tag} A` }, { name: `${tag} B` }] });
  ok(or.length === 2, "$or");
  const up = await b.entities.Client.update(c1.id, { balance: 99 });
  ok(up.balance === 99 && up.name === `${tag} A`, "update merges fields");
  const page1 = await b.entities.Client.filter({ notes: tag }, { sort: "name", limit: 1 });
  ok(page1.items?.length === 1 && page1.next_cursor, "cursor page 1");
  const page2 = await b.entities.Client.filter({ notes: tag }, { cursor: page1.next_cursor });
  ok(page2.items?.length === 1 && !page2.has_more, "cursor page 2");
  const n = await b.entities.Client.count({ notes: tag });
  ok(n === 2, "count");
});

await tryIt("realtime", async () => {
  const seen = [];
  const unsub = b.entities.Client.subscribe((ev) => seen.push(ev));
  await new Promise((r) => setTimeout(r, 1500));
  await b.entities.Client.update(created[0].id, { balance: 100 });
  await new Promise((r) => setTimeout(r, 1500));
  unsub();
  ok(seen.some((e) => e.type === "update" && e.id === created[0].id), "subscribe receives updates");
});

await tryIt("functions", async () => {
  const r = await b.functions.invoke("getNextTicketNumber", {});
  ok(r.status === 200, `functions.invoke getNextTicketNumber -> ${r.status} ${JSON.stringify(r.data).slice(0, 80)}`);
});

await tryIt("upload", async () => {
  const file = new File([new TextEncoder().encode("hello")], "hello.txt", { type: "text/plain" });
  const up = await b.integrations.Core.UploadFile({ file });
  ok(up.file_url?.includes("/files/public/"), "UploadFile returns file_url");
  const res = await fetch(up.file_url);
  ok(res.ok && (await res.text()) === "hello", "uploaded file can be downloaded");
});

await tryIt("anonymous blocked", async () => {
  let blocked = false;
  const visitor = createClient({ appId: APP_ID, serverUrl: BASE });
  try { await visitor.entities.Invoice.list(); } catch (e) { blocked = e.status === 403 || e.status === 401; }
  ok(blocked, "signed-out visitor cannot list invoices");
});

for (const c of created) await b.entities.Client.delete(c.id).catch(() => {});
console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
b.cleanup?.(); anon.cleanup?.();
process.exit(failures ? 1 : 0);

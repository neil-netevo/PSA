// Lead Finder: bulk-file filtering, distance, SIC → segment, scoring, duplicate matching, approval,
// triggers and accounts parsing. In memory with a fake postcodes.io:
//   cd server && deno test -A tests/leadfinder_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  classifySics, candidateFromBulk, csvRecords, importBulk, scoreLead, normaliseSettings, matchClient, clientIndex, approve, reject,
  contactAdded, needsContact, triggersFromFilings, parseAccounts, mondayTask, list, learning, reopenAndRescore, inAreas, CompaniesHouse,
  NEEDS_CONTACT_TAG, saveSettings, prettyName, documentApiUrl,
} from "../../base44/shared/leadFinder.ts";
import { memoryDb } from "./memdb.ts";

const S = normaliseSettings({});
const NOW = new Date("2026-12-08T10:00:00Z");

// Fake postcodes.io: Stafford and Hixon are near; Birmingham (B1) and Walsall WS1 far-ish; WS9 9ZZ unknown.
const PLACES: Record<string, [number, number]> = {
  ST180AA: [52.83, -1.99], ST162AA: [52.806, -2.117], ST41AA: [53.004, -2.18], WS111AA: [52.69, -2.03], WS11AA: [52.586, -1.982],
  DE141AA: [52.80, -1.64], ST71AA: [53.09, -2.27], TF101AA: [52.77, -2.38],
};
const calls: string[][] = [];
const fakeFetch = (async (url: string, init?: any) => {
  if (String(url).endsWith("/postcodes")) {
    const pcs: string[] = JSON.parse(init.body).postcodes;
    calls.push(pcs);
    return new Response(JSON.stringify({ result: pcs.map((p) => ({ query: p, result: PLACES[p] ? { latitude: PLACES[p][0], longitude: PLACES[p][1] } : null })) }));
  }
  return new Response(JSON.stringify({ result: null }));
}) as unknown as typeof fetch;

const rec = (o: Record<string, string>) => ({
  CompanyName: "ACME ACCOUNTANTS LIMITED", CompanyNumber: "01234567", "RegAddress.AddressLine1": "1 HIGH ST", "RegAddress.AddressLine2": "", "RegAddress.PostTown": "STAFFORD",
  "RegAddress.County": "", "RegAddress.PostCode": "ST16 2AA", CompanyCategory: "Private Limited Company", CompanyStatus: "Active", IncorporationDate: "01/04/2015",
  "Accounts.LastMadeUpDate": "31/03/2026", "Accounts.AccountCategory": "MICRO ENTITY", "SICCode.SicText_1": "69201 - Accounting and auditing activities",
  "SICCode.SicText_2": "", "SICCode.SicText_3": "", "SICCode.SicText_4": "", ...o,
});

// ── SIC codes ───────────────────────────────────────────────────────────────
Deno.test("SIC codes map to segments; competitors, dormant and holding companies are left out", () => {
  assertEquals(classifySics(["69201 - Accounting"], S).segment, "Professional services");
  assertEquals(classifySics(["43210 - Electrical installation"], S).segment, "Trades and construction");
  assertEquals(classifySics(["25620 - Machining"], S).segment, "Manufacturing");
  assertEquals(classifySics(["10000"], S).segment, "Manufacturing");
  assertEquals(classifySics(["33200"], S).segment, "Manufacturing");
  assertEquals(classifySics(["33210"], S).segment, null);
  assertEquals(classifySics(["86230 - Dental practice"], S).segment, "Healthcare");
  assertEquals(classifySics(["78100 - Recruitment"], S).segment, "Office services");
  assertEquals(classifySics(["47610 - Books"], S).excluded, "not a target SIC code");
  assertEquals(classifySics(["69201", "62020 - IT consultancy"], S).excluded, "IT or telecoms (62020)");
  assertEquals(classifySics(["61500"], S).excluded, "IT or telecoms (61500)");
  assertEquals(classifySics(["99999 - Dormant Company"], S).excluded, "dormant");
  assertEquals(classifySics(["64209 - Holding companies", "70229"], S).excluded, "holding company");
  // Editable mapping.
  const custom = normaliseSettings({ segment_sics: { "Office services": "74909, 96090" } });
  assertEquals(classifySics(["96090"], custom).segment, "Office services");
});

Deno.test("bulk records: area, status, company type and dormant accounts filter", () => {
  assert(candidateFromBulk(rec({}), S, NOW).row);
  assertEquals(candidateFromBulk(rec({ "RegAddress.PostCode": "B1 1AA" }), S, NOW).skip, "outside postcode areas");
  assertEquals(candidateFromBulk(rec({ CompanyStatus: "Active - Proposal to Strike off" }), S, NOW).skip, "not active");
  assertEquals(candidateFromBulk(rec({ CompanyCategory: "Limited Partnership" }), S, NOW).skip, "company type");
  assertEquals(candidateFromBulk(rec({ "Accounts.AccountCategory": "DORMANT" }), S, NOW).skip, "dormant");
  const llp = candidateFromBulk(rec({ CompanyCategory: "Limited Liability Partnership" }), S, NOW).row;
  assertEquals(llp.legal_form, "LLP");
  assertEquals(candidateFromBulk(rec({ IncorporationDate: "01/06/2026" }), S, NOW).row.young, true);
  assert(inAreas("DE13 0AA", S.areas) && !inAreas("DE1 1AA", S.areas) && !inAreas("DE65 1AA", ["DE6"]));
});

Deno.test("CSV reader copes with quotes, commas and newlines split across chunks", async () => {
  const text = 'CompanyName, CompanyNumber\n"""THE FOUR"" - BOOKS, LTD",123\n"A\nB",456\n';
  for (const size of [1, 2, 3, 7, 100]) {
    const chunks: string[] = []; for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size));
    const out = []; for await (const r of csvRecords(chunks)) out.push(r);
    assertEquals(out, [{ CompanyName: '"THE FOUR" - BOOKS, LTD', CompanyNumber: "123" }, { CompanyName: "A\nB", CompanyNumber: "456" }], `chunk ${size}`);
  }
});

// ── Import and distance ─────────────────────────────────────────────────────
Deno.test("import keeps companies within 20 miles, caches postcodes, and refreshes without duplicates", async () => {
  const m = memoryDb();
  const records = [
    rec({}), // Stafford, ~5.5 miles
    rec({ CompanyNumber: "222", CompanyName: "FAR WALSALL LTD", "RegAddress.PostCode": "WS1 1AA" }), // ~17 miles
    rec({ CompanyNumber: "333", CompanyName: "STOKE NORTH LTD", "RegAddress.PostCode": "ST7 1AA" }), // ~21 miles: out
    rec({ CompanyNumber: "444", CompanyName: "NOWHERE LTD", "RegAddress.PostCode": "WS9 9ZZ" }), // unknown postcode
    rec({ CompanyNumber: "555", CompanyName: "IT PEOPLE LTD", "SICCode.SicText_1": "62020 - IT consultancy" }),
  ];
  calls.length = 0;
  const a = await importBulk(m.db, records, { now: NOW, fetcher: fakeFetch, fileDate: "2026-12-01" });
  assertEquals([a.added, a.out_of_radius, a.no_location], [2, 1, 1]);
  assertEquals(a.skipped["IT or telecoms (62020)"], 1);
  let rows = await m.db.LeadFinderCompany.filter({});
  assertEquals(rows.map((r: any) => r.company_number).sort(), ["00000222", "01234567"]);
  const acme = rows.find((r: any) => r.company_number === "01234567");
  assert(acme.distance_miles > 4 && acme.distance_miles < 8, String(acme.distance_miles));
  assertEquals(acme.status, "New");
  const firstCalls = calls.length;

  // Next month: Acme moves to Stone-ish address and changes name; 222 is dissolved; a new one appears.
  await m.db.LeadFinderCompany.update(acme.id, { staff_count: 12 });
  const b = await importBulk(m.db, [rec({ CompanyName: "ACME ACCOUNTING LIMITED" }), rec({ CompanyNumber: "666", CompanyName: "NEW BUILDERS LTD", "SICCode.SicText_1": "43210 - Electrical", "RegAddress.PostCode": "ST18 0AA" })],
    { now: NOW, fetcher: fakeFetch, fileDate: "2027-01-01" });
  assertEquals([b.added, b.updated, b.gone], [1, 1, 1]);
  rows = await m.db.LeadFinderCompany.filter({});
  assertEquals(rows.length, 3);
  const acme2 = rows.find((r: any) => r.company_number === "01234567");
  assertEquals(acme2.company_name, "ACME ACCOUNTING LIMITED");
  assertEquals(acme2.staff_count, 12); // kept
  assertEquals(rows.find((r: any) => r.company_number === "00000222").status, "Gone");
  assertEquals(calls.length - firstCalls, 1); // only the new postcode looked up
});

// ── Duplicate matching ──────────────────────────────────────────────────────
Deno.test("existing clients and prospects are matched by company number, then name and postcode", async () => {
  const m = memoryDb();
  await m.db.Client.create({ company_name: "Acme Accountants Ltd", status: "Active", company_number: "1234567" });
  await m.db.Client.create({ company_name: "Far Walsall Limited", status: "Prospect", postcode: "ws1 1aa" });
  const r = await importBulk(m.db, [rec({}), rec({ CompanyNumber: "222", CompanyName: "FAR WALSALL LTD", "RegAddress.PostCode": "WS1 1AA" })], { now: NOW, fetcher: fakeFetch });
  assertEquals(r.already_client, 2);
  const rows = await m.db.LeadFinderCompany.filter({});
  assertEquals(rows.find((x: any) => x.company_number === "01234567").status, "Already a client");
  assertEquals(rows.find((x: any) => x.company_number === "00000222").status, "Already a prospect");
  const idx = clientIndex(await m.db.Client.filter({}));
  assertEquals(matchClient({ company_number: "99", company_name: "Someone", postcode: "WS1 1AA" }, idx), null);
});

// ── Scoring ─────────────────────────────────────────────────────────────────
Deno.test("scoring with a known staff count, and estimated from small accounts", () => {
  const base = { segment: "Professional services", distance_miles: 8, legal_form: "Ltd", sic_codes: ["69201"] };
  const known = scoreLead({ ...base, staff_count: 12 }, S, NOW);
  assertEquals(known.score, 20 + 15 + 10 + 5);
  assertEquals(known.staff_estimated, false);
  const est = scoreLead({ ...base, accounts_category: "MICRO ENTITY" }, S, NOW);
  assertEquals(est.score, 50);
  assertEquals(est.staff_estimated, true);
  assertEquals(est.breakdown.find((b) => b.factor === "staff_5_25")?.note, "estimated from accounts type");
  const big = scoreLead({ ...base, accounts_category: "FULL" }, S, NOW);
  assertEquals(big.score, 30);
  assertEquals(scoreLead({ ...base, staff_count: 30 }, S, NOW).score, 42);
  assertEquals(scoreLead({ ...base, staff_count: 4 }, S, NOW).score, 35);
  assertEquals(scoreLead({ ...base, staff_count: 2 }, S, NOW).score, 30);
  // Manufacturing: segment 8 + CE 10; 12-20 miles 5; growth; recent trigger; capped at 100.
  const hot = scoreLead({ segment: "Manufacturing", distance_miles: 15, legal_form: "LLP", staff_count: 20, growth: true, last_trigger: "New director", last_trigger_at: "2026-11-20", warm_link: "Referral" }, S, NOW);
  assertEquals(hot.score, 20 + 8 + 5 + 5 + 10 + 20 + 10 + 15);
  assertEquals(hot.band, "Hot");
  assertEquals(scoreLead({ last_trigger_at: "2026-08-01" }, S, NOW).breakdown.some((b) => b.factor === "trigger"), false); // over 90 days
  assertEquals(scoreLead({ segment: "Manufacturing", staff_count: 10, distance_miles: 5, legal_form: "Ltd", growth: true, last_trigger_at: "2026-12-01", warm_link: "x" }, normaliseSettings({ weights: { trigger: 60 } }), NOW).score, 100);
});

// ── Approval ────────────────────────────────────────────────────────────────
async function seeded() {
  const m = memoryDb();
  await importBulk(m.db, [
    rec({}),
    rec({ CompanyNumber: "666", CompanyName: "NEW BUILDERS LTD", "SICCode.SicText_1": "43210 - Electrical", "RegAddress.PostCode": "ST18 0AA" }),
    rec({ CompanyNumber: "777", CompanyName: "CANNOCK DENTAL LTD", "SICCode.SicText_1": "86230 - Dental", "RegAddress.PostCode": "WS11 1AA" }),
  ], { now: NOW, fetcher: fakeFetch });
  const rows = await m.db.LeadFinderCompany.filter({});
  const by = (n: string) => rows.find((r: any) => r.company_number === n);
  return { m, acme: by("01234567"), builders: by("00000666"), dental: by("00000777") };
}

Deno.test("approve creates Targeted Outbound prospects; no email → needs contact; email → sequence tag", async () => {
  const { m, acme, builders } = await seeded();
  await m.db.LeadFinderCompany.update(builders.id, { email: "info@newbuilders.co.uk" });
  const r = await approve(m.db, [acme.id, builders.id], { by: "neil@example.com", now: NOW, fetcher: fakeFetch });
  assertEquals(r.approved.length, 2);
  assertEquals([r.in_sequence, r.needs_contact], [1, 1]);
  const clients = await m.db.Client.filter({});
  const a = clients.find((c: any) => c.company_number === "01234567");
  assertEquals(a.company_name, "Acme Accountants Limited");
  assertEquals([a.status, a.sales_stage, a.lead_source, a.legal_form, a.segment, a.city], ["Prospect", "Targeted", "Outbound", "Ltd", "Professional services", "Stafford"]);
  assertEquals(a.lead_score, acme.score);
  assertEquals(a.tags, [NEEDS_CONTACT_TAG]);
  assert(a.distance_miles > 4);
  const b = clients.find((c: any) => c.company_number === "00000666");
  assertEquals(b.tags, ["seq-trades"]);
  assertEquals(b.email, "info@newbuilders.co.uk");
  const leads = await m.db.LeadFinderCompany.filter({ status: "Approved" });
  assertEquals(leads.length, 2);
  assertEquals(leads.find((l: any) => l.id === acme.id).client_id, a.id);
  const tasks = await m.db.CRMTask.filter({});
  assertEquals(tasks.length, 1);
  assert(tasks[0].title.startsWith("Add contact details for 1 new prospect"));
  // Approving again does nothing.
  const again = await approve(m.db, [acme.id], { now: NOW, fetcher: fakeFetch });
  assertEquals(again.approved.length, 0);
  assertEquals((await m.db.Client.filter({})).length, 2);
  // Needs contact details list → email added → sequence tag replaces needs-contact.
  const list1 = await needsContact(m.db);
  assertEquals(list1.map((x: any) => x.id), [a.id]);
  const updated = await m.db.Client.update(a.id, { email: "info@acme.co.uk" });
  assertEquals((await contactAdded(m.db, updated))?.tag, "seq-prof-services");
  assertEquals((await m.db.Client.filter({ id: a.id }))[0].tags, ["seq-prof-services"]);
  assertEquals((await needsContact(m.db)).length, 0);
});

Deno.test("approve never re-imports an existing client, and caps at the weekly limit", async () => {
  const { m, acme, dental } = await seeded();
  await m.db.Client.create({ company_name: "Cannock Dental", status: "Active", company_number: "777" }); // added since the import
  const r = await approve(m.db, [acme.id, dental.id], { now: NOW, fetcher: fakeFetch });
  assertEquals(r.approved.length, 1);
  assertEquals(r.already.length, 1);
  assertEquals((await m.db.LeadFinderCompany.filter({ id: dental.id }))[0].status, "Already a client");
  assertEquals((await m.db.Client.filter({ company_number: "00000777" })).length, 0);
  await saveSettings(m.db, { weekly_cap: 1 });
  let err = "";
  try { await approve(m.db, ["a", "b"], { now: NOW }); } catch (e) { err = (e as Error).message; }
  assertEquals(err, "Approve up to 1 at a time");
});

Deno.test("reject hides for 12 months, then the company comes back", async () => {
  const { m, acme } = await seeded();
  const r = await reject(m.db, [acme.id], "Too small", { now: NOW });
  assertEquals(r.until, "2027-12-08");
  assertEquals((await list(m.db, {})).rows.some((x: any) => x.id === acme.id), false);
  await reopenAndRescore(m.db, new Date("2027-12-07T10:00:00Z"));
  assertEquals((await m.db.LeadFinderCompany.filter({ id: acme.id }))[0].status, "Rejected");
  await reopenAndRescore(m.db, new Date("2027-12-08T10:00:00Z"));
  assertEquals((await m.db.LeadFinderCompany.filter({ id: acme.id }))[0].status, "New");
});

Deno.test("list ranks best first, filters, and hides brand-new companies without a trigger", async () => {
  const { m, acme, builders } = await seeded();
  await m.db.LeadFinderCompany.update(builders.id, { young: true });
  let l = await list(m.db, {});
  assertEquals(l.rows.some((r: any) => r.id === builders.id), false);
  await m.db.LeadFinderCompany.update(builders.id, { last_trigger: "Moved premises", last_trigger_at: "2026-12-01" });
  l = await list(m.db, {});
  assert(l.rows.some((r: any) => r.id === builders.id));
  for (let i = 1; i < l.rows.length; i++) assert(l.rows[i - 1].score >= l.rows[i].score);
  assertEquals((await list(m.db, { segment: "Professional services" })).rows.map((r: any) => r.id), [acme.id]);
  assertEquals((await list(m.db, { max_distance: 3 })).rows.map((r: any) => r.id), [builders.id]);
  assertEquals((await list(m.db, { town: "stafford" })).total, 3);
  const t = await mondayTask(m.db, NOW);
  assert(t.created);
  assertEquals((await mondayTask(m.db, NOW)).created, false);
});

// ── Triggers and accounts ───────────────────────────────────────────────────
Deno.test("filing history gives triggers in the last 90 days", () => {
  const t = triggersFromFilings([
    { type: "AP01", date: "2026-11-02", description: "appointment-director-company-with-name-date" },
    { type: "AD01", date: "2026-10-01", description: "change-registered-office-address" },
    { type: "PSC01", date: "2026-07-01" }, // too old
    { type: "CS01", date: "2026-11-30" },
  ], NOW);
  assertEquals(t.map((x) => `${x.type} ${x.date}`), ["New director 2026-11-02", "Moved premises 2026-10-01"]);
});

Deno.test("iXBRL accounts: employees and net assets this year and last, growth", () => {
  const html = `<html><xbrli:context id="c1"><xbrli:entity/><xbrli:period><xbrli:startDate>2025-04-01</xbrli:startDate><xbrli:endDate>2026-03-31</xbrli:endDate></xbrli:period></xbrli:context>
  <xbrli:context id="c0"><xbrli:period><xbrli:startDate>2024-04-01</xbrli:startDate><xbrli:endDate>2025-03-31</xbrli:endDate></xbrli:period></xbrli:context>
  <xbrli:context id="i1"><xbrli:period><xbrli:instant>2026-03-31</xbrli:instant></xbrli:period></xbrli:context>
  <xbrli:context id="i0"><xbrli:period><xbrli:instant>2025-03-31</xbrli:instant></xbrli:period></xbrli:context>
  <xbrli:context id="d1"><xbrli:entity><xbrli:segment><xbrldi:explicitMember>x</xbrldi:explicitMember></xbrli:segment></xbrli:entity><xbrli:period><xbrli:instant>2026-03-31</xbrli:instant></xbrli:period></xbrli:context>
  <ix:nonFraction name="core:AverageNumberEmployeesDuringPeriod" contextRef="c1" unitRef="pure" decimals="0">14</ix:nonFraction>
  <ix:nonFraction name="core:AverageNumberEmployeesDuringPeriod" contextRef="c0" unitRef="pure" decimals="0">11</ix:nonFraction>
  <ix:nonFraction name="core:NetAssetsLiabilities" contextRef="d1" unitRef="GBP" scale="0">999,999</ix:nonFraction>
  <ix:nonFraction name="core:NetAssetsLiabilities" contextRef="i1" unitRef="GBP" scale="3" sign="-">12</ix:nonFraction>
  <ix:nonFraction name="core:NetAssetsLiabilities" contextRef="i0" unitRef="GBP" scale="0">5,000</ix:nonFraction></html>`;
  const a = parseAccounts(html);
  assertEquals([a.employees, a.employees_prev, a.net_assets, a.net_assets_prev, a.growth], [14, 11, -12000, 5000, true]);
  assertEquals(parseAccounts("<html></html>").growth, false);
});

Deno.test("Companies House client spaces requests and backs off on 429", async () => {
  const slept: number[] = [];
  let n = 0;
  const f = (async () => (++n === 1 ? new Response("", { status: 429, headers: { "retry-after": "7" } }) : new Response(JSON.stringify({ ok: 1 })))) as unknown as typeof fetch;
  const ch = new CompaniesHouse("k", f, async (ms) => { slept.push(ms); });
  assertEquals(await ch.get("/company/1"), { ok: 1 });
  assert(slept.includes(7000));
});

Deno.test("accounts are fetched from the keyed Document API, following the redirect without the key", async () => {
  assertEquals(documentApiUrl("https://frontend-doc-api.company-information.service.gov.uk/document/abc"), "https://document-api.company-information.service.gov.uk/document/abc");
  assertEquals(documentApiUrl("https://document-api.company-information.service.gov.uk/document/abc"), "https://document-api.company-information.service.gov.uk/document/abc");
  const seen: [string, boolean][] = [];
  const f = (async (url: string, init?: any) => {
    seen.push([url, !!init?.headers?.Authorization]);
    if (url.endsWith("/document/abc")) return new Response(JSON.stringify({ resources: { "application/xhtml+xml": {} } }));
    if (url.endsWith("/document/abc/content")) return new Response(null, { status: 302, headers: { location: "https://s3.example/doc" } });
    return new Response("<html>accounts</html>");
  }) as unknown as typeof fetch;
  const ch = new CompaniesHouse("k", f, async () => {}, 0);
  assertEquals(await ch.accountsDocument("https://frontend-doc-api.company-information.service.gov.uk/document/abc"), "<html>accounts</html>");
  assertEquals(seen, [
    ["https://document-api.company-information.service.gov.uk/document/abc", true],
    ["https://document-api.company-information.service.gov.uk/document/abc/content", true],
    ["https://s3.example/doc", false],
  ]);
});

Deno.test("learning needs 30 closed Lead Finder prospects, then shows win rate by band and factor", async () => {
  const m = memoryDb();
  assertEquals((await learning(m.db)).ready, false);
  for (let i = 0; i < 30; i++) {
    const c = await m.db.Client.create({ company_name: `C${i}`, status: i < 10 ? "Active" : "Prospect", sales_stage: i < 10 ? "Won" : "Lost" });
    await m.db.LeadFinderCompany.create({ company_number: String(i), company_name: `C${i}`, status: "Approved", client_id: c.id, band: i < 15 ? "Hot" : "Cold",
      score_breakdown: i < 10 ? [{ factor: "trigger", points: 20 }] : [] });
  }
  const l: any = await learning(m.db);
  assert(l.ready);
  assertEquals(l.by_band.find((b: any) => b.group === "Hot").rate, 10 / 15);
  const trig = l.by_factor.find((f: any) => f.factor === "trigger");
  assertEquals([trig.with, trig.with_rate, trig.without_rate], [10, 1, 0]);
});

Deno.test("company names lose the capitals but keep initials", () => {
  assertEquals(prettyName("CMH DESIGN & CONSULTANCY SERVICES LIMITED"), "CMH Design & Consultancy Services Limited");
  assertEquals(prettyName("VOLTAGE AJ ELECTRICAL LTD"), "Voltage AJ Electrical Ltd");
  assertEquals(prettyName("THE BANK OF STAFFORD (UK) LTD"), "The Bank of Stafford (UK) Ltd");
  assertEquals(prettyName("SMITH-JONES PLUMBING LTD"), "Smith-Jones Plumbing Ltd");
  assertEquals(prettyName("Already Mixed Ltd"), "Already Mixed Ltd");
});

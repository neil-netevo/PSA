// Prospects as clients: Health Check → prospect, stage history, audiences, CSV import, billing guards.
// Runs without the database or network (in-memory entities, fake postcodes.io):
//   cd server && deno test -A tests/prospects_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  healthCheckLead, onClientChange, prospectIdSet, importProspects, csvToProspects, scoreBand, wonPatch, lostPatch,
  normCompanyNumber, milesBetween, BASE,
} from "../../base44/shared/prospects.ts";
import { resolveAudience, salesRulesMatch, emailConsent } from "../../base44/shared/campaign.ts";

import { memoryDb } from "./memdb.ts";

/** Play the Client trigger the way the server does: for each Client event, run onClientChange (which may add more events). */
async function runTriggers(m: { db: any; events: any[] }, by = "staff@example.com") {
  let i = 0;
  while (i < m.events.length) {
    const e = m.events[i++];
    if (e.event.entity_name === "Client") await onClientChange(m.db, e, by);
  }
  m.events.length = 0;
}

// ── Health Check ────────────────────────────────────────────────────────────
Deno.test("health check from a new company creates an Engaged prospect", async () => {
  const m = memoryDb();
  await m.db.Client.create({ company_name: "Someone Else Ltd", email: "a@else.co.uk", status: "Active", client_ref: "41" });
  const r = await healthCheckLead(m.db, { contact_name: "Jane Smith", company_name: "Acme Accountants", email: "jane@acme.co.uk", phone: "07700 900123", score: 21, rating: "At Risk" });
  assert(r.created);
  const c = (await m.db.Client.filter({ id: r.client.id }))[0];
  assertEquals(c.status, "Prospect");
  assertEquals(c.lead_source, "Health Check");
  assertEquals(c.sales_stage, "Engaged");
  assertEquals(c.client_category, "Business");
  assertEquals(c.legal_form, "Unknown");
  assertEquals([c.first_name, c.last_name, c.mobile], ["Jane", "Smith", "07700 900123"]);
  assertEquals(c.client_ref, "42");
  await runTriggers(m);
  const h = await m.db.SalesStageChange.filter({ client_id: c.id });
  assertEquals(h.length, 1);
  assertEquals([h[0].from_stage, h[0].to_stage], [null, "Engaged"]);
});

Deno.test("health check matching a Targeted prospect by email moves it to Engaged", async () => {
  const m = memoryDb();
  const p = await m.db.Client.create({ company_name: "Brindley Dental", email: "Info@Brindley.co.uk", status: "Prospect", sales_stage: "Targeted" });
  await runTriggers(m);
  const r = await healthCheckLead(m.db, { contact_name: "Sam", company_name: "Something different", email: "info@brindley.co.uk" });
  assert(!r.created);
  assertEquals(r.client.id, p.id);
  assertEquals(r.matched_by, "email");
  assert(r.stage_moved);
  await runTriggers(m);
  const h = await m.db.SalesStageChange.filter({ client_id: p.id }, "created_date");
  assertEquals(h.map((x: any) => `${x.from_stage}>${x.to_stage}`), ["null>Targeted", "Targeted>Engaged"]);
  assertEquals((await m.db.Client.list()).length, 1, "no duplicate client");
});

Deno.test("health check matches by company name, and leaves later stages alone", async () => {
  const m = memoryDb();
  const p = await m.db.Client.create({ company_name: "Hixon Joinery Ltd", status: "Prospect", sales_stage: "Meeting booked" });
  const r = await healthCheckLead(m.db, { contact_name: "Al", company_name: "hixon joinery limited", email: "al@new.co.uk" });
  assertEquals(r.client.id, p.id);
  assertEquals(r.matched_by, "company name");
  assert(!r.stage_moved);
  assertEquals((await m.db.Client.filter({ id: p.id }))[0].sales_stage, "Meeting booked");
});

Deno.test("health check from an existing paying client links to it without touching stages", async () => {
  const m = memoryDb();
  const c = await m.db.Client.create({ company_name: "Paying Co", email: "boss@paying.co.uk", status: "Active" });
  const r = await healthCheckLead(m.db, { contact_name: "Boss", company_name: "Paying Co", email: "boss@paying.co.uk" });
  assertEquals(r.client.id, c.id);
  assert(!r.stage_moved);
  const after = (await m.db.Client.filter({ id: c.id }))[0];
  assertEquals(after.status, "Active");
  assertEquals(after.sales_stage, undefined);
});

// ── Stage history ───────────────────────────────────────────────────────────
Deno.test("stage history: defaults, each change recorded once, stage_changed_at stamped", async () => {
  const m = memoryDb();
  const c = await m.db.Client.create({ company_name: "New Prospect", status: "Prospect" }); // e.g. from the client form, no stage
  await runTriggers(m, "neil@example.com");
  let cur = (await m.db.Client.filter({ id: c.id }))[0];
  assertEquals(cur.sales_stage, "Targeted");
  assertEquals(cur.client_category, "Business");
  assert(cur.stage_changed_at);

  await m.db.Client.update(c.id, { sales_stage: "Meeting booked" }); // edited without stage_changed_at
  await runTriggers(m, "neil@example.com");
  cur = (await m.db.Client.filter({ id: c.id }))[0];
  const rows = await m.db.SalesStageChange.filter({ client_id: c.id }, "created_date");
  assertEquals(rows.map((x: any) => x.to_stage), ["Targeted", "Meeting booked"]);
  assertEquals(rows[1].from_stage, "Targeted");
  assertEquals(rows[1].changed_by, "neil@example.com");
  assertEquals(cur.stage_changed_at, rows[1].changed_at);

  // A replayed or unrelated event adds nothing.
  await onClientChange(m.db, { event: { type: "update", entity_name: "Client", entity_id: c.id }, data: cur, old_data: { ...cur, sales_stage: "Targeted" } });
  await m.db.Client.update(c.id, { phone: "01889 000000" });
  await runTriggers(m);
  assertEquals((await m.db.SalesStageChange.filter({ client_id: c.id })).length, 2);

  // Lost needs a reason, which goes into the history.
  let threw = false;
  try { lostPatch(""); } catch { threw = true; }
  assert(threw, "Lost without a reason is refused");
  await m.db.Client.update(c.id, lostPatch("Price"));
  await runTriggers(m);
  const last = (await m.db.SalesStageChange.filter({ client_id: c.id }, "-created_date", 1))[0];
  assertEquals([last.from_stage, last.to_stage, last.lost_reason], ["Meeting booked", "Lost", "Price"]);
});

Deno.test("mark as won turns a prospect into a normal client", async () => {
  const m = memoryDb();
  const c = await m.db.Client.create({ company_name: "Won Ltd", status: "Prospect", client_type: "Prospect", sales_stage: "Proposal sent" });
  await runTriggers(m);
  const when = new Date(Date.now() + 60_000).toISOString(); // after the Targeted row stamped just now
  await m.db.Client.update(c.id, wonPatch(c, when));
  await runTriggers(m);
  const cur = (await m.db.Client.filter({ id: c.id }))[0];
  assertEquals([cur.status, cur.sales_stage, cur.client_type, cur.won_at, cur.customer_since], ["Active", "Won", "Break/Fix", when, when.slice(0, 10)]);
  const last = (await m.db.SalesStageChange.filter({ client_id: c.id }, "-created_date", 1))[0];
  assertEquals([last.from_stage, last.to_stage, last.changed_at], ["Proposal sent", "Won", when]);
});

// ── Billing and renewal guards ──────────────────────────────────────────────
Deno.test("prospects are left out of billing and renewal runs", async () => {
  const m = memoryDb();
  const paying = await m.db.Client.create({ company_name: "Paying", status: "Active" });
  const prospect = await m.db.Client.create({ company_name: "Prospect", status: "Prospect" });
  const won = await m.db.Client.create({ company_name: "Was prospect", status: "Active", sales_stage: "Won" });
  const ids = await prospectIdSet(m.db, [paying.id, prospect.id, won.id, prospect.id, ""]);
  assertEquals([...ids], [prospect.id]);

  // The functions that bill or send renewal alerts must use the guard.
  const src = (f: string) => Deno.readTextFileSync(new URL(`../../base44/functions/${f}/entry.ts`, import.meta.url));
  const rec = src("processRecurringSchedules");
  assert(/prospectIdSet\(/.test(rec) && /for \(const schedule of billable\)/.test(rec), "recurring invoices skip prospects");
  const ms = src("managedServices");
  assert(/const live = all\.filter\(\(s: any\) => !prospects\.has\(s\.client_id\)\)/.test(ms), "renewal alerts skip prospects");
  assert(/client\.status === 'Prospect'/.test(src("sendOverdueInvoiceReminders")), "overdue reminders skip prospects");
});

// ── Audiences ───────────────────────────────────────────────────────────────
Deno.test("audience: Prospect + Professional services + ST15/ST16/ST17/ST18", async () => {
  const m = memoryDb();
  const mk = (d: any) => m.db.Client.create({ client_category: "Business", ...d });
  const yes1 = await mk({ company_name: "Stone Solicitors", status: "Prospect", segment: "Professional services", postcode: "ST15 8AA", email: "a@stone.co.uk" });
  const yes2 = await mk({ company_name: "Hixon Accountants", status: "Prospect", segment: "Professional services", postcode: "st18 0pq" });
  await mk({ company_name: "Stafford Builders", status: "Prospect", segment: "Trades and construction", postcode: "ST16 1AA" });
  await mk({ company_name: "Paying Solicitors", status: "Active", segment: "Professional services", postcode: "ST17 4AA" });
  await mk({ company_name: "Far Solicitors", status: "Prospect", segment: "Professional services", postcode: "ST1 1AA" });
  await mk({ company_name: "Archived", status: "Prospect", segment: "Professional services", postcode: "ST16 2AA", archived: true });
  const rules = { statuses: ["Prospect"], segments: ["Professional services"], postcode_prefixes: ["ST15", "ST16", "ST17", "ST18"] };
  const got = await resolveAudience({ entities: m.db }, rules);
  assertEquals(got.map((x: any) => x.id).sort(), [yes1.id, yes2.id].sort());
  assertEquals(got.find((x: any) => x.id === yes1.id).reason, "legal_form_unknown", "a prospect without a legal form can't be emailed (Spec 3)");
});

Deno.test("audience: score band, lead score, legal form, stage, source, distance", () => {
  const c = { lead_score: 72, legal_form: "Ltd", sales_stage: "Targeted", lead_source: "Outbound", distance_miles: 8.4, segment: "Healthcare" };
  assert(salesRulesMatch(c, { score_bands: ["Hot"] }));
  assert(!salesRulesMatch(c, { score_bands: ["Warm", "Cold"] }));
  assert(salesRulesMatch(c, { lead_score_min: 70, lead_score_max: 80 }));
  assert(!salesRulesMatch(c, { lead_score_min: 73 }));
  assert(salesRulesMatch(c, { legal_forms: ["Ltd", "LLP"] }));
  assert(salesRulesMatch({}, { legal_forms: ["Unknown"] }), "blank legal form counts as Unknown");
  assert(salesRulesMatch(c, { sales_stages: ["Targeted"], lead_sources: ["Outbound"] }));
  assert(salesRulesMatch(c, { distance_max: 10 }));
  assert(!salesRulesMatch(c, { distance_max: 5 }));
  assert(!salesRulesMatch({ ...c, distance_miles: null }, { distance_max: 50 }), "no distance → left out");
  assertEquals([scoreBand(70), scoreBand(69), scoreBand(45), scoreBand(44), scoreBand(null)], ["Hot", "Warm", "Warm", "Cold", null]);
  assertEquals(emailConsent({ email: "x@y.co.uk", client_category: "Business", status: "Prospect" }).reason, "legal_form_unknown");
  assert(emailConsent({ email: "x@y.co.uk", client_category: "Business", status: "Prospect", legal_form: "Ltd" }).ok);
});

// ── CSV import ──────────────────────────────────────────────────────────────
const fakePostcodes = (async (url: string, init?: any) => {
  const known: Record<string, [number, number]> = { ST162AA: [52.8038, -2.1223], ST150AA: [52.9, -2.15] };
  if (String(url).endsWith("/postcodes")) {
    const { postcodes } = JSON.parse(init.body);
    return new Response(JSON.stringify({ result: postcodes.map((q: string) => ({ query: q, result: known[q] ? { latitude: known[q][0], longitude: known[q][1] } : null })) }));
  }
  return new Response(JSON.stringify({ status: 404 }), { status: 404 });
}) as typeof fetch;

Deno.test("CSV import creates prospects and skips existing company numbers and emails", async () => {
  const m = memoryDb();
  await m.db.Client.create({ company_name: "Already Here", company_number: "01234567", status: "Active", client_ref: "100" });
  await m.db.Client.create({ company_name: "Also Here", email: "hello@there.co.uk", status: "Prospect" });
  const csv = [
    "Company name,Company number,Address,Postcode,Website,Phone,Email,Contact name,Legal form,SIC codes,Segment,Staff count,Lead score,Lead source",
    `"Smith & Co, Accountants",9876543,1 High St,ST16 2AA,smith.co.uk,01785 1,info@smith.co.uk,Ann Smith,Private limited company,69201;69202,professional services,12,72,Outbound`,
    "Dup By Number,1234567,,ST15 0AA,,,,,Ltd,,,,,",
    "Dup By Email,,,,,,HELLO@there.co.uk,,,,,,,",
    ",,no name,,,,,,,,,,,",
    "Dup In File,09876543,,,,,,,,,,,,",
    "Odd Values,,,ZZ99 9ZZ,,,not-an-email,,Wizard,,Space,abc,150,Carrier pigeon",
  ].join("\n");
  const dry = await importProspects(m.db, csv, { dryRun: true, fetcher: fakePostcodes });
  assertEquals(dry.to_create, 2);
  assertEquals(dry.created, 0);
  assertEquals(dry.skipped.map((s: any) => s.company), ["Dup By Number", "Dup By Email", "Dup In File"]);
  assertEquals(dry.errors, [{ line: 5, reason: "No company name" }]);
  assertEquals((await m.db.Client.list()).length, 2, "dry run writes nothing");

  const r = await importProspects(m.db, csv, { fetcher: fakePostcodes });
  assertEquals(r.created, 2);
  const smith = (await m.db.Client.filter({ company_number: "09876543" }))[0];
  assertEquals(smith.company_name, "Smith & Co, Accountants");
  assertEquals([smith.status, smith.sales_stage, smith.legal_form, smith.segment, smith.lead_source, smith.lead_score, smith.staff_count], ["Prospect", "Targeted", "Ltd", "Professional services", "Outbound", 72, 12]);
  assertEquals(smith.sic_codes, ["69201", "69202"]);
  assertEquals([smith.first_name, smith.last_name], ["Ann", "Smith"]);
  assertEquals(smith.distance_miles, milesBetween(BASE, { lat: 52.8038, lng: -2.1223 }));
  assertEquals(smith.client_ref, "101");
  const odd = (await m.db.Client.filter({ company_name: "Odd Values" }))[0];
  assertEquals([odd.email, odd.legal_form, odd.segment, odd.lead_score, odd.lead_source, odd.distance_miles], [undefined, "Unknown", undefined, undefined, "Outbound", undefined]);
  assert(r.warnings.find((w: any) => w.company === "Odd Values").warnings.length >= 4);
  await runTriggers(m);
  assertEquals((await m.db.SalesStageChange.filter({ client_id: smith.id })).map((x: any) => x.to_stage), ["Targeted"]);
});

Deno.test("CSV parsing and company numbers", () => {
  const { rows } = csvToProspects('company,email\r\n"Quote ""Ltd""",a@b.co\r\n');
  assertEquals(rows[0].data.company_name, 'Quote "Ltd"');
  assertEquals([normCompanyNumber("123"), normCompanyNumber("sc 123456"), normCompanyNumber("01234567")], ["00000123", "SC123456", "01234567"]);
  assert(Math.abs(milesBetween(BASE, { lat: 52.8038, lng: -2.1223 }) - 5.5) < 1, "Stafford is about 5-6 miles from Hixon");
});

Deno.test("CSV import keeps an open sales stage from the file; Won and Lost fall back to Targeted", () => {
  const { rows, unknownHeaders } = csvToProspects("company_name,sales_stage\nA Ltd,Engaged\nB Ltd,in sequence\nC Ltd,Won\nD Ltd,\n");
  assertEquals(rows.map((r) => r.data.sales_stage), ["Engaged", "In sequence", undefined, undefined]);
  assertEquals(rows[2].warnings, ['sales stage "Won" can\'t be imported, set to Targeted']);
  assertEquals(unknownHeaders, []);
});

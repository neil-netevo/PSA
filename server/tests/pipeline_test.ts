// Sales pipeline: automatic tasks on stage change, the daily stale-stage checks, conversion maths
// and the Sales weekly report. In memory, no database:
//   cd server && deno test -A tests/pipeline_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { onClientChange } from "../../base44/shared/prospects.ts";
import {
  addWorkingDays, workingDaysBetween, workingDayBefore, stageTasks, dailyChecks, conversionRates, winRates, measures,
  quoteMonthly, salesReport, salesReportHtml, board, saveTargets, loadTargets, targetLabel, staleDays, NURTURE_AUDIENCE,
} from "../../base44/shared/pipeline.ts";
import { memoryDb } from "./memdb.ts";

/** Run the Client trigger like the server: history row, then the stage tasks for it. */
async function runTriggers(m: { db: any; events: any[] }, now: Date) {
  let i = 0;
  while (i < m.events.length) {
    const e = m.events[i++];
    if (e.event.entity_name !== "Client") continue;
    const r: any = await onClientChange(m.db, e, "staff@example.com");
    if (r.history) {
      const [c] = await m.db.Client.filter({ id: e.event.entity_id });
      await stageTasks(m.db, c, r.history, { now, appUrl: "https://psa.example" });
    }
  }
  m.events.length = 0;
}
const prospect = async (m: any, extra: any = {}) => {
  const c = await m.db.Client.create({ company_name: "Acme Ltd", status: "Prospect", city: "Stafford", lead_score: 72, segment: "Professional services", lead_source: "Outbound", ...extra });
  return c;
};
const tasks = async (m: any) => m.db.CRMTask.filter({});

// ── Working days ────────────────────────────────────────────────────────────
Deno.test("working days skip weekends", () => {
  assertEquals(addWorkingDays("2026-12-04", 1), "2026-12-07"); // Fri → Mon
  assertEquals(addWorkingDays("2026-12-07", 3), "2026-12-10");
  assertEquals(workingDayBefore("2026-12-07"), "2026-12-04"); // meeting Monday → prep Friday
  assertEquals(workingDaysBetween("2026-12-01", "2026-12-15"), 10);
  assertEquals(workingDaysBetween("2026-12-15", "2026-12-01"), 0);
  assertEquals(targetLabel(1.5), "1 to 2");
  assertEquals(targetLabel(9), "9");
});

// ── Stage-change tasks ──────────────────────────────────────────────────────
Deno.test("Meeting booked makes one 'Prepare for meeting' task, due the working day before", async () => {
  const m = memoryDb();
  const now = new Date("2026-12-02T10:00:00Z");
  const c = await prospect(m, { website: "acme.co.uk", company_number: "01234567" });
  await m.db.ITHealthCheck.create({ linked_client_id: c.id, check_type: "cyber-essentials", rating: "Close", submitted_at: "2026-11-30T09:00:00Z" });
  await runTriggers(m, now);
  await m.db.Client.update(c.id, { sales_stage: "Meeting booked", stage_changed_at: now.toISOString(), meeting_at: "2026-12-07T10:00:00Z" });
  await runTriggers(m, now);
  const t = await tasks(m);
  assertEquals(t.length, 1);
  assertEquals(t[0].title, "Prepare for meeting: Acme Ltd");
  assertEquals(t[0].due_date, "2026-12-04");
  assertEquals(t[0].client_id, c.id);
  assert(t[0].auto_triggered);
  assert(t[0].notes.includes("/health-check-leads?id="), t[0].notes);
  assert(t[0].notes.includes("https://acme.co.uk"));
  assert(t[0].notes.includes("company/01234567"));

  // Same event replayed, or another save at the same stage: nothing new.
  await m.db.Client.update(c.id, { city: "Stone" });
  await runTriggers(m, now);
  const [ch] = await m.db.SalesStageChange.filter({ to_stage: "Meeting booked" });
  await stageTasks(m.db, (await m.db.Client.filter({ id: c.id }))[0], ch, { now });
  assertEquals((await tasks(m)).length, 1);
});

Deno.test("Meeting booked with no date: prep task next working day, and Companies House search link", async () => {
  const m = memoryDb();
  const now = new Date("2026-12-04T10:00:00Z"); // Friday
  await prospect(m);
  await runTriggers(m, now);
  const [c] = await m.db.Client.filter({});
  await m.db.Client.update(c.id, { sales_stage: "Meeting booked" });
  await runTriggers(m, now);
  const [t] = await tasks(m);
  assertEquals(t.due_date, "2026-12-07");
  assert(t.notes.includes("No meeting date set"));
  assert(t.notes.includes("search/companies?q=Acme%20Ltd"));
});

Deno.test("Proposal sent: review call 3 working days later; Won: review at 30 days and referral at 60", async () => {
  const m = memoryDb();
  const now = new Date("2026-12-03T10:00:00Z"); // Thursday
  await m.db.User.create({ email: "sam@example.com", full_name: "Sam Seller" });
  const c = await prospect(m, { sales_owner: "sam@example.com" });
  await runTriggers(m, now);
  await m.db.Client.update(c.id, { sales_stage: "Proposal sent" });
  await runTriggers(m, now);
  let t = await tasks(m);
  assertEquals(t.length, 1);
  assertEquals(t[0].due_date, "2026-12-08");
  assertEquals(t[0].assigned_to, "Sam Seller");
  await m.db.Client.update(c.id, { sales_stage: "Won", status: "Active", won_at: "2026-12-03T10:00:00Z" });
  await runTriggers(m, now);
  t = await tasks(m);
  const review = t.find((x: any) => x.title.includes("Google review"));
  const referral = t.find((x: any) => x.title.includes("referral"));
  assertEquals(review?.due_date, "2027-01-02");
  assertEquals(referral?.due_date, "2027-02-01");
  // Won again (re-opened then won) does not repeat them.
  await m.db.Client.update(c.id, { sales_stage: "Engaged", status: "Prospect" });
  await runTriggers(m, now);
  await m.db.Client.update(c.id, { sales_stage: "Won", status: "Active" });
  await runTriggers(m, now);
  assertEquals((await tasks(m)).filter((x: any) => x.title.includes("Google review")).length, 1);
});

Deno.test("default task owner comes from the sales targets setting", async () => {
  const m = memoryDb();
  await saveTargets(m.db, { prospects: 250, meetings: 8, proposals: 4, won: 1.5, default_owner: "boss@example.com" });
  assertEquals((await loadTargets(m.db)).prospects, 250);
  const c = await prospect(m);
  await runTriggers(m, new Date("2026-12-03T10:00:00Z"));
  await m.db.Client.update(c.id, { sales_stage: "Proposal sent" });
  await runTriggers(m, new Date("2026-12-03T10:00:00Z"));
  assertEquals((await tasks(m))[0].assigned_to, "boss@example.com");
});

// ── Daily checks ────────────────────────────────────────────────────────────
Deno.test("Engaged 10 working days with no meeting → one follow-up call; 9 days → none", async () => {
  const m = memoryDb();
  const a = await prospect(m, { company_name: "Old Engaged", sales_stage: "Engaged", stage_changed_at: "2026-11-23T09:00:00Z" });
  await prospect(m, { company_name: "New Engaged", sales_stage: "Engaged", stage_changed_at: "2026-11-24T09:00:00Z" });
  const now = new Date("2026-12-07T08:00:00Z"); // Mon: 10 working days after Mon 23 Nov
  let r = await dailyChecks(m.db, { now });
  assertEquals(r.engaged, 1);
  const t = await tasks(m);
  assertEquals(t.length, 1);
  assertEquals(t[0].client_id, a.id);
  r = await dailyChecks(m.db, { now: new Date("2026-12-08T08:00:00Z") });
  assertEquals(r.engaged, 1); // the other one now, the first not again
  assertEquals((await tasks(m)).length, 2);
});

Deno.test("Proposal sent 10 working days → second follow-up, once", async () => {
  const m = memoryDb();
  await prospect(m, { sales_stage: "Proposal sent", stage_changed_at: "2026-11-20T09:00:00Z" });
  const now = new Date("2026-12-04T08:00:00Z");
  assertEquals((await dailyChecks(m.db, { now })).proposal, 1);
  assertEquals((await dailyChecks(m.db, { now })).proposal, 0);
  const [t] = await tasks(m);
  assertEquals(t.priority, "High");
});

Deno.test("renewal month 90 days away → Renewal window task, once per year", async () => {
  const m = memoryDb();
  await prospect(m, { sales_stage: "Targeted", provider_renewal_month: 3, current_it_provider: "OtherIT" });
  await prospect(m, { company_name: "Later", sales_stage: "Targeted", provider_renewal_month: 6 });
  const now = new Date("2026-12-08T08:00:00Z"); // 1 March 2027 is 83 days away; 1 June is not
  assertEquals((await dailyChecks(m.db, { now })).renewal, 1);
  assertEquals((await dailyChecks(m.db, { now })).renewal, 0);
  const [t] = await tasks(m);
  assert(t.title.startsWith("Renewal window: Acme Ltd"), t.title);
});

Deno.test("Lost on Timing → back to Targeted after 6 months, tagged and in the nurture audience", async () => {
  const m = memoryDb();
  const c = await prospect(m, { sales_stage: "Lost", lost_reason: "Timing", stage_changed_at: "2026-06-07T09:00:00Z", tags: ["x"] });
  await prospect(m, { company_name: "Lost on price", sales_stage: "Lost", lost_reason: "Price", stage_changed_at: "2026-01-01T09:00:00Z" });
  assertEquals((await dailyChecks(m.db, { now: new Date("2026-12-06T08:00:00Z") })).renurtured, 0);
  assertEquals((await dailyChecks(m.db, { now: new Date("2026-12-07T08:00:00Z") })).renurtured, 1);
  const [after] = await m.db.Client.filter({ id: c.id });
  assertEquals(after.sales_stage, "Targeted");
  assertEquals(after.lost_reason, null);
  assertEquals(after.tags, ["x", "nurture"]);
  const aud = await m.db.Audience.filter({ name: NURTURE_AUDIENCE });
  assertEquals(aud.length, 1);
  assertEquals(aud[0].rules.tags_any, ["nurture"]);
});

// ── Stale flags on the board ────────────────────────────────────────────────
Deno.test("board flags stale cards (over 14 days, 21 for Proposal sent) and totals proposal value", async () => {
  const m = memoryDb();
  const now = new Date("2026-12-20T12:00:00Z");
  const day = (n: number) => new Date(now.getTime() - n * 86400_000).toISOString();
  await prospect(m, { company_name: "E15", sales_stage: "Engaged", stage_changed_at: day(15) });
  await prospect(m, { company_name: "E14", sales_stage: "Engaged", stage_changed_at: day(14) });
  const p20 = await prospect(m, { company_name: "P20", sales_stage: "Proposal sent", stage_changed_at: day(20) });
  await prospect(m, { company_name: "P22", sales_stage: "Proposal sent", stage_changed_at: day(22) });
  for (let i = 0; i < 25; i++) await prospect(m, { company_name: `T${i}`, sales_stage: "Targeted", lead_score: i, stage_changed_at: day(1) });
  await prospect(m, { company_name: "Lost last month", sales_stage: "Lost", stage_changed_at: "2026-11-20T00:00:00Z" });
  await m.db.Quote.create({ client_id: p20.id, status: "draft", sections: [
    { items: [{ is_monthly_fee: true, total_price: 490 }, { is_monthly_fee: false, total_price: 195 }] },
    { is_optional: true, items: [{ is_monthly_fee: true, total_price: 100 }] },
  ] });
  const b = await board(m.db, {}, now);
  const col = (s: string) => b.columns.find((c: any) => c.stage === s)!;
  const stale = (s: string) => Object.fromEntries(col(s).cards.map((c: any) => [c.company, c.stale]));
  assertEquals(stale("Engaged"), { E15: true, E14: false });
  assertEquals(stale("Proposal sent"), { P20: false, P22: true });
  assertEquals(col("Proposal sent").monthly_value, 490);
  assertEquals(col("Targeted").count, 25);
  assertEquals(col("Targeted").cards.length, 20);
  assertEquals(col("Targeted").cards[0].company, "T24"); // highest score first
  assertEquals(col("Lost").count, 0);
  assertEquals((await board(m.db, { stage: "Targeted" }, now)).columns[0].cards.length, 25);
  assertEquals(staleDays("Proposal sent"), 21);
  assertEquals(quoteMonthly({ sections: [] }), 0);
});

// ── Conversion and win rates ────────────────────────────────────────────────
const ch = (client_id: string, to_stage: string, changed_at: string, from_stage: string | null = "x") => ({ client_id, to_stage, from_stage, changed_at });

Deno.test("conversion rates count the cohort entering a stage and how many reached the next (or later)", () => {
  const since = "2026-10-01T00:00:00Z";
  const rows = [
    ch("a", "Targeted", "2026-10-02T00:00:00Z", null), ch("a", "In sequence", "2026-10-03T00:00:00Z"), ch("a", "Engaged", "2026-10-10T00:00:00Z"),
    ch("a", "Meeting booked", "2026-10-15T00:00:00Z"), ch("a", "Proposal sent", "2026-10-20T00:00:00Z"), ch("a", "Won", "2026-11-01T00:00:00Z"),
    ch("b", "Targeted", "2026-10-02T00:00:00Z", null), ch("b", "Engaged", "2026-10-12T00:00:00Z"), ch("b", "Lost", "2026-10-30T00:00:00Z"),
    ch("c", "Targeted", "2026-10-05T00:00:00Z", null),
    ch("d", "Targeted", "2026-10-05T00:00:00Z", null), ch("d", "Meeting booked", "2026-10-06T00:00:00Z"), // skipped Engaged: still counts
    ch("old", "Targeted", "2026-01-01T00:00:00Z", null), ch("old", "Engaged", "2026-02-01T00:00:00Z"), // before the window
  ];
  const r = conversionRates(rows, since);
  const get = (a: string) => r.find((x) => x.from === a)!;
  assertEquals([get("Targeted").reached, get("Targeted").entered], [3, 4]);
  assertEquals(get("Targeted").rate, 0.75);
  assertEquals([get("Engaged").reached, get("Engaged").entered], [1, 2]);
  assertEquals([get("Meeting booked").reached, get("Meeting booked").entered], [1, 2]);
  assertEquals([get("Proposal sent").reached, get("Proposal sent").entered], [1, 1]);
  assertEquals(conversionRates([], since).every((x) => x.entered === 0 && x.rate === null), true);
});

Deno.test("win rates need 5 closed deals per group", () => {
  const closed = [
    ...Array.from({ length: 5 }, (_, i) => ({ won: i < 2, group: "Hot" })),
    ...Array.from({ length: 4 }, () => ({ won: true, group: "Cold" })),
  ];
  const r = winRates(closed);
  assertEquals(r.find((x) => x.group === "Hot")?.rate, 0.4);
  assertEquals(r.find((x) => x.group === "Cold")?.rate, null);
});

Deno.test("monthly measures: prospects added, first meetings only, proposals, won", () => {
  const rows = [
    ch("a", "Targeted", "2026-12-02T00:00:00Z", null),
    ch("b", "Meeting booked", "2026-11-10T00:00:00Z"), ch("b", "Engaged", "2026-11-20T00:00:00Z"), ch("b", "Meeting booked", "2026-12-03T00:00:00Z"), // second meeting
    ch("c", "Meeting booked", "2026-12-04T00:00:00Z"), ch("c", "Proposal sent", "2026-12-05T00:00:00Z"), ch("c", "Won", "2026-12-06T00:00:00Z"),
  ];
  const r = measures(rows, "2026-12-01T00:00:00Z", "2027-01-01T00:00:00Z");
  assertEquals([r.prospects, r.meetings, r.proposals, r.won], [1, 1, 1, 1]);
});

// ── Report ──────────────────────────────────────────────────────────────────
Deno.test("Sales weekly report works with no data at all", async () => {
  const m = memoryDb();
  const r = await salesReport(m.db, new Date("2026-12-07T07:30:00Z"));
  assertEquals(r.week.label, "2026-11-30 to 2026-12-06");
  assertEquals(r.last_week.prospects, 0);
  assertEquals(r.new_mrr, 0);
  assertEquals(r.time_to_win, null);
  const html = salesReportHtml(r);
  assert(html.includes("no data yet"));
  assert(html.includes("No closed deals"));
  assert(html.includes("1 to 2"));
});

Deno.test("Sales weekly report counts the month and new recurring revenue", async () => {
  const m = memoryDb();
  const now = new Date("2026-12-14T07:30:00Z");
  const c = await prospect(m, { lead_score: 80 });
  await m.db.SalesStageChange.create(ch(c.id, "Targeted", "2026-11-01T00:00:00Z", null));
  await m.db.SalesStageChange.create(ch(c.id, "In sequence", "2026-11-02T00:00:00Z"));
  await m.db.SalesStageChange.create(ch(c.id, "Meeting booked", "2026-12-08T00:00:00Z"));
  await m.db.SalesStageChange.create(ch(c.id, "Won", "2026-12-12T00:00:00Z"));
  const lost = await prospect(m, { company_name: "Gone", lost_reason: "Price" });
  await m.db.SalesStageChange.create(ch(lost.id, "Lost", "2026-12-09T00:00:00Z"));
  await m.db.Quote.create({ client_id: c.id, status: "approved", sections: [{ items: [{ is_monthly_fee: true, total_price: 350 }] }] });
  await m.db.Quote.create({ client_id: c.id, status: "rejected", sections: [{ items: [{ is_monthly_fee: true, total_price: 999 }] }] });
  await m.db.CampaignSend.create({ status: "sent", sent_at: "2026-12-09T09:00:00Z", first_opened_at: "2026-12-09T10:00:00Z" });
  const r = await salesReport(m.db, now);
  assertEquals(r.last_week.meetings, 1);
  assertEquals(r.last_week.won, 1);
  assertEquals(r.last_week.lost_reasons, { Price: 1 });
  assertEquals(r.last_week.emails, 1);
  assertEquals(r.last_week.opens, 1);
  assertEquals(r.month_to_date.won, 1);
  assertEquals(r.new_mrr, 350);
  assertEquals(r.time_to_win?.average_days, 40); // In sequence 2 Nov → Won 12 Dec
  assert(salesReportHtml(r).includes("£350.00 a month"));
});

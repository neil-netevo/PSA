// Spec 4: Cyber Essentials Readiness Check (scoring, prospect, task, quote mapping).
//   cd server && deno test -A tests/healthcheck_test.ts
import { assert, assertEquals, assertThrows } from "jsr:@std/assert@1";
import { memoryDb } from "./memdb.ts";
import {
  CE_QUESTIONS, CE_MAX, DEFAULT_PRICE_LIST, ceQuoteLines, ceQuoteRecord, cleanAbout, normalisePriceList, publicDefinition, scoreCe, scoreItCheck, submitCeCheck,
} from "../../base44/shared/healthChecks.ts";
import { enrolClient, normaliseSequence } from "../../base44/shared/sequences.ts";

const all = (v: number) => Object.fromEntries(CE_QUESTIONS.map((q) => [q.id, v]));
const NOW = new Date("2026-12-08T10:00:00Z");
const about = (x: any = {}) => ({ company_name: "Brindley Dental Ltd", contact_name: "Sam Brindley", email: "sam@brindley.co.uk", phone: "07700 900123", postcode: "st16 2aa",
  staff_count: 8, computer_count: 6, company_type: "Ltd", asked_for_ce: "No", it_provider: "Nobody", marketing_opt_in: false, ...x });

// ── Scoring ─────────────────────────────────────────────────────────────────
Deno.test("13 questions in the five Cyber Essentials areas, scored 2/1/0", () => {
  assertEquals(CE_QUESTIONS.length, 13);
  assertEquals(CE_MAX, 26);
  const def = publicDefinition("cyber-essentials")!;
  assertEquals(def.areas.map((a: any) => a.title), ["Firewalls", "Secure configuration", "Security update management", "User access control", "Malware protection"]);
  assertEquals(def.areas.map((a: any) => a.questions.length), [2, 2, 3, 4, 2]);
  assert(!JSON.stringify(def).includes("price"), "the public definition has no prices");
  for (const q of CE_QUESTIONS) assertEquals(q.options.map((o) => o.value).sort(), [0, 1, 2], q.id);
  assertEquals(CE_QUESTIONS.find((q) => q.id === "up_eol")!.options.find((o) => o.value === 2)!.label, "No", "'Is unsupported software in use?' → No is the good answer");
  assertEquals(publicDefinition("nope"), null);
});

Deno.test("bands: all 2s Likely to pass; no 0s Close; any 0 Not ready yet", () => {
  const pass = scoreCe(all(2));
  assertEquals([pass.band, pass.score, pass.max, pass.gaps], ["Likely to pass", 26, 26, []]);
  assert(pass.areas.every((a) => a.status === "ok" && !a.line.startsWith("Needs")));
  const close = scoreCe({ ...all(2), ua_mfa: 1 });
  assertEquals(close.band, "Close");
  assertEquals(close.areas.find((a) => a.id === "access")!.line, "Nearly there: switch on multi-factor authentication for every cloud service.");
  const notReady = scoreCe({ ...all(2), fw_router: 0, fw_laptops: 1 });
  assertEquals(notReady.band, "Not ready yet");
  assertEquals(notReady.gaps, ["fw_router"]);
  const fw = notReady.areas.find((a) => a.id === "firewalls")!;
  assertEquals([fw.status, fw.line], ["gaps", "Needs fixing: change the router or firewall's default admin password; switch on the built-in firewall on every laptop."]);
  assertEquals(scoreCe(all(1)).band, "Close");
  assertEquals(scoreCe(all(0)).score, 0);
});

Deno.test("answers are checked: every question, 0/1/2 only", () => {
  const { ua_mfa: _, ...missing } = all(2);
  assertThrows(() => scoreCe(missing), Error, "answer every question");
  assertThrows(() => scoreCe({ ...all(2), ua_mfa: 3 }), Error, "answer every question");
  assertThrows(() => scoreCe({ ...all(2), ua_mfa: "" }), Error, "answer every question");
  assertEquals(scoreCe({ ...all(2), ua_mfa: "1" }).band, "Close", "numbers as strings are fine");
});

Deno.test("about the business: required fields", () => {
  assertThrows(() => cleanAbout(about({ email: "nope" })), Error, "valid email");
  assertThrows(() => cleanAbout(about({ staff_count: 0 })), Error, "how many staff");
  assertThrows(() => cleanAbout(about({ company_type: "Plc" })), Error, "company type");
  const a = cleanAbout(about({ marketing_opt_in: "true", asked_for_ce: "Maybe" }));
  assertEquals([a.postcode, a.marketing_opt_in, a.asked_for_ce], ["ST16 2AA", false, "Not sure"], "opt-in only when really ticked");
});

Deno.test("the IT Health Check scoring is unchanged", () => {
  const r = scoreItCheck({ mfa: 0, antivirus: 2, backs_up: 1, user_count: 2 });
  assertEquals([r.score, r.rating], [5, "At Risk"]);
  assertEquals(r.highest_risk_flags, ["No Multi-Factor Authentication in place", "No regular data backup"]);
  assertEquals(scoreItCheck(Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`q${i}`, 2]))).rating, "Good");
});

// ── Submission → prospect and task ──────────────────────────────────────────
Deno.test("new company: Engaged prospect with legal form, staff, postcode; Not ready yet → High task due in 2 days", async () => {
  const m = memoryDb();
  const r = await submitCeCheck(m.db, { answers: { ...all(2), ua_mfa: 0 }, about: about({ company_type: "Partnership" }) }, { now: NOW });
  assert(r.lead.created);
  const [c] = await m.db.Client.filter({ id: r.lead.client.id });
  assertEquals([c.status, c.lead_source, c.sales_stage, c.legal_form, c.staff_count, c.postcode, c.last_trigger],
    ["Prospect", "Health Check", "Engaged", "Partnership", 8, "ST16 2AA", undefined]);
  assert(!c.email_opt_in, "no opt-in unless ticked");
  assertEquals((await m.db.ConsentRecord.list()).length, 0);
  const [task] = await m.db.CRMTask.list();
  assertEquals([task.priority, task.due_date, task.client_id, task.task_type], ["High", "2026-12-10", c.id, "Follow-up"]);
  const [sub] = await m.db.ITHealthCheck.list();
  assertEquals([sub.check_type, sub.rating, sub.score, sub.max_score, sub.linked_client_id, sub.linked_crm_id], ["cyber-essentials", "Not ready yet", 24, 26, c.id, task.id]);
});

Deno.test("asked for Cyber Essentials: trigger set and High priority even when Close; ticked opt-in recorded", async () => {
  const m = memoryDb();
  const r = await submitCeCheck(m.db, { answers: { ...all(2), sc_lock: 1 }, about: about({ asked_for_ce: "Yes", marketing_opt_in: true, company_type: "Other" }) }, { now: NOW });
  const [c] = await m.db.Client.filter({ id: r.lead.client.id });
  assertEquals([c.last_trigger, c.last_trigger_at, c.legal_form], ["Asked for Cyber Essentials", "2026-12-08", "Other"]);
  assert(c.email_opt_in);
  assertEquals((await m.db.ConsentRecord.list())[0].source, "health_check");
  assertEquals(r.task.priority, "High");
});

Deno.test("Close and not asked → Medium (the 'Normal' priority)", async () => {
  const m = memoryDb();
  const r = await submitCeCheck(m.db, { answers: { ...all(2), sc_lock: 1 }, about: about() }, { now: NOW });
  assertEquals(r.task.priority, "Medium");
  const r2 = await submitCeCheck(memoryDb().db, { answers: all(2), about: about() }, { now: NOW });
  assertEquals([r2.result.band, r2.task.priority], ["Likely to pass", "Medium"]);
});

Deno.test("matches a Targeted prospect by email: Engaged, sequence stopped (Health Check), blanks filled, staff entries kept", async () => {
  const m = memoryDb();
  const p = await m.db.Client.create({ company_name: "Brindley Dental", email: "Sam@Brindley.co.uk", status: "Prospect", client_category: "Business", sales_stage: "Targeted", legal_form: "Unknown", postcode: "ST17 4AA" });
  const t = await m.db.CampaignTemplate.create({ name: "x", is_marketing: true, is_active: true });
  const seq = await m.db.Sequence.create({ ...normaliseSequence({ name: "Seq", steps: [{ kind: "email", template_id: t.id }] }) });
  await m.db.Client.update(p.id, { legal_form: "Ltd" });
  assert((await enrolClient(m.db, seq, (await m.db.Client.filter({ id: p.id }))[0], { via: "manual", by: "x" })).ok);
  await m.db.Client.update(p.id, { legal_form: "Unknown" });
  const r = await submitCeCheck(m.db, { answers: all(2), about: about({ company_name: "Something else", company_type: "Ltd" }) }, { now: NOW });
  assertEquals([r.lead.created, r.lead.matched_by, r.lead.client.id], [false, "email", p.id]);
  const [c] = await m.db.Client.filter({ id: p.id });
  assertEquals([c.sales_stage, c.legal_form, c.staff_count, c.postcode], ["Engaged", "Ltd", 8, "ST17 4AA"]);
  const [e] = await m.db.SequenceEnrollment.list();
  assertEquals([e.status, e.stop_reason], ["Stopped", "Health Check"]);
  assertEquals((await m.db.Client.list()).length, 1, "no duplicate client");
});

Deno.test("an existing paying client is linked but its stage and legal form are left alone", async () => {
  const m = memoryDb();
  const c0 = await m.db.Client.create({ company_name: "Paying Co", email: "boss@paying.co.uk", status: "Active", client_category: "Business", legal_form: "LLP", staff_count: 30 });
  const r = await submitCeCheck(m.db, { answers: all(1), about: about({ email: "boss@paying.co.uk", company_type: "Ltd", asked_for_ce: "Yes" }) }, { now: NOW });
  const [c] = await m.db.Client.filter({ id: c0.id });
  assertEquals([r.lead.client.id, c.status, c.sales_stage, c.legal_form, c.staff_count, c.last_trigger], [c0.id, "Active", undefined, "LLP", 30, "Asked for Cyber Essentials"]);
});

// ── Draft quote ─────────────────────────────────────────────────────────────
Deno.test("quote: managed service sized to computers (else staff); one-off lines only for 0 answers, once each", () => {
  const prices = normalisePriceList({});
  const sub = { answers: { ...all(2), fw_router: 0, fw_laptops: 0, ua_mfa: 0, up_14days: 1, sc_unused: 0, ua_leavers: 0 }, about: { staff_count: 8, computer_count: 6 } };
  const lines = ceQuoteLines(sub, prices);
  assertEquals(lines.map((l) => [l.key, l.quantity, l.unit_price]), [["managed", 6, 70], ["firewall_review", 1, 195], ["account_audit", 1, 145], ["mfa_rollout", 1, 245]]);
  assert(lines[0].monthly);
  assertEquals(lines.find((l) => l.key === "firewall_review")!.from, ["fw_router", "fw_laptops"]);
  assert(!lines.some((l) => l.key === "device_policy"), "a 1 (partly) doesn't add a one-off line");
  assertEquals(ceQuoteLines({ answers: all(2), about: { staff_count: 8 } }, prices).map((l) => [l.key, l.quantity]), [["managed", 8]], "no computers given → staff; no gaps → no one-off lines");
  assertEquals(ceQuoteLines({ answers: all(2), about: {} }, prices)[0].quantity, 1);
});

Deno.test("quote: Cyber Essentials preparation only when ticked, as an optional section; certification fee never quoted", () => {
  const prices = normalisePriceList({ ce_prep: { price: 450 } });
  assert(!ceQuoteLines({ answers: all(0), about: { staff_count: 3 } }, prices).some((l) => l.key === "ce_prep"), "off by default");
  const lines = ceQuoteLines({ answers: { ...all(2), mw_app_stores: 0 }, about: { staff_count: 3, computer_count: 4 } }, prices, { includePrep: true });
  const q = ceQuoteRecord({ id: "hc1", linked_client_id: "c1", company_name: "Acme Ltd", contact_name: "Ann", rating: "Not ready yet", score: 24, max_score: 26, about: { computer_count: 4 } }, lines,
    { vatRate: 0, quoteNumber: "NET-2026-1208-1234", today: "2026-12-08" });
  assertEquals(q.sections.map((s: any) => [s.title, s.is_optional, s.section_total]),
    [["Managed IT support (monthly)", false, 280], ["One-off work to close the gaps", false, 145], ["Optional: Cyber Essentials preparation support", true, 450]]);
  assertEquals([q.subtotal, q.total, q.status, q.client_id, q.valid_until], [425, 425, "draft", "c1", "2027-01-07"], "optional section not in the totals");
  const m = q.sections[0].items[0];
  assertEquals([m.quantity, m.unit_price, m.is_monthly_fee, m.monthly_price_inc_vat], [4, 70, true, 280]);
  assert(!JSON.stringify(q).match(/certification fee[^.]*£/i), "no price for the certification fee");
  assert(q.intro_text.includes("paid directly to the certification body"));
  const vat = ceQuoteRecord({ id: "x", linked_client_id: "c", company_name: "A", contact_name: "B", rating: "Close", score: 20 }, lines.slice(0, 1), { vatRate: 20, quoteNumber: "N", today: "2026-12-08" });
  assertEquals([vat.subtotal, vat.vat_amount, vat.total, vat.sections[0].items[0].monthly_price_inc_vat], [280, 56, 336, 336]);
});

Deno.test("price list: Neil's edits kept, blanks fall back to defaults", () => {
  const p = normalisePriceList({ managed: { price: "72.50" }, gaps: { mfa_rollout: { name: "MFA set-up", price: -5 } } });
  assertEquals([p.managed.price, p.managed.name, p.gaps.mfa_rollout.name, p.gaps.mfa_rollout.price, p.gaps.firewall_review.price], [72.5, DEFAULT_PRICE_LIST.managed.name, "MFA set-up", 0, 195]);
});

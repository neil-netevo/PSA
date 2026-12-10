// AI sales assistant (Spec 7), without the database or network: Claude is a stub that returns
// canned JSON, so these test what the PSA does with Claude's answers.
//   cd server && deno test -A tests/sales_assistant_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { memoryDb } from "./memdb.ts";
import {
  applyTriage, buildCallList, DEFAULT_ASSISTANT, dailyRules, discardDraft, factCheckOpeningLine, learningFallback, morningSummary, numbersCheck,
  openingLine, priceCheck, rankCalls, callCandidates, recordOutcome, repliesToApprove, sendApprovedReply, sendVoicemailEmail, triageReply,
  draftOpeningLines, approveOpeningLine, loadStarterTemplates, normaliseAssistant, twoSlots, writeBriefs, weeklyLearning,
} from "../../base44/shared/salesAssistant.ts";
import { claudeJson, costUsd, monthSpend, strictSchema } from "../../base44/shared/aiClient.ts";
import { prospectVars } from "../../base44/shared/prospectEmail.ts";
import { STARTER_EMAILS } from "../../base44/shared/salesContent.ts";

const TUE = new Date("2026-12-08T07:30:00Z"); // Tuesday, UK time = UTC in December
const WED = new Date("2026-12-09T07:30:00Z");
const day = (d: Date, n: number) => new Date(d.getTime() + n * 86400_000);

/** A stub Claude: answers with `json` (or a function of the request) and records every request. */
function stub(json: any, extra: any = {}) {
  const calls: any[] = [];
  const call = async (body: any, betas: string[]) => {
    calls.push({ body, betas });
    const data = typeof json === "function" ? json(body) : json;
    return { model: "claude-opus-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(data) }], usage: { input_tokens: 1000, output_tokens: 200 }, ...extra };
  };
  return { call, calls };
}
const ai = (call: any, settings: any = {}) => ({ call, settings: normaliseAssistant({ ...settings }) });

async function prospect(db: any, f: any = {}) {
  return db.Client.create({ company_name: "Stone Solicitors Ltd", first_name: "Sam", email: "sam@stonesolicitors.co.uk", phone: "01785 111111", status: "Prospect", client_category: "Business", legal_form: "Ltd", sales_stage: "In sequence", city: "Stone", segment: "Professional services", tags: [], ...f });
}
async function reply(db: any, c: any, f: any = {}) {
  const task = await db.CRMTask.create({ client_id: c.id, title: `Reply from ${c.company_name}: follow up`, task_type: "Follow-up", contact_method: "Phone Call", status: "Pending", priority: "High", due_date: "2026-12-09" });
  return db.CampaignReply.create({ status: "matched", kind: "reply", client_id: c.id, client_name: c.company_name, from: `Sam <${c.email}>`, subject: "Re: client data at Stone Solicitors", text: "Thanks Neil, yes please, could you come in next week?", snippet: "Thanks Neil", received_at: TUE.toISOString(), task_id: task.id, ...f });
}

// ── Claude client ───────────────────────────────────────────────────────────
Deno.test("claude call: model, adaptive thinking, effort, structured output, fallback beta; logged with tokens and cost", async () => {
  const { db } = memoryDb();
  const s = stub({ opening_line: "x", facts_used: [] });
  const r = await claudeJson(db, { job: "test", essential: true, system: "sys", prompt: "hello", schema: { type: "object", properties: { a: { type: "string" } } }, effort: "low", call: s.call, now: TUE });
  assert(r.ok);
  const b = s.calls[0].body;
  assertEquals(b.model, "claude-opus-5-5");
  assertEquals(b.thinking, { type: "adaptive" });
  assertEquals(b.output_config.effort, "low");
  assertEquals(b.output_config.format.type, "json_schema");
  assertEquals(b.output_config.format.schema.additionalProperties, false);
  assertEquals(b.fallbacks, "default");
  assertEquals(s.calls[0].betas, ["server-side-fallback-2026-07-01"]);
  assert(!b.messages.some((m: any) => m.role === "assistant"), "no prefill");
  const [log] = await db.AIUsageLog.list();
  assertEquals(log.input_tokens, 1000);
  assertEquals(log.output_tokens, 200);
  assertEquals(log.cost_usd, costUsd("claude-opus-5-5", { input_tokens: 1000, output_tokens: 200 }));
  assertEquals(log.cost_usd, 0.008);
  assert(log.prompt.includes("hello"));
});

Deno.test("claude call: a refusal or truncation is an error, not content", async () => {
  const { db } = memoryDb();
  const r1 = await claudeJson(db, { job: "t", essential: true, system: "", prompt: "", schema: { type: "object", properties: {} }, effort: "low", call: stub({}, { stop_reason: "refusal", stop_details: { category: "cyber" } }).call });
  assert(!r1.ok && r1.error.includes("declined"));
  const r2 = await claudeJson(db, { job: "t", essential: true, system: "", prompt: "", schema: { type: "object", properties: {} }, effort: "low", call: stub({}, { stop_reason: "max_tokens" }).call });
  assert(!r2.ok);
});

Deno.test("monthly cap pauses non-essential jobs only", async () => {
  const { db } = memoryDb();
  await db.AIUsageLog.create({ at: TUE.toISOString(), job: "call_brief", cost_gbp: 20.5, cost_usd: 26 });
  const s = stub({ paragraph: "ok" });
  const capped = await claudeJson(db, { job: "weekly_learning", essential: false, cap_gbp: 20, system: "", prompt: "", schema: { type: "object", properties: {} }, effort: "low", call: s.call, now: TUE });
  assert(!capped.ok && capped.paused);
  assertEquals(s.calls.length, 0);
  const essential = await claudeJson(db, { job: "reply_triage", essential: true, cap_gbp: 20, system: "", prompt: "", schema: { type: "object", properties: {} }, effort: "low", call: s.call, now: TUE });
  assert(essential.ok);
  assertEquals((await monthSpend(db, TUE)).calls, 2);
});

Deno.test("strict schema: every object closed and fully required", () => {
  const s = strictSchema({ type: "object", properties: { a: { type: "object", properties: { b: { type: "string" } } }, c: { anyOf: [{ type: "string" }, { type: "null" }] } } });
  assertEquals(s.required, ["a", "c"]);
  assertEquals(s.properties.a.additionalProperties, false);
  assertEquals(s.properties.a.required, ["b"]);
});

// ── 1b. Opening lines ───────────────────────────────────────────────────────
const INPUT = { company: "Stone Solicitors Ltd", trigger: "Moved registered office to Stone Business Park, Stone ST15 0SA", segment: "Professional services", town: "Stone" };

Deno.test("opening line fact check", () => {
  assertEquals(factCheckOpeningLine("Congratulations on the move to Stone Business Park.", ["Moved registered office to Stone Business Park"], INPUT), null);
  assert(factCheckOpeningLine("Congratulations on 20 years in Stone.", ["Stone"], INPUT)?.includes("20"));
  assert(factCheckOpeningLine("Congratulations on the move to Stafford.", ["Moved registered office"], INPUT)?.includes("Stafford"));
  assert(factCheckOpeningLine("Congratulations on the move.", ["Won an award"], INPUT)?.includes("not in the data"));
  assert(factCheckOpeningLine("Nice move.", [], INPUT)?.includes("no facts"));
  assert(factCheckOpeningLine("word ".repeat(26), ["Stone"], INPUT)?.includes("25"));
});

Deno.test("opening line: no trigger means no Claude call; invented facts are rejected", async () => {
  const { db } = memoryDb();
  const s = stub({ opening_line: "Congratulations on the move to Stone Business Park.", facts_used: ["Stone Business Park"] });
  assertEquals((await openingLine(db, { ...INPUT, trigger: "" }, ai(s.call))).status, "empty");
  assertEquals(s.calls.length, 0);
  const ok = await openingLine(db, INPUT, ai(s.call));
  assertEquals(ok.status, "ok");
  assertEquals(s.calls[0].body.output_config.effort, "medium");
  const bad = await openingLine(db, INPUT, ai(stub({ opening_line: "Congratulations on winning the Staffordshire Business Award.", facts_used: ["Staffordshire Business Award"] }).call));
  assertEquals(bad.status, "rejected");
  assertEquals(bad.line, "");
});

Deno.test("opening line merges into email 1 only once approved, and is copied on the enrolment", async () => {
  const { db } = memoryDb();
  const c = await prospect(db, { last_trigger: INPUT.trigger, sales_stage: "Targeted" });
  await draftOpeningLines(db, [c.id], ai(stub({ opening_line: "Congratulations on the move to Stone Business Park.", facts_used: ["Stone Business Park"] }).call));
  let [cur] = await db.Client.filter({ id: c.id });
  assertEquals(cur.opening_line_status, "draft");
  assertEquals(prospectVars(cur, "https://portal").opening_line, "", "a draft isn't used");
  await approveOpeningLine(db, c.id, "Congratulations on the move to Stone Business Park.", "neil@example.com");
  [cur] = await db.Client.filter({ id: c.id });
  assertEquals(prospectVars(cur, "https://portal").opening_line, "Congratulations on the move to Stone Business Park.");
});

// ── 2/3a. Daily rules ───────────────────────────────────────────────────────
Deno.test("rules: sequence completed with no engagement goes back to Targeted after 7 days, with re-contact in 6 months and the newsletter", async () => {
  const { db } = memoryDb();
  const quiet = await prospect(db);
  const keen = await prospect(db, { company_name: "Keen Ltd", email: "a@keen.co.uk" });
  const e1 = await db.SequenceEnrollment.create({ client_id: quiet.id, sequence_id: "s", status: "Completed", ended_at: day(TUE, -8).toISOString() });
  await db.SequenceEnrollment.create({ client_id: keen.id, sequence_id: "s", status: "Completed", ended_at: day(TUE, -8).toISOString(), engagement_alert_at: day(TUE, -20).toISOString() });
  const recent = await prospect(db, { company_name: "Recent Ltd", email: "a@recent.co.uk" });
  await db.SequenceEnrollment.create({ client_id: recent.id, sequence_id: "s", status: "Completed", ended_at: day(TUE, -3).toISOString() });
  const r = await dailyRules(db, TUE);
  assertEquals(r.returned_to_targeted, 1);
  const [q] = await db.Client.filter({ id: quiet.id });
  assertEquals(q.sales_stage, "Targeted");
  assertEquals(q.recontact_date, "2027-06-08");
  assert(q.tags.includes("nurture"));
  assertEquals((await db.Client.filter({ id: keen.id }))[0].sales_stage, "In sequence");
  assertEquals((await db.Client.filter({ id: recent.id }))[0].sales_stage, "In sequence", "not before 7 days");
  assert((await db.SequenceEnrollment.filter({ id: e1.id }))[0].aftercare_at);
  assertEquals((await db.Audience.list()).length, 1);
  // Six months on, a re-contact task.
  const later = await dailyRules(db, new Date("2027-06-08T06:30:00Z"));
  assertEquals(later.recontact_tasks, 1);
  assertEquals((await dailyRules(db, new Date("2027-06-08T06:30:00Z"))).recontact_tasks, 0, "once");
});

// ── 3b. Replies ─────────────────────────────────────────────────────────────
const answer = (category: string, f: any = {}) => ({ category, summary: `They said ${category}`, suggested_stage: "unchanged", follow_up_date: null, lost_reason: "", referred_contact: { name: "", email: "" }, draft_reply: "Thanks for getting back to me.", ...f });

Deno.test("each reply category: the right action, a draft waiting for approval, never sent", async () => {
  const cases: [string, any, (db: any, c: any, rep: any, r: any) => Promise<void>][] = [
    ["interested", {}, async (db, c, rep) => {
      assertEquals((await db.Client.filter({ id: c.id }))[0].sales_stage, "Engaged");
      const [t] = await db.CRMTask.filter({ id: rep.task_id });
      assertEquals([t.priority, t.due_date], ["High", "2026-12-08"]);
    }],
    ["question", {}, async (db, c) => { assertEquals((await db.Client.filter({ id: c.id }))[0].sales_stage, "Engaged"); }],
    ["not_now", { follow_up_date: "2027-03-01" }, async (db, c) => {
      assertEquals((await db.Client.filter({ id: c.id }))[0].recontact_date, "2027-03-01");
      assert((await db.CRMTask.filter({ due_date: "2027-03-01" })).length === 1);
    }],
    ["not_interested", { lost_reason: "Stayed with current provider" }, async (db, c) => {
      const [x] = await db.Client.filter({ id: c.id });
      assertEquals([x.sales_stage, x.lost_reason], ["Lost", "Stayed with current provider"]);
    }],
    ["wrong_person", {}, async (db, c) => { assert((await db.CRMTask.filter({ client_id: c.id })).some((t: any) => t.title.startsWith("Add new contact"))); }],
    ["referral", { referred_contact: { name: "Jo Bloggs", email: "jo@stonesolicitors.co.uk" } }, async (db, c) => {
      assert((await db.CRMTask.filter({ client_id: c.id })).some((t: any) => t.title.includes("Jo Bloggs")));
    }],
    ["unsubscribe", { draft_reply: "Sorry to bother you" }, async (db, c) => {
      assertEquals((await db.Client.filter({ id: c.id }))[0].marketing_email_opt_out, true);
    }],
    ["out_of_office", { follow_up_date: "2026-12-14", draft_reply: "Enjoy your break" }, async (db, c) => {
      assert((await db.CRMTask.filter({ client_id: c.id, due_date: "2026-12-14" })).length === 1);
    }],
    ["other", {}, async () => {}],
  ];
  for (const [cat, extra, check] of cases) {
    const { db } = memoryDb();
    const c = await prospect(db);
    const rep = await reply(db, c);
    const s = stub(answer(cat, extra));
    const sent: any[] = [];
    const r: any = await triageReply(db, rep.id, ai(s.call), { now: TUE });
    assertEquals(r.category, cat);
    const [after] = await db.CampaignReply.filter({ id: rep.id });
    assertEquals(after.ai_category, cat);
    if (cat === "unsubscribe" || cat === "out_of_office") {
      assertEquals(after.draft_status, null, `${cat}: no draft`);
      assertEquals(after.draft_reply, null);
    } else {
      assertEquals(after.draft_status, "pending", `${cat}: draft waits for approval`);
    }
    await check(db, c, rep, r);
    assertEquals(sent.length, 0);
    assertEquals((await db.ClientCommsLog.filter({ direction: "Outbound" })).length, 0, `${cat}: nothing sent`);
    assert(s.calls[0].body.messages[0].content.includes("Thanks Neil"), "the reply text is in the prompt");
    assert(s.calls[0].body.system.includes("Only state facts"), "fact rules in every prompt");
  }
});

Deno.test("interested replies get two real times to offer; a draft quoting another price is dropped", async () => {
  const slots = twoSlots(TUE);
  assertEquals(slots, ["Wednesday 9 December at 10am", "Thursday 10 December at 2pm"]);
  const { db } = memoryDb();
  const c = await prospect(db);
  const rep = await reply(db, c);
  const s = stub(answer("interested", { draft_reply: "Our setup fee is £350, then £70 per user." }));
  await triageReply(db, rep.id, ai(s.call), { now: TUE });
  assert(s.calls[0].body.messages[0].content.includes(slots[0]));
  const [after] = await db.CampaignReply.filter({ id: rep.id });
  assertEquals(after.draft_status, null);
  assert(after.ai_note.includes("£350"));
  assertEquals(priceCheck("about £70 per user per month"), null);
});

Deno.test("Claude unavailable: the reply is marked for Neil to read and nothing else happens", async () => {
  const { db } = memoryDb();
  const c = await prospect(db);
  const rep = await reply(db, c);
  const r: any = await triageReply(db, rep.id, ai(async () => { throw new Error("Claude request failed: overloaded"); }), { now: TUE });
  assert(r.error);
  const s = await morningSummary(db, TUE);
  assertEquals(s.counts.unclassified, 1);
});

Deno.test("a drafted reply goes out only when Neil sends it, edited, through the sender", async () => {
  const { db } = memoryDb();
  const c = await prospect(db);
  const rep = await reply(db, c);
  await triageReply(db, rep.id, ai(stub(answer("interested")).call), { now: TUE });
  assertEquals((await repliesToApprove(db)).length, 1);
  const sent: any[] = [];
  const r = await sendApprovedReply(db, rep.id, { text: "Thanks Sam. Would Wednesday at 10am suit?", by: "neil@example.com", send: async (p) => { sent.push(p); }, now: TUE });
  assertEquals(r.to, "sam@stonesolicitors.co.uk");
  assertEquals(sent.length, 1);
  assertEquals(sent[0].subject, "Re: client data at Stone Solicitors");
  assert(sent[0].body.includes("Hi Sam") && sent[0].body.includes("Wednesday at 10am"));
  assertEquals((await repliesToApprove(db)).length, 0);
  let again = false; try { await sendApprovedReply(db, rep.id, { text: "x", by: "n", send: async () => {} }); } catch { again = true; }
  assert(again, "can't send twice");
  // Discarded drafts can't be sent.
  const rep2 = await reply(db, c, { text: "Not now thanks" });
  await triageReply(db, rep2.id, ai(stub(answer("not_now")).call), { now: TUE });
  await discardDraft(db, rep2.id, "neil@example.com");
  let refused = false; try { await sendApprovedReply(db, rep2.id, { text: "x", by: "n", send: async () => { sent.push(1); } }); } catch { refused = true; }
  assert(refused);
  assertEquals(sent.length, 1);
});

// ── 4. Call list ────────────────────────────────────────────────────────────
async function callSetup() {
  const m = memoryDb();
  const { db } = m;
  const mk = async (name: string, f: any = {}) => prospect(db, { company_name: name, email: `info@${name.toLowerCase().replace(/\W/g, "")}.co.uk`, ...f });
  const task = (c: any, title: string, f: any = {}) => db.CRMTask.create({ client_id: c.id, title, task_type: "Follow-up", contact_method: "Phone Call", status: "Pending", priority: "Medium", due_date: "2026-12-08", ...f });
  const hot = await mk("Hot Ltd", { lead_score: 80, last_trigger: "New director appointed", last_trigger_at: "2026-11-20", sales_stage: "Targeted" });
  const stale = await mk("Stale Ltd", { sales_stage: "Engaged" }); await task(stale, "Follow-up call: Stale Ltd (Engaged 10 working days, no meeting)", { auto_key: "engaged_stale:1" });
  const prop = await mk("Proposal Ltd", { sales_stage: "Proposal sent" }); await task(prop, "Review call: proposal for Proposal Ltd", { auto_key: "proposal_review:1" });
  const eng = await mk("Opened Ltd"); await task(eng, "Call Opened Ltd: opened twice (Prof services)", { priority: "High" });
  const rep = await mk("Replied Ltd", { sales_stage: "Engaged" }); await task(rep, "Reply from Replied Ltd: follow up", { priority: "High" });
  const hc = await mk("Checked Ltd", { sales_stage: "Engaged" }); await task(hc, "Cyber Essentials check follow-up — Checked Ltd (Not ready yet)", { priority: "High" });
  const nophone = await mk("No Phone Ltd", { phone: "" }); await task(nophone, "Call No Phone Ltd: clicked a link (x)");
  const unsub = await mk("Unsub Ltd", { marketing_email_opt_out: true }); await task(unsub, "Call Unsub Ltd: clicked a link (x)");
  const future = await mk("Future Ltd"); await task(future, "Call Future Ltd: clicked a link (x)", { due_date: "2026-12-20" });
  return { ...m, hot, stale, prop, eng, rep, hc, nophone, unsub, future };
}

Deno.test("call list ranking: Health Check, replied, engagement, proposal, stale, Hot trigger; no phone and unsubscribed left off; capped", async () => {
  const m = await callSetup();
  const r = rankCalls(await callCandidates(m.db, TUE), 12);
  assertEquals(r.list.map((x: any) => x.client.company_name), ["Checked Ltd", "Replied Ltd", "Opened Ltd", "Proposal Ltd", "Stale Ltd", "Hot Ltd"]);
  assertEquals(r.no_phone, 1);
  assertEquals(rankCalls(await callCandidates(m.db, TUE), 4).list.length, 4);
  assertEquals(rankCalls(await callCandidates(m.db, TUE), 4).more, 2);
});

Deno.test("call list: built once a day with briefs; outcomes update the task and stage", async () => {
  const m = await callSetup();
  const settings = normaliseAssistant({ call_cap: 12 });
  const built = await buildCallList(m.db, { settings, now: TUE });
  assertEquals(built.items.length, 6);
  assertEquals((await buildCallList(m.db, { settings, now: TUE })).built, false);
  const s = stub({ call_type: "health_check", why_now: "Submitted the readiness check", what_they_have_seen: "none", opener: "Hi, it's Neil.", questions: ["a?", "b?", "c?"], likely_objection: "x", goal: "book the free check" });
  await writeBriefs(m.db, "2026-12-08", ai(s.call, settings));
  const items = await m.db.CallListItem.filter({ date: "2026-12-08" }, "position");
  assert(items.every((x: any) => x.brief_status === "done" && x.brief.questions.length === 2));
  assert(s.calls[0].body.messages[0].content.includes("Call script library"));
  const byName = (n: string) => items.find((x: any) => x.client_name === n);

  // Booked: stage, meeting date, task done.
  await recordOutcome(m.db, byName("Checked Ltd").id, "Booked", { by: "neil", meeting_at: "2026-12-15T10:00:00Z", now: TUE });
  const [hc] = await m.db.Client.filter({ id: m.hc.id });
  assertEquals([hc.sales_stage, hc.meeting_at], ["Meeting booked", "2026-12-15T10:00:00.000Z"]);
  assertEquals((await m.db.CRMTask.filter({ client_id: m.hc.id }))[0].status, "Completed");
  // Call back: task moved.
  await recordOutcome(m.db, byName("Replied Ltd").id, "Call back", { by: "neil", date: "2026-12-11", now: TUE });
  assertEquals((await m.db.CRMTask.filter({ client_id: m.rep.id }))[0].due_date, "2026-12-11");
  // Not interested: Lost.
  await recordOutcome(m.db, byName("Proposal Ltd").id, "Not interested", { by: "neil", now: TUE });
  assertEquals((await m.db.Client.filter({ id: m.prop.id }))[0].sales_stage, "Lost");
  // Not now: re-contact in 6 months.
  await recordOutcome(m.db, byName("Stale Ltd").id, "Not now", { by: "neil", now: TUE });
  assertEquals((await m.db.Client.filter({ id: m.stale.id }))[0].recontact_date, "2027-06-08");
  // Wrong person: a task to find the right one.
  await recordOutcome(m.db, byName("Hot Ltd").id, "Wrong person", { by: "neil", now: TUE });
  assert((await m.db.CRMTask.filter({ client_id: m.hot.id })).some((t: any) => t.title.startsWith("Find the right contact")));
  // Voicemail: the follow-up email waits for Neil to confirm.
  const sent: any[] = [];
  const vm = await recordOutcome(m.db, byName("Opened Ltd").id, "Voicemail left", { by: "neil", settings: DEFAULT_ASSISTANT, now: TUE });
  assert(vm.voicemail_email.text.includes("the email I sent"));
  assertEquals(sent.length, 0);
  await sendVoicemailEmail(m.db, byName("Opened Ltd").id, { text: vm.voicemail_email.text, by: "neil", send: async (p) => { sent.push(p); } });
  assertEquals(sent.length, 1);
  assertEquals((await m.db.ClientCommsLog.filter({ channel: "Phone Call" })).length, 5);
});

Deno.test("no answer: back on the next block's list, at most three times", async () => {
  const { db } = memoryDb();
  const c = await prospect(db, { sales_stage: "Engaged" });
  await db.CRMTask.create({ client_id: c.id, title: "Reply from Stone Solicitors Ltd: follow up", task_type: "Follow-up", contact_method: "Phone Call", status: "Pending", priority: "High", due_date: "2026-12-01" });
  const settings = normaliseAssistant({});
  let now = TUE;
  for (let i = 1; i <= 3; i++) {
    const r = await buildCallList(db, { settings, now });
    assertEquals(r.items.length, 1, `try ${i}`);
    await recordOutcome(db, r.items[0].id, "No answer", { by: "neil", now });
    now = day(now, 2);
  }
  const items = await db.CallListItem.list("date");
  assertEquals(items.map((x: any) => x.attempts), [1, 2, 3]);
  // The task is still pending, but after three no-answers the carried item doesn't come back on its own.
  const cands = await callCandidates(db, now);
  assertEquals(cands.filter((x) => x.carried_from).length, 0);
});

// ── 3c / 5. Summary and learning ────────────────────────────────────────────
Deno.test("morning summary is under 150 words", async () => {
  const m = await callSetup();
  await buildCallList(m.db, { settings: normaliseAssistant({}), now: TUE });
  await m.db.Client.update(m.hc.id, { meeting_at: "2026-12-10T10:00:00Z" });
  const s = await morningSummary(m.db, TUE, "https://psa.example");
  assert(s.text.split(/\s+/).length < 150);
  assertEquals(s.counts.calls_today, 6);
  assertEquals(s.counts.meetings_this_week, 1);
});

Deno.test("weekly learning: 'not enough data yet' under 5 outcomes, and numbers must come from the data", async () => {
  const n = { days: 90, segments: [{ group: "Manufacturing", outcomes: 12, meetings: 3 }, { group: "Trades", outcomes: 2, meetings: 1 }], subject_lines: [], triggers: [], call_types: [] };
  const f = learningFallback(n as any);
  assert(f.includes("Manufacturing did best, 3 meetings from 12"));
  assert(f.includes("Subject lines: not enough data yet"));
  assertEquals(numbersCheck("3 meetings from 12 manufacturers.", n), null);
  assert(numbersCheck("7 meetings from 40.", n));
  const { db } = memoryDb();
  const r = await weeklyLearning(db, ai(stub({ paragraph: "Segments: 9 meetings from 70." }).call), WED);
  assertEquals(r.source, "rules", "made-up numbers fall back to the plain version");
});

// ── 1a. Starter content ─────────────────────────────────────────────────────
Deno.test("starter templates load once, switched off for review, with the opening line in email 1", async () => {
  const { db } = memoryDb();
  const r = await loadStarterTemplates(db, STARTER_EMAILS);
  assertEquals(r.created.length, 13);
  assertEquals((await loadStarterTemplates(db, STARTER_EMAILS)).created.length, 0);
  const all = await db.CampaignTemplate.list();
  assert(all.every((t: any) => t.is_marketing === true && t.is_active === false));
  const a1 = all.find((t: any) => t.starter_code === "A1");
  assertEquals(a1.campaign_type, "Prospect sequence");
  assert(a1.body_html.includes("{{opening_line}}") && a1.body_html.startsWith("<p>{{greeting}},</p>"));
  assert(!all.find((t: any) => t.starter_code === "A2").body_html.includes("{{opening_line}}"));
  assert(all.find((t: any) => t.starter_code === "D2").body_html.includes("more customers and insurers"));
});

Deno.test("Lead Finder approval: approving the batch approves the opening lines shown beside it", async () => {
  const { approve } = await import("../../base44/shared/leadFinder.ts");
  const { db } = memoryDb();
  const row = await db.LeadFinderCompany.create({ status: "New", company_name: "ACME ACCOUNTANTS LTD", company_number: "01234567", legal_form: "Ltd", segment: "Professional services", postcode: "ST15 0SA", distance_miles: 5, email: "info@acme.co.uk", score: 80, town: "STONE" });
  const plain = await db.LeadFinderCompany.create({ status: "New", company_name: "PLAIN LTD", company_number: "07654321", legal_form: "Ltd", segment: "Professional services", postcode: "ST15 0SB", distance_miles: 5, email: "info@plain.co.uk", score: 60, town: "STONE" });
  const r = await approve(db, [row.id, plain.id], { by: "neil@example.com", opening_lines: { [row.id]: "Congratulations on the move to Stone." }, fetcher: (async () => { throw new Error("no network"); }) as any });
  assertEquals(r.approved.length, 2);
  const clients = await db.Client.list();
  const acme = clients.find((c: any) => c.company_number === "01234567");
  assertEquals([acme.opening_line, acme.opening_line_status], ["Congratulations on the move to Stone.", "approved"]);
  assertEquals(clients.find((c: any) => c.company_number === "07654321").opening_line_status, undefined);
});

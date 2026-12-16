// Email sequences and reply capture, without the database or network.
//   cd server && deno test -A tests/sequences_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { memoryDb } from "./memdb.ts";
import {
  enrolClient, engagementAlert, handleInboundReply, inWindow, nextWorkingDay, normaliseSequence, onClientChangeForSequences,
  recordReply, replyToAddress, replyToken, returnDate, runDue, isUnsubscribeReply, stopEnrollments,
} from "../../base44/shared/sequences.ts";
import { healthCheckLead } from "../../base44/shared/prospects.ts";

const TUE_10 = new Date("2026-12-08T10:00:00Z"); // Tuesday 10:00 UK (GMT)
const SAT_10 = new Date("2026-12-05T10:00:00Z"); // the Saturday before
const at = (base: Date, days: number, mins = 0) => new Date(base.getTime() + days * 86400_000 + mins * 60_000);
const TOKEN = "0123456789abcdef0123456789abcdef";

async function setup() {
  const m = memoryDb();
  const t1 = await m.db.CampaignTemplate.create({ name: "Intro", subject: "Quick question", is_marketing: true, is_active: true });
  const t2 = await m.db.CampaignTemplate.create({ name: "Case study", subject: "How we helped", is_marketing: true, is_active: true });
  const t3 = await m.db.CampaignTemplate.create({ name: "Last try", subject: "Closing the loop", is_marketing: true, is_active: true });
  const seq = await m.db.Sequence.create({
    ...normaliseSequence({
      name: "Prof services", enrol_tag: "seq-prof-services", task_assignee: "neil@example.com",
      steps: [
        { kind: "email", template_id: t1.id, template_name: "Intro" },
        { kind: "email", delay_days: 3, template_id: t2.id, template_name: "Case study" },
        { kind: "task", delay_days: 1, task_method: "Phone Call", task_title: "Intro call", task_condition: "engaged_or_hot" },
        { kind: "email", delay_days: 4, template_id: t3.id, template_name: "Last try" },
      ],
    }),
  });
  const client = await m.db.Client.create({ company_name: "Stone Solicitors Ltd", email: "info@stone.co.uk", status: "Prospect", client_category: "Business", legal_form: "Ltd", sales_stage: "Targeted", tags: [] });
  m.events.length = 0;
  return { ...m, seq, t1, t2, t3, client };
}
/** Run the Client trigger for every Client event so far (and any it causes). */
async function triggers(m: any, by = "neil@example.com") {
  const out: any[] = [];
  let i = 0;
  while (i < m.events.length) { const e = m.events[i++]; if (e.event.entity_name === "Client") out.push(await onClientChangeForSequences(m.db, e, by)); }
  m.events.length = 0;
  return out;
}
const enr = async (m: any, clientId: string) => (await m.db.SequenceEnrollment.filter({ client_id: clientId }, "-created_date"))[0];
/** What the send queue + sendCampaignEmail would do: mark the message sent and record the send. */
async function deliver(m: any, msgId: string, when: Date, status = "sent") {
  const [msg] = await m.db.ScheduledMessage.filter({ id: msgId });
  await m.db.ScheduledMessage.update(msgId, { status: "sent", sent_at: when.toISOString() });
  const p = msg.payload;
  return await m.db.CampaignSend.create({ template_id: p.template_id, client_id: p.client_ids[0], subject: "Quick question", status, sent_at: when.toISOString(), tracking_token: TOKEN,
    sequence_id: p.sequence_id, enrollment_id: p.enrollment_id, step_index: p.step_index, recipient_email: "info@stone.co.uk", template_name: "Intro", batch_id: p.batch_id });
}
const plannerNow = async () => TUE_10.toISOString();

// ── Enrolling ───────────────────────────────────────────────────────────────
Deno.test("tagging a prospect enrols it and moves Targeted to In sequence", async () => {
  const m = await setup();
  await m.db.Client.update(m.client.id, { tags: ["seq-prof-services"] });
  const [r] = await triggers(m);
  assertEquals(r.enrolled, ["Prof services"]);
  const e = await enr(m, m.client.id);
  assertEquals([e.status, e.step_index, e.enrolled_via, e.was_prospect, e.stage_at_enrol], ["Active", 0, "tag", true, "In sequence"]);
  assertEquals((await m.db.Client.filter({ id: m.client.id }))[0].sales_stage, "In sequence");
  await triggers(m); // the stage change it made doesn't stop it
  assertEquals((await enr(m, m.client.id)).status, "Active");
});

Deno.test("enrolment refusals: second sequence, no consent, legal form, unsubscribed", async () => {
  const m = await setup();
  assert((await enrolClient(m.db, m.seq, m.client, { via: "manual", by: "x" })).ok);
  const other = await m.db.Sequence.create({ ...normaliseSequence({ name: "Other", steps: [{ kind: "email", template_id: m.t1.id }] }) });
  const r2 = await enrolClient(m.db, other, m.client, { via: "manual", by: "x" });
  assert(!r2.ok && /Already in the sequence "Prof services"/.test(r2.error!), r2.error);
  const home = await m.db.Client.create({ company_name: "Jo Bloggs", email: "jo@gmail.com", status: "Active", client_category: "Residential" });
  assertEquals((await enrolClient(m.db, m.seq, home, { via: "manual", by: "x" })).error, "Can't be sent marketing email: Home customer without opt-in");
  const sole = await m.db.Client.create({ company_name: "Joe the Plumber", email: "joe@plumb.co.uk", status: "Prospect", client_category: "Business", legal_form: "Sole trader" });
  assertEquals((await enrolClient(m.db, m.seq, sole, { via: "manual", by: "x" })).error, "Can't be sent marketing email: Sole trader without opt-in");
  const unknown = await m.db.Client.create({ company_name: "Mystery", email: "a@mystery.co.uk", status: "Prospect", client_category: "Business" });
  assertEquals((await enrolClient(m.db, m.seq, unknown, { via: "manual", by: "x" })).error, "Can't be sent marketing email: Legal form unknown");
  const unsub = await m.db.Client.create({ company_name: "Gone Ltd", email: "a@gone.co.uk", status: "Active", client_category: "Business", marketing_email_opt_out: true });
  assert(/Unsubscribed/.test((await enrolClient(m.db, m.seq, unsub, { via: "manual", by: "x" })).error!));
  // A refused tag enrolment is reported (the function turns it into a notification).
  m.events.length = 0;
  await m.db.Client.update(sole.id, { tags: ["seq-prof-services"] });
  const out = await triggers(m);
  assertEquals(out.flatMap((o) => o.refused || []).length, 1);
});

// ── Running ─────────────────────────────────────────────────────────────────
Deno.test("steps run in the window, on their delays, timed from when the email really went", async () => {
  const m = await setup();
  await enrolClient(m.db, m.seq, m.client, { via: "manual", by: "x", now: SAT_10 });
  // Saturday: outside Mon-Fri 08:00-17:00, nothing happens.
  assertEquals(await runDue(m.db, { now: SAT_10, plan: plannerNow }), []);
  // Tuesday 07:30 is before the window too.
  assertEquals(await runDue(m.db, { now: new Date("2026-12-08T07:30:00Z"), plan: plannerNow }), []);
  // Tuesday 10:00: step 1 goes on the send queue (through sendCampaignEmail send_batch).
  const [r1] = await runDue(m.db, { now: TUE_10, plan: plannerNow });
  assert(r1.queued, JSON.stringify(r1));
  const [msg] = await m.db.ScheduledMessage.filter({ id: r1.queued });
  assertEquals(msg.payload._target_function, "sendCampaignEmail");
  assertEquals(msg.payload.action, "send_batch");
  assertEquals([msg.payload.template_id, msg.payload.client_ids, msg.payload.step_index, msg.payload.scheduled], [m.t1.id, [m.client.id], 0, true]);
  // Still on the queue: waits.
  assertEquals(await runDue(m.db, { now: at(TUE_10, 0, 5), plan: plannerNow }), []);
  // It went 20 minutes later (e.g. emailguard spacing): step 2 is due 3 days after that.
  const sentAt = at(TUE_10, 0, 20);
  await deliver(m, msg.id, sentAt);
  const [r2] = await runDue(m.db, { now: at(TUE_10, 0, 25), plan: plannerNow });
  assert(r2.sent);
  let e = await enr(m, m.client.id);
  assertEquals([e.step_index, e.next_due_at, e.last_email_at], [1, at(sentAt, 3).toISOString(), sentAt.toISOString()]);
  // Not due yet on day 2.
  assertEquals(await runDue(m.db, { now: at(TUE_10, 2), plan: plannerNow }), []);
  // Day 3 (Friday) 10:30: step 2 queued.
  const [r3] = await runDue(m.db, { now: at(TUE_10, 3, 30), plan: async () => at(TUE_10, 3, 30).toISOString() });
  assert(r3.queued);
  await deliver(m, r3.queued, at(TUE_10, 3, 31));
  await runDue(m.db, { now: at(TUE_10, 3, 35), plan: plannerNow });
  e = await enr(m, m.client.id);
  assertEquals(e.step_index, 2);
  // Step 3 is a call task only if engaged or Hot: not engaged, not scored → skipped. (Day 4 = Saturday, so Monday.)
  assertEquals(await runDue(m.db, { now: at(TUE_10, 4, 40), plan: plannerNow }), []);
  const [r4] = await runDue(m.db, { now: at(TUE_10, 6, 40), plan: plannerNow });
  assertEquals(r4.task, "skipped");
  assertEquals((await m.db.CRMTask.list()).length, 0);
  e = await enr(m, m.client.id);
  assertEquals(e.steps_done.map((d: any) => d.skipped ? "skipped" : d.kind), ["email", "email", "skipped"]);
  // Last step → Completed once sent.
  const [r5] = await runDue(m.db, { now: at(TUE_10, 10, 40), plan: plannerNow });
  await deliver(m, r5.queued, at(TUE_10, 10, 41));
  await runDue(m.db, { now: at(TUE_10, 10, 45), plan: plannerNow });
  e = await enr(m, m.client.id);
  assertEquals([e.status, e.step_index], ["Completed", 4]);
});

Deno.test("the call task is made when they're Hot (or engaged), due that day, for the sequence's sales user", async () => {
  const m = await setup();
  await m.db.Client.update(m.client.id, { lead_score: 81 });
  const seq = await m.db.Sequence.create({ ...normaliseSequence({ name: "Calls", task_assignee: "neil@example.com", steps: [{ kind: "task", task_method: "Phone Call", task_title: "Intro call", task_condition: "engaged_or_hot" }, { kind: "task", delay_days: 2, task_method: "LinkedIn" }] }) });
  await enrolClient(m.db, seq, (await m.db.Client.filter({ id: m.client.id }))[0], { via: "manual", by: "x", now: TUE_10 });
  await runDue(m.db, { now: TUE_10, plan: plannerNow });
  const [task] = await m.db.CRMTask.list();
  assertEquals([task.task_type, task.contact_method, task.due_date, task.assigned_to], ["Follow-up", "Phone Call", "2026-12-08", "neil@example.com"]);
  await runDue(m.db, { now: at(TUE_10, 2), plan: plannerNow });
  const tasks = await m.db.CRMTask.list("created_date");
  assertEquals(tasks[1].task_type, "LinkedIn");
  assertEquals((await enr(m, m.client.id)).status, "Completed");
});

Deno.test("cap / gap: the email waits on the queue until the planner's time, and a skipped send stops the sequence", async () => {
  const m = await setup();
  await enrolClient(m.db, m.seq, m.client, { via: "manual", by: "x", now: TUE_10 });
  const later = at(TUE_10, 2).toISOString(); // daily cap full / gap since the last marketing email
  const [r] = await runDue(m.db, { now: TUE_10, plan: async () => later });
  const [msg] = await m.db.ScheduledMessage.filter({ id: r.queued });
  assertEquals(msg.send_after, later);
  assertEquals(await runDue(m.db, { now: at(TUE_10, 1), plan: plannerNow }), []);
  // The send function skipped them (they unsubscribed meanwhile): no CampaignSend for the step.
  await m.db.Client.update(m.client.id, { marketing_email_opt_out: true });
  m.events.length = 0; // (the trigger would stop it too; check the runner's own handling)
  await m.db.ScheduledMessage.update(msg.id, { status: "sent" });
  const [r2] = await runDue(m.db, { now: at(TUE_10, 2, 5), plan: plannerNow });
  assertEquals(r2.stopped, "Unsubscribed");
  // A quota failure is retried an hour later instead.
  const c2 = await m.db.Client.create({ company_name: "Two Ltd", email: "a@two.co.uk", status: "Active", client_category: "Business" });
  await enrolClient(m.db, m.seq, c2, { via: "manual", by: "x", now: TUE_10 });
  const [q] = (await runDue(m.db, { now: TUE_10, plan: plannerNow })).filter((x: any) => x.queued);
  await deliver(m, q.queued, TUE_10, "failed");
  const [r3] = (await runDue(m.db, { now: at(TUE_10, 0, 5), plan: plannerNow })).filter((x: any) => x.client === "Two Ltd");
  assert(r3.retry);
  assertEquals((await enr(m, c2.id)).next_due_at, at(TUE_10, 0, 65).toISOString());
});

// ── Stopping ────────────────────────────────────────────────────────────────
async function enrolled() {
  const m = await setup();
  await enrolClient(m.db, m.seq, m.client, { via: "manual", by: "x", now: TUE_10 });
  await triggers(m);
  return m;
}
const stopReason = async (m: any) => { const e = await enr(m, m.client.id); return `${e.status}:${e.stop_reason}`; };

Deno.test("stops: unsubscribed (link, consent withdrawn or spam complaint)", async () => {
  const m = await enrolled();
  await m.db.Client.update(m.client.id, { marketing_email_opt_out: true, marketing_opt_out_at: TUE_10.toISOString() });
  await triggers(m);
  assertEquals(await stopReason(m), "Stopped:Unsubscribed");
});
Deno.test("stops: bounced (suppression flag on the client's address)", async () => {
  const m = await enrolled();
  await m.db.Client.update(m.client.id, { email_bounced: true, email_bounced_address: "info@stone.co.uk" });
  await triggers(m);
  assertEquals(await stopReason(m), "Stopped:Bounced");
});
Deno.test("stops: status changed from Prospect (e.g. marked as won)", async () => {
  const m = await enrolled();
  await m.db.Client.update(m.client.id, { status: "Active", sales_stage: "Won" });
  await triggers(m);
  assertEquals(await stopReason(m), "Stopped:Status changed");
});
Deno.test("stops: stage moved past In sequence", async () => {
  const m = await enrolled();
  await m.db.Client.update(m.client.id, { sales_stage: "Meeting booked" });
  await triggers(m);
  assertEquals(await stopReason(m), "Stopped:Stage changed");
});
Deno.test("stops: manual (tag removed, or the Stop button), and a queued email is cancelled", async () => {
  const m = await setup();
  await m.db.Client.update(m.client.id, { tags: ["seq-prof-services"] });
  await triggers(m);
  await m.db.SequenceEnrollment.update((await enr(m, m.client.id)).id, { next_due_at: TUE_10.toISOString() }); // (tag enrolment uses the real clock)
  const [r] = await runDue(m.db, { now: TUE_10, plan: async () => at(TUE_10, 1).toISOString() });
  await m.db.Client.update(m.client.id, { tags: [] });
  await triggers(m);
  assertEquals(await stopReason(m), "Stopped:Manual");
  assertEquals((await m.db.ScheduledMessage.filter({ id: r.queued }))[0].status, "cancelled");
  const m2 = await enrolled();
  await stopEnrollments(m2.db, m2.client.id, "Manual", { by: "neil" });
  assertEquals(await stopReason(m2), "Stopped:Manual");
});
Deno.test("stops: Health Check submitted (before its stage move, so the reason is Health Check)", async () => {
  const m = await enrolled();
  await healthCheckLead(m.db, { contact_name: "Ann", company_name: "Other name", email: "INFO@stone.co.uk" }, (c) => stopEnrollments(m.db, c.id, "Health Check", { by: "health check" }));
  await triggers(m);
  assertEquals(await stopReason(m), "Stopped:Health Check");
  assertEquals((await m.db.Client.filter({ id: m.client.id }))[0].sales_stage, "Engaged");
});
Deno.test("stops: replied (manual button) → Engaged, comms log, follow-up task next working day", async () => {
  const m = await enrolled();
  const fri = new Date("2026-12-11T15:00:00Z");
  const client = (await m.db.Client.filter({ id: m.client.id }))[0];
  const r = await recordReply(m.db, client, { by: "neil@example.com", kind: "manual", now: fri });
  await triggers(m);
  assertEquals(await stopReason(m), "Stopped:Replied");
  assertEquals((await m.db.Client.filter({ id: m.client.id }))[0].sales_stage, "Engaged");
  assertEquals([r.task.task_type, r.task.priority, r.task.due_date, r.task.assigned_to], ["Follow-up", "High", "2026-12-14", "neil@example.com"]);
  const [log] = await m.db.ClientCommsLog.list();
  assertEquals(log.subject, "Replied to campaign email");
  assertEquals((await m.db.CampaignReply.list())[0].kind, "manual");
});

// ── Engagement alert ────────────────────────────────────────────────────────
Deno.test("engagement alert: two real opens → one High call task; prefetch opens and scanner clicks don't count", async () => {
  const m = await enrolled();
  const [r] = await runDue(m.db, { now: TUE_10, plan: plannerNow });
  const send = await deliver(m, r.queued, TUE_10);
  const ev = (mins: number, type = "open", extra: any = {}) => m.db.CampaignEvent.create({ send_id: send.id, client_id: m.client.id, type, at: at(TUE_10, 0, mins).toISOString(), ...extra });
  const pre = await ev(1);                       // Apple Mail prefetch
  const scan = await ev(1, "click", { scanner: true, url: "https://x" });
  const o1 = await ev(60);
  for (const e of [pre, scan, o1]) assert((await engagementAlert(m.db, e.id, TUE_10)).skipped);
  const o2 = await ev(300);
  const a = await engagementAlert(m.db, o2.id, TUE_10);
  assert(a.task, JSON.stringify(a));
  assertEquals([a.task.priority, a.task.due_date, a.task.contact_method], ["High", "2026-12-09", "Phone Call"]);
  const o3 = await ev(400);
  assert((await engagementAlert(m.db, o3.id, TUE_10)).skipped, "only once per enrolment");
  assertEquals((await m.db.CRMTask.list()).length, 1);
});

// ── Replies ─────────────────────────────────────────────────────────────────
const notified: string[] = [];
const notify = async (to: string[], title: string) => { notified.push(`${to.join(",")}|${title}`); };
async function withSend() {
  const m = await enrolled();
  const [r] = await runDue(m.db, { now: TUE_10, plan: plannerNow });
  const send = await deliver(m, r.queued, TUE_10);
  return { m, send };
}

Deno.test("reply by token: logged, sequence stopped, prospect Engaged, High task, staff told", async () => {
  const { m, send } = await withSend();
  notified.length = 0;
  const res: any = await handleInboundReply(m.db, { to: ["psa@whetfi.resend.app"], headers: { To: `Netevo <psa+${TOKEN}@netevo.co.uk>` }, from: "Ann <ann@stone.co.uk>", senderEmail: "ann@stone.co.uk",
    subject: "Re: Quick question", text: "Yes, give me a call on Thursday.\n\nOn Tue, Netevo wrote:\n> Quick question", message_id: "<m1@x>" }, { notify, now: at(TUE_10, 0, 90) });
  assert(res.handled && res.reply, JSON.stringify(res));
  await triggers(m);
  assertEquals(await stopReason(m), "Stopped:Replied");
  const c = (await m.db.Client.filter({ id: m.client.id }))[0];
  assertEquals(c.sales_stage, "Engaged");
  const [rep] = await m.db.CampaignReply.list();
  assertEquals([rep.kind, rep.matched_by, rep.send_id, rep.step_index], ["reply", "token", send.id, 0]);
  assert((await m.db.CampaignSend.filter({ id: send.id }))[0].replied_at);
  const [task] = await m.db.CRMTask.list();
  assertEquals([task.priority, task.due_date], ["High", "2026-12-09"]);
  const [log] = await m.db.ClientCommsLog.list();
  assert(log.body.startsWith("Yes, give me a call") && log.body.includes("/campaigns?tab=replies&reply="));
  assertEquals(notified, ["neil@example.com|Reply from Stone Solicitors Ltd"]);
  // The same email posted twice is ignored.
  assert((await handleInboundReply(m.db, { headers: { To: `psa+${TOKEN}@netevo.co.uk` }, from: "ann@stone.co.uk", senderEmail: "ann@stone.co.uk", subject: "Re: Quick question", text: "x", message_id: "<m1@x>" }, { notify })).duplicate);
});

Deno.test("out-of-office reply: logged, sequence keeps going, next step pushed to the return date", async () => {
  const { m } = await withSend();
  await runDue(m.db, { now: at(TUE_10, 0, 5), plan: plannerNow }); // moves on to step 2 (due in 3 days)
  const res: any = await handleInboundReply(m.db, { to: [`psa+${TOKEN}@netevo.co.uk`], headers: { "Auto-Submitted": "auto-replied" }, from: "ann@stone.co.uk", senderEmail: "ann@stone.co.uk",
    subject: "Automatic reply: Quick question", text: "I'm out of the office and back on Monday 21st December.", message_id: "<ooo@x>" }, { notify, now: at(TUE_10, 0, 10) });
  assert(res.handled && res.auto_reply);
  await triggers(m);
  const e = await enr(m, m.client.id);
  assertEquals(e.status, "Active");
  assertEquals(e.next_due_at, "2026-12-21T09:00:00.000Z");
  assertEquals((await m.db.CRMTask.list()).length, 0);
  assertEquals((await m.db.CampaignReply.list())[0].kind, "auto_reply");
});

Deno.test("'please remove me' reply unsubscribes through the consent code", async () => {
  const { m } = await withSend();
  const res: any = await handleInboundReply(m.db, { to: [`psa+${TOKEN}@netevo.co.uk`], from: "ann@stone.co.uk", senderEmail: "ann@stone.co.uk", subject: "Re: Quick question", text: "Please remove me from your list.", message_id: "<u@x>" }, { notify });
  assert(res.unsubscribe);
  const c = (await m.db.Client.filter({ id: m.client.id }))[0];
  assert(c.marketing_email_opt_out);
  assertEquals((await m.db.ConsentRecord.list())[0].status, "withdrawn");
  assertEquals(await stopReason(m), "Stopped:Unsubscribed");
});

Deno.test("no token: matched by sender + 'Re: <subject>'; unknown token kept as unmatched; other mail not touched", async () => {
  const { m } = await withSend();
  const plain = await handleInboundReply(m.db, { to: ["psa@netevo.co.uk"], from: "info@stone.co.uk", senderEmail: "info@stone.co.uk", subject: "My printer is broken", text: "help", message_id: "<t@x>" }, { notify });
  assertEquals(plain.handled, false);
  const bySender: any = await handleInboundReply(m.db, { to: ["psa@netevo.co.uk"], from: "info@stone.co.uk", senderEmail: "info@stone.co.uk", subject: "RE: Quick question", text: "Interested", message_id: "<s@x>" }, { notify, now: new Date("2026-02-01T10:00:00Z") }); // (in-memory created dates are Jan 2026)
  assert(bySender.reply);
  assertEquals((await m.db.CampaignReply.filter({ id: bySender.reply }))[0].matched_by, "sender");
  notified.length = 0;
  const unknown: any = await handleInboundReply(m.db, { to: ["psa+ffffffffffffffffffffffffffffffff@netevo.co.uk"], from: "x@y.co.uk", senderEmail: "x@y.co.uk", subject: "Re: hello", text: "hi", message_id: "<n@x>" }, { notify });
  assert(unknown.unmatched);
  assertEquals((await m.db.CampaignReply.filter({ id: unknown.unmatched }))[0].status, "unmatched");
  assertEquals(notified.length, 1, "staff told about the unmatched reply");
});

Deno.test("unknown token from a known sender: matched by sender address instead of left unmatched", async () => {
  const { m } = await withSend();
  const r: any = await handleInboundReply(m.db, { to: ["replies+ffffffffffffffffffffffffffffffff@reply.netevo.co.uk"], from: "Jo <info@stone.co.uk>", senderEmail: "info@stone.co.uk", subject: "Thoughts", text: "Yes, call me", message_id: "<k@x>" }, { notify, now: new Date("2026-02-01T10:00:00Z") });
  assert(r.reply, "handled as a reply");
  const [rep] = await m.db.CampaignReply.filter({ id: r.reply });
  assertEquals(rep.matched_by, "sender");
  assertEquals(rep.status, "matched");
});

Deno.test("helpers: reply address, token, return dates, unsubscribe wording, window, working days", () => {
  assertEquals(replyToAddress(TOKEN, "psa+{token}@whetfi.resend.app"), `psa+${TOKEN}@whetfi.resend.app`);
  assertEquals(replyToAddress(TOKEN, ""), null, "not configured: no Reply-To");
  assertEquals(replyToAddress(TOKEN, "psa@netevo.co.uk"), null, "no {token} placeholder: no Reply-To");
  assertEquals(replyToken({ to: [{ email: `psa+${TOKEN.toUpperCase()}@netevo.co.uk` }] }), TOKEN);
  assertEquals(replyToken({ headers: { "X-Original-To": `psa+${TOKEN}@netevo.co.uk` } }), TOKEN);
  assertEquals(replyToken({ to: ["psa@netevo.co.uk"] }), null);
  const now = new Date("2026-12-08T10:00:00Z");
  assertEquals(returnDate("Back on 15/12/2026", now), "2026-12-15");
  assertEquals(returnDate("I return on the 4th of January", now), "2027-01-04");
  assertEquals(returnDate("Out until January 5th, limited access", now), "2027-01-05");
  assertEquals(returnDate("I am out of the office", now), null);
  assert(isUnsubscribeReply("Re: x", "unsubscribe"));
  assert(isUnsubscribeReply("Re: x", "STOP"));
  assert(!isUnsubscribeReply("Re: x", "Yes please, when can we talk?\n\n> To stop these emails click unsubscribe"));
  assert(inWindow({}, new Date("2026-12-08T08:00:00Z")));
  assert(!inWindow({}, new Date("2026-12-08T17:00:00Z")));
  assert(inWindow({}, new Date("2026-06-09T07:30:00Z")), "BST: 07:30 UTC is 08:30 UK");
  assert(!inWindow({}, new Date("2026-06-09T16:30:00Z")), "BST: 16:30 UTC is 17:30 UK");
  assertEquals(nextWorkingDay(new Date("2026-12-11T15:00:00Z")), "2026-12-14");
});

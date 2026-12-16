// Email sequences: a series of marketing emails and call tasks for one client over a few weeks,
// stopped as soon as they reply, unsubscribe, bounce, book a Health Check or move on in the pipeline.
//
// Emails never go out from here: each email step is put on the existing send queue (ScheduledMessage
// → sendCampaignEmail send_batch), so consent, suppression, the daily cap, the gap between marketing
// emails and the reserve for service email all still apply. The runner (function `sequences`,
// action run, every 5 minutes) moves each enrolment on once its email has really gone.
//
// Everything takes `db` (an entities object) so it can be tested in memory.
import { clientName, emailConsent, isScannerClick, withdrawConsent } from './campaign.ts';
import { clientBounced } from './emailSuppression.ts';
import { isProspect, scoreBand } from './prospects.ts';
import { PREFETCH_MS, ukDay, ukParts, ukTime } from './sendTimes.ts';
import { isAutomatedEmail } from './inboundEmail.ts';
import { ownerName } from './pipeline.ts';

export const STOP_REASONS = ['Replied', 'Unsubscribed', 'Bounced', 'Health Check', 'Stage changed', 'Status changed', 'Manual', 'Not contactable'] as const;
export type StopReason = typeof STOP_REASONS[number];
export const LIVE = ['Active', 'Paused'];
const STAGE_RANK: Record<string, number> = { Targeted: 0, 'In sequence': 1, Engaged: 2, 'Meeting booked': 3, 'Proposal sent': 4, Won: 5, Lost: 5 };
const DAY = 86400_000;
const lc = (s: any) => String(s ?? '').trim().toLowerCase();

// ── Sequence definition ─────────────────────────────────────────────────────
export type Step = {
  id: string; kind: 'email' | 'task'; delay_days: number;
  template_id?: string; template_name?: string;
  task_title?: string; task_method?: 'Phone Call' | 'Video Call' | 'LinkedIn'; task_condition?: 'engaged_or_hot' | null; task_notes?: string;
};
const isHm = (s: any) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Clean up a sequence from the editor. Throws with a plain message when something is missing. */
export function normaliseSequence(v: any) {
  const name = String(v?.name || '').trim();
  if (!name) throw new Error('Give the sequence a name');
  const steps: Step[] = (Array.isArray(v?.steps) ? v.steps : []).map((s: any, i: number) => {
    const kind = s?.kind === 'task' ? 'task' : 'email';
    const delay = Math.max(0, Math.min(90, Math.round(Number(s?.delay_days) || 0)));
    const base = { id: String(s?.id || `s${Date.now().toString(36)}${i}`), kind, delay_days: i === 0 ? 0 : delay } as Step;
    if (kind === 'email') {
      if (!s?.template_id) throw new Error(`Step ${i + 1}: pick an email template`);
      return { ...base, template_id: String(s.template_id), template_name: String(s.template_name || '') };
    }
    const method = ['Phone Call', 'Video Call', 'LinkedIn'].includes(s?.task_method) ? s.task_method : 'Phone Call';
    return { ...base, task_title: String(s?.task_title || '').trim() || (method === 'LinkedIn' ? 'Connect on LinkedIn' : 'Follow-up call'), task_method: method,
      task_condition: s?.task_condition === 'engaged_or_hot' ? 'engaged_or_hot' : null, task_notes: String(s?.task_notes || '') };
  });
  if (!steps.length) throw new Error('Add at least one step');
  const days = [...new Set((Array.isArray(v?.window_days) && v.window_days.length ? v.window_days : [1, 2, 3, 4, 5]).map(Number).filter((d: number) => d >= 0 && d <= 6))].sort() as number[];
  const tag = lc(v?.enrol_tag).replace(/\s+/g, '-');
  return {
    name, description: String(v?.description || ''), is_active: v?.is_active !== false,
    enrol_tag: tag || null,
    window_days: days.length ? days : [1, 2, 3, 4, 5],
    window_from: isHm(v?.window_from) ? v.window_from : '08:00',
    window_until: isHm(v?.window_until) ? v.window_until : '17:00',
    task_assignee: String(v?.task_assignee || '').trim() || null,
    steps,
  };
}

/** Is `now` inside the sequence's sending window (UK time)? */
export function inWindow(seq: any, now = new Date()): boolean {
  const p = ukParts(now);
  const days: number[] = seq?.window_days?.length ? seq.window_days : [1, 2, 3, 4, 5];
  if (!days.includes(p.dow)) return false;
  const m = p.h * 60 + p.min;
  const [fh, fm] = String(seq?.window_from || '08:00').split(':').map(Number);
  const [uh, um] = String(seq?.window_until || '17:00').split(':').map(Number);
  return m >= fh * 60 + fm && m < uh * 60 + um;
}

/** The next working day (Mon-Fri) after `now`, as a UK date. */
export function nextWorkingDay(now = new Date()): string {
  let t = new Date(now.getTime() + DAY);
  while ([0, 6].includes(ukParts(t).dow)) t = new Date(t.getTime() + DAY);
  return ukDay(t);
}

// ── Enrolling ───────────────────────────────────────────────────────────────
/** Why this client can't be enrolled (null = it can). */
export function enrolBlock(client: any, live: any[]): string | null {
  if (!client || client.archived) return 'Client not found or archived';
  const other = live.find((e) => LIVE.includes(e.status));
  if (other) return `Already in the sequence "${other.sequence_name}" (${other.status.toLowerCase()}). Stop that one first.`;
  // Consent is decided by emailConsent alone (legal form rules included). Sequences never use soft opt-in.
  const c = emailConsent(client);
  return c.ok ? null : `Can't be sent marketing email: ${c.label}`;
}

export async function liveEnrollments(db: any, clientId: string) {
  return (await db.SequenceEnrollment.filter({ client_id: clientId }, '-created_date', 50)).filter((e: any) => LIVE.includes(e.status));
}

export async function enrolClient(db: any, seq: any, client: any, o: { via: string; by: string; now?: Date }) {
  if (!seq?.is_active) return { ok: false, error: `The sequence "${seq?.name || ''}" is switched off` };
  if (!seq.steps?.length) return { ok: false, error: 'The sequence has no steps' };
  const live = await liveEnrollments(db, client.id);
  const block = enrolBlock(client, live);
  if (block) return { ok: false, error: block };
  const now = o.now || new Date();
  let stage = client.sales_stage || null;
  if (isProspect(client) && (!stage || stage === 'Targeted')) {
    await db.Client.update(client.id, { sales_stage: 'In sequence', stage_changed_at: now.toISOString() });
    stage = 'In sequence';
  }
  const e = await db.SequenceEnrollment.create({
    sequence_id: seq.id, sequence_name: seq.name, client_id: client.id, client_name: clientName(client),
    status: 'Active', step_index: 0, next_due_at: new Date(now.getTime() + (seq.steps[0].delay_days || 0) * DAY).toISOString(),
    steps_done: [], enrolled_at: now.toISOString(), enrolled_by: o.by, enrolled_via: o.via,
    was_prospect: isProspect(client), stage_at_enrol: stage,
    opening_line: client.opening_line_status === 'approved' ? client.opening_line || null : null,
  });
  return { ok: true, enrollment: e };
}

// ── Stopping ────────────────────────────────────────────────────────────────
/** Stop every live enrolment for a client. Cancels an email still waiting on the queue. Returns how many. */
export async function stopEnrollments(db: any, clientId: string, reason: StopReason, o: { by?: string; note?: string; only?: string } = {}) {
  let n = 0;
  for (const e of await liveEnrollments(db, clientId)) {
    if (o.only && e.id !== o.only && e.sequence_id !== o.only) continue;
    await db.SequenceEnrollment.update(e.id, { status: 'Stopped', stop_reason: reason, stop_note: o.note || null, ended_at: new Date().toISOString(), ended_by: o.by || 'system', waiting: null });
    if (e.waiting?.message_id) {
      const [m] = await db.ScheduledMessage.filter({ id: e.waiting.message_id }).catch(() => []);
      if (m?.status === 'pending') await db.ScheduledMessage.update(m.id, { status: 'cancelled', error: `Sequence stopped: ${reason}` }).catch(() => {});
    }
    n++;
  }
  return n;
}

/**
 * Client trigger: enrol by tag, stop when the tag is removed, and stop on unsubscribe, bounce,
 * the prospect leaving Prospect status or moving past In sequence. Acts on the saved record.
 */
export async function onClientChangeForSequences(db: any, payload: any, by = 'system') {
  const type = payload?.event?.type;
  const id = payload?.event?.entity_id;
  if (!id || (type !== 'create' && type !== 'update')) return { skipped: true };
  const cur = (await db.Client.filter({ id }))[0];
  if (!cur) return { skipped: true };
  const out: any = { enrolled: [], refused: [], stopped: [] };

  // Tags: compare with what the event says it was; only act on what the record really has now.
  const tagsNow = new Set((cur.tags || []).map(lc));
  const tagsBefore = new Set((type === 'create' ? [] : payload?.old_data?.tags || []).map(lc));
  const added = [...tagsNow].filter((t) => !tagsBefore.has(t));
  const removed = [...tagsBefore].filter((t) => !tagsNow.has(t));
  if (added.length || removed.length) {
    const seqs = (await db.Sequence.list('-created_date', 500)).filter((s: any) => s.enrol_tag);
    for (const s of seqs) {
      if (removed.includes(lc(s.enrol_tag))) {
        const n = await stopEnrollments(db, id, 'Manual', { by, note: `Tag ${s.enrol_tag} removed`, only: s.id });
        if (n) out.stopped.push({ sequence: s.name, reason: 'Manual' });
      }
    }
    for (const s of seqs) {
      if (!added.includes(lc(s.enrol_tag))) continue;
      const r = await enrolClient(db, s, cur, { via: 'tag', by });
      if (r.ok) out.enrolled.push(s.name); else out.refused.push({ sequence: s.name, error: r.error });
    }
  }

  const live = await liveEnrollments(db, id);
  for (const e of live) {
    let reason: StopReason | null = null;
    if (cur.marketing_email_opt_out) reason = 'Unsubscribed';
    else if (clientBounced(cur)) reason = 'Bounced';
    else if (e.was_prospect && cur.status !== 'Prospect') reason = 'Status changed';
    else if (cur.sales_stage && cur.sales_stage !== e.stage_at_enrol && (STAGE_RANK[cur.sales_stage] ?? 0) > 1) reason = 'Stage changed';
    const consent = emailConsent(cur);
    if (!reason && !consent.ok) reason = 'Not contactable'; // e.g. legal form changed to Sole trader
    if (reason) {
      await stopEnrollments(db, id, reason, { by, only: e.id, note: reason === 'Stage changed' ? `Now ${cur.sales_stage}` : reason === 'Status changed' ? `Now ${cur.status}` : reason === 'Not contactable' ? consent.label : undefined });
      out.stopped.push({ sequence: e.sequence_name, reason });
    }
  }
  return out;
}

// ── Engagement ──────────────────────────────────────────────────────────────
/** Real opens and clicks on these sends: mail-app prefetch opens and security-scanner clicks don't count. */
export async function realEngagement(db: any, sends: any[]) {
  const ids = sends.map((s) => s.id);
  const sentAt = new Map(sends.map((s) => [s.id, Date.parse(s.sent_at || s.created_date || '')]));
  const per = new Map<string, { opens: number; clicks: number; url?: string }>();
  if (!ids.length) return per;
  const events = await db.CampaignEvent.filter({ send_id: { $in: ids }, type: { $in: ['open', 'click'] } }, 'at', 5000).catch(() => []);
  for (const e of events) {
    const s = sentAt.get(e.send_id);
    const x = per.get(e.send_id) || { opens: 0, clicks: 0 };
    if (e.type === 'open') { if (Number.isFinite(s) && Date.parse(e.at) - (s as number) < PREFETCH_MS) continue; x.opens++; }
    else { if (isScannerClick(e, Number.isFinite(s) ? s : null)) continue; x.clicks++; x.url = x.url || e.url; }
    per.set(e.send_id, x);
  }
  return per;
}

/** Task condition "opened 2+ times or clicked, or score band Hot". */
export async function engagedOrHot(db: any, enrollment: any, client: any) {
  if (scoreBand(client?.lead_score) === 'Hot') return true;
  const sends = await db.CampaignSend.filter({ enrollment_id: enrollment.id }, 'created_date', 100).catch(() => []);
  const per = await realEngagement(db, sends.filter((s: any) => s.status === 'sent'));
  let opens = 0, clicks = 0;
  for (const x of per.values()) { opens += x.opens; clicks += x.clicks; }
  return opens >= 2 || clicks > 0;
}

/**
 * A new open or click (CampaignEvent trigger). The first time an enrolled client opens one email
 * twice or clicks a link, a High priority call task is made for the next working day. Once per enrolment.
 */
const alerting = new Set<string>();
export async function engagementAlert(db: any, eventId: string, now = new Date()) {
  const [ev] = await db.CampaignEvent.filter({ id: eventId }).catch(() => []);
  if (!ev?.send_id || !['open', 'click'].includes(ev.type)) return { skipped: 'not an open or click' };
  const [send] = await db.CampaignSend.filter({ id: ev.send_id });
  if (!send?.enrollment_id) return { skipped: 'not a sequence email' };
  if (alerting.has(send.enrollment_id)) return { skipped: 'busy' };
  alerting.add(send.enrollment_id);
  try {
    const [e] = await db.SequenceEnrollment.filter({ id: send.enrollment_id });
    if (!e || e.status !== 'Active' || e.engagement_alert_at) return { skipped: 'not active or already alerted' };
    const x = (await realEngagement(db, [send])).get(send.id);
    if (!x || (x.opens < 2 && x.clicks < 1)) return { skipped: 'not engaged yet' };
    const [client] = await db.Client.filter({ id: e.client_id });
    const [seq] = await db.Sequence.filter({ id: e.sequence_id });
    const what = x.clicks ? `clicked ${x.url || 'a link'} in` : `opened ${x.opens} times`;
    await db.SequenceEnrollment.update(e.id, { engagement_alert_at: now.toISOString() });
    const task = await db.CRMTask.create({
      client_id: e.client_id, title: `Call ${clientName(client)}: ${x.clicks ? 'clicked a link' : 'opened twice'} (${seq?.name || e.sequence_name})`,
      task_type: 'Follow-up', contact_method: 'Phone Call', status: 'Pending', priority: 'High', due_date: nextWorkingDay(now),
      assigned_to: await ownerName(db, seq?.task_assignee || ''), auto_triggered: true, related_entity_type: 'None',
      notes: `${clientName(client)} ${what} "${send.subject}" (step ${(send.step_index ?? 0) + 1} of ${e.sequence_name}).`,
    });
    return { task };
  } finally { alerting.delete(send.enrollment_id); }
}

// ── Running ─────────────────────────────────────────────────────────────────
export type Planner = (client: any, templateId: string) => Promise<string>; // ISO time the email can go

/** Steps due now. `plan` asks the send planner when the email may go (daily cap, gap between emails). */
export async function runDue(db: any, o: { now?: Date; plan: Planner; templateOk?: (t: any) => Promise<string | null> }) {
  const now = o.now || new Date();
  const results: any[] = [];
  const active = await db.SequenceEnrollment.filter({ status: 'Active' }, 'next_due_at', 2000);
  const seqCache = new Map<string, any>();
  const seqOf = async (id: string) => { if (!seqCache.has(id)) seqCache.set(id, (await db.Sequence.filter({ id }))[0] || null); return seqCache.get(id); };
  for (const e of active) {
    try {
      const r = e.waiting ? await checkWaiting(db, e, now) : (e.next_due_at && Date.parse(e.next_due_at) <= now.getTime()) ? await runStep(db, e, await seqOf(e.sequence_id), now, o) : null;
      if (r) results.push({ id: e.id, client: e.client_name, ...r });
    } catch (err) { results.push({ id: e.id, error: (err as Error).message }); }
  }
  return results;
}

async function advance(db: any, e: any, seq: any, done: any, from: Date) {
  const steps_done = [...(e.steps_done || []), done];
  const next = e.step_index + 1;
  if (!seq?.steps || next >= seq.steps.length) {
    await db.SequenceEnrollment.update(e.id, { step_index: next, steps_done, waiting: null, status: 'Completed', ended_at: from.toISOString(), ended_by: 'system', next_due_at: null });
    return 'completed';
  }
  await db.SequenceEnrollment.update(e.id, { step_index: next, steps_done, waiting: null, next_due_at: new Date(from.getTime() + (seq.steps[next].delay_days || 0) * DAY).toISOString() });
  return `step ${next + 1} due ${new Date(from.getTime() + (seq.steps[next].delay_days || 0) * DAY).toISOString()}`;
}

/** An email step is on the queue: move on once it has really gone, or deal with why it didn't. */
async function checkWaiting(db: any, e: any, now: Date) {
  const w = e.waiting;
  const [m] = w.message_id ? await db.ScheduledMessage.filter({ id: w.message_id }) : [];
  if (m && ['pending', 'sending'].includes(m.status)) return null; // still waiting (cap, gap or best time)
  const seq = (await db.Sequence.filter({ id: e.sequence_id }))[0];
  const sends = await db.CampaignSend.filter({ enrollment_id: e.id, step_index: w.step_index }, '-created_date', 10);
  const sent = sends.find((s: any) => s.status === 'sent' || s.status === 'bounced' || s.status === 'complained');
  if (sent) {
    const at = new Date(sent.sent_at || now.toISOString());
    await db.SequenceEnrollment.update(e.id, { last_email_at: at.toISOString() });
    return { sent: sent.id, next: await advance(db, { ...e, last_email_at: at.toISOString() }, seq, { index: w.step_index, kind: 'email', at: at.toISOString(), send_id: sent.id }, at) };
  }
  if (m?.status === 'cancelled') {
    await db.SequenceEnrollment.update(e.id, { status: 'Paused', paused_at: now.toISOString(), waiting: null, stop_note: 'Its queued email was cancelled' });
    return { paused: 'queued email cancelled' };
  }
  // Not sent. A failed send (quota, provider error) is tried again in an hour; a skipped one means
  // they can't be emailed any more.
  const failed = sends.find((s: any) => s.status === 'failed');
  if (failed || m?.status === 'failed') {
    await db.SequenceEnrollment.update(e.id, { waiting: null, next_due_at: new Date(now.getTime() + 3600_000).toISOString() });
    return { retry: failed?.error || m?.error || 'send failed' };
  }
  const [client] = await db.Client.filter({ id: e.client_id });
  const c = emailConsent(client);
  const reason: StopReason = c.reason === 'unsubscribed' ? 'Unsubscribed' : c.reason === 'bounced' ? 'Bounced' : 'Not contactable';
  await stopEnrollments(db, e.client_id, reason, { only: e.id, note: c.ok ? 'The email was not sent' : c.label });
  return { stopped: reason };
}

async function runStep(db: any, e: any, seq: any, now: Date, o: { plan: Planner; templateOk?: (t: any) => Promise<string | null> }) {
  if (!seq) { await stopEnrollments(db, e.client_id, 'Manual', { only: e.id, note: 'Sequence deleted' }); return { stopped: 'sequence deleted' }; }
  if (!seq.is_active) return null; // switched off: everyone waits
  const step: Step = seq.steps?.[e.step_index];
  if (!step) { await db.SequenceEnrollment.update(e.id, { status: 'Completed', ended_at: now.toISOString(), ended_by: 'system', next_due_at: null }); return { completed: true }; }
  if (!inWindow(seq, now)) return null;
  const [client] = await db.Client.filter({ id: e.client_id });
  if (!client) { await stopEnrollments(db, e.client_id, 'Manual', { only: e.id, note: 'Client deleted' }); return { stopped: 'client deleted' }; }

  if (step.kind === 'task') {
    if (step.task_condition === 'engaged_or_hot' && !(await engagedOrHot(db, e, client))) {
      return { task: 'skipped', next: await advance(db, e, seq, { index: e.step_index, kind: 'task', at: now.toISOString(), skipped: 'Not opened twice or clicked, and not Hot' }, now) };
    }
    const linkedIn = step.task_method === 'LinkedIn';
    const task = await db.CRMTask.create({
      client_id: client.id, title: `${step.task_title || 'Follow-up call'}: ${clientName(client)}`,
      task_type: linkedIn ? 'LinkedIn' : 'Follow-up', contact_method: linkedIn ? 'Email' : step.task_method || 'Phone Call',
      status: 'Pending', priority: 'Medium', due_date: ukDay(now), assigned_to: await ownerName(db, seq.task_assignee || ''), auto_triggered: true, related_entity_type: 'None',
      notes: [`Step ${e.step_index + 1} of the sequence "${seq.name}".`, step.task_notes].filter(Boolean).join('\n'),
    });
    return { task: task.id, next: await advance(db, e, seq, { index: e.step_index, kind: 'task', at: now.toISOString(), task_id: task.id }, now) };
  }

  // Email: check it can still go, then put it on the send queue at the time the planner allows.
  const [t] = await db.CampaignTemplate.filter({ id: step.template_id });
  const bad = !t ? 'Its email template was deleted' : t.is_marketing !== true ? 'Its template is not a marketing template' : t.is_active === false ? 'Its template is switched off' : o.templateOk ? await o.templateOk(t) : null;
  if (bad) {
    await db.SequenceEnrollment.update(e.id, { status: 'Paused', paused_at: now.toISOString(), stop_note: `Step ${e.step_index + 1}: ${bad}` });
    return { paused: bad };
  }
  const c = emailConsent(client);
  if (!c.ok) {
    const reason: StopReason = c.reason === 'unsubscribed' ? 'Unsubscribed' : c.reason === 'bounced' ? 'Bounced' : 'Not contactable';
    await stopEnrollments(db, client.id, reason, { only: e.id, note: c.label });
    return { stopped: reason };
  }
  const at = await o.plan(client, t.id);
  const msg = await db.ScheduledMessage.create({
    channel: 'email', status: 'pending', send_after: at < now.toISOString() ? now.toISOString() : at, queued_by: 'sequence',
    payload: {
      _target_function: 'sendCampaignEmail', action: 'send_batch', template_id: t.id, client_ids: [client.id],
      batch_id: `seq-${seq.id}-${e.step_index}`, audience_name: `Sequence: ${seq.name} · step ${e.step_index + 1}`,
      trigger_type: 'sequence', scheduled: true, _service_invoke: true,
      sequence_id: seq.id, enrollment_id: e.id, step_index: e.step_index,
      _campaign: { template_name: t.name, mode: 'sequence', by: 'sequence' },
    },
  });
  await db.SequenceEnrollment.update(e.id, { waiting: { step_index: e.step_index, message_id: msg.id, queued_at: now.toISOString(), send_after: msg.send_after } });
  return { queued: msg.id, send_after: msg.send_after };
}

// ── Replies ─────────────────────────────────────────────────────────────────
/**
 * Reply-To for a marketing email, carrying the send's token, from MARKETING_REPLY_TO (e.g.
 * "replies+{token}@reply.netevo.co.uk"). The address must reach the receiving webhook with the token
 * intact. Not set → null: no Reply-To, replies go to the From address as before and are matched by
 * sender + "Re: <subject>" when they reach the PSA inbox. (M365 rejects psa+<token>@netevo.co.uk:
 * plus addressing isn't on for that address, so it can't be the default.)
 */
export function replyToAddress(token: string, template = Deno.env.get('MARKETING_REPLY_TO') || ''): string | null {
  const t = template.trim();
  return t.includes('{token}') && /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(t.replace('{token}', token)) ? t.replace('{token}', token) : null;
}

const TOKEN_RE = /\+([a-f0-9]{32})@/i;
/** The send token from the address a reply went to (To, Cc, or the forwarding headers). */
export function replyToken(mail: { to?: any; cc?: any; headers?: Record<string, any> }): string | null {
  const parts: string[] = [];
  const add = (v: any) => { if (Array.isArray(v)) v.forEach(add); else if (v && typeof v === 'object') parts.push(String(v.email || v.address || '')); else if (v) parts.push(String(v)); };
  add(mail.to); add(mail.cc);
  for (const [k, v] of Object.entries(mail.headers || {})) if (/^(to|cc|delivered-to|x-original-to|x-forwarded-to|envelope-to|resent-to)$/i.test(k)) add(v);
  for (const p of parts) { const m = p.match(TOKEN_RE); if (m) return m[1].toLowerCase(); }
  return null;
}

export function isUnsubscribeReply(subject: string, text: string): boolean {
  const body = String(text || '').split(/\n\s*(>|on .{5,80} wrote:|-----original message|from: )/i)[0].trim();
  const s = `${subject || ''}\n${body}`.toLowerCase();
  if (/\b(unsubscribe|remove me|take me off|opt me out|stop emailing|stop sending|no more emails)\b/.test(s)) return true;
  return /^\s*stop[.!]?\s*$/i.test(body);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** "Back on Monday 15th December", "returning 15/12/2026": the first such date in the next 60 days. */
export function returnDate(text: string, now = new Date()): string | null {
  const s = String(text || '').slice(0, 3000);
  const cue = s.search(/\b(back|return(ing)?|until|from)\b/i);
  const tail = cue >= 0 ? s.slice(cue, cue + 200) : s.slice(0, 400);
  const year = ukParts(now).y;
  const cands: Date[] = [];
  for (const m of tail.matchAll(/\b(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?\b/g)) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : year;
    cands.push(new Date(Date.UTC(y, +m[2] - 1, +m[1])));
  }
  for (const m of tail.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3,9})\b(?:\s+(\d{4}))?/gi)) {
    const mi = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mi >= 0) cands.push(new Date(Date.UTC(m[3] ? +m[3] : year, mi, +m[1])));
  }
  for (const m of tail.matchAll(/\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?\b/gi)) {
    const mi = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    if (mi >= 0) cands.push(new Date(Date.UTC(year, mi, +m[2])));
  }
  const ok = cands.map((d) => (d.getTime() < now.getTime() - DAY ? new Date(Date.UTC(d.getUTCFullYear() + 1, d.getUTCMonth(), d.getUTCDate())) : d))
    .filter((d) => !isNaN(d.getTime()) && d.getTime() >= now.getTime() - DAY && d.getTime() <= now.getTime() + 60 * DAY)
    .sort((a, b) => a.getTime() - b.getTime());
  return ok[0] ? ok[0].toISOString().slice(0, 10) : null;
}

type Notify = (emails: string[], title: string, message: string, link: string) => Promise<void>;

async function staffFor(db: any, seq: any): Promise<string[]> {
  if (seq?.task_assignee) return [seq.task_assignee];
  const users = await db.User.list('-created_date', 200).catch(() => []);
  return users.filter((u: any) => !u.disabled && ['admin', 'manager', 'sales'].includes(u.role)).map((u: any) => u.email);
}

/**
 * The client replied (by email, or staff pressed Replied): stop the sequence, move a prospect
 * from Targeted or In sequence to Engaged, log it and make a follow-up task for the next working day.
 */
export async function recordReply(db: any, client: any, o: {
  by: string; kind: 'reply' | 'manual'; send?: any; from?: string; subject?: string; text?: string; message_id?: string; matched_by?: string; now?: Date; notify?: Notify; appUrl?: string;
  replyId?: string; // an unmatched reply being matched by hand: update it instead of adding one
}) {
  const now = o.now || new Date();
  const live = await liveEnrollments(db, client.id);
  const enr = (o.send?.enrollment_id && live.find((e: any) => e.id === o.send.enrollment_id)) || live[0] || null;
  const [seq] = enr ? await db.Sequence.filter({ id: enr.sequence_id }) : [];
  // Which email they answered: the given one, else their latest campaign email.
  const send = o.send || (await db.CampaignSend.filter({ client_id: client.id, status: 'sent' }, '-sent_at', 1).catch(() => []))[0] || null;
  const text = String(o.text || '');
  const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 500);
  const fields = {
    status: 'matched', kind: o.kind, matched_by: o.matched_by || (o.kind === 'manual' ? 'manual' : null),
    client_id: client.id, client_name: clientName(client), send_id: send?.id || null, template_id: send?.template_id || null, template_name: send?.template_name || null,
    batch_id: send?.batch_id || null, sequence_id: send?.sequence_id || enr?.sequence_id || null, enrollment_id: send?.enrollment_id || enr?.id || null, step_index: send?.step_index ?? null,
    from: o.from || null, subject: o.subject || (o.kind === 'manual' ? 'Replied (recorded by staff)' : ''), snippet, text: text.slice(0, 100000),
    message_id: o.message_id || null, received_at: now.toISOString(), handled_by: o.by,
  };
  const reply = o.replyId ? { id: o.replyId, ...(await db.CampaignReply.update(o.replyId, fields)) } : await db.CampaignReply.create(fields);
  if (send) await db.CampaignSend.update(send.id, { replied_at: send.replied_at || now.toISOString(), reply_count: (send.reply_count || 0) + 1 }).catch(() => {});
  // Stop first, so the stage change below doesn't also stop it as "Stage changed".
  const stopped = await stopEnrollments(db, client.id, 'Replied', { by: o.by });
  if (enr) await db.SequenceEnrollment.update(enr.id, { replied_at: now.toISOString() }).catch(() => {});
  let engaged = false;
  if (isProspect(client) && (!client.sales_stage || client.sales_stage === 'Targeted' || client.sales_stage === 'In sequence')) {
    await db.Client.update(client.id, { sales_stage: 'Engaged', stage_changed_at: now.toISOString() });
    engaged = true;
  }
  const fullLink = `${o.appUrl || ''}/campaigns?tab=replies&reply=${reply.id}`;
  await db.ClientCommsLog.create({
    client_id: client.id, channel: 'Email', direction: 'Inbound',
    subject: o.kind === 'manual' ? 'Replied to campaign email' : (o.subject || 'Reply to campaign email'),
    body: o.kind === 'manual' ? `Replied to campaign email${send ? ` "${send.subject}"` : ''} (recorded by ${o.by}).` : `${snippet}${text.length > 500 ? '…' : ''}\n\nFull reply: ${fullLink}`,
    sent_at: now.toISOString(), sent_by: o.kind === 'manual' ? o.by : undefined, contact_name: o.from || undefined,
    source: o.kind === 'manual' ? 'Campaign reply (manual)' : 'Campaign reply', related_entity_type: 'None', call_ref: o.message_id || undefined,
  }).catch(() => {});
  const assignee = await ownerName(db, seq?.task_assignee || '');
  const task = await db.CRMTask.create({
    client_id: client.id, title: `Reply from ${clientName(client)}: follow up`, task_type: 'Follow-up', contact_method: 'Phone Call',
    status: 'Pending', priority: 'High', due_date: nextWorkingDay(now), assigned_to: assignee, auto_triggered: true, related_entity_type: 'None',
    notes: `${o.kind === 'manual' ? 'Marked as replied' : 'Replied'} to ${send ? `"${send.subject}"` : 'a campaign email'}${enr ? ` (sequence ${enr.sequence_name})` : ''}.${snippet ? `\n\n${snippet}` : ''}`,
  });
  await db.CampaignReply.update(reply.id, { task_id: task.id }).catch(() => {});
  if (o.notify && o.kind !== 'manual') {
    await o.notify(await staffFor(db, seq), `Reply from ${clientName(client)}`, `${o.subject || ''}: ${snippet.slice(0, 200)}`, `/clients/${client.id}`).catch(() => {});
  }
  return { reply, task, stopped, engaged };
}

/**
 * An email arrived. If it answers a campaign email (token in the address it went to, or failing that
 * "Re: <subject>" from the client's address), handle it here and return handled: true so it doesn't
 * open a ticket. Out-of-office replies are logged but don't stop the sequence; "unsubscribe" replies
 * withdraw consent.
 */
export async function handleInboundReply(db: any, mail: {
  to?: any; cc?: any; headers?: Record<string, any>; from: string; senderEmail: string; subject: string; text: string; message_id?: string | null;
}, o: { notify: Notify; appUrl?: string; now?: Date }) {
  const now = o.now || new Date();
  if (mail.message_id && (await db.CampaignReply.filter({ message_id: mail.message_id }).catch(() => [])).length) return { handled: true, duplicate: true };
  const token = replyToken(mail);
  let send: any = null, matched_by = '';
  if (token) {
    [send] = await db.CampaignSend.filter({ tracking_token: token });
    matched_by = 'token';
  }
  if (!send && !token) {
    // No token (forwarded without it, or replied to an old email): a "Re:" of a campaign email
    // we sent to this address in the last 90 days.
    const subj = String(mail.subject || '').replace(/^\s*((re|aw|antw|sv|fw|fwd)\s*:\s*)+/i, '').trim().toLowerCase();
    if (!subj || subj === String(mail.subject || '').trim().toLowerCase() || !mail.senderEmail) return { handled: false };
    const since = new Date(now.getTime() - 90 * DAY).toISOString();
    const sends = await db.CampaignSend.filter({ recipient_email: { $in: [mail.senderEmail, mail.senderEmail.toLowerCase()] }, created_date: { $gte: since } }, '-created_date', 50).catch(() => []);
    send = sends.find((s: any) => String(s.subject || '').trim().toLowerCase() === subj) || null;
    if (!send) return { handled: false };
    matched_by = 'sender';
  }
  if (!send && token && mail.senderEmail) {
    // It went to the replies address but the token is unknown (mangled, or an old send): it's still
    // a campaign reply, so fall back to the latest campaign email we sent to this address in 90 days.
    const since = new Date(now.getTime() - 90 * DAY).toISOString();
    const sends = await db.CampaignSend.filter({ recipient_email: { $in: [mail.senderEmail, mail.senderEmail.toLowerCase()] }, created_date: { $gte: since } }, '-created_date', 50).catch(() => []);
    send = sends.find((s: any) => ['sent', 'bounced', 'complained'].includes(s.status)) || null;
    if (send) matched_by = 'sender';
  }
  const automated = isAutomatedEmail(mail.from, mail.subject, mail.headers || {});
  const text = String(mail.text || '');
  const [client] = send ? await db.Client.filter({ id: send.client_id }) : [];
  if (!send || !client) {
    // A token we don't know: keep it for someone to match by hand.
    const r = await db.CampaignReply.create({ status: 'unmatched', kind: automated ? 'auto_reply' : 'reply', from: mail.from, subject: mail.subject,
      snippet: text.replace(/\s+/g, ' ').trim().slice(0, 500), text: text.slice(0, 100000), message_id: mail.message_id || null, received_at: now.toISOString() });
    if (!automated) await o.notify(await staffFor(db, null), 'Unmatched reply to a campaign email', `${mail.from}: ${mail.subject}`, `/campaigns?tab=replies&reply=${r.id}`).catch(() => {});
    return { handled: true, unmatched: r.id };
  }
  const base = { client_id: client.id, client_name: clientName(client), send_id: send.id, template_id: send.template_id, template_name: send.template_name, batch_id: send.batch_id || null,
    sequence_id: send.sequence_id || null, enrollment_id: send.enrollment_id || null, step_index: send.step_index ?? null, from: mail.from, subject: mail.subject,
    snippet: text.replace(/\s+/g, ' ').trim().slice(0, 500), text: text.slice(0, 100000), message_id: mail.message_id || null, received_at: now.toISOString(), matched_by };

  if (automated) {
    const back = returnDate(text, now) || returnDate(mail.subject, now);
    const r = await db.CampaignReply.create({ ...base, status: 'matched', kind: 'auto_reply', return_date: back });
    await db.ClientCommsLog.create({ client_id: client.id, channel: 'Email', direction: 'Inbound', subject: mail.subject, body: `Automatic reply${back ? ` (back ${back})` : ''}: ${base.snippet}`,
      sent_at: now.toISOString(), contact_name: mail.from, source: 'Campaign reply (automatic)', related_entity_type: 'None', call_ref: mail.message_id || undefined }).catch(() => {});
    // Push the next step back to the day they're back, if it said.
    let pushed: string | null = null;
    if (back) {
      for (const e of await liveEnrollments(db, client.id)) {
        const backAt = ukTime(+back.slice(0, 4), +back.slice(5, 7), +back.slice(8, 10), 9, 0);
        if (!e.waiting && e.next_due_at && Date.parse(e.next_due_at) < backAt.getTime()) {
          await db.SequenceEnrollment.update(e.id, { next_due_at: backAt.toISOString() });
          pushed = backAt.toISOString();
        }
      }
    }
    return { handled: true, auto_reply: r.id, pushed };
  }

  if (isUnsubscribeReply(mail.subject, text)) {
    const r = await db.CampaignReply.create({ ...base, status: 'matched', kind: 'unsubscribe' });
    await stopEnrollments(db, client.id, 'Unsubscribed', { by: 'email reply' });
    await withdrawConsent({ entities: db }, client, 'email_reply', { send_id: send.id, recorded_by: 'system', note: base.snippet.slice(0, 200) });
    await db.CampaignSend.update(send.id, { unsubscribed_at: now.toISOString(), replied_at: send.replied_at || now.toISOString(), reply_count: (send.reply_count || 0) + 1 }).catch(() => {});
    await db.ClientCommsLog.create({ client_id: client.id, channel: 'Email', direction: 'Inbound', subject: mail.subject, body: `Asked to be unsubscribed: ${base.snippet}`,
      sent_at: now.toISOString(), contact_name: mail.from, source: 'Campaign reply (unsubscribe)', related_entity_type: 'None', call_ref: mail.message_id || undefined }).catch(() => {});
    return { handled: true, unsubscribe: r.id };
  }

  const res = await recordReply(db, client, { by: 'email reply', kind: 'reply', send, from: mail.from, subject: mail.subject, text, message_id: mail.message_id || undefined, matched_by, now, notify: o.notify, appUrl: o.appUrl });
  return { handled: true, reply: res.reply.id, task: res.task.id, stopped: res.stopped };
}

// ── Results ─────────────────────────────────────────────────────────────────
export async function sequenceResults(db: any, seq: any) {
  const enr = await db.SequenceEnrollment.filter({ sequence_id: seq.id }, '-created_date', 5000);
  const sends = await db.CampaignSend.filter({ sequence_id: seq.id }, '-created_date', 20000).catch(() => []);
  const real = sends.filter((s: any) => ['sent', 'bounced', 'complained'].includes(s.status));
  const per = await realEngagement(db, real);
  const replies = await db.CampaignReply.filter({ sequence_id: seq.id }, '-received_at', 5000).catch(() => []);
  const byStatus: Record<string, number> = {}, byReason: Record<string, number> = {};
  for (const e of enr) { byStatus[e.status] = (byStatus[e.status] || 0) + 1; if (e.stop_reason) byReason[e.stop_reason] = (byReason[e.stop_reason] || 0) + 1; }
  const steps = (seq.steps || []).map((s: Step, i: number) => {
    const mine = real.filter((x: any) => x.step_index === i);
    let opened = 0, clicked = 0;
    for (const x of mine) { const p = per.get(x.id); if (p && (p.opens || p.clicks)) opened++; if (p?.clicks) clicked++; }
    const done = enr.reduce((n: number, e: any) => n + (e.steps_done || []).filter((d: any) => d.index === i && !d.skipped).length, 0);
    const skipped = enr.reduce((n: number, e: any) => n + (e.steps_done || []).filter((d: any) => d.index === i && d.skipped).length, 0);
    return { index: i, kind: s.kind, label: s.kind === 'email' ? s.template_name : s.task_title, sent: mine.length, opened, clicked,
      replies: replies.filter((r: any) => r.step_index === i && r.kind !== 'auto_reply').length, tasks: s.kind === 'task' ? done : undefined, skipped: s.kind === 'task' ? skipped : undefined };
  });
  // Meetings: prospects reaching Meeting booked while enrolled or within 30 days after.
  let meetings = 0;
  const clientIds = [...new Set(enr.map((e: any) => e.client_id))];
  const changes: any[] = [];
  for (let i = 0; i < clientIds.length; i += 500) changes.push(...await db.SalesStageChange.filter({ client_id: { $in: clientIds.slice(i, i + 500) }, to_stage: 'Meeting booked' }, '-changed_at', 5000).catch(() => []));
  for (const e of enr) {
    const from = Date.parse(e.enrolled_at || e.created_date);
    const until = (e.ended_at ? Date.parse(e.ended_at) : Date.now()) + 30 * DAY;
    if (changes.some((c) => c.client_id === e.client_id && Date.parse(c.changed_at) >= from && Date.parse(c.changed_at) <= until)) meetings++;
  }
  return {
    enrolled: enr.length, active: byStatus.Active || 0, paused: byStatus.Paused || 0, completed: byStatus.Completed || 0, stopped: byStatus.Stopped || 0,
    stopped_by_reason: byReason, replies: replies.filter((r: any) => r.kind === 'reply' || r.kind === 'manual').length,
    health_checks: byReason['Health Check'] || 0, meetings, steps,
  };
}

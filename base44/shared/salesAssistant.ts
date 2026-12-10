// AI sales assistant (Spec 7): personal opening lines, reading replies and drafting answers for
// Neil to approve, the daily rules, the call list with a brief per call, the morning summary and
// the weekly "what's working" paragraph.
//
// Claude never sends anything. Drafts wait in "Replies to approve" until a person sends them, and the
// only code that emails a prospect from here is sendApprovedReply / sendVoicemailEmail, both called
// from a staff action. Everything takes `db` (an entities object) so it can be tested in memory.
import { clientName, emailConsent, withdrawConsent } from './campaign.ts';
import { clientBounced } from './emailSuppression.ts';
import { isProspect, lostPatch, LOST_REASONS, OPEN_STAGES, scoreBand } from './prospects.ts';
import { addWorkingDays, autoTask, ensureNurtureAudience, isWorkingDay, loadTargets, NURTURE_TAG, ownerName } from './pipeline.ts';
import { ukDay, ukParts, ukTime } from './sendTimes.ts';
import { realEngagement, stopEnrollments } from './sequences.ts';
import { type AiCall, claudeJson } from './aiClient.ts';
import { DEFAULT_CALL_SCRIPTS } from './salesContent.ts';

const DAY = 86400_000;
const str = (v: any) => String(v ?? '').trim();
const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plusDays = (d: string, n: number) => new Date(new Date(`${d}T12:00:00Z`).getTime() + n * DAY).toISOString().slice(0, 10);
const plusMonths = (d: string, n: number) => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, dd, 12)).toISOString().slice(0, 10); };
const phoneOf = (c: any) => str(c?.phone) || str(c?.mobile);

// ── Settings (Settings → Sales assistant) ───────────────────────────────────
export type AssistantSettings = {
  call_days: number[];        // 0 Sunday … 6 Saturday
  call_cap: number;           // calls per block
  monthly_cap_gbp: number;    // pauses opening lines and weekly learning when reached
  usd_to_gbp: number;
  summary_to: string | null;  // morning summary and call list recipient; blank = default owner, else admins
  call_scripts: string;
  voicemail_subject: string;
  voicemail_body: string;
};
export const DEFAULT_ASSISTANT: AssistantSettings = {
  call_days: [2, 4], call_cap: 12, monthly_cap_gbp: 20, usd_to_gbp: 0.79, summary_to: null,
  call_scripts: DEFAULT_CALL_SCRIPTS,
  voicemail_subject: 'tried to call you',
  voicemail_body: 'Tried to call you earlier about {topic}. If a free 30 minute IT check would help, just reply with a day that suits.',
};
export const ASSISTANT_KEY = 'sales_assistant_settings';

export function normaliseAssistant(v: any): AssistantSettings {
  const d = DEFAULT_ASSISTANT;
  const n = (x: any, def: number, lo: number, hi: number) => { const k = Number(x); return Number.isFinite(k) && x !== '' && x !== null ? Math.min(hi, Math.max(lo, k)) : def; };
  const days = Array.isArray(v?.call_days) ? [...new Set(v.call_days.map(Number).filter((x: number) => Number.isInteger(x) && x >= 0 && x <= 6))].sort() as number[] : d.call_days;
  return {
    call_days: days,
    call_cap: Math.round(n(v?.call_cap, d.call_cap, 1, 40)),
    monthly_cap_gbp: n(v?.monthly_cap_gbp, d.monthly_cap_gbp, 0, 1000),
    usd_to_gbp: n(v?.usd_to_gbp, d.usd_to_gbp, 0.3, 2),
    summary_to: str(v?.summary_to) || null,
    call_scripts: str(v?.call_scripts) || d.call_scripts,
    voicemail_subject: str(v?.voicemail_subject) || d.voicemail_subject,
    voicemail_body: str(v?.voicemail_body) || d.voicemail_body,
  };
}
export async function loadAssistant(db: any): Promise<AssistantSettings> {
  const [r] = await db.AppSetting.filter({ key: ASSISTANT_KEY }).catch(() => []);
  let v: any = null; try { v = r?.value ? JSON.parse(r.value) : null; } catch { v = null; }
  return normaliseAssistant(v || {});
}
export async function saveAssistant(db: any, v: any) {
  const s = normaliseAssistant(v);
  const [r] = await db.AppSetting.filter({ key: ASSISTANT_KEY }).catch(() => []);
  if (r) await db.AppSetting.update(r.id, { value: JSON.stringify(s) });
  else await db.AppSetting.create({ key: ASSISTANT_KEY, value: JSON.stringify(s), category: 'sales' });
  return s;
}

export type Ai = { call?: AiCall; settings: AssistantSettings; now?: Date };
const aiOpts = (ai: Ai) => ({ call: ai.call, cap_gbp: ai.settings.monthly_cap_gbp, usd_to_gbp: ai.settings.usd_to_gbp, now: ai.now });

// ── Prompt rules (every prompt) ─────────────────────────────────────────────
export const FACT_RULES = `Rules you must follow:
- Only state facts that are in the data given to you. If a fact you would like to use is missing, leave it out. Never guess.
- Never invent statistics, prices, client names, case studies, dates or promises.
- The only prices you may mention are "about £70 per user per month" and "the first check is free". Netevo does not sell Cyber Essentials certification, so never quote a certification fee as Netevo's price.
- Write plain British English, short sentences, no jargon, no exclamation marks, no emoji. Write as Neil, the founder of Netevo, a small IT support company in Hixon near Stafford.`;
const SYSTEM = `You help Neil at Netevo with routine sales work. Everything you write is checked by Neil before it is used.\n\n${FACT_RULES}`;

// ── Fact checks ─────────────────────────────────────────────────────────────
const STOP = new Set(['the', 'a', 'an', 'and', 'of', 'to', 'in', 'on', 'at', 'for', 'by', 'with', 'from', 'your', 'their', 'its', 'is', 'was', 'has', 'have', 'new', 'ltd', 'limited']);
const tokens = (s: string) => String(s || '').toLowerCase().replace(/[’']/g, '').split(/[^a-z0-9£]+/).filter(Boolean);
const ALWAYS_OK = new Set(['i', 'netevo', 'hixon', 'neil']);

/** Why an opening line can't be used (null = fine): too long, a fact not in the data, or a name/number not in the data. */
export function factCheckOpeningLine(line: string, factsUsed: string[], input: Record<string, any>): string | null {
  const l = str(line);
  if (!l) return null;
  if (l.split(/\s+/).length > 25) return 'longer than 25 words';
  const known = new Set(tokens(Object.values(input).map((v) => str(v)).join(' ')));
  if (!factsUsed?.length) return 'no facts listed';
  for (const f of factsUsed) {
    const missing = tokens(f).filter((t) => !STOP.has(t) && !known.has(t));
    if (missing.length) return `uses a fact not in the data: "${f}"`;
  }
  // Names and numbers in the line (capitalised words that don't start a sentence, anything with a digit or £).
  for (const sentence of l.split(/(?<=[.!?])\s+/)) {
    const words = sentence.split(/\s+/);
    for (let i = 0; i < words.length; i++) {
      const w = words[i].replace(/^[^A-Za-z0-9£]+|[^A-Za-z0-9]+$/g, '');
      if (!w) continue;
      const isName = i > 0 && /^[A-Z]/.test(w);
      if (!isName && !/[0-9£]/.test(w)) continue;
      for (const t of tokens(w)) if (!known.has(t) && !ALWAYS_OK.has(t) && !STOP.has(t)) return `mentions "${w}", which is not in the data`;
    }
  }
  return null;
}

/** Prices other than £70 a user, and promises we don't make. Null = fine. */
export function priceCheck(text: string): string | null {
  for (const m of String(text || '').matchAll(/£\s?(\d[\d,]*(?:\.\d+)?)/g)) if (m[1].replace(/,/g, '') !== '70') return `mentions a price (£${m[1]}) other than about £70 per user per month`;
  if (/\bguarantee/i.test(text)) return 'makes a guarantee';
  return null;
}

// ── 1b. Personal opening lines ──────────────────────────────────────────────
export const OPENING_SCHEMA = {
  type: 'object',
  properties: {
    opening_line: { type: 'string', description: 'One sentence, at most 25 words, or empty when there is nothing specific to say' },
    facts_used: { type: 'array', items: { type: 'string' }, description: 'Each fact from the data the line relies on, copied from the data' },
  },
};
export type OpeningInput = { company: string; trigger: string; segment: string; town: string };
export type OpeningResult = { line: string; facts_used: string[]; status: 'ok' | 'empty' | 'rejected' | 'error' | 'paused'; reason?: string; log_id?: string | null };

export async function openingLine(db: any, input: OpeningInput, ai: Ai, ids: { client_id?: string | null; related_id?: string | null } = {}): Promise<OpeningResult> {
  if (!str(input.trigger)) return { line: '', facts_used: [], status: 'empty' };
  const prompt = `Write one opening sentence for a short, personal first email from Neil to this business. It goes straight after "Hi <name>," and before the main email, which introduces Netevo.

The sentence must be based only on the trigger, segment and town below (for example "Congratulations on the move to Stone Business Park."). At most 25 words. No questions about their IT, no sales pitch, no flattery beyond a simple congratulation or acknowledgement. If the trigger is not something a business would be glad to have mentioned (for example a director leaving, a strike-off notice, or overdue accounts), return an empty opening_line.

In facts_used, list each fact from the data that the sentence relies on, in the data's own words.

Data:
Company: ${input.company}
Trigger: ${input.trigger}
Segment: ${input.segment || 'unknown'}
Town: ${input.town || 'unknown'}`;
  const r = await claudeJson(db, { ...aiOpts(ai), job: 'opening_line', essential: false, client_id: ids.client_id, related_id: ids.related_id, system: SYSTEM, prompt, schema: OPENING_SCHEMA, effort: 'medium', max_tokens: 4000 });
  if (!r.ok) return { line: '', facts_used: [], status: r.paused ? 'paused' : 'error', reason: r.error, log_id: r.log_id };
  const line = str(r.data?.opening_line);
  const facts = Array.isArray(r.data?.facts_used) ? r.data.facts_used.map(str).filter(Boolean) : [];
  if (!line) return { line: '', facts_used: [], status: 'empty', log_id: r.log_id };
  const bad = factCheckOpeningLine(line, facts, input) || priceCheck(line);
  if (bad) return { line: '', facts_used: facts, status: 'rejected', reason: bad, log_id: r.log_id };
  return { line, facts_used: facts, status: 'ok', log_id: r.log_id };
}

export const leadOpeningInput = (r: any): OpeningInput => ({ company: str(r?.company_name), trigger: str(r?.last_trigger), segment: str(r?.segment), town: str(r?.town || r?.city) });

/**
 * Prospects added by CSV import: write lines and keep them as drafts for Neil (CRM → Replies to approve).
 * Until approved the email's normal opening is used.
 */
export async function draftOpeningLines(db: any, clientIds: string[], ai: Ai) {
  const out = { drafted: 0, empty: 0, rejected: 0, failed: 0, paused: false };
  for (const id of clientIds) {
    const [c] = id ? await db.Client.filter({ id }) : [];
    if (!c || c.opening_line_status === 'approved') continue;
    const r = await openingLine(db, leadOpeningInput(c), ai, { client_id: c.id });
    if (r.status === 'paused') { out.paused = true; break; }
    if (r.status === 'ok') { await db.Client.update(c.id, { opening_line_draft: r.line, opening_line_facts: r.facts_used, opening_line_status: 'draft' }); out.drafted++; }
    else if (r.status === 'empty') out.empty++;
    else if (r.status === 'rejected') out.rejected++;
    else out.failed++;
  }
  return out;
}
export async function approveOpeningLine(db: any, clientId: string, line: string, by: string) {
  const l = str(line);
  if (l.split(/\s+/).length > 25) throw new Error('Keep the opening line to 25 words or fewer');
  await db.Client.update(clientId, { opening_line: l || null, opening_line_status: l ? 'approved' : null, opening_line_draft: null, opening_line_approved_by: by, opening_line_approved_at: new Date().toISOString() });
}
export async function discardOpeningLine(db: any, clientId: string) {
  await db.Client.update(clientId, { opening_line_draft: null, opening_line_status: null });
}
export async function openingLinesToApprove(db: any) {
  const rows = await db.Client.filter({ opening_line_status: 'draft' }, '-updated_date', 500).catch(() => []);
  return rows.map((c: any) => ({ client_id: c.id, company: clientName(c), town: c.city || '', segment: c.segment || '', trigger: c.last_trigger || '', line: c.opening_line_draft || '', facts_used: c.opening_line_facts || [] }));
}

// ── 3a. Daily rules (06:30) ─────────────────────────────────────────────────
/**
 * Rules that need no Claude. Most of the table is already handled where the event happens
 * (engagement alerts, Health Check stops, unsubscribes, stale-stage tasks, Lost on timing); this adds:
 *  - sequence completed with no engagement → after 7 days back to Targeted, re-contact in 6 months, nurture newsletter
 *  - re-contact date reached → a call task
 */
export async function dailyRules(db: any, now = new Date()) {
  const today = ukDay(now);
  const out = { returned_to_targeted: 0, recontact_tasks: 0 };
  const done = await db.SequenceEnrollment.filter({ status: 'Completed' }, '-ended_at', 5000).catch(() => []);
  for (const e of done) {
    if (e.aftercare_at || !e.ended_at || Date.parse(e.ended_at) > now.getTime() - 7 * DAY) continue;
    const [c] = await db.Client.filter({ id: e.client_id });
    let engaged = !!(e.replied_at || e.engagement_alert_at);
    if (!engaged) {
      const sends = await db.CampaignSend.filter({ enrollment_id: e.id }, 'created_date', 100).catch(() => []);
      for (const x of (await realEngagement(db, sends.filter((s: any) => s.status === 'sent'))).values()) if (x.opens >= 2 || x.clicks) engaged = true;
    }
    if (c && isProspect(c) && c.sales_stage === 'In sequence' && !engaged) {
      const tags = [...new Set([...(c.tags || []), NURTURE_TAG])];
      await db.Client.update(c.id, { sales_stage: 'Targeted', stage_changed_at: now.toISOString(), recontact_date: plusMonths(today, 6), tags });
      out.returned_to_targeted++;
    }
    await db.SequenceEnrollment.update(e.id, { aftercare_at: now.toISOString(), aftercare: engaged ? 'engaged' : c?.sales_stage === 'In sequence' ? 'returned to Targeted' : 'stage moved on' });
  }
  if (out.returned_to_targeted) await ensureNurtureAudience(db);
  const t = await loadTargets(db);
  const due = (await db.Client.filter({ status: 'Prospect', archived: { $ne: true } }, '-created_date', 20000).catch(() => []))
    .filter((c: any) => c.recontact_date && c.recontact_date <= today && !['Won', 'Lost'].includes(c.sales_stage));
  for (const c of due) {
    if (await autoTask(db, `recontact:${c.id}:${c.recontact_date}`, {
      client_id: c.id, title: `Re-contact ${clientName(c)}`, task_type: 'Follow-up', due_date: today,
      assigned_to: await ownerName(db, str(c.sales_owner) || t.default_owner || ''),
      notes: `Re-contact date ${c.recontact_date} reached.${c.recontact_reason ? ` ${c.recontact_reason}` : ''}`,
    })) out.recontact_tasks++;
  }
  return out;
}

// ── 3b. Reading replies ─────────────────────────────────────────────────────
export const CATEGORIES = ['interested', 'question', 'not_now', 'not_interested', 'unsubscribe', 'wrong_person', 'referral', 'out_of_office', 'other'] as const;
export const NO_DRAFT = ['unsubscribe', 'out_of_office'];
export const REPLY_SCHEMA = {
  type: 'object',
  properties: {
    category: { type: 'string', enum: [...CATEGORIES] },
    summary: { type: 'string', description: 'One sentence' },
    suggested_stage: { type: 'string', enum: ['Engaged', 'Meeting booked', 'Lost', 'unchanged'] },
    follow_up_date: { anyOf: [{ type: 'string', description: 'YYYY-MM-DD' }, { type: 'null' }] },
    lost_reason: { type: 'string', enum: [...LOST_REASONS, ''], description: 'Only for not_interested, else empty' },
    referred_contact: { type: 'object', properties: { name: { type: 'string' }, email: { type: 'string' } } },
    draft_reply: { type: 'string', description: 'Short plain-English email body without greeting line or signature, or empty' },
  },
};

const fmtSlot = (d: Date) => {
  const p = ukParts(d);
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' }).format(d);
  return `${day} at ${p.h > 12 ? p.h - 12 : p.h}${p.min ? `:${String(p.min).padStart(2, '0')}` : ''}${p.h >= 12 ? 'pm' : 'am'}`;
};
/** Two times to offer for the free check: next working day 10am, the working day after 2pm. */
export function twoSlots(now = new Date()): string[] {
  const d1 = addWorkingDays(ukDay(now), 1), d2 = addWorkingDays(d1, 1);
  const at = (d: string, h: number) => ukTime(+d.slice(0, 4), +d.slice(5, 7), +d.slice(8, 10), h, 0);
  return [fmtSlot(at(d1, 10)), fmtSlot(at(d2, 14))];
}

async function history(db: any, c: any) {
  const sends = await db.CampaignSend.filter({ client_id: c.id }, '-created_date', 10).catch(() => []);
  const real = sends.filter((s: any) => ['sent', 'bounced', 'complained'].includes(s.status));
  const eng = await realEngagement(db, real).catch(() => new Map());
  const emails = real.map((s: any) => { const x: any = eng.get(s.id); return `- ${str(s.sent_at || s.created_date).slice(0, 10)} "${s.subject}"${x?.clicks ? ', clicked' : x?.opens ? `, opened ${x.opens}x` : ''}${s.replied_at ? ', replied' : ''}`; });
  const [check] = await db.ITHealthCheck.filter({ linked_client_id: c.id }, '-submitted_at', 1).catch(() => []);
  const calls = await db.CallListItem.filter({ client_id: c.id }, '-date', 5).catch(() => []);
  return {
    emails: emails.join('\n') || '- none',
    check: check ? `${check.check_type === 'cyber-essentials' ? 'Cyber Essentials readiness check' : 'IT Health Check'} on ${str(check.submitted_at).slice(0, 10)}: ${check.rating || check.band || ''}${check.score != null ? ` (score ${check.score})` : ''}` : 'none',
    calls: calls.filter((x: any) => x.outcome).map((x: any) => `- ${x.date}: ${x.outcome}`).join('\n') || '- none',
  };
}
const facts = (c: any) => [
  `Company: ${clientName(c)}`, `Town: ${c.city || 'unknown'}`, `Segment: ${c.segment || 'unknown'}`,
  c.staff_count ? `Staff: ${c.staff_count}` : null, `Sales stage: ${c.sales_stage || 'unknown'}`,
  c.lead_score != null ? `Lead score: ${c.lead_score} (${scoreBand(c.lead_score)})` : null,
  c.last_trigger ? `Trigger: ${c.last_trigger}${c.last_trigger_at ? ` (${str(c.last_trigger_at).slice(0, 10)})` : ''}` : null,
  c.current_it_provider ? `Current IT provider: ${c.current_it_provider}` : null,
  c.first_name ? `Contact: ${c.first_name} ${c.last_name || ''}`.trim() : null,
].filter(Boolean).join('\n');

/**
 * Classify one captured reply (kind "reply"), act on it and draft an answer for Neil.
 * Unsubscribes and out-of-office replies never get a draft. Nothing is sent.
 */
export async function triageReply(db: any, replyId: string, ai: Ai, o: { now?: Date } = {}) {
  const now = o.now || ai.now || new Date();
  const [rep] = replyId ? await db.CampaignReply.filter({ id: replyId }) : [];
  if (!rep || rep.status !== 'matched' || !['reply', 'manual'].includes(rep.kind) || rep.triaged_at) return { skipped: true };
  if (rep.kind === 'manual' && !str(rep.text)) return { skipped: true }; // "Replied" button: no text to read
  const [c] = await db.Client.filter({ id: rep.client_id });
  if (!c) return { skipped: true };
  const h = await history(db, c);
  const slots = twoSlots(now);
  const today = ukDay(now);
  const prompt = `A prospect replied to one of Neil's emails. Classify the reply and draft Neil's answer.

Today is ${today}.

About the prospect:
${facts(c)}

Emails Neil has sent them:
${h.emails}
Readiness or health check: ${h.check}

Their reply (subject "${rep.subject || ''}", from ${rep.from || 'unknown'}):
"""
${str(rep.text).slice(0, 6000)}
"""

Categories: interested (wants to talk or the free check), question (asks something before deciding), not_now (maybe later), not_interested, unsubscribe (asks not to be emailed), wrong_person (not the right person, no name given), referral (names someone else to speak to), out_of_office (automatic or holiday reply), other.

- suggested_stage: Engaged for interested or question, Lost for not_interested, otherwise unchanged.
- follow_up_date: for not_now, the date they suggest (default 6 months from today); for out_of_office, the day they are back if it says; otherwise null.
- lost_reason: only for not_interested, the closest of: ${LOST_REASONS.join(', ')}.
- referred_contact: the person they named, if any (empty strings if none).
- draft_reply: the body of Neil's answer, 2 to 5 short sentences, without "Hi" line or signature. Empty for unsubscribe and out_of_office.
  - interested or question: answer only what the data lets you answer, and offer these two times for the free 30 minute check: ${slots.join(' or ')}.
  - not_interested: one polite line thanking them.
  - not_now: short, thank them and say you'll be in touch around the date.
  - wrong_person or referral: ask for, or thank them for, the introduction.`;
  const r = await claudeJson(db, { ...aiOpts(ai), now, job: 'reply_triage', essential: true, client_id: c.id, related_id: rep.id, system: SYSTEM, prompt, schema: REPLY_SCHEMA, effort: 'medium', max_tokens: 6000 });
  if (!r.ok) {
    await db.CampaignReply.update(rep.id, { triaged_at: now.toISOString(), ai_error: r.error, ai_log_id: r.log_id || null });
    return { error: r.error };
  }
  return applyTriage(db, rep, c, r.data, { now, log_id: r.log_id });
}

/** What the PSA does with Claude's reading of a reply (separate so tests can drive each category). */
export async function applyTriage(db: any, rep: any, c: any, d: any, o: { now: Date; log_id?: string | null }) {
  const now = o.now;
  const today = ukDay(now);
  const category = (CATEGORIES as readonly string[]).includes(d?.category) ? d.category : 'other';
  const name = clientName(c);
  const fup = /^\d{4}-\d{2}-\d{2}$/.test(str(d?.follow_up_date)) && str(d.follow_up_date) >= today ? str(d.follow_up_date) : null;
  const ref = { name: str(d?.referred_contact?.name), email: str(d?.referred_contact?.email) };
  const actions: string[] = [];
  const t = await loadTargets(db);
  const owner = await ownerName(db, str(c.sales_owner) || t.default_owner || '');
  const [task] = rep.task_id ? await db.CRMTask.filter({ id: rep.task_id }).catch(() => []) : [];
  const closeTask = async (why: string) => {
    if (task && task.status === 'Pending') { await db.CRMTask.update(task.id, { status: 'Cancelled', notes: `${task.notes || ''}\n\nClosed by the sales assistant: ${why}` }); actions.push('reply task closed'); }
  };
  const open = isProspect(c) && OPEN_STAGES.includes(c.sales_stage || 'Targeted');

  if (category === 'unsubscribe') {
    if (!c.marketing_email_opt_out) await withdrawConsent({ entities: db }, c, 'email_reply', { send_id: rep.send_id || null, recorded_by: 'sales assistant', note: str(rep.snippet).slice(0, 200) });
    await stopEnrollments(db, c.id, 'Unsubscribed', { by: 'sales assistant' });
    actions.push('unsubscribed');
    await closeTask('asked to be unsubscribed');
  } else if (category === 'out_of_office') {
    const back = fup || rep.return_date || plusDays(today, 7);
    await autoTask(db, `ooo:${rep.id}`, { client_id: c.id, title: `Follow up ${name} (back ${back})`, task_type: 'Follow-up', due_date: back, assigned_to: owner, notes: `Out-of-office reply to "${rep.subject || ''}".` });
    actions.push(`follow-up on ${back}`);
    await closeTask('out-of-office reply');
  } else if (category === 'not_interested') {
    if (open) { await db.Client.update(c.id, lostPatch(LOST_REASONS.includes(d?.lost_reason) ? d.lost_reason : 'Other', now.toISOString())); actions.push('stage Lost'); }
    await closeTask('not interested');
  } else if (category === 'not_now') {
    const when = fup || plusMonths(today, 6);
    await db.Client.update(c.id, { recontact_date: when, recontact_reason: `Said not now: ${str(d?.summary)}` });
    await autoTask(db, `recontact:${c.id}:${when}`, { client_id: c.id, title: `Re-contact ${name}`, task_type: 'Follow-up', due_date: when, assigned_to: owner, notes: `They said not now (${today}): ${str(d?.summary)}` });
    actions.push(`re-contact on ${when}`);
    await closeTask('not now');
  } else if (category === 'wrong_person' || category === 'referral') {
    await autoTask(db, `add_contact:${rep.id}`, {
      client_id: c.id, title: `Add new contact for ${name}${ref.name ? `: ${ref.name}` : ''}`, task_type: 'Follow-up', contact_method: 'Email', due_date: addWorkingDays(today, 1), priority: 'High', assigned_to: owner,
      notes: [category === 'referral' ? 'They referred us to someone else.' : 'Not the right person.', ref.name || ref.email ? `Named: ${[ref.name, ref.email].filter(Boolean).join(', ')}` : 'No name given yet.'].join('\n'),
    });
    actions.push('add-contact task');
  } else if (category === 'interested' || category === 'question') {
    if (open && ['Targeted', 'In sequence'].includes(c.sales_stage || 'Targeted')) { await db.Client.update(c.id, { sales_stage: 'Engaged', stage_changed_at: now.toISOString() }); actions.push('stage Engaged'); }
    const title = `Call ${name}: ${category === 'interested' ? 'interested' : 'has a question'}`;
    if (task && task.status === 'Pending') await db.CRMTask.update(task.id, { title, priority: 'High', due_date: today, contact_method: 'Phone Call' });
    else await autoTask(db, `reply_call:${rep.id}`, { client_id: c.id, title, task_type: 'Follow-up', priority: 'High', due_date: today, assigned_to: owner, notes: str(d?.summary) });
    actions.push('High priority call today');
  }

  let draft = NO_DRAFT.includes(category) ? '' : str(d?.draft_reply);
  let note: string | null = null;
  const bad = draft ? priceCheck(draft) : null;
  if (bad) { note = `Draft dropped: it ${bad}. Write your own reply.`; draft = ''; }
  const patch = {
    triaged_at: now.toISOString(), ai_category: category, ai_summary: str(d?.summary).slice(0, 500), ai_suggested_stage: str(d?.suggested_stage) || 'unchanged',
    ai_follow_up_date: fup, ai_lost_reason: category === 'not_interested' ? (LOST_REASONS.includes(d?.lost_reason) ? d.lost_reason : 'Other') : null,
    ai_referred_contact: ref.name || ref.email ? ref : null, ai_actions: actions, ai_note: note, ai_log_id: o.log_id || null, ai_error: null,
    draft_reply: draft || null, draft_status: draft ? 'pending' : null,
  };
  await db.CampaignReply.update(rep.id, patch);
  return { category, actions, draft: !!draft, note };
}

/** Replies waiting for Neil, with the original beside each. */
export async function repliesToApprove(db: any) {
  const rows = await db.CampaignReply.filter({ draft_status: 'pending' }, '-received_at', 200).catch(() => []);
  return rows.map((r: any) => ({ id: r.id, client_id: r.client_id, client_name: r.client_name, from: r.from, subject: r.subject, text: r.text, received_at: r.received_at,
    category: r.ai_category, summary: r.ai_summary, actions: r.ai_actions || [], draft: r.draft_reply, template_name: r.template_name }));
}
/** Replies Claude couldn't classify (or that failed), last 14 days, not yet looked at. */
export async function unclassifiedReplies(db: any, now = new Date()) {
  const since = new Date(now.getTime() - 14 * DAY).toISOString();
  const rows = await db.CampaignReply.filter({ status: 'matched', received_at: { $gte: since } }, '-received_at', 500).catch(() => []);
  return rows.filter((r: any) => ['reply'].includes(r.kind) && !r.reviewed_at && !r.draft_status && (r.ai_error || r.ai_category === 'other' || !r.triaged_at));
}

export const recipientOf = (from: string) => { const m = String(from || '').match(/<([^>]+)>/); return (m ? m[1] : String(from || '')).trim().toLowerCase(); };
export type Sender = (p: { to: string; subject: string; body: string; from_name?: string; reply_to?: string }) => Promise<any>;
const htmlBody = (greeting: string, text: string, signatureHtml: string) =>
  `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#0f172a"><p>${esc(greeting)},</p>${str(text).split(/\n\s*\n/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}<div style="margin-top:20px">${signatureHtml}</div></div>`;

/** Neil pressed Send on a draft (possibly edited). The only way a drafted reply reaches the prospect. */
export async function sendApprovedReply(db: any, replyId: string, o: { text: string; by: string; send: Sender; signatureHtml?: string; fromName?: string; replyTo?: string; now?: Date }) {
  const now = o.now || new Date();
  const [rep] = replyId ? await db.CampaignReply.filter({ id: replyId }) : [];
  if (!rep) throw new Error('Reply not found');
  if (rep.draft_status !== 'pending') throw new Error(rep.draft_status === 'sent' ? 'Already sent' : 'There is no draft waiting for this reply');
  const text = str(o.text);
  if (!text) throw new Error('Write a reply first');
  const to = recipientOf(rep.from);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error('No email address to reply to');
  const [c] = await db.Client.filter({ id: rep.client_id });
  if (c && clientBounced(c) && recipientOf(c.email) === to) throw new Error('Their address has bounced, so it can\'t be emailed');
  const subject = /^\s*re:/i.test(str(rep.subject)) ? str(rep.subject) : `Re: ${str(rep.subject) || 'your email'}`;
  const first = str(c?.first_name);
  await o.send({ to, subject, body: htmlBody(first ? `Hi ${first}` : 'Hello', text, o.signatureHtml || ''), from_name: o.fromName, reply_to: o.replyTo });
  await db.CampaignReply.update(rep.id, { draft_status: 'sent', sent_reply: text, sent_reply_at: now.toISOString(), sent_reply_by: o.by, reviewed_at: now.toISOString() });
  if (c) await db.ClientCommsLog.create({ client_id: c.id, channel: 'Email', direction: 'Outbound', subject, body: text, sent_at: now.toISOString(), sent_by: o.by, contact_name: to, source: 'Manual', related_entity_type: 'None' }).catch(() => {});
  return { sent: true, to };
}
export async function discardDraft(db: any, replyId: string, by: string) {
  await db.CampaignReply.update(replyId, { draft_status: 'discarded', reviewed_at: new Date().toISOString(), handled_by: by });
}

// ── 4. Daily call list ──────────────────────────────────────────────────────
export const REASONS = ['health_check', 'interested', 'engagement', 'proposal', 'stale', 'hot_trigger'] as const;
export type Reason = typeof REASONS[number];
export const REASON_LABELS: Record<Reason, string> = {
  health_check: 'Health Check follow-up', interested: 'Replied', engagement: 'Opened twice or clicked', proposal: 'Proposal follow-up', stale: 'Follow-up due', hot_trigger: 'Hot, recent trigger',
};
export const OUTCOMES = ['Booked', 'Call back', 'Not now', 'Not interested', 'Wrong person', 'No answer', 'Voicemail left'] as const;
export const isCallDay = (s: AssistantSettings, now = new Date()) => s.call_days.includes(ukParts(now).dow);

/** Which list a pending task belongs on (null = not a call). */
export function taskReason(t: any): Reason | null {
  const title = str(t.title), key = str(t.auto_key);
  if (/(health|readiness|cyber essentials) check/i.test(title) || /\[health_check_id:/.test(str(t.notes))) return 'health_check';
  if (/^reply from |: (interested|has a question)$/i.test(title) || key.startsWith('reply_call:')) return 'interested';
  if (/opened twice|clicked a link/i.test(title)) return 'engagement';
  if (/proposal/i.test(title) || /^proposal_/.test(key)) return 'proposal';
  if (t.contact_method === 'Phone Call' && t.task_type === 'Follow-up') return 'stale';
  return null;
}
const noContact = (c: any) => !!(c.marketing_email_opt_out || clientBounced(c) || c.email_complained);

export async function callCandidates(db: any, now = new Date()) {
  const today = ukDay(now);
  const out: { client: any; reason: Reason; task?: any; why: string; attempts: number; carried_from?: string }[] = [];
  const clients = new Map<string, any>();
  const client = async (id: string) => { if (!clients.has(id)) clients.set(id, (await db.Client.filter({ id }).catch(() => []))[0] || null); return clients.get(id); };
  const tasks = await db.CRMTask.filter({ status: 'Pending' }, 'due_date', 5000).catch(() => []);
  for (const t of tasks) {
    if (!t.client_id || (t.due_date && t.due_date > today)) continue;
    const reason = taskReason(t);
    if (!reason) continue;
    const c = await client(t.client_id);
    if (c) out.push({ client: c, reason, task: t, why: t.title, attempts: 0 });
  }
  // No answer last time: back on the list, up to three tries.
  const prev = await db.CallListItem.filter({ outcome: 'No answer' }, '-date', 500).catch(() => []);
  for (const p of prev) {
    if (p.date >= today || p.carried || (p.attempts || 1) >= 3) continue;
    const c = await client(p.client_id);
    const [t] = p.task_id ? await db.CRMTask.filter({ id: p.task_id }).catch(() => []) : [];
    if (c) out.push({ client: c, reason: p.reason, task: t && t.status === 'Pending' ? t : undefined, why: `${p.why} (no answer ${p.attempts || 1}x)`, attempts: p.attempts || 1, carried_from: p.id });
  }
  // Hot prospects with a trigger in the last 60 days and no email engagement yet.
  const since = new Date(now.getTime() - 60 * DAY).toISOString();
  const prospects = await db.Client.filter({ status: 'Prospect', archived: { $ne: true } }, '-created_date', 20000).catch(() => []);
  for (const c of prospects) {
    if (scoreBand(c.lead_score) !== 'Hot' || !c.last_trigger || str(c.last_trigger_at) < since || !['Targeted', 'In sequence'].includes(c.sales_stage || 'Targeted')) continue;
    const enr = await db.SequenceEnrollment.filter({ client_id: c.id }, '-created_date', 10).catch(() => []);
    if (enr.some((e: any) => e.engagement_alert_at || e.replied_at)) continue;
    clients.set(c.id, c);
    out.push({ client: c, reason: 'hot_trigger', why: `Hot (${c.lead_score}), ${c.last_trigger}`, attempts: 0 });
  }
  return out;
}

const PRI: Record<string, number> = { High: 0, Medium: 1, Low: 2 };
/** Rank, de-duplicate and cap. */
export function rankCalls(cands: Awaited<ReturnType<typeof callCandidates>>, cap: number) {
  const best = new Map<string, any>();
  let no_phone = 0, excluded = 0;
  const seenNoPhone = new Set<string>();
  for (const x of cands) {
    const c = x.client;
    if (!isProspect(c) || ['Won', 'Lost'].includes(c.sales_stage) || noContact(c)) { excluded++; continue; }
    if (!phoneOf(c)) { if (!seenNoPhone.has(c.id)) { seenNoPhone.add(c.id); no_phone++; } continue; }
    const cur = best.get(c.id);
    const rank = (y: any) => [REASONS.indexOf(y.reason), PRI[y.task?.priority] ?? 1, y.task?.due_date || '9999'];
    if (!cur) { best.set(c.id, x); continue; }
    const a = rank(x), b = rank(cur);
    if (a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])))) best.set(c.id, { ...x, attempts: Math.max(x.attempts, cur.attempts), carried_from: x.carried_from || cur.carried_from });
    else if (x.carried_from && !cur.carried_from) best.set(c.id, { ...cur, attempts: Math.max(x.attempts, cur.attempts), carried_from: x.carried_from });
  }
  const list = [...best.values()].sort((a, b) => REASONS.indexOf(a.reason) - REASONS.indexOf(b.reason)
    || (PRI[a.task?.priority] ?? 1) - (PRI[b.task?.priority] ?? 1) || String(a.task?.due_date || '9999').localeCompare(String(b.task?.due_date || '9999')));
  return { list: list.slice(0, cap), more: Math.max(0, list.length - cap), no_phone, excluded };
}

/** Build today's call list (once per day unless forced; a forced rebuild keeps rows that have an outcome). */
export async function buildCallList(db: any, o: { settings: AssistantSettings; now?: Date; force?: boolean }) {
  const now = o.now || new Date();
  const date = ukDay(now);
  const existing = await db.CallListItem.filter({ date }, 'position', 200).catch(() => []);
  if (existing.length && !o.force) return { date, built: false, items: existing };
  const keep = existing.filter((x: any) => x.outcome);
  for (const x of existing) {
    if (x.outcome) continue;
    if (x.carried_from) await db.CallListItem.update(x.carried_from, { carried: false }).catch(() => {}); // can be picked again
    await db.CallListItem.delete(x.id);
  }
  const r = rankCalls(await callCandidates(db, now), Math.max(0, o.settings.call_cap - keep.length));
  const items: any[] = [...keep];
  let pos = keep.length;
  for (const x of r.list) {
    if (keep.some((k: any) => k.client_id === x.client.id)) continue;
    items.push(await db.CallListItem.create({
      date, position: ++pos, client_id: x.client.id, client_name: clientName(x.client), phone: phoneOf(x.client), reason: x.reason, reason_label: REASON_LABELS[x.reason as Reason],
      why: x.why, task_id: x.task?.id || null, attempts: x.attempts, carried_from: x.carried_from || null, brief: null, brief_status: 'pending', outcome: null,
    }));
    if (x.carried_from) await db.CallListItem.update(x.carried_from, { carried: true });
  }
  return { date, built: true, items, more: r.more, no_phone: r.no_phone };
}

export const BRIEF_SCHEMA = {
  type: 'object',
  properties: {
    call_type: { type: 'string', enum: ['warm', 'health_check', 'cold_trigger', 'proposal', 'partner'] },
    why_now: { type: 'string' },
    what_they_have_seen: { type: 'string' },
    opener: { type: 'string', description: "One or two sentences in Neil's voice" },
    questions: { type: 'array', items: { type: 'string' }, description: 'Two questions' },
    likely_objection: { type: 'string', description: 'One objection, then a one-line reply' },
    goal: { type: 'string', enum: ['book the free check', 'agree a decision date', 'agree referral terms'] },
  },
};
const CALL_TYPE: Record<string, string> = { health_check: 'health_check', interested: 'warm', engagement: 'warm', proposal: 'proposal', stale: 'warm', hot_trigger: 'cold_trigger' };

/** A brief without Claude, from the reason and the data (used when Claude is unavailable). */
export function fallbackBrief(item: any, c: any, h: { emails: string; check: string }) {
  const proposal = item.reason === 'proposal';
  return {
    call_type: CALL_TYPE[item.reason] || 'warm', why_now: item.why || REASON_LABELS[item.reason as Reason],
    what_they_have_seen: [h.emails !== '- none' ? h.emails.replace(/\n/g, '; ').replace(/- /g, '') : 'No emails yet', h.check !== 'none' ? h.check : null].filter(Boolean).join('. '),
    opener: `Hi${c.first_name ? ` ${c.first_name}` : ''}, it's Neil from Netevo, the IT company in Hixon.`,
    questions: proposal ? ['Have you had a chance to look at the proposal?', 'Is there anything you would change?'] : ['Who looks after your IT at the moment?', 'Is there anything about it that bothers you?'],
    likely_objection: 'We already have an IT company. Reply: Good. Are you happy with them? If ever not, we are local, in Hixon.',
    goal: proposal ? 'agree a decision date' : 'book the free check', source: 'rules',
  };
}

export async function callBrief(db: any, item: any, ai: Ai) {
  const [c] = await db.Client.filter({ id: item.client_id });
  if (!c) return null;
  const h = await history(db, c);
  const prompt = `Write a short brief for a phone call Neil is about to make. Use the call script library below for the right call type and adapt it to this prospect.

Why they are on today's list: ${REASON_LABELS[item.reason as Reason]}: ${item.why}${item.attempts ? ` (tried ${item.attempts} time${item.attempts === 1 ? '' : 's'} before, no answer)` : ''}

About the prospect:
${facts(c)}

Emails sent:
${h.emails}
Readiness or health check: ${h.check}
Earlier calls:
${h.calls}

Call script library:
"""
${ai.settings.call_scripts.slice(0, 12000)}
"""

what_they_have_seen: the emails opened or clicked and the check result, from the data above only. opener: one or two sentences Neil can say. questions: exactly two.`;
  const r = await claudeJson(db, { ...aiOpts(ai), job: 'call_brief', essential: true, client_id: c.id, related_id: item.id, system: SYSTEM, prompt, schema: BRIEF_SCHEMA, effort: 'medium', max_tokens: 6000 });
  if (!r.ok) return { ...fallbackBrief(item, c, h), ai_error: r.error };
  const b = r.data || {};
  const text = [b.opener, b.likely_objection, ...(b.questions || [])].join(' ');
  if (priceCheck(text)) return { ...fallbackBrief(item, c, h), ai_error: `Claude's brief ${priceCheck(text)}` };
  return { ...b, questions: (b.questions || []).slice(0, 2), source: 'claude', log_id: r.log_id };
}

/** Briefs for today's list that don't have one yet. */
export async function writeBriefs(db: any, date: string, ai: Ai) {
  const items = (await db.CallListItem.filter({ date }, 'position', 200).catch(() => [])).filter((x: any) => x.brief_status !== 'done');
  let n = 0;
  for (const it of items) {
    const b = await callBrief(db, it, ai);
    if (!b) continue;
    await db.CallListItem.update(it.id, { brief: b, brief_status: 'done' });
    n++;
  }
  return { briefs: n };
}

const TOPIC: Record<string, string> = { health_check: 'your readiness check', interested: 'your reply', engagement: 'the email I sent', proposal: 'the proposal', stale: 'your IT', hot_trigger: 'your IT' };

/**
 * Record a call outcome: updates the item, the CRM task and the stage, and logs the call.
 * Voicemail left returns the follow-up email for Neil to confirm (nothing is sent here).
 */
export async function recordOutcome(db: any, itemId: string, outcome: string, o: { by: string; date?: string; meeting_at?: string; note?: string; lost_reason?: string; settings?: AssistantSettings; now?: Date }) {
  const now = o.now || new Date();
  const today = ukDay(now);
  if (!(OUTCOMES as readonly string[]).includes(outcome)) throw new Error('Unknown outcome');
  const [it] = itemId ? await db.CallListItem.filter({ id: itemId }) : [];
  if (!it) throw new Error('Call not found');
  const [c] = await db.Client.filter({ id: it.client_id });
  if (!c) throw new Error('Prospect not found');
  const [task] = it.task_id ? await db.CRMTask.filter({ id: it.task_id }).catch(() => []) : [];
  const name = clientName(c);
  const t = await loadTargets(db);
  const owner = await ownerName(db, str(c.sales_owner) || t.default_owner || '');
  const note = str(o.note);
  const complete = async (why: string) => { if (task && task.status === 'Pending') await db.CRMTask.update(task.id, { status: 'Completed', completed_date: today, notes: `${task.notes || ''}\n\nCall ${today}: ${why}${note ? `. ${note}` : ''}` }); };
  const open = isProspect(c) && OPEN_STAGES.includes(c.sales_stage || 'Targeted');
  const patch: any = { outcome, outcome_at: now.toISOString(), outcome_by: o.by, outcome_note: note || null };
  let voicemail_email: any = null;

  if (outcome === 'Booked') {
    const m = Date.parse(str(o.meeting_at));
    if (!Number.isFinite(m)) throw new Error('Give the meeting date and time');
    await db.Client.update(c.id, { meeting_at: new Date(m).toISOString(), ...(open && c.sales_stage !== 'Meeting booked' ? { sales_stage: 'Meeting booked', stage_changed_at: now.toISOString() } : {}) });
    await complete(`meeting booked for ${new Date(m).toISOString().slice(0, 16).replace('T', ' ')}`);
    patch.meeting_at = new Date(m).toISOString();
  } else if (outcome === 'Call back') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str(o.date)) || str(o.date) < today) throw new Error('Choose the call-back date');
    if (task && task.status === 'Pending') await db.CRMTask.update(task.id, { due_date: o.date, notes: `${task.notes || ''}\n\nCall ${today}: call back on ${o.date}${note ? `. ${note}` : ''}` });
    else await db.CRMTask.create({ client_id: c.id, title: `Call back ${name}`, task_type: 'Follow-up', contact_method: 'Phone Call', status: 'Pending', priority: 'Medium', due_date: o.date, assigned_to: owner, auto_triggered: true, related_entity_type: 'None', notes: note });
    patch.call_back_on = o.date;
  } else if (outcome === 'Not now') {
    const when = /^\d{4}-\d{2}-\d{2}$/.test(str(o.date)) ? str(o.date) : plusMonths(today, 6);
    await db.Client.update(c.id, { recontact_date: when, recontact_reason: `Said not now on a call ${today}.${note ? ` ${note}` : ''}` });
    await complete(`not now, re-contact ${when}`);
  } else if (outcome === 'Not interested') {
    if (open) await db.Client.update(c.id, lostPatch(LOST_REASONS.includes(str(o.lost_reason)) ? str(o.lost_reason) : 'Other', now.toISOString()));
    await complete('not interested');
  } else if (outcome === 'Wrong person') {
    await complete('wrong person');
    await db.CRMTask.create({ client_id: c.id, title: `Find the right contact at ${name}`, task_type: 'Follow-up', contact_method: 'Email', status: 'Pending', priority: 'Medium', due_date: addWorkingDays(today, 1), assigned_to: owner, auto_triggered: true, related_entity_type: 'None', notes: note || 'The person on the call was not the right contact.' });
  } else if (outcome === 'No answer') {
    patch.attempts = (it.attempts || 0) + 1;
  } else if (outcome === 'Voicemail left') {
    await complete('voicemail left');
    const s = o.settings || DEFAULT_ASSISTANT;
    if (c.email && emailConsent(c).ok) {
      const first = str(c.first_name);
      voicemail_email = { to: c.email, subject: s.voicemail_subject, greeting: first ? `Hi ${first}` : 'Hello', text: s.voicemail_body.replace('{topic}', TOPIC[it.reason] || 'your IT') };
    }
    patch.voicemail_email = voicemail_email;
  }
  await db.CallListItem.update(it.id, patch);
  await db.ClientCommsLog.create({
    client_id: c.id, channel: outcome === 'Voicemail left' ? 'Voicemail' : 'Phone Call', direction: 'Outbound', subject: `Call: ${outcome}`,
    body: [`${REASON_LABELS[it.reason as Reason] || 'Call'}: ${it.why || ''}`, note].filter(Boolean).join('\n'), sent_at: now.toISOString(), sent_by: o.by, source: 'Manual', related_entity_type: 'None',
  }).catch(() => {});
  return { item: { ...it, ...patch }, voicemail_email };
}

/** Neil confirmed the voicemail follow-up email (possibly edited). */
export async function sendVoicemailEmail(db: any, itemId: string, o: { text: string; subject?: string; by: string; send: Sender; signatureHtml?: string; fromName?: string; replyTo?: string; now?: Date }) {
  const now = o.now || new Date();
  const [it] = itemId ? await db.CallListItem.filter({ id: itemId }) : [];
  if (!it || it.outcome !== 'Voicemail left' || !it.voicemail_email) throw new Error('No voicemail email waiting for this call');
  if (it.voicemail_sent_at) throw new Error('Already sent');
  const [c] = await db.Client.filter({ id: it.client_id });
  if (!c || !emailConsent(c).ok) throw new Error('This prospect can\'t be emailed');
  const text = str(o.text) || it.voicemail_email.text;
  const subject = str(o.subject) || it.voicemail_email.subject;
  await o.send({ to: c.email, subject, body: htmlBody(it.voicemail_email.greeting, text, o.signatureHtml || ''), from_name: o.fromName, reply_to: o.replyTo });
  await db.CallListItem.update(it.id, { voicemail_sent_at: now.toISOString() });
  await db.ClientCommsLog.create({ client_id: c.id, channel: 'Email', direction: 'Outbound', subject, body: text, sent_at: now.toISOString(), sent_by: o.by, source: 'Manual', related_entity_type: 'None' }).catch(() => {});
  return { sent: true };
}

// ── 3c. Morning summary (07:00) ─────────────────────────────────────────────
export async function morningSummary(db: any, now = new Date(), appUrl = '') {
  const today = ukDay(now);
  let mon = today; while (new Date(`${mon}T12:00:00Z`).getUTCDay() !== 1) mon = plusDays(mon, -1);
  const sun = plusDays(mon, 6);
  const replies = await db.CampaignReply.filter({ draft_status: 'pending' }, '-received_at', 500).catch(() => []);
  const lines = await db.Client.filter({ opening_line_status: 'draft' }, '-created_date', 500).catch(() => []);
  const calls = await db.CallListItem.filter({ date: today }, 'position', 200).catch(() => []);
  const prospects = await db.Client.filter({ status: 'Prospect', archived: { $ne: true } }, '-created_date', 20000).catch(() => []);
  const meetings = prospects.filter((c: any) => c.meeting_at && ukDay(new Date(c.meeting_at)) >= mon && ukDay(new Date(c.meeting_at)) <= sun)
    .sort((a: any, b: any) => String(a.meeting_at).localeCompare(String(b.meeting_at)));
  const proposals = prospects.filter((c: any) => c.sales_stage === 'Proposal sent');
  const unclear = await unclassifiedReplies(db, now);
  const counts = { replies_waiting: replies.length, opening_lines_waiting: lines.length, calls_today: calls.length, meetings_this_week: meetings.length, proposals_out: proposals.length, unclassified: unclear.length };
  const day = (iso: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Europe/London' }).format(new Date(iso));
  const items = [
    `${counts.replies_waiting} repl${counts.replies_waiting === 1 ? 'y' : 'ies'} waiting for your approval${counts.opening_lines_waiting ? `, and ${counts.opening_lines_waiting} opening line${counts.opening_lines_waiting === 1 ? '' : 's'}` : ''}.`,
    calls.length ? `${calls.length} call${calls.length === 1 ? '' : 's'} on today's list.` : 'No call block today.',
    meetings.length ? `Meetings this week: ${meetings.slice(0, 4).map((c: any) => `${clientName(c)} (${day(c.meeting_at)})`).join(', ')}${meetings.length > 4 ? ` and ${meetings.length - 4} more` : ''}.` : 'No meetings this week.',
    `${proposals.length} proposal${proposals.length === 1 ? '' : 's'} out.`,
    unclear.length ? `Could not classify ${unclear.length} repl${unclear.length === 1 ? 'y' : 'ies'}: ${unclear.slice(0, 3).map((r: any) => r.client_name || r.from).join(', ')}. Please read ${unclear.length === 1 ? 'it' : 'them'} yourself.` : null,
  ].filter(Boolean) as string[];
  const link = appUrl ? `<p><a href="${esc(appUrl)}/crm?tab=replies">Replies to approve</a> · <a href="${esc(appUrl)}/crm?tab=calls">Call list</a></p>` : '';
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#0f172a"><p>Good morning. Today in sales:</p><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>${link}</div>`;
  return { subject: `Sales today: ${counts.replies_waiting} to approve, ${counts.calls_today} calls`, html, text: items.join('\n'), counts };
}

/** Today's call list as a printable email. */
export function callListHtml(items: any[], date: string, appUrl = '') {
  const td = 'style="padding:6px 8px;border-bottom:1px solid #e5e7eb;vertical-align:top;font-size:13px"';
  const rows = items.map((x: any, i: number) => {
    const b = x.brief || {};
    return `<tr><td ${td}>${i + 1}</td><td ${td}><strong>${esc(x.client_name)}</strong><br>${esc(x.phone)}<br><span style="color:#6b7280">${esc(x.reason_label)}</span></td><td ${td}>${esc(b.why_now || x.why)}${b.opener ? `<br><em>${esc(b.opener)}</em>` : ''}${(b.questions || []).length ? `<br>Ask: ${esc(b.questions.join(' / '))}` : ''}${b.goal ? `<br>Goal: ${esc(b.goal)}` : ''}</td><td ${td} style="width:120px">&nbsp;</td></tr>`;
  }).join('');
  return `<div style="font-family:Arial,sans-serif;color:#0f172a"><h2 style="font-size:17px">Call list for ${esc(date)}</h2>${appUrl ? `<p><a href="${esc(appUrl)}/crm?tab=calls">Open it in the PSA</a> to record outcomes.</p>` : ''}<table style="border-collapse:collapse;width:100%"><tr><th align="left">#</th><th align="left">Who</th><th align="left">Brief</th><th align="left">Outcome</th></tr>${rows}</table></div>`;
}

/** Morning summary / call list recipients: Settings, then the default owner, then admins and managers. */
export async function summaryRecipients(db: any, s: AssistantSettings) {
  if (s.summary_to) return s.summary_to.split(/[;,\s]+/).filter(Boolean);
  const t = await loadTargets(db);
  if (t.default_owner) return [t.default_owner];
  const users = await db.User.list('-created_date', 200).catch(() => []);
  return users.filter((u: any) => !u.disabled && ['admin', 'manager'].includes(u.role)).map((u: any) => u.email);
}

// ── 5. Weekly learning ──────────────────────────────────────────────────────
export const MIN_OUTCOMES = 5;
type Group = { group: string; outcomes: number; meetings: number };
const tally = (m: Map<string, Group>, key: string, meeting: boolean) => {
  const g = m.get(key) || { group: key, outcomes: 0, meetings: 0 };
  g.outcomes++; if (meeting) g.meetings++;
  m.set(key, g);
};
export const triggerKind = (t: string) => str(t).split(/[:(]|\s\d/)[0].trim().slice(0, 40) || 'No trigger';

/** Last 90 days: what led to meetings, by segment, subject line, trigger and call type. */
export async function learningNumbers(db: any, now = new Date()) {
  const since = new Date(now.getTime() - 90 * DAY).toISOString();
  const meets = await db.SalesStageChange.filter({ to_stage: 'Meeting booked', changed_at: { $gte: since } }, 'changed_at', 5000).catch(() => []);
  const met = new Set(meets.map((m: any) => m.client_id));
  const enr = (await db.SequenceEnrollment.filter({ enrolled_at: { $gte: since } }, '-enrolled_at', 5000).catch(() => [])).filter((e: any) => e.status !== 'Active' && e.status !== 'Paused');
  const seg = new Map<string, Group>(), trig = new Map<string, Group>(), subj = new Map<string, Group>(), calls = new Map<string, Group>();
  const seen = new Set<string>();
  for (const e of enr) {
    if (seen.has(e.client_id)) continue; seen.add(e.client_id);
    const [c] = await db.Client.filter({ id: e.client_id }).catch(() => []);
    if (!c) continue;
    tally(seg, c.segment || 'Unknown', met.has(c.id));
    tally(trig, triggerKind(c.last_trigger), met.has(c.id));
  }
  const sends = await db.CampaignSend.filter({ created_date: { $gte: since } }, '-created_date', 20000).catch(() => []);
  const perClient = new Set<string>();
  for (const s of sends.filter((x: any) => x.enrollment_id && x.status === 'sent')) {
    const k = `${s.client_id}|${s.subject}`;
    if (perClient.has(k)) continue; perClient.add(k);
    tally(subj, s.subject || '(no subject)', met.has(s.client_id));
  }
  const items = await db.CallListItem.filter({ date: { $gte: since.slice(0, 10) } }, '-date', 5000).catch(() => []);
  for (const it of items.filter((x: any) => x.outcome && x.outcome !== 'No answer')) tally(calls, REASON_LABELS[it.reason as Reason] || it.reason, it.outcome === 'Booked');
  const arr = (m: Map<string, Group>) => [...m.values()].sort((a, b) => b.outcomes - a.outcomes).slice(0, 8);
  return { days: 90, segments: arr(seg), subject_lines: arr(subj), triggers: arr(trig), call_types: arr(calls) };
}

export function learningFallback(n: Awaited<ReturnType<typeof learningNumbers>>): string {
  const part = (label: string, gs: Group[]) => {
    const ok = gs.filter((g) => g.outcomes >= MIN_OUTCOMES);
    if (!ok.length) return `${label}: not enough data yet.`;
    const top = [...ok].sort((a, b) => b.meetings / b.outcomes - a.meetings / a.outcomes)[0];
    return `${label}: ${top.group} did best, ${top.meetings} meeting${top.meetings === 1 ? '' : 's'} from ${top.outcomes}.`;
  };
  return [part('Segments', n.segments), part('Subject lines', n.subject_lines), part('Triggers', n.triggers), part('Call types', n.call_types)].join(' ');
}

/** Numbers in the paragraph must all come from the data. */
export function numbersCheck(text: string, data: any): string | null {
  const known = new Set((JSON.stringify(data).match(/\d+/g) || []).concat([String(MIN_OUTCOMES), '90']));
  for (const m of String(text).matchAll(/\d+(?:\.\d+)?%?/g)) {
    const raw = m[0].replace('%', '');
    if (m[0].endsWith('%')) continue; // percentages are worked out from the numbers
    if (!known.has(raw)) return `uses the number ${m[0]}, which is not in the data`;
  }
  return null;
}

export async function weeklyLearning(db: any, ai: Ai, now = new Date()) {
  const n = await learningNumbers(db, now);
  const fallback = learningFallback(n);
  const prompt = `Write a short "what's working" paragraph (at most 90 words) for Neil's Monday sales email, from these numbers for the last ${n.days} days. "outcomes" is how many prospects finished a sequence or had a call in that group; "meetings" is how many of those booked a meeting.

${JSON.stringify(n, null, 2)}

Say which segments, subject lines, triggers and call types led to meetings, citing the numbers you use (for example "3 meetings from 20"). For any group with fewer than ${MIN_OUTCOMES} outcomes, say "not enough data yet" rather than drawing a conclusion. End with one suggestion to try next week. Use only these numbers.`;
  const r = await claudeJson(db, { ...aiOpts(ai), now, job: 'weekly_learning', essential: false, system: SYSTEM, prompt, schema: { type: 'object', properties: { paragraph: { type: 'string' } } }, effort: 'low', max_tokens: 3000 });
  if (!r.ok) return { paragraph: fallback, source: 'rules', numbers: n, note: r.error };
  const p = str(r.data?.paragraph);
  const bad = !p ? 'empty' : numbersCheck(p, n);
  return bad ? { paragraph: fallback, source: 'rules', numbers: n, note: `Claude's paragraph ${bad}` } : { paragraph: p, source: 'claude', numbers: n };
}

// ── 1a. Starter content ─────────────────────────────────────────────────────
/** Load the starter sequence emails as switched-off marketing templates for review. Skips ones already there. */
export async function loadStarterTemplates(db: any, emails: { code: string; name: string; subject: string; body_html: string; tag: string | null; segment: string | null }[]) {
  const have = await db.CampaignTemplate.list('-created_date', 2000).catch(() => []);
  const made: string[] = [], skipped: string[] = [];
  for (const e of emails) {
    if (have.some((t: any) => t.starter_code === e.code || t.name === e.name)) { skipped.push(e.code); continue; }
    await db.CampaignTemplate.create({
      name: e.name, subject: e.subject, body_html: e.body_html, is_marketing: true, is_active: false,
      campaign_type: e.tag ? 'Prospect sequence' : 'Marketing', starter_code: e.code,
      description: `${e.segment ? `${e.segment} sequence (${e.tag}), ` : ''}from the starter content. Review, then switch it on.`,
    });
    made.push(e.code);
  }
  return { created: made, skipped };
}

/** Opens, clicks and replies for prospect sequence templates, split by segment (last 180 days). */
export async function templatePerformance(db: any, now = new Date()) {
  const since = new Date(now.getTime() - 180 * DAY).toISOString();
  const sends = (await db.CampaignSend.filter({ created_date: { $gte: since } }, '-created_date', 20000).catch(() => [])).filter((s: any) => s.enrollment_id && ['sent', 'bounced', 'complained'].includes(s.status));
  const per = await realEngagement(db, sends);
  const seg = new Map<string, string>();
  const rows = new Map<string, any>();
  for (const s of sends) {
    if (!seg.has(s.client_id)) seg.set(s.client_id, (await db.Client.filter({ id: s.client_id }).catch(() => []))[0]?.segment || 'Unknown');
    const k = `${s.template_name || s.template_id}|${seg.get(s.client_id)}`;
    const r = rows.get(k) || { template: s.template_name || s.template_id, segment: seg.get(s.client_id), sent: 0, opened: 0, clicked: 0, replied: 0 };
    const x: any = per.get(s.id);
    r.sent++; if (x?.opens || x?.clicks) r.opened++; if (x?.clicks) r.clicked++; if (s.replied_at) r.replied++;
    rows.set(k, r);
  }
  return [...rows.values()].sort((a, b) => a.template.localeCompare(b.template) || b.sent - a.sent);
}

export { isWorkingDay };

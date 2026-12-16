// Sales pipeline: monthly targets, the automatic follow-up tasks, the board's data and the
// "Sales weekly" report. Built on Spec 1 (Prospect status, sales_stage, SalesStageChange history).
//
// Everything takes `db` (an entities object) so it can be tested in memory.
import { isProspect, scoreBand, SALES_STAGES } from './prospects.ts';
import { ukDay } from './sendTimes.ts';

const DAY = 86400_000;
const str = (v: any) => String(v ?? '').trim();

// ── Dates (UK, Monday to Friday) ────────────────────────────────────────────
const noon = (d: string) => new Date(`${d}T12:00:00Z`);
const dow = (d: string) => noon(d).getUTCDay();
const plusDays = (d: string, n: number) => new Date(noon(d).getTime() + n * DAY).toISOString().slice(0, 10);
export const isWorkingDay = (d: string) => ![0, 6].includes(dow(d));

/** `n` working days after (n > 0) or before (n < 0) the UK date `d`. */
export function addWorkingDays(d: string, n: number): string {
  let cur = d; let left = Math.abs(n); const step = n < 0 ? -1 : 1;
  while (left > 0) { cur = plusDays(cur, step); if (isWorkingDay(cur)) left--; }
  return cur;
}
/** Working days from `a` to `b` (UK dates; 0 when b is on or before a). */
export function workingDaysBetween(a: string, b: string): number {
  if (b <= a) return 0;
  let n = 0; let cur = a;
  while (cur < b) { cur = plusDays(cur, 1); if (isWorkingDay(cur)) n++; }
  return n;
}
/** The working day before `d` (a meeting on Monday → the Friday before). */
export const workingDayBefore = (d: string) => addWorkingDays(d, -1);
const monthStart = (now: Date) => { const d = ukDay(now); return `${d.slice(0, 7)}-01`; };
const iso = (d: string) => new Date(`${d}T00:00:00Z`).toISOString();

// ── Targets (Settings → Sales targets) ──────────────────────────────────────
export type Targets = { prospects: number; meetings: number; proposals: number; won: number; default_owner: string | null };
export const DEFAULT_TARGETS: Targets = { prospects: 300, meetings: 9, proposals: 4, won: 1.5, default_owner: null };
export function normaliseTargets(v: any): Targets {
  const n = (x: any, d: number) => { const y = Number(x); return Number.isFinite(y) && y >= 0 && y < 100000 ? Math.round(y * 10) / 10 : d; };
  return { prospects: n(v?.prospects, 300), meetings: n(v?.meetings, 9), proposals: n(v?.proposals, 4), won: n(v?.won, 1.5), default_owner: str(v?.default_owner) || null };
}
export const TARGETS_KEY = 'sales_targets';
export async function loadTargets(db: any): Promise<Targets> {
  const [r] = await db.AppSetting.filter({ key: TARGETS_KEY }).catch(() => []);
  try { return normaliseTargets(r?.value ? JSON.parse(r.value) : {}); } catch { return { ...DEFAULT_TARGETS }; }
}
export async function saveTargets(db: any, v: any) {
  const t = normaliseTargets(v);
  const [r] = await db.AppSetting.filter({ key: TARGETS_KEY }).catch(() => []);
  if (r) await db.AppSetting.update(r.id, { value: JSON.stringify(t) });
  else await db.AppSetting.create({ category: 'sales', key: TARGETS_KEY, value: JSON.stringify(t) });
  return t;
}
/** "1 to 2" for 1.5, otherwise the number. */
export const targetLabel = (n: number) => (Number.isInteger(n) ? String(n) : `${Math.floor(n)} to ${Math.ceil(n)}`);

// ── Automatic tasks ─────────────────────────────────────────────────────────
/** Make the task unless one with this key already exists (each trigger fires once). */
export async function autoTask(db: any, key: string, task: any) {
  const [have] = await db.CRMTask.filter({ auto_key: key }).catch(() => []);
  if (have) return null;
  return db.CRMTask.create({ status: 'Pending', auto_triggered: true, related_entity_type: 'None', priority: 'Medium', contact_method: 'Phone Call', ...task, auto_key: key });
}
// CRM tasks hold the person's full name (as the CRM task picker does). Blank → the company default assignee.
const ownerEmail = (c: any, t: Targets) => str(c?.sales_owner) || t.default_owner || '';
export async function ownerName(db: any, email: string) {
  if (!email) return '';
  const [u] = await db.User.filter({ email }).catch(() => []);
  return u?.full_name || email;
}
const name = (c: any) => c?.company_name || `${c?.first_name || ''} ${c?.last_name || ''}`.trim() || 'the prospect';

export function chLink(c: any) {
  const num = str(c?.company_number);
  return num ? `https://find-and-update.company-information.service.gov.uk/company/${encodeURIComponent(num)}`
    : `https://find-and-update.company-information.service.gov.uk/search/companies?q=${encodeURIComponent(name(c))}`;
}

/** "Prepare for meeting": due the working day before the meeting (or the next working day when no date is set). */
export async function meetingPrepTask(db: any, c: any, changeId: string, t: Targets, o: { now: Date; appUrl?: string }) {
  const meet = c.meeting_at ? ukDay(new Date(c.meeting_at)) : null;
  const today = ukDay(o.now);
  let due = meet ? workingDayBefore(meet) : addWorkingDays(today, 1);
  if (due < today) due = today;
  const [check] = await db.ITHealthCheck.filter({ linked_client_id: c.id }, '-submitted_at', 1).catch(() => []);
  const site = str(c.website);
  const links = [
    check ? `Readiness / health check (${check.check_type === 'cyber-essentials' ? 'Cyber Essentials' : 'IT'}: ${check.rating}): ${o.appUrl || ''}/health-check-leads?id=${check.id}` : 'No readiness check on file',
    site ? `Website: ${/^https?:\/\//.test(site) ? site : `https://${site}`}` : 'Website: not recorded',
    `Companies House: ${chLink(c)}`,
  ];
  return autoTask(db, `meeting_prep:${changeId}`, {
    client_id: c.id, title: `Prepare for meeting: ${name(c)}`, task_type: 'Follow-up', contact_method: 'Video Call', due_date: due, assigned_to: await ownerName(db, ownerEmail(c, t)),
    notes: [meet ? `Meeting on ${meet}.` : 'No meeting date set yet: add it in the Sales section and this task moves to the working day before.', ...links].join('\n'),
  });
}

/** Tasks when a prospect's stage changes (called with the new SalesStageChange row). */
export async function stageTasks(db: any, client: any, change: any, o: { now?: Date; appUrl?: string } = {}) {
  const now = o.now || new Date();
  const t = await loadTargets(db);
  const today = ukDay(now);
  const made: any[] = [];
  const add = (x: any) => { if (x) made.push(x); };
  if (change.to_stage === 'Meeting booked') add(await meetingPrepTask(db, client, change.id, t, { now, appUrl: o.appUrl }));
  if (change.to_stage === 'Proposal sent') {
    add(await autoTask(db, `proposal_review:${change.id}`, {
      client_id: client.id, title: `Review call: proposal for ${name(client)}`, task_type: 'Review', due_date: addWorkingDays(today, 3), assigned_to: await ownerName(db, ownerEmail(client, t)),
      notes: 'Proposal sent 3 working days ago. Call to check they have it and answer questions.',
    }));
  }
  if (change.to_stage === 'Won') {
    const won = client.won_at ? ukDay(new Date(client.won_at)) : today;
    add(await autoTask(db, `won_review:${client.id}`, {
      client_id: client.id, title: `Ask ${name(client)} for a Google review`, task_type: 'Follow-up', contact_method: 'Email', due_date: plusDays(won, 30), assigned_to: await ownerName(db, ownerEmail(client, t)),
      notes: 'About 30 days after go-live: ask for a Google review while the onboarding is fresh.',
    }));
    add(await autoTask(db, `won_referral:${client.id}`, {
      client_id: client.id, title: `Ask ${name(client)} for a referral`, task_type: 'Follow-up', due_date: plusDays(won, 60), assigned_to: await ownerName(db, ownerEmail(client, t)),
      notes: 'About 60 days after go-live: ask whether they know another business who would benefit.',
    }));
  }
  return made;
}

/** The meeting date changed while at Meeting booked: move the open prep task to the working day before. */
export async function moveMeetingPrep(db: any, client: any, now = new Date()) {
  if (client.sales_stage !== 'Meeting booked' || !client.meeting_at) return null;
  const [last] = await db.SalesStageChange.filter({ client_id: client.id, to_stage: 'Meeting booked' }, '-created_date', 1).catch(() => []);
  if (!last) return null;
  const [task] = await db.CRMTask.filter({ auto_key: `meeting_prep:${last.id}` }).catch(() => []);
  const t = await loadTargets(db);
  if (!task) return meetingPrepTask(db, client, last.id, t, { now });
  if (task.status !== 'Pending') return null;
  let due = workingDayBefore(ukDay(new Date(client.meeting_at)));
  if (due < ukDay(now)) due = ukDay(now);
  if (task.due_date === due) return null;
  return db.CRMTask.update(task.id, { due_date: due, notes: String(task.notes || '').replace(/^.*\n?/, `Meeting on ${ukDay(new Date(client.meeting_at))}.\n`) });
}

/** Next 1st-of-month of the renewal month on or after today. */
function nextRenewal(month: number, today: string): string {
  const y = Number(today.slice(0, 4));
  const d = `${y}-${String(month).padStart(2, '0')}-01`;
  return d >= today ? d : `${y + 1}-${String(month).padStart(2, '0')}-01`;
}

export const NURTURE_TAG = 'nurture';
export const NURTURE_AUDIENCE = 'Nurture newsletter';

/**
 * Daily checks (workflow "Pipeline - Daily Checks"):
 *  - Engaged for 10 working days and no meeting booked → follow-up call
 *  - Proposal sent for 10 working days → second follow-up
 *  - current IT provider's renewal month is 90 days away → "Renewal window" call (once a year)
 *  - Lost with reason Timing, 6 months on → back to Targeted, tagged for the nurture newsletter
 */
export async function dailyChecks(db: any, o: { now?: Date } = {}) {
  const now = o.now || new Date();
  const today = ukDay(now);
  const t = await loadTargets(db);
  const out = { engaged: 0, proposal: 0, renewal: 0, renurtured: 0 };
  const prospects = await db.Client.filter({ status: 'Prospect', archived: { $ne: true } }, '-created_date', 20000);
  for (const c of prospects) {
    const since = c.stage_changed_at ? ukDay(new Date(c.stage_changed_at)) : null;
    if (c.sales_stage === 'Engaged' && since && workingDaysBetween(since, today) >= 10) {
      const [ch] = await db.SalesStageChange.filter({ client_id: c.id, to_stage: 'Engaged' }, '-created_date', 1).catch(() => []);
      if (await autoTask(db, `engaged_stale:${ch?.id || `${c.id}:${since}`}`, {
        client_id: c.id, title: `Follow-up call: ${name(c)} (Engaged 10 working days, no meeting)`, task_type: 'Follow-up', due_date: today, assigned_to: await ownerName(db, ownerEmail(c, t)),
        notes: `Engaged since ${since} with no meeting booked. Call to book one.`,
      })) out.engaged++;
    }
    if (c.sales_stage === 'Proposal sent' && since && workingDaysBetween(since, today) >= 10) {
      const [ch] = await db.SalesStageChange.filter({ client_id: c.id, to_stage: 'Proposal sent' }, '-created_date', 1).catch(() => []);
      if (await autoTask(db, `proposal_chase:${ch?.id || `${c.id}:${since}`}`, {
        client_id: c.id, title: `Second follow-up: proposal for ${name(c)}`, task_type: 'Follow-up', due_date: today, priority: 'High', assigned_to: await ownerName(db, ownerEmail(c, t)),
        notes: `Proposal sent on ${since} and still open after 10 working days.`,
      })) out.proposal++;
    }
    const m = Number(c.provider_renewal_month);
    if (m >= 1 && m <= 12 && !['Won', 'Lost'].includes(c.sales_stage)) {
      const renew = nextRenewal(m, today);
      const daysAway = Math.round((noon(renew).getTime() - noon(today).getTime()) / DAY);
      if (daysAway <= 90) {
        if (await autoTask(db, `renewal:${c.id}:${renew.slice(0, 7)}`, {
          client_id: c.id, title: `Renewal window: ${name(c)} (${c.current_it_provider || 'current IT provider'} renews ${renew.slice(0, 7)})`, task_type: 'Follow-up', due_date: today, assigned_to: await ownerName(db, ownerEmail(c, t)),
          notes: `Their contract with ${c.current_it_provider || 'their IT provider'} renews in ${renew.slice(0, 7)} (about ${daysAway} days). Good time to call.`,
        })) out.renewal++;
      }
    }
    if (c.sales_stage === 'Lost' && c.lost_reason === 'Timing' && since && plusMonths(since, 6) <= today) {
      const tags = [...new Set([...(c.tags || []), NURTURE_TAG])];
      await db.Client.update(c.id, { sales_stage: 'Targeted', stage_changed_at: now.toISOString(), lost_reason: null, tags });
      out.renurtured++;
    }
  }
  if (out.renurtured) await ensureNurtureAudience(db);
  return out;
}
function plusMonths(d: string, n: number) {
  const [y, m, day] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, day, 12));
  return t.toISOString().slice(0, 10);
}
/** The nurture newsletter audience: prospects tagged "nurture". Made once; staff can change it after. */
export async function ensureNurtureAudience(db: any) {
  const [a] = await db.Audience.filter({ name: NURTURE_AUDIENCE }).catch(() => []);
  if (a) return a;
  return db.Audience.create({ name: NURTURE_AUDIENCE, description: 'Prospects lost on timing, brought back after 6 months (tag "nurture").', rules: { statuses: ['Prospect'], tags_any: [NURTURE_TAG] } });
}

// ── Measures ────────────────────────────────────────────────────────────────
/** Monthly value of a quote: its monthly-fee lines (optional sections left out). */
export function quoteMonthly(q: any): number {
  let n = 0;
  for (const s of q?.sections || []) {
    if (s.is_optional) continue;
    for (const i of s.items || []) if (i.is_monthly_fee) n += Number(i.total_price) || 0;
  }
  return Math.round(n * 100) / 100;
}

/** Clients whose first move into `stage` falls in [from, to). */
function firstInto(changes: any[], stage: string, from: string, to: string) {
  const first = new Map<string, string>();
  for (const ch of changes) if (ch.to_stage === stage) { const p = first.get(ch.client_id); if (!p || ch.changed_at < p) first.set(ch.client_id, ch.changed_at); }
  return [...first].filter(([, at]) => at >= from && at < to).map(([id]) => id);
}
const into = (changes: any[], stage: string, from: string, to: string) => [...new Set(changes.filter((c) => c.to_stage === stage && c.changed_at >= from && c.changed_at < to).map((c) => c.client_id))];

/**
 * The four monthly measures for [from, to):
 *  prospects added (their first stage row), first meetings (first move into Meeting booked),
 *  proposals sent and clients won (moves into those stages).
 */
export function measures(changes: any[], from: string, to: string) {
  return {
    prospects: new Set(changes.filter((c) => !c.from_stage && c.changed_at >= from && c.changed_at < to).map((c) => c.client_id)).size,
    meetings: firstInto(changes, 'Meeting booked', from, to).length,
    proposals: into(changes, 'Proposal sent', from, to).length,
    won: into(changes, 'Won', from, to).length,
    lost: into(changes, 'Lost', from, to),
  };
}

const RANK: Record<string, number> = { Targeted: 0, 'In sequence': 1, Engaged: 2, 'Meeting booked': 3, 'Proposal sent': 4, Won: 5 };
export const CONVERSIONS: [string, string][] = [['Targeted', 'Engaged'], ['Engaged', 'Meeting booked'], ['Meeting booked', 'Proposal sent'], ['Proposal sent', 'Won']];

/**
 * Conversion between stages: of the clients who entered `from` in the window, how many went on to
 * reach `to` or a later stage (never counting Lost). In sequence counts as part of Targeted.
 */
export function conversionRates(changes: any[], since: string) {
  const byClient = new Map<string, any[]>();
  for (const c of changes) byClient.set(c.client_id, [...(byClient.get(c.client_id) || []), c]);
  return CONVERSIONS.map(([a, b]) => {
    let entered = 0, reached = 0;
    for (const rows of byClient.values()) {
      rows.sort((x, y) => String(x.changed_at).localeCompare(String(y.changed_at)));
      const enter = rows.find((r) => (r.to_stage === a || (a === 'Targeted' && r.to_stage === 'In sequence')) && r.changed_at >= since);
      if (!enter) continue;
      entered++;
      if (rows.some((r) => r.changed_at >= enter.changed_at && (RANK[r.to_stage] ?? -1) >= RANK[b])) reached++;
    }
    return { from: a, to: b, entered, reached, rate: entered ? reached / entered : null };
  });
}

/** Win rate per group, over clients that closed (Won or Lost). Under 5 closed → not enough data. */
export function winRates(closed: { won: boolean; group: string }[]) {
  const g = new Map<string, { won: number; closed: number }>();
  for (const c of closed) { const x = g.get(c.group) || { won: 0, closed: 0 }; x.closed++; if (c.won) x.won++; g.set(c.group, x); }
  return [...g].map(([group, x]) => ({ group, ...x, rate: x.closed >= 5 ? x.won / x.closed : null })).sort((a, b) => b.closed - a.closed || a.group.localeCompare(b.group));
}

async function listAll(e: any, q: any, sort = '-created_date') {
  const out: any[] = []; let skip = 0;
  while (true) { const b = await e.filter(q, sort, 5000, skip).catch(() => []); out.push(...b); if (b.length < 5000) break; skip += 5000; }
  return out;
}

/** This month's actuals against targets (the progress bars). */
export async function monthProgress(db: any, now = new Date()) {
  const from = iso(monthStart(now));
  const changes = await listAll(db.SalesStageChange, { changed_at: { $gte: from } }, 'changed_at');
  // "First meeting" needs to know about earlier meetings too.
  const meetingIds = [...new Set(changes.filter((c: any) => c.to_stage === 'Meeting booked').map((c: any) => c.client_id))];
  const older = meetingIds.length ? await listAll(db.SalesStageChange, { client_id: { $in: meetingIds }, to_stage: 'Meeting booked' }, 'changed_at') : [];
  const all = [...changes, ...older.filter((o: any) => o.changed_at < from)];
  const m = measures(all, from, new Date(now.getTime() + DAY).toISOString());
  const t = await loadTargets(db);
  return { targets: t, actual: { prospects: m.prospects, meetings: m.meetings, proposals: m.proposals, won: m.won } };
}

// ── Board ───────────────────────────────────────────────────────────────────
export const BOARD_STAGES = ['Targeted', 'In sequence', 'Engaged', 'Meeting booked', 'Proposal sent', 'Won', 'Lost'];
const BIG = ['Targeted', 'In sequence'];
export const staleDays = (stage: string) => (stage === 'Proposal sent' ? 21 : 14);

export type BoardFilters = { segment?: string; band?: string; lead_source?: string; owner?: string; stage?: string };
export function cardMatches(c: any, f: BoardFilters) {
  if (f.segment && (c.segment || '') !== f.segment) return false;
  if (f.band && (scoreBand(c.lead_score) || 'No score') !== f.band) return false;
  if (f.lead_source && (c.lead_source || '') !== f.lead_source) return false;
  if (f.owner && (f.owner === '(none)' ? !!c.sales_owner : c.sales_owner !== f.owner)) return false;
  return true;
}

export async function board(db: any, f: BoardFilters = {}, now = new Date()) {
  const from = iso(monthStart(now));
  const prospects = await listAll(db.Client, { status: 'Prospect', archived: { $ne: true } });
  const wonThisMonth = await listAll(db.Client, { sales_stage: 'Won', won_at: { $gte: from }, archived: { $ne: true } });
  const all = [...prospects, ...wonThisMonth.filter((c: any) => !isProspect(c))]
    .filter((c) => c.sales_stage !== 'Lost' || String(c.stage_changed_at || '') >= from)
    .filter((c) => cardMatches(c, f));
  const ids = all.map((c) => c.id);
  const tasks: any[] = [];
  for (let i = 0; i < ids.length; i += 500) tasks.push(...await db.CRMTask.filter({ client_id: { $in: ids.slice(i, i + 500) }, status: 'Pending' }, 'due_date', 5000).catch(() => []));
  const next = new Map<string, any>();
  for (const t of tasks) { const p = next.get(t.client_id); if (!p || String(t.due_date) < String(p.due_date)) next.set(t.client_id, t); }
  const proposalIds = all.filter((c) => c.sales_stage === 'Proposal sent').map((c) => c.id);
  const quotes = proposalIds.length ? await db.Quote.filter({ client_id: { $in: proposalIds } }, '-created_date', 2000).catch(() => []) : [];
  const openQuotes = quotes.filter((q: any) => ['draft', 'sent', 'viewed'].includes(q.status));
  const card = (c: any) => {
    const stage = c.sales_stage || 'Targeted';
    const days = c.stage_changed_at ? Math.floor((now.getTime() - Date.parse(c.stage_changed_at)) / DAY) : null;
    const t = next.get(c.id);
    return {
      id: c.id, company: name(c), town: c.city || '', segment: c.segment || '', band: scoreBand(c.lead_score), lead_score: c.lead_score ?? null, lead_source: c.lead_source || '',
      owner: c.sales_owner || '', days_in_stage: days, stale: days != null && !['Won', 'Lost'].includes(stage) && days > staleDays(stage),
      next_task: t ? { id: t.id, title: t.title, due_date: t.due_date } : null, lost_reason: c.lost_reason || null,
      monthly_value: stage === 'Proposal sent' ? Math.round(openQuotes.filter((q: any) => q.client_id === c.id).reduce((s: number, q: any) => s + quoteMonthly(q), 0) * 100) / 100 : undefined,
    };
  };
  const columns = BOARD_STAGES.map((stage) => {
    const inStage = all.filter((c) => (c.sales_stage || 'Targeted') === stage);
    const sorted = inStage.sort((a, b) => (Number(b.lead_score) || -1) - (Number(a.lead_score) || -1) || String(a.company_name).localeCompare(String(b.company_name)));
    const shown = BIG.includes(stage) && f.stage !== stage ? sorted.slice(0, 20) : sorted;
    const cards = shown.map(card);
    return { stage, count: inStage.length, cards, truncated: shown.length < inStage.length,
      monthly_value: stage === 'Proposal sent' ? Math.round(cards.reduce((s, c) => s + (c.monthly_value || 0), 0) * 100) / 100 : undefined };
  });
  return { columns, progress: await monthProgress(db, now), owners: [...new Set(prospects.map((c: any) => c.sales_owner).filter(Boolean))].sort() };
}

// ── Sales weekly report ─────────────────────────────────────────────────────
export async function salesReport(db: any, now = new Date()) {
  const today = ukDay(now);
  let thisMonday = today; while (dow(thisMonday) !== 1) thisMonday = plusDays(thisMonday, -1);
  const week = { from: iso(plusDays(thisMonday, -7)), to: iso(thisMonday), label: `${plusDays(thisMonday, -7)} to ${plusDays(thisMonday, -1)}` };
  const mtd = { from: iso(monthStart(now)), to: new Date(now.getTime() + 1000).toISOString(), label: `${monthStart(now)} to ${today}` };
  const since90 = new Date(now.getTime() - 90 * DAY).toISOString();
  const since365 = new Date(now.getTime() - 365 * DAY).toISOString();
  const earliest = [week.from, mtd.from, since365].sort()[0];

  const changes = await listAll(db.SalesStageChange, { changed_at: { $gte: earliest } }, 'changed_at');
  // First meetings need each client's full meeting history.
  const meetIds = [...new Set(changes.filter((c: any) => c.to_stage === 'Meeting booked').map((c: any) => c.client_id))];
  const olderMeet = meetIds.length ? (await listAll(db.SalesStageChange, { client_id: { $in: meetIds }, to_stage: 'Meeting booked' }, 'changed_at')).filter((c: any) => c.changed_at < earliest) : [];
  const hist = [...olderMeet, ...changes];

  const activity = async (r: { from: string; to: string }) => {
    const m = measures(hist, r.from, r.to);
    const sends = await listAll(db.CampaignSend, { sent_at: { $gte: r.from, $lte: r.to } });
    const real = sends.filter((s: any) => ['sent', 'bounced', 'complained'].includes(s.status));
    const replies = await listAll(db.CampaignReply, { received_at: { $gte: r.from, $lte: r.to } });
    const checks = await listAll(db.ITHealthCheck, { submitted_at: { $gte: r.from, $lte: r.to } });
    const lostClients = m.lost.length ? await db.Client.filter({ id: { $in: m.lost } }).catch(() => []) : [];
    const reasons: Record<string, number> = {};
    for (const c of lostClients) reasons[c.lost_reason || 'No reason'] = (reasons[c.lost_reason || 'No reason'] || 0) + 1;
    return {
      prospects: m.prospects, emails: real.length, opens: real.filter((s: any) => s.first_opened_at).length, clicks: real.filter((s: any) => s.first_clicked_at).length,
      replies: replies.filter((x: any) => ['reply', 'manual'].includes(x.kind) && x.status !== 'ignored').length,
      readiness_checks: checks.filter((x: any) => x.check_type === 'cyber-essentials').length, health_checks: checks.filter((x: any) => x.check_type !== 'cyber-essentials').length,
      meetings: m.meetings, proposals: m.proposals, won: m.won, lost: m.lost.length, lost_reasons: reasons,
    };
  };

  const conversions = conversionRates(changes, since90);

  // Win rates and time to win: deals closed (moved to Won or Lost) in the last 12 months.
  const closedIds = [...new Set(changes.filter((c: any) => ['Won', 'Lost'].includes(c.to_stage) && c.changed_at >= since365).map((c: any) => c.client_id))];
  const closedClients: any[] = [];
  for (let i = 0; i < closedIds.length; i += 500) closedClients.push(...await db.Client.filter({ id: { $in: closedIds.slice(i, i + 500) } }).catch(() => []));
  const lastClose = new Map<string, any>();
  for (const c of changes) if (['Won', 'Lost'].includes(c.to_stage)) lastClose.set(c.client_id, c);
  const closed = closedClients.map((c) => ({ c, won: lastClose.get(c.id)?.to_stage === 'Won' }));
  const by = (fn: (c: any) => string) => winRates(closed.map((x) => ({ won: x.won, group: fn(x.c) })));
  const firstTouch = await (async () => {
    const wonIds = closed.filter((x) => x.won).map((x) => x.c.id);
    if (!wonIds.length) return null;
    const allRows = await listAll(db.SalesStageChange, { client_id: { $in: wonIds } }, 'changed_at');
    const days: number[] = [];
    for (const id of wonIds) {
      const rows = allRows.filter((r: any) => r.client_id === id);
      const first = rows.find((r: any) => ['In sequence', 'Engaged', 'Meeting booked'].includes(r.to_stage)) || rows[0];
      const won = rows.filter((r: any) => r.to_stage === 'Won').pop();
      if (first && won) days.push((Date.parse(won.changed_at) - Date.parse(first.changed_at)) / DAY);
    }
    return days.length ? { average_days: Math.round(days.reduce((a, b) => a + b, 0) / days.length), deals: days.length } : null;
  })();

  // New recurring revenue: monthly lines of accepted quotes for clients won this month.
  const wonMtd = into(hist, 'Won', mtd.from, mtd.to);
  const wonQuotes = wonMtd.length ? await db.Quote.filter({ client_id: { $in: wonMtd } }, '-created_date', 2000).catch(() => []) : [];
  const mrr = Math.round(wonQuotes.filter((q: any) => ['approved', 'fulfilled'].includes(q.status)).reduce((s: number, q: any) => s + quoteMonthly(q), 0) * 100) / 100;

  return {
    generated_at: now.toISOString(), week, mtd, targets: await loadTargets(db),
    last_week: await activity(week), month_to_date: await activity(mtd),
    conversions, win_rates: { score_band: by((c) => scoreBand(c.lead_score) || 'No score'), segment: by((c) => c.segment || 'No segment'), lead_source: by((c) => c.lead_source || 'No source') },
    time_to_win: firstTouch, new_mrr: mrr, won_this_month: wonMtd.length,
  };
}

const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pct = (r: number | null) => (r == null ? 'not enough data' : `${Math.round(r * 100)}%`);
const money = (n: number) => `£${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function salesReportHtml(r: Awaited<ReturnType<typeof salesReport>>, appUrl = '', learning = '') {
  const t = r.targets;
  const td = 'style="padding:6px 10px;border-bottom:1px solid #eee;font-size:13px;"';
  const th = 'style="padding:6px 10px;border-bottom:2px solid #ddd;font-size:12px;text-align:left;color:#6b7280;"';
  const bar = (actual: number, target: number) => {
    const p = target > 0 ? Math.min(100, Math.round((actual / target) * 100)) : 0;
    const colour = p >= 100 ? '#16a34a' : p >= 50 ? '#d97706' : '#dc2626';
    return `<div style="background:#f3f4f6;border-radius:4px;height:8px;width:160px;"><div style="background:${colour};height:8px;border-radius:4px;width:${p}%;"></div></div>`;
  };
  const row = (label: string, w: any, m: any, target?: number) =>
    `<tr><td ${td}>${esc(label)}</td><td ${td}>${w}</td><td ${td}>${m}</td><td ${td}>${target != null ? `${esc(targetLabel(target))}` : ''}</td><td ${td}>${target != null ? bar(Number(m), target) : ''}</td></tr>`;
  const lw = r.last_week, md = r.month_to_date;
  const reasons = (x: Record<string, number>) => Object.entries(x).map(([k, n]) => `${esc(k)} ${n}`).join(', ') || '—';
  const winTable = (title: string, rows: any[]) => `<h3 style="font-size:14px;margin:18px 0 6px;">Win rate by ${esc(title)}</h3>` + (rows.length
    ? `<table style="border-collapse:collapse;width:100%;"><tr><th ${th}>${esc(title)}</th><th ${th}>Won / closed</th><th ${th}>Win rate</th></tr>${rows.map((x) => `<tr><td ${td}>${esc(x.group)}</td><td ${td}>${x.won} / ${x.closed}</td><td ${td}>${pct(x.rate)}</td></tr>`).join('')}</table>`
    : '<p style="font-size:13px;color:#6b7280;">No closed deals in the last 12 months yet.</p>');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:24px;background:#f9fafb;font-family:Arial,sans-serif;color:#111;">
<div style="max-width:720px;margin:0 auto;background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:24px;">
<h2 style="margin:0 0 4px;font-size:18px;">Sales weekly</h2>
<p style="margin:0 0 16px;color:#6b7280;font-size:13px;">Last week ${esc(r.week.label)} · month to date ${esc(r.mtd.label)}${appUrl ? ` · <a href="${esc(appUrl)}/pipeline">Open the pipeline</a>` : ''}</p>
<table style="border-collapse:collapse;width:100%;">
<tr><th ${th}></th><th ${th}>Last week</th><th ${th}>Month to date</th><th ${th}>Monthly target</th><th ${th}></th></tr>
${row('Prospects added', lw.prospects, md.prospects, t.prospects)}
${row('Emails sent', lw.emails, md.emails)}
${row('Opened', lw.opens, md.opens)}
${row('Clicked', lw.clicks, md.clicks)}
${row('Replies', lw.replies, md.replies)}
${row('Readiness checks submitted', lw.readiness_checks, md.readiness_checks)}
${row('First meetings', lw.meetings, md.meetings, t.meetings)}
${row('Proposals sent', lw.proposals, md.proposals, t.proposals)}
${row('Won', lw.won, md.won, t.won)}
${row('Lost', lw.lost, md.lost)}
<tr><td ${td}>Lost reasons</td><td ${td}>${reasons(lw.lost_reasons)}</td><td ${td} colspan="3">${reasons(md.lost_reasons)}</td></tr>
</table>
<h3 style="font-size:14px;margin:18px 0 6px;">Conversion, last 90 days</h3>
<table style="border-collapse:collapse;width:100%;"><tr><th ${th}>From → to</th><th ${th}>Moved on / entered</th><th ${th}>Rate</th></tr>
${r.conversions.map((c) => `<tr><td ${td}>${esc(c.from)} → ${esc(c.to)}</td><td ${td}>${c.reached} / ${c.entered}</td><td ${td}>${c.entered ? pct(c.rate) : 'no data yet'}</td></tr>`).join('')}</table>
${winTable('score band', r.win_rates.score_band)}${winTable('segment', r.win_rates.segment)}${winTable('lead source', r.win_rates.lead_source)}
<h3 style="font-size:14px;margin:18px 0 6px;">Time and revenue</h3>
<p style="font-size:13px;margin:4px 0;">Average days from first contact to Won: <b>${r.time_to_win ? `${r.time_to_win.average_days} days (${r.time_to_win.deals} deal${r.time_to_win.deals === 1 ? '' : 's'})` : 'no wins yet'}</b></p>
<p style="font-size:13px;margin:4px 0;">New recurring revenue won this month: <b>${money(r.new_mrr)} a month</b> (${r.won_this_month} client${r.won_this_month === 1 ? '' : 's'} won)</p>
${learning ? `<h3 style="font-size:14px;margin:18px 0 6px;">What's working</h3><p style="font-size:13px;margin:4px 0;line-height:1.5;">${esc(learning)}</p>` : ''}
</div></body></html>`;
}

export { SALES_STAGES };

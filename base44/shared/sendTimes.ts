// Best sending times for campaign emails and Facebook posts.
//
// Emails: a client who has opened or clicked before gets the email at the time they usually read
// it; everyone else gets the next default slot for business or home clients. A daily cap spreads
// big send-outs over several days so the email provider's quota isn't hit.
// Facebook: the next default slot, nudged towards the hours our own posts have done best at.
// Settings: AppSetting category 'send_times', key 'config' (JSON). All times are UK (Europe/London).
import { isScannerClick } from './campaign.ts';

export type Slot = { days: number[]; time: string }; // days: 0 = Sunday … 6 = Saturday; time 'HH:MM'
export type SendTimesConfig = {
  email_daily_cap: number;        // campaign emails a day (0 = no limit)
  client_gap_days: number;        // days between two marketing emails to the same client (0 = no limit)
  personal: boolean;              // use each client's own reading time when we know it
  window_from: string;            // personal times are kept inside this window
  window_until: string;
  business: Slot[];
  home: Slot[];
  facebook: Slot[];
};

export const DEFAULT_SEND_TIMES: SendTimesConfig = {
  email_daily_cap: 150,
  client_gap_days: 7,
  personal: true,
  window_from: '07:30',
  window_until: '20:30',
  business: [{ days: [2, 3, 4], time: '10:00' }],
  home: [{ days: [1, 2, 3, 4], time: '19:00' }, { days: [6], time: '10:00' }],
  facebook: [{ days: [1, 2, 3, 4, 5], time: '12:30' }, { days: [0, 1, 2, 3, 4], time: '19:30' }],
};

const TZ = 'Europe/London';
const DAY_MS = 86400_000;
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const isTime = (s: any) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const cleanSlots = (v: any, fallback: Slot[]): Slot[] => {
  if (!Array.isArray(v)) return fallback;
  const out = v
    .map((s: any) => ({ days: [...new Set((s?.days || []).map(Number).filter((d: number) => d >= 0 && d <= 6))].sort() as number[], time: String(s?.time || '') }))
    .filter((s) => s.days.length && isTime(s.time));
  return out.length ? out.slice(0, 8) : fallback;
};

export function normaliseSendTimes(v: any): SendTimesConfig {
  const d = DEFAULT_SEND_TIMES;
  const cap = Math.floor(Number(v?.email_daily_cap));
  const gapDays = Math.floor(Number(v?.client_gap_days));
  return {
    email_daily_cap: Number.isFinite(cap) && cap >= 0 ? Math.min(cap, 100000) : d.email_daily_cap,
    client_gap_days: Number.isFinite(gapDays) && gapDays >= 0 ? Math.min(gapDays, 60) : d.client_gap_days,
    personal: v?.personal === undefined ? d.personal : v.personal !== false,
    window_from: isTime(v?.window_from) ? v.window_from : d.window_from,
    window_until: isTime(v?.window_until) ? v.window_until : d.window_until,
    business: cleanSlots(v?.business, d.business),
    home: cleanSlots(v?.home, d.home),
    facebook: cleanSlots(v?.facebook, d.facebook),
  };
}

export async function loadSendTimes(sr: any): Promise<SendTimesConfig> {
  const [row] = await sr.entities.AppSetting.filter({ category: 'send_times', key: 'config' }).catch(() => []);
  let v: any = null;
  try { v = row?.value ? JSON.parse(row.value) : null; } catch { v = null; }
  return normaliseSendTimes(v);
}

export async function saveSendTimes(sr: any, v: any): Promise<SendTimesConfig> {
  const cfg = normaliseSendTimes(v);
  const [row] = await sr.entities.AppSetting.filter({ category: 'send_times', key: 'config' }).catch(() => []);
  if (row) await sr.entities.AppSetting.update(row.id, { value: JSON.stringify(cfg) });
  else await sr.entities.AppSetting.create({ category: 'send_times', key: 'config', value: JSON.stringify(cfg) });
  return cfg;
}

// ── UK time helpers ────────────────────────────────────────────────────────
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' });
export function ukParts(d: Date) {
  const p: Record<string, string> = {};
  for (const x of fmt.formatToParts(d)) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, dow: DAY_NAMES.indexOf(p.weekday) };
}
export const ukDay = (d: Date) => { const p = ukParts(d); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; };
const offsetMs = (d: Date) => { const p = ukParts(d); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - Math.floor(d.getTime() / 60000) * 60000; };
/** A UK wall-clock time as a real instant (handles GMT/BST). */
export function ukTime(y: number, m: number, d: number, h: number, min: number): Date {
  const guess = Date.UTC(y, m - 1, d, h, min);
  let t = guess - offsetMs(new Date(guess));
  t = guess - offsetMs(new Date(t));
  return new Date(t);
}
const hm = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const pad = (n: number) => String(n).padStart(2, '0');
const toHm = (mins: number) => `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;

/** The next time at or after `from` (UK) that matches any slot. */
export function nextSlot(slots: Slot[], from: Date): Date {
  const start = ukParts(from);
  let best: Date | null = null;
  for (let i = 0; i < 15 && !best; i++) {
    const day = new Date(Date.UTC(start.y, start.m - 1, start.d) + i * DAY_MS);
    const dow = day.getUTCDay();
    for (const s of slots) {
      if (!s.days.includes(dow)) continue;
      const [h, m] = s.time.split(':').map(Number);
      const t = ukTime(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), h, m);
      if (t >= from && (!best || t < best)) best = t;
    }
  }
  return best || from;
}

/** The next time at or after `from` at UK clock time `time` on one of `days`. */
export function nextAt(time: string, days: number[], from: Date): Date {
  return nextSlot([{ days, time }], from);
}

// ── Who is a business, who is at home ──────────────────────────────────────
export const clientKind = (c: any): 'business' | 'home' =>
  c?.client_category === 'Business' || c?.client_category === 'Both' || c?.client_type === 'Managed Services' ? 'business' : 'home';
const KIND_DAYS = { business: [1, 2, 3, 4, 5], home: [0, 1, 2, 3, 4, 5, 6] };

// ── What we've learned from opens and clicks ──────────────────────────────
// Opens in the first few minutes after sending are often a mail app fetching the email (Apple Mail
// does this for privacy), not a person reading it, so they don't count towards a reading time.
export const PREFETCH_MS = 3 * 60_000;
// …and link clicks in the first two minutes are security scanners (isScannerClick).

/** Each client's usual reading time (UK, 'HH:MM'), from 2+ real opens or clicks on 2+ emails. */
export async function personalTimes(sr: any, clientIds: string[], cfg: SendTimesConfig): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!cfg.personal || !clientIds.length) return out;
  const since = new Date(Date.now() - 400 * DAY_MS).toISOString();
  const events: any[] = [];
  for (let i = 0; i < clientIds.length; i += 500) {
    const part = clientIds.slice(i, i + 500);
    events.push(...await sr.entities.CampaignEvent.filter({ client_id: { $in: part }, type: { $in: ['open', 'click'] }, at: { $gte: since } }, '-at', 20000).catch(() => []));
  }
  if (!events.length) return out;
  const sendIds = [...new Set(events.map((e) => e.send_id).filter(Boolean))];
  const sentAt = new Map<string, number>();
  for (let i = 0; i < sendIds.length; i += 500) {
    for (const s of await sr.entities.CampaignSend.filter({ id: { $in: sendIds.slice(i, i + 500) } }, '-created_date', 5000).catch(() => [])) {
      if (s.sent_at) sentAt.set(s.id, Date.parse(s.sent_at));
    }
  }
  const lo = hm(cfg.window_from), hi = hm(cfg.window_until);
  const by = new Map<string, { mins: number[]; sends: Set<string> }>();
  for (const e of events) {
    const at = Date.parse(e.at);
    const s = sentAt.get(e.send_id);
    if (!Number.isFinite(at)) continue;
    if (e.type === 'open' && s && at - s < PREFETCH_MS) continue;
    if (isScannerClick(e, s)) continue;
    const p = ukParts(new Date(at));
    const x = by.get(e.client_id) || { mins: [], sends: new Set<string>() };
    x.mins.push(p.h * 60 + p.min); x.sends.add(e.send_id || String(at));
    by.set(e.client_id, x);
  }
  for (const [id, x] of by) {
    if (x.mins.length < 2 || x.sends.size < 2) continue;
    const sorted = x.mins.sort((a, b) => a - b);
    let m = sorted[Math.floor(sorted.length / 2)];
    m = Math.round(m / 15) * 15 - 15; // land in the inbox a little before they usually look
    out.set(id, toHm(Math.min(hi, Math.max(lo, m))));
  }
  return out;
}

/** Open and click rates by the UK day and hour emails were sent, for the settings page. */
export async function emailInsights(sr: any) {
  const since = new Date(Date.now() - 365 * DAY_MS).toISOString();
  const sends = await sr.entities.CampaignSend.filter({ sent_at: { $gte: since } }, '-sent_at', 20000).catch(() => []);
  const real = sends.filter((s: any) => s.sent_at && ['sent', 'bounced', 'complained'].includes(s.status));
  const events = await sr.entities.CampaignEvent.filter({ type: { $in: ['open', 'click'] }, at: { $gte: since } }, '-at', 50000).catch(() => []);
  const opened = new Set<string>(), clicked = new Set<string>();
  const sentAt = new Map<string, number>(real.map((s: any) => [s.id, Date.parse(s.sent_at)] as [string, number]));
  for (const e of events) {
    const s = sentAt.get(e.send_id);
    if (s === undefined) continue;
    const at = Date.parse(e.at);
    if (at - s > 3 * DAY_MS) continue;
    if (e.type === 'click') { if (isScannerClick(e, s)) continue; clicked.add(e.send_id); opened.add(e.send_id); }
    else if (at - s >= PREFETCH_MS) opened.add(e.send_id);
  }
  const buckets = new Map<string, { dow: number; hour: number; sent: number; opened: number; clicked: number }>();
  for (const s of real) {
    const p = ukParts(new Date(s.sent_at));
    const k = `${p.dow}|${p.h}`;
    const b = buckets.get(k) || { dow: p.dow, hour: p.h, sent: 0, opened: 0, clicked: 0 };
    b.sent++; if (opened.has(s.id)) b.opened++; if (clicked.has(s.id)) b.clicked++;
    buckets.set(k, b);
  }
  const rows = [...buckets.values()].map((b) => ({ ...b, open_rate: b.sent ? b.opened / b.sent : 0, click_rate: b.sent ? b.clicked / b.sent : 0 }))
    .sort((a, b) => b.sent - a.sent);
  const known = await personalCount(sr, events, sentAt);
  return { since, total_sent: real.length, total_opened: opened.size, total_clicked: clicked.size, rows, clients_with_own_time: known };
}

async function personalCount(_sr: any, events: any[], sentAt: Map<string, number>) {
  const by = new Map<string, Set<string>>();
  for (const e of events) {
    const s = sentAt.get(e.send_id);
    if (e.type === 'open' && s !== undefined && Date.parse(e.at) - s < PREFETCH_MS) continue;
    if (isScannerClick(e, s)) continue;
    const x = by.get(e.client_id) || new Set<string>();
    x.add(e.send_id || e.at); by.set(e.client_id, x);
  }
  return [...by.values()].filter((x) => x.size >= 2).length;
}

// ── Planning an email send-out ─────────────────────────────────────────────
export type EmailPlan = {
  slots: { at: string; client_ids: string[]; personal: number }[];
  personal: number;          // clients going at their own reading time
  pushed: number;            // clients moved to a later day by the daily cap
  spaced: number;            // clients moved later so they don't get two marketing emails too close together
  gap_days: number;
  cap: number;
};

/** Ids of marketing campaign templates (newsletters, offers); ticket follow-ups aren't marketing. */
export async function marketingTemplateIds(sr: any): Promise<Set<string>> {
  const t = await sr.entities.CampaignTemplate.filter({ is_marketing: true }, '-created_date', 2000).catch(() => []);
  return new Set(t.map((x: any) => x.id));
}

/**
 * Each client's latest marketing email, sent or booked: sent ones from CampaignSend, booked ones
 * from the send queue. Used to keep a gap between two marketing emails to the same person.
 */
export async function lastMarketingContact(sr: any, clientIds: string[], exceptTemplate?: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!clientIds.length) return out;
  const mk = await marketingTemplateIds(sr);
  const ids = new Set(clientIds);
  const since = new Date(Date.now() - 62 * DAY_MS).toISOString();
  for (let i = 0; i < clientIds.length; i += 500) {
    const rows = await sr.entities.CampaignSend.filter({ client_id: { $in: clientIds.slice(i, i + 500) }, created_date: { $gte: since } }, '-created_date', 20000).catch(() => []);
    for (const r of rows) {
      if (!mk.has(r.template_id) || r.template_id === exceptTemplate) continue;
      if (!['sent', 'pending'].includes(r.status) && !(r.status && r.sent_at)) continue;
      const t = Date.parse(r.sent_at || r.created_date);
      if (Number.isFinite(t) && t > (out.get(r.client_id) || 0)) out.set(r.client_id, t);
    }
  }
  for (const m of await scheduledCampaignMessages(sr)) {
    if (!mk.has(m.payload?.template_id) || m.payload?.template_id === exceptTemplate) continue;
    const t = Date.parse(m.send_after);
    for (const id of m.payload?.client_ids || []) if (ids.has(id) && t > (out.get(id) || 0)) out.set(id, t);
  }
  return out;
}

/** Campaign emails already sent or booked per UK day, from today on. */
export async function emailsPerDay(sr: any): Promise<Map<string, number>> {
  const used = new Map<string, number>();
  const today = ukDay(new Date());
  const start = ukTime(+today.slice(0, 4), +today.slice(5, 7), +today.slice(8, 10), 0, 0).toISOString();
  const sent = await sr.entities.CampaignSend.filter({ sent_at: { $gte: start } }, '-sent_at', 20000).catch(() => []);
  for (const s of sent) if (s.sent_at && s.status !== 'failed') used.set(ukDay(new Date(s.sent_at)), (used.get(ukDay(new Date(s.sent_at))) || 0) + 1);
  for (const m of await scheduledCampaignMessages(sr)) {
    const d = ukDay(new Date(m.send_after));
    used.set(d, (used.get(d) || 0) + (m.payload?.client_ids?.length || 0));
  }
  return used;
}

export async function scheduledCampaignMessages(sr: any) {
  const rows = await sr.entities.ScheduledMessage.filter({ status: 'pending' }, 'send_after', 5000).catch(() => []);
  return rows.filter((m: any) => m.payload?._target_function === 'sendCampaignEmail' && m.payload?.action === 'send_batch' && m.payload?._campaign);
}

/**
 * When each client should get the email. mode 'now' sends at once (the cap may still push some to
 * later days), 'at' at a chosen time, 'best' at each client's own time or their group's next slot.
 */
export async function planEmail(sr: any, clients: any[], mode: 'now' | 'at' | 'best', at?: Date, opts: { marketing?: boolean; template_id?: string } = {}): Promise<EmailPlan> {
  const cfg = await loadSendTimes(sr);
  const now = new Date();
  const lead = new Date(now.getTime() + 10 * 60_000);
  const own = mode === 'best' ? await personalTimes(sr, clients.map((c) => c.id), cfg) : new Map<string, string>();
  const want = clients.map((c) => {
    const kind = clientKind(c);
    let t: Date, personal = false;
    if (mode === 'now') t = now;
    else if (mode === 'at') t = at && at > now ? at : now;
    else if (own.has(c.id)) { t = nextAt(own.get(c.id)!, KIND_DAYS[kind], lead); personal = true; }
    else t = nextSlot(kind === 'business' ? cfg.business : cfg.home, lead);
    return { id: c.id, kind, t, personal };
  });

  // Nobody gets two marketing emails within the gap: move them to their next slot after it.
  let spaced = 0;
  const gapDays = opts.marketing ? cfg.client_gap_days : 0;
  if (gapDays) {
    const last = await lastMarketingContact(sr, clients.map((c) => c.id), opts.template_id);
    for (const w of want) {
      const prev = last.get(w.id);
      if (!prev) continue;
      const earliest = new Date(prev + gapDays * DAY_MS);
      if (w.t >= earliest) continue;
      w.t = w.personal && own.has(w.id) ? nextAt(own.get(w.id)!, KIND_DAYS[w.kind], earliest) : nextSlot(w.kind === 'business' ? cfg.business : cfg.home, earliest);
      spaced++;
    }
  }
  want.sort((a, b) => a.t.getTime() - b.t.getTime());

  const cap = cfg.email_daily_cap;
  const used = cap ? await emailsPerDay(sr) : new Map<string, number>();
  let pushed = 0;
  const slots = new Map<string, { at: string; client_ids: string[]; personal: number }>();
  for (const w of want) {
    let t = w.t;
    if (cap) {
      let moved = false;
      for (let i = 0; i < 60 && (used.get(ukDay(t)) || 0) >= cap; i++) {
        // Same time the next day; business clients skip the weekend.
        t = new Date(t.getTime() + DAY_MS);
        const p = ukParts(t);
        t = ukTime(p.y, p.m, p.d, ukParts(w.t).h, ukParts(w.t).min);
        if (w.kind === 'business') while ([0, 6].includes(ukParts(t).dow)) t = new Date(t.getTime() + DAY_MS);
        moved = true;
      }
      if (moved) pushed++;
      used.set(ukDay(t), (used.get(ukDay(t)) || 0) + 1);
    }
    const key = new Date(Math.floor(t.getTime() / 60000) * 60000).toISOString();
    const s = slots.get(key) || { at: key, client_ids: [], personal: 0 };
    s.client_ids.push(w.id); if (w.personal) s.personal++;
    slots.set(key, s);
  }
  return { slots: [...slots.values()].sort((a, b) => a.at.localeCompare(b.at)), personal: want.filter((w) => w.personal).length, pushed, spaced, gap_days: gapDays, cap };
}

// ── Facebook ───────────────────────────────────────────────────────────────
export const engagement = (s: any) => {
  const acts = (s?.reactions || 0) + (s?.comments || 0) * 2 + (s?.shares || 0) * 3 + (s?.clicks || 0);
  const reach = s?.reach || s?.views || 0;
  return reach ? acts / reach : null;
};

/** How our published Facebook posts did by UK day and hour. */
export async function facebookInsights(sr: any) {
  const posts = (await sr.entities.Post.list('-updated_date', 1000).catch(() => [])).filter((p: any) => p.social?.facebook?.status === 'published' && p.social.facebook.published_at);
  const rows = new Map<string, { dow: number; hour: number; posts: number; total: number; scored: number }>();
  for (const p of posts) {
    const f = p.social.facebook;
    const e = engagement(f.stats);
    const t = ukParts(new Date(f.published_at));
    const k = `${t.dow}|${t.h}`;
    const r = rows.get(k) || { dow: t.dow, hour: t.h, posts: 0, total: 0, scored: 0 };
    r.posts++; if (e !== null) { r.total += e; r.scored++; }
    rows.set(k, r);
  }
  const list = [...rows.values()].map((r) => ({ dow: r.dow, hour: r.hour, posts: r.posts, engagement: r.scored ? r.total / r.scored : null }));
  const scored = list.filter((r) => r.engagement !== null);
  const avg = scored.length ? scored.reduce((a, r) => a + r.engagement! * r.posts, 0) / scored.reduce((a, r) => a + r.posts, 0) : null;
  return { posts: posts.length, average: avg, rows: list.sort((a, b) => (b.engagement ?? -1) - (a.engagement ?? -1)) };
}

/** The suggested time for a Facebook post, with the reason in plain words. */
export async function facebookBestTime(sr: any, post?: any): Promise<{ at: string; reason: string }> {
  const cfg = await loadSendTimes(sr);
  const lead = new Date(Date.now() + 15 * 60_000);
  // A post with a scheduled email goes up half an hour before the first emails land.
  if (post?.template_id) {
    const first = (await scheduledCampaignMessages(sr)).filter((m: any) => m.payload?.template_id === post.template_id)[0];
    if (first) {
      const t = new Date(Date.parse(first.send_after) - 30 * 60_000);
      if (t >= lead) return { at: t.toISOString(), reason: 'Half an hour before the campaign email starts going out, so the post is up when people open it.' };
    }
  }
  const slot = nextSlot(cfg.facebook, lead);
  const ins = await facebookInsights(sr);
  if (ins.posts >= 6 && ins.average) {
    const good = ins.rows.filter((r) => r.posts >= 2 && r.engagement !== null && r.engagement > ins.average! * 1.2);
    if (good.length) {
      const g = good[0];
      const t = nextAt(`${pad(g.hour)}:00`, [g.dow], lead);
      if (t.getTime() - slot.getTime() < 4 * DAY_MS) {
        return { at: t.toISOString(), reason: `Our posts on ${DAY_NAMES[g.dow]} around ${pad(g.hour)}:00 get ${Math.round((g.engagement! / ins.average! - 1) * 100)}% more engagement than average (${g.posts} posts).` };
      }
    }
  }
  const learnt = ins.posts < 6 ? ` Once ${6 - ins.posts} more post${6 - ins.posts === 1 ? ' has' : 's have'} gone out, it learns from how they did.` : '';
  return { at: slot.toISOString(), reason: `The next default Facebook slot.${learnt}` };
}

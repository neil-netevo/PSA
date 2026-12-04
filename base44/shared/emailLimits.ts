// Email limits (Settings → Email Limits): the Resend plan's allowance, a reserve kept back for
// ticket, invoice and quote emails, and caps on campaign email. Usage is counted from Resend itself
// (its list of sent emails), so it includes every email the PSA sends, not just campaigns.
// Settings: AppSetting email/limits. Usage cache: AppSetting email/usage.
import { loadSendTimes } from './sendTimes.ts';

export type EmailLimits = {
  plan: string;
  monthly_allowance: number;      // emails a month on the Resend plan
  daily_limit: number;            // the plan's daily limit (0 = none)
  transactional_reserve: number;  // kept back each month for tickets, invoices, quotes, contracts
  campaign_monthly_cap: number;   // campaign emails a month (0 = whatever is left after the reserve)
  rate_per_second: number;        // campaign sending speed (Resend allows 10 API requests a second)
  warn_pct: number;               // tell admins when the month's usage passes this
  same_recipient_gap_minutes: number;        // space emails to the same person this far apart (0 = off)
  same_recipient_max_delay_minutes: number;  // but never hold one back longer than this
};
export const DEFAULT_EMAIL_LIMITS: EmailLimits = {
  plan: 'Resend Transactional Pro', monthly_allowance: 50000, daily_limit: 0, transactional_reserve: 5000,
  campaign_monthly_cap: 0, rate_per_second: 5, warn_pct: 80, same_recipient_gap_minutes: 5, same_recipient_max_delay_minutes: 60,
};
const DAY = 86_400_000;
const int = (v: any, d: number, lo: number, hi: number) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

export function normaliseLimits(v: any): EmailLimits {
  const d = DEFAULT_EMAIL_LIMITS;
  return {
    plan: String(v?.plan ?? d.plan).slice(0, 80) || d.plan,
    monthly_allowance: int(v?.monthly_allowance, d.monthly_allowance, 100, 10_000_000),
    daily_limit: int(v?.daily_limit, d.daily_limit, 0, 1_000_000),
    transactional_reserve: int(v?.transactional_reserve, d.transactional_reserve, 0, 10_000_000),
    campaign_monthly_cap: int(v?.campaign_monthly_cap, d.campaign_monthly_cap, 0, 10_000_000),
    rate_per_second: int(v?.rate_per_second, d.rate_per_second, 1, 9),
    warn_pct: int(v?.warn_pct, d.warn_pct, 10, 100),
    same_recipient_gap_minutes: int(v?.same_recipient_gap_minutes, d.same_recipient_gap_minutes, 0, 120),
    same_recipient_max_delay_minutes: int(v?.same_recipient_max_delay_minutes, d.same_recipient_max_delay_minutes, 1, 1440),
  };
}

async function row(sr: any, key: string) {
  const [r] = await sr.entities.AppSetting.filter({ category: 'email', key }).catch(() => []);
  let v: any = null;
  try { v = r?.value ? JSON.parse(r.value) : null; } catch { /* default */ }
  return { r, v };
}
async function put(sr: any, key: string, value: any) {
  const { r } = await row(sr, key);
  if (r) await sr.entities.AppSetting.update(r.id, { value: JSON.stringify(value) });
  else await sr.entities.AppSetting.create({ category: 'email', key, value: JSON.stringify(value) });
}

export async function loadLimits(sr: any) { return normaliseLimits((await row(sr, 'limits')).v || {}); }
export async function saveLimits(sr: any, v: any) { const l = normaliseLimits({ ...(await loadLimits(sr)), ...v }); await put(sr, 'limits', l); return l; }

const ukDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const monthStart = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
// Resend dates look like "2026-11-24 22:51:38.117000+00".
const parseAt = (s: string) => Date.parse(String(s || '').replace(' ', 'T').replace(/\+00$/, 'Z').replace(/(\.\d{3})\d+/, '$1'));

type Usage = { month: string; count: number; newest_id: string | null; newest_at: number; by_day: Record<string, number>; checked_at: number; warned?: string };

/** Emails sent this month (all of them, from Resend), counted incrementally and cached for a few minutes. */
export async function emailUsage(sr: any, opts: { maxAgeMs?: number; notify?: (msg: string) => Promise<void> } = {}): Promise<Usage & { error?: string }> {
  const key = Deno.env.get('RESEND_API_KEY');
  const ms = monthStart();
  const month = ms.toISOString().slice(0, 7);
  let u: Usage = (await row(sr, 'usage')).v;
  if (!u || u.month !== month) u = { month, count: 0, newest_id: null, newest_at: ms.getTime() - 1, by_day: {}, checked_at: 0, warned: u?.month === month ? u.warned : undefined };
  if (Date.now() - u.checked_at < (opts.maxAgeMs ?? 5 * 60_000) || !key) return u;
  let after = '', newest: any = null, added = 0, pages = 0;
  try {
    // Newest first: stop at the last one we counted, or the start of the month.
    outer: while (pages++ < 800) {
      const r = await fetch(`https://api.resend.com/emails?limit=100${after ? `&after=${after}` : ''}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) });
      if (r.status === 429) { await new Promise((res) => setTimeout(res, 1200)); pages--; continue; }
      const j: any = await r.json();
      if (!r.ok) throw new Error(j?.message || `Resend ${r.status}`);
      for (const e of j.data || []) {
        const at = parseAt(e.created_at);
        if (e.id === u.newest_id || at <= u.newest_at || at < ms.getTime()) break outer;
        newest ||= { id: e.id, at };
        // Each address is one email to Resend's allowance.
        const n = (e.to?.length || 1) + (e.cc?.length || 0) + (e.bcc?.length || 0);
        u.count += n; added += n;
        const day = ukDay(new Date(at)); u.by_day[day] = (u.by_day[day] || 0) + n;
      }
      if (!j.has_more || !j.data?.length) break;
      after = j.data[j.data.length - 1].id;
      await new Promise((res) => setTimeout(res, 150));   // stay well inside Resend's rate limit
    }
  } catch (e) {
    return { ...u, error: (e as Error).message };
  }
  if (newest) { u.newest_id = newest.id; u.newest_at = newest.at; }
  // Keep the last 40 days of daily counts.
  for (const d of Object.keys(u.by_day)) if (Date.parse(d) < Date.now() - 40 * DAY) delete u.by_day[d];
  u.checked_at = Date.now();
  const l = await loadLimits(sr);
  if (opts.notify && u.warned !== month && u.count >= l.monthly_allowance * l.warn_pct / 100) {
    u.warned = month;
    await opts.notify(`${u.count.toLocaleString('en-GB')} of ${l.monthly_allowance.toLocaleString('en-GB')} emails used this month (${Math.round(u.count / l.monthly_allowance * 100)}%).`).catch(() => {});
  }
  await put(sr, 'usage', u);
  return u;
}

/** Campaign emails sent this month (from our own records). */
async function campaignSendsThisMonth(sr: any) {
  const rows = await sr.entities.CampaignSend.filter({ sent_at: { $gte: monthStart().toISOString() }, status: { $in: ['sent', 'bounced', 'complained'] } }, '-sent_at', 100000).catch(() => []);
  return rows.length;
}

/** How many campaign emails may still go out now (this month and today), and why. */
export async function campaignBudget(sr: any, notify?: (msg: string) => Promise<void>) {
  const [l, u, cfg, campaigns] = await Promise.all([loadLimits(sr), emailUsage(sr, { notify }), loadSendTimes(sr), campaignSendsThisMonth(sr)]);
  const today = u.by_day[ukDay(new Date())] || 0;
  const monthLeft = Math.max(0, l.monthly_allowance - u.count);
  const afterReserve = Math.max(0, l.monthly_allowance - l.transactional_reserve - u.count);
  const capLeft = l.campaign_monthly_cap ? Math.max(0, l.campaign_monthly_cap - campaigns) : Infinity;
  const dailyLeft = l.daily_limit ? Math.max(0, l.daily_limit - today) : Infinity;
  const left = Math.min(afterReserve, capLeft, dailyLeft);
  const reason = left === dailyLeft && dailyLeft !== Infinity && dailyLeft <= Math.min(afterReserve, capLeft) ? 'today\'s email limit'
    : left === capLeft && capLeft !== Infinity && capLeft <= afterReserve ? 'this month\'s campaign email limit'
    : 'this month\'s email allowance (less the reserve for ticket and invoice emails)';
  return {
    limits: l, usage: { month: u.month, count: u.count, today, checked_at: u.checked_at, error: u.error },
    campaign_daily_cap: cfg.email_daily_cap, campaigns_this_month: campaigns,
    month_left: monthLeft, campaign_left: left === Infinity ? null : left, reason,
    // Transactional emails only stop when the whole allowance is gone.
    transactional_left: Math.min(monthLeft, dailyLeft) === Infinity ? null : Math.min(monthLeft, dailyLeft),
  };
}

export const limitNote = (reason: string) => `Not sent: ${reason} was reached (Settings → Email Limits)`;

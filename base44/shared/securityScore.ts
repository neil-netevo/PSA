// Security score and PSA service figures, shared by the nightly score job and (phase 4) reports.
// Pure functions: callers fetch the data and store the results.

export const DEFAULT_WEIGHTS = { coverage: 30, vulns: 30, patch: 25, sla: 15 } as const;
export type Weights = Record<keyof typeof DEFAULT_WEIGHTS, number>;
export const WEIGHTS_SETTING = 'security_score_weights';
export const CLOSED = ['Resolved', 'Closed', 'Completed', 'Collected', 'Cancelled'];

/** Reads the weights setting (JSON), falling back to the defaults for anything missing or invalid. */
export function parseWeights(value: unknown): Weights {
  let v: any = value;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = {}; } }
  const out: any = { ...DEFAULT_WEIGHTS };
  for (const k of Object.keys(DEFAULT_WEIGHTS)) {
    const n = Number(v?.[k]);
    if (Number.isFinite(n) && n >= 0) out[k] = n;
  }
  return out;
}

/** A score needs at least this many measured parts; one part alone isn't a fair picture. */
export const MIN_PARTS = 2;

export const rating = (score: number | null) =>
  score == null ? null : score >= 80 ? 'green' : score >= 60 ? 'amber' : 'red';

/**
 * Score 0–100. A part with no data (value null) is left out and the remaining weights are
 * scaled up, so a client isn't marked down for something that isn't measured.
 */
export function computeScore(values: Record<keyof Weights, number | null>, weights: Weights) {
  const parts: Record<string, { value: number | null; weight: number; used: boolean }> = {};
  let sum = 0, wsum = 0, used_count = 0;
  for (const k of Object.keys(weights) as (keyof Weights)[]) {
    const v = values[k];
    const used = v != null && Number.isFinite(v) && weights[k] > 0;
    parts[k] = { value: v == null ? null : Math.round(v), weight: weights[k], used };
    if (used) { sum += weights[k] * Math.max(0, Math.min(100, v as number)); wsum += weights[k]; used_count++; }
  }
  const enough = used_count >= MIN_PARTS;
  const score = enough && wsum ? Math.round(sum / wsum) : null;
  return { score, rating: rating(score), parts, parts_measured: used_count, min_parts: MIN_PARTS, not_enough_data: !enough };
}

/** Vulnerability part: 100 less 25 per open critical and 10 per open high. */
export const vulnValue = (critical: number, high: number) => Math.max(0, 100 - 25 * critical - 10 * high);

// ---------------------------------------------------------------- business hours (UK)

const BH_START = 9 * 60, BH_END = 17 * 60 + 30; // 09:00–17:30, Mon–Fri
const ukFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const STEP = 15 * 60_000;

function inBusinessHours(ms: number) {
  const p = ukFmt.formatToParts(new Date(ms));
  const wd = p.find((x) => x.type === 'weekday')!.value;
  if (wd === 'Sat' || wd === 'Sun') return false;
  const mins = Number(p.find((x) => x.type === 'hour')!.value) * 60 + Number(p.find((x) => x.type === 'minute')!.value);
  return mins >= BH_START && mins < BH_END;
}

/**
 * Business hours between two times, in 15-minute steps. Stops counting once `capHours` is
 * passed (enough to know a target was missed), so long-open tickets stay cheap.
 */
export function businessHoursBetween(fromIso: string, toIso: string, capHours = Infinity): number {
  const from = Date.parse(fromIso), to = Date.parse(toIso);
  if (!(to > from)) return 0;
  let mins = 0;
  for (let t = from; t < to; t += STEP) {
    if (inBusinessHours(t)) mins += Math.min(15, (to - t) / 60_000);
    if (mins / 60 > capHours) break;
  }
  return mins / 60;
}

// ---------------------------------------------------------------- PSA service figures

const PRIORITY_KEY: Record<string, string> = { Critical: 'critical', High: 'high', Normal: 'medium', Medium: 'medium', Low: 'low' };

/** Picks the SLA policy for a ticket: its own, else the "Standard" / general one, else the first. */
export function policyFor(ticket: any, policies: any[]) {
  return policies.find((p) => p.id === ticket.sla_policy_id)
    ?? policies.find((p) => !p.applies_to && /standard/i.test(p.name || ''))
    ?? policies.find((p) => !p.applies_to)
    ?? policies[0] ?? null;
}

/**
 * Ticket figures for one client over the last `days` days. SLA met = resolved within the
 * policy's resolution time for its priority (business hours if the policy says so).
 * Priorities with no target (0 or blank) aren't counted.
 */
export function serviceMetrics(tickets: any[], policies: any[], days = 30, now = Date.now()) {
  return { days, ...serviceMetricsRange(tickets, policies, now - days * 86400_000, now) };
}

// Imported tickets keep their original open date in custom_fields.
export const ticketOpenedAt = (t: any) => t.custom_fields?.created_date_override || t.custom_fields?.syncro_created_at || t.created_date;

/** Same figures for any window [from, to) in epoch ms (the monthly report uses a calendar month). */
export function serviceMetricsRange(tickets: any[], policies: any[], from: number, to: number) {
  const created = (t: any) => Date.parse(ticketOpenedAt(t));
  const inRange = (ms: number) => ms >= from && ms < to;
  const resolved = tickets.filter((t) => t.resolved_date && inRange(Date.parse(t.resolved_date)));
  let measured = 0, met = 0, hoursTotal = 0, hoursCount = 0;
  const missed: string[] = [];
  for (const t of resolved) {
    const pol = policyFor(t, policies);
    const key = PRIORITY_KEY[t.priority] || 'medium';
    const target = Number(pol?.[`resolution_time_${key}`]);
    const business = pol ? pol.business_hours_only !== false : true;
    const hours = business
      ? businessHoursBetween(ticketOpenedAt(t), t.resolved_date, 24 * 40)
      : (Date.parse(t.resolved_date) - created(t)) / 3600_000;
    hoursTotal += hours; hoursCount++;
    if (!(target > 0)) continue;
    measured++;
    if (hours <= target) met++; else missed.push(t.ticket_number || t.id);
  }
  const byType: Record<string, number> = {};
  const raised = tickets.filter((t) => inRange(created(t)));
  for (const t of raised) byType[t.ticket_type || 'Other'] = (byType[t.ticket_type || 'Other'] || 0) + 1;
  return {
    tickets_raised: raised.length,
    tickets_resolved: resolved.length,
    tickets_open: tickets.filter((t) => !CLOSED.includes(t.status)).length,
    sla_measured: measured,
    sla_met: met,
    sla_pct: measured ? Math.round((met / measured) * 100) : null,
    sla_missed: missed.slice(0, 20),
    avg_resolution_hours: hoursCount ? Math.round((hoursTotal / hoursCount) * 10) / 10 : null,
    resolution_hours_basis: 'business hours (Mon–Fri 09:00–17:30 UK) unless the policy says otherwise',
    tickets_by_type: byType,
  };
}

// Monthly Executive Security & Performance Report: settings, frozen figures and the AI draft.
// Reads the PSA's own records only (snapshots written by the nightly jobs, tickets, alerts).

import { previousPeriod, ukPeriod } from './securityJobs.ts';
import { serviceMetricsRange } from './securityScore.ts';

type B = any;
const svc = (b: B) => b.asServiceRole.entities;

export const PILOT_SETTING = 'report_pilot_clients';
export const THEME_SETTING = 'report_theme';
/** Taken from the Netevo logo (blue mark, navy wordmark, plus a lighter tint of the blue). */
export const DEFAULT_THEME = { primary: '#4472B5', secondary: '#13223A', accent: '#9DB6DB' };

async function setting(b: B, key: string) {
  const [row] = await svc(b).AppSetting.filter({ key });
  return row ?? null;
}
const parseJson = (v: unknown, fallback: any) => {
  if (v == null || v === '') return fallback;
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return fallback; }
};

export async function getPilotClientIds(b: B): Promise<string[]> {
  const v = parseJson((await setting(b, PILOT_SETTING))?.value, []);
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
}
export async function getTheme(b: B) {
  const v = parseJson((await setting(b, THEME_SETTING))?.value, {});
  const hex = (x: unknown, d: string) => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : d);
  return { primary: hex(v.primary, DEFAULT_THEME.primary), secondary: hex(v.secondary, DEFAULT_THEME.secondary), accent: hex(v.accent, DEFAULT_THEME.accent) };
}
export async function saveSetting(b: B, key: string, value: unknown, category = 'reports') {
  const row = await setting(b, key);
  const v = JSON.stringify(value);
  if (row) await svc(b).AppSetting.update(row.id, { value: v });
  else await svc(b).AppSetting.create({ key, value: v, category });
}

/** UK calendar month as [start, end) epoch ms. */
export function ukMonthRange(period: string) {
  const [y, m] = period.split('-').map(Number);
  const ukMidnight = (yy: number, mm: number) => {
    const guess = Date.UTC(yy, mm - 1, 1);
    // Offset of UK time from UTC at that moment (0 or 1 hour).
    const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' }).format(new Date(guess)));
    return guess - h * 3600_000;
  };
  return { from: ukMidnight(y, m), to: m === 12 ? ukMidnight(y + 1, 1) : ukMidnight(y, m + 1) };
}
export const periodLabel = (period: string) => {
  const [y, m] = period.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};
/** The month a report run on the 1st covers. */
export const lastMonth = () => previousPeriod(ukPeriod());

const SEV = ['critical', 'high', 'medium', 'low', 'unknown'];

/**
 * Everything the report shows, frozen at generation. Uses the snapshot rows for the month
 * (the last nightly sync in that month); for the month in progress it falls back to 'current'.
 * Sections with no data are marked show: false and left out of the PDF.
 */
export async function buildReportData(b: B, client: any, period: string) {
  const s = svc(b);
  const cid = client.id;
  const { from, to } = ukMonthRange(period);
  const periods: string[] = [period];
  for (let i = 0; i < 5; i++) periods.unshift(previousPeriod(periods[0]));

  const [snaps, tickets, policies, timeLogs, alerts, vulns] = await Promise.all([
    s.SecuritySnapshot.filter({ client_id: cid }, 'period', 5000),
    s.Ticket.filter({ client_id: cid }, '-created_date', 5000),
    s.SLAPolicy.list('name', 100).catch(() => []),
    s.TimeLog.filter({ client_id: cid }, '-start_time', 5000).catch(() => []),
    s.SecurityAlert.filter({ client_id: cid, provider: 'ThreatDown' }, '-detected_at', 1000),
    s.VulnFinding.filter({ client_id: cid }, 'cve', 5000),
  ]);
  const snap = (source: string, p = period) =>
    snaps.find((r: any) => r.source === source && r.period === p)
    ?? (p === ukPeriod() ? snaps.find((r: any) => r.source === source && r.period === 'current') : undefined);
  const m = (source: string, p?: string) => snap(source, p)?.metrics ?? null;

  const score = m('score'), td = m('threatdown'), nl = m('netlock');
  const prevScore = m('score', previousPeriod(period));
  const trend = periods.map((p) => ({ period: p, score: m('score', p)?.score ?? null }));

  // Service: the calendar month, worked out from tickets directly.
  const service = serviceMetricsRange(tickets, policies, from, to);
  const minutes = timeLogs
    .filter((t: any) => t.start_time && Date.parse(t.start_time) >= from && Date.parse(t.start_time) < to)
    .reduce((n: number, t: any) => n + (Number(t.duration_minutes) || 0), 0);
  const topTypes = Object.entries(service.tickets_by_type).sort((a: any, c: any) => c[1] - a[1]).slice(0, 5)
    .map(([name, count]) => ({ name, count }));

  // Threats: alerts recorded in the month; "notable" = not dealt with automatically.
  const monthAlerts = alerts.filter((a: any) => a.detected_at && Date.parse(a.detected_at) >= from && Date.parse(a.detected_at) < to);
  const notable = monthAlerts.filter((a: any) => a.status === 'active' || a.severity === 'critical').slice(0, 10)
    .map((a: any) => ({ when: a.detected_at, device: a.device_name, threat: a.raw_data?.threat_name, category: a.raw_data?.category, action: a.raw_data?.action_taken || a.raw_data?.status, status: a.status }));

  // Vulnerabilities: shown only once a source reports findings for this client.
  const open = vulns.filter((v: any) => v.status === 'open');
  const remediated = vulns.filter((v: any) => v.remediated_at && Date.parse(v.remediated_at) >= from && Date.parse(v.remediated_at) < to);
  const mttr = remediated.filter((v: any) => v.first_seen)
    .map((v: any) => (Date.parse(v.remediated_at) - Date.parse(v.first_seen)) / 86400_000);
  const sevRank = (v: any) => SEV.indexOf(v.severity ?? 'unknown');
  const top = [...open].sort((a: any, c: any) => (Number(c.known_exploited) - Number(a.known_exploited)) || (sevRank(a) - sevRank(c)) || ((c.cvss || 0) - (a.cvss || 0)))
    .slice(0, 10).map((v: any) => ({ cve: v.cve, title: v.title, severity: v.severity, cvss: v.cvss, known_exploited: !!v.known_exploited, devices: v.device_count }));

  const nlUpToDate = nl?.devices_total ? Math.round(((nl.devices_total - (nl.devices_missing_security || 0)) / nl.devices_total) * 100) : null;

  return {
    period,
    period_label: periodLabel(period),
    client: { id: cid, name: client.company_name },
    generated_from: { threatdown: snap('threatdown')?.taken_at ?? null, netlock: snap('netlock')?.taken_at ?? null, score: snap('score')?.taken_at ?? null },
    score: {
      show: true,
      score: score?.score ?? null,
      rating: score?.rating ?? null,
      not_enough_data: score ? !!score.not_enough_data : true,
      parts: score?.parts ?? null,
      weights: score?.weights ?? null,
      last_month: prevScore?.score ?? null,
      change: score?.score != null && prevScore?.score != null ? score.score - prevScore.score : null,
      trend,
    },
    service: {
      show: true,
      ...service,
      hours_logged: Math.round((minutes / 60) * 10) / 10,
      top_types: topTypes,
    },
    protection: td ? {
      show: true,
      site_name: td.site_name,
      coverage_pct: td.coverage_pct, coverage_matched: td.coverage_matched, psa_computers: td.psa_computers,
      coverage_gaps: td.coverage_gaps || [], coverage_protected: td.coverage_protected || [], not_in_psa: td.not_in_psa || [],
      endpoints_total: td.endpoints_total, endpoints_protected: td.endpoints_protected,
      endpoints_unprotected: td.endpoints_unprotected || [], endpoints_stale: td.endpoints_stale || [],
      detections: td.detections_this_month ?? monthAlerts.length,
      detections_last_month: td.detections_last_month ?? null,
      detections_by_category: td.detections_this_month_by_category || {},
      top_threats: td.top_threats_this_month || [],
      still_active: td.detections_active ?? 0,
      notable,
    } : { show: false },
    vulnerabilities: vulns.length ? {
      show: true,
      open: open.length,
      by_severity: Object.fromEntries(SEV.map((k) => [k, open.filter((v: any) => (v.severity ?? 'unknown') === k).length])),
      known_exploited: open.filter((v: any) => v.known_exploited).length,
      top,
      remediated_this_month: remediated.length,
      mean_days_to_remediate: mttr.length ? Math.round(mttr.reduce((a: number, c: number) => a + c, 0) / mttr.length) : null,
      accepted: vulns.filter((v: any) => v.status === 'accepted').map((v: any) => ({ cve: v.cve, title: v.title, reason: v.accepted_reason })),
      trend: periods.map((p) => ({ period: p, critical: m('netlock', p)?.vulns_by_severity?.critical ?? null, high: m('netlock', p)?.vulns_by_severity?.high ?? null })),
    } : { show: false },
    patching: nl ? {
      show: true,
      devices_total: nl.devices_total,
      up_to_date_pct: nlUpToDate,
      compliance_pct: nl.patch_compliance_pct,
      missing_security: nl.devices_missing_security_list || [],
      missing_critical: nl.devices_missing_critical || 0,
      reboot_required: nl.reboot_required || [],
      unsupported_os: nl.unsupported_os || [],
      offline_7d: nl.devices_offline_7d || [],
    } : { show: false },
    // RoboShadow-only sections and compliance stay hidden until there's a source for them.
    identity: { show: false },
    exposure: { show: false },
    compliance: { show: false },
  };
}

// ---------------------------------------------------------------- AI draft

const DRAFT_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: '2 short paragraphs, plain English, for a non-technical director' },
    key_messages: { type: 'array', items: { type: 'string' }, description: 'Exactly 3 one-sentence headline points' },
    recommendations: {
      type: 'array',
      description: '3 to 5 prioritised actions, most important first',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          detail: { type: 'string', description: 'Why it matters and what we would do, 1-2 sentences' },
          priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
          effort: { type: 'string', enum: ['Low', 'Medium', 'High'] },
          cost: { type: 'string', description: 'e.g. "Included in your plan", "Low (under £100)", "To be quoted"' },
        },
        required: ['title', 'detail', 'priority', 'effort', 'cost'],
      },
    },
  },
  required: ['summary', 'key_messages', 'recommendations'],
};

/** Strips the figures down to what the writer needs (no internal IDs). */
function factsFor(data: any) {
  const { client, generated_from, ...rest } = data;
  const shown = Object.fromEntries(Object.entries(rest).filter(([, v]: any) => !(v && typeof v === 'object' && v.show === false)));
  return { client: client.name, ...shown };
}

export async function draftText(b: B, data: any, companyName: string) {
  const prompt = `You are writing the monthly "Executive Security & Performance Report" that ${companyName}, an IT managed service provider, sends to its client "${data.client.name}" for ${data.period_label}.
The reader is a non-technical director. Write in British English, plainly and calmly, without jargon or scare tactics. Say "we" for ${companyName}.

Rules:
- Use ONLY the facts below. Never invent numbers, devices, threats or events.
- If something wasn't measured (null, "not_enough_data", or a part with used=false), say so briefly rather than guessing; don't present it as good news. SLA isn't measured when no tickets with a target were resolved that month, which is not a problem. Never recommend work on our own monitoring, measurement or reporting; recommendations are only about the client's systems.
- Coverage means the share of the client's computers in our records that have ThreatDown endpoint protection installed; coverage_protected names the ones with it and coverage_gaps the ones without it. If coverage_protected is missing, don't guess which computers are protected.
- Device names come from different tools and may differ only in letter case; treat them as the same computer. Don't recommend checking or reconciling records.
- "Missing security updates" are Windows/security patches NetLock reports as not yet installed.
- Recommendations must follow from the facts (e.g. install protection on the named gap devices, apply missing updates and reboot, replace unsupported operating systems). Be specific, name devices where helpful, and give realistic effort and cost. Where the work is part of a managed service, cost can be "Included in your plan"; otherwise "To be quoted".
- Key messages: exactly 3 short sentences a director can read in ten seconds.

Facts (JSON):
${JSON.stringify(factsFor(data), null, 1).slice(0, 30000)}`;
  const r = await b.asServiceRole.integrations.Core.InvokeLLM({ prompt, response_json_schema: DRAFT_SCHEMA });
  const out = (r && typeof r === 'object' && 'summary' in r) ? r : (r?.data ?? r);
  return {
    summary_text: String(out?.summary ?? '').trim(),
    key_messages: (Array.isArray(out?.key_messages) ? out.key_messages : []).map(String).slice(0, 3),
    recommendations: (Array.isArray(out?.recommendations) ? out.recommendations : []).slice(0, 5).map((x: any) => ({
      title: String(x?.title ?? ''), detail: String(x?.detail ?? ''),
      priority: ['High', 'Medium', 'Low'].includes(x?.priority) ? x.priority : 'Medium',
      effort: ['Low', 'Medium', 'High'].includes(x?.effort) ? x.effort : 'Medium',
      cost: String(x?.cost ?? 'To be quoted'),
    })),
  };
}

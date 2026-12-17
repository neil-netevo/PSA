// Third-party service status (Microsoft 365, Google Workspace, Xero, Sage, QuickBooks, AWS…) read from
// each provider's own public status feed, plus the daily status email sent to clients who ask for it.
// Downdetector is deliberately not used: it has no public API and its terms forbid scraping.

export type Level = 'ok' | 'minor' | 'major' | 'unknown';
export type Issue = {
  key: string; title: string; impact: 'minor' | 'major'; state: 'active' | 'resolved';
  started?: string | null; updated?: string | null; resolved_at?: string | null; detail?: string; url?: string;
};
export type CheckResult = { status: Level; summary: string; issues: Issue[]; error?: string };

export const KINDS = ['statuspage', 'google_workspace', 'aws', 'microsoft365', 'azure'] as const;

/** Sources created on first use. Filters keep each provider to what UK clients use. */
export const DEFAULT_SOURCES = [
  { name: 'Microsoft 365 & Outlook', kind: 'microsoft365', url: 'https://status.cloud.microsoft', status_url: 'https://status.cloud.microsoft', filter: '', sort_order: 1 },
  { name: 'Google Workspace', kind: 'google_workspace', url: 'https://www.google.com/appsstatus/dashboard/incidents.json', status_url: 'https://www.google.com/appsstatus/dashboard/', filter: '', sort_order: 2 },
  { name: 'Xero', kind: 'statuspage', url: 'https://status.xero.com', status_url: 'https://status.xero.com', filter: 'Core Xero|United Kingdom|Mobile', sort_order: 3 },
  { name: 'Sage', kind: 'statuspage', url: 'https://status.sage.com', status_url: 'https://status.sage.com', filter: '\\b(UKI?|IE)\\b|Banking Service|Sage ID', sort_order: 4 },
  { name: 'QuickBooks', kind: 'statuspage', url: 'https://status.quickbooks.intuit.com', status_url: 'https://status.quickbooks.intuit.com', filter: 'EMEA', sort_order: 5 },
  { name: 'Amazon Web Services (AWS)', kind: 'aws', url: 'https://health.aws.amazon.com/public/currentevents', status_url: 'https://health.aws.amazon.com/health/status', filter: 'eu-west-1|eu-west-2|global', sort_order: 6 },
  { name: 'Microsoft Azure', kind: 'azure', url: 'https://status.cloud.microsoft', status_url: 'https://azure.status.microsoft', filter: '', sort_order: 7 },
  { name: 'Cloudflare', kind: 'statuspage', url: 'https://www.cloudflarestatus.com', status_url: 'https://www.cloudflarestatus.com', filter: 'United Kingdom|Cloudflare Sites and Services', sort_order: 8, in_default_report: false },
  { name: 'Zoom', kind: 'statuspage', url: 'https://www.zoomstatus.com', status_url: 'https://www.zoomstatus.com', filter: 'Zoom Meetings|Zoom Chat|Zoom Phone - (EMEA|Global)|Zoom Rooms|Zoom Mail|Zoom Whiteboard|Zoom Website', sort_order: 9, in_default_report: false },
  { name: 'Dropbox', kind: 'statuspage', url: 'https://status.dropbox.com', status_url: 'https://status.dropbox.com', filter: '', sort_order: 10, in_default_report: false },
  { name: 'Box', kind: 'statuspage', url: 'https://status.box.com', status_url: 'https://status.box.com', filter: '', sort_order: 11, in_default_report: false },
  { name: 'GitHub', kind: 'statuspage', url: 'https://www.githubstatus.com', status_url: 'https://www.githubstatus.com', filter: '', sort_order: 12, in_default_report: false },
  { name: 'Atlassian (Jira, Confluence)', kind: 'statuspage', url: 'https://status.atlassian.com', status_url: 'https://status.atlassian.com', filter: '', sort_order: 13, in_default_report: false },
  { name: 'HubSpot', kind: 'statuspage', url: 'https://status.hubspot.com', status_url: 'https://status.hubspot.com', filter: '', sort_order: 14, in_default_report: false },
  { name: 'Shopify', kind: 'statuspage', url: 'https://www.shopifystatus.com', status_url: 'https://www.shopifystatus.com', filter: '', sort_order: 15, in_default_report: false },
  { name: 'ChatGPT (OpenAI)', kind: 'statuspage', url: 'https://status.openai.com', status_url: 'https://status.openai.com', filter: '', sort_order: 16, in_default_report: false },
  { name: 'Claude', kind: 'statuspage', url: 'https://status.claude.com', status_url: 'https://status.claude.com', filter: '', sort_order: 17, in_default_report: false },
  { name: '1Password', kind: 'statuspage', url: 'https://status.1password.com', status_url: 'https://status.1password.com', filter: '', sort_order: 18, in_default_report: false },
  { name: 'LastPass', kind: 'statuspage', url: 'https://status.lastpass.com', status_url: 'https://status.lastpass.com', filter: '', sort_order: 19, in_default_report: false },
  { name: 'GoDaddy', kind: 'statuspage', url: 'https://status.godaddy.com', status_url: 'https://status.godaddy.com', filter: '', sort_order: 20, in_default_report: false },
  { name: '123 Reg', kind: 'statuspage', url: 'https://status.123-reg.co.uk', status_url: 'https://status.123-reg.co.uk', filter: '', sort_order: 21, in_default_report: false },
  { name: 'Squarespace', kind: 'statuspage', url: 'https://status.squarespace.com', status_url: 'https://status.squarespace.com', filter: '', sort_order: 22, in_default_report: false },
  { name: 'Wix', kind: 'statuspage', url: 'https://status.wix.com', status_url: 'https://status.wix.com', filter: '', sort_order: 23, in_default_report: false },
];

const DAY = 24 * 3600 * 1000;
const rank: Record<Level, number> = { ok: 0, unknown: 1, minor: 2, major: 3 };
const worst = (levels: Level[]): Level => levels.reduce((a, b) => (rank[b] > rank[a] ? b : a), 'ok' as Level);
const strip = (s: string) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\*\*/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const clip = (s: string, n = 320) => { const t = strip(s); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const recent = (iso?: string | null) => !!iso && Date.now() - new Date(iso).getTime() < DAY;

async function get(url: string, as: 'json' | 'utf16json' = 'json') {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (status check)', accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  if (as === 'utf16json') {
    // AWS serves UTF-16 with a byte-order mark; honour whichever byte order it uses.
    const buf = new Uint8Array(await r.arrayBuffer());
    const enc = buf[0] === 0xfe && buf[1] === 0xff ? 'utf-16be' : buf[0] === 0xff && buf[1] === 0xfe ? 'utf-16le' : 'utf-8';
    return JSON.parse(new TextDecoder(enc).decode(buf).replace(/^\uFEFF/, ''));
  }
  return await r.json();
}

function matcher(filter?: string) {
  if (!filter?.trim()) return () => true;
  let re: RegExp;
  try { re = new RegExp(filter, 'i'); } catch { throw new Error(`The filter "${filter}" isn't a valid pattern`); }
  return (...names: (string | undefined | null)[]) => names.some((n) => !!n && re.test(n));
}

function summarise(issues: Issue[]): CheckResult {
  const active = issues.filter((i) => i.state === 'active');
  const status = worst(active.map((i) => i.impact));
  const summary = !active.length ? 'Running normally'
    : status === 'major' ? `Major outage${active.length > 1 ? ` (${active.length} issues)` : ''}`
    : `${active.length} issue${active.length > 1 ? 's' : ''} reported`;
  return { status, summary, issues };
}

// ── Atlassian Statuspage (Xero, Sage, QuickBooks, Cloudflare, Dropbox and many more) ──────────────
async function statuspage(src: any): Promise<CheckResult> {
  const base = String(src.url).replace(/\/+$/, '').replace(/\/api\/v2.*$/, '');
  const [sum, inc] = await Promise.all([get(`${base}/api/v2/summary.json`), get(`${base}/api/v2/incidents.json`)]);
  const match = matcher(src.filter);
  const groups: Record<string, string> = {};
  for (const c of sum.components || []) if (c.group) groups[c.id] = c.name;
  const wanted = (c: any) => match(c.name, groups[c.group_id]);
  const issues: Issue[] = [];
  const seen = new Set<string>();
  for (const i of inc.incidents || []) {
    const comps = i.components || [];
    if (comps.length ? !comps.some(wanted) : !match(i.name)) continue;
    const resolved = ['resolved', 'postmortem', 'completed'].includes(i.status);
    if (resolved && !recent(i.resolved_at)) continue;
    seen.add(i.id);
    issues.push({
      key: i.id, title: i.name, impact: ['major', 'critical'].includes(i.impact) ? 'major' : 'minor',
      state: resolved ? 'resolved' : 'active', started: i.started_at || i.created_at, updated: i.updated_at,
      resolved_at: resolved ? i.resolved_at : null, detail: clip(i.incident_updates?.[0]?.body || ''), url: i.shortlink,
    });
  }
  // A component can be marked degraded with no incident written up yet.
  for (const c of sum.components || []) {
    if (c.group || !wanted(c) || c.status === 'operational' || c.status === 'under_maintenance') continue;
    if (issues.some((i) => i.state === 'active')) break;
    issues.push({ key: `comp:${c.id}`, title: `${c.name}: ${String(c.status).replace(/_/g, ' ')}`, impact: c.status === 'major_outage' ? 'major' : 'minor', state: 'active', started: c.updated_at, updated: c.updated_at, url: src.status_url });
  }
  return summarise(issues);
}

// ── Google Workspace ──────────────────────────────────────────────────────────────────────────────
async function googleWorkspace(src: any): Promise<CheckResult> {
  const list = await get(src.url || 'https://www.google.com/appsstatus/dashboard/incidents.json');
  const match = matcher(src.filter);
  const issues: Issue[] = [];
  for (const i of list || []) {
    const products = (i.affected_products || []).map((p: any) => p.title);
    if (!match(i.service_name, ...products)) continue;
    if (i.end && !recent(i.end)) continue;
    issues.push({
      key: i.id, title: `${products.join(', ') || i.service_name}: ${clip(i.external_desc || '', 140)}`,
      impact: i.status_impact === 'SERVICE_OUTAGE' ? 'major' : 'minor', state: i.end ? 'resolved' : 'active',
      started: i.begin, updated: i.modified, resolved_at: i.end || null, detail: clip(i.most_recent_update?.text || ''),
      url: `https://www.google.com/appsstatus/dashboard/${i.uri || ''}`,
    });
  }
  return summarise(issues);
}

// ── AWS: only current events are published, so recovery is tracked by the PSA between checks ────
async function aws(src: any): Promise<CheckResult> {
  const list = await get(src.url || 'https://health.aws.amazon.com/public/currentevents', 'utf16json');
  const match = matcher(src.filter);
  const issues: Issue[] = [];
  for (const e of list || []) {
    if (!match(e.service, e.region_name, e.service_name)) continue;
    const log = e.event_log || [];
    const last = log[log.length - 1] || {};
    const at = (s: any) => (s ? new Date(Number(s) * 1000).toISOString() : null);
    issues.push({
      key: e.arn || `${e.service}:${e.date}`, title: `${e.service_name || 'AWS'} (${e.region_name || 'global'}): ${last.summary || e.summary || 'Service event'}`,
      impact: String(e.status) === '3' ? 'major' : 'minor', state: 'active', started: at(e.date), updated: at(last.timestamp),
      detail: clip(last.message || ''), url: src.status_url,
    });
  }
  return summarise(issues);
}

// ── Microsoft public status (status.cloud.microsoft): widespread 365 incidents, Outlook.com etc. ──
const msBad = (s: string) => !/^(available|operational)$/i.test(String(s || '').trim());
const msImpact = (s: string, text: string) => (/outage|down|interrupt|unavailable/i.test(`${s} ${text}`) ? 'major' : 'minor');

async function microsoft(src: any, feeds: string[]): Promise<CheckResult> {
  const base = String(src.url || 'https://status.cloud.microsoft').replace(/\/+$/, '');
  const match = matcher(src.filter);
  const issues: Issue[] = [];
  for (const feed of feeds) {
    const data = await get(`${base}/api/posts/${feed}`);
    for (const p of Array.isArray(data) ? data : [data]) {
      const name = p.ServiceDisplayName || (feed === 'azure' ? 'Microsoft Azure' : 'Microsoft 365');
      if (!msBad(p.Status) || !match(name)) continue;
      issues.push({
        key: `${feed}:${p.Id || name}`, title: `${name}: ${strip(p.Title) || strip(p.Status)}`, impact: msImpact(p.Status, p.Title),
        state: 'active', started: p.AuthoredDateTime?.startsWith('0001') ? null : p.AuthoredDateTime, updated: p.LastUpdatedTime,
        detail: clip(p.Message || ''), url: src.status_url,
      });
    }
  }
  return summarise(issues);
}

/** Check one source. Issues that were active last time and have gone are kept for 24h as resolved. */
export async function checkSource(src: any): Promise<CheckResult & { checked_at: string }> {
  const checked_at = new Date().toISOString();
  let res: CheckResult;
  try {
    res = src.kind === 'statuspage' ? await statuspage(src)
      : src.kind === 'google_workspace' ? await googleWorkspace(src)
      : src.kind === 'aws' ? await aws(src)
      : src.kind === 'microsoft365' ? await microsoft(src, ['mac', 'm365Consumer'])
      : src.kind === 'azure' ? await microsoft(src, ['azure'])
      : (() => { throw new Error(`Unknown source type "${src.kind}"`); })();
  } catch (e) {
    // Keep what we knew, but say the check failed.
    return { status: 'unknown', summary: "Couldn't check", issues: (src.issues || []).filter((i: Issue) => i.state === 'active' || recent(i.resolved_at)), error: (e as Error).message, checked_at };
  }
  const now = new Set(res.issues.map((i) => i.key));
  for (const old of (src.issues || []) as Issue[]) {
    if (now.has(old.key)) continue;
    if (old.state === 'active') res.issues.push({ ...old, state: 'resolved', resolved_at: checked_at });
    else if (recent(old.resolved_at)) res.issues.push(old);
  }
  return { ...summarise(res.issues), checked_at };
}

// ── The email ─────────────────────────────────────────────────────────────────────────────────────
const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LOOK: Record<Level, { label: string; fg: string; bg: string; dot: string }> = {
  ok: { label: 'Running normally', fg: '#065f46', bg: '#ecfdf5', dot: '#10b981' },
  minor: { label: 'Issues reported', fg: '#92400e', bg: '#fffbeb', dot: '#f59e0b' },
  major: { label: 'Major outage', fg: '#991b1b', bg: '#fef2f2', dot: '#ef4444' },
  unknown: { label: "Couldn't check", fg: '#374151', bg: '#f3f4f6', dot: '#9ca3af' },
};
const ukTime = (iso?: string | null) => iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

export function reportSubject(sources: any[], date = new Date()) {
  const day = date.toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' });
  const bad = sources.filter((s) => s.status === 'minor' || s.status === 'major');
  return bad.length ? `IT service status ${day}: ${bad.map((s) => s.name).join(', ')} ${bad.length > 1 ? 'have' : 'has'} issues` : `IT service status ${day}: all services running normally`;
}

export function reportHtml(sources: any[], co: any, clientName: string, date = new Date()) {
  const overall = worst(sources.map((s) => (s.status || 'unknown') as Level).filter((l) => l !== 'unknown'));
  const bad = sources.filter((s) => s.status === 'minor' || s.status === 'major');
  const banner = bad.length
    ? `${bad.length} of ${sources.length} services ${bad.length > 1 ? 'have' : 'has'} issues reported`
    : `All ${sources.length} services are running normally`;
  const rows = sources.map((s) => {
    const l = LOOK[(s.status || 'unknown') as Level];
    return `<tr><td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;font-size:14px;color:#111827">${esc(s.name)}</td>`
      + `<td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${l.bg};color:${l.fg};font-size:13px;font-weight:bold">`
      + `<span style="color:${l.dot}">&#9679;</span> ${esc(s.status === 'ok' || !s.status ? l.label : s.summary || l.label)}</span></td></tr>`;
  }).join('');
  const block = (title: string, items: { s: any; i: Issue }[], resolved: boolean) => !items.length ? '' :
    `<h2 style="font-size:16px;color:#111827;margin:28px 0 8px">${title}</h2>` + items.map(({ s, i }) =>
      `<div style="border-left:4px solid ${resolved ? '#10b981' : i.impact === 'major' ? '#ef4444' : '#f59e0b'};background:#f9fafb;padding:10px 14px;margin:0 0 10px;border-radius:4px">`
      + `<p style="margin:0 0 4px;font-size:14px;color:#111827"><strong>${esc(s.name)}</strong>: ${esc(i.title)}</p>`
      + `<p style="margin:0 0 4px;font-size:12px;color:#6b7280">${resolved ? `Fixed ${esc(ukTime(i.resolved_at))}` : `Since ${esc(ukTime(i.started) || 'recently')}${i.updated ? ` · updated ${esc(ukTime(i.updated))}` : ''}`}</p>`
      + (i.detail && !resolved ? `<p style="margin:0 0 4px;font-size:13px;color:#374151;line-height:1.45">${esc(i.detail)}</p>` : '')
      + (i.url ? `<p style="margin:0;font-size:12px"><a href="${esc(i.url)}" style="color:#1d4ed8">Details from ${esc(s.name)}</a></p>` : '')
      + `</div>`).join('');
  const all = sources.flatMap((s) => (s.issues || []).map((i: Issue) => ({ s, i })));
  const active = all.filter((x) => x.i.state === 'active').sort((a, b) => (a.i.impact === 'major' ? -1 : 0) - (b.i.impact === 'major' ? -1 : 0));
  const fixed = all.filter((x) => x.i.state === 'resolved' && recent(x.i.resolved_at));
  const look = LOOK[bad.length ? overall : 'ok'];
  const day = date.toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const contact = [co.company_phone && `call ${esc(co.company_phone)}`, 'reply to this email'].filter(Boolean).join(' or ');
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f3f4f6">
<div style="max-width:640px;margin:0 auto;padding:24px 16px;font-family:Arial,Helvetica,sans-serif">
<div style="background:#ffffff;border-radius:10px;padding:24px">
${co.company_logo_url ? `<img src="${esc(co.company_logo_url)}" alt="${esc(co.company_trading_name || '')}" style="max-height:48px;max-width:200px;display:block;margin:0 0 16px">` : ''}
<h1 style="font-size:20px;color:#111827;margin:0 0 4px">Daily IT service status</h1>
<p style="font-size:13px;color:#6b7280;margin:0 0 18px">${esc(day)}${clientName ? ` · for ${esc(clientName)}` : ''}</p>
<div style="background:${look.bg};color:${look.fg};border-radius:8px;padding:12px 14px;font-size:15px;font-weight:bold;margin:0 0 18px">${esc(banner)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">${rows}</table>
${block('Current issues', active, false)}
${block('Fixed in the last 24 hours', fixed, true)}
<p style="font-size:13px;color:#374151;line-height:1.5;margin:24px 0 0">These are problems at the providers themselves, not with your own systems. If something isn't working for you, ${contact} and we'll help.</p>
<p style="font-size:11px;color:#9ca3af;line-height:1.5;margin:16px 0 0">Checked ${esc(ukTime(date.toISOString()))} from each provider's official status page.${co.company_name ? ` ${esc([co.company_name, co.company_phone].filter(Boolean).join(' · '))}.` : ''}</p>
</div></div></body></html>`;
}

/** England & Wales bank holidays from GOV.UK. */
export async function isBankHoliday(date = new Date()): Promise<boolean> {
  try {
    const d = await get('https://www.gov.uk/bank-holidays.json');
    const today = date.toLocaleDateString('sv-SE', { timeZone: 'Europe/London' });
    return (d['england-and-wales']?.events || []).some((e: any) => e.date === today);
  } catch { return false; }
}

export const londonDate = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/London' });

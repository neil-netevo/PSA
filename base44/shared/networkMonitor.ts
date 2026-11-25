// Network Tools monitoring sessions: check a UniFi site every few minutes for a set period,
// keep a running list of issues (when each started, how often, whether it cleared), and give
// AI tools a token-protected way to read it all and (if allowed) take simple fix actions.
import { collect, connFromRecord, detect, type Finding } from './unifiApi.ts';

export const MAX_HOURS = 168;      // a week
export const AI_GRACE_HOURS = 48;  // AI tools can still read a finished session for this long
export const MAX_ISSUES = 400;

// ------------------------------------------------------------------ tokens for AI tools

export async function sha256(s: string) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}
export function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return 'nmt_' + btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ------------------------------------------------------------------ issues

const SEV_RANK: Record<string, number> = { critical: 3, warning: 2, info: 1 };

/** Fold this check's findings into the session's issue list. */
export function mergeIssues(existing: any[], found: Finding[], at: string) {
  const issues = (existing || []).map((i) => ({ ...i }));
  const byKey = new Map(issues.map((i) => [i.key, i]));
  const seen = new Set<string>();
  const fresh: any[] = [];
  const cleared: any[] = [];
  for (const f of found) {
    seen.add(f.key);
    const cur = byKey.get(f.key);
    if (cur && !cur.resolved_at) {
      cur.last_seen = at; cur.occurrences = (cur.occurrences || 1) + 1; cur.detail = f.detail; cur.title = f.title;
      if (f.value !== undefined && f.value !== null) { cur.value = f.value; cur.peak = Math.max(Number(cur.peak ?? f.value), Number(f.value)); }
      if ((SEV_RANK[f.severity] || 0) > (SEV_RANK[cur.severity] || 0)) cur.severity = f.severity;
    } else if (cur && cur.resolved_at) {
      // came back: it's flapping
      cur.resolved_at = null; cur.last_seen = at; cur.occurrences = (cur.occurrences || 1) + 1; cur.recurrences = (cur.recurrences || 0) + 1; cur.detail = f.detail;
      fresh.push(cur);
    } else {
      const n = { ...f, first_seen: at, last_seen: at, occurrences: 1, recurrences: 0, resolved_at: null, peak: f.value ?? null, acknowledged: false };
      issues.push(n); byKey.set(f.key, n); fresh.push(n);
    }
  }
  for (const i of issues) if (!i.resolved_at && !seen.has(i.key)) { i.resolved_at = at; cleared.push(i); }
  // Keep the list bounded: drop the oldest resolved info items first.
  issues.sort((a, b) => (a.resolved_at ? 1 : 0) - (b.resolved_at ? 1 : 0) || (SEV_RANK[b.severity] || 0) - (SEV_RANK[a.severity] || 0) || String(b.last_seen).localeCompare(String(a.last_seen)));
  return { issues: issues.slice(0, MAX_ISSUES), fresh, cleared };
}

const compactDevice = (d: any) => ({ id: d.id, name: d.name, state: d.state, cpu: d.cpu_pct, mem: d.mem_pct, retries: d.tx_retries_pct, clients: d.clients, uptime: d.uptime_sec, temp: d.temp_c });

// ------------------------------------------------------------------ one check

/** Run one check for an active session, record a sample and update the session. */
export async function runCheck(db: any, session: any, opts: { notify?: boolean } = {}) {
  const at = new Date().toISOString();
  const connRec = (await db.UnifiConnection.filter({ id: session.connection_id }))[0];
  if (!connRec) throw new Error('The UniFi connection for this session was deleted');
  let snap: any;
  try {
    const conn = await connFromRecord(connRec);
    snap = await collect(conn);
    if (!connRec.site_id && snap.site_id) await db.UnifiConnection.update(connRec.id, { site_id: snap.site_id, site_ref: snap.site_ref });
  } catch (e) {
    const msg = String((e as Error)?.message || e).slice(0, 400);
    const errorCount = (session.error_count || 0) + 1;
    await db.NetworkMonitorSample.create({ session_id: session.id, at, ok: false, error: msg });
    // A console that can't be reached at all is itself the issue.
    const { issues, fresh } = mergeIssues(session.issues, [{ key: 'unreachable', severity: 'critical', category: 'availability', title: 'UniFi console not reachable', detail: msg }], at);
    await db.NetworkMonitorSession.update(session.id, { last_poll_at: at, error_count: errorCount, last_error: msg, issues, ...counts(issues) });
    await db.UnifiConnection.update(connRec.id, { last_checked_at: at, last_status: 'error', last_error: msg });
    if (opts.notify && fresh.length) await notify(db, session, fresh);
    return { ok: false, error: msg };
  }

  const prev = session.latest && session.latest.devices ? session.latest : null;
  const found = detect(snap, prev);
  const { issues, fresh, cleared } = mergeIssues(session.issues, found, at);
  const offline = snap.devices.filter((d: any) => d.state !== 'ONLINE').length;
  await db.NetworkMonitorSample.create({
    session_id: session.id, at, ok: true,
    devices_total: snap.devices.length, devices_offline: offline, clients: snap.clients.total,
    wan_latency_ms: snap.wan?.latency_ms ?? snap.isp?.avg_latency_ms ?? null,
    packet_loss_pct: snap.isp?.packet_loss_pct ?? null,
    open_issues: issues.filter((i) => !i.resolved_at).length,
    new_issues: fresh.map((i) => ({ key: i.key, title: i.title, severity: i.severity })),
    resolved_issues: cleared.map((i) => ({ key: i.key, title: i.title })),
    device_metrics: snap.devices.map(compactDevice),
  });
  await db.NetworkMonitorSession.update(session.id, {
    last_poll_at: at, poll_count: (session.poll_count || 0) + 1, last_error: '',
    latest: snap, ...(session.baseline?.devices ? {} : { baseline: snap }),
    issues, ...counts(issues),
  });
  await db.UnifiConnection.update(connRec.id, { last_checked_at: at, last_status: 'ok', last_error: '', device_count: snap.devices.length, capabilities: snap.capabilities });
  if (opts.notify) await notify(db, session, fresh.filter((i) => i.severity === 'critical'));
  return { ok: true, at, new: fresh.length, cleared: cleared.length, open: issues.filter((i) => !i.resolved_at).length };
}

export const counts = (issues: any[]) => ({
  open_issue_count: issues.filter((i) => !i.resolved_at).length,
  critical_count: issues.filter((i) => !i.resolved_at && i.severity === 'critical').length,
});

async function notify(db: any, session: any, items: any[]) {
  if (!items.length || !session.started_by || !/@/.test(session.started_by)) return;
  await db.Notification.create({
    user_email: session.started_by, type: 'system_alert',
    title: `Network: ${items.length === 1 ? items[0].title : `${items.length} new critical issues`}`,
    message: `${session.title}: ${items.slice(0, 3).map((i) => i.title).join('; ')}`,
    link: `/network-tools?session=${session.id}`, entity_type: 'NetworkMonitorSession', entity_id: session.id, is_read: false,
  }).catch(() => {});
}

// ------------------------------------------------------------------ report

/** Everything an AI (or a person) needs to understand the site and what happened. */
export function buildReport(session: any, conn: any, samples: any[], clientName = '') {
  const latest = session.latest || {};
  const issues = session.issues || [];
  const open = issues.filter((i: any) => !i.resolved_at);
  const ok = samples.filter((s) => s.ok);
  const series = (k: string) => ok.map((s) => s[k]).filter((v) => v !== null && v !== undefined) as number[];
  const stat = (v: number[]) => v.length ? { min: Math.min(...v), max: Math.max(...v), avg: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 } : null;
  // Per-device trend: peak CPU/mem/retries and how often it was offline.
  const trend: Record<string, any> = {};
  for (const s of ok) for (const d of s.device_metrics || []) {
    const t = trend[d.id] ||= { name: d.name, checks: 0, offline_checks: 0, cpu_peak: null, mem_peak: null, retries_peak: null, restarts: 0, _up: null };
    t.checks++;
    if (d.state !== 'ONLINE') t.offline_checks++;
    for (const [k, v] of [['cpu_peak', d.cpu], ['mem_peak', d.mem], ['retries_peak', d.retries]] as const) if (v !== null && v !== undefined) t[k] = Math.max(t[k] ?? v, v);
    if (t._up !== null && d.uptime !== null && d.uptime + 120 < t._up) t.restarts++;
    if (d.uptime !== null) t._up = d.uptime;
  }
  for (const t of Object.values(trend)) delete (t as any)._up;
  return {
    session: {
      id: session.id, title: session.title, status: session.status, client: clientName,
      started_at: session.started_at, ends_at: session.ends_at, ended_at: session.ended_at || null,
      interval_minutes: session.interval_minutes, checks: session.poll_count || 0, failed_checks: session.error_count || 0,
      last_check: session.last_poll_at, allow_actions: !!session.allow_actions && session.status === 'active',
      notes: session.notes || '',
    },
    site: { connection: conn?.name, console: conn?.console_name, site: conn?.site_name || latest.site_ref, capabilities: latest.capabilities },
    summary: {
      open_issues: open.length, critical_open: open.filter((i: any) => i.severity === 'critical').length,
      total_issues_seen: issues.length,
      devices: (latest.devices || []).length, devices_offline: (latest.devices || []).filter((d: any) => d.state !== 'ONLINE').length,
      clients_now: latest.clients?.total ?? null,
      wan_latency_ms: stat(series('wan_latency_ms')), packet_loss_pct: stat(series('packet_loss_pct')), clients: stat(series('clients')),
    },
    open_issues: open,
    resolved_issues: issues.filter((i: any) => i.resolved_at).slice(0, 150),
    device_trends: Object.entries(trend).map(([id, t]) => ({ id, ...t })),
    latest_snapshot: latest,
    timeline: samples.slice(-300).map((s) => ({ at: s.at, ok: s.ok, error: s.error || undefined, offline: s.devices_offline, clients: s.clients, latency: s.wan_latency_ms, loss: s.packet_loss_pct, open: s.open_issues, new: (s.new_issues || []).map((i: any) => i.title), cleared: (s.resolved_issues || []).map((i: any) => i.title) })),
    ai_findings: session.ai_findings || [],
    actions_taken: session.actions_log || [],
  };
}

const fmt = (iso: string) => iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

/** Plain Markdown version, for pasting into any AI chat or a ticket. */
export function reportMarkdown(r: any) {
  const L: string[] = [];
  L.push(`# Network monitoring report: ${r.session.title}`);
  L.push(`Client: ${r.session.client || '—'} · Site: ${r.site.site || '—'} (${r.site.console || r.site.connection || ''})`);
  L.push(`Period: ${fmt(r.session.started_at)} → ${fmt(r.session.ended_at || r.session.last_check || r.session.ends_at)} · ${r.session.checks} checks every ${r.session.interval_minutes} min (${r.session.failed_checks} failed)`);
  L.push('');
  L.push(`## Summary`);
  L.push(`- Devices: ${r.summary.devices} (${r.summary.devices_offline} offline now) · Clients now: ${r.summary.clients_now ?? '—'}`);
  if (r.summary.wan_latency_ms) L.push(`- Internet latency: avg ${r.summary.wan_latency_ms.avg} ms, max ${r.summary.wan_latency_ms.max} ms`);
  if (r.summary.packet_loss_pct) L.push(`- Packet loss: avg ${r.summary.packet_loss_pct.avg}%, max ${r.summary.packet_loss_pct.max}%`);
  L.push(`- Open issues: ${r.summary.open_issues} (${r.summary.critical_open} critical) · Issues seen in total: ${r.summary.total_issues_seen}`);
  const line = (i: any) => `- **[${i.severity}]** ${i.title} — ${i.detail} _(first ${fmt(i.first_seen)}, last ${fmt(i.last_seen)}, seen ${i.occurrences}×${i.recurrences ? `, came back ${i.recurrences}×` : ''}${i.resolved_at ? `, cleared ${fmt(i.resolved_at)}` : ''})_`;
  L.push('', '## Open issues', ...(r.open_issues.length ? r.open_issues.map(line) : ['None.']));
  L.push('', '## Issues that cleared', ...(r.resolved_issues.length ? r.resolved_issues.slice(0, 60).map(line) : ['None.']));
  L.push('', '## Devices', '| Device | Type | State | CPU | Mem | Wi-Fi retries | Clients | Uptime | Firmware |', '|---|---|---|---|---|---|---|---|---|');
  for (const d of r.latest_snapshot.devices || []) {
    L.push(`| ${d.name} (${d.model}) | ${d.type} | ${d.state} | ${d.cpu_pct ?? '—'} | ${d.mem_pct ?? '—'} | ${d.tx_retries_pct ?? '—'} | ${d.clients ?? '—'} | ${d.uptime_sec ? `${Math.round(d.uptime_sec / 3600)} h` : '—'} | ${d.firmware || ''}${d.firmware_update ? ' (update)' : ''} |`);
  }
  const trends = r.device_trends.filter((t: any) => t.offline_checks || t.restarts || (t.cpu_peak ?? 0) >= 80 || (t.retries_peak ?? 0) >= 20);
  if (trends.length) {
    L.push('', '## Device trends over the session');
    for (const t of trends) L.push(`- ${t.name}: offline in ${t.offline_checks}/${t.checks} checks, ${t.restarts} restart(s), peak CPU ${t.cpu_peak ?? '—'}%, peak Wi-Fi retries ${t.retries_peak ?? '—'}%`);
  }
  if (r.latest_snapshot.wan) L.push('', '## Internet (gateway)', '```json', JSON.stringify(r.latest_snapshot.wan), '```');
  if (r.latest_snapshot.clients?.poor?.length) {
    L.push('', '## Wi-Fi clients with poor connections');
    for (const c of r.latest_snapshot.clients.poor) L.push(`- ${c.name} (${c.mac}) signal ${c.signal ?? '?'} dBm, experience ${c.satisfaction ?? '?'}%, ${c.essid || ''} ch ${c.channel ?? '?'}`);
  }
  const events = r.timeline.filter((t: any) => !t.ok || t.new.length || t.cleared.length);
  if (events.length) {
    L.push('', '## Timeline');
    for (const t of events.slice(-80)) L.push(`- ${fmt(t.at)}: ${!t.ok ? `check failed (${t.error})` : [...t.new.map((x: string) => `+ ${x}`), ...t.cleared.map((x: string) => `✓ ${x}`)].join('; ')}`);
  }
  if (r.ai_findings.length) { L.push('', '## AI findings'); for (const f of r.ai_findings) L.push(`- ${fmt(f.at)} (${f.by}): ${f.text}`); }
  if (r.actions_taken.length) { L.push('', '## Actions taken'); for (const a of r.actions_taken) L.push(`- ${fmt(a.at)} ${a.by}: ${a.label}${a.ok ? '' : ` — failed: ${a.error}`}`); }
  return L.join('\n');
}

/** Instructions an AI tool needs to use the session API (shown in the PSA with a copy button). */
export function aiInstructions(baseUrl: string, session: any, token: string) {
  const url = `${baseUrl.replace(/\/$/, '')}/functions/networkAI`;
  return `You are helping diagnose a client's Ubiquiti UniFi network for Netevo IT.
A monitoring session "${session.title}" is collecting checks every ${session.interval_minutes} minutes until ${session.ends_at}.

API: POST ${url}
Headers: Content-Type: application/json, X-Network-Token: ${token}
Body actions:
  {"action":"help"}                                   what's available
  {"action":"report"}                                 full session report (issues, trends, timeline, latest snapshot) as JSON
  {"action":"report","format":"markdown"}             the same as readable Markdown
  {"action":"live"}                                   run a fresh check now and return the snapshot + what it found
  {"action":"device","device_id":"..."}               one device's latest data and its history in this session
  {"action":"get","path":"/api/s/{site}/stat/sta"}    read-only UniFi Network API (paths under /integration/v1/, /api/s/{site}/, /v2/api/site/{site}/)
  {"action":"finding","text":"...","severity":"warning"}   record what you've worked out (shown to the engineer in the PSA)
  {"action":"fix_plan"}                               the guided fix plan, if a technician has started one (steps, status, log)
  {"action":"propose_fix","step":{...}}               suggest a fix step; a technician reviews and approves it in the PSA. Step: {"title","problem","issue_keys":[],"kind":"config|action|manual","change":{...},"action":{...},"instructions","why","risk":"low|medium|high","disruption","verify"} (send fix_plan to see the change format)
${session.allow_actions ? `  {"action":"act","type":"restart_device","device_id":"...","reason":"..."}
  {"action":"act","type":"power_cycle_port","device_id":"...","port_idx":3,"reason":"..."}
  {"action":"act","type":"locate_device","mac":"..."}
  {"action":"act","type":"reconnect_client","mac":"...","reason":"..."}
Fix actions are allowed in this session. Every action is logged with your reason. Restarting a gateway or core switch takes the site offline for a few minutes: explain the impact and only do it if the engineer has agreed.` : 'Fix actions are NOT enabled for this session: recommend changes for the engineer to make instead.'}

Example: curl -s -X POST ${url} -H 'Content-Type: application/json' -H 'X-Network-Token: ${token}' -d '{"action":"report","format":"markdown"}'

Start with "report". Look for root causes (cabling, interference, channel planning, PoE budget, uplink loops, ISP problems, firmware), not just symptoms. Record your conclusions with "finding".`;
}

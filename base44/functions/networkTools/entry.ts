// Network Tools (staff): UniFi connections, live checks, timed monitoring sessions, AI analysis
// and simple fix actions. See shared/unifiApi.ts and shared/networkMonitor.ts.
//
// actions: connections | save_connection | delete_connection | discover | sites | check
//          | sessions | session | start | stop | extend | new_token | poll_now | analyse
//          | report | client_report | act | ack_issue | note
//          | fix_get | fix_create | fix_approve | fix_manual_done | fix_confirm | fix_undo | fix_skip | fix_extend
//          | fix_edit | fix_add | fix_replan | fix_undo_all | fix_finish | fix_backup   (guided fixes, see shared/networkFix.ts)
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { ACTIONS, collect, connFromRecord, deviceAction, detect, discover, encryptSecret, netPut, networkSites, type Conn } from '../../shared/unifiApi.ts';
import { aiInstructions, AI_GRACE_HOURS, buildReport, counts, MAX_HOURS, newToken, reportMarkdown, runCheck, sha256 } from '../../shared/networkMonitor.ts';
import { clientName, publicBase } from '../../shared/campaign.ts';
import { companyFor } from '../../shared/company.ts';
import { AUTO_UNDO_DEFAULT, backupOf, buildStep, CHANGE_DOC, confirmValues, configForAI, ensureSite, planChange, planLog, readConfig, runFixAction, sendUndo, TERMINAL, undoStep } from '../../shared/networkFix.ts';

const STAFF = ['admin', 'manager', 'technician'];
const MANAGERS = ['admin', 'manager'];
const err = (e: unknown) => String((e as any)?.message || e).slice(0, 400);
const clamp = (v: any, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

const publicConn = (c: any) => {
  const { encrypted_api_key, ...rest } = c;
  return { ...rest, has_key: !!encrypted_api_key };
};
const publicSession = (s: any, full = false) => {
  const { ai_token_hash, baseline, latest, ...rest } = s;
  return full ? { ...rest, latest } : { ...rest, device_count: latest?.devices?.length ?? null };
};

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user || !STAFF.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const db = b.asServiceRole.entities;
  const body = await req.json().catch(() => ({}));
  const isManager = MANAGERS.includes(user.role);
  const one = async (entity: string, id: string) => (id ? (await db[entity].filter({ id }))[0] : null) || null;
  const needSession = async () => { const s = await one('NetworkMonitorSession', body.session_id); if (!s) throw new Error('Session not found'); return s; };
  const clientsById = async (ids: string[]) => {
    const out: Record<string, string> = {};
    for (const id of [...new Set(ids.filter(Boolean))]) { const c = await one('Client', id).catch(() => null); if (c) out[id] = clientName(c); }
    return out;
  };

  // Ad-hoc connection details (before saving) or a saved connection.
  const connFor = async (): Promise<{ conn: Conn; rec: any | null }> => {
    if (body.connection_id && !body.api_key) {
      const rec = await one('UnifiConnection', body.connection_id);
      if (!rec) throw new Error('Connection not found');
      const conn = await connFromRecord(rec);
      if (body.console_id) conn.console_id = body.console_id;
      if (body.base_url) conn.base_url = body.base_url;
      return { conn, rec };
    }
    if (!body.api_key) throw new Error('Enter an API key');
    return { conn: { mode: body.mode === 'local' ? 'local' : 'site_manager', api_key: String(body.api_key).trim(), base_url: body.base_url, console_id: body.console_id, site_id: body.site_id, site_ref: body.site_ref, ca_pem: body.ca_pem }, rec: null };
  };

  // Engineer-facing AI analysis of a session; saved on the session.
  const analyse = async (s: any) => {
    const conn = await one('UnifiConnection', s.connection_id);
    const samples = (await db.NetworkMonitorSample.filter({ session_id: s.id }, '-at', 2000)).reverse();
    const names = await clientsById([s.client_id]);
    const r = buildReport(s, conn, samples, names[s.client_id] || '');
    const ports = (r.latest_snapshot.devices || []).flatMap((d: any) => (d.ports || []).filter((p: any) => (p.rx_errors || p.tx_errors) || (p.up && p.speed && p.speed <= 100)).map((p: any) => ({ device: d.name, ...p })));
    const prompt = `You are a senior network engineer reviewing monitoring data from a client's Ubiquiti UniFi network for an IT support company (UK).
Work out the most likely root causes of the problems seen, with evidence from the data, and the practical steps to fix them, in priority order.
Say plainly when the data is not enough and what to check next (on site or in the UniFi console). Be concise and specific: name devices, ports, channels.

${reportMarkdown(r)}

Ports with errors or slow links:
${JSON.stringify(ports).slice(0, 8000)}

Open issues (JSON):
${JSON.stringify(r.open_issues).slice(0, 12000)}`;
    const schema = {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'Two or three sentences: overall health and the main problem' },
        health: { type: 'string', enum: ['good', 'fair', 'poor', 'critical'] },
        root_causes: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, explanation: { type: 'string' }, evidence: { type: 'string' }, confidence: { type: 'string', enum: ['high', 'medium', 'low'] } }, required: ['title', 'explanation'] } },
        actions: { type: 'array', items: { type: 'object', properties: { step: { type: 'string' }, priority: { type: 'string', enum: ['now', 'soon', 'later'] }, impact: { type: 'string', description: 'Disruption to users while doing it' }, where: { type: 'string', description: 'Remote or on site' } }, required: ['step', 'priority'] } },
        further_checks: { type: 'array', items: { type: 'string' } },
      },
      required: ['summary', 'health', 'root_causes', 'actions'],
    };
    const out: any = await b.asServiceRole.integrations.Core.InvokeLLM({ prompt, response_json_schema: schema });
    const analysis = { ...out, at: new Date().toISOString(), by: user.email, checks: r.session.checks };
    await db.NetworkMonitorSession.update(s.id, { ai_analysis: analysis });
    return analysis;
  };


  // ---------------------------------------------------------------- guided fixes
  const who = user.full_name || user.email;
  const needPlan = async () => {
    const p = await one('NetworkFixPlan', body.plan_id);
    if (!p) throw new Error('Fix plan not found');
    return p;
  };
  const planFor = async (stepId: string) => {
    const plans = await db.NetworkFixPlan.filter({ status: 'active' }, '-created_date', 50);
    const p = body.plan_id ? await needPlan() : plans.find((x: any) => (x.steps || []).some((s: any) => s.id === stepId));
    if (!p) throw new Error('Fix plan not found');
    const step = (p.steps || []).find((s: any) => s.id === stepId);
    if (!step) throw new Error('Step not found');
    return { plan: p, step };
  };
  const liveConn = async (plan: any) => {
    const rec = await one('UnifiConnection', plan.connection_id);
    if (!rec) throw new Error('The UniFi connection has been deleted');
    return await ensureSite(await connFromRecord(rec));
  };
  const saveStep = (plan: any, stepId: string, patch: any, logText?: string) => db.NetworkFixPlan.update(plan.id, {
    steps: plan.steps.map((s: any) => (s.id === stepId ? { ...s, ...patch } : s)),
    ...(logText ? { log: planLog(plan, who, logText, plan.steps.find((s: any) => s.id === stepId)) } : {}),
  });
  const sessionLog = async (sessionId: string, label: string, reason = '', ok = true, error = '') => {
    const s = await one('NetworkMonitorSession', sessionId);
    if (s) await db.NetworkMonitorSession.update(s.id, { actions_log: [...(s.actions_log || []), { at: new Date().toISOString(), by: user.email, type: 'fix', label, reason, ok, error }].slice(-200) });
  };
  /** AI: ordered, one-problem-per-step plan from the analysis, open issues and live config. */
  const proposeSteps = async (s: any, cfg: any, done: any[], presence: any) => {
    const analysis = s.ai_analysis || await analyse(s);
    const open = (s.issues || []).filter((i: any) => !i.resolved_at).map((i: any) => ({ key: i.key, severity: i.severity, title: i.title, detail: i.detail, device: i.device_name, occurrences: i.occurrences, recurrences: i.recurrences }));
    const prompt = `You are a senior network engineer planning how to fix problems on a client's Ubiquiti UniFi network, for Netevo IT (UK).
A technician is present (${presence?.where === 'on_site' ? 'on site' : `remote, with ${presence?.contact || 'someone'} on site`}) and will approve each step, watch it, and confirm the problem has cleared before the next one. Before each settings change the old values are saved and the change is undone automatically if the technician doesn't confirm it.

Make an ordered list of steps:
- ONE problem per step, so each can be checked on its own. Start with the lowest-risk, least disruptive fixes; leave restarts, firmware updates and anything on the gateway until later.
- Only propose changes the evidence supports. Do not change things that are working. Don't repeat steps already done (listed below).
- For Wi-Fi: on 2.4 GHz use 20 MHz and non-overlapping channels 1, 6, 11, spreading neighbouring APs apart; lowering 2.4 GHz power or a minimum data rate can help retries; be conservative with min_rssi.
- Never change network names, passwords, VLANs, firewall, routing or WAN settings. Physical work (cables, moving equipment, the ISP router) is a "manual" step with clear instructions.
- issue_keys: the keys of the open issues (below) the step should clear. verify: what will show it worked and how long to watch.
- risk: low/medium/high. disruption: what users notice (e.g. "Wi-Fi on AP5 drops for about 30 seconds").

${CHANGE_DOC}

Steps already done or decided: ${JSON.stringify(done.map((x: any) => ({ n: x.n, title: x.title, status: x.status, note: x.note }))).slice(0, 4000)}

Engineer's AI analysis: ${JSON.stringify(analysis).slice(0, 10000)}

Open issues: ${JSON.stringify(open).slice(0, 10000)}

Current configuration: ${JSON.stringify(configForAI(cfg)).slice(0, 30000)}`;
    const obj = { type: 'object', additionalProperties: true };
    const schema = {
      type: 'object',
      properties: {
        notes: { type: 'string', description: 'Short note to the technician about the plan as a whole' },
        steps: { type: 'array', items: { type: 'object', properties: {
          title: { type: 'string' }, problem: { type: 'string' }, issue_keys: { type: 'array', items: { type: 'string' } },
          kind: { type: 'string', enum: ['config', 'action', 'manual'] },
          change: { type: 'object', properties: { target: { type: 'string', enum: ['device', 'wlan'] }, device: { type: 'string' }, radios: { type: 'array', items: obj }, ports: { type: 'array', items: obj }, wlan: { type: 'string' }, set: obj } },
          action: { type: 'object', properties: { type: { type: 'string' }, device: { type: 'string' }, port_idx: { type: 'number' }, mac: { type: 'string' } } },
          instructions: { type: 'string' }, why: { type: 'string' }, risk: { type: 'string', enum: ['low', 'medium', 'high'] }, disruption: { type: 'string' }, verify: { type: 'string' },
        }, required: ['title', 'problem', 'kind', 'why', 'risk', 'verify'] } },
      },
      required: ['steps'],
    };
    const out: any = await b.asServiceRole.integrations.Core.InvokeLLM({ prompt, response_json_schema: schema });
    return { notes: String(out?.notes || '').slice(0, 2000), raw: (out?.steps || []).slice(0, 15) };
  };

  try {
    switch (body.action) {
      // ---------------------------------------------------------- connections
      case 'connections': {
        const rows = await db.UnifiConnection.list('name', 500);
        const names = await clientsById(rows.map((r: any) => r.client_id));
        const active = await db.NetworkMonitorSession.filter({ status: 'active' }, '-started_at', 200);
        return Response.json({
          connections: rows.map((r: any) => ({ ...publicConn(r), client_name: names[r.client_id] || '', active_session_id: active.find((s: any) => s.connection_id === r.id)?.id || null })),
          actions: ACTIONS,
          can_manage: isManager,
        });
      }
      case 'discover': {
        const { conn } = await connFor();
        return Response.json(await discover(conn));
      }
      case 'sites': {
        const { conn } = await connFor();
        return Response.json({ sites: await networkSites(conn) });
      }
      case 'save_connection': {
        if (!isManager) return Response.json({ error: 'Only admins and managers can change connections' }, { status: 403 });
        const c = body.connection || {};
        if (!String(c.name || '').trim()) throw new Error('Give the connection a name');
        const mode = c.mode === 'local' ? 'local' : 'site_manager';
        if (mode === 'local' && !String(c.base_url || '').trim()) throw new Error('Enter the console address');
        if (mode === 'site_manager' && !c.console_id) throw new Error('Choose the console');
        const data: any = {
          name: String(c.name).trim().slice(0, 120), client_id: c.client_id || null, mode,
          base_url: mode === 'local' ? String(c.base_url).trim() : '', console_id: mode === 'site_manager' ? c.console_id : '',
          console_name: c.console_name || '', site_id: c.site_id || '', site_ref: c.site_ref || 'default', site_name: c.site_name || '',
          ca_pem: mode === 'local' ? String(c.ca_pem || '').trim() : '', notes: String(c.notes || '').slice(0, 2000),
        };
        if (c.api_key) { data.encrypted_api_key = await encryptSecret(String(c.api_key).trim()); data.api_key_hint = String(c.api_key).trim().slice(-4); }
        const existing = c.id ? await one('UnifiConnection', c.id) : null;
        if (!existing && !data.encrypted_api_key) throw new Error('Enter the API key');
        const rec = existing ? await db.UnifiConnection.update(existing.id, data) : await db.UnifiConnection.create(data);
        return Response.json({ connection: publicConn(rec) });
      }
      case 'delete_connection': {
        if (!isManager) return Response.json({ error: 'Only admins and managers can delete connections' }, { status: 403 });
        const active = await db.NetworkMonitorSession.filter({ connection_id: body.connection_id, status: 'active' });
        if (active.length) throw new Error('Stop the running monitoring session first');
        await db.UnifiConnection.delete(body.connection_id);
        return Response.json({ ok: true });
      }

      // ---------------------------------------------------------- live check (no session)
      case 'check': {
        const { conn, rec } = await connFor();
        const snap = await collect(conn);
        const findings = detect(snap, null);
        if (rec) await db.UnifiConnection.update(rec.id, { last_checked_at: snap.at, last_status: 'ok', last_error: '', device_count: snap.devices.length, capabilities: snap.capabilities, ...(rec.site_id ? {} : { site_id: snap.site_id, site_ref: snap.site_ref }) });
        return Response.json({ snapshot: snap, findings });
      }

      // ---------------------------------------------------------- sessions
      case 'sessions': {
        const rows = await db.NetworkMonitorSession.list('-started_at', clamp(body.limit, 1, 200, 60));
        const conns = await db.UnifiConnection.list('name', 500);
        const names = await clientsById(rows.map((r: any) => r.client_id));
        return Response.json({ sessions: rows.map((s: any) => ({ ...publicSession(s), connection_name: conns.find((c: any) => c.id === s.connection_id)?.name || '(deleted)', client_name: names[s.client_id] || '' })) });
      }
      case 'session': {
        const s = await needSession();
        const conn = await one('UnifiConnection', s.connection_id);
        const samples = (await db.NetworkMonitorSample.filter({ session_id: s.id }, '-at', 2000)).reverse();
        const names = await clientsById([s.client_id]);
        return Response.json({
          session: { ...publicSession(s, true), connection_name: conn?.name || '(deleted)', client_name: names[s.client_id] || '' },
          samples: samples.map((x: any) => ({ at: x.at, ok: x.ok, error: x.error, offline: x.devices_offline, devices: x.devices_total, clients: x.clients, latency: x.wan_latency_ms, loss: x.packet_loss_pct, open: x.open_issues, new: x.new_issues, cleared: x.resolved_issues, metrics: x.device_metrics })),
          ai_url: `${publicBase()}/functions/networkAI`,
          actions: ACTIONS,
        });
      }
      case 'start': {
        const conn = await one('UnifiConnection', body.connection_id);
        if (!conn) throw new Error('Choose a connection');
        const running = await db.NetworkMonitorSession.filter({ connection_id: conn.id, status: 'active' });
        if (running.length) throw new Error('A session is already running for this site');
        const hours = clamp(body.hours, 0.25, MAX_HOURS, 24);
        const now = new Date();
        const ends = new Date(now.getTime() + hours * 3600e3);
        const token = newToken();
        const s = await db.NetworkMonitorSession.create({
          connection_id: conn.id, client_id: conn.client_id || null, ticket_id: body.ticket_id || null,
          title: String(body.title || `${conn.name} — ${now.toLocaleDateString('en-GB', { timeZone: 'Europe/London' })}`).slice(0, 160),
          status: 'active', started_at: now.toISOString(), ends_at: ends.toISOString(),
          interval_minutes: clamp(body.interval_minutes, 1, 60, 5), started_by: user.email,
          allow_actions: !!body.allow_actions,
          ai_token_hash: await sha256(token), ai_token_hint: token.slice(-4),
          ai_access_until: new Date(ends.getTime() + AI_GRACE_HOURS * 3600e3).toISOString(),
          poll_count: 0, error_count: 0, issues: [], open_issue_count: 0, critical_count: 0,
          ai_findings: [], actions_log: [], notes: String(body.notes || '').slice(0, 4000),
        });
        // First check straight away so there's something to see.
        const first = await runCheck(db, s).catch((e) => ({ ok: false, error: err(e) }));
        return Response.json({ session: publicSession(s), first_check: first, ai_token: token, ai_instructions: aiInstructions(publicBase(), s, token) });
      }
      case 'stop': {
        const s = await needSession();
        if (s.status !== 'active') return Response.json({ ok: true });
        const now = new Date();
        await db.NetworkMonitorSession.update(s.id, { status: 'stopped', ended_at: now.toISOString(), ai_access_until: new Date(now.getTime() + AI_GRACE_HOURS * 3600e3).toISOString() });
        return Response.json({ ok: true });
      }
      case 'extend': {
        const s = await needSession();
        if (s.status !== 'active') throw new Error('Only a running session can be extended');
        const ends = new Date(Math.min(new Date(s.started_at).getTime() + MAX_HOURS * 3600e3, new Date(s.ends_at).getTime() + clamp(body.hours, 0.25, MAX_HOURS, 4) * 3600e3));
        const patch: any = { ends_at: ends.toISOString(), ai_access_until: new Date(ends.getTime() + AI_GRACE_HOURS * 3600e3).toISOString() };
        if (body.interval_minutes) patch.interval_minutes = clamp(body.interval_minutes, 1, 60, s.interval_minutes);
        if (typeof body.allow_actions === 'boolean') patch.allow_actions = body.allow_actions;
        await db.NetworkMonitorSession.update(s.id, patch);
        return Response.json({ ok: true, ends_at: patch.ends_at });
      }
      case 'new_token': {
        const s = await needSession();
        const token = newToken();
        const until = s.status === 'active' ? new Date(new Date(s.ends_at).getTime() + AI_GRACE_HOURS * 3600e3) : new Date(Date.now() + AI_GRACE_HOURS * 3600e3);
        await db.NetworkMonitorSession.update(s.id, { ai_token_hash: await sha256(token), ai_token_hint: token.slice(-4), ai_access_until: until.toISOString() });
        return Response.json({ ai_token: token, ai_instructions: aiInstructions(publicBase(), { ...s, ...{ ends_at: s.ends_at } }, token), ai_access_until: until.toISOString() });
      }
      case 'revoke_token': {
        const s = await needSession();
        await db.NetworkMonitorSession.update(s.id, { ai_token_hash: '', ai_token_hint: '', ai_access_until: null });
        return Response.json({ ok: true });
      }
      case 'poll_now': {
        const s = await needSession();
        if (s.status !== 'active') throw new Error('Session has finished');
        return Response.json(await runCheck(db, s));
      }
      case 'report': {
        const s = await needSession();
        const conn = await one('UnifiConnection', s.connection_id);
        const samples = (await db.NetworkMonitorSample.filter({ session_id: s.id }, '-at', 2000)).reverse();
        const names = await clientsById([s.client_id]);
        const r = buildReport(s, conn, samples, names[s.client_id] || '');
        return Response.json(body.format === 'json' ? r : { markdown: reportMarkdown(r) });
      }
      case 'analyse': {
        const s = await needSession();
        return Response.json({ analysis: await analyse(s) });
      }
      case 'client_report': {
        // A plain-English report for the client, from the monitoring data and the AI analysis,
        // saved as a draft in the client's Documents to check, print or email.
        let s = await needSession();
        const conn = await one('UnifiConnection', s.connection_id);
        const clientId = s.client_id || body.client_id || null;
        const client = clientId ? await one('Client', clientId) : null;
        if (!client) throw new Error('Choose which client this site belongs to');
        if (!s.client_id) {
          s = await db.NetworkMonitorSession.update(s.id, { client_id: client.id });
          if (conn && !conn.client_id && body.link_connection !== false) await db.UnifiConnection.update(conn.id, { client_id: client.id });
        }
        const analysis = !s.ai_analysis || body.refresh_analysis ? await analyse(s) : s.ai_analysis;
        const samples = (await db.NetworkMonitorSample.filter({ session_id: s.id }, '-at', 2000)).reverse();
        const name = clientName(client);
        const r = buildReport(s, conn, samples, name);
        const co = await companyFor(b, null);
        const london = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', ...o });
        const end = s.ended_at || s.last_poll_at || s.ends_at;
        const period = `${london(s.started_at, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} to ${london(end, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
        const hours = Math.max(0, Math.round((new Date(end).getTime() - new Date(s.started_at).getTime()) / 3600e3));
        const okChecks = samples.filter((x: any) => x.ok).length;
        const reach = samples.length ? Math.round((okChecks / samples.length) * 1000) / 10 : null;
        const sm = r.summary;
        const stats = [
          { label: 'Time monitored', value: hours >= 48 ? `${Math.round(hours / 24)} days` : `${hours} hours` },
          { label: 'Health checks', value: String(r.session.checks) },
          { label: 'Network devices', value: String(sm.devices) },
          sm.clients ? { label: 'Devices connected (peak)', value: String(sm.clients.max) } : null,
          sm.wan_latency_ms ? { label: 'Internet response (avg)', value: `${Math.round(sm.wan_latency_ms.avg)} ms` } : null,
          sm.packet_loss_pct ? { label: 'Internet packet loss (avg)', value: `${sm.packet_loss_pct.avg}%` } : null,
          reach !== null ? { label: 'Network reachable', value: `${reach}% of checks` } : null,
          { label: 'Items needing attention', value: String(sm.open_issues) },
        ].filter(Boolean);
        const fixPlans = await db.NetworkFixPlan.filter({ connection_id: s.connection_id }, '-created_date', 5).catch(() => []);
        const fixes = fixPlans.filter((p: any) => p.session_id === s.id || (new Date(p.created_date).getTime() >= new Date(s.started_at).getTime() - 864e5))
          .flatMap((p: any) => (p.steps || []).filter((x: any) => x.status !== 'proposed').map((x: any) => ({ step: x.title, outcome: x.status, when: x.confirmed_at || x.rolled_back_at || x.applied_at, note: x.confirm_note || x.undo_reason || x.note || '' })));
        const prompt = `You are writing a short network health report for a client of ${co.company_name || 'an IT support company'} (UK). The reader runs or manages the business and is NOT technical.
Use plain UK English. Avoid jargon; where a technical term is unavoidable (Wi-Fi channel, double NAT), explain it in a few words. Explain what each problem means for staff day to day (slow Wi-Fi, dropped video calls, etc.).
Be honest and calm: do not exaggerate, do not invent problems or figures that are not in the data, and say what is working well. Do not mention MAC addresses, IP addresses, port numbers or internal IDs. Refer to devices by a friendly description (for example "the Wi-Fi point in AP5" is fine, keep device names as given).
Recommendations should say what ${co.company_name || 'we'} will do or recommend, whether it needs a visit or can be done remotely, and whether it causes any disruption. Keep priorities consistent: use "urgent" only for something that is hurting the business now or is a security risk, and make the rating, priorities and next steps agree with each other. Write as "we" for ${co.company_name || 'the IT company'} and "you" for the client.

Client: ${name}
Monitoring period: ${period}

Engineer's AI analysis (technical, for your reference):
${JSON.stringify(analysis).slice(0, 12000)}

Monitoring data:
${reportMarkdown(r).slice(0, 20000)}
${fixes.length ? `\nFixes our technician has carried out (cleared = fixed and confirmed, kept = change kept but problem not fully gone, rolled_back = tried and undone, skipped/failed = not done). Report these in the findings and next steps; don't recommend again what is already fixed:\n${JSON.stringify(fixes).slice(0, 6000)}` : ''}`;
        const schema = {
          type: 'object',
          properties: {
            health: { type: 'string', enum: ['good', 'fair', 'poor', 'critical'] },
            health_label: { type: 'string', description: 'One or two words, e.g. "Good", "Needs attention", "Poor"' },
            health_note: { type: 'string', description: 'One sentence explaining the rating' },
            summary: { type: 'string', description: 'Two short paragraphs: why we monitored, what we found overall' },
            working_well: { type: 'array', items: { type: 'string' }, description: 'Short points about what is working well' },
            findings: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, detail: { type: 'string', description: 'What we saw and what it means for staff' }, severity: { type: 'string', enum: ['high', 'medium', 'low'] } }, required: ['title', 'detail', 'severity'] } },
            recommendations: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, detail: { type: 'string', description: 'What will be done, remote or on site, any disruption' }, priority: { type: 'string', enum: ['urgent', 'recommended', 'optional'] } }, required: ['title', 'detail', 'priority'] } },
            next_steps: { type: 'string', description: 'One short paragraph on what happens next' },
          },
          required: ['health', 'health_label', 'health_note', 'summary', 'findings', 'recommendations', 'next_steps'],
        };
        const out: any = await b.asServiceRole.integrations.Core.InvokeLLM({ prompt, response_json_schema: schema });
        const sevTag: Record<string, string> = { high: 'High', medium: 'Medium', low: 'Low' };
        const priTag: Record<string, string> = { urgent: 'Urgent', recommended: 'Recommended', optional: 'Optional' };
        const content = {
          title: 'Network Health Report',
          subtitle: `${name}${conn?.site_name && !/default/i.test(conn.site_name) ? ` - ${conn.site_name}` : ''}`,
          period_label: period,
          rating: { level: out.health, label: out.health_label, note: out.health_note },
          summary: out.summary,
          stats,
          sections: [
            (out.working_well || []).length ? { heading: 'What is working well', text: '', items: out.working_well.map((w: string) => ({ title: w, detail: '', tag: '' })) } : null,
            { heading: 'What we found', text: (out.findings || []).length ? '' : 'We did not find any problems that need attention.', items: (out.findings || []).map((f: any) => ({ title: f.title, detail: f.detail, tag: sevTag[f.severity] || '' })) },
            { heading: 'Our recommendations', text: '', items: (out.recommendations || []).map((x: any) => ({ title: x.title, detail: x.detail, tag: priTag[x.priority] || '' })) },
            { heading: 'Next steps', text: out.next_steps, items: [] },
          ].filter(Boolean),
          closing: `If you have any questions about this report, please get in touch.\n${co.company_name || ''}`.trim(),
        };
        const doc = await db.ClientDocument.create({
          client_id: client.id, client_name: name, title: `Network Health Report - ${london(s.started_at, { day: 'numeric', month: 'short', year: 'numeric' })}`,
          doc_type: 'network_report', status: 'draft', source_entity_type: 'NetworkMonitorSession', source_entity_id: s.id,
          content, recipients: client.email || '', created_by: user.full_name || user.email,
        });
        return Response.json({ document: doc });
      }
      // ---------------------------------------------------------- guided fixes
      case 'fix_get': {
        const plans = await db.NetworkFixPlan.filter({ session_id: body.session_id }, '-created_date', 20);
        const active = await db.NetworkFixPlan.filter({ connection_id: body.connection_id || '__', status: 'active' });
        return Response.json({ plan: plans[0] || null, older: plans.slice(1).map((p: any) => ({ id: p.id, status: p.status, created_date: p.created_date })), other_active: active.find((p: any) => p.session_id !== body.session_id)?.session_id || null, auto_undo_default: AUTO_UNDO_DEFAULT, change_doc: CHANGE_DOC });
      }
      case 'fix_create': {
        const s = await needSession();
        if (s.status !== 'active') throw new Error('Monitoring has finished for this session. Start a fix session so each change can be watched.');
        const pr = body.presence || {};
        if (pr.confirm !== true) throw new Error('Confirm a technician is present and will watch each change');
        if (!['on_site', 'remote'].includes(pr.where)) throw new Error('Say whether the technician is on site or remote');
        if (pr.where === 'remote' && !String(pr.contact || '').trim()) throw new Error('Name the person on site the technician is working with');
        const running = await db.NetworkFixPlan.filter({ connection_id: s.connection_id, status: 'active' });
        if (running.length) throw new Error('A fix plan is already open for this site. Finish it first.');
        const c = await liveConn(s);
        let cfg: any;
        try { cfg = await readConfig(c); } catch (e) { throw new Error(`Couldn't read the site's settings, so nothing will be changed: ${err(e)}`); }
        // Full backup first, before planning anything.
        const backup = backupOf(cfg);
        const conn = await one('UnifiConnection', s.connection_id);
        const fname = `network-backup-${String(conn?.name || 'site').replace(/[^A-Za-z0-9]+/g, '-')}-${cfg.at.slice(0, 16).replace(/[:T]/g, '-')}.json`;
        const up = await b.asServiceRole.integrations.Core.UploadPrivateFile({ file: new File([JSON.stringify(backup, null, 1)], fname, { type: 'application/json' }) });
        if (!up?.file_uri) throw new Error('Could not store the configuration backup, so nothing will be changed');
        if (body.refresh_analysis || !s.ai_analysis) s.ai_analysis = await analyse(s);
        const presence = { where: pr.where, contact: String(pr.contact || '').slice(0, 120), confirmed_by: user.email, confirmed_at: new Date().toISOString() };
        const { notes, raw } = await proposeSteps(s, cfg, [], presence);
        const steps = raw.map((x: any, i: number) => buildStep(cfg, x, i + 1));
        const counts = { devices: cfg.devices.length, wlans: cfg.wlans.length, networks: cfg.networks?.length ?? null, firewall_rules: cfg.firewallrules?.length ?? null, routes: cfg.routing?.length ?? null };
        const now = new Date().toISOString();
        const plan = await db.NetworkFixPlan.create({
          session_id: s.id, connection_id: s.connection_id, client_id: s.client_id || null, title: `Fixes: ${s.title}`.slice(0, 160), status: 'active',
          technician: user.email, technician_name: who, presence, auto_undo_minutes: clamp(body.auto_undo_minutes, 2, 60, AUTO_UNDO_DEFAULT),
          backup_file_uri: up.file_uri, backup_at: cfg.at, backup_counts: counts, steps, plan_notes: notes, created_by: user.email,
          log: [
            { at: cfg.at, by: who, step: null, text: `Full configuration backup saved (${counts.devices} devices, ${counts.wlans} Wi-Fi networks; passwords left out).` },
            { at: now, by: who, step: null, text: `Plan made with ${steps.length} steps. Technician ${presence.where === 'on_site' ? 'on site' : `remote with ${presence.contact} on site`}.` },
          ],
        });
        await sessionLog(s.id, `Fix plan started (${steps.length} steps)`, `Technician ${who} ${presence.where === 'on_site' ? 'on site' : 'remote'}`);
        return Response.json({ plan });
      }
      case 'fix_approve': {
        const { plan, step } = await planFor(body.step_id);
        if (plan.status !== 'active') throw new Error('This fix plan is closed');
        const s = await one('NetworkMonitorSession', plan.session_id);
        if (!s || s.status !== 'active') throw new Error('Monitoring has stopped, so the change could not be watched. Extend the session first.');
        if (step.status !== 'proposed') throw new Error(`Step is ${step.status}`);
        const earlier = plan.steps.filter((x: any) => x.n < step.n && !TERMINAL.includes(x.status));
        if (earlier.length) throw new Error(`Finish step ${earlier[0].n} first: each problem is cleared before the next`);
        const busy = plan.steps.find((x: any) => ['verifying', 'in_progress', 'applying'].includes(x.status));
        if (busy) throw new Error(`Step ${busy.n} is still being checked`);
        const now = new Date();
        const approved = { approved_by: user.email, approved_by_name: who, approved_at: now.toISOString(), approve_note: String(body.note || '').slice(0, 500) };
        if (step.kind === 'manual') {
          const p = await saveStep(plan, step.id, { ...approved, status: 'in_progress', started_at: now.toISOString() }, `Approved; technician doing: ${step.title}`);
          return Response.json({ plan: p });
        }
        const c = await liveConn(plan);
        const cfg = await readConfig(c);
        if (step.kind === 'action') {
          let ok = true, error = '';
          try { await runFixAction(c, step.action); } catch (e) { ok = false; error = err(e); }
          await sessionLog(plan.session_id, `Fix step ${step.n}: ${step.action.label}`, step.title, ok, error);
          const p = await saveStep(plan, step.id, ok ? { ...approved, status: 'verifying', applied_at: now.toISOString() } : { ...approved, status: 'failed', error }, ok ? `Approved and done: ${step.action.label}` : `Failed: ${step.action.label}: ${error}`);
          return Response.json({ plan: p });
        }
        // Settings change: work it out against the live config, save what it replaces, then send it.
        let pc: any;
        try { pc = planChange(cfg, step.change); } catch (e) { throw new Error(`Can't apply this step any more: ${err(e)}. Edit or skip it.`); }
        if (!pc.diff.length) {
          const p = await saveStep(plan, step.id, { ...approved, status: 'skipped', note: 'Already set; nothing changed.' }, `Nothing to change for ${step.title}: already set`);
          return Response.json({ plan: p });
        }
        const backup = { path: pc.path, undo: pc.undo, body: pc.body, diff: pc.diff, taken_at: cfg.at };
        let p = await saveStep(plan, step.id, { ...approved, status: 'applying', backup, diff: pc.diff }, `Approved. Saved current values of ${pc.label}: ${pc.diff.map((d: any) => `${d.field} ${JSON.stringify(d.from)}`).join(', ')}`);
        try {
          await netPut(c, `/api/s/${encodeURIComponent(c.site_ref || 'default')}/${pc.path}`, pc.body);
        } catch (e) {
          const error = err(e);
          // Make sure nothing half-applied is left behind.
          await sendUndo(c, pc.path, pc.undo).catch(() => {});
          p = await saveStep(p, step.id, { status: 'failed', error }, `Change refused by the console: ${error}. Old values re-sent to be safe.`);
          await sessionLog(plan.session_id, `Fix step ${step.n} failed: ${pc.label}`, step.title, false, error);
          return Response.json({ plan: p });
        }
        const conf = await confirmValues(c, pc.path, pc.body).catch((e) => ({ ok: false, mismatches: [err(e)] }));
        const revert_at = new Date(Date.now() + (Number(plan.auto_undo_minutes) || AUTO_UNDO_DEFAULT) * 60e3).toISOString();
        p = await saveStep(p, step.id, { status: 'verifying', applied_at: new Date().toISOString(), revert_at, applied_confirmed: conf.ok, applied_mismatches: conf.mismatches },
          `Applied to ${pc.label}: ${pc.diff.map((d: any) => `${d.field} ${JSON.stringify(d.from)} -> ${JSON.stringify(d.to)}`).join(', ')}.${conf.ok ? ' Console confirms the new values.' : ` Console shows different values: ${conf.mismatches.join('; ')}`} Undoes itself at ${revert_at.slice(11, 16)} UTC unless confirmed.`);
        await sessionLog(plan.session_id, `Fix step ${step.n}: changed ${pc.label}`, `${step.title} (approved by ${who})`);
        return Response.json({ plan: p });
      }
      case 'fix_manual_done': {
        const { plan, step } = await planFor(body.step_id);
        if (step.status !== 'in_progress') throw new Error(`Step is ${step.status}`);
        const p = await saveStep(plan, step.id, { status: 'verifying', applied_at: new Date().toISOString(), done_note: String(body.note || '').slice(0, 1000) }, `Technician finished: ${step.title}${body.note ? `. ${body.note}` : ''}`);
        return Response.json({ plan: p });
      }
      case 'fix_confirm': {
        const { plan, step } = await planFor(body.step_id);
        if (step.status !== 'verifying') throw new Error(`Step is ${step.status}`);
        const outcome = body.outcome === 'kept' ? 'kept' : 'cleared';
        const note = String(body.note || '').trim().slice(0, 1000);
        if (outcome === 'kept' && !note) throw new Error('Say why the change is being kept although the problem has not cleared');
        const open = (await one('NetworkMonitorSession', plan.session_id))?.issues?.filter((i: any) => !i.resolved_at && (step.issue_keys || []).includes(i.key)).map((i: any) => i.title) || [];
        const p = await saveStep(plan, step.id, { status: outcome, revert_at: null, confirmed_by: user.email, confirmed_by_name: who, confirmed_at: new Date().toISOString(), confirm_note: note, issues_open_at_confirm: open },
          outcome === 'cleared' ? `Confirmed cleared: ${step.title}${note ? `. ${note}` : ''}${open.length ? ` (monitor still shows: ${open.join('; ')})` : ''}` : `Kept without clearing: ${step.title}. ${note}`);
        await sessionLog(plan.session_id, `Fix step ${step.n} ${outcome}`, note || step.title);
        return Response.json({ plan: p });
      }
      case 'fix_undo': {
        const { plan, step } = await planFor(body.step_id);
        const c = await liveConn(plan);
        const p = await undoStep(db, c, plan, step.id, who, String(body.reason || 'Undone by technician').slice(0, 500));
        await sessionLog(plan.session_id, `Fix step ${step.n} undone`, String(body.reason || ''));
        return Response.json({ plan: p });
      }
      case 'fix_skip': {
        const { plan, step } = await planFor(body.step_id);
        if (!['proposed', 'in_progress'].includes(step.status)) throw new Error(`Step is ${step.status}`);
        const p = await saveStep(plan, step.id, { status: 'skipped', note: String(body.reason || '').slice(0, 500), skipped_by: user.email }, `Skipped: ${step.title}${body.reason ? `. ${body.reason}` : ''}`);
        return Response.json({ plan: p });
      }
      case 'fix_extend': {
        const { plan, step } = await planFor(body.step_id);
        if (step.status !== 'verifying' || !step.revert_at) throw new Error('No undo timer running on this step');
        const revert_at = new Date(Math.max(Date.now(), new Date(step.revert_at).getTime()) + clamp(body.minutes, 1, 120, 10) * 60e3).toISOString();
        const p = await saveStep(plan, step.id, { revert_at }, `Undo timer extended to ${revert_at.slice(11, 16)} UTC`);
        return Response.json({ plan: p });
      }
      case 'fix_edit': {
        const { plan, step } = await planFor(body.step_id);
        if (step.status !== 'proposed') throw new Error('Only a step that has not started can be changed');
        const cfg = await readConfig(await liveConn(plan));
        const raw = { ...step, ...(body.step || {}), proposed_by: `${step.proposed_by}, edited by ${who}` };
        const built = buildStep(cfg, raw, step.n);
        const p = await saveStep(plan, step.id, { ...built, id: step.id }, `Step edited: ${built.title}${built.note ? ` (${built.note})` : ''}`);
        return Response.json({ plan: p });
      }
      case 'fix_add': {
        const plan = await needPlan();
        if (plan.status !== 'active') throw new Error('This fix plan is closed');
        const cfg = await readConfig(await liveConn(plan));
        const built = buildStep(cfg, { ...(body.step || {}), proposed_by: who }, (plan.steps || []).length + 1);
        const p = await db.NetworkFixPlan.update(plan.id, { steps: [...(plan.steps || []), built], log: planLog(plan, who, `Step added: ${built.title}`, built) });
        return Response.json({ plan: p });
      }
      case 'fix_replan': {
        const plan = await needPlan();
        if (plan.status !== 'active') throw new Error('This fix plan is closed');
        if (plan.steps.some((x: any) => ['verifying', 'in_progress', 'applying'].includes(x.status))) throw new Error('Finish the step being checked first');
        const s = await one('NetworkMonitorSession', plan.session_id);
        const cfg = await readConfig(await liveConn(plan));
        if (body.refresh_analysis) s.ai_analysis = await analyse(s);
        const kept = plan.steps.filter((x: any) => x.status !== 'proposed');
        const { notes, raw } = await proposeSteps(s, cfg, kept, plan.presence);
        const steps = [...kept, ...raw.map((x: any, i: number) => buildStep(cfg, x, kept.length + i + 1))];
        const p = await db.NetworkFixPlan.update(plan.id, { steps, plan_notes: notes || plan.plan_notes, log: planLog(plan, who, `Remaining steps re-planned from the current state: ${steps.length - kept.length} steps`) });
        return Response.json({ plan: p });
      }
      case 'fix_undo_all': {
        let plan = await needPlan();
        const c = await liveConn(plan);
        const todo = plan.steps.filter((x: any) => x.kind === 'config' && x.backup && ['verifying', 'cleared', 'kept'].includes(x.status)).sort((a: any, z: any) => z.n - a.n);
        const errors: string[] = [];
        for (const x of todo) {
          try { plan = await undoStep(db, c, plan, x.id, who, String(body.reason || 'Undo all changes').slice(0, 500)); }
          catch (e) { errors.push(`Step ${x.n}: ${err(e)}`); plan = await needPlan(); }
        }
        await sessionLog(plan.session_id, `Undo all fix changes (${todo.length - errors.length} of ${todo.length})`, String(body.reason || ''), !errors.length, errors.join('; '));
        return Response.json({ plan, undone: todo.length - errors.length, errors });
      }
      case 'fix_finish': {
        const plan = await needPlan();
        const busy = plan.steps.find((x: any) => ['verifying', 'in_progress', 'applying'].includes(x.status));
        if (busy) throw new Error(`Step ${busy.n} is still being checked: confirm or undo it first`);
        const status = body.status === 'abandoned' ? 'abandoned' : 'completed';
        const tally = (k: string) => plan.steps.filter((x: any) => x.status === k).length;
        const summary = String(body.summary || '').slice(0, 2000) || `${tally('cleared')} cleared, ${tally('kept')} kept, ${tally('rolled_back')} undone, ${tally('skipped')} skipped, ${tally('failed')} failed, ${tally('proposed')} not started.`;
        const p = await db.NetworkFixPlan.update(plan.id, { status, completed_at: new Date().toISOString(), summary, log: planLog(plan, who, `Plan ${status}: ${summary}`) });
        await sessionLog(plan.session_id, `Fix plan ${status}`, summary);
        return Response.json({ plan: p });
      }
      case 'fix_backup': {
        const plan = await needPlan();
        const { signed_url } = await b.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: plan.backup_file_uri, expires_in: 300 });
        return Response.json({ url: signed_url });
      }
      case 'act': {
        const s = body.session_id ? await needSession() : null;
        const rec = await one('UnifiConnection', s?.connection_id || body.connection_id);
        if (!rec) throw new Error('Connection not found');
        if (!ACTIONS[body.type]) throw new Error('Unknown action');
        const conn = await connFromRecord(rec);
        if (!conn.site_id) { const sites = await networkSites(conn); const p = sites.find((x) => x.ref === conn.site_ref) || sites[0]; conn.site_id = p?.id; conn.site_ref = p?.ref || conn.site_ref; }
        const label = `${ACTIONS[body.type]}${body.device_name ? `: ${body.device_name}` : ''}${body.port_idx ? ` port ${body.port_idx}` : ''}${body.mac ? ` (${body.mac})` : ''}`;
        let ok = true, error = '';
        try { await deviceAction(conn, body.type, { device_id: body.device_id, port_idx: body.port_idx, mac: body.mac, on: body.on }); }
        catch (e) { ok = false; error = err(e); }
        if (s) await db.NetworkMonitorSession.update(s.id, { actions_log: [...(s.actions_log || []), { at: new Date().toISOString(), by: user.email, type: body.type, label, reason: String(body.reason || '').slice(0, 500), ok, error }].slice(-200) });
        if (!ok) throw new Error(error);
        return Response.json({ ok: true });
      }
      case 'ack_issue': {
        const s = await needSession();
        const issues = (s.issues || []).map((i: any) => (i.key === body.key ? { ...i, acknowledged: body.acknowledged !== false, acknowledged_by: user.email } : i));
        await db.NetworkMonitorSession.update(s.id, { issues, ...counts(issues) });
        return Response.json({ ok: true });
      }
      case 'note': {
        const s = await needSession();
        await db.NetworkMonitorSession.update(s.id, { notes: String(body.notes || '').slice(0, 4000) });
        return Response.json({ ok: true });
      }
      default:
        return Response.json({ error: 'Unknown action' }, { status: 400 });
    }
  } catch (e) {
    return Response.json({ error: err(e) }, { status: 400 });
  }
});

// Network Tools (staff): UniFi connections, live checks, timed monitoring sessions, AI analysis
// and simple fix actions. See shared/unifiApi.ts and shared/networkMonitor.ts.
//
// actions: connections | save_connection | delete_connection | discover | sites | check
//          | sessions | session | start | stop | extend | new_token | poll_now | analyse
//          | report | client_report | act | ack_issue | note
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { ACTIONS, collect, connFromRecord, deviceAction, detect, discover, encryptSecret, networkSites, type Conn } from '../../shared/unifiApi.ts';
import { aiInstructions, AI_GRACE_HOURS, buildReport, counts, MAX_HOURS, newToken, reportMarkdown, runCheck, sha256 } from '../../shared/networkMonitor.ts';
import { clientName, publicBase } from '../../shared/campaign.ts';
import { companyFor } from '../../shared/company.ts';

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
        const prompt = `You are writing a short network health report for a client of ${co.company_name || 'an IT support company'} (UK). The reader runs or manages the business and is NOT technical.
Use plain UK English. Avoid jargon; where a technical term is unavoidable (Wi-Fi channel, double NAT), explain it in a few words. Explain what each problem means for staff day to day (slow Wi-Fi, dropped video calls, etc.).
Be honest and calm: do not exaggerate, do not invent problems or figures that are not in the data, and say what is working well. Do not mention MAC addresses, IP addresses, port numbers or internal IDs. Refer to devices by a friendly description (for example "the Wi-Fi point in AP5" is fine, keep device names as given).
Recommendations should say what ${co.company_name || 'we'} will do or recommend, whether it needs a visit or can be done remotely, and whether it causes any disruption. Keep priorities consistent: use "urgent" only for something that is hurting the business now or is a security risk, and make the rating, priorities and next steps agree with each other. Write as "we" for ${co.company_name || 'the IT company'} and "you" for the client.

Client: ${name}
Monitoring period: ${period}

Engineer's AI analysis (technical, for your reference):
${JSON.stringify(analysis).slice(0, 12000)}

Monitoring data:
${reportMarkdown(r).slice(0, 20000)}`;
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

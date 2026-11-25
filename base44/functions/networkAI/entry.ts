// Network Tools API for AI assistants (Claude, ChatGPT, scripts). Public on the portal host, but
// every call needs the monitoring session's own token in an X-Network-Token header (or "token" in
// the JSON body). The server strips Authorization headers before functions see them.
// A token only opens its one session, only until ai_access_until, and fix actions only work
// while the session is running and the engineer ticked "Allow fix actions".
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { ACTIONS, collect, connFromRecord, deviceAction, detect, networkSites, rawGet } from '../../shared/unifiApi.ts';
import { aiInstructions, buildReport, reportMarkdown, runCheck, sha256 } from '../../shared/networkMonitor.ts';
import { clientName, publicBase } from '../../shared/campaign.ts';
import { buildStep, CHANGE_DOC, ensureSite, planLog, readConfig } from '../../shared/networkFix.ts';

const err = (e: unknown) => String((e as any)?.message || e).slice(0, 400);
const str = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n);

// Simple per-token rate limit: 60 calls a minute.
const hits = new Map<string, number[]>();
function limited(key: string) {
  const now = Date.now();
  const h = (hits.get(key) || []).filter((t) => now - t < 60e3);
  h.push(now); hits.set(key, h);
  return h.length > 60;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return Response.json({ error: 'POST JSON with an "action". Send {"action":"help"} for details.' }, { status: 405 });
  const body = await req.json().catch(() => ({}));
  const token = String(req.headers.get('x-network-token') || body.token || '').trim();
  if (!/^nmt_[A-Za-z0-9_-]{20,}$/.test(token)) return Response.json({ error: 'Missing token: send it in an X-Network-Token header' }, { status: 401 });
  const hash = await sha256(token);
  if (limited(hash)) return Response.json({ error: 'Too many requests, slow down (60 a minute)' }, { status: 429 });

  const db = createClientFromRequest(req).asServiceRole.entities;
  const [s] = await db.NetworkMonitorSession.filter({ ai_token_hash: hash });
  if (!s || !s.ai_access_until || new Date(s.ai_access_until).getTime() < Date.now()) return Response.json({ error: 'Token not valid or expired' }, { status: 401 });

  const conn = (await db.UnifiConnection.filter({ id: s.connection_id }))[0];
  if (!conn) return Response.json({ error: 'The UniFi connection for this session has been deleted' }, { status: 410 });
  const active = s.status === 'active';
  const loadReport = async (fresh = s) => {
    const samples = (await db.NetworkMonitorSample.filter({ session_id: s.id }, '-at', 2000)).reverse();
    const client = s.client_id ? (await db.Client.filter({ id: s.client_id }))[0] : null;
    return buildReport(fresh, conn, samples, client ? clientName(client) : '');
  };

  try {
    switch (body.action || 'help') {
      case 'help':
        return Response.json({
          session: { title: s.title, status: s.status, ends_at: s.ends_at, access_until: s.ai_access_until, allow_actions: !!s.allow_actions && active },
          instructions: aiInstructions(publicBase(), s, '<your token>'),
          fix_actions: s.allow_actions && active ? ACTIONS : {},
        });
      case 'report': {
        const r = await loadReport();
        if (body.format === 'markdown') return new Response(reportMarkdown(r), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
        return Response.json(r);
      }
      case 'live': {
        if (active) {
          const r = await runCheck(db, s);
          const [fresh] = await db.NetworkMonitorSession.filter({ id: s.id });
          return Response.json({ check: r, snapshot: fresh?.latest, open_issues: (fresh?.issues || []).filter((i: any) => !i.resolved_at) });
        }
        // Finished session: still allow a look, without recording it.
        const c = await connFromRecord(conn);
        const snap = await collect(c);
        return Response.json({ snapshot: snap, findings: detect(snap, s.latest || null), note: 'Session has ended, so this check was not recorded.' });
      }
      case 'device': {
        const id = str(body.device_id, 100);
        const d = (s.latest?.devices || []).find((x: any) => x.id === id || x.mac === body.mac || x.name === body.name);
        if (!d) return Response.json({ error: 'Device not found in the latest snapshot', devices: (s.latest?.devices || []).map((x: any) => ({ id: x.id, name: x.name, mac: x.mac, type: x.type })) }, { status: 404 });
        const samples = (await db.NetworkMonitorSample.filter({ session_id: s.id }, '-at', 2000)).reverse();
        return Response.json({
          device: d,
          history: samples.map((x: any) => ({ at: x.at, ...(x.device_metrics || []).find((m: any) => m.id === d.id) })).filter((x: any) => x.state),
          issues: (s.issues || []).filter((i: any) => i.device_id === d.id),
        });
      }
      case 'get': {
        const c = await connFromRecord(conn);
        if (!c.site_id) { const sites = await networkSites(c); const p = sites.find((x) => x.ref === c.site_ref) || sites[0]; c.site_id = p?.id; }
        const data = await rawGet(c, str(body.path, 500));
        const text = JSON.stringify(data);
        // Keep answers a sensible size for an AI context window.
        return text.length > 400_000 ? Response.json({ truncated: true, note: 'Response was large; add filters or a narrower path.', preview: text.slice(0, 400_000) }) : Response.json({ data });
      }
      case 'finding': {
        const text = str(body.text, 3000);
        if (!text) return Response.json({ error: 'text is needed' }, { status: 400 });
        const f = { at: new Date().toISOString(), by: str(body.by, 60) || 'AI assistant', severity: ['critical', 'warning', 'info'].includes(body.severity) ? body.severity : 'info', text };
        await db.NetworkMonitorSession.update(s.id, { ai_findings: [...(s.ai_findings || []), f].slice(-100) });
        return Response.json({ ok: true });
      }
      case 'act': {
        if (!active) return Response.json({ error: 'The session has ended; fix actions are closed' }, { status: 403 });
        if (!s.allow_actions) return Response.json({ error: 'Fix actions are not enabled for this session. Recommend the change to the engineer instead.' }, { status: 403 });
        if (!ACTIONS[body.type]) return Response.json({ error: 'Unknown type', types: ACTIONS }, { status: 400 });
        const reason = str(body.reason, 500);
        if (body.type !== 'locate_device' && !reason) return Response.json({ error: 'Give a reason for the action' }, { status: 400 });
        const c = await connFromRecord(conn);
        if (!c.site_id) { const sites = await networkSites(c); const p = sites.find((x) => x.ref === c.site_ref) || sites[0]; c.site_id = p?.id; c.site_ref = p?.ref || c.site_ref; }
        const dev = (s.latest?.devices || []).find((x: any) => x.id === body.device_id || (body.mac && x.mac?.toLowerCase() === String(body.mac).toLowerCase()));
        const label = `${ACTIONS[body.type]}${dev ? `: ${dev.name}` : ''}${body.port_idx ? ` port ${body.port_idx}` : ''}${body.mac && !dev ? ` (${body.mac})` : ''}`;
        let ok = true, error = '';
        try { await deviceAction(c, body.type, { device_id: body.device_id, port_idx: body.port_idx, mac: body.mac, on: body.on }); }
        catch (e) { ok = false; error = err(e); }
        await db.NetworkMonitorSession.update(s.id, { actions_log: [...(s.actions_log || []), { at: new Date().toISOString(), by: str(body.by, 60) || 'AI assistant', type: body.type, label, reason, ok, error }].slice(-200) });
        if (s.started_by && /@/.test(s.started_by)) {
          await db.Notification.create({ user_email: s.started_by, type: 'system_alert', title: `AI ${ok ? 'ran' : 'tried'}: ${label}`, message: `${s.title}. Reason: ${reason || '—'}${ok ? '' : `. Failed: ${error}`}`, link: `/network-tools?session=${s.id}`, entity_type: 'NetworkMonitorSession', entity_id: s.id, is_read: false }).catch(() => {});
        }
        return ok ? Response.json({ ok: true, done: label }) : Response.json({ error }, { status: 502 });
      }
      case 'fix_plan': {
        // Guided fix plan for this session (read only). Only a technician in the PSA can approve or undo steps.
        const [plan] = await db.NetworkFixPlan.filter({ session_id: s.id }, '-created_date', 1);
        if (!plan) return Response.json({ plan: null, note: 'No fix plan yet. A technician starts one in the PSA (Fix issues).', change_doc: CHANGE_DOC });
        const { backup_file_uri, ...rest } = plan;
        return Response.json({ plan: { ...rest, steps: (plan.steps || []).map(({ backup, ...x }: any) => x) }, change_doc: CHANGE_DOC });
      }
      case 'propose_fix': {
        // Suggest a step; it is added as "proposed" for the technician to review. Nothing is applied.
        const [plan] = await db.NetworkFixPlan.filter({ session_id: s.id, status: 'active' }, '-created_date', 1);
        if (!plan) return Response.json({ error: 'No open fix plan for this session' }, { status: 409 });
        const c = await ensureSite(await connFromRecord(conn));
        const cfg = await readConfig(c);
        const step = buildStep(cfg, { ...(body.step || {}), proposed_by: `${str(body.by, 60) || 'AI assistant'} (via API)` }, (plan.steps || []).length + 1);
        await db.NetworkFixPlan.update(plan.id, { steps: [...(plan.steps || []), step], log: planLog(plan, str(body.by, 60) || 'AI assistant', `Step proposed via API: ${step.title}${step.note ? ` (${step.note})` : ''}`, step) });
        return Response.json({ ok: true, step, note: 'Added for the technician to review and approve.' });
      }
      default:
        return Response.json({ error: 'Unknown action. Send {"action":"help"}.' }, { status: 400 });
    }
  } catch (e) {
    return Response.json({ error: err(e) }, { status: 400 });
  }
});

// Scheduled every minute (workflow "Network Monitor Poll"): runs the checks that are due for
// active Network Tools sessions and finishes sessions whose time is up.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { runCheck } from '../../shared/networkMonitor.ts';

let running = false;

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  if (running) return Response.json({ skipped: true, reason: 'previous run still going' });
  running = true;
  const db = b.asServiceRole.entities;
  const out: any[] = [];
  try {
    const now = Date.now();
    const active = await db.NetworkMonitorSession.filter({ status: 'active' }, 'started_at', 100);
    for (const s of active) {
      if (new Date(s.ends_at).getTime() <= now) {
        await db.NetworkMonitorSession.update(s.id, { status: 'completed', ended_at: new Date().toISOString() });
        if (s.started_by && /@/.test(s.started_by)) {
          await db.Notification.create({
            user_email: s.started_by, type: 'system_alert', title: `Network monitoring finished: ${s.title}`,
            message: `${s.poll_count || 0} checks, ${s.open_issue_count || 0} issues still open (${s.critical_count || 0} critical).`,
            link: `/network-tools?session=${s.id}`, entity_type: 'NetworkMonitorSession', entity_id: s.id, is_read: false,
          }).catch(() => {});
        }
        out.push({ id: s.id, finished: true });
        continue;
      }
      const due = !s.last_poll_at || now - new Date(s.last_poll_at).getTime() >= (Number(s.interval_minutes) || 5) * 60e3 - 20e3;
      if (!due) continue;
      const r = await runCheck(db, s, { notify: true }).catch((e) => ({ ok: false, error: String(e?.message || e) }));
      out.push({ id: s.id, ...r });
    }
  } finally {
    running = false;
  }
  return Response.json({ checked: out.length, results: out });
});

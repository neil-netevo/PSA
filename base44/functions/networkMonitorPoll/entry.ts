// Scheduled every minute (workflow "Network Monitor Poll"): runs the checks that are due for
// active Network Tools sessions and finishes sessions whose time is up.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { runCheck } from '../../shared/networkMonitor.ts';
import { connFromRecord } from '../../shared/unifiApi.ts';
import { ensureSite, planLog, undoStep } from '../../shared/networkFix.ts';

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
    // Guided fixes: undo any settings change the technician hasn't confirmed in time.
    const plans = await db.NetworkFixPlan.filter({ status: 'active' }, '-created_date', 50).catch(() => []);
    for (let plan of plans) {
      for (const step of plan.steps || []) {
        if (step.status !== 'verifying' || step.kind !== 'config' || !step.revert_at || new Date(step.revert_at).getTime() > Date.now()) continue;
        const rec = (await db.UnifiConnection.filter({ id: plan.connection_id }))[0];
        let ok = true, error = '';
        try {
          if (!rec) throw new Error('connection deleted');
          const c = await ensureSite(await connFromRecord(rec));
          plan = await undoStep(db, c, plan, step.id, 'Safety timer', 'Not confirmed by the technician in time, so it was put back automatically');
        } catch (e) {
          ok = false; error = String((e as Error)?.message || e).slice(0, 300);
          // Stop retrying every minute; the technician has to deal with it.
          plan = await db.NetworkFixPlan.update(plan.id, { steps: plan.steps.map((x: any) => (x.id === step.id ? { ...x, revert_at: null, undo_error: error } : x)), log: planLog(plan, 'Safety timer', `AUTOMATIC UNDO FAILED for step ${step.n}: ${error}`, step) });
        }
        if (plan.technician) {
          await db.Notification.create({
            user_email: plan.technician, type: 'system_alert',
            title: ok ? `Network change undone automatically: step ${step.n}` : `Automatic undo FAILED: step ${step.n}`,
            message: `${step.title}. ${ok ? 'It was not confirmed in time, so the old settings were put back.' : `${error}. Put the old values back by hand (they are in the step's backup).`}`,
            link: `/network-tools?session=${plan.session_id}`, entity_type: 'NetworkFixPlan', entity_id: plan.id, is_read: false,
          }).catch(() => {});
        }
        out.push({ plan: plan.id, step: step.n, auto_undo: ok, error });
      }
    }
  } finally {
    running = false;
  }
  return Response.json({ checked: out.length, results: out });
});

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { pollNodes } from '../../shared/netlockPsa.ts';

// Scheduled (NetLock Live Device Poll workflow) and Settings → RMM "Poll now": refreshes the
// PSA's RMMNode records (dashboard, reports) and DeviceMetricHistory from NetLock.
// Interval: AppSetting rmm_poll_interval (minutes, 0 = off).
Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const s = base44.asServiceRole.entities.AppSetting;
  try {
    const interval = (await s.filter({ key: 'rmm_poll_interval' }))[0];
    const minutes = interval ? parseInt(interval.value) : 5;
    if (minutes === 0 && !body.force) return Response.json({ skipped: true, reason: 'Live polling is switched off in Settings → RMM' });
    const last = (await s.filter({ key: 'rmm_last_poll' }))[0];
    if (!body.force && last && (Date.now() - new Date(last.value).getTime()) / 60000 < (minutes || 5) - 0.5) {
      return Response.json({ skipped: true, reason: 'Polled recently' });
    }
  } catch { /* settings are optional */ }
  try {
    return Response.json(await pollNodes(base44));
  } catch (e) {
    return Response.json({ success: false, error: (e as Error).message }, { status: 500 });
  }
});

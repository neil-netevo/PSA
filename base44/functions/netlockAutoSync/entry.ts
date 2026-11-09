import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { syncTenants, syncDevices } from '../../shared/netlockPsa.ts';

// Scheduled (NetLock Auto Sync workflow) and Settings → RMM "Sync now".
// Interval comes from AppSetting rmm_sync_interval (minutes, 0 = off); the workflow fires
// every few minutes and this skips until the interval has passed.
Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const s = base44.asServiceRole.entities.AppSetting;
  try {
    const interval = (await s.filter({ key: 'rmm_sync_interval' }))[0];
    const minutes = interval ? parseInt(interval.value) : 30;
    if (minutes === 0 && !body.force) return Response.json({ skipped: true, reason: 'Auto-sync is switched off in Settings → RMM' });
    const last = (await s.filter({ key: 'rmm_last_sync' }))[0];
    if (!body.force && last && (Date.now() - new Date(last.value).getTime()) / 60000 < (minutes || 30) - 1) {
      return Response.json({ skipped: true, reason: 'Synced recently' });
    }
  } catch { /* settings are optional */ }
  try {
    const tenants = await syncTenants(base44);
    const devices = await syncDevices(base44);
    return Response.json({ success: true, results: { tenants: tenants.results, devices: devices.results } });
  } catch (e) {
    return Response.json({ success: false, error: (e as Error).message }, { status: 500 });
  }
});

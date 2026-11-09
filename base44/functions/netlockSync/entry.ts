import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { syncTenants, syncDevices } from '../../shared/netlockPsa.ts';

// RMM → Tenants & Sync buttons: NetLock tenants → Clients, NetLock devices → Assets.
Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!['admin', 'manager', 'technician'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  try {
    if (body.action === 'sync_tenants') return Response.json(await syncTenants(base44));
    if (body.action === 'sync_devices') return Response.json(await syncDevices(base44));
    // Older callers (Move device) send { tenantId } with no action: refresh both.
    const tenants = await syncTenants(base44);
    const devices = await syncDevices(base44);
    return Response.json({ success: true, results: { tenants: tenants.results, devices: devices.results } });
  } catch (e) {
    return Response.json({ success: false, error: (e as Error).message });
  }
});

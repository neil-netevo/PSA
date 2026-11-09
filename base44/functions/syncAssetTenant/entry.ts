/**
 * syncAssetTenant — when an asset's client is changed in the PSA, move its NetLock device to
 * that client's tenant (creating the tenant and a default location first if needed).
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { apiGet, apiPost } from '../../shared/netlockApi.ts';
import { ensureTenantForClient } from '../../shared/netlockPsa.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const { asset_id, client_id, contact_id } = body;
  if (!asset_id || !client_id) return Response.json({ error: 'asset_id and client_id are required' }, { status: 400 });

  const [asset, client] = await Promise.all([
    base44.asServiceRole.entities.Asset.get(asset_id).catch(() => null),
    base44.asServiceRole.entities.Client.get(client_id).catch(() => null),
  ]);
  if (!asset) return Response.json({ error: 'Asset not found' }, { status: 404 });
  if (!client) return Response.json({ error: 'Client not found' }, { status: 404 });
  if (!String(asset.rmm_node_id || '').startsWith('nl_')) {
    return Response.json({ success: false, skipped: true, reason: 'Asset has no NetLock device linked' });
  }
  const deviceId = parseInt(String(asset.rmm_node_id).slice(3));

  try {
    const device = await apiGet(`/v1/devices/${deviceId}`).catch(() => null);
    if (!device) return Response.json({ success: false, skipped: true, reason: 'Device not found in NetLock' });
    let contactPerson = '';
    if (contact_id) {
      const c = await base44.asServiceRole.entities.ClientContact.get(contact_id).catch(() => null);
      if (c) contactPerson = [c.first_name, c.last_name].filter(Boolean).join(' ');
    }
    const { tenant, location, created } = await ensureTenantForClient(base44, client, { contactPerson });
    if (device.tenantId !== tenant.id) {
      await apiPost('/v1/devices/bulk/move', undefined, { ids: [deviceId], locationId: location.id });
    }
    return Response.json({
      success: true, tenant_action: created ? 'created' : 'moved', tenant_id: tenant.id,
      tenant_name: tenant.company || tenant.name, location_name: location.name, device_id: deviceId,
    });
  } catch (e) {
    return Response.json({ success: false, error: (e as Error).message });
  }
});

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import {
  fetchRoboShadowAlerts, fetchWebrootAlerts,
  type NormalizedAlert
} from '../../shared/securityAlertSync.ts';

// ThreatDown alerts come from threatdownJobs (ThreatDown Detections workflow), not from here.
const PROVIDERS = ['RoboShadow', 'Webroot'] as const;

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Admin access required' }, { status: 403 });

    // ── Pull both providers simultaneously ────────────────────────────
    const results = await Promise.allSettled([
      fetchRoboShadowAlerts(base44),
      fetchWebrootAlerts(base44),
    ]);

    const summary: Record<string, any> = {};
    const allAlerts: NormalizedAlert[] = [];
    const successfulProviders = new Set<string>();

    for (let i = 0; i < results.length; i++) {
      const provider = PROVIDERS[i];
      const r = results[i];
      if (r.status === 'fulfilled') {
        summary[provider] = { success: true, alerts_fetched: r.value.length };
        allAlerts.push(...r.value);
        successfulProviders.add(provider);
      } else {
        summary[provider] = { success: false, error: r.reason?.message || String(r.reason) };
      }
    }

    // ── Dedup & persist ─────────────────────────────────────────────────────
    const existing = await base44.asServiceRole.entities.SecurityAlert.list('-detected_at', 2000);
    const existingMap = new Map(
      existing.map((a: any) => [`${a.provider}|${a.external_device_id}|${a.alert_type}`, a])
    );

    let created = 0;
    let updated = 0;
    let resolved = 0;
    const seenKeys = new Set<string>();
    const now = new Date().toISOString();

    for (const alert of allAlerts) {
      const key = `${alert.provider}|${alert.external_device_id}|${alert.alert_type}`;
      seenKeys.add(key);

      const record: any = {
        provider: alert.provider,
        client_id: alert.client_id,
        client_name: alert.client_name,
        asset_id: alert.asset_id,
        device_name: alert.device_name,
        external_device_id: alert.external_device_id,
        alert_type: alert.alert_type,
        severity: alert.severity,
        status: 'active',
        message: alert.message,
        detected_at: alert.detected_at,
        last_synced: now,
        raw_data: alert.raw_data,
      };

      const existingRec = existingMap.get(key);
      if (existingRec) {
        await base44.asServiceRole.entities.SecurityAlert.update(existingRec.id, record);
        updated++;
      } else {
        await base44.asServiceRole.entities.SecurityAlert.create(record);
        created++;
      }
    }

    // ── Mark alerts from successfully-synced providers as resolved if not seen ──
    for (const existingRec of existing) {
      if (existingRec.status !== 'active') continue;
      if (!successfulProviders.has(existingRec.provider)) continue;
      const key = `${existingRec.provider}|${existingRec.external_device_id}|${existingRec.alert_type}`;
      if (!seenKeys.has(key)) {
        await base44.asServiceRole.entities.SecurityAlert.update(existingRec.id, { status: 'resolved' });
        resolved++;
      }
    }

    return Response.json({
      success: true,
      summary,
      total_alerts: allAlerts.length,
      created,
      updated,
      resolved,
    });
  } catch (error) {
    console.error('[syncSecurityAlerts] Error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}
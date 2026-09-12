import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { secrets } from 'base44:runtime';

const API_BASE = 'https://api.roboshadow.com';

async function getBearerToken(): Promise<string> {
  const refreshToken = secrets.get('ROBOSHADOW_REFRESH_TOKEN');
  if (!refreshToken) throw new Error('ROBOSHADOW_REFRESH_TOKEN secret not set');

  const res = await fetch(`${API_BASE}/identity/bearertoken`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`RoboShadow auth failed (${res.status}): ${txt}`);
  }
  const data = await res.json();
  return data.accessToken;
}

async function apiGet(token: string, path: string): Promise<any> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`RoboShadow API ${path} failed (${res.status}): ${txt}`);
  }
  return res.json();
}

function convertTimestamp(ts: any): string | null {
  if (!ts) return null;
  const num = Number(ts);
  if (isNaN(num)) return null;
  // RoboShadow uses Unix timestamps in seconds or ticks; detect magnitude
  const isTicks = num > 1e14;
  const isMillis = num > 1e12;
  let ms: number;
  if (isTicks) ms = num / 10000 - 62135596800000;
  else if (isMillis) ms = num;
  else ms = num * 1000;
  return new Date(ms).toISOString();
}

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'manager', 'technician'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { action } = body;

    const token = await getBearerToken();

    // ── Get organisations ──────────────────────────────────────────────
    if (action === 'get_organisations') {
      const orgs = await apiGet(token, '/identity/organisation');
      return Response.json({ organisations: orgs });
    }

    // ── Get devices for an organisation ───────────────────────────────
    if (action === 'get_devices') {
      const { organisation_id } = body;
      if (!organisation_id) return Response.json({ error: 'organisation_id required' }, { status: 400 });
      const res = await apiGet(token, `/windows/organisation/${organisation_id}/device`);
      const devices = res?.pagedData || res?.devices || (Array.isArray(res) ? res : []);
      return Response.json({ devices, total: res?.totalItems || devices.length });
    }

    // ── Get vulnerability summary for a specific device ──────────────
    if (action === 'get_device_vulnerabilities') {
      const { organisation_id, device_id } = body;
      if (!organisation_id || !device_id) {
        return Response.json({ error: 'organisation_id and device_id required' }, { status: 400 });
      }
      const summary = await apiGet(token, `/windows/organisation/${organisation_id}/device/${device_id}/report/vulnerabilities/summary`);
      return Response.json({ summary });
    }

    // ── Full sync: fetch all orgs, devices, and store them ────────────
    if (action === 'sync') {
      const orgs = await apiGet(token, '/identity/organisation');
      const orgList = Array.isArray(orgs) ? orgs : (orgs?.organisations || []);
      const now = new Date().toISOString();
      const allDevices: any[] = [];

      for (const org of orgList) {
        const orgId = org.id || org.organisationId || org.organisation_id;
        if (!orgId) continue;
        let devices: any[];
        try {
          const res = await apiGet(token, `/windows/organisation/${orgId}/device`);
          devices = res?.pagedData || res?.devices || (Array.isArray(res) ? res : []);
        } catch (e) {
          continue;
        }

        for (const d of devices) {
          const extId = d.externalDeviceId || d.id;
          if (!extId) continue;
          allDevices.push({ ...d, _orgId: orgId });
        }
      }

      // Fetch existing RoboShadowDevice records for dedup
      const existing = await base44.asServiceRole.entities.RoboShadowDevice.list('-updated_date', 500);
      const existingMap = new Map(existing.map(r => [r.external_device_id, r]));

      // Fetch all assets for auto-matching by name
      const allAssets = await base44.asServiceRole.entities.Asset.list('-updated_date', 500);
      const assetByName = new Map(
        allAssets
          .filter(a => a.name)
          .map(a => [a.name.toLowerCase().trim(), a])
      );

      let created = 0;
      let updated = 0;

      for (const d of allDevices) {
        const extId = d.externalDeviceId || d.id;
        const deviceName = d.deviceName || '';
        const record: any = {
          organisation_id: d._orgId,
          external_device_id: extId,
          device_name: deviceName,
          ip_address: d.ipAddress || null,
          mac_address: d.macAddress || null,
          is_online: !!d.isOnline,
          os_name: d.operatingSystemName || null,
          os_version: d.operatingSystemVersion || null,
          os_is_end_of_life: !!d.osIsEndOfLife,
          machine_type: d.machineType || null,
          cves_critical: d.cvesCritical || 0,
          cves_high: d.cvesHigh || 0,
          net_score: d.netScore ?? null,
          antivirus_score: d.antiVirusScore ?? null,
          application_score: d.applicationScore ?? null,
          last_scan_time: convertTimestamp(d.lastScanTime),
          last_boot_time: convertTimestamp(d.lastBootUpTime),
          licensed: !!d.licensed,
          logged_on_user: d.loggedOnUser || null,
          agent_version: d.agentVersion || null,
          last_synced: now,
        };

        // Auto-match to asset by name
        const matchedAsset = assetByName.get(deviceName.toLowerCase().trim());
        if (matchedAsset) {
          record.asset_id = matchedAsset.id;
          record.client_id = matchedAsset.client_id || null;
        }

        const existingRec = existingMap.get(extId);
        if (existingRec) {
          await base44.asServiceRole.entities.RoboShadowDevice.update(existingRec.id, record);
          updated++;
        } else {
          await base44.asServiceRole.entities.RoboShadowDevice.create(record);
          created++;
        }
      }

      return Response.json({
        success: true,
        organisations: orgList.length,
        devices_synced: allDevices.length,
        created,
        updated,
      });
    }

    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}
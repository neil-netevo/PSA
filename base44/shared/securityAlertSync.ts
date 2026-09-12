import { secrets } from "base44:runtime";
import {
  getMalwarebytesToken, getAllEndpoints, getDetections,
  matchEndpointsToClients, isActiveThreat, isEndpointOnline, classifyThreat
} from "./malwarebytesApi.ts";

export interface NormalizedAlert {
  provider: string;
  client_id: string | null;
  client_name: string;
  asset_id: string | null;
  device_name: string;
  external_device_id: string;
  alert_type: string;
  severity: string;
  message: string;
  detected_at: string;
  raw_data: any;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function convertTimestamp(ts: any): string {
  if (!ts) return new Date().toISOString();
  const num = Number(ts);
  if (isNaN(num)) return new Date().toISOString();
  const isTicks = num > 1e14;
  const isMillis = num > 1e12;
  let ms: number;
  if (isTicks) ms = num / 10000 - 62135596800000;
  else if (isMillis) ms = num;
  else ms = num * 1000;
  return new Date(ms).toISOString();
}

// ── ThreatDown (Malwarebytes OneView) ───────────────────────────────────────

export async function fetchThreatDownAlerts(base44: any): Promise<NormalizedAlert[]> {
  const { access_token, accountId } = await getMalwarebytesToken();
  const clients = await base44.asServiceRole.entities.Client.list('company_name', 5000);
  const endpoints = await getAllEndpoints(access_token, accountId);
  const detections = await getDetections(access_token, accountId, 30);
  const byClient = matchEndpointsToClients(endpoints, clients);

  // Build endpoint → client lookup
  const epToClient = new Map<string, { clientId: string; clientName: string }>();
  for (const [cid, group] of Object.entries(byClient) as [string, any][]) {
    for (const ep of group.endpoints) {
      const host = (ep.host_name || ep.hostname || ep.name || '').toLowerCase();
      if (host) epToClient.set(host, { clientId: cid, clientName: group.client.company_name });
    }
  }

  const alerts: NormalizedAlert[] = [];

  // Active threat detections
  for (const d of detections.filter(isActiveThreat)) {
    const host = (d.host_name || d.endpoint_name || d.hostname || '').toLowerCase();
    const match = epToClient.get(host);
    alerts.push({
      provider: 'ThreatDown',
      client_id: match?.clientId || null,
      client_name: match?.clientName || 'Unknown',
      asset_id: null,
      device_name: host || 'Unknown',
      external_device_id: host || d.endpoint_id || String(d.id || ''),
      alert_type: 'threat_detected',
      severity: classifyThreat(d),
      message: `${d.threat_name || d.malware_name || d.name || d.type || 'Threat detected'} on ${host || 'endpoint'}`,
      detected_at: d.timestamp || new Date().toISOString(),
      raw_data: d,
    });
  }

  // Offline endpoints (agent not checked in recently)
  for (const ep of endpoints) {
    if (!isEndpointOnline(ep)) {
      const host = (ep.host_name || ep.hostname || ep.name || '').toLowerCase();
      const match = epToClient.get(host);
      alerts.push({
        provider: 'ThreatDown',
        client_id: match?.clientId || null,
        client_name: match?.clientName || 'Unknown',
        asset_id: null,
        device_name: host || 'Unknown',
        external_device_id: ep.id || ep.endpoint_id || host || '',
        alert_type: 'agent_offline',
        severity: 'medium',
        message: `Endpoint offline — last seen ${ep.last_seen || ep.last_checkin || 'unknown'}`,
        detected_at: ep.last_seen || ep.last_checkin || new Date().toISOString(),
        raw_data: { hostname: host, last_seen: ep.last_seen, status: ep.status },
      });
    }
  }

  return alerts;
}

// ── RoboShadow ──────────────────────────────────────────────────────────────

const ROBOSHADOW_API = 'https://api.roboshadow.com';

async function getRoboShadowToken(): Promise<string> {
  const refreshToken = secrets.get('ROBOSHADOW_REFRESH_TOKEN');
  if (!refreshToken) throw new Error('ROBOSHADOW_REFRESH_TOKEN not set');
  const res = await fetch(`${ROBOSHADOW_API}/identity/bearertoken`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) throw new Error(`RoboShadow auth failed (${res.status})`);
  const data = await res.json();
  return data.accessToken;
}

export async function fetchRoboShadowAlerts(base44: any): Promise<NormalizedAlert[]> {
  const token = await getRoboShadowToken();

  const orgsRes = await fetch(`${ROBOSHADOW_API}/identity/organisation`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!orgsRes.ok) throw new Error(`RoboShadow orgs failed (${orgsRes.status})`);
  const orgs = await orgsRes.json();
  const orgList = Array.isArray(orgs) ? orgs : (orgs?.organisations || []);

  const allDevices: any[] = [];
  for (const org of orgList) {
    const orgId = org.id || org.organisationId || org.organisation_id;
    if (!orgId) continue;
    try {
      const res = await fetch(`${ROBOSHADOW_API}/windows/organisation/${orgId}/device`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) continue;
      const data = await res.json();
      const devices = data?.pagedData || data?.devices || (Array.isArray(data) ? data : []);
      allDevices.push(...devices);
    } catch {}
  }

  // Match devices to clients via assets (by device name → asset name → client_id)
  const assets = await base44.asServiceRole.entities.Asset.list('-updated_date', 2000);
  const allClients = await base44.asServiceRole.entities.Client.list('company_name', 5000);
  const clientById = new Map(allClients.map((c: any) => [c.id, c]));
  const assetByName = new Map(
    assets.filter((a: any) => a.name).map((a: any) => [a.name.toLowerCase().trim(), a])
  );

  const alerts: NormalizedAlert[] = [];

  for (const d of allDevices) {
    const deviceName = d.deviceName || '';
    const extId = d.externalDeviceId || d.id || '';
    if (!extId) continue;

    const matchedAsset = assetByName.get(deviceName.toLowerCase().trim());
    const clientId = matchedAsset?.client_id || null;
    const client = clientId ? clientById.get(clientId) : null;
    const clientName = client?.company_name || 'Unknown';

    const scanTime = convertTimestamp(d.lastScanTime);

    // Critical CVEs
    if ((d.cvesCritical || 0) > 0) {
      alerts.push({
        provider: 'RoboShadow',
        client_id: clientId,
        client_name: clientName,
        asset_id: matchedAsset?.id || null,
        device_name: deviceName,
        external_device_id: extId,
        alert_type: 'vulnerability_critical',
        severity: 'critical',
        message: `${d.cvesCritical} critical CVE(s) on ${deviceName}`,
        detected_at: scanTime,
        raw_data: { cves_critical: d.cvesCritical, cves_high: d.cvesHigh },
      });
    }

    // High CVEs
    if ((d.cvesHigh || 0) > 0) {
      alerts.push({
        provider: 'RoboShadow',
        client_id: clientId,
        client_name: clientName,
        asset_id: matchedAsset?.id || null,
        device_name: deviceName,
        external_device_id: extId,
        alert_type: 'vulnerability_high',
        severity: 'high',
        message: `${d.cvesHigh} high CVE(s) on ${deviceName}`,
        detected_at: scanTime,
        raw_data: { cves_critical: d.cvesCritical, cves_high: d.cvesHigh },
      });
    }

    // Offline device
    if (!d.isOnline) {
      alerts.push({
        provider: 'RoboShadow',
        client_id: clientId,
        client_name: clientName,
        asset_id: matchedAsset?.id || null,
        device_name: deviceName,
        external_device_id: extId,
        alert_type: 'device_offline',
        severity: 'medium',
        message: `Device offline: ${deviceName}`,
        detected_at: convertTimestamp(d.lastBootUpTime),
        raw_data: { is_online: false, last_boot: d.lastBootUpTime },
      });
    }

    // OS End of Life
    if (d.osIsEndOfLife) {
      alerts.push({
        provider: 'RoboShadow',
        client_id: clientId,
        client_name: clientName,
        asset_id: matchedAsset?.id || null,
        device_name: deviceName,
        external_device_id: extId,
        alert_type: 'os_end_of_life',
        severity: 'high',
        message: `OS end of life: ${deviceName} (${d.operatingSystemName || 'unknown OS'})`,
        detected_at: scanTime,
        raw_data: { os_name: d.operatingSystemName, os_version: d.operatingSystemVersion },
      });
    }
  }

  return alerts;
}

// ── Webroot ──────────────────────────────────────────────────────────────────

const WEBROOT_BASE = 'https://unityapi.webrootcloudav.com/service/api';
const WEBROOT_GSM = `${WEBROOT_BASE}/console/gsm`;

async function getWebrootToken(): Promise<string> {
  const username = Deno.env.get('WEBROOT_USERNAME');
  const password = Deno.env.get('WEBROOT_PASSWORD');
  const clientId = Deno.env.get('WEBROOT_PARTNER_ID');
  const clientSecret = Deno.env.get('WEBROOT_API_KEY');
  if (!username || !password || !clientId || !clientSecret) {
    throw new Error('Webroot credentials not configured');
  }
  const res = await fetch('https://unityapi.webrootcloudav.com/auth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'password',
      username, password,
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'Console.GSM',
    }),
  });
  if (!res.ok) throw new Error(`Webroot auth failed (${res.status})`);
  const data = await res.json();
  return data.access_token;
}

export async function fetchWebrootAlerts(base44: any): Promise<NormalizedAlert[]> {
  const token = await getWebrootToken();
  const gsmKey = Deno.env.get('WEBROOT_GSM_KEY');
  if (!gsmKey) throw new Error('WEBROOT_GSM_KEY not set');
  const headers = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };

  const sitesRes = await fetch(`${WEBROOT_GSM}/${gsmKey}/sites`, { headers });
  if (!sitesRes.ok) throw new Error(`Webroot sites failed (${sitesRes.status})`);
  const sitesData = await sitesRes.json();
  const sites = sitesData?.Sites || [];

  // Match sites to clients by name
  const clients = await base44.asServiceRole.entities.Client.list('company_name', 5000);
  const clientByName = new Map(clients.map((c: any) => [c.company_name.toLowerCase().trim(), c]));

  const alerts: NormalizedAlert[] = [];

  for (const site of sites) {
    const siteName = site.SiteName || '';
    const siteId = site.SiteId;
    const client = clientByName.get(siteName.toLowerCase().trim());
    const clientId = client?.id || null;
    const clientName = client?.company_name || siteName;

    // Site-level active infection
    if (site.Infect || (site.PCsInfected24 || 0) > 0) {
      alerts.push({
        provider: 'Webroot',
        client_id: clientId,
        client_name: clientName,
        asset_id: null,
        device_name: siteName,
        external_device_id: String(siteId),
        alert_type: 'active_infection',
        severity: 'critical',
        message: `${site.PCsInfected24 || 1} PC(s) infected in last 24h on site ${siteName}`,
        detected_at: new Date().toISOString(),
        raw_data: { site_id: siteId, pcs_infected_24: site.PCsInfected24, infect: site.Infect },
      });
    }

    // Per-endpoint active infections
    try {
      const epRes = await fetch(`${WEBROOT_GSM}/${gsmKey}/sites/${siteId}/endpoints?pageSize=500&pageNr=1`, { headers });
      if (!epRes.ok) continue;
      const epData = await epRes.json();
      const endpoints = epData?.Endpoints || [];
      for (const ep of endpoints) {
        if (ep.InfectedNow) {
          alerts.push({
            provider: 'Webroot',
            client_id: clientId,
            client_name: clientName,
            asset_id: null,
            device_name: ep.HostName || 'Unknown',
            external_device_id: ep.EndpointId || ep.HostName || String(siteId),
            alert_type: 'active_infection',
            severity: 'critical',
            message: `Active infection on ${ep.HostName || 'endpoint'}`,
            detected_at: ep.LastInfected && !ep.LastInfected.startsWith('2000') ? new Date(ep.LastInfected).toISOString() : new Date().toISOString(),
            raw_data: { endpoint_id: ep.EndpointId, hostname: ep.HostName, last_infected: ep.LastInfected },
          });
        }
      }
    } catch {}
  }

  return alerts;
}
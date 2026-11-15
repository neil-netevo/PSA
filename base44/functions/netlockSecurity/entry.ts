import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { apiGetAll, getApiConfig } from '../../shared/netlockApi.ts';
import { loggedRun, upsertSnapshots } from '../../shared/securityJobs.ts';

// "NetLock Security Nightly" 02:15: patch compliance, device health and CVE findings per client,
// from the NetLock Public API (GET only). Devices belong to the client their PSA asset
// (rmm_node_id = nl_<id>) belongs to, as set by the NetLock device sync.
//   → SecuritySnapshot (source netlock) and VulnFinding upserts.

const STALE_DAYS = 7;
// Out of mainstream support (Windows 10 ended 14 Oct 2025).
const UNSUPPORTED_OS = /windows\s*(xp|vista|7|8(\.1)?|10)\b|server\s*(2003|2008|2012)|macos\s*(1[0-2])\b|ubuntu\s*(1[0-9]|20)\.\d+/i;
const SEVERITIES = ['critical', 'high', 'medium', 'low'];

const sevOf = (v: any) => {
  const s = String(v?.severity ?? v?.severityName ?? '').toLowerCase();
  if (SEVERITIES.includes(s)) return s;
  const c = Number(v?.cvss ?? v?.cvssScore ?? v?.baseScore ?? v?.score);
  if (!isNaN(c) && c > 0) return c >= 9 ? 'critical' : c >= 7 ? 'high' : c >= 4 ? 'medium' : 'low';
  return 'unknown';
};
const isMissing = (u: any) => !/^(installed|superseded|hidden|declined)$/i.test(String(u.status ?? ''));

async function run(b: any) {
  if (!getApiConfig().url || !getApiConfig().token) throw new Error('NetLock is not configured (NETLOCK_RMM_URL / NETLOCK_RMM_API_TOKEN)');
  const s = b.asServiceRole.entities;
  const [devices, assets, clients] = await Promise.all([
    apiGetAll('/v1/devices'), s.Asset.filter({}, 'name', 5000), s.Client.list('company_name', 5000),
  ]);
  const clientOfNode = new Map<string, string>();
  for (const a of assets) if (a.rmm_node_id && a.client_id) clientOfNode.set(a.rmm_node_id, a.client_id);
  const clientName = new Map<string, string>(clients.map((c: any) => [c.id, c.company_name]));

  const perClient = new Map<string, any[]>();
  for (const d of devices) {
    if (d.deviceClass && d.deviceClass !== 'computer') continue;
    const cid = clientOfNode.get(`nl_${d.id}`);
    if (!cid) continue;
    (perClient.get(cid) ?? perClient.set(cid, []).get(cid))!.push(d);
  }

  const now = new Date().toISOString();
  const staleCut = Date.now() - STALE_DAYS * 86400_000;
  let snapshots = 0, vulnRows = 0, remediated = 0;
  const errors: string[] = [];

  for (const [cid, devs] of perClient) {
    try {
      let compliant = 0, missingSecurity = 0, missingCritical = 0;
      const missingSecurityDevices: string[] = [];
      const cves = new Map<string, any>();
      let deviceErrors = 0;
      for (const d of devs) {
        const name = d.deviceName || `Device ${d.id}`;
        try {
          const updates = await apiGetAll(`/v1/devices/${d.id}/updates`, undefined, 2000);
          const missing = updates.filter(isMissing);
          const inScopeMissing = missing.filter((u) => u.inComplianceScope);
          const sec = missing.filter((u) => /security/i.test(u.updateType || '') || /critical/i.test(u.severity || '') || /critical/i.test(u.updateType || ''));
          if (!inScopeMissing.length) compliant++;
          if (sec.length) { missingSecurity++; missingSecurityDevices.push(name); }
          if (missing.some((u) => /critical/i.test(u.severity || '') || /critical/i.test(u.updateType || ''))) missingCritical++;
        } catch { deviceErrors++; }
        try {
          for (const v of await apiGetAll(`/v1/devices/${d.id}/vulnerabilities`, undefined, 5000)) {
            const cve = String(v.cve ?? v.cveId ?? v.cve_id ?? v.id ?? '').toUpperCase();
            if (!cve) continue;
            const f = cves.get(cve) ?? { cve, title: '', severity: 'unknown', cvss: null, known_exploited: false, devices: new Set<string>() };
            f.title ||= String(v.title ?? v.name ?? v.summary ?? v.description ?? '').slice(0, 300);
            const sv = sevOf(v);
            if (f.severity === 'unknown' || SEVERITIES.indexOf(sv) > -1 && SEVERITIES.indexOf(sv) < SEVERITIES.indexOf(f.severity)) f.severity = sv;
            const c = Number(v.cvss ?? v.cvssScore ?? v.baseScore);
            if (!isNaN(c) && c > (f.cvss ?? -1)) f.cvss = c;
            f.known_exploited ||= !!(v.knownExploited ?? v.kev ?? v.isKnownExploited ?? v.cisaKev);
            f.devices.add(name);
            cves.set(cve, f);
          }
        } catch { deviceErrors++; }
      }

      // Vulnerability findings: upsert what's seen, mark NetLock-only findings no longer seen as remediated.
      const existing = await s.VulnFinding.filter({ client_id: cid }, 'cve', 5000);
      const byCve = new Map<string, any>(existing.map((r: any) => [r.cve, r]));
      for (const f of cves.values()) {
        const devicesList = [...f.devices];
        const row = byCve.get(f.cve);
        const data: any = { client_id: cid, cve: f.cve, title: f.title, severity: f.severity, cvss: f.cvss,
          known_exploited: f.known_exploited, device_count: devicesList.length, devices: devicesList, last_seen: now };
        if (row) {
          data.sources = [...new Set([...(row.sources || []), 'netlock'])];
          if (row.status === 'remediated') { data.status = 'open'; data.remediated_at = null; }
          await s.VulnFinding.update(row.id, data);
        } else {
          await s.VulnFinding.create({ ...data, sources: ['netlock'], first_seen: now, status: 'open' });
        }
        vulnRows++;
      }
      if (!deviceErrors) {
        for (const row of existing) {
          if (row.status !== 'open' || cves.has(row.cve)) continue;
          if ((row.sources || []).some((x: string) => x !== 'netlock')) continue; // another source still owns it
          await s.VulnFinding.update(row.id, { status: 'remediated', remediated_at: now, device_count: 0, devices: [] });
          remediated++;
        }
      }

      const open = [...cves.values()];
      const bySev = Object.fromEntries([...SEVERITIES, 'unknown'].map((k) => [k, open.filter((f) => f.severity === k).length]));
      await upsertSnapshots(b, cid, 'netlock', {
        devices_total: devs.length,
        devices_online: devs.filter((d) => d.online).length,
        devices_offline_7d: devs.filter((d) => !d.lastAccess || Date.parse(d.lastAccess) < staleCut).map((d) => d.deviceName),
        patch_compliant: compliant,
        patch_compliance_pct: devs.length ? Math.round((compliant / devs.length) * 100) : null,
        devices_missing_security: missingSecurity,
        devices_missing_security_list: missingSecurityDevices,
        devices_missing_critical: missingCritical,
        reboot_required: devs.filter((d) => d.rebootRequired).map((d) => d.deviceName),
        update_pending: devs.filter((d) => d.updatePending).length,
        unsupported_os: devs.filter((d) => UNSUPPORTED_OS.test(d.operatingSystem || '')).map((d) => `${d.deviceName} (${d.operatingSystem})`),
        vulns_open: open.length,
        vulns_by_severity: bySev,
        vulns_known_exploited: open.filter((f) => f.known_exploited).length,
        device_errors: deviceErrors,
      });
      snapshots++;
    } catch (e) {
      errors.push(`${clientName.get(cid) || cid}: ${(e as Error).message}`);
    }
  }
  if (errors.length && !snapshots) throw new Error(errors.join('; '));
  return { devices: devices.length, clients: perClient.size, snapshots, vuln_findings: vulnRows, remediated, errors };
}

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const r = await loggedRun(b, 'netlock.security', body.trigger === 'schedule' ? 'schedule' : 'manual', true, () => run(b));
  return Response.json({ success: r.ok, ...r });
});

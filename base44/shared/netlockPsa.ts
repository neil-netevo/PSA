// Keeps the PSA's own records in step with NetLock, through the NetLock Public API:
//   syncTenants  NetLock tenants   → Clients   (netlock_tenant_id)
//   syncDevices  NetLock devices   → Assets    (rmm_node_id = nl_<id>)
//   pollNodes    NetLock devices   → RMMNode + DeviceMetricHistory (dashboards, reports)
//   checkAlertRules  the PSA's own alert rules (NetLockAlertRule) → NetLockAlertFired + email
//
// Used by netlockSync (buttons), netlockAutoSync and netlockPoll (schedules) and netlockCheckAlerts.

import { apiGet as get, apiGetAll, apiPost as post } from './netlockApi.ts';

type Base44 = any;

const svc = (b: Base44) => b.asServiceRole.entities;

export function tenantDisplayName(t: any): string {
  return ((t.company || '').trim() || (t.name || '').trim() || `Tenant ${t.id}`);
}

export function guessAssetType(d: any): string {
  const os = String(d.operatingSystem || d.platform || '').toLowerCase();
  const name = String(d.deviceName || '').toLowerCase();
  if (os.includes('server')) return 'Server';
  if (os.includes('android') || os.includes('ios') || d.deviceClass === 'mobile') return 'Mobile';
  if (d.batteryLevel != null || /laptop|notebook|macbook/.test(name)) return 'Laptop';
  if (os.includes('linux') && /srv|server|nas|aio/.test(name)) return 'Server';
  return 'Desktop';
}

/** Highest disk use in % from the device's disks inventory (NetLock reports usage as % used, capacity in GB). */
export function diskPercent(disks: any[]): number | null {
  const pcts = (disks || [])
    .filter((x) => !/removable|network|cd/i.test(String(x.driveType || '')))
    .map((x) => parseFloat(x.usage))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 100)
    .map((n) => Math.round(n));
  return pcts.length ? Math.max(...pcts) : null;
}

async function setSetting(b: Base44, key: string, value: string) {
  try {
    const existing = await svc(b).AppSetting.filter({ key });
    if (existing[0]) await svc(b).AppSetting.update(existing[0].id, { value });
    else await svc(b).AppSetting.create({ key, category: 'rmm', value });
  } catch { /* best effort */ }
}

export async function syncTenants(b: Base44) {
  const [tenants, locations, clients] = await Promise.all([
    apiGetAll('/v1/tenants'), apiGetAll('/v1/locations'), svc(b).Client.filter({}),
  ]);
  const byTenant: Record<string, any> = {};
  const byName: Record<string, any> = {};
  for (const c of clients) {
    if (c.netlock_tenant_id) byTenant[String(c.netlock_tenant_id)] = c;
    if (c.company_name) byName[c.company_name.toLowerCase().trim()] = c;
  }
  const results = { created: [] as string[], updated: [] as string[], skipped: [] as string[] };
  for (const t of tenants) {
    if (t.pendingDeletion) { results.skipped.push(tenantDisplayName(t)); continue; }
    const name = tenantDisplayName(t);
    const loc = locations.find((l: any) => l.tenantId === t.id);
    const link = { netlock_tenant_id: String(t.id), netlock_tenant_guid: t.guid || '', netlock_location: loc?.name || '' };
    const existing = byTenant[String(t.id)] || byName[name.toLowerCase()];
    if (existing) {
      // Only the NetLock link is refreshed: names, notes and contacts edited in the PSA stay.
      const changed = Object.entries(link).some(([k, v]) => String(existing[k] ?? '') !== v);
      if (changed) { await svc(b).Client.update(existing.id, link); results.updated.push(name); }
      else results.skipped.push(name);
    } else {
      await svc(b).Client.create({
        company_name: name, notes: t.description || '', status: 'Active', client_type: 'Managed Services', ...link,
      });
      results.created.push(name);
    }
  }
  return { success: true, results };
}

export async function syncDevices(b: Base44) {
  const [devices, assets, clients] = await Promise.all([
    apiGetAll('/v1/devices'), svc(b).Asset.filter({}), svc(b).Client.filter({}),
  ]);
  const assetByNode: Record<string, any> = {};
  for (const a of assets) if (a.rmm_node_id) assetByNode[a.rmm_node_id] = a;
  const clientByTenant: Record<string, any> = {};
  for (const c of clients) if (c.netlock_tenant_id) clientByTenant[String(c.netlock_tenant_id)] = c;

  const results = { created: [] as string[], updated: [] as string[], skipped: [] as string[] };
  for (const d of devices) {
    const nodeId = `nl_${d.id}`;
    const client = clientByTenant[String(d.tenantId)];
    const data: Record<string, any> = {
      name: d.deviceName || d.label || `Device ${d.id}`,
      status: d.online ? 'Active' : 'Inactive',
      rmm_node_id: nodeId,
      os: d.operatingSystem || d.platform || '',
      ip_address: d.ipAddressInternal || '',
      mac_address: d.macAddress || '',
      serial_number: d.serialNumber || '',
      custom_data: {
        netlock_id: d.id, netlock_tenant_id: d.tenantId, netlock_location_id: d.locationId,
        netlock_platform: d.platform, agent_version: d.agentVersion, last_seen: d.lastAccess,
        online: !!d.online,
      },
    };
    if (client) data.client_id = client.id;
    const existing = assetByNode[nodeId];
    try {
      if (existing) {
        await svc(b).Asset.update(existing.id, data);
        results.updated.push(data.name);
      } else {
        await svc(b).Asset.create({
          ...data, client_id: client?.id || '', asset_type: guessAssetType(d),
          notes: `NetLock: ${d.tenantName || ''} / ${d.locationName || ''}`,
        });
        results.created.push(data.name);
      }
    } catch { results.skipped.push(data.name); }
  }
  await setSetting(b, 'rmm_last_sync', new Date().toISOString());
  return { success: true, results };
}

export async function pollNodes(b: Base44) {
  const [devices, nodes, clients] = await Promise.all([
    apiGetAll('/v1/devices'), svc(b).RMMNode.filter({}), svc(b).Client.filter({}),
  ]);
  const nodeById: Record<string, any> = {};
  for (const n of nodes) if (n.node_id) nodeById[n.node_id] = n;
  const clientByTenant: Record<string, any> = {};
  for (const c of clients) if (c.netlock_tenant_id) clientByTenant[String(c.netlock_tenant_id)] = c;

  const now = new Date().toISOString();
  const results = { created: 0, updated: 0, errors: 0 };
  const metrics: any[] = [];
  for (const d of devices) {
    const nodeId = `nl_${d.id}`;
    // Disk use comes from inventory (one call per online device; offline ones keep their last value).
    let disk: number | null = nodeById[nodeId]?.disk_usage ?? null;
    if (d.online) {
      try { disk = diskPercent(await apiGetAll(`/v1/devices/${d.id}/inventory/disks`)) ?? disk; } catch { /* keep */ }
    }
    let status = d.online ? 'Online' : 'Offline';
    if (d.online && ((d.cpuUsage ?? 0) > 90 || (d.ramUsage ?? 0) > 95 || (disk ?? 0) > 95)) status = 'Critical';
    else if (d.online && ((d.cpuUsage ?? 0) > 80 || (d.ramUsage ?? 0) > 85 || (disk ?? 0) > 85)) status = 'Warning';
    const data = {
      node_id: nodeId,
      name: d.deviceName || d.label || `Device ${d.id}`,
      client_id: clientByTenant[String(d.tenantId)]?.id || '',
      ip_address: d.ipAddressInternal || '',
      os: d.operatingSystem || d.platform || '',
      agent_version: d.agentVersion || '',
      status,
      last_seen: d.lastAccess || null,
      cpu_usage: d.cpuUsage ?? null,
      ram_usage: d.ramUsage ?? null,
      disk_usage: disk,
      mesh_group: d.groupName && d.groupName !== '-' ? d.groupName : '',
      notes: `Tenant: ${d.tenantName || '—'} | Location: ${d.locationName || '—'}`,
      tags: [d.platform, d.tenantName, d.online ? 'online' : 'offline', d.rebootRequired ? 'reboot-required' : ''].filter(Boolean),
    };
    try {
      if (nodeById[nodeId]) { await svc(b).RMMNode.update(nodeById[nodeId].id, data); results.updated++; }
      else { await svc(b).RMMNode.create(data); results.created++; }
    } catch { results.errors++; }
    if (d.online) metrics.push({ device_id: nodeId, device_name: data.name, recorded_at: now, cpu_percent: d.cpuUsage ?? null, ram_percent: d.ramUsage ?? null, disk_usages: disk != null ? [{ drive: 'max', percent: disk }] : [] });
  }
  if (metrics.length) { try { await svc(b).DeviceMetricHistory.bulkCreate(metrics); } catch { /* best effort */ } }
  // Keep 14 days of history.
  try {
    const cutoff = new Date(Date.now() - 14 * 86400 * 1000).toISOString();
    await svc(b).DeviceMetricHistory.deleteMany({ recorded_at: { $lt: cutoff } });
  } catch { /* best effort */ }
  await setSetting(b, 'rmm_last_poll', now);
  return { success: true, polled_at: now, device_count: devices.length, results };
}

function evaluate(condition: string, threshold: any, value: any): boolean {
  const num = parseFloat(value), thresh = parseFloat(threshold);
  if (condition === 'gt') return num > thresh;
  if (condition === 'lt') return num < thresh;
  if (condition === 'eq') return String(value) === String(threshold);
  if (condition === 'contains') return String(value).toLowerCase().includes(String(threshold).toLowerCase());
  return false;
}

/** The PSA's own alert rules (RMM → Alert Rules), checked against live NetLock data. */
export async function checkAlertRules(b: Base44, sendEmail: (to: string, subject: string, html: string) => Promise<void>) {
  const rules = await svc(b).NetLockAlertRule.filter({ enabled: true });
  if (!rules.length) return { fired: 0, checked: 0, message: 'No active rules' };
  const devices = await apiGetAll('/v1/devices');
  const needDisk = rules.some((r: any) => r.metric === 'disk_usage');
  const needEvents = rules.some((r: any) => r.metric === 'event_keyword');
  const disks: Record<number, number | null> = {};
  if (needDisk) {
    for (const d of devices.filter((x: any) => x.online)) {
      try { disks[d.id] = diskPercent(await apiGetAll(`/v1/devices/${d.id}/inventory/disks`)); } catch { /* skip */ }
    }
  }
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const events = needEvents ? await apiGetAll(`/v1/events?since=${encodeURIComponent(since)}`, undefined, 1000).catch(() => []) : [];

  const now = new Date().toISOString();
  let fired = 0;
  for (const rule of rules) {
    const targets = rule.tenant_id ? devices.filter((d: any) => String(d.tenantId) === String(rule.tenant_id)) : devices;
    for (const d of targets) {
      let value = '', message = '';
      if (rule.metric === 'device_offline') {
        const v = d.online ? 'online' : 'offline';
        if (evaluate(rule.condition || 'eq', rule.threshold || 'offline', v)) { value = v; message = `Device "${d.deviceName}" is offline (last seen ${d.lastAccess || 'never'}).`; }
      } else if (['cpu_usage', 'ram_usage', 'disk_usage'].includes(rule.metric)) {
        if (!d.online) continue;
        const v = rule.metric === 'cpu_usage' ? d.cpuUsage : rule.metric === 'ram_usage' ? d.ramUsage : disks[d.id];
        if (v == null) continue;
        if (evaluate(rule.condition, rule.threshold, v)) {
          value = String(v);
          const label = ({ cpu_usage: 'CPU', ram_usage: 'RAM', disk_usage: 'Disk' } as any)[rule.metric];
          message = `${label} usage on "${d.deviceName}" is ${v}% (rule: ${rule.condition} ${rule.threshold}%).`;
        }
      } else if (rule.metric === 'event_keyword') {
        const ev = events.find((e: any) => e.deviceId === d.id && evaluate('contains', rule.threshold, `${e.title || ''} ${e.description || ''}`));
        if (ev) { value = String(ev.title || '').slice(0, 100); message = `Event matching "${rule.threshold}" on "${d.deviceName}": ${String(ev.title || ev.description || '').slice(0, 150)}`; }
      }
      if (!message) continue;
      const open = await svc(b).NetLockAlertFired.filter({ rule_id: rule.id, device_id: String(d.id), acknowledged: false });
      if (open.length) continue;
      await svc(b).NetLockAlertFired.create({
        rule_id: rule.id, rule_name: rule.name, device_id: String(d.id), device_name: d.deviceName,
        tenant_name: d.tenantName || '', metric: rule.metric, value, message, email_sent: false, acknowledged: false,
      });
      if (rule.notify_email) {
        try {
          await sendEmail(rule.notify_email, `[RMM alert] ${rule.name} — ${d.deviceName}`,
            `<p><strong>Rule:</strong> ${rule.name}</p><p><strong>Device:</strong> ${d.deviceName} (${d.tenantName || ''})</p><p>${message}</p><p><em>${now}</em></p>`);
        } catch { /* email is best effort */ }
      }
      fired++;
    }
    await svc(b).NetLockAlertRule.update(rule.id, { last_checked: now });
  }
  return { fired, checked: rules.length, devices: devices.length };
}

/**
 * The NetLock tenant for a PSA client, created (with a default location) if the client
 * hasn't got one yet. Optionally assigns a policy to the tenant by name.
 * Returns { tenant, location, created }.
 */
export async function ensureTenantForClient(b: Base44, client: any, opts: { name?: string; contactPerson?: string; policyName?: string } = {}) {
  let tenant: any = null;
  if (client?.netlock_tenant_id) {
    tenant = await get(`/v1/tenants/${parseInt(client.netlock_tenant_id)}`).catch(() => null);
    if (tenant?.pendingDeletion) tenant = null;
  }
  const name = (opts.name || client?.company_name || '').trim();
  // Some clients carry a tenant ID from another NetLock server (ClickIT's), and that number can belong
  // to a different client's tenant on ours. Only trust the ID when the GUID (or, with no GUID, the name) agrees.
  if (tenant) {
    const sameName = (t: any) => [t.name, t.company].some((n: string) => (n || '').trim().toLowerCase() === name.toLowerCase());
    if (client.netlock_tenant_guid ? tenant.guid !== client.netlock_tenant_guid : !(name && sameName(tenant))) tenant = null;
  }
  let created = false;
  if (!tenant) {
    if (!name) throw new Error('The client has no company name to use for the NetLock tenant.');
    const all = await apiGetAll('/v1/tenants');
    tenant = all.find((t: any) => !t.pendingDeletion && [t.name, t.company].some((n: string) => (n || '').trim().toLowerCase() === name.toLowerCase()));
    if (!tenant) {
      tenant = await post('/v1/tenants', undefined, {
        name, company: name, description: client?.notes ? String(client.notes).slice(0, 500) : `Client: ${name}`,
        ...(opts.contactPerson ? { contactPersonOne: opts.contactPerson } : {}),
      });
      // The create answers { id, created }: read the tenant back for its name and guid.
      tenant = (await get(`/v1/tenants/${tenant.id}`).catch(() => null)) || { ...tenant, name, company: name };
      created = true;
    }
  }
  let locations = await apiGetAll(`/v1/locations?tenantId=${tenant.id}`);
  let location = locations[0];
  if (!location) {
    const locName = (client?.location && client.location.trim() && client.location.trim() !== '-') ? client.location.trim() : (client?.company_name ? 'Office' : 'Home');
    location = await post('/v1/locations', undefined, { tenantId: tenant.id, name: locName, description: `Default location for ${name || tenant.name}` });
    location = (await get(`/v1/locations/${location.id}`).catch(() => null)) || { ...location, name: locName };
    locations = [location];
  }
  if (client?.id && String(client.netlock_tenant_id || '') !== String(tenant.id)) {
    await svc(b).Client.update(client.id, {
      netlock_tenant_id: String(tenant.id), netlock_tenant_guid: tenant.guid || '', netlock_location: location?.name || '',
      client_type: client.client_type || 'Managed Services',
    });
  }
  let policy: string | null = null;
  if (opts.policyName && created) {
    const policies = await apiGetAll('/v1/policies');
    const p = policies.find((x: any) => x.name.toLowerCase() === opts.policyName!.toLowerCase())
      || policies.find((x: any) => x.name.toLowerCase().includes(opts.policyName!.toLowerCase()));
    if (p) {
      await post(`/v1/policies/${p.id}/assign`, undefined, {
        name: `${tenant.name} – ${p.name}`, conditions: [{ type: 'tenant', tenantId: tenant.id }], enabled: true,
      });
      policy = p.name;
    }
  }
  return { tenant, location, created, policy };
}

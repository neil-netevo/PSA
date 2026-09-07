/**
 * NetLock RMM Public API shared client.
 * Used by both netlockRMM and netlockMySQL backend functions.
 * Auth: Bearer token created in NetLock Console → Settings → API tokens.
 */

export function getApiConfig() {
  const url = (Deno.env.get("NETLOCK_RMM_URL") || "").replace(/\/$/, "");
  const token = Deno.env.get("NETLOCK_RMM_API_TOKEN");
  return { url, token };
}

export async function apiGet(path: string, token: string) {
  const { url } = getApiConfig();
  const res = await fetch(`${url}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`API ${res.status} on ${path}: ${detail.slice(0, 300)}`);
  }
  return res.json();
}

export async function apiPost(path: string, token: string, body: any = {}) {
  const { url } = getApiConfig();
  const res = await fetch(`${url}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`API ${res.status} on ${path}: ${detail.slice(0, 300)}`);
  }
  return res.json();
}

export async function apiPatch(path: string, token: string, body: any = {}) {
  const { url } = getApiConfig();
  const res = await fetch(`${url}${path}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`API ${res.status} on ${path}: ${detail.slice(0, 300)}`);
  }
  return res.json();
}

export async function apiDelete(path: string, token: string) {
  const { url } = getApiConfig();
  const res = await fetch(`${url}${path}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`API ${res.status} on ${path}: ${detail.slice(0, 300)}`);
  }
  // DELETE may return empty body
  const text = await res.text().catch(() => "");
  if (!text) return { success: true };
  try { return JSON.parse(text); } catch { return { success: true }; }
}

export function toArray(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (!data) return [];
  return data.items || data.data || data.results || data.values || [];
}

/**
 * Map a REST API device (camelCase) to the MySQL-style shape (snake_case)
 * that the frontend components expect.
 */
export function mapDevice(d: any) {
  return {
    id: d.id,
    device_name: d.deviceName || d.label || "",
    tenant_id: d.tenantId,
    tenant_name: d.tenantName || "",
    location_id: d.locationId,
    location_name: d.locationName || "",
    group_id: d.groupId,
    group_name: d.groupName || "",
    platform: d.platform || "",
    device_class: d.deviceClass,
    agent_version: d.agentVersion || "",
    last_access: d.lastAccess || "",
    online: d.online ? 1 : 0,
    authorized: d.authorized ? 1 : 0,
    blacklisted: d.blacklisted ? 1 : 0,
    synced: d.online ? 1 : 0,
    operating_system: d.operatingSystem || "",
    cpu_usage: d.cpuUsage,
    ram_usage: d.ramUsage,
    ip_address_internal: d.ipAddressInternal || "",
    ip_address_external: d.ipAddressExternal || "",
    hwid: d.serialNumber || "",
    serial_number: d.serialNumber || "",
    manufacturer: d.manufacturer || "",
    model: d.model || "",
    domain: d.domain || "",
    architecture: d.architecture || "",
    antivirus_solution: d.antivirusSolution || "",
    firewall_status: d.firewallStatus || "",
    cpu: d.cpu || "",
    ram: d.ram || "",
    gpu: d.gpu || "",
    mainboard: d.mainboard || "",
    tpm: d.tpm || "",
    notes: d.notes || "",
    last_active_user: d.lastActiveUser || "",
    last_boot: d.lastBoot || "",
    timezone: d.timezone || "",
    update_pending: d.updatePending ? 1 : 0,
    reboot_required: d.rebootRequired ? 1 : 0,
    battery_level: d.batteryLevel,
    custom_fields: d.customFields || {},
    // Construct info object for compatibility with old MySQL-based frontend code
    info: {
      OperatingSystem: d.operatingSystem || "",
      CpuUsage: d.cpuUsage,
      RamUsage: d.ramUsage,
      IpAddresses: d.ipAddressInternal ? [d.ipAddressInternal] : [],
    },
  };
}

/**
 * Map a REST API event to the MySQL-style shape.
 */
export function mapEvent(ev: any) {
  return {
    id: ev.id,
    device_id: ev.deviceId,
    device_name: ev.deviceName || "",
    tenant_id: ev.tenantId,
    tenant_name: ev.tenantName || "",
    location_id: ev.locationId,
    location_name: ev.locationName || "",
    date: ev.date || "",
    severity: ev.severity || "",
    severity_level: ev.severityLevel,
    type: ev.type || "",
    title: ev.title || "",
    description: ev.description || "",
    message: ev.description || ev.title || "",
    read: ev.read ? 1 : 0,
    hidden: ev.hidden ? 1 : 0,
    reported_by: ev.reportedBy || "",
  };
}

/**
 * Map a REST API tenant to the MySQL-style shape with name_decoded.
 */
export function mapTenant(t: any) {
  const displayName = (t.company && t.company.trim()) || (t.name && t.name.trim()) || `Tenant ${t.id}`;
  return {
    id: t.id,
    guid: t.guid || "",
    name: t.name || "",
    name_decoded: displayName,
    company: t.company || "",
    description: t.description || "",
    date: t.createdAt || "",
    author: "",
    pending_deletion: t.pendingDeletion || false,
    pending_deletion_at: t.pendingDeletionAt || "",
  };
}

/**
 * Map a REST API location to the MySQL-style shape.
 */
export function mapLocation(l: any) {
  return {
    id: l.id,
    tenant_id: l.tenantId,
    guid: l.guid || "",
    name: l.name || "",
    description: l.description || "",
    date: l.createdAt || "",
    author: "",
  };
}
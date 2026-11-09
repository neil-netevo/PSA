// Front-end access to NetLock RMM, through the server's `netlock` function (the API token
// stays on the server). Paths are NetLock Public API paths, e.g. nlGet("/v1/devices/12").
//
//   nlGet(path, params)        one call            nlAll(path, params)  every item of a list
//   nlPost / nlPatch / nlPut / nlDelete(path, body)
//   nlOverview()               dashboard figures   nlTest()             connection check
//   runDeviceAction(id, verb, body) → { actionId, … }; waitForAction(actionId) polls it
//
// Errors throw an Error whose .code is NetLock's (device_offline, insufficient_scope…).

import { base44 } from "@/api/base44Client";

function qs(params) {
  if (!params) return "";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "" || v === "all") continue;
    p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

async function call(payload) {
  let res;
  try {
    res = await base44.functions.invoke("netlock", payload);
  } catch (e) {
    const msg = e?.response?.data?.error || e?.message || String(e);
    const err = new Error(msg);
    err.code = e?.response?.data?.code;
    throw err;
  }
  const d = res?.data;
  if (!d?.success) {
    const err = new Error(d?.error || "NetLock request failed");
    err.code = d?.code;
    err.status = d?.status;
    throw err;
  }
  return d;
}

export const nlGet = async (path, params) => (await call({ action: "api", method: "GET", path: path + qs(params) })).data;
export const nlAll = async (path, params, max) => (await call({ action: "api", method: "GET", path: path + qs(params), all: true, max })).items;
export const nlPost = async (path, body = {}, idempotencyKey) => (await call({ action: "api", method: "POST", path, body, idempotencyKey })).data;
export const nlPatch = async (path, body = {}) => (await call({ action: "api", method: "PATCH", path, body })).data;
export const nlPut = async (path, body = {}) => (await call({ action: "api", method: "PUT", path, body })).data;
export const nlDelete = async (path) => (await call({ action: "api", method: "DELETE", path })).data;
export const nlOverview = () => call({ action: "overview" });
export const nlTest = () => call({ action: "test" });
export const nlPatchUpdate = (updateIds, deviceIds, rebootMode) => call({ action: "patch_update", updateIds, deviceIds, rebootMode });

export const items = (d) => (Array.isArray(d) ? d : d?.items || []);

// ── Device actions ────────────────────────────────────────────────────────────

/** verb: reboot | shutdown | wake-on-lan | sync | run-script | run-command | patch-now */
export async function runDeviceAction(deviceId, verb, body = {}) {
  return nlPost(`/v1/devices/${deviceId}/actions/${verb}`, body);
}

/** Same for several devices at once: { ids, ...body }. Returns per-device results. */
export async function runBulkAction(ids, verb, body = {}) {
  return nlPost(`/v1/devices/bulk/actions/${verb}`, { ids, ...body });
}

export function actionIdOf(r) {
  return r?.actionId ?? r?.action?.id ?? r?.id ?? null;
}

const DONE = /complete|completed|succeeded|success|done|finished|failed|error|timeout|timed_out|expired|cancel/i;

/** Polls GET /v1/device-actions/{id} until it finishes (or the time runs out). */
export async function waitForAction(actionId, { timeoutMs = 120000, intervalMs = 2500, onUpdate } = {}) {
  const until = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < until) {
    try {
      last = await nlGet(`/v1/device-actions/${actionId}`);
      onUpdate?.(last);
      const st = String(last?.status ?? last?.state ?? "");
      if (DONE.test(st) || last?.output != null || last?.result != null || last?.completedAt || last?.finishedAt) return last;
    } catch (e) {
      if (e.code === "not_found") return last;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return last;
}

export function actionOutput(a) {
  if (!a) return "";
  const out = a.output ?? a.result ?? a.response ?? "";
  return typeof out === "string" ? out : JSON.stringify(out, null, 2);
}

// ── Display helpers ───────────────────────────────────────────────────────────

export function platformLabel(p) {
  const v = String(p || "").toLowerCase();
  return { windows: "Windows", linux: "Linux", macos: "macOS", android: "Android", ios: "iOS", system: "Any" }[v] || p || "—";
}

export function timeAgo(iso) {
  if (!iso) return "never";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)} days ago`;
  return new Date(iso).toLocaleDateString("en-GB");
}

export function fmtDate(iso, withTime = true) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return withTime ? d.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : d.toLocaleDateString("en-GB");
}

export const SEVERITY = {
  critical: { label: "Critical", cls: "bg-red-500/15 text-red-600 border-red-500/30" },
  high: { label: "High", cls: "bg-orange-500/15 text-orange-600 border-orange-500/30" },
  important: { label: "Important", cls: "bg-orange-500/15 text-orange-600 border-orange-500/30" },
  moderate: { label: "Moderate", cls: "bg-amber-500/15 text-amber-600 border-amber-500/30" },
  medium: { label: "Medium", cls: "bg-amber-500/15 text-amber-600 border-amber-500/30" },
  low: { label: "Low", cls: "bg-sky-500/15 text-sky-600 border-sky-500/30" },
};
export function severityOf(s) {
  const k = String(s || "").toLowerCase();
  return SEVERITY[k] || { label: s ? String(s)[0].toUpperCase() + String(s).slice(1) : "—", cls: "bg-muted text-muted-foreground border-border" };
}

export const EVENT_TYPES = {
  0: "Antivirus", 1: "Job", 2: "Sensor", 4: "Device uptime", 5: "Website uptime", 6: "Port scanner",
  7: "SNMP discovery", 8: "Remote shell", 10: "Patch management", 11: "Device authorisation", 12: "Device country", 13: "Rate limiting",
};

export const DEFAULT_CONSOLE_URL = "https://nl-webconsole.netevo.co.uk";

/** NetLock device (camelCase) in the older snake_case shape some PSA screens still read. */
export function toLegacyDevice(d) {
  return {
    ...d,
    id: d.id,
    device_name: d.deviceName || d.label || "",
    tenant_id: d.tenantId,
    tenant_name: d.tenantName || "",
    location_id: d.locationId,
    location_name: d.locationName || "",
    group_name: d.groupName && d.groupName !== "-" ? d.groupName : "",
    platform: platformLabel(d.platform),
    operating_system: d.operatingSystem || "",
    online: d.online ? 1 : 0,
    last_access: d.lastAccess || "",
    cpu_usage: d.cpuUsage,
    ram_usage: d.ramUsage,
    ip_address_internal: d.ipAddressInternal || "",
    hwid: d.serialNumber || "",
    agent_version: d.agentVersion || "",
    info: {
      OperatingSystem: d.operatingSystem || "",
      CpuUsage: d.cpuUsage,
      RamUsage: d.ramUsage,
      IpAddresses: d.ipAddressInternal ? [d.ipAddressInternal] : [],
    },
  };
}

export function tenantName(t) {
  return (t?.company || "").trim() || (t?.name || "").trim() || `Tenant ${t?.id}`;
}

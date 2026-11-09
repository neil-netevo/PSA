import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import {
  getApiConfig, apiRequest, apiGet, apiGetAll, apiPost, toArray, NetLockApiError,
} from '../../shared/netlockApi.ts';

// The RMM section's single route to the NetLock RMM Public API (https://nl-backend…/v1).
//
//   { action: "api", method, path, body?, all? }   one allow-listed API call (all=true pages
//                                                  through every item of a list)
//   { action: "overview" }                          dashboard figures in one round trip
//   { action: "patch_update", updateIds, deviceIds? } install chosen updates on every
//                                                  connected device that has them available
//   { action: "test" }                              settings page connection check
//
// The token never leaves the server. Reads are open to staff; changes need a technician or
// above; the few calls that remove agents or edit what runs on every device need an admin.

const STAFF = ['admin', 'manager', 'technician', 'billing', 'sales'];
const WRITERS = ['admin', 'manager', 'technician'];

// Calls the PSA never makes: secrets, the instance itself, accounts and tokens.
const BLOCKED = [
  /\/bitlocker\/recovery-keys/,
  /^\/v1\/(platform\/maintenance-mode|roles|users|accounts|api-tokens|tokens|webhooks|notifications|branding|llm)/,
  /\/uninstall-agent/,
];
// Changes only an admin may make.
const ADMIN_ONLY: Array<[string, RegExp]> = [
  ['DELETE', /^\/v1\/tenants\/\d+$/],
  ['DELETE', /^\/v1\/locations\/\d+$/],
  ['POST', /^\/v1\/devices\/\d+\/actions\/patch-uninstall$/],
  ['DELETE', /^\/v1\/devices\/\d+$/],
  ['POST', /^\/v1\/devices\/bulk\/delete$/],
  ['PUT', /^\/v1\/policies\/\d+\/settings$/],
  ['POST', /^\/v1\/scripts$/],
  ['PATCH', /^\/v1\/scripts\/\d+$/],
  ['DELETE', /^\/v1\/policies\/\d+$/],
];

// Reads that can expose credentials (script bodies) are for technicians and above.
const SENSITIVE_READS = [/^\/v1\/scripts\/\d+$/, /^\/v1\/jobs\/\d+$/, /^\/v1\/agent-packages\/\d+\/installer-url$/];

function fail(status: number, error: string, extra: Record<string, unknown> = {}) {
  return Response.json({ success: false, error, ...extra }, { status });
}

function apiError(e: unknown) {
  if (e instanceof NetLockApiError) {
    // Pass NetLock's own reason (device_offline, already_running, insufficient_scope…) through
    // with a 200 so the page can show it; the SDK would otherwise turn it into a bare exception.
    return Response.json({ success: false, error: friendly(e), code: e.code, status: e.status });
  }
  return fail(502, (e as Error).message || String(e));
}

function friendly(e: NetLockApiError): string {
  switch (e.code) {
    case 'device_offline': return 'The device is offline, so it can’t take this action right now.';
    case 'already_running': return 'An update installation is already running on this device.';
    case 'insufficient_scope': return `The PSA’s NetLock API token isn’t allowed to do this (${e.detail}). Add the scope to the token in the NetLock console.`;
    case 'feature_disabled': return 'The NetLock Public API is switched off on the server.';
    case 'unsupported_platform': return 'That script is for a different operating system from this device.';
    case 'duplicate_name': return 'That name is already used in NetLock.';
    case 'not_found': return 'NetLock couldn’t find that item (it may have been deleted).';
    default: return e.detail || e.message;
  }
}

async function overview() {
  const [devices, compliance, summary, version] = await Promise.all([
    apiGetAll('/v1/devices'),
    apiGet('/v1/patch-compliance').catch(() => null),
    apiGet('/v1/events/summary').catch(() => null),
    apiGet('/v1/version').catch(() => null),
  ]);
  const unread = { critical: 0, high: 0, moderate: 0, low: 0 } as Record<string, number>;
  for (const s of toArray(summary)) unread[s.severity] = (unread[s.severity] || 0) + (s.unread || 0);
  return {
    success: true,
    version,
    devices,
    counts: {
      total: devices.length,
      online: devices.filter((d: any) => d.online).length,
      reboot_required: devices.filter((d: any) => d.rebootRequired).length,
      update_pending: devices.filter((d: any) => d.updatePending).length,
      unauthorized: devices.filter((d: any) => !d.authorized).length,
    },
    compliance,
    unread,
    event_summary: toArray(summary),
  };
}

/** Patch Now for chosen updates on every connected device that reports them as available. */
async function patchUpdate(updateIds: string[], deviceIds?: number[], rebootMode?: string) {
  const want = new Set(updateIds.map(String));
  let devices = await apiGetAll('/v1/devices?online=true');
  if (deviceIds?.length) devices = devices.filter((d: any) => deviceIds.includes(d.id));
  const results: any[] = [];
  for (const d of devices) {
    try {
      const avail = await apiGetAll(`/v1/devices/${d.id}/updates?status=available`);
      const ids = avail.map((u: any) => String(u.updateId)).filter((id: string) => want.has(id));
      if (!ids.length) continue;
      const r = await apiPost(`/v1/devices/${d.id}/actions/patch-now`, undefined, { updateIds: ids, ...(rebootMode ? { rebootMode } : {}) });
      results.push({ deviceId: d.id, deviceName: d.deviceName, ok: true, updateIds: ids, job: r });
    } catch (e) {
      results.push({ deviceId: d.id, deviceName: d.deviceName, ok: false, error: e instanceof NetLockApiError ? friendly(e) : (e as Error).message });
    }
  }
  return { success: true, started: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results };
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return fail(401, 'Unauthorized');
  if (!STAFF.includes(user.role)) return fail(403, 'Forbidden');

  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const { action } = body;

  const { url, token } = getApiConfig();
  if (!url || !token) {
    return fail(500, 'NetLock isn’t set up: add NETLOCK_RMM_URL (https://nl-backend.netevo.co.uk) and NETLOCK_RMM_API_TOKEN to .env, then restart the app.');
  }

  try {
    if (action === 'test') {
      const [me, version] = await Promise.all([apiGet('/v1/me'), apiGet('/v1/version').catch(() => null)]);
      return Response.json({
        success: true, server: url, token_name: me?.name, account: me?.accountUsername,
        scopes: me?.scopes?.length ?? 0, expires_at: me?.expiresAt, version: version?.productVersion,
        message: `Connected to NetLock ${version?.productVersion || ''} as token “${me?.name || '?'}”`.trim(),
      });
    }

    if (action === 'overview') return Response.json(await overview());

    if (action === 'patch_update') {
      if (!WRITERS.includes(user.role)) return fail(403, 'Only technicians and admins can install updates.');
      const ids = (body.updateIds || []).filter(Boolean);
      if (!ids.length) return fail(400, 'updateIds required');
      return Response.json(await patchUpdate(ids, body.deviceIds, body.rebootMode));
    }

    if (action === 'api') {
      const method = String(body.method || 'GET').toUpperCase();
      const path = String(body.path || '');
      if (!/^\/v1\/[A-Za-z0-9\-_/{}.]*(\?.*)?$/.test(path) || path.includes('..')) return fail(400, 'Bad path');
      if (!['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) return fail(400, 'Bad method');
      const bare = path.split('?')[0];
      if (BLOCKED.some((re) => re.test(bare))) return fail(403, 'The PSA doesn’t use that part of the NetLock API.');
      if (method === 'GET' && SENSITIVE_READS.some((re) => re.test(bare)) && !WRITERS.includes(user.role)) {
        return fail(403, 'Only technicians and admins can see this (scripts and installer links can hold credentials).');
      }
      if (method !== 'GET') {
        if (!WRITERS.includes(user.role)) return fail(403, 'Only technicians and admins can make changes in NetLock.');
        if (ADMIN_ONLY.some(([m, re]) => m === method && re.test(bare)) && user.role !== 'admin') {
          return fail(403, 'Only an admin can do that.');
        }
      }
      if (method === 'GET' && body.all) {
        return Response.json({ success: true, items: await apiGetAll(path, undefined, body.max || 5000) });
      }
      const data = await apiRequest(method, path, undefined, method === 'GET' || method === 'DELETE' ? undefined : (body.body ?? {}),
        { idempotencyKey: body.idempotencyKey });
      return Response.json({ success: true, data });
    }

    return fail(400, `Unknown action ${action}`);
  } catch (e) {
    console.error('netlock', action, body?.method, body?.path, (e as Error).message);
    return apiError(e);
  }
});

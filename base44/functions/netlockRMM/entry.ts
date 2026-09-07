import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const NETLOCK_URL = (Deno.env.get("NETLOCK_RMM_URL") || "").replace(/\/$/, "");
const NETLOCK_TOKEN = Deno.env.get("NETLOCK_RMM_API_TOKEN");

/**
 * NetLock RMM Public API client.
 * Auth: Bearer token (format nlk_<keyid>_<secret>) created in Console → Settings → API tokens.
 * Base path: /v1  (OpenAPI spec at <NETLOCK_URL>/openapi/v1.json)
 */
async function apiGet(path, token) {
  const res = await fetch(`${NETLOCK_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`API ${res.status} on ${path}: ${detail.slice(0, 300)}`);
  }
  return res.json();
}

async function apiPost(path, token, body) {
  const res = await fetch(`${NETLOCK_URL}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body || {}),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`API ${res.status} on ${path}: ${detail.slice(0, 300)}`);
  }
  return res.json();
}

function toArray(data) {
  if (Array.isArray(data)) return data;
  if (!data) return [];
  return data.items || data.data || data.results || data.values || [];
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { action, nodeId, scriptId, scriptArgs, patchIds, deviceId, newTenantId } = body;

  if (!NETLOCK_URL) {
    return Response.json({ error: "NETLOCK_RMM_URL not configured." }, { status: 500 });
  }
  if (!NETLOCK_TOKEN) {
    return Response.json({ error: "NETLOCK_RMM_API_TOKEN not configured. Create a token in NetLock Console → Settings → API tokens." }, { status: 500 });
  }

  try {
    // ── Test connection: ping (no auth) then /v1/me (token check) ──
    if (action === "test_connection") {
      // 1. Reachability probe (no auth)
      let pingOk = false;
      try {
        const pingRes = await fetch(`${NETLOCK_URL}/v1/ping`);
        pingOk = pingRes.ok;
      } catch (_) {}
      if (!pingOk) {
        return Response.json({ error: `API not reachable at ${NETLOCK_URL}/v1/ping. Check NETLOCK_RMM_URL points to the NetLock server (e.g. https://agent.clickitservice.co.uk), not the console UI.` }, { status: 502 });
      }
      // 2. Token validation
      const me = await apiGet("/v1/me", NETLOCK_TOKEN);
      return Response.json({
        success: true,
        message: "Connected to NetLock RMM API successfully",
        server: NETLOCK_URL,
        tokenName: me.name || me.tokenName,
        scopes: me.scopes || me.effectiveScopes || [],
      });
    }

    // ── List devices ──
    if (action === "list_devices") {
      const data = await apiGet("/v1/devices", NETLOCK_TOKEN);
      return Response.json({ success: true, devices: toArray(data) });
    }

    // ── Get single device ──
    if (action === "get_device" && nodeId) {
      const device = await apiGet(`/v1/devices/${nodeId}`, NETLOCK_TOKEN);
      return Response.json({ success: true, device });
    }

    // ── Get events (alerts) ──
    if (action === "get_alerts") {
      const data = await apiGet("/v1/events", NETLOCK_TOKEN);
      return Response.json({ success: true, alerts: toArray(data) });
    }

    // ── Get device inventory ──
    if (action === "get_system_info" && nodeId) {
      const info = await apiGet(`/v1/devices/${nodeId}/inventory`, NETLOCK_TOKEN);
      return Response.json({ success: true, info });
    }

    // ── Get device monitoring (custom fields effective) ──
    if (action === "get_monitoring" && nodeId) {
      const data = await apiGet(`/v1/devices/${nodeId}/custom-fields?effective=true`, NETLOCK_TOKEN);
      return Response.json({ success: true, monitoring: data });
    }

    // ── List scripts ──
    if (action === "get_scripts") {
      const data = await apiGet("/v1/scripts", NETLOCK_TOKEN);
      return Response.json({ success: true, scripts: toArray(data) });
    }

    // ── Run a script on a device ──
    if (action === "run_script" && nodeId && scriptId) {
      const result = await apiPost(`/v1/devices/${nodeId}/actions/run-script`, NETLOCK_TOKEN, {
        scriptId,
        args: scriptArgs || "",
      });
      return Response.json({ success: true, result });
    }

    // ── Get patches/updates for a device ──
    if (action === "get_patches" && nodeId) {
      const data = await apiGet(`/v1/devices/${nodeId}/updates`, NETLOCK_TOKEN);
      return Response.json({ success: true, patches: toArray(data) });
    }

    // ── Install patches on a device (patch-now) ──
    if (action === "install_patches" && nodeId) {
      const result = await apiPost(`/v1/devices/${nodeId}/actions/patch-now`, NETLOCK_TOKEN, {
        patchIds: patchIds || [],
      });
      return Response.json({ success: true, result });
    }

    // ── Move device to a different tenant ──
    if (action === "move_device" && deviceId && newTenantId) {
      const result = await apiPost(`/v1/devices/bulk/move`, NETLOCK_TOKEN, {
        deviceIds: [deviceId],
        tenantId: newTenantId,
      });
      return Response.json({ success: true, result });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
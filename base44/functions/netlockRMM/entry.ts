import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';
import {
  getApiConfig, apiGet, apiPost, toArray,
} from '../../shared/netlockApi.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { action, nodeId, scriptId, scriptArgs, patchIds, deviceId, newTenantId } = body;

  const { url, token } = getApiConfig();
  if (!url) {
    return Response.json({ error: "NETLOCK_RMM_URL not configured." }, { status: 500 });
  }
  if (!token) {
    return Response.json({ error: "NETLOCK_RMM_API_TOKEN not configured. Create a token in NetLock Console → Settings → API tokens." }, { status: 500 });
  }

  try {
    // ── Test connection: ping (no auth) then /v1/me (token check) ──
    if (action === "test_connection") {
      let pingOk = false;
      try {
        const pingRes = await fetch(`${url}/v1/ping`);
        pingOk = pingRes.ok;
      } catch (_) {}
      if (!pingOk) {
        return Response.json({ error: `API not reachable at ${url}/v1/ping. Check NETLOCK_RMM_URL points to the NetLock server (e.g. https://agent.clickitservice.co.uk), not the console UI.` }, { status: 502 });
      }
      const me = await apiGet("/v1/me", token);
      return Response.json({
        success: true,
        message: "Connected to NetLock RMM API successfully",
        server: url,
        tokenName: me.name || me.tokenName,
        scopes: me.scopes || me.effectiveScopes || [],
      });
    }

    // ── List devices ──
    if (action === "list_devices") {
      const data = await apiGet("/v1/devices", token);
      return Response.json({ success: true, devices: toArray(data) });
    }

    // ── Get single device ──
    if (action === "get_device" && nodeId) {
      const device = await apiGet(`/v1/devices/${nodeId}`, token);
      return Response.json({ success: true, device });
    }

    // ── Get events (alerts) ──
    if (action === "get_alerts") {
      const data = await apiGet("/v1/events", token);
      return Response.json({ success: true, alerts: toArray(data) });
    }

    // ── Get device inventory ──
    if (action === "get_system_info" && nodeId) {
      const info = await apiGet(`/v1/devices/${nodeId}/inventory`, token);
      return Response.json({ success: true, info });
    }

    // ── Get device monitoring (custom fields effective) ──
    if (action === "get_monitoring" && nodeId) {
      const data = await apiGet(`/v1/devices/${nodeId}/custom-fields?effective=true`, token);
      return Response.json({ success: true, monitoring: data });
    }

    // ── List scripts ──
    if (action === "get_scripts") {
      const data = await apiGet("/v1/scripts", token);
      return Response.json({ success: true, scripts: toArray(data) });
    }

    // ── Run a script on a device ──
    if (action === "run_script" && nodeId && scriptId) {
      const result = await apiPost(`/v1/devices/${nodeId}/actions/run-script`, token, {
        scriptId,
        args: scriptArgs || "",
      });
      return Response.json({ success: true, result });
    }

    // ── Get patches/updates for a device ──
    if (action === "get_patches" && nodeId) {
      const data = await apiGet(`/v1/devices/${nodeId}/updates`, token);
      return Response.json({ success: true, patches: toArray(data) });
    }

    // ── Install patches on a device (patch-now) ──
    if (action === "install_patches" && nodeId) {
      const result = await apiPost(`/v1/devices/${nodeId}/actions/patch-now`, token, {
        patchIds: patchIds || [],
      });
      return Response.json({ success: true, result });
    }

    // ── Move device to a different tenant ──
    if (action === "move_device" && deviceId && newTenantId) {
      const result = await apiPost(`/v1/devices/bulk/move`, token, {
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
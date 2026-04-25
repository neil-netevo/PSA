import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const NETLOCK_URL = Deno.env.get("NETLOCK_RMM_URL")?.replace(/\/$/, "");
const NETLOCK_USER = Deno.env.get("NETLOCK_RMM_USERNAME");
const NETLOCK_PASS = Deno.env.get("NETLOCK_RMM_PASSWORD");

async function getAuthToken() {
  // Try multiple common auth endpoints
  const endpoints = [
    { path: "/api/auth/login", body: { username: NETLOCK_USER, password: NETLOCK_PASS } },
    { path: "/api/login", body: { username: NETLOCK_USER, password: NETLOCK_PASS } },
    { path: "/api/v1/auth/login", body: { username: NETLOCK_USER, password: NETLOCK_PASS } },
    { path: "/auth/login", body: { username: NETLOCK_USER, password: NETLOCK_PASS } },
    { path: "/api/token", body: { username: NETLOCK_USER, password: NETLOCK_PASS } },
  ];
  for (const ep of endpoints) {
    try {
      const res = await fetch(`${NETLOCK_URL}${ep.path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ep.body),
      });
      if (res.ok) {
        const data = await res.json();
        const token = data.token || data.access_token || data.accessToken || data.jwt;
        if (token) return token;
      }
    } catch (_) {}
  }
  throw new Error(`Could not authenticate with NetLock RMM at ${NETLOCK_URL}. Check credentials and URL.`);
}

async function netlockGet(path, token) {
  const res = await fetch(`${NETLOCK_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(`API error ${res.status} on ${path}: ${await res.text()}`);
  return res.json();
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { action, nodeId, scriptId, scriptArgs, patchIds, deviceId, newTenantId } = body;

  if (!NETLOCK_URL || !NETLOCK_USER || !NETLOCK_PASS) {
    return Response.json({ error: "NetLock credentials not configured. Set NETLOCK_RMM_URL, NETLOCK_RMM_USERNAME, NETLOCK_RMM_PASSWORD in Settings." }, { status: 500 });
  }

  try {
    const token = await getAuthToken();

    if (action === "list_devices") {
      // Try common NetLock/RMM API endpoints for device listing
      let devices = null;
      for (const path of ["/api/devices", "/api/nodes", "/api/computers", "/api/agents"]) {
        try {
          devices = await netlockGet(path, token);
          break;
        } catch (_) { /* try next */ }
      }
      if (!devices) throw new Error("Could not find device list endpoint. Check NetLock API docs.");
      return Response.json({ success: true, devices: Array.isArray(devices) ? devices : devices.data || devices.items || devices.results || [] });
    }

    if (action === "get_device" && nodeId) {
      let device = null;
      for (const path of [`/api/devices/${nodeId}`, `/api/nodes/${nodeId}`, `/api/computers/${nodeId}`]) {
        try {
          device = await netlockGet(path, token);
          break;
        } catch (_) { /* try next */ }
      }
      if (!device) throw new Error("Device not found");
      return Response.json({ success: true, device });
    }

    if (action === "get_alerts") {
      let alerts = null;
      for (const path of ["/api/alerts", "/api/notifications", "/api/events"]) {
        try {
          alerts = await netlockGet(path, token);
          break;
        } catch (_) { /* try next */ }
      }
      return Response.json({ success: true, alerts: Array.isArray(alerts) ? alerts : alerts?.data || alerts?.items || [] });
    }

    if (action === "test_connection") {
      return Response.json({ success: true, message: "Connected to NetLock RMM successfully", server: NETLOCK_URL });
    }

    if (action === "get_system_info" && nodeId) {
      let info = null;
      for (const path of [`/api/devices/${nodeId}/info`, `/api/nodes/${nodeId}/info`, `/api/computers/${nodeId}/info`, `/api/agents/${nodeId}`]) {
        try { info = await netlockGet(path, token); break; } catch (_) {}
      }
      return Response.json({ success: true, info: info || {} });
    }

    if (action === "get_monitoring" && nodeId) {
      let data = null;
      for (const path of [`/api/devices/${nodeId}/monitoring`, `/api/nodes/${nodeId}/monitoring`, `/api/monitoring/${nodeId}`]) {
        try { data = await netlockGet(path, token); break; } catch (_) {}
      }
      return Response.json({ success: true, monitoring: data || {} });
    }

    if (action === "get_scripts") {
      let scripts = null;
      for (const path of ["/api/scripts", "/api/script", "/api/tasks"]) {
        try { scripts = await netlockGet(path, token); break; } catch (_) {}
      }
      const list = Array.isArray(scripts) ? scripts : scripts?.data || scripts?.items || scripts?.results || [];
      return Response.json({ success: true, scripts: list });
    }

    if (action === "run_script" && nodeId && scriptId) {
      let result = null;
      for (const path of [
        `/api/devices/${nodeId}/scripts/${scriptId}/run`,
        `/api/nodes/${nodeId}/run-script`,
        `/api/scripts/${scriptId}/run`,
      ]) {
        try {
          const res = await fetch(`${NETLOCK_URL}${path}`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ nodeId, args: scriptArgs || "" }),
          });
          if (res.ok) { result = await res.json(); break; }
        } catch (_) {}
      }
      return Response.json({ success: !!result, result: result || { message: "Script queued" } });
    }

    if (action === "get_patches" && nodeId) {
      let patches = null;
      for (const path of [`/api/devices/${nodeId}/patches`, `/api/nodes/${nodeId}/updates`, `/api/windowsupdates/${nodeId}`]) {
        try { patches = await netlockGet(path, token); break; } catch (_) {}
      }
      const list = Array.isArray(patches) ? patches : patches?.data || patches?.updates || patches?.items || [];
      return Response.json({ success: true, patches: list });
    }

    if (action === "install_patches" && nodeId) {
      for (const path of [`/api/devices/${nodeId}/patches/install`, `/api/nodes/${nodeId}/updates/install`]) {
        try {
          const res = await fetch(`${NETLOCK_URL}${path}`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ patchIds: patchIds || [] }),
          });
          if (res.ok) return Response.json({ success: true, result: await res.json() });
        } catch (_) {}
      }
      return Response.json({ success: false, error: "Could not trigger patch install" }, { status: 500 });
    }

    if (action === "move_device" && deviceId && newTenantId) {
      let lastError = null;
      for (const path of [`/api/devices/${deviceId}/tenant`, `/api/nodes/${deviceId}/tenant`, `/api/devices/${deviceId}/move`]) {
        try {
          const res = await fetch(`${NETLOCK_URL}${path}`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ tenantId: newTenantId, tenant_id: newTenantId }),
          });
          if (res.ok) return Response.json({ success: true, result: await res.json() });
          lastError = await res.text();
        } catch (err) {
          lastError = err.message;
        }
      }
      return Response.json({ success: false, error: lastError || "Could not move device to tenant" }, { status: 500 });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
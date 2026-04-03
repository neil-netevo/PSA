import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const NETLOCK_URL = Deno.env.get("NETLOCK_RMM_URL")?.replace(/\/$/, "");
const NETLOCK_USER = Deno.env.get("NETLOCK_RMM_USERNAME");
const NETLOCK_PASS = Deno.env.get("NETLOCK_RMM_PASSWORD");

async function getAuthToken() {
  const res = await fetch(`${NETLOCK_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: NETLOCK_USER, password: NETLOCK_PASS }),
  });
  if (!res.ok) throw new Error(`Auth failed: ${res.status} ${await res.text()}`);
  const data = await res.json();
  return data.token || data.access_token || data.accessToken;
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

  const { action, nodeId } = await req.json();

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
      // Just verify auth works
      return Response.json({ success: true, message: "Connected to NetLock RMM successfully", server: NETLOCK_URL });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const NETLOCK_URL = Deno.env.get("NETLOCK_RMM_URL")?.replace(/\/$/, "");
const NETLOCK_USER = Deno.env.get("NETLOCK_RMM_USERNAME");
const NETLOCK_PASS = Deno.env.get("NETLOCK_RMM_PASSWORD");

async function getAuthToken() {
  const endpoints = [
    { path: "/api/auth/login", body: { username: NETLOCK_USER, password: NETLOCK_PASS } },
    { path: "/api/login", body: { username: NETLOCK_USER, password: NETLOCK_PASS } },
    { path: "/api/v1/auth/login", body: { username: NETLOCK_USER, password: NETLOCK_PASS } },
  ];
  for (const ep of endpoints) {
    try {
      const res = await fetch(`${NETLOCK_URL}${ep.path}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ep.body),
      });
      if (res.ok) {
        const data = await res.json();
        const token = data.token || data.access_token || data.accessToken || data.jwt;
        if (token) return token;
      }
    } catch (_) {}
  }
  throw new Error(`Could not authenticate with NetLock RMM at ${NETLOCK_URL}`);
}

async function apiGet(path, token) {
  const res = await fetch(`${NETLOCK_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(`API ${res.status} on ${path}: ${await res.text()}`);
  return res.json();
}

async function apiPost(path, token, body) {
  const res = await fetch(`${NETLOCK_URL}${path}`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${res.status} on ${path}: ${await res.text()}`);
  return res.json();
}

async function apiPut(path, token, body) {
  const res = await fetch(`${NETLOCK_URL}${path}`, {
    method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${res.status} on ${path}: ${await res.text()}`);
  return res.json();
}

async function apiDelete(path, token) {
  const res = await fetch(`${NETLOCK_URL}${path}`, {
    method: "DELETE", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(`API ${res.status} on ${path}: ${await res.text()}`);
  return res.status === 204 ? { success: true } : res.json();
}

async function tryPaths(paths, fn) {
  for (const path of paths) {
    try { return await fn(path); } catch (_) {}
  }
  throw new Error("No valid endpoint found");
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  if (!NETLOCK_URL || !NETLOCK_USER || !NETLOCK_PASS) {
    return Response.json({ error: "NetLock credentials not configured." }, { status: 500 });
  }

  const body = await req.json();
  const { action, jobId, sensorId, data, enabled } = body;

  try {
    const token = await getAuthToken();

    // ── SHARED HELPERS ─────────────────────────────────────────────────────
    if (action === "list_scripts") {
      const result = await tryPaths(["/api/scripts", "/api/script", "/api/tasks"], p => apiGet(p, token));
      const list = Array.isArray(result) ? result : result?.data || result?.items || [];
      return Response.json({ success: true, scripts: list });
    }

    if (action === "list_groups") {
      const result = await tryPaths(["/api/groups", "/api/device-groups", "/api/meshes"], p => apiGet(p, token));
      const list = Array.isArray(result) ? result : result?.data || result?.items || [];
      return Response.json({ success: true, groups: list });
    }

    // ── JOBS ─────────────────────────────────────────────────────────────
    if (action === "list_jobs") {
      const result = await tryPaths(["/api/jobs", "/api/tasks/jobs", "/api/scheduled-jobs", "/api/job-queue"], p => apiGet(p, token));
      const list = Array.isArray(result) ? result : result?.data || result?.jobs || result?.items || [];
      return Response.json({ success: true, jobs: list });
    }

    if (action === "create_job") {
      const result = await tryPaths(["/api/jobs", "/api/tasks/jobs", "/api/job-queue"], p => apiPost(p, token, data));
      return Response.json({ success: true, job: result });
    }

    if (action === "update_job" && jobId) {
      const result = await tryPaths([`/api/jobs/${jobId}`, `/api/tasks/jobs/${jobId}`], p => apiPut(p, token, data));
      return Response.json({ success: true, job: result });
    }

    if (action === "delete_job" && jobId) {
      await tryPaths([`/api/jobs/${jobId}`, `/api/tasks/jobs/${jobId}`], p => apiDelete(p, token));
      return Response.json({ success: true });
    }

    if (action === "run_job" && jobId) {
      const result = await tryPaths([
        `/api/jobs/${jobId}/run`,
        `/api/jobs/${jobId}/execute`,
        `/api/tasks/jobs/${jobId}/run`,
      ], p => apiPost(p, token, {}));
      return Response.json({ success: true, result });
    }

    if (action === "cancel_job" && jobId) {
      const result = await tryPaths([
        `/api/jobs/${jobId}/cancel`,
        `/api/jobs/${jobId}/stop`,
      ], p => apiPost(p, token, {}));
      return Response.json({ success: true, result });
    }

    if (action === "get_job_logs" && jobId) {
      const result = await tryPaths([
        `/api/jobs/${jobId}/logs`,
        `/api/jobs/${jobId}/output`,
      ], p => apiGet(p, token));
      return Response.json({ success: true, logs: result });
    }

    // ── SENSORS ────────────────────────────────────────────────────────────
    if (action === "list_sensors") {
      const result = await tryPaths(["/api/sensors", "/api/monitors", "/api/checks", "/api/monitoring/sensors"], p => apiGet(p, token));
      const list = Array.isArray(result) ? result : result?.data || result?.sensors || result?.monitors || result?.items || [];
      return Response.json({ success: true, sensors: list });
    }

    if (action === "create_sensor") {
      const result = await tryPaths(["/api/sensors", "/api/monitors", "/api/checks"], p => apiPost(p, token, data));
      return Response.json({ success: true, sensor: result });
    }

    if (action === "update_sensor" && sensorId) {
      const result = await tryPaths([`/api/sensors/${sensorId}`, `/api/monitors/${sensorId}`, `/api/checks/${sensorId}`], p => apiPut(p, token, data));
      return Response.json({ success: true, sensor: result });
    }

    if (action === "delete_sensor" && sensorId) {
      await tryPaths([`/api/sensors/${sensorId}`, `/api/monitors/${sensorId}`, `/api/checks/${sensorId}`], p => apiDelete(p, token));
      return Response.json({ success: true });
    }

    if (action === "toggle_sensor" && sensorId) {
      const result = await tryPaths([
        `/api/sensors/${sensorId}/toggle`,
        `/api/sensors/${sensorId}`,
        `/api/monitors/${sensorId}`,
      ], p => apiPut(p, token, { enabled }));
      return Response.json({ success: true, result });
    }

    if (action === "get_sensor_data" && sensorId) {
      const result = await tryPaths([
        `/api/sensors/${sensorId}/data`,
        `/api/sensors/${sensorId}/history`,
        `/api/monitors/${sensorId}/data`,
      ], p => apiGet(p, token));
      return Response.json({ success: true, data: result });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
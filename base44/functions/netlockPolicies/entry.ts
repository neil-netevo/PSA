import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const NETLOCK_URL = Deno.env.get("NETLOCK_RMM_URL")?.replace(/\/$/, "");
const NETLOCK_USER = Deno.env.get("NETLOCK_RMM_USERNAME");
const NETLOCK_PASS = Deno.env.get("NETLOCK_RMM_PASSWORD");

async function getAuthToken() {
  const endpoints = [
    { path: "/api/auth/login", body: { username: NETLOCK_USER, password: NETLOCK_PASS } },
    { path: "/api/login", body: { username: NETLOCK_USER, password: NETLOCK_PASS } },
    { path: "/api/v1/auth/login", body: { username: NETLOCK_USER, password: NETLOCK_PASS } },
    { path: "/auth/login", body: { username: NETLOCK_USER, password: NETLOCK_PASS } },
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
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${res.status} on ${path}: ${await res.text()}`);
  return res.json();
}

async function apiPut(path, token, body) {
  const res = await fetch(`${NETLOCK_URL}${path}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${res.status} on ${path}: ${await res.text()}`);
  return res.json();
}

async function apiDelete(path, token) {
  const res = await fetch(`${NETLOCK_URL}${path}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(`API ${res.status} on ${path}: ${await res.text()}`);
  return res.status === 204 ? { success: true } : res.json();
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  if (!NETLOCK_URL || !NETLOCK_USER || !NETLOCK_PASS) {
    return Response.json({ error: "NetLock credentials not configured." }, { status: 500 });
  }

  const body = await req.json();
  const { action, policyId, automationId, data } = body;

  try {
    const token = await getAuthToken();

    // ── POLICIES ─────────────────────────────────────────────────────────
    if (action === "list_policies") {
      let result = null;
      for (const path of ["/api/policies", "/api/policy", "/api/configurations", "/api/groups"]) {
        try { result = await apiGet(path, token); break; } catch (_) {}
      }
      const list = Array.isArray(result) ? result : result?.data || result?.policies || result?.items || [];
      return Response.json({ success: true, policies: list });
    }

    if (action === "get_policy" && policyId) {
      let result = null;
      for (const path of [`/api/policies/${policyId}`, `/api/policy/${policyId}`, `/api/configurations/${policyId}`]) {
        try { result = await apiGet(path, token); break; } catch (_) {}
      }
      return Response.json({ success: true, policy: result || {} });
    }

    if (action === "create_policy") {
      let result = null;
      for (const path of ["/api/policies", "/api/policy", "/api/configurations"]) {
        try { result = await apiPost(path, token, data); break; } catch (_) {}
      }
      return Response.json({ success: true, policy: result });
    }

    if (action === "update_policy" && policyId) {
      let result = null;
      for (const path of [`/api/policies/${policyId}`, `/api/policy/${policyId}`, `/api/configurations/${policyId}`]) {
        try { result = await apiPut(path, token, data); break; } catch (_) {}
      }
      return Response.json({ success: true, policy: result });
    }

    if (action === "delete_policy" && policyId) {
      for (const path of [`/api/policies/${policyId}`, `/api/policy/${policyId}`]) {
        try { await apiDelete(path, token); return Response.json({ success: true }); } catch (_) {}
      }
      return Response.json({ error: "Could not delete policy" }, { status: 500 });
    }

    if (action === "assign_policy") {
      // Assign a policy to devices or groups
      const { nodeIds, groupIds } = body;
      for (const path of [`/api/policies/${policyId}/assign`, `/api/policies/${policyId}/nodes`]) {
        try {
          const result = await apiPost(path, token, { nodeIds, groupIds });
          return Response.json({ success: true, result });
        } catch (_) {}
      }
      return Response.json({ error: "Could not assign policy" }, { status: 500 });
    }

    // ── AUTOMATIONS ───────────────────────────────────────────────────────
    if (action === "list_automations") {
      let result = null;
      for (const path of ["/api/automations", "/api/schedules", "/api/jobs", "/api/tasks/scheduled"]) {
        try { result = await apiGet(path, token); break; } catch (_) {}
      }
      const list = Array.isArray(result) ? result : result?.data || result?.automations || result?.schedules || result?.items || [];
      return Response.json({ success: true, automations: list });
    }

    if (action === "get_automation" && automationId) {
      let result = null;
      for (const path of [`/api/automations/${automationId}`, `/api/schedules/${automationId}`, `/api/jobs/${automationId}`]) {
        try { result = await apiGet(path, token); break; } catch (_) {}
      }
      return Response.json({ success: true, automation: result || {} });
    }

    if (action === "create_automation") {
      let result = null;
      for (const path of ["/api/automations", "/api/schedules", "/api/jobs"]) {
        try { result = await apiPost(path, token, data); break; } catch (_) {}
      }
      return Response.json({ success: true, automation: result });
    }

    if (action === "update_automation" && automationId) {
      let result = null;
      for (const path of [`/api/automations/${automationId}`, `/api/schedules/${automationId}`]) {
        try { result = await apiPut(path, token, data); break; } catch (_) {}
      }
      return Response.json({ success: true, automation: result });
    }

    if (action === "delete_automation" && automationId) {
      for (const path of [`/api/automations/${automationId}`, `/api/schedules/${automationId}`]) {
        try { await apiDelete(path, token); return Response.json({ success: true }); } catch (_) {}
      }
      return Response.json({ error: "Could not delete automation" }, { status: 500 });
    }

    if (action === "toggle_automation" && automationId) {
      const { enabled } = body;
      for (const path of [`/api/automations/${automationId}/toggle`, `/api/automations/${automationId}`]) {
        try {
          const result = await apiPut(path, token, { enabled });
          return Response.json({ success: true, result });
        } catch (_) {}
      }
      return Response.json({ error: "Could not toggle automation" }, { status: 500 });
    }

    if (action === "run_automation" && automationId) {
      for (const path of [`/api/automations/${automationId}/run`, `/api/schedules/${automationId}/trigger`]) {
        try {
          const result = await apiPost(path, token, {});
          return Response.json({ success: true, result });
        } catch (_) {}
      }
      return Response.json({ error: "Could not run automation" }, { status: 500 });
    }

    // List scripts for automation use
    if (action === "list_scripts") {
      let scripts = null;
      for (const path of ["/api/scripts", "/api/script", "/api/tasks"]) {
        try { scripts = await apiGet(path, token); break; } catch (_) {}
      }
      const list = Array.isArray(scripts) ? scripts : scripts?.data || scripts?.items || [];
      return Response.json({ success: true, scripts: list });
    }

    // List devices/groups for targeting
    if (action === "list_groups") {
      let groups = null;
      for (const path of ["/api/groups", "/api/device-groups", "/api/meshes"]) {
        try { groups = await apiGet(path, token); break; } catch (_) {}
      }
      const list = Array.isArray(groups) ? groups : groups?.data || groups?.items || [];
      return Response.json({ success: true, groups: list });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import {
  getApiConfig, apiGet, apiPost, apiPatch, apiDelete, toArray, mapDevice,
} from '../../shared/netlockApi.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { action, policyId, automationId, data, deviceId, nodeId } = body;

  const { url, token } = getApiConfig();
  if (!url) return Response.json({ error: "NETLOCK_RMM_URL not configured." }, { status: 500 });
  if (!token) return Response.json({ error: "NETLOCK_RMM_API_TOKEN not configured." }, { status: 500 });

  try {
    // ── Policies (REST API may not support these — return empty gracefully) ──
    if (action === "list_policies") {
      let policies: any[] = [];
      try { policies = toArray(await apiGet("/v1/policies", token)); } catch (_) {}
      return Response.json({ success: true, policies });
    }

    if (action === "get_policy") {
      if (!policyId) return Response.json({ error: "policyId required" }, { status: 400 });
      try {
        const policy = await apiGet(`/v1/policies/${parseInt(policyId)}`, token);
        return Response.json({ success: true, policy });
      } catch (_) {
        return Response.json({ error: "Policy not found" }, { status: 404 });
      }
    }

    if (action === "create_policy") {
      const d = data || {};
      try {
        const result = await apiPost("/v1/policies", token, d);
        return Response.json({ success: true, id: result.id });
      } catch (e) {
        return Response.json({ error: e.message }, { status: 500 });
      }
    }

    if (action === "update_policy" && policyId) {
      try {
        await apiPatch(`/v1/policies/${parseInt(policyId)}`, token, data || {});
        return Response.json({ success: true });
      } catch (e) {
        return Response.json({ error: e.message }, { status: 500 });
      }
    }

    if (action === "delete_policy" && policyId) {
      try {
        await apiDelete(`/v1/policies/${parseInt(policyId)}`, token);
        return Response.json({ success: true });
      } catch (e) {
        return Response.json({ error: e.message }, { status: 500 });
      }
    }

    if (action === "assign_policy_to_device") {
      const { deviceId: did, pid } = body;
      if (!did) return Response.json({ error: "deviceId required" }, { status: 400 });
      try {
        await apiPatch(`/v1/devices/${parseInt(did)}`, token, { policyId: pid ? parseInt(pid) : null });
        return Response.json({ success: true });
      } catch (e) {
        return Response.json({ error: e.message }, { status: 500 });
      }
    }

    if (action === "list_devices_with_policies") {
      const devData = await apiGet("/v1/devices", token);
      const devices = toArray(devData).map((d: any) => ({
        id: d.id,
        device_name: d.deviceName || d.label || "",
        platform: d.platform || "",
        tenant_name: d.tenantName || "",
        group_name: d.groupName || "",
        ip_address_internal: d.ipAddressInternal || "",
        last_access: d.lastAccess || "",
        authorized: d.authorized ? 1 : 0,
        policy_id: d.policyId || null,
        policy_name: d.policyName || null,
      }));
      return Response.json({ success: true, devices });
    }

    // ── Automations ──
    if (action === "list_automations") {
      let automations: any[] = [];
      try { automations = toArray(await apiGet("/v1/automations", token)); } catch (_) {}
      return Response.json({ success: true, automations });
    }

    if (action === "list_tenants") {
      const data = await apiGet("/v1/tenants", token);
      const tenants = toArray(data).map((t: any) => ({ id: t.id, name: t.name || t.company || "" }));
      return Response.json({ success: true, tenants });
    }

    if (action === "list_devices_simple") {
      const data = await apiGet("/v1/devices", token);
      const devices = toArray(data).map((d: any) => ({
        id: d.id,
        device_name: d.deviceName || d.label || "",
        tenant_id: d.tenantId,
      }));
      return Response.json({ success: true, devices });
    }

    if (action === "create_automation") {
      try {
        const result = await apiPost("/v1/automations", token, data || {});
        return Response.json({ success: true, id: result.id });
      } catch (e) {
        return Response.json({ error: e.message }, { status: 500 });
      }
    }

    if (action === "update_automation" && automationId) {
      try {
        await apiPatch(`/v1/automations/${parseInt(automationId)}`, token, data || {});
        return Response.json({ success: true });
      } catch (e) {
        return Response.json({ error: e.message }, { status: 500 });
      }
    }

    if (action === "delete_automation" && automationId) {
      try {
        await apiDelete(`/v1/automations/${parseInt(automationId)}`, token);
        return Response.json({ success: true });
      } catch (e) {
        return Response.json({ error: e.message }, { status: 500 });
      }
    }

    // ── Scripts ──
    if (action === "list_scripts") {
      const data = await apiGet("/v1/scripts", token);
      const scripts = toArray(data).map((s: any) => ({
        id: s.id,
        name: s.name || "",
        description: s.description || "",
        author: s.author || "",
        date: s.createdAt || "",
        platform: s.platform || "",
        shell: s.shell || "",
      }));
      return Response.json({ success: true, scripts });
    }

    // ── Groups ──
    if (action === "list_groups") {
      let groups: any[] = [];
      try { groups = toArray(await apiGet("/v1/groups", token)); } catch (_) {}
      return Response.json({ success: true, groups });
    }

    // ── Device detail (inventory + monitoring) ──
    if (action === "get_device_detail") {
      const id = nodeId || deviceId;
      if (!id) return Response.json({ error: "nodeId or deviceId required" }, { status: 400 });
      const dev = await apiGet(`/v1/devices/${parseInt(id)}`, token);
      let inventory: any = {};
      try { inventory = await apiGet(`/v1/devices/${parseInt(id)}/inventory`, token); } catch (_) {}
      const d = mapDevice(dev);
      // Enrich with inventory data
      const inv = inventory || {};
      d.disks = inv.disks || inv.Disks || [];
      d.network_adapters = inv.networkAdapters || inv.NetworkAdapters || [];
      d.applications_installed = inv.installedApps || inv.InstalledApps || [];
      d.applications_services = inv.services || inv.Services || [];
      d.processes = inv.processes || inv.Processes || [];
      return Response.json({ success: true, device: d });
    }

    // ── Patch summary (aggregate across all devices) ──
    if (action === "get_patch_summary") {
      const devData = await apiGet("/v1/devices", token);
      const devices = toArray(devData);
      let available = 0, installed = 0, failed = 0, installing = 0;
      let devicesWithPending = 0, devicesUpToDate = 0, devicesWithFailed = 0;
      let importantPending = 0;
      const severityMap: Record<string, number> = {};

      // Fetch updates for each device in parallel (batched to avoid overload)
      const batchSize = 10;
      for (let i = 0; i < devices.length; i += batchSize) {
        const batch = devices.slice(i, i + batchSize);
        const results = await Promise.allSettled(
          batch.map((d: any) => apiGet(`/v1/devices/${d.id}/updates`, token))
        );
        for (let j = 0; j < results.length; j++) {
          const dev = batch[j];
          const res = results[j];
          let devPending = 0, devFailed = 0;
          if (res.status === "fulfilled") {
            const updates = toArray(res.value);
            for (const u of updates) {
              const status = (u.status || "").toLowerCase();
              const severity = u.severity || "Unspecified";
              if (status === "available") { available++; devPending++; severityMap[severity] = (severityMap[severity] || 0) + 1; }
              else if (status === "installed") installed++;
              else if (status === "failed") { failed++; devFailed++; }
              else if (status === "installing") installing++;
              if (status === "available" && ["Critical", "Important", "High"].includes(severity)) importantPending++;
            }
          }
          if (devFailed > 0) devicesWithFailed++;
          else if (devPending > 0) devicesWithPending++;
          else devicesUpToDate++;
        }
      }

      return Response.json({
        success: true,
        available, installed, failed, installing,
        important_pending: importantPending,
        severity_breakdown: severityMap,
        devices_with_pending: devicesWithPending,
        devices_up_to_date: devicesUpToDate,
        devices_with_failed: devicesWithFailed,
        devices_with_high_priority: devicesWithPending, // approx
        total_devices: devices.length,
      });
    }

    // ── Per-device patch status (for the patch table) ──
    if (action === "list_patch_status") {
      const devData = await apiGet("/v1/devices", token);
      const devices = toArray(devData);
      const batchSize = 10;
      const result: any[] = [];
      for (let i = 0; i < devices.length; i += batchSize) {
        const batch = devices.slice(i, i + batchSize);
        const results = await Promise.allSettled(
          batch.map((d: any) => apiGet(`/v1/devices/${d.id}/updates`, token))
        );
        for (let j = 0; j < batch.length; j++) {
          const dev = batch[j];
          const res = results[j];
          let pendingCount = 0, failedCount = 0, urgentCount = 0;
          if (res.status === "fulfilled") {
            const updates = toArray(res.value);
            for (const u of updates) {
              const status = (u.status || "").toLowerCase();
              const severity = u.severity || "";
              if (status === "available") {
                pendingCount++;
                if (["Critical", "Important", "High"].includes(severity)) urgentCount++;
              }
              if (status === "failed") failedCount++;
            }
          }
          result.push({
            id: dev.id,
            device_name: dev.deviceName || dev.label || "",
            tenant_name: dev.tenantName || "",
            group_name: dev.groupName || "",
            platform: dev.platform || "",
            operating_system: dev.operatingSystem || "",
            update_pending: dev.updatePending ? 1 : 0,
            update_started: dev.updateStarted || null,
            last_access: dev.lastAccess || "",
            authorized: dev.authorized ? 1 : 0,
            ip_address_internal: dev.ipAddressInternal || "",
            agent_version: dev.agentVersion || "",
            pending_count: pendingCount,
            failed_count: failedCount,
            urgent_count: urgentCount,
          });
        }
      }
      return Response.json({ success: true, devices: result });
    }

    // ── Per-device patch detail ──
    if (action === "get_device_patches") {
      const id = deviceId || nodeId;
      if (!id) return Response.json({ error: "deviceId required" }, { status: 400 });
      const data = await apiGet(`/v1/devices/${parseInt(id)}/updates`, token);
      const patches = toArray(data).map((u: any) => ({
        id: u.id,
        status: u.status || "",
        installed_date: u.installedDate || u.installedAt || "",
        reported_date: u.reportedDate || u.detectedAt || "",
        update_id: u.updateId || u.kbArticle || "",
        name: u.name || u.title || "",
        version: u.version || "",
        severity: u.severity || "",
        update_type: u.updateType || u.type || "",
        update_source: u.updateSource || u.source || "",
        description: u.description || "",
        support_url: u.supportUrl || "",
        cve_ids: u.cveIds || "",
        approval_status: u.approvalStatus || "",
        platform: u.platform || "",
      }));
      return Response.json({ success: true, patches, source: "rest_api" });
    }

    // ── Patch catalog with filters ──
    if (action === "list_patches_catalog") {
      const { severity, status, search, platform } = body;
      const devData = await apiGet("/v1/devices", token);
      const devices = toArray(devData);
      const patchMap: Record<string, any> = {};
      const batchSize = 10;
      for (let i = 0; i < devices.length; i += batchSize) {
        const batch = devices.slice(i, i + batchSize);
        const results = await Promise.allSettled(
          batch.map((d: any) => apiGet(`/v1/devices/${d.id}/updates`, token))
        );
        for (const res of results) {
          if (res.status !== "fulfilled") continue;
          const updates = toArray(res.value);
          for (const u of updates) {
            const key = u.updateId || u.id || u.name;
            if (!patchMap[key]) {
              patchMap[key] = {
                id: u.id,
                update_id: u.updateId || "",
                name: u.name || "",
                version: u.version || "",
                severity: u.severity || "Unspecified",
                update_type: u.updateType || "",
                update_source: u.updateSource || "",
                description: u.description || "",
                support_url: u.supportUrl || "",
                cve_ids: u.cveIds || "",
                approval_status: u.approvalStatus || "",
                platform: u.platform || "",
                affected_devices: 0,
                pending_installs: 0,
                installed_count: 0,
                failed_count: 0,
              };
            }
            patchMap[key].affected_devices++;
            const st = (u.status || "").toLowerCase();
            if (st === "available") patchMap[key].pending_installs++;
            if (st === "installed") patchMap[key].installed_count++;
            if (st === "failed") patchMap[key].failed_count++;
          }
        }
      }
      let patches = Object.values(patchMap);
      // Apply filters
      if (severity && severity !== "all") patches = patches.filter(p => (p.severity || "").toLowerCase() === severity.toLowerCase());
      if (status && status !== "all") patches = patches.filter(p => (p.approval_status || "").toLowerCase() === status.toLowerCase());
      if (platform && platform !== "all") patches = patches.filter(p => (p.platform || "").toLowerCase().includes(platform.toLowerCase()));
      if (search) {
        const q = search.toLowerCase();
        patches = patches.filter(p => (p.name || "").toLowerCase().includes(q) || (p.update_id || "").toLowerCase().includes(q) || (p.cve_ids || "").toLowerCase().includes(q));
      }
      patches.sort((a, b) => {
        const sevOrder = ["Critical", "Important", "High", "Moderate", "Low", "Unspecified"];
        return sevOrder.indexOf(a.severity) - sevOrder.indexOf(b.severity) || b.pending_installs - a.pending_installs;
      });
      return Response.json({ success: true, patches: patches.slice(0, 300) });
    }

    // ── Approve / reject patches ──
    if (action === "approve_patches") {
      const { patchIds, approvalStatus } = body;
      if (!patchIds?.length) return Response.json({ error: "patchIds required" }, { status: 400 });
      // REST API may not support bulk patch approval — try per-patch
      for (const pid of patchIds) {
        try { await apiPatch(`/v1/updates/${parseInt(pid)}`, token, { approvalStatus }); } catch (_) {}
      }
      return Response.json({ success: true, updated: patchIds.length });
    }

    // ── Apply approved patches ──
    if (action === "apply_approved_patches") {
      const { patchIds } = body;
      const devData = await apiGet("/v1/devices", token);
      const devices = toArray(devData);
      let triggered = 0;
      for (const dev of devices) {
        try {
          const updates = toArray(await apiGet(`/v1/devices/${dev.id}/updates`, token));
          const approved = updates.filter((u: any) => {
            if (u.approvalStatus !== "Approved") return false;
            if (u.status !== "Available") return false;
            if (patchIds?.length && !patchIds.includes(u.id)) return false;
            return true;
          });
          if (approved.length > 0) {
            await apiPost(`/v1/devices/${dev.id}/actions/patch-now`, token, { patchIds: approved.map((p: any) => p.id) });
            triggered++;
          }
        } catch (_) {}
      }
      return Response.json({ success: true, triggered });
    }

    if (action === "trigger_updates") {
      const { deviceIds } = body;
      if (!deviceIds?.length) return Response.json({ error: "deviceIds required" }, { status: 400 });
      for (const did of deviceIds) {
        try { await apiPost(`/v1/devices/${parseInt(did)}/actions/patch-now`, token, {}); } catch (_) {}
      }
      return Response.json({ success: true, count: deviceIds.length });
    }

    // ── Device monitoring (live metrics for dashboard) ──
    if (action === "list_device_monitoring") {
      const devData = await apiGet("/v1/devices", token);
      const devices = toArray(devData).map((d: any) => {
        const mapped = mapDevice(d);
        return {
          ...mapped,
          // Ensure disks and network_adapters are arrays for the frontend
          disks: Array.isArray(d.disks) ? d.disks : [],
          network_adapters: Array.isArray(d.networkAdapters) ? d.networkAdapters : [],
        };
      });
      return Response.json({ success: true, devices });
    }

    // ── Inspect actions (not applicable for REST API) ──
    if (action === "inspect_devices" || action === "list_all_tables") {
      return Response.json({ success: true, fields: [], tables: [] });
    }
    if (action === "inspect_table") {
      return Response.json({ success: true, columns: [], sample: [] });
    }
    if (action === "raw_query") {
      return Response.json({ error: "Raw SQL queries not supported via REST API" }, { status: 400 });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });

  } catch (e) {
    console.error("netlockPolicies error:", e);
    return Response.json({ error: e.message, detail: String(e) }, { status: 500 });
  }
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import {
  getApiConfig, apiGet, apiPost, apiPatch, apiDelete,
  toArray, mapDevice, mapEvent, mapTenant, mapLocation,
} from '../../shared/netlockApi.ts';

Deno.serve(async (req) => {
  const reqClone = req.clone();
  let body = {};
  try { body = await req.json(); } catch (_) {}
  const { action, table, device_id, tenant_id, location_id } = body;

  let user;
  try {
    const base44 = createClientFromRequest(reqClone);
    user = await base44.auth.me();
  } catch (e) {
    return Response.json({ error: "Auth failed", detail: e.message }, { status: 401 });
  }
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { url, token } = getApiConfig();
  if (!url) return Response.json({ error: "NETLOCK_RMM_URL not configured." }, { status: 500 });
  if (!token) return Response.json({ error: "NETLOCK_RMM_API_TOKEN not configured." }, { status: 500 });

  try {
    // ── Test connection ──
    if (action === "test") {
      let pingOk = false;
      try {
        const pingRes = await fetch(`${url}/v1/ping`);
        pingOk = pingRes.ok;
      } catch (_) {}
      if (!pingOk) {
        return Response.json({ error: `API not reachable at ${url}/v1/ping` }, { status: 502 });
      }
      const me = await apiGet("/v1/me", token);
      return Response.json({ success: true, version: me.name || "connected" });
    }

    // ── List tables (not applicable for REST API) ──
    if (action === "list_tables") {
      return Response.json({ tables: ["tenants", "locations", "devices", "events"] });
    }

    // ── Describe table (not applicable for REST API) ──
    if (action === "describe_table") {
      return Response.json({ columns: [] });
    }

    // ── Query table (not applicable for REST API) ──
    if (action === "query_table") {
      return Response.json({ rows: [] });
    }

    // ── Get all tenants ──
    if (action === "get_tenants") {
      const data = await apiGet("/v1/tenants", token);
      const tenants = toArray(data).map(mapTenant);
      return Response.json({ tenants });
    }

    // ── Get locations ──
    if (action === "get_locations") {
      const data = await apiGet("/v1/locations", token);
      const locations = toArray(data).map(mapLocation);
      return Response.json({ locations });
    }

    // ── Get devices ──
    if (action === "get_devices") {
      const data = await apiGet("/v1/devices", token);
      const devices = toArray(data).map(mapDevice);
      return Response.json({ devices });
    }

    // ── Find device by name ──
    if (action === "find_device") {
      const { device_name } = body;
      if (!device_name) return Response.json({ error: "device_name required" }, { status: 400 });
      const data = await apiGet(`/v1/devices?search=${encodeURIComponent(device_name)}`, token);
      const devices = toArray(data).map(mapDevice);
      return Response.json({ devices });
    }

    // ── Move device to a different tenant/location ──
    if (action === "move_device") {
      const { device_id, tenant_id, tenant_name, location_id, location_name } = body;
      if (!device_id || !tenant_id) return Response.json({ error: "device_id and tenant_id required" }, { status: 400 });
      await apiPost("/v1/devices/bulk/move", token, {
        deviceIds: [parseInt(device_id)],
        tenantId: parseInt(tenant_id),
        locationId: location_id ? parseInt(location_id) : undefined,
      });
      return Response.json({ success: true });
    }

    // ── Get device detail (device + info + events) ──
    if (action === "get_device_detail") {
      if (!device_id) return Response.json({ error: "device_id required" }, { status: 400 });
      const dev = await apiGet(`/v1/devices/${parseInt(device_id)}`, token);
      const device = mapDevice(dev);
      // Fetch recent events for this device
      let events: any[] = [];
      try {
        const evData = await apiGet(`/v1/devices/${parseInt(device_id)}/events`, token);
        events = toArray(evData).map(mapEvent);
      } catch (_) {}
      return Response.json({ device, info: device.info, events });
    }

    // ── Get events/alerts ──
    if (action === "get_events") {
      const data = await apiGet("/v1/events", token);
      const events = toArray(data).map(mapEvent);
      return Response.json({ events });
    }

    // ── Get automations (scripts in REST API) ──
    if (action === "get_automations") {
      const data = await apiGet("/v1/scripts", token);
      const scripts = toArray(data);
      return Response.json({ automations: scripts });
    }

    // ── Full sync: tenants + locations + devices ──
    if (action === "sync_all") {
      const [tData, lData, dData] = await Promise.all([
        apiGet("/v1/tenants", token),
        apiGet("/v1/locations", token),
        apiGet("/v1/devices", token),
      ]);
      const tenants = toArray(tData).map(mapTenant);
      const locations = toArray(lData).map(mapLocation);
      const devices = toArray(dData).map(mapDevice);
      return Response.json({ tenants, locations, devices });
    }

    // ── Create tenant ──
    if (action === "create_tenant") {
      const { name, description, company_name } = body;
      if (!name) return Response.json({ error: "name required" }, { status: 400 });
      const result = await apiPost("/v1/tenants", token, {
        name: name.trim(),
        description: (description || "").trim(),
        company: (company_name || name).trim(),
      });
      return Response.json({ success: true, id: result.id, guid: result.guid });
    }

    // ── Fix tenants (no-op with REST API — no broken records) ──
    if (action === "fix_tenants") {
      return Response.json({ success: true, fixed: 0 });
    }

    // ── Update tenant ──
    if (action === "update_tenant") {
      const { tenant_id, name, description, company_name } = body;
      if (!tenant_id) return Response.json({ error: "tenant_id required" }, { status: 400 });
      const patchBody: any = {};
      if (name !== undefined) patchBody.name = name;
      if (description !== undefined) patchBody.description = description;
      if (company_name !== undefined) patchBody.company = company_name;
      await apiPatch(`/v1/tenants/${parseInt(tenant_id)}`, token, patchBody);
      return Response.json({ success: true });
    }

    // ── Delete tenant (integrity check: no devices) ──
    if (action === "delete_tenant") {
      if (!tenant_id) return Response.json({ error: "tenant_id required" }, { status: 400 });
      // Check for devices
      const devData = await apiGet(`/v1/devices?tenantId=${parseInt(tenant_id)}`, token);
      const devs = toArray(devData);
      if (devs.length > 0) {
        return Response.json({ error: `Cannot delete: ${devs.length} device(s) exist in this tenant` }, { status: 409 });
      }
      // Check for locations
      const locData = await apiGet(`/v1/locations?tenantId=${parseInt(tenant_id)}`, token);
      const locs = toArray(locData);
      if (locs.length > 0) {
        return Response.json({ error: `Cannot delete: ${locs.length} location(s) exist in this tenant. Remove them first.` }, { status: 409 });
      }
      await apiDelete(`/v1/tenants/${parseInt(tenant_id)}`, token);
      return Response.json({ success: true });
    }

    // ── Force delete tenant (removes locations too, but not if devices exist) ──
    if (action === "force_delete_tenant") {
      if (!tenant_id) return Response.json({ error: "tenant_id required" }, { status: 400 });
      const devData = await apiGet(`/v1/devices?tenantId=${parseInt(tenant_id)}`, token);
      const devs = toArray(devData);
      if (devs.length > 0) {
        return Response.json({ error: `Cannot delete: ${devs.length} device(s) still in this tenant. Move or delete them first.` }, { status: 409 });
      }
      // Delete all locations first
      const locData = await apiGet(`/v1/locations?tenantId=${parseInt(tenant_id)}`, token);
      const locs = toArray(locData);
      for (const loc of locs) {
        await apiDelete(`/v1/locations/${loc.id}`, token);
      }
      await apiDelete(`/v1/tenants/${parseInt(tenant_id)}`, token);
      return Response.json({ success: true });
    }

    // ── Create location ──
    if (action === "create_location") {
      const { tenant_id, name, description } = body;
      if (!tenant_id || !name) return Response.json({ error: "tenant_id and name required" }, { status: 400 });
      const result = await apiPost("/v1/locations", token, {
        tenantId: parseInt(tenant_id),
        name: name.trim(),
        description: (description || "").trim(),
      });
      return Response.json({ success: true, id: result.id, guid: result.guid });
    }

    // ── Delete location (integrity check: no devices) ──
    if (action === "delete_location") {
      if (!location_id) return Response.json({ error: "location_id required" }, { status: 400 });
      const devData = await apiGet(`/v1/devices?locationId=${parseInt(location_id)}`, token);
      const devs = toArray(devData);
      if (devs.length > 0) {
        return Response.json({ error: `Cannot delete: ${devs.length} device(s) exist in this location` }, { status: 409 });
      }
      await apiDelete(`/v1/locations/${parseInt(location_id)}`, token);
      return Response.json({ success: true });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    console.error("netlockMySQL error:", e);
    return Response.json({ error: e.message, detail: String(e) }, { status: 500 });
  }
});
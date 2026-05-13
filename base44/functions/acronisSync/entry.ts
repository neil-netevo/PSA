import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

/**
 * Acronis Cyber Cloud API integration
 * Authenticates using OAuth2 client_credentials and fetches tenant usage data.
 * 
 * Required secrets:
 *   ACRONIS_CLIENT_ID
 *   ACRONIS_CLIENT_SECRET
 *   ACRONIS_DATACENTER_URL  (e.g. https://eu2-cloud.acronis.com)
 * 
 * Payload:
 *   action: "listTenants" | "syncUsage" | "syncClient"
 *   client_record_id: (for syncClient) the AcronisClient entity ID
 *   tenant_id: (for syncUsage) specific Acronis tenant UUID to fetch usage for
 */

async function getAcronisToken() {
  const clientId = Deno.env.get("ACRONIS_CLIENT_ID");
  const clientSecret = Deno.env.get("ACRONIS_CLIENT_SECRET");
  const datacenterUrl = Deno.env.get("ACRONIS_DATACENTER_URL") || "https://eu2-cloud.acronis.com";

  if (!clientId || !clientSecret) {
    throw new Error("ACRONIS_CLIENT_ID and ACRONIS_CLIENT_SECRET secrets are required");
  }

  const credentials = btoa(`${clientId}:${clientSecret}`);
  const baseUrl = `${datacenterUrl}/api/2`;

  const tokenRes = await fetch(`${baseUrl}/idp/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Authorization": `Basic ${credentials}`
    },
    body: "grant_type=client_credentials"
  });

  if (!tokenRes.ok) {
    const err = await tokenRes.text();
    throw new Error(`Acronis auth failed (${tokenRes.status}): ${err}`);
  }

  const tokenData = await tokenRes.json();
  return { accessToken: tokenData.access_token, baseUrl };
}

async function getMyTenantId(baseUrl, accessToken) {
  const clientId = Deno.env.get("ACRONIS_CLIENT_ID");
  const res = await fetch(`${baseUrl}/clients/${clientId}`, {
    headers: { "Authorization": `Bearer ${accessToken}` }
  });
  if (!res.ok) throw new Error(`Failed to fetch client info: ${res.status}`);
  const data = await res.json();
  return data.tenant_id;
}

async function listTenants(baseUrl, accessToken, tenantId) {
  // Fetch all child tenants (units/customers) under the root tenant
  const res = await fetch(`${baseUrl}/tenants?parent_id=${tenantId}`, {
    headers: { "Authorization": `Bearer ${accessToken}` }
  });
  if (!res.ok) throw new Error(`Failed to list tenants: ${res.status}`);
  const data = await res.json();
  return data.items || [];
}

async function createTenant(baseUrl, accessToken, parentTenantId, name) {
  const res = await fetch(`${baseUrl}/tenants`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      name,
      parent_id: parentTenantId,
      kind: "customer",
      customer_type: "default",
      language: "en"
    })
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Failed to create tenant (${res.status}): ${err}`);
  }
  return await res.json();
}

async function getTenantUsage(baseUrl, accessToken, tenantUuids) {
  if (!tenantUuids || tenantUuids.length === 0) return [];
  // Batch in groups of 20
  const results = [];
  const batchSize = 20;
  for (let i = 0; i < tenantUuids.length; i += batchSize) {
    const batch = tenantUuids.slice(i, i + batchSize);
    const params = new URLSearchParams({ tenants: batch.join(",") });
    const res = await fetch(`${baseUrl}/tenants/usages?${params}`, {
      headers: { "Authorization": `Bearer ${accessToken}` }
    });
    if (!res.ok) continue;
    const data = await res.json();
    results.push(...(data.items || []));
  }
  return results;
}

function summariseUsage(usages) {
  let storageBytes = 0;
  let devicesProtected = 0;
  let workloads = 0;
  let cyberEnabled = false;

  for (const u of (usages || [])) {
    const name = u.usage_name || u.name || "";
    const val = u.value || u.absolute_value || 0;
    if (name === "storage" || name === "pw_base_storage") storageBytes += val;
    if (name === "workstations" || name === "servers" || name === "vms") devicesProtected += val;
    if (name.includes("workload") || name.includes("endpoint")) workloads += val;
    if (name.includes("edr") || name.includes("antimalware") || name.includes("cyber")) cyberEnabled = true;
  }

  return { storageBytes, devicesProtected, workloads, cyberEnabled };
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const { action, client_record_id, tenant_uuid } = body;

    const { accessToken, baseUrl } = await getAcronisToken();
    const myTenantId = await getMyTenantId(baseUrl, accessToken);

    // --- List all customer tenants in Acronis ---
    if (action === "listTenants") {
      const tenants = await listTenants(baseUrl, accessToken, myTenantId);
      return Response.json({ tenants });
    }

    // --- Sync usage for a single tenant UUID ---
    if (action === "syncUsage" && tenant_uuid) {
      const usageItems = await getTenantUsage(baseUrl, accessToken, [tenant_uuid]);
      const tenantData = usageItems.find(i => i.tenant === tenant_uuid);
      const summary = summariseUsage(tenantData?.usages || []);
      return Response.json({ summary, raw: tenantData?.usages || [] });
    }

    // --- Create a new Acronis tenant ---
    if (action === "createTenant") {
      const { tenant_name } = body;
      if (!tenant_name?.trim()) return Response.json({ error: "tenant_name is required" }, { status: 400 });
      const newTenant = await createTenant(baseUrl, accessToken, myTenantId, tenant_name.trim());
      return Response.json({ tenant: newTenant });
    }

    // --- Sync and save to AcronisClient entity ---
    if (action === "syncClient" && client_record_id) {
      const records = await base44.entities.AcronisClient.filter({ id: client_record_id });
      const record = records[0];
      if (!record) return Response.json({ error: "AcronisClient record not found" }, { status: 404 });
      if (!record.acronis_tenant_id) return Response.json({ error: "No Acronis tenant ID set on this record" }, { status: 400 });

      const usageItems = await getTenantUsage(baseUrl, accessToken, [record.acronis_tenant_id]);
      const tenantData = usageItems.find(i => i.tenant === record.acronis_tenant_id);
      const summary = summariseUsage(tenantData?.usages || []);

      await base44.entities.AcronisClient.update(client_record_id, {
        backup_storage_bytes: summary.storageBytes,
        devices_protected: summary.devicesProtected,
        workloads_count: summary.workloads,
        cyber_protection_enabled: summary.cyberEnabled,
        last_synced: new Date().toISOString(),
        last_backup_status: summary.storageBytes > 0 ? "ok" : "unknown",
        raw_usages: tenantData?.usages || []
      });

      return Response.json({ success: true, summary });
    }

    // --- Sync all linked Acronis clients ---
    if (action === "syncAll") {
      if (user.role !== "admin") return Response.json({ error: "Admin only" }, { status: 403 });
      const allRecords = await base44.entities.AcronisClient.filter({ security_provider: "Acronis" });
      const withTenants = allRecords.filter(r => r.acronis_tenant_id);
      const tenantUuids = withTenants.map(r => r.acronis_tenant_id);
      const usageItems = await getTenantUsage(baseUrl, accessToken, tenantUuids);

      let updated = 0;
      for (const record of withTenants) {
        const tenantData = usageItems.find(i => i.tenant === record.acronis_tenant_id);
        const summary = summariseUsage(tenantData?.usages || []);
        await base44.entities.AcronisClient.update(record.id, {
          backup_storage_bytes: summary.storageBytes,
          devices_protected: summary.devicesProtected,
          workloads_count: summary.workloads,
          cyber_protection_enabled: summary.cyberEnabled,
          last_synced: new Date().toISOString(),
          last_backup_status: summary.storageBytes > 0 ? "ok" : "unknown",
          raw_usages: tenantData?.usages || []
        });
        updated++;
      }

      return Response.json({ success: true, updated });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
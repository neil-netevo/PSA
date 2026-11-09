import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';
import { createConnection } from 'npm:mysql2@3.11.0/promise';
import { optionalQuery } from '../../shared/netlockDb.ts';

function cleanName(str) {
  return (str || "").replace(/^[\u0000-\u001F\u007F-\u009F\uFEFF\uFFFD]+/, "").replace(/[\u0000-\u001F\u007F-\u009F\uFEFF\uFFFD]+$/, "").trim();
}

function decodeB64Name(r) {
  return ((r.company && r.company.trim()) || (r.name && r.name.trim()) || "").trim();
}

function guessAssetType(info, platform) {
  const os = (info.OperatingSystem || info.os || platform || "").toLowerCase();
  if (os.includes("server")) return "Server";
  if (os.includes("linux")) return "Server";
  if (os.includes("mac")) return "Laptop";
  return "Desktop";
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  // Allow scheduled (no-user) calls; block non-admin direct HTTP calls
  const authUser = await base44.auth.me().catch(() => null);
  if (authUser && authUser.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const rawHost = (Deno.env.get("NETLOCK_MYSQL_HOST") || "").trim().replace(/^https?:\/\//, "").replace(/\/$/, "").replace(/:\d+$/, "");
  const dbConfig = {
    host: rawHost,
    port: parseInt(Deno.env.get("NETLOCK_MYSQL_PORT") || "3307"),
    database: (Deno.env.get("NETLOCK_MYSQL_DATABASE") || "").trim(),
    user: (Deno.env.get("NETLOCK_MYSQL_USER") || "").trim(),
    password: Deno.env.get("NETLOCK_MYSQL_PASSWORD"),
    ssl: false,
    connectTimeout: 30000,
  };

  // Check if sync is enabled via AppSetting
  let intervalMinutes = 30;
  try {
    const settings = await base44.asServiceRole.entities.AppSetting.filter({ key: "rmm_sync_interval" });
    if (settings[0]) {
      const val = parseInt(settings[0].value);
      if (val === 0) {
        return Response.json({ skipped: true, reason: "Auto-sync disabled in settings" });
      }
      intervalMinutes = val || 30;
    }
  } catch (_) {}

  let conn;
  try {
    conn = await createConnection(dbConfig);
  } catch (e) {
    return Response.json({ error: "DB connection failed", detail: e.message }, { status: 500 });
  }

  const results = { tenants: {}, devices: {} };

  try {
    // ── SYNC TENANTS → CLIENTS ──
    const [tenants] = await conn.query(`SELECT * FROM tenants ORDER BY id`);
    const [locations] = await conn.query(`SELECT * FROM locations ORDER BY id`);
    const existingClients = await base44.asServiceRole.entities.Client.filter({});
    const clientByNetlockId = {};
    const clientByName = {};
    for (const c of existingClients) {
      if (c.netlock_tenant_id) clientByNetlockId[c.netlock_tenant_id] = c;
      if (c.company_name) clientByName[c.company_name.toLowerCase().trim()] = c;
    }
    const tenantResults = { created: [], updated: [] };
    for (const tenant of tenants) {
      const name = decodeB64Name(tenant) || `Tenant ${tenant.id}`;
      const tenantLocations = locations.filter(l => l.tenant_id === tenant.id);
      const clientData = {
        company_name: name,
        notes: tenant.description || "",
        status: "Active",
        client_type: "Managed Services",
        netlock_tenant_id: String(tenant.id),
        netlock_tenant_guid: tenant.guid,
        netlock_location: tenantLocations[0]?.name || "",
      };
      const contactPeople = [
        tenant.contact_person_one, tenant.contact_person_two,
        tenant.contact_person_three,
      ].filter(Boolean);
      if (contactPeople.length > 0) {
        const parts = contactPeople[0].split(" ");
        clientData.first_name = cleanName(parts[0] || "");
        clientData.last_name = cleanName(parts.slice(1).join(" ") || "");
      }
      let existingClient = clientByNetlockId[String(tenant.id)];
      // Fallback: check by company name if no netlock_tenant_id match
      if (!existingClient) {
        const normalisedName = name.toLowerCase().trim();
        existingClient = clientByName[normalisedName];
      }
      
      if (existingClient) {
        await base44.asServiceRole.entities.Client.update(existingClient.id, clientData);
        tenantResults.updated.push(name);
      } else {
        const createdClient = await base44.asServiceRole.entities.Client.create(clientData);
        tenantResults.created.push(name);

        // Activate new tenant for rmm-admin user
        try {
          const rmmAdminUsers = await base44.asServiceRole.entities.User.filter({ role: "admin" });
          for (const user of rmmAdminUsers) {
            const existingPerms = await base44.asServiceRole.entities.UserPermission.filter({ user_email: user.email });
            const rmmAdminPerm = existingPerms.find(p => p.permission_name === "rmm_admin");
            if (rmmAdminPerm) {
              const assignedTenants = rmmAdminPerm.assigned_tenants || [];
              if (!assignedTenants.includes(createdClient.id)) {
                assignedTenants.push(createdClient.id);
                await base44.asServiceRole.entities.UserPermission.update(rmmAdminPerm.id, { assigned_tenants: assignedTenants });
              }
            }
          }
        } catch (_) {}
      }
    }
    results.tenants = tenantResults;

    // ── SYNC DEVICES → ASSETS ──
    const [devices] = await conn.query(`SELECT * FROM devices ORDER BY id`);
    const [infoRows] = await optionalQuery(conn, `
      SELECT dih.device_id, dih.json
      FROM device_information_history dih
      INNER JOIN (
        SELECT device_id, MAX(id) as max_id FROM device_information_history GROUP BY device_id
      ) latest ON dih.device_id = latest.device_id AND dih.id = latest.max_id
    `);
    const infoMap = {};
    for (const row of infoRows) {
      try { infoMap[row.device_id] = JSON.parse(row.json); } catch (_) {}
    }
    const existingAssets = await base44.asServiceRole.entities.Asset.filter({});
    const assetByNetlockId = {};
    for (const a of existingAssets) {
      if (a.rmm_node_id) assetByNetlockId[a.rmm_node_id] = a;
    }
    const allClients = await base44.asServiceRole.entities.Client.filter({});
    const clientByNetlockTenantId = {};
    for (const c of allClients) {
      if (c.netlock_tenant_id) clientByNetlockTenantId[c.netlock_tenant_id] = c;
    }
    const deviceResults = { created: [], updated: [] };
    for (const device of devices) {
      const info = infoMap[device.id] || {};
      const netlockId = `nl_${device.id}`;
      const matchedClient = device.tenant_id ? clientByNetlockTenantId[String(device.tenant_id)] : null;
      const assetData = {
        name: device.device_name || `Device ${device.id}`,
        asset_type: guessAssetType(info, device.platform),
        // NetLock DB: online=0 means device IS online, online=1 means offline
        status: device.online === 0 ? "Active" : "Inactive",
        client_id: matchedClient?.id || "",
        rmm_node_id: netlockId,
        os: info.OperatingSystem || device.operating_system || device.os || device.platform || "",
        os_version: info.OsVersion || "",
        ip_address: info.IpAddresses?.[0] || device.ip_address_internal || device.ip_address || device.local_ip || "",
        mac_address: info.MacAddresses?.[0] || "",
        serial_number: device.hwid || "",
        notes: `NetLock: tenant=${device.tenant_name}, group=${device.group_name}`,
        custom_data: { netlock_id: device.id, netlock_tenant_id: device.tenant_id, online: device.online },
      };
      if (assetByNetlockId[netlockId]) {
        await base44.asServiceRole.entities.Asset.update(assetByNetlockId[netlockId].id, assetData);
        deviceResults.updated.push(assetData.name);
      } else {
        await base44.asServiceRole.entities.Asset.create(assetData);
        deviceResults.created.push(assetData.name);
      }
    }
    results.devices = deviceResults;

    // Record last sync time
    try {
      const existing = await base44.asServiceRole.entities.AppSetting.filter({ key: "rmm_last_sync" });
      const now = new Date().toISOString();
      if (existing[0]) {
        await base44.asServiceRole.entities.AppSetting.update(existing[0].id, { value: now });
      } else {
        await base44.asServiceRole.entities.AppSetting.create({ key: "rmm_last_sync", category: "rmm", value: now });
      }
    } catch (_) {}

    return Response.json({ success: true, results });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  } finally {
    await conn.end();
  }
});
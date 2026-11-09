import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';
import { createConnection } from 'npm:mysql2@3.11.0/promise';
import { optionalQuery } from '../../shared/netlockDb.ts';

const rawHost = (Deno.env.get("NETLOCK_MYSQL_HOST") || "").trim().replace(/^https?:\/\//, "").replace(/\/$/, "").replace(/:\d+$/, "");

const dbConfig = {
  host: rawHost,
  port: parseInt(Deno.env.get("NETLOCK_MYSQL_PORT") || "3307"),
  database: (Deno.env.get("NETLOCK_MYSQL_DATABASE") || "").trim(),
  user: (Deno.env.get("NETLOCK_MYSQL_USER") || "").trim(),
  password: Deno.env.get("NETLOCK_MYSQL_PASSWORD"),
  ssl: false,
  connectTimeout: 10000,
};

const NETLOCK_URL = (Deno.env.get("NETLOCK_RMM_URL") || "").replace(/\/$/, "");

Deno.serve(async (req) => {
  let user;
  try {
    const base44 = createClientFromRequest(req);
    user = await base44.auth.me();
  } catch(e) {
    return Response.json({ error: "Auth failed", detail: e.message }, { status: 401 });
  }
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const base44 = createClientFromRequest(req);
  let body = {};
  try { body = await req.json(); } catch(_) {}
  const { action } = body;

  let conn;
  try {
    conn = await createConnection(dbConfig);
  } catch(e) {
    return Response.json({ error: "DB connection failed", detail: e.message }, { status: 500 });
  }

  try {
    // ── SYNC TENANTS → CLIENTS ──────────────────────────────────────────
    if (action === "sync_tenants") {
      const [tenants] = await conn.query(`SELECT * FROM tenants ORDER BY id`);
      const [locations] = await conn.query(`SELECT * FROM locations ORDER BY id`);

      // Get existing clients to check for duplicates
      const existingClients = await base44.asServiceRole.entities.Client.filter({});
      const clientByNetlockId = {};
      const clientByName = {};
      for (const c of existingClients) {
        if (c.netlock_tenant_id) clientByNetlockId[c.netlock_tenant_id] = c;
        if (c.company_name) clientByName[c.company_name.toLowerCase().trim()] = c;
      }

      const results = { created: [], updated: [], skipped: [] };

      for (const tenant of tenants) {
        const name = decodeB64Name(tenant) || `Tenant ${tenant.id}`;
        const contactPeople = [
          tenant.contact_person_one, tenant.contact_person_two,
          tenant.contact_person_three, tenant.contact_person_four, tenant.contact_person_five
        ].filter(Boolean);

        const tenantLocations = locations.filter(l => l.tenant_id === tenant.id);
        const primaryLocation = tenantLocations[0];

        const clientData = {
          company_name: name,
          notes: tenant.description || "",
          status: "Active",
          client_type: "Managed Services",
          netlock_tenant_id: String(tenant.id),
          netlock_tenant_guid: tenant.guid,
          netlock_location: primaryLocation?.name || "",
        };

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
          results.updated.push(name);
        } else {
          await base44.asServiceRole.entities.Client.create(clientData);
          results.created.push(name);
        }
      }

      return Response.json({ success: true, results });
    }

    // ── SYNC DEVICES → ASSETS/RMM NODES ─────────────────────────────────
    if (action === "sync_devices") {
      const [devices] = await conn.query(`SELECT * FROM devices ORDER BY id`);
      const [infoRows] = await optionalQuery(conn, `
        SELECT dih.device_id, dih.date, dih.json
        FROM device_information_history dih
        INNER JOIN (
          SELECT device_id, MAX(id) as max_id FROM device_information_history GROUP BY device_id
        ) latest ON dih.device_id = latest.device_id AND dih.id = latest.max_id
      `);

      const infoMap = {};
      for (const row of infoRows) {
        try { infoMap[row.device_id] = JSON.parse(row.json); } catch(_) {}
      }

      // Get existing assets
      const existingAssets = await base44.asServiceRole.entities.Asset.filter({});
      const assetByNetlockId = {};
      for (const a of existingAssets) {
        if (a.rmm_node_id) assetByNetlockId[a.rmm_node_id] = a;
      }

      // Get clients to map tenant_name -> client_id
      const clients = await base44.asServiceRole.entities.Client.filter({});
      const clientByName = {};
      for (const c of clients) {
        if (c.company_name) clientByName[c.company_name.toLowerCase()] = c;
        if (c.netlock_tenant_id) clientByName[`id:${c.netlock_tenant_id}`] = c;
      }

      const results = { created: [], updated: [], skipped: [] };

      for (const device of devices) {
        const info = infoMap[device.id] || {};
        const netlockId = `nl_${device.id}`;

        // Try to find matching client
        let clientId = null;
        if (device.tenant_id) {
          const c = clientByName[`id:${device.tenant_id}`];
          if (c) clientId = c.id;
        }
        if (!clientId && device.tenant_name) {
          const c = clientByName[device.tenant_name.toLowerCase()];
          if (c) clientId = c.id;
        }

        // NetLock: device is online if last_access was within 15 minutes
        const lastAccessRaw = device.last_access || null;
        const isOnline = lastAccessRaw && (Date.now() - new Date(lastAccessRaw).getTime()) < 15 * 60 * 1000;
        const netlockStatus = isOnline ? "Active" : "Inactive";
        const lastSeen = lastAccessRaw ? new Date(lastAccessRaw).toISOString() : null;

        const assetData = {
          name: device.device_name || device.label || `Device ${device.id}`,
          asset_type: guessAssetType(info, device.platform, device.device_name || device.label || ""),
          status: netlockStatus,
          client_id: clientId || "",
          rmm_node_id: netlockId,
          os: info.OperatingSystem || info.os || device.operating_system || device.os || device.platform || "",
          os_version: info.OsVersion || "",
          ip_address: info.IpAddresses?.[0] || info.ip_address || device.ip_address_internal || device.ip_address || device.local_ip || "",
          mac_address: info.MacAddresses?.[0] || "",
          serial_number: device.hwid || "",
          ...(lastSeen ? { warranty_expiry: null } : {}), // keep field clean
          notes: `NetLock: tenant=${device.tenant_name}, group=${device.group_name}, location=${device.location_name}`,
          custom_data: {
            netlock_id: device.id,
            netlock_access_key: device.access_key,
            netlock_tenant_id: device.tenant_id,
            netlock_group_id: device.group_id,
            netlock_platform: device.platform,
            agent_version: device.agent_version,
            last_seen: lastSeen,
          }
        };

        if (assetByNetlockId[netlockId]) {
          await base44.asServiceRole.entities.Asset.update(assetByNetlockId[netlockId].id, assetData);
          results.updated.push(assetData.name);
        } else {
          await base44.asServiceRole.entities.Asset.create(assetData);
          results.created.push(assetData.name);
        }
      }

      return Response.json({ success: true, results });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });
  } catch(e) {
    return Response.json({ error: e.message });
  } finally {
    await conn.end();
  }
});

function cleanName(str) {
  return (str || "").replace(/^[\u0000-\u001F\u007F-\u009F\uFEFF\uFFFD]+/, "").replace(/[\u0000-\u001F\u007F-\u009F\uFEFF\uFFFD]+$/, "").trim();
}

function decodeB64Name(r) {
  return ((r.company && r.company.trim()) || (r.name && r.name.trim()) || "").trim();
}

function guessAssetType(info, platform, deviceName) {
  const os = (info.OperatingSystem || info.os || platform || "").toLowerCase();
  const name = deviceName.toLowerCase();
  const chassis = (info.ChassisType || info.chassis_type || "").toLowerCase();

  if (os.includes("server") || chassis.includes("server")) return "Server";
  if (os.includes("android") || os.includes("ios") || chassis.includes("mobile")) return "Mobile";
  if (
    chassis.includes("notebook") || chassis.includes("laptop") || chassis.includes("portable") ||
    name.includes("laptop") || name.includes("notebook") || name.includes("macbook")
  ) return "Laptop";
  if (os.includes("mac") || name.includes("imac") || name.includes("mac mini")) return "Desktop";
  if (os.includes("linux") && (name.includes("srv") || name.includes("server") || name.includes("nas"))) return "Server";
  return "Desktop";
}
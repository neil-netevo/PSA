import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { createConnection } from 'npm:mysql2@3.11.0/promise';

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

// Use company name when available, fall back to the name identifier as-is
function decodeB64Name(r) {
  if (typeof r === "string") return (r || "").trim();
  return ((r && (r.company || r.name)) || "").trim();
}

function tenantDisplayName(r) {
  return ((r.company && r.company.trim()) || (r.name && r.name.trim()) || `Tenant ${r.id}`).trim();
}

// NetLock uses plain text for name field
function encodeB64Name(str) {
  return (str || "").trim();
}

function generateGUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

async function getConn() {
  return await createConnection(dbConfig);
}

Deno.serve(async (req) => {
  // Clone request so SDK can still read the body for auth token after we parse it
  const reqClone = req.clone();
  let body = {};
  try { body = await req.json(); } catch(_) {}
  const { action, table } = body;

  let user;
  try {
    const base44 = createClientFromRequest(reqClone);
    user = await base44.auth.me();
  } catch(e) {
    return Response.json({ error: "Auth failed", detail: e.message }, { status: 401 });
  }
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  let conn;
  try {
    conn = await getConn();
  } catch(e) {
    return Response.json({ error: "DB connection failed", detail: e.message }, { status: 500 });
  }

  try {
    if (action === "test") {
      const [rows] = await conn.query("SELECT VERSION() as version");
      return Response.json({ success: true, version: rows[0].version });
    }

    if (action === "list_tables") {
      const [rows] = await conn.query("SHOW TABLES");
      return Response.json({ tables: rows });
    }

    if (action === "describe_table") {
      if (!table) return Response.json({ error: "table required" }, { status: 400 });
      const safeName = table.replace(/[^a-zA-Z0-9_]/g, '');
      const [rows] = await conn.query(`DESCRIBE \`${safeName}\``);
      return Response.json({ columns: rows });
    }

    if (action === "query_table") {
      if (!table) return Response.json({ error: "table required" }, { status: 400 });
      const safeName = table.replace(/[^a-zA-Z0-9_]/g, '');
      const [rows] = await conn.query(`SELECT * FROM \`${safeName}\` LIMIT 10`);
      return Response.json({ rows });
    }

    // Get all tenants (= clients in NetLock)
    if (action === "get_tenants") {
      const [rows] = await conn.query(`SELECT * FROM tenants ORDER BY id`);
      const decoded = rows.map(r => ({
        ...r,
        name_decoded: tenantDisplayName(r)
      }));
      return Response.json({ tenants: decoded });
    }

    // Get locations
    if (action === "get_locations") {
      const [rows] = await conn.query(`SELECT * FROM locations ORDER BY tenant_id, id`);
      return Response.json({ locations: rows });
    }

    // Get devices with latest info JSON parsed
    if (action === "get_devices") {
      const [devices] = await conn.query(`SELECT * FROM devices ORDER BY tenant_name, device_name`);
      const [infoRows] = await conn.query(`
        SELECT dih.device_id, dih.date, dih.json
        FROM device_information_history dih
        INNER JOIN (
          SELECT device_id, MAX(id) as max_id FROM device_information_history GROUP BY device_id
        ) latest ON dih.device_id = latest.device_id AND dih.id = latest.max_id
      `);
      // Build a map of device_id -> parsed info
      const infoMap = {};
      for (const row of infoRows) {
        try {
          infoMap[row.device_id] = typeof row.json === 'string' ? JSON.parse(row.json) : row.json;
        } catch(_) {
          infoMap[row.device_id] = null;
        }
      }
      const result = devices.map(d => ({
        ...d,
        info: infoMap[d.id] || null
      }));
      return Response.json({ devices: result });
    }

    // Find device by name
    if (action === "find_device") {
      const { device_name } = body;
      if (!device_name) return Response.json({ error: "device_name required" }, { status: 400 });
      const [rows] = await conn.query(`SELECT id, device_name, tenant_id, tenant_name, location_id, location_name FROM devices WHERE device_name LIKE ?`, [`%${device_name}%`]);
      return Response.json({ devices: rows });
    }

    // Move device to a different tenant/location
    if (action === "move_device") {
      const { device_id, tenant_id, tenant_name, location_id, location_name } = body;
      if (!device_id || !tenant_id) return Response.json({ error: "device_id and tenant_id required" }, { status: 400 });
      await conn.query(
        `UPDATE devices SET tenant_id = ?, tenant_name = ?, location_id = ?, location_name = ? WHERE id = ?`,
        [parseInt(tenant_id), tenant_name || '', location_id ? parseInt(location_id) : null, location_name || '', parseInt(device_id)]
      );
      return Response.json({ success: true });
    }

    // Get device detail
    if (action === "get_device_detail") {
      const { device_id } = body;
      if (!device_id) return Response.json({ error: "device_id required" }, { status: 400 });
      const [device] = await conn.query(`SELECT * FROM devices WHERE id = ${parseInt(device_id)}`);
      const [info] = await conn.query(`SELECT * FROM device_information_history WHERE device_id = ${parseInt(device_id)} ORDER BY id DESC LIMIT 1`);
      const [events] = await conn.query(`SELECT * FROM events WHERE device_id = ${parseInt(device_id)} ORDER BY id DESC LIMIT 50`);
      let parsedInfo = null;
      if (info[0]?.json) {
        try { parsedInfo = JSON.parse(info[0].json); } catch(_) {}
      }
      return Response.json({ device: device[0], info: parsedInfo, events });
    }

    // Get events/alerts
    if (action === "get_events") {
      const [rows] = await conn.query(`SELECT * FROM events ORDER BY id DESC LIMIT 200`);
      return Response.json({ events: rows });
    }

    // Get automations
    if (action === "get_automations") {
      const [rows] = await conn.query(`SELECT * FROM automations ORDER BY id DESC LIMIT 100`);
      // decode name if base64
      const decoded = rows.map(r => {
        const name = tenantDisplayName(r);
        return { ...r, name_decoded: name };
      });
      return Response.json({ automations: decoded });
    }

    // Full sync data - tenants + locations + devices (no heavy info blobs)
    if (action === "sync_all") {
      const [tenants] = await conn.query(`SELECT * FROM tenants ORDER BY id`);
      const [locations] = await conn.query(`SELECT * FROM locations ORDER BY id`);
      // Fetch device summary only — exclude heavy info JSON to keep response small
      const [devices] = await conn.query(`SELECT id, tenant_id, location_id, device_name, tenant_name, location_name, platform, agent_version, last_access, synced, authorized, cpu_usage, ram_usage, ip_address_internal, operating_system FROM devices ORDER BY id`);

      const decodedTenants = tenants.map(r => ({ ...r, name_decoded: tenantDisplayName(r) }));

      return Response.json({ tenants: decodedTenants, locations, devices });
    }

    // Create tenant
    if (action === "create_tenant") {
      const { name, description } = body;
      if (!name) return Response.json({ error: "name required" }, { status: 400 });
      const plainName = name.trim();
      const guid = generateGUID();
      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const [result] = await conn.query(
        `INSERT INTO tenants (guid, name, company, description, author, date) VALUES (?, ?, ?, ?, ?, ?)`,
        [guid, plainName, plainName, description || '', 'admin', now]
      );
      return Response.json({ success: true, id: result.insertId, guid });
    }

    // Fix existing tenants missing guid/company/author (repair broken records)
    if (action === "fix_tenants") {
      const [rows] = await conn.query(`SELECT * FROM tenants`);
      let fixed = 0;
      for (const r of rows) {
        const needsGuid = !r.guid;
        const needsCompany = !r.company;
        const needsAuthor = !r.author;
        // Detect accidentally Base64-encoded names
        const isBase64Name = r.name && /^[A-Za-z0-9+/]{4,}={0,2}$/.test(r.name) && r.company && r.name !== r.company;
        if (needsGuid || needsCompany || needsAuthor || isBase64Name) {
          const displayName = r.company || tenantDisplayName(r);
          const guid = needsGuid ? generateGUID() : r.guid;
          const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
          await conn.query(
            `UPDATE tenants SET guid = ?, company = ?, name = ?, author = ?, date = COALESCE(date, ?) WHERE id = ?`,
            [guid, displayName, displayName, r.author || 'admin', now, r.id]
          );
          fixed++;
        }
      }
      return Response.json({ success: true, fixed });
    }

    // Update tenant
    if (action === "update_tenant") {
      const { tenant_id, name, description, company_name } = body;
      if (!tenant_id) return Response.json({ error: "tenant_id required" }, { status: 400 });
      const tenantName = (name || description || "").trim();
      const company = (company_name || tenantName).trim();
      await conn.query(
        `UPDATE tenants SET name = ?, company = ?, description = ? WHERE id = ?`,
        [tenantName, company, description || tenantName, parseInt(tenant_id)]
      );
      return Response.json({ success: true });
    }

    // Delete tenant (integrity check: no devices)
    if (action === "delete_tenant") {
      const { tenant_id } = body;
      if (!tenant_id) return Response.json({ error: "tenant_id required" }, { status: 400 });
      const [devices] = await conn.query(`SELECT COUNT(*) as cnt FROM devices WHERE tenant_id = ?`, [parseInt(tenant_id)]);
      if (devices[0].cnt > 0) {
        return Response.json({ error: `Cannot delete: ${devices[0].cnt} device(s) exist in this tenant` }, { status: 409 });
      }
      const [locs] = await conn.query(`SELECT COUNT(*) as cnt FROM locations WHERE tenant_id = ?`, [parseInt(tenant_id)]);
      if (locs[0].cnt > 0) {
        return Response.json({ error: `Cannot delete: ${locs[0].cnt} location(s) exist in this tenant. Remove them first.` }, { status: 409 });
      }
      await conn.query(`DELETE FROM tenants WHERE id = ?`, [parseInt(tenant_id)]);
      return Response.json({ success: true });
    }

    // Force delete tenant (removes locations too, but not if devices exist)
    if (action === "force_delete_tenant") {
      const { tenant_id } = body;
      if (!tenant_id) return Response.json({ error: "tenant_id required" }, { status: 400 });
      const [devs] = await conn.query(`SELECT COUNT(*) as cnt FROM devices WHERE tenant_id = ?`, [parseInt(tenant_id)]);
      if (devs[0].cnt > 0) {
        return Response.json({ error: `Cannot delete: ${devs[0].cnt} device(s) still in this tenant. Move or delete them first.` }, { status: 409 });
      }
      await conn.query(`DELETE FROM locations WHERE tenant_id = ?`, [parseInt(tenant_id)]);
      await conn.query(`DELETE FROM tenants WHERE id = ?`, [parseInt(tenant_id)]);
      return Response.json({ success: true });
    }

    // Create location
    if (action === "create_location") {
      const { tenant_id, name, description } = body;
      if (!tenant_id || !name) return Response.json({ error: "tenant_id and name required" }, { status: 400 });
      const guid = generateGUID();
      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const [result] = await conn.query(
        `INSERT INTO locations (tenant_id, guid, name, description, author, date) VALUES (?, ?, ?, ?, ?, ?)`,
        [parseInt(tenant_id), guid, name, description || '', 'admin', now]
      );
      return Response.json({ success: true, id: result.insertId, guid });
    }

    // Delete location (integrity check: no devices)
    if (action === "delete_location") {
      const { location_id } = body;
      if (!location_id) return Response.json({ error: "location_id required" }, { status: 400 });
      const [devices] = await conn.query(`SELECT COUNT(*) as cnt FROM devices WHERE location_id = ?`, [parseInt(location_id)]);
      if (devices[0].cnt > 0) {
        return Response.json({ error: `Cannot delete: ${devices[0].cnt} device(s) exist in this location` }, { status: 409 });
      }
      await conn.query(`DELETE FROM locations WHERE id = ?`, [parseInt(location_id)]);
      return Response.json({ success: true });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });
  } catch(e) {
    console.error("netlockMySQL error:", e);
    return Response.json({ error: e.message, detail: String(e) }, { status: 500 });
  } finally {
    if (conn) await conn.end();
  }
});
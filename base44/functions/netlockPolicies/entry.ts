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

function now() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function parseJson(str) {
  if (!str) return {};
  try { return typeof str === 'string' ? JSON.parse(str) : str; } catch(_) { return {}; }
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { action, policyId, automationId, data } = body;

  let conn;
  try {
    conn = await createConnection(dbConfig);
  } catch(e) {
    return Response.json({ error: "DB connection failed: " + e.message }, { status: 500 });
  }

  try {
    // ── AUTOMATIONS (real NetLock table) ──────────────────────────────────
    if (action === "list_automations") {
      const [rows] = await conn.query(`SELECT * FROM automations ORDER BY id DESC`);
      const automations = rows.map(r => ({
        ...r,
        json_data: parseJson(r.json),
        enabled: true, // NetLock automations don't have an enabled flag, default true
      }));
      return Response.json({ success: true, automations });
    }

    if (action === "create_automation") {
      const d = data || {};
      const [result] = await conn.query(
        `INSERT INTO automations (name, description, author, date, category, sub_category, condition, expected_result, trigger, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          d.name || 'New Automation',
          d.description || '',
          user.email || 'admin',
          now(),
          d.category || 0,
          d.sub_category || 0,
          d.condition || 1,
          d.expected_result || '',
          d.trigger || 'Default',
          JSON.stringify(d),
        ]
      );
      return Response.json({ success: true, id: result.insertId });
    }

    if (action === "update_automation" && automationId) {
      const d = data || {};
      await conn.query(
        `UPDATE automations SET name=?, description=?, category=?, sub_category=?, condition_val=?, expected_result=?, trigger=?, json=? WHERE id=?`,
        [
          d.name,
          d.description || '',
          d.category || 0,
          d.sub_category || 0,
          d.condition || 1,
          d.expected_result || '',
          d.trigger || 'Default',
          JSON.stringify(d),
          parseInt(automationId),
        ]
      ).catch(async () => {
        // fallback: column might be named differently
        await conn.query(
          `UPDATE automations SET name=?, description=?, json=? WHERE id=?`,
          [d.name, d.description || '', JSON.stringify(d), parseInt(automationId)]
        );
      });
      return Response.json({ success: true });
    }

    if (action === "delete_automation" && automationId) {
      await conn.query(`DELETE FROM automations WHERE id = ?`, [parseInt(automationId)]);
      return Response.json({ success: true });
    }

    // ── POLICIES (stored in automations table with category=1) ───────────
    if (action === "list_policies") {
      // NetLock doesn't have a separate policies table - use automations with category type
      const [rows] = await conn.query(`SELECT * FROM automations WHERE category = 1 ORDER BY id DESC`);
      const policies = rows.map(r => ({
        ...r,
        type: r.expected_result || 'Custom',
        enabled: true,
      }));
      return Response.json({ success: true, policies });
    }

    if (action === "create_policy") {
      const d = data || {};
      const [result] = await conn.query(
        `INSERT INTO automations (name, description, author, date, category, sub_category, condition, expected_result, trigger, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          d.name || 'New Policy',
          d.description || '',
          user.email || 'admin',
          now(),
          1, // category=1 means policy
          0,
          1,
          d.type || 'Custom',
          'Policy',
          JSON.stringify(d),
        ]
      );
      return Response.json({ success: true, id: result.insertId });
    }

    if (action === "update_policy" && policyId) {
      const d = data || {};
      await conn.query(
        `UPDATE automations SET name=?, description=?, expected_result=?, json=? WHERE id=?`,
        [d.name, d.description || '', d.type || 'Custom', JSON.stringify(d), parseInt(policyId)]
      );
      return Response.json({ success: true });
    }

    if (action === "delete_policy" && policyId) {
      await conn.query(`DELETE FROM automations WHERE id = ?`, [parseInt(policyId)]);
      return Response.json({ success: true });
    }

    // ── SCRIPTS ──────────────────────────────────────────────────────────
    if (action === "list_scripts") {
      const [rows] = await conn.query(`SELECT id, name, description, author, date, platform, shell FROM scripts ORDER BY name`);
      return Response.json({ success: true, scripts: rows });
    }

    // ── GROUPS ───────────────────────────────────────────────────────────
    if (action === "list_groups") {
      const [rows] = await conn.query(`SELECT * FROM \`groups\` ORDER BY name`);
      return Response.json({ success: true, groups: rows });
    }

    // ── DEVICE DETAIL (rich data for asset modal tabs) ───────────────────
    if (action === "get_device_detail") {
      const { nodeId } = body;
      if (!nodeId) return Response.json({ error: "nodeId required" }, { status: 400 });
      const [rows] = await conn.query(
        `SELECT id, device_name, platform, operating_system, architecture, domain, timezone,
                ip_address_internal, ip_address_external, last_access, last_boot, last_active_user,
                cpu, cpu_usage, mainboard, gpu, ram, ram_usage,
                tpm, antivirus_solution, firewall_status, antivirus_products, antivirus_information,
                disks, network_adapters,
                applications_installed, applications_services, applications_logon,
                applications_scheduled_tasks, applications_drivers, processes,
                update_pending, update_started, agent_version, authorized, blacklisted, synced,
                uptime_monitoring_enabled, tenant_name, location_name, group_name
         FROM devices WHERE id = ? LIMIT 1`,
        [parseInt(nodeId)]
      );
      if (!rows.length) return Response.json({ error: "Device not found" }, { status: 404 });
      const d = rows[0];
      // Parse all JSON fields
      const jsonFields = ['antivirus_products','antivirus_information','disks','network_adapters',
        'applications_installed','applications_services','applications_logon',
        'applications_scheduled_tasks','applications_drivers','processes'];
      for (const f of jsonFields) {
        d[f] = parseJson(d[f]);
      }
      return Response.json({ success: true, device: d });
    }

    // ── RAW DEVICE INSPECT ───────────────────────────────────────────────
    if (action === "inspect_devices") {
      const [cols] = await conn.query(`SHOW COLUMNS FROM devices`);
      const [tables] = await conn.query(`SHOW TABLES`);
      // Return minimal data only
      const fields = cols.map(c => `${c.Field}|${c.Type}`);
      const tableList = tables.map(t => Object.values(t)[0]);
      return Response.json({ success: true, fields, tables: tableList });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });

  } catch(e) {
    return Response.json({ error: e.message }, { status: 500 });
  } finally {
    await conn.end();
  }
});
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
  if (!str) return null;
  try { return typeof str === 'string' ? JSON.parse(str) : str; } catch(_) { return str; }
}

function serializeJson(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') return val;
  return JSON.stringify(val);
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

    // ── REAL POLICIES TABLE ───────────────────────────────────────────────
    if (action === "list_policies") {
      const [rows] = await conn.query(`SELECT * FROM policies ORDER BY name ASC`);
      const JSON_FIELDS = [
        'antivirus_settings','antivirus_exclusions','antivirus_scan_jobs',
        'antivirus_controlled_folder_access_folders','sensors','jobs',
        'tray_icon_settings','agent_settings','patch_management_settings',
        'script_policy','windows_firewall_settings','scripting_settings','network_discovery_settings'
      ];
      const policies = rows.map(r => {
        const p = { ...r };
        for (const f of JSON_FIELDS) {
          if (p[f] !== undefined) p[f] = parseJson(p[f]);
        }
        return p;
      });
      // Also get device count per policy
      const [devRows] = await conn.query(`SELECT policy_id, COUNT(*) as count FROM devices WHERE policy_id IS NOT NULL GROUP BY policy_id`).catch(() => [[]]);
      const devMap = {};
      for (const dr of devRows) devMap[dr.policy_id] = dr.count;
      for (const p of policies) p._device_count = devMap[p.id] || 0;

      return Response.json({ success: true, policies });
    }

    if (action === "get_policy") {
      const { policyId: pid } = body;
      if (!pid) return Response.json({ error: "policyId required" }, { status: 400 });
      const [rows] = await conn.query(`SELECT * FROM policies WHERE id = ? LIMIT 1`, [parseInt(pid)]);
      if (!rows.length) return Response.json({ error: "Policy not found" }, { status: 404 });
      const p = { ...rows[0] };
      const JSON_FIELDS = [
        'antivirus_settings','antivirus_exclusions','antivirus_scan_jobs',
        'antivirus_controlled_folder_access_folders','sensors','jobs',
        'tray_icon_settings','agent_settings','patch_management_settings',
        'script_policy','windows_firewall_settings','scripting_settings','network_discovery_settings'
      ];
      for (const f of JSON_FIELDS) {
        if (p[f] !== undefined) p[f] = parseJson(p[f]);
      }
      return Response.json({ success: true, policy: p });
    }

    if (action === "create_policy") {
      const d = data || {};
      const [result] = await conn.query(
        `INSERT INTO policies (name, description, author, date, antivirus_settings, antivirus_exclusions, antivirus_scan_jobs, sensors, jobs, agent_settings) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          d.name || 'New Policy',
          d.description || '',
          user.email || 'admin',
          now(),
          serializeJson(d.antivirus_settings || {}),
          serializeJson(d.antivirus_exclusions || []),
          serializeJson(d.antivirus_scan_jobs || []),
          serializeJson(d.sensors || []),
          serializeJson(d.jobs || []),
          serializeJson(d.agent_settings || {}),
        ]
      );
      return Response.json({ success: true, id: result.insertId });
    }

    if (action === "update_policy" && policyId) {
      const d = data || {};
      await conn.query(
        `UPDATE policies SET name=?, description=?, antivirus_settings=?, antivirus_exclusions=?, antivirus_scan_jobs=?, sensors=?, jobs=?, agent_settings=? WHERE id=?`,
        [
          d.name,
          d.description || '',
          serializeJson(d.antivirus_settings || {}),
          serializeJson(d.antivirus_exclusions || []),
          serializeJson(d.antivirus_scan_jobs || []),
          serializeJson(d.sensors || []),
          serializeJson(d.jobs || []),
          serializeJson(d.agent_settings || {}),
          parseInt(policyId),
        ]
      );
      return Response.json({ success: true });
    }

    if (action === "delete_policy" && policyId) {
      await conn.query(`DELETE FROM policies WHERE id = ?`, [parseInt(policyId)]);
      return Response.json({ success: true });
    }

    // Assign a policy to a device
    if (action === "assign_policy_to_device") {
      const { deviceId, pid } = body;
      if (!deviceId) return Response.json({ error: "deviceId required" }, { status: 400 });
      if (pid) {
        await conn.query(`UPDATE devices SET policy_id=? WHERE id=?`, [parseInt(pid), parseInt(deviceId)]);
      } else {
        await conn.query(`UPDATE devices SET policy_id=NULL WHERE id=?`, [parseInt(deviceId)]);
      }
      return Response.json({ success: true });
    }

    // Get devices with their assigned policy
    if (action === "list_devices_with_policies") {
      const [rows] = await conn.query(
        `SELECT d.id, d.device_name, d.platform, d.tenant_name, d.group_name, d.ip_address_internal, d.last_access, d.authorized,
                p.id as policy_id, p.name as policy_name
         FROM devices d
         LEFT JOIN policies p ON d.policy_id = p.id
         ORDER BY d.device_name ASC`
      ).catch(async () => {
        // policy_id column might not exist yet on devices table
        const [r] = await conn.query(`SELECT id, device_name, platform, tenant_name, group_name, ip_address_internal, last_access, authorized FROM devices ORDER BY device_name LIMIT 200`);
        return [r.map(d => ({ ...d, policy_id: null, policy_name: null }))];
      });
      return Response.json({ success: true, devices: rows });
    }

    // ── AUTOMATIONS (real NetLock table) ──────────────────────────────────
    if (action === "list_automations") {
      const [rows] = await conn.query(`SELECT * FROM automations ORDER BY id DESC`);
      const automations = rows.map(r => {
        const jsonData = parseJson(r.json) || {};
        // Spread stored json blob on top so all form fields are at the top level
        return { ...jsonData, ...r, id: r.id, json_data: jsonData, enabled: true };
      });
      return Response.json({ success: true, automations });
    }

    if (action === "list_tenants") {
      const [rows] = await conn.query(`SELECT id, name FROM tenants ORDER BY name`);
      return Response.json({ success: true, tenants: rows });
    }

    if (action === "list_devices_simple") {
      const [rows] = await conn.query(`SELECT id, device_name, tenant_id FROM devices ORDER BY device_name`);
      return Response.json({ success: true, devices: rows });
    }

    if (action === "create_automation") {
      const d = data || {};
      const [result] = await conn.query(
        `INSERT INTO automations (name, description, author, date, category, sub_category, \`condition\`, expected_result, \`trigger\`, device_id, tenant_id, location_id, group_id, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          d.name || 'New Automation',
          d.description || '',
          user.email || 'admin',
          now(),
          d.category != null ? parseInt(d.category) : 0,
          d.sub_category != null ? parseInt(d.sub_category) : 0,
          d.condition != null ? parseInt(d.condition) : 1,
          d.expected_result || '',
          d.trigger || '',
          d.device_id ? parseInt(d.device_id) : null,
          d.tenant_id ? parseInt(d.tenant_id) : null,
          d.location_id ? parseInt(d.location_id) : null,
          d.group_id ? parseInt(d.group_id) : null,
          JSON.stringify(d),
        ]
      );
      return Response.json({ success: true, id: result.insertId });
    }

    if (action === "update_automation" && automationId) {
      const d = data || {};
      await conn.query(
        `UPDATE automations SET name=?, description=?, category=?, sub_category=?, \`condition\`=?, expected_result=?, \`trigger\`=?, device_id=?, tenant_id=?, location_id=?, group_id=?, json=? WHERE id=?`,
        [
          d.name,
          d.description || '',
          d.category != null ? parseInt(d.category) : 0,
          d.sub_category != null ? parseInt(d.sub_category) : 0,
          d.condition != null ? parseInt(d.condition) : 1,
          d.expected_result || '',
          d.trigger || '',
          d.device_id ? parseInt(d.device_id) : null,
          d.tenant_id ? parseInt(d.tenant_id) : null,
          d.location_id ? parseInt(d.location_id) : null,
          d.group_id ? parseInt(d.group_id) : null,
          JSON.stringify(d),
          parseInt(automationId),
        ]
      );
      return Response.json({ success: true });
    }

    if (action === "delete_automation" && automationId) {
      await conn.query(`DELETE FROM automations WHERE id = ?`, [parseInt(automationId)]);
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

    // ── DEVICE DETAIL ─────────────────────────────────────────────────────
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
      const jsonFields = ['antivirus_products','antivirus_information','disks','network_adapters',
        'applications_installed','applications_services','applications_logon',
        'applications_scheduled_tasks','applications_drivers','processes'];
      for (const f of jsonFields) d[f] = parseJson(d[f]);
      return Response.json({ success: true, device: d });
    }

    // ── PATCH SUMMARY METRICS ─────────────────────────────────────────────
    if (action === "get_patch_summary") {
      const [[statusRows], [severityRows], [deviceRows]] = await Promise.all([
        conn.query(`SELECT du.status, COUNT(*) as count FROM device_updates du GROUP BY du.status`),
        conn.query(`SELECT au.severity, COUNT(*) as count FROM device_updates du JOIN devices_available_updates au ON du.update_id = au.id WHERE du.status = 'Available' GROUP BY au.severity`),
        conn.query(`SELECT d.id, d.device_name, d.tenant_name,
            COUNT(CASE WHEN du.status='Available' THEN 1 END) as pending,
            COUNT(CASE WHEN du.status='Failed' THEN 1 END) as failed,
            COUNT(CASE WHEN (au.severity='Critical' OR au.severity='Important') AND du.status='Available' THEN 1 END) as urgent_count
          FROM devices d
          LEFT JOIN device_updates du ON du.device_id = d.id
          LEFT JOIN devices_available_updates au ON du.update_id = au.id
          GROUP BY d.id`),
      ]);
      const statusMap = {};
      for (const r of statusRows) statusMap[r.status] = r.count;
      const severityMap = {};
      for (const r of severityRows) severityMap[r.severity] = r.count;

      const devicesWithPending = deviceRows.filter(d => d.pending > 0).length;
      const devicesUpToDate = deviceRows.filter(d => d.pending === 0 && d.failed === 0).length;
      const devicesWithFailed = deviceRows.filter(d => d.failed > 0).length;
      const devicesWithHighPriority = deviceRows.filter(d => d.urgent_count > 0).length;
      const importantPending = (severityMap['Critical'] || 0) + (severityMap['Important'] || 0) + (severityMap['High'] || 0);

      return Response.json({
        success: true,
        available: statusMap['Available'] || 0,
        installed: statusMap['Installed'] || 0,
        failed: statusMap['Failed'] || 0,
        installing: statusMap['Installing'] || 0,
        important_pending: importantPending,
        severity_breakdown: severityMap,
        devices_with_pending: devicesWithPending,
        devices_up_to_date: devicesUpToDate,
        devices_with_failed: devicesWithFailed,
        devices_with_high_priority: devicesWithHighPriority,
        total_devices: deviceRows.length,
      });
    }

    // ── PATCH STATUS FROM DEVICES TABLE ──────────────────────────────────
    if (action === "list_patch_status") {
      const [rows] = await conn.query(
        `SELECT d.id, d.device_name, d.tenant_name, d.group_name, d.platform, d.operating_system,
                d.update_pending, d.update_started, d.last_access, d.authorized,
                d.ip_address_internal, d.agent_version,
                COUNT(CASE WHEN du.status='Available' THEN 1 END) as pending_count,
                COUNT(CASE WHEN du.status='Failed' THEN 1 END) as failed_count,
                COUNT(CASE WHEN (au.severity='Critical' OR au.severity='Important') AND du.status='Available' THEN 1 END) as urgent_count
         FROM devices d
         LEFT JOIN device_updates du ON du.device_id = d.id
         LEFT JOIN devices_available_updates au ON du.update_id = au.id
         GROUP BY d.id
         ORDER BY d.device_name ASC LIMIT 500`
      );
      return Response.json({ success: true, devices: rows });
    }

    // ── PER-DEVICE PATCH DETAIL ───────────────────────────────────────────
    if (action === "get_device_patches") {
      const { deviceId } = body;
      if (!deviceId) return Response.json({ error: "deviceId required" }, { status: 400 });

      // JOIN device_updates (per-device status) with devices_available_updates (patch catalogue)
      const [rows] = await conn.query(
        `SELECT
           du.id,
           du.status,
           du.installed_date,
           du.reported_date,
           au.update_id,
           au.name,
           au.version,
           au.severity,
           au.update_type,
           au.update_source,
           au.description,
           au.support_url,
           au.cve_ids,
           au.approval_status,
           au.platform
         FROM device_updates du
         LEFT JOIN devices_available_updates au ON du.update_id = au.id
         WHERE du.device_id = ?
         ORDER BY
           FIELD(du.status, 'Available', 'Installing', 'Installed', 'Failed'),
           FIELD(au.severity, 'Critical', 'High', 'Important', 'Moderate', 'Low', 'Unspecified'),
           du.installed_date DESC
         LIMIT 300`,
        [parseInt(deviceId)]
      );

      return Response.json({ success: true, patches: rows, source: "device_updates" });
    }

    // ── PATCH CATALOG WITH FILTERS ───────────────────────────────────────
    if (action === "list_patches_catalog") {
      const { severity, status, search, tenantName, platform } = body;
      let sql = `SELECT au.id, au.update_id, au.name, au.version, au.severity, au.update_type,
                        au.update_source, au.description, au.support_url, au.cve_ids,
                        au.approval_status, au.platform,
                        COUNT(DISTINCT du.device_id) as affected_devices,
                        COUNT(CASE WHEN du.status='Available' THEN 1 END) as pending_installs,
                        COUNT(CASE WHEN du.status='Installed' THEN 1 END) as installed_count,
                        COUNT(CASE WHEN du.status='Failed' THEN 1 END) as failed_count
                 FROM devices_available_updates au
                 LEFT JOIN device_updates du ON du.update_id = au.id`;
      const params = [];
      const wheres = [];
      if (tenantName && tenantName !== 'all') {
        sql += ` LEFT JOIN devices d ON du.device_id = d.id`;
        wheres.push(`d.tenant_name = ?`); params.push(tenantName);
      }
      if (severity && severity !== 'all') { wheres.push(`au.severity = ?`); params.push(severity); }
      if (status && status !== 'all') { wheres.push(`au.approval_status = ?`); params.push(status); }
      if (platform && platform !== 'all') { wheres.push(`au.platform LIKE ?`); params.push(`%${platform}%`); }
      if (search) { wheres.push(`(au.name LIKE ? OR au.update_id LIKE ? OR au.cve_ids LIKE ?)`); params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
      if (wheres.length) sql += ` WHERE ` + wheres.join(' AND ');
      sql += ` GROUP BY au.id ORDER BY FIELD(au.severity,'Critical','Important','High','Moderate','Low','Unspecified'), pending_installs DESC LIMIT 300`;
      const [rows] = await conn.query(sql, params);
      return Response.json({ success: true, patches: rows });
    }

    // ── APPROVE / REJECT PATCHES ──────────────────────────────────────────
    if (action === "approve_patches") {
      const { patchIds, approvalStatus } = body; // approvalStatus: 'Approved' | 'Declined'
      if (!patchIds?.length) return Response.json({ error: "patchIds required" }, { status: 400 });
      const placeholders = patchIds.map(() => '?').join(',');
      await conn.query(`UPDATE devices_available_updates SET approval_status=? WHERE id IN (${placeholders})`, [approvalStatus, ...patchIds]);
      return Response.json({ success: true, updated: patchIds.length });
    }

    // ── APPLY APPROVED PATCHES (trigger install on affected devices) ───────
    if (action === "apply_approved_patches") {
      const { patchIds } = body;
      let sql = `SELECT DISTINCT du.device_id FROM device_updates du
                 JOIN devices_available_updates au ON du.update_id = au.id
                 WHERE au.approval_status = 'Approved' AND du.status = 'Available'`;
      const params = [];
      if (patchIds?.length) {
        const placeholders = patchIds.map(() => '?').join(',');
        sql += ` AND au.id IN (${placeholders})`;
        params.push(...patchIds);
      }
      const [deviceRows] = await conn.query(sql, params);
      const deviceIds = deviceRows.map(r => r.device_id);
      if (!deviceIds.length) return Response.json({ success: true, triggered: 0, message: "No devices with approved pending patches" });
      for (const did of deviceIds) {
        await conn.query(`UPDATE devices SET update_started=NOW() WHERE id=?`, [did]);
      }
      return Response.json({ success: true, triggered: deviceIds.length });
    }

    if (action === "trigger_updates") {
      const { deviceIds } = body;
      if (!deviceIds || !deviceIds.length) return Response.json({ error: "deviceIds required" }, { status: 400 });
      for (const did of deviceIds) {
        await conn.query(`UPDATE devices SET update_started=NOW() WHERE id=?`, [parseInt(did)]);
      }
      return Response.json({ success: true, count: deviceIds.length });
    }

    // ── DEVICE MONITORING ─────────────────────────────────────────────────
    if (action === "list_device_monitoring") {
      const [rows] = await conn.query(
        `SELECT id, device_name, tenant_name, group_name, platform, operating_system,
                cpu, cpu_usage, ram, ram_usage, disks, network_adapters,
                last_access, last_boot, last_active_user, uptime_monitoring_enabled,
                ip_address_internal, ip_address_external, authorized, antivirus_solution, firewall_status
         FROM devices ORDER BY device_name ASC LIMIT 500`
      );
      const jsonFields = ['disks', 'network_adapters'];
      const devices = rows.map(r => {
        const d = { ...r };
        for (const f of jsonFields) { if (d[f]) { try { d[f] = typeof d[f] === 'string' ? JSON.parse(d[f]) : d[f]; } catch(_) {} } }
        return d;
      });
      return Response.json({ success: true, devices });
    }

    // ── INSPECT ANY TABLE ─────────────────────────────────────────────────
    if (action === "inspect_devices") {
      const [cols] = await conn.query(`SHOW COLUMNS FROM devices`);
      const [tables] = await conn.query(`SHOW TABLES`);
      const fields = cols.map(c => `${c.Field}|${c.Type}`);
      const tableList = tables.map(t => Object.values(t)[0]);
      return Response.json({ success: true, fields, tables: tableList });
    }

    if (action === "inspect_table") {
      const { tableName } = body;
      if (!tableName) return Response.json({ error: "tableName required" }, { status: 400 });
      const [cols] = await conn.query(`SHOW COLUMNS FROM \`${tableName}\``);
      const [sample] = await conn.query(`SELECT * FROM \`${tableName}\` LIMIT 3`);
      return Response.json({ success: true, columns: cols, sample });
    }

    if (action === "list_all_tables") {
      const [tables] = await conn.query(`SHOW TABLES`);
      return Response.json({ success: true, tables: tables.map(t => Object.values(t)[0]) });
    }

    if (action === "raw_query") {
      const { sql } = body;
      if (!sql) return Response.json({ error: "sql required" }, { status: 400 });
      const [rows] = await conn.query(sql);
      return Response.json({ success: true, rows });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });

  } catch(e) {
    return Response.json({ error: e.message }, { status: 500 });
  } finally {
    await conn.end();
  }
});
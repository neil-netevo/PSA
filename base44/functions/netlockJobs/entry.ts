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
  const { action, jobId, sensorId, data } = body;

  let conn;
  try {
    conn = await createConnection(dbConfig);
  } catch(e) {
    return Response.json({ error: "DB connection failed: " + e.message }, { status: 500 });
  }

  try {

    // ── SHARED ───────────────────────────────────────────────────────────
    if (action === "list_scripts") {
      const [rows] = await conn.query(`SELECT id, name, description, author, date, platform, shell FROM scripts ORDER BY name`);
      return Response.json({ success: true, scripts: rows });
    }

    if (action === "list_groups") {
      const [rows] = await conn.query(`SELECT * FROM \`groups\` ORDER BY name`);
      return Response.json({ success: true, groups: rows });
    }

    // ── JOBS ─────────────────────────────────────────────────────────────
    if (action === "list_jobs") {
      const [rows] = await conn.query(`SELECT j.*, s.name as script_name FROM jobs j LEFT JOIN scripts s ON j.script_id = s.id ORDER BY j.id DESC LIMIT 100`);
      const jobs = rows.map(r => ({
        ...r,
        json_data: parseJson(r.json),
        status: r.status || 'pending',
        type: r.type || 'Script',
      }));
      return Response.json({ success: true, jobs });
    }

    if (action === "create_job") {
      const d = data || {};
      const [result] = await conn.query(
        `INSERT INTO jobs (name, description, author, date, platform, type, script_id, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          d.name || 'New Job',
          d.description || '',
          user.email || 'admin',
          now(),
          d.platform || 'Windows',
          d.type || 'PowerShell',
          d.script_id ? parseInt(d.script_id) : null,
          JSON.stringify(d),
        ]
      );
      return Response.json({ success: true, id: result.insertId });
    }

    if (action === "update_job" && jobId) {
      const d = data || {};
      await conn.query(
        `UPDATE jobs SET name=?, description=?, script_id=?, json=? WHERE id=?`,
        [d.name, d.description || '', d.script_id ? parseInt(d.script_id) : null, JSON.stringify(d), parseInt(jobId)]
      );
      return Response.json({ success: true });
    }

    if (action === "delete_job" && jobId) {
      await conn.query(`DELETE FROM jobs WHERE id = ?`, [parseInt(jobId)]);
      return Response.json({ success: true });
    }

    if (action === "run_job" && jobId) {
      // Mark job as queued in DB (NetLock agent picks it up)
      await conn.query(`UPDATE jobs SET json = JSON_SET(COALESCE(json, '{}'), '$.status', 'queued', '$.queued_at', ?) WHERE id = ?`, [now(), parseInt(jobId)])
        .catch(() => {}); // ignore if JSON_SET not available
      return Response.json({ success: true, message: "Job queued" });
    }

    if (action === "cancel_job" && jobId) {
      await conn.query(`UPDATE jobs SET json = JSON_SET(COALESCE(json, '{}'), '$.status', 'cancelled') WHERE id = ?`, [parseInt(jobId)])
        .catch(() => {});
      return Response.json({ success: true });
    }

    // ── SENSORS (no sensors table in NetLock - use events/monitoring data) ─
    if (action === "list_sensors") {
      // NetLock doesn't have a sensors table — return monitoring data from devices + latest info
      const [rows] = await conn.query(`
        SELECT d.id, d.device_name as name, d.tenant_name, d.platform, d.agent_version,
               h.json as latest_info
        FROM devices d
        LEFT JOIN (
          SELECT dih.device_id, dih.json
          FROM device_information_history dih
          INNER JOIN (
            SELECT device_id, MAX(id) as max_id FROM device_information_history GROUP BY device_id
          ) latest ON dih.device_id = latest.device_id AND dih.id = latest.max_id
        ) h ON h.device_id = d.id
        ORDER BY d.tenant_name, d.device_name
        LIMIT 100
      `);
      const sensors = rows.map(r => {
        const info = parseJson(r.latest_info);
        return {
          id: r.id,
          name: r.name,
          tenant: r.tenant_name,
          platform: r.platform,
          sensor_type: 'device',
          enabled: true,
          cpu: info.CpuUsage !== undefined ? info.CpuUsage : null,
          ram: info.RamUsage !== undefined ? info.RamUsage : null,
          disk: info.DiskUsage !== undefined ? info.DiskUsage : null,
          ip: info.IpAddresses?.[0] || null,
          os: info.OperatingSystem || null,
          agent_version: r.agent_version,
        };
      });
      return Response.json({ success: true, sensors });
    }

    // Sensor CRUD - store in jobs table with a special type for now
    if (action === "create_sensor") {
      const d = data || {};
      const [result] = await conn.query(
        `INSERT INTO jobs (name, description, author, date, type, json) VALUES (?, ?, ?, ?, ?, ?)`,
        [d.name || 'New Sensor', d.description || '', user.email || 'admin', now(), 'System', JSON.stringify({ ...d, _is_sensor: true })]
      );
      return Response.json({ success: true, id: result.insertId });
    }

    if (action === "update_sensor" && sensorId) {
      const d = data || {};
      await conn.query(`UPDATE jobs SET name=?, description=?, json=? WHERE id=?`, [d.name, d.description || '', JSON.stringify({ ...d, _is_sensor: true }), parseInt(sensorId)]);
      return Response.json({ success: true });
    }

    if (action === "delete_sensor" && sensorId) {
      await conn.query(`DELETE FROM jobs WHERE id = ?`, [parseInt(sensorId)]);
      return Response.json({ success: true });
    }

    if (action === "toggle_sensor" && sensorId) {
      return Response.json({ success: true }); // no-op for device sensors
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });

  } catch(e) {
    return Response.json({ error: e.message }, { status: 500 });
  } finally {
    await conn.end();
  }
});
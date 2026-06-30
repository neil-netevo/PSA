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

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    let conn;
    try {
      conn = await createConnection(dbConfig);
    } catch (e) {
      return Response.json({ error: "DB connection failed: " + e.message }, { status: 500 });
    }

    try {
      // Find all devices with approved patches that are still 'Available'
      const [deviceRows] = await conn.query(
        `SELECT DISTINCT du.device_id
         FROM device_updates du
         JOIN devices_available_updates au ON du.update_id = au.id
         WHERE au.approval_status = 'Approved' AND du.status = 'Available'`
      );

      const deviceIds = deviceRows.map((r) => r.device_id);

      if (!deviceIds.length) {
        await conn.end();
        return Response.json({ success: true, triggered: 0, message: "No approved patches pending installation" });
      }

      // Set update_started=1 on each affected device to signal NetLock agent
      for (const did of deviceIds) {
        await conn.query(`UPDATE devices SET update_started=1 WHERE id=?`, [did]);
      }

      await conn.end();

      return Response.json({
        success: true,
        triggered: deviceIds.length,
        message: `Triggered patch installation on ${deviceIds.length} device(s)`,
      });
    } catch (e) {
      await conn.end();
      return Response.json({ error: e.message }, { status: 500 });
    }
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});
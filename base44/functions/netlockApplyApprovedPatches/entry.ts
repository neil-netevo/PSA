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

// Returns true if current time (London time) falls within the out-of-hours window.
// Window can wrap midnight e.g. 20:00 - 06:00.
function isWithinWindow(startStr, endStr) {
  // Get current time in Europe/London
  const now = new Date();
  const londonStr = now.toLocaleString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hour12: false });
  const [hStr, mStr] = londonStr.split(":");
  const currentMinutes = parseInt(hStr) * 60 + parseInt(mStr);

  const [sh, sm] = (startStr || "20:00").split(":").map(Number);
  const [eh, em] = (endStr || "06:00").split(":").map(Number);
  const startMinutes = sh * 60 + sm;
  const endMinutes = eh * 60 + em;

  if (startMinutes < endMinutes) {
    // Same-day window e.g. 22:00 - 23:00
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  } else {
    // Overnight window e.g. 20:00 - 06:00
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Fetch all clients that have RMM (netlock_tenant_id set) so we can check their patch windows
    const allClients = await base44.asServiceRole.entities.Client.filter({ netlock_tenant_id: { $exists: true, $ne: "" } });

    // Build a map: tenant_id -> client patch window config
    const tenantWindowMap = {};
    for (const c of allClients) {
      if (c.netlock_tenant_id) {
        tenantWindowMap[String(c.netlock_tenant_id)] = {
          out_of_hours: c.patch_out_of_hours || false,
          window_start: c.patch_window_start || "20:00",
          window_end: c.patch_window_end || "06:00",
        };
      }
    }

    let conn;
    try {
      conn = await createConnection(dbConfig);
    } catch (e) {
      return Response.json({ error: "DB connection failed: " + e.message }, { status: 500 });
    }

    try {
      // Get all devices with approved pending patches, including their tenant_id
      const [deviceRows] = await conn.query(
        `SELECT DISTINCT d.id as device_id, d.tenant_id
         FROM device_updates du
         JOIN devices_available_updates au ON du.update_id = au.id
         JOIN devices d ON du.device_id = d.id
         WHERE au.approval_status = 'Approved' AND du.status = 'Available'`
      );

      const toTrigger = [];
      const skipped = [];

      for (const row of deviceRows) {
        const tenantId = String(row.tenant_id || "");
        const windowConfig = tenantWindowMap[tenantId];

        if (windowConfig && windowConfig.out_of_hours) {
          // Only trigger if currently within the out-of-hours window
          if (isWithinWindow(windowConfig.window_start, windowConfig.window_end)) {
            toTrigger.push(row.device_id);
          } else {
            skipped.push(row.device_id);
          }
        } else {
          // No out-of-hours restriction — trigger immediately
          toTrigger.push(row.device_id);
        }
      }

      for (const did of toTrigger) {
        await conn.query(`UPDATE devices SET update_started=NOW() WHERE id=?`, [did]);
      }

      await conn.end();

      return Response.json({
        success: true,
        triggered: toTrigger.length,
        skipped: skipped.length,
        message: `Triggered: ${toTrigger.length} device(s). Skipped (outside window): ${skipped.length} device(s).`,
      });
    } catch (e) {
      await conn.end();
      return Response.json({ error: e.message }, { status: 500 });
    }
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});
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
    let conn;
    try {
      conn = await createConnection(dbConfig);
    } catch (e) {
      return Response.json({ error: "DB connection failed: " + e.message }, { status: 500 });
    }

    try {
      // Test: UPDATE doesn't return rows, so it shouldn't trigger the row parser
      const [result] = await conn.query(`UPDATE devices SET update_started = update_started WHERE id = -1`);
      await conn.end();

      return Response.json({
        success: true,
        affectedRows: result.affectedRows,
        message: `UPDATE works (no row parsing needed).`,
      });
    } catch (e) {
      await conn.end();
      return Response.json({ error: `MySQL query failed: ${e.message}` }, { status: 500 });
    }
  } catch (e) {
    return Response.json({ error: `Outer: ${e.message}` }, { status: 500 });
  }
});
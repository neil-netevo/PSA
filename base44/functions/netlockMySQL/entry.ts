import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';
import { createConnection } from 'npm:mysql2@3.11.0/promise';

// Strip protocol and trailing slashes/spaces from host if user entered a full URL
const rawHost = (Deno.env.get("NETLOCK_MYSQL_HOST") || "").trim().replace(/^https?:\/\//, "").replace(/\/$/, "").replace(/:\d+$/, "");

const dbConfig = {
  host: rawHost,
  port: parseInt(Deno.env.get("NETLOCK_MYSQL_PORT") || "3307"),
  database: (Deno.env.get("NETLOCK_MYSQL_DATABASE") || "").trim(),
  user: (Deno.env.get("NETLOCK_MYSQL_USER") || "").trim(),
  password: Deno.env.get("NETLOCK_MYSQL_PASSWORD"),
  ssl: { rejectUnauthorized: false },
  connectTimeout: 10000,
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  let body = {};
  try { body = await req.json(); } catch(_) {}
  const { action } = body;
  
  let conn;
  try {
    conn = await createConnection(dbConfig);
  } catch(e) {
    return Response.json({ error: "DB connection failed", detail: e.message, config: { host: dbConfig.host, port: dbConfig.port, database: dbConfig.database, user: dbConfig.user } });
  }

  try {
    if (action === "test") {
      const [rows] = await conn.execute("SELECT VERSION() as version");
      return Response.json({ success: true, version: rows[0].version });
    }

    if (action === "list_tables") {
      const [rows] = await conn.execute("SHOW TABLES");
      return Response.json({ tables: rows });
    }

    if (action === "get_devices") {
      // Try common NetLock table names
      const [rows] = await conn.execute(`
        SELECT * FROM devices LIMIT 100
      `);
      return Response.json({ devices: rows });
    }

    if (action === "get_alerts") {
      const [rows] = await conn.execute(`
        SELECT * FROM notifications ORDER BY id DESC LIMIT 100
      `);
      return Response.json({ alerts: rows });
    }

    if (action === "describe_table") {
      const { table } = await req.json().catch(() => ({}));
      const [rows] = await conn.execute(`DESCRIBE \`${table}\``);
      return Response.json({ columns: rows });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });
  } finally {
    await conn.end();
  }
});
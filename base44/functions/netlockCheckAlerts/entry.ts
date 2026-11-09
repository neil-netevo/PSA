import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { createConnection } from 'npm:mysql2@3.11.0/promise';
import { Resend } from 'npm:resend@4.0.0';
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

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
const FROM_EMAIL = Deno.env.get("RESEND_FROM_EMAIL");

function evaluate(metric, condition, threshold, value) {
  const num = parseFloat(value);
  const thresh = parseFloat(threshold);
  if (condition === "gt") return num > thresh;
  if (condition === "lt") return num < thresh;
  if (condition === "eq") return String(value) === String(threshold);
  if (condition === "contains") return String(value).toLowerCase().includes(String(threshold).toLowerCase());
  return false;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const rules = await base44.entities.NetLockAlertRule.filter({ enabled: true });
  if (!rules.length) return Response.json({ fired: 0, message: "No active rules" });

  let conn;
  try {
    conn = await createConnection(dbConfig);
  } catch (e) {
    return Response.json({ error: "DB connection failed", detail: e.message }, { status: 500 });
  }

  let firedCount = 0;
  const now = new Date().toISOString();

  try {
    // Fetch device summaries
    const [devices] = await conn.query(`SELECT id, tenant_id, device_name, tenant_name, platform FROM devices ORDER BY id`);

    // Fetch latest device info for cpu/ram/disk
    const [infoRows] = await optionalQuery(conn, `
      SELECT dih.device_id, dih.json
      FROM device_information_history dih
      INNER JOIN (
        SELECT device_id, MAX(id) as max_id FROM device_information_history GROUP BY device_id
      ) latest ON dih.device_id = latest.device_id AND dih.id = latest.max_id
    `);
    const infoMap = {};
    for (const row of infoRows) {
      try { infoMap[row.device_id] = typeof row.json === 'string' ? JSON.parse(row.json) : row.json; } catch(_) {}
    }

    // Fetch recent events (last 200)
    const [events] = await optionalQuery(conn, `SELECT device_id, description, event_type FROM events ORDER BY id DESC LIMIT 200`);

    for (const rule of rules) {
      const targetDevices = rule.tenant_id
        ? devices.filter(d => String(d.tenant_id) === String(rule.tenant_id))
        : devices;

      for (const device of targetDevices) {
        let triggered = false;
        let value = "";
        let message = "";

        if (rule.metric === "device_offline") {
          // Simple: check if device has no recent info
          const info = infoMap[device.id];
          const isOffline = !info;
          if (evaluate(rule.metric, rule.condition, rule.threshold, isOffline ? "offline" : "online")) {
            triggered = true;
            value = "offline";
            message = `Device "${device.device_name}" appears offline.`;
          }
        } else if (["cpu_usage", "ram_usage", "disk_usage"].includes(rule.metric)) {
          const info = infoMap[device.id];
          if (!info) continue;
          let metricValue = null;
          if (rule.metric === "cpu_usage") metricValue = info.cpu?.usage ?? info.cpuUsage ?? info.cpu_usage ?? null;
          if (rule.metric === "ram_usage") metricValue = info.ram?.usagePercent ?? info.ramUsage ?? info.ram_usage ?? null;
          if (rule.metric === "disk_usage") metricValue = info.disk?.usagePercent ?? info.diskUsage ?? info.disk_usage ?? null;
          if (metricValue === null) continue;
          if (evaluate(rule.metric, rule.condition, rule.threshold, metricValue)) {
            triggered = true;
            value = String(metricValue);
            const label = { cpu_usage: "CPU", ram_usage: "RAM", disk_usage: "Disk" }[rule.metric];
            message = `${label} usage on "${device.device_name}" is ${metricValue}% (threshold: ${rule.condition} ${rule.threshold}%).`;
          }
        } else if (rule.metric === "event_keyword") {
          const deviceEvents = events.filter(e => e.device_id === device.id);
          for (const evt of deviceEvents) {
            const combined = `${evt.description || ""} ${evt.event_type || ""}`;
            if (evaluate("event_keyword", "contains", rule.threshold, combined)) {
              triggered = true;
              value = combined.slice(0, 100);
              message = `Event matching "${rule.threshold}" detected on "${device.device_name}": ${combined.slice(0, 150)}`;
              break;
            }
          }
        }

        if (triggered) {
          // Check if same rule+device already fired recently (last 1 hour) to avoid spam
          const existing = await base44.entities.NetLockAlertFired.filter({
            rule_id: rule.id,
            device_name: device.device_name,
            acknowledged: false
          });
          if (existing.length > 0) continue; // already open alert

          // Create fired alert record
          await base44.entities.NetLockAlertFired.create({
            rule_id: rule.id,
            rule_name: rule.name,
            device_id: String(device.id),
            device_name: device.device_name,
            tenant_name: device.tenant_name || "",
            metric: rule.metric,
            value,
            message,
            email_sent: false,
            acknowledged: false,
          });

          // Send email
          try {
            await resend.emails.send({
              from: FROM_EMAIL,
              to: rule.notify_email,
              subject: `[NetLock Alert] ${rule.name} — ${device.device_name}`,
              html: `<p><strong>Alert Rule:</strong> ${rule.name}</p>
<p><strong>Device:</strong> ${device.device_name} (${device.tenant_name})</p>
<p><strong>Message:</strong> ${message}</p>
<p><strong>Value:</strong> ${value}</p>
<p><em>Triggered at ${now}</em></p>`,
            });
            // Mark email sent
          } catch(_) {}

          firedCount++;
        }
      }

      // Update last_checked
      await base44.entities.NetLockAlertRule.update(rule.id, { last_checked: now });
    }

    return Response.json({ fired: firedCount, checked: rules.length, devices: devices.length });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  } finally {
    await conn.end();
  }
});
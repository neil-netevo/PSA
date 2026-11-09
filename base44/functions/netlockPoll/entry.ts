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
  connectTimeout: 15000,
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  // Allow scheduled (no-user) calls; block non-admin direct HTTP calls
  const authUser = await base44.auth.me().catch(() => null);
  if (authUser && authUser.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  // Check configured poll interval (in minutes). Default 5 min.
  let pollIntervalMinutes = 5;
  try {
    const settings = await base44.asServiceRole.entities.AppSetting.filter({ key: "rmm_poll_interval" });
    if (settings[0]) {
      const val = parseInt(settings[0].value);
      if (val === 0) {
        return Response.json({ skipped: true, reason: "Live polling disabled in settings" });
      }
      pollIntervalMinutes = val || 5;
    }
  } catch (_) {}

  // Check if enough time has passed since last poll
  try {
    const lastPollSettings = await base44.asServiceRole.entities.AppSetting.filter({ key: "rmm_last_poll" });
    if (lastPollSettings[0]) {
      const lastPoll = new Date(lastPollSettings[0].value);
      const minutesSince = (Date.now() - lastPoll.getTime()) / 60000;
      if (minutesSince < pollIntervalMinutes) {
        return Response.json({ skipped: true, reason: `Next poll in ${Math.ceil(pollIntervalMinutes - minutesSince)} minute(s)` });
      }
    }
  } catch (_) {}

  let conn;
  try {
    conn = await createConnection(dbConfig);
  } catch (e) {
    return Response.json({ error: "DB connection failed", detail: e.message }, { status: 500 });
  }

  try {
    // Fetch all devices
    const [devices] = await conn.query(`SELECT * FROM devices ORDER BY tenant_id, id`);

    // Fetch latest device_information_history for ALL devices in one query
    const [infoRows] = await optionalQuery(conn, `
      SELECT dih.device_id, dih.date AS info_date, dih.json
      FROM device_information_history dih
      INNER JOIN (
        SELECT device_id, MAX(id) AS max_id FROM device_information_history GROUP BY device_id
      ) latest ON dih.device_id = latest.device_id AND dih.id = latest.max_id
    `);

    const infoMap = {};
    for (const row of infoRows) {
      try {
        infoMap[row.device_id] = {
          parsed: typeof row.json === 'string' ? JSON.parse(row.json) : (row.json || {}),
          info_date: row.info_date,
        };
      } catch (_) {
        infoMap[row.device_id] = { parsed: {}, info_date: null };
      }
    }

    // Fetch tenants for name decoding
    const [tenants] = await conn.query(`SELECT id, name, company FROM tenants`);
    const tenantMap = {};
    for (const t of tenants) {
      tenantMap[t.id] = { name: t.company || t.name || `Tenant ${t.id}` };
    }

    // Fetch existing RMMNode records keyed by node_id (nl_<device.id>)
    const existingNodes = await base44.asServiceRole.entities.RMMNode.filter({});
    const nodeByNetlockId = {};
    for (const n of existingNodes) {
      if (n.node_id) nodeByNetlockId[n.node_id] = n;
    }

    // Fetch clients for tenant → client_id mapping
    const clients = await base44.asServiceRole.entities.Client.filter({});
    const clientByTenantId = {};
    for (const c of clients) {
      if (c.netlock_tenant_id) clientByTenantId[c.netlock_tenant_id] = c;
    }

    const results = { created: 0, updated: 0, errors: 0 };
    const pollTime = new Date().toISOString();

    for (const device of devices) {
      const nodeId = `nl_${device.id}`;
      const infoEntry = infoMap[device.id] || { parsed: {}, info_date: null };
      const info = infoEntry.parsed;
      const tenantClient = device.tenant_id ? clientByTenantId[String(device.tenant_id)] : null;

      // Build disk usage summary
      const diskUsage = (info.Disks || []).map(d => ({
        drive: d.Drive || d.name,
        used_percent: d.UsedPercent || 0,
        total_gb: d.TotalSize ? Math.round(d.TotalSize / 1073741824) : null,
        free_gb: d.FreeSize ? Math.round(d.FreeSize / 1073741824) : null,
      }));

      // Determine device status
      // In NetLock DB: online=0 means the device IS online (active), online=1 means offline
      const isOnline = device.online === 0;
      let status = isOnline ? "Online" : "Offline";
      const cpuUsage = info.CpuUsage !== undefined ? info.CpuUsage : null;
      const ramUsage = info.RamUsage !== undefined ? info.RamUsage : null;
      if (isOnline && (cpuUsage > 90 || ramUsage > 95 || diskUsage.some(d => d.used_percent > 95))) {
        status = "Critical";
      } else if (isOnline && (cpuUsage > 80 || ramUsage > 85 || diskUsage.some(d => d.used_percent > 85))) {
        status = "Warning";
      }

      const nodeData = {
        node_id: nodeId,
        name: device.device_name || device.label || `Device ${device.id}`,
        client_id: tenantClient?.id || "",
        ip_address: (info.IpAddresses || [])[0] || info.ip_address || "",
        os: info.OperatingSystem || info.os || device.platform || "",
        os_version: info.OsVersion || "",
        agent_version: device.agent_version ? String(device.agent_version) : "",
        status,
        last_seen: isOnline ? pollTime : (device.last_online ? new Date(device.last_online).toISOString() : null),
        cpu_usage: cpuUsage,
        ram_usage: ramUsage,
        disk_usage: diskUsage.length > 0 ? Math.max(...diskUsage.map(d => d.used_percent)) : null,
        alerts_count: 0, // will be populated from events in future
        mesh_group: device.group_name || "",
        notes: `Tenant: ${device.tenant_name || tenantMap[device.tenant_id]?.name || "Unknown"} | Location: ${device.location_name || "—"} | Last polled: ${pollTime}`,
        tags: [
          device.platform || "",
          device.tenant_name || "",
          isOnline ? "online" : "offline",
        ].filter(Boolean),
      };

      try {
        if (nodeByNetlockId[nodeId]) {
          await base44.asServiceRole.entities.RMMNode.update(nodeByNetlockId[nodeId].id, nodeData);
          results.updated++;
        } else {
          await base44.asServiceRole.entities.RMMNode.create(nodeData);
          results.created++;
        }
      } catch (_) {
        results.errors++;
      }
    }

    // Record poll events into DeviceMetricHistory for trending (sample every device)
    try {
      const metricsToRecord = devices
        .filter(d => infoMap[d.id]?.parsed?.CpuUsage !== undefined)
        .slice(0, 50) // cap to avoid timeouts
        .map(d => {
          const info = infoMap[d.id]?.parsed || {};
          return {
            node_id: `nl_${d.id}`,
            timestamp: pollTime,
            cpu_usage: info.CpuUsage ?? null,
            ram_usage: info.RamUsage ?? null,
            disk_usage: (info.Disks || []).length > 0 ? Math.max(...(info.Disks || []).map(d2 => d2.UsedPercent || 0)) : null,
            online: d.online === 1,
          };
        });

      if (metricsToRecord.length > 0) {
        await base44.asServiceRole.entities.DeviceMetricHistory.bulkCreate(metricsToRecord);
      }
    } catch (_) {
      // Metric history is best-effort
    }

    // Save last poll timestamp
    try {
      const existing = await base44.asServiceRole.entities.AppSetting.filter({ key: "rmm_last_poll" });
      if (existing[0]) {
        await base44.asServiceRole.entities.AppSetting.update(existing[0].id, { value: pollTime });
      } else {
        await base44.asServiceRole.entities.AppSetting.create({ key: "rmm_last_poll", category: "rmm", value: pollTime });
      }
    } catch (_) {}

    return Response.json({
      success: true,
      polled_at: pollTime,
      device_count: devices.length,
      results,
    });

  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  } finally {
    await conn.end();
  }
});
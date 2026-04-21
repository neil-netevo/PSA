/**
 * syncAssetTenant - When an asset's client is changed, sync the asset's device
 * in NetLock. If the new client has no NetLock tenant, create one.
 * If they do, move the device to that tenant.
 */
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

function generateGUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

function now() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

Deno.serve(async (req) => {
  const reqClone = req.clone();
  let body = {};
  try { body = await req.json(); } catch(_) {}

  const base44 = createClientFromRequest(reqClone);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { asset_id, client_id, contact_id } = body;

  if (!asset_id || !client_id) {
    return Response.json({ error: "asset_id and client_id are required" }, { status: 400 });
  }

  // Load asset and client
  const [assets, clients] = await Promise.all([
    base44.asServiceRole.entities.Asset.filter({ id: asset_id }),
    base44.asServiceRole.entities.Client.filter({ id: client_id }),
  ]);

  const asset = assets[0];
  const client = clients[0];

  if (!asset) return Response.json({ error: "Asset not found" }, { status: 404 });
  if (!client) return Response.json({ error: "Client not found" }, { status: 404 });

  // The asset must have an rmm_node_id to be in NetLock
  if (!asset.rmm_node_id || !asset.rmm_node_id.startsWith("nl_")) {
    return Response.json({ success: false, skipped: true, reason: "Asset has no NetLock device linked" });
  }

  const netlockDeviceId = parseInt(asset.rmm_node_id.replace("nl_", ""));
  if (isNaN(netlockDeviceId)) {
    return Response.json({ success: false, skipped: true, reason: "Invalid NetLock device ID" });
  }

  // Load optional contact for contact_person field
  let contactPerson = "";
  if (contact_id) {
    const contacts = await base44.asServiceRole.entities.ClientContact.filter({ id: contact_id });
    const c = contacts[0];
    if (c) contactPerson = [c.first_name, c.last_name].filter(Boolean).join(" ");
  }

  let conn;
  try {
    conn = await createConnection(dbConfig);
  } catch(e) {
    return Response.json({ error: "DB connection failed", detail: e.message }, { status: 500 });
  }

  try {
    // Check if the device exists in NetLock
    const [devices] = await conn.query(`SELECT * FROM devices WHERE id = ?`, [netlockDeviceId]);
    if (devices.length === 0) {
      return Response.json({ success: false, skipped: true, reason: "Device not found in NetLock database" });
    }

    let tenantId = null;
    let tenantAction = "";

    if (client.netlock_tenant_id) {
      // Tenant already linked — verify it still exists in NetLock
      const [tenants] = await conn.query(`SELECT id FROM tenants WHERE id = ?`, [parseInt(client.netlock_tenant_id)]);
      if (tenants.length > 0) {
        tenantId = tenants[0].id;
        tenantAction = "moved";
      }
    }

    if (!tenantId) {
      // Create a new tenant in NetLock for this client
      const tenantName = client.company_name.trim();
      const description = client.notes || `Client: ${tenantName}`;
      const guid = generateGUID();
      const ts = now();

      const [result] = await conn.query(
        `INSERT INTO tenants (guid, name, company, description, contact_person_one, author, date) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [guid, tenantName, tenantName, description, contactPerson || null, user.full_name || 'admin', ts]
      );
      tenantId = result.insertId;
      tenantAction = "created";

      // If client location is blank, set it to "-" on the client record before syncing
      const clientLocation = client.location && client.location.trim();
      if (!clientLocation) {
        await base44.asServiceRole.entities.Client.update(client_id, { location: "-" });
      }

      // Determine location name for NetLock: use client's location if set, else "Office" if business, else "Home"
      const locationName = clientLocation || (client.company_name ? `${client.company_name.trim()} Office` : "Home");

      // Create a default location for the new tenant so devices appear in NetLock's Managed view
      const locationGuid = generateGUID();
      const [locResult] = await conn.query(
        `INSERT INTO locations (tenant_id, guid, name, description, author, date) VALUES (?, ?, ?, ?, ?, ?)`,
        [tenantId, locationGuid, locationName, `Default location for ${tenantName}`, user.full_name || 'admin', ts]
      );
      const newLocationId = locResult.insertId;

      // Assign the device to this new location as well
      await conn.query(
        `UPDATE devices SET location_id = ?, location_name = ? WHERE id = ? AND (location_id IS NULL OR location_id = 0)`,
        [newLocationId, locationName, netlockDeviceId]
      );

      // Update the client record with the new NetLock tenant ID and ensure type is Managed Services
      await base44.asServiceRole.entities.Client.update(client_id, {
        netlock_tenant_id: String(tenantId),
        netlock_tenant_guid: guid,
        client_type: client.client_type || "Managed Services",
      });
    } else if (contactPerson) {
      // Tenant exists — update contact person if provided
      await conn.query(
        `UPDATE tenants SET contact_person_one = ? WHERE id = ?`,
        [contactPerson, tenantId]
      );
    }

    // Get tenant details for device update
    const [tenantRows] = await conn.query(`SELECT * FROM tenants WHERE id = ?`, [tenantId]);
    const tenant = tenantRows[0];
    const tenantName = (tenant?.company || tenant?.name || "").trim();

    // Move the device to the new tenant
    await conn.query(
      `UPDATE devices SET tenant_id = ?, tenant_name = ? WHERE id = ?`,
      [tenantId, tenantName, netlockDeviceId]
    );

    return Response.json({
      success: true,
      tenant_action: tenantAction,
      tenant_id: tenantId,
      tenant_name: tenantName,
      device_id: netlockDeviceId,
    });

  } catch(e) {
    return Response.json({ error: e.message }, { status: 500 });
  } finally {
    await conn.end();
  }
});
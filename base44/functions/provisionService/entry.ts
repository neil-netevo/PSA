import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { createConnection } from 'npm:mysql2@3.11.0/promise';
import { isSafeFetchUrl } from '../../shared/urlValidation.ts';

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

async function getWebrootToken() {
  const res = await fetch('https://unityapi.webrootcloudav.com/auth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'password',
      username: Deno.env.get('WEBROOT_USERNAME') || '',
      password: Deno.env.get('WEBROOT_PASSWORD') || '',
      client_id: Deno.env.get('WEBROOT_PARTNER_ID') || '',
      client_secret: Deno.env.get('WEBROOT_API_KEY') || '',
      scope: 'Console.GSM',
    }),
  });
  if (!res.ok) throw new Error(`Webroot auth failed: ${await res.text()}`);
  const { access_token } = await res.json();
  return access_token;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'manager'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { task_type, config, client_id, product_id, invoice_id } = body;

    // Load client data
    let client = null;
    if (client_id) {
      client = await base44.asServiceRole.entities.Client.get(client_id).catch(() => null);
    }

    // ── NETLOCK: Create Tenant ────────────────────────────────────────────
    if (task_type === 'netlock_create_tenant') {
      const tenantName = config?.tenant_name_override || client?.company_name;
      if (!tenantName) return Response.json({ error: 'No tenant name — client has no company_name' }, { status: 400 });

      const policyName = config?.policy_name || 'Remote(NoAuth) + Monitoring';

      let conn;
      try {
        conn = await createConnection(dbConfig);
      } catch (e) {
        return Response.json({ error: 'DB connection failed: ' + e.message }, { status: 500 });
      }

      try {
        // Check if tenant already exists
        const [existing] = await conn.query(`SELECT id, name FROM tenants WHERE name = ? LIMIT 1`, [tenantName]);
        if (existing.length > 0) {
          return Response.json({
            success: true,
            message: `Tenant "${tenantName}" already exists (ID: ${existing[0].id})`,
            tenant_id: existing[0].id,
            already_existed: true,
          });
        }

        // Find target policy
        const [policies] = await conn.query(`SELECT id, name FROM policies WHERE name LIKE ? LIMIT 1`, [`%${policyName}%`]);
        const policyId = policies.length > 0 ? policies[0].id : null;
        const matchedPolicyName = policies.length > 0 ? policies[0].name : null;

        // Create tenant
        const [result] = await conn.query(
          `INSERT INTO tenants (name, description, created_date) VALUES (?, ?, NOW())`,
          [tenantName, `Auto-provisioned for ${client?.company_name || tenantName}`]
        );
        const tenantId = result.insertId;

        // Update client record with tenant id
        if (client_id && tenantId) {
          await base44.asServiceRole.entities.Client.update(client_id, {
            netlock_tenant_id: String(tenantId),
          }).catch(() => {});
        }

        return Response.json({
          success: true,
          message: `Tenant "${tenantName}" created (ID: ${tenantId})${matchedPolicyName ? ` with policy "${matchedPolicyName}"` : ''}`,
          tenant_id: tenantId,
          policy_applied: matchedPolicyName,
          already_existed: false,
        });
      } finally {
        await conn.end();
      }
    }

    // ── WEBROOT: Create Site ──────────────────────────────────────────────
    if (task_type === 'webroot_create_site') {
      const siteName = config?.site_name_override || client?.company_name;
      if (!siteName) return Response.json({ error: 'No site name — client has no company_name' }, { status: 400 });

      const token = await getWebrootToken();
      const gsmKey = Deno.env.get('WEBROOT_GSM_KEY');
      if (!gsmKey) return Response.json({ error: 'WEBROOT_GSM_KEY not set' }, { status: 500 });

      const headers = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };
      const BASE_GSM = 'https://unityapi.webrootcloudav.com/service/api/console/gsm';

      // Check if site already exists
      const listRes = await fetch(`${BASE_GSM}/${gsmKey}/sites`, { headers });
      if (!listRes.ok) return Response.json({ error: `Failed to list Webroot sites: ${await listRes.text()}` }, { status: 500 });
      const listData = await listRes.json();
      const sites = listData?.Sites || [];
      const existing = sites.find(s => (s.SiteName || '').toLowerCase().trim() === siteName.toLowerCase().trim());
      if (existing) {
        return Response.json({
          success: true,
          message: `Webroot site "${existing.SiteName}" already exists (ID: ${existing.SiteId})`,
          site_id: existing.SiteId,
          already_existed: true,
        });
      }

      // Create new site
      const createRes = await fetch(`${BASE_GSM}/${gsmKey}/sites`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          SiteName: siteName,
          AccountName: siteName,
          AutoRenew: true,
          Seats: config?.seats || 5,
          Keycode: config?.keycode || '',
        }),
      });

      if (!createRes.ok) {
        const errText = await createRes.text();
        return Response.json({ error: `Webroot site creation failed: ${createRes.status} — ${errText}` }, { status: 500 });
      }

      const created = await createRes.json();
      return Response.json({
        success: true,
        message: `Webroot site "${siteName}" created successfully`,
        site_id: created?.SiteId || created?.NewSiteId,
        already_existed: false,
      });
    }

    // ── SEND WELCOME EMAIL ────────────────────────────────────────────────
    if (task_type === 'send_welcome_email') {
      if (!client?.email) return Response.json({ error: 'Client has no email address' }, { status: 400 });
      const subject = config?.subject || `Welcome to your new service!`;
      const body_text = (config?.body || `Dear ${client.company_name},\n\nThank you for signing up. Your service is now active.\n\nPlease don't hesitate to contact us if you need any assistance.`)
        .replace(/\{company_name\}/g, client.company_name || '')
        .replace(/\{first_name\}/g, client.first_name || '')
        .replace(/\{email\}/g, client.email || '');
      await base44.asServiceRole.integrations.Core.SendEmail({ to: client.email, subject, body: body_text });
      return Response.json({ success: true, message: `Welcome email sent to ${client.email}` });
    }

    // ── CREATE CRM TASK ───────────────────────────────────────────────────
    if (task_type === 'create_crm_task') {
      if (!client_id) return Response.json({ error: 'client_id required' }, { status: 400 });
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + (config?.due_days || 1));
      const task = await base44.asServiceRole.entities.CRMTask.create({
        client_id,
        title: config?.title || 'Service provisioned — follow up',
        task_type: config?.task_type || 'Onboarding',
        status: 'Pending',
        priority: config?.priority || 'High',
        due_date: dueDate.toISOString().split('T')[0],
        notes: config?.notes || `Auto-created after service provisioning for invoice ${invoice_id || ''}`,
        auto_triggered: true,
      });
      return Response.json({ success: true, message: `CRM task created`, task_id: task.id });
    }

    // ── CUSTOM WEBHOOK ────────────────────────────────────────────────────
    if (task_type === 'custom_webhook') {
      const url = config?.url;
      if (!url) return Response.json({ error: 'webhook url required in config' }, { status: 400 });
      if (!isSafeFetchUrl(url)) return Response.json({ error: 'webhook url not allowed' }, { status: 400 });
      const res = await fetch(url, {
        method: config?.method || 'POST',
        headers: { 'Content-Type': 'application/json', ...(config?.headers || {}) },
        body: JSON.stringify({
          client_id,
          client_name: client?.company_name,
          product_id,
          invoice_id,
          ...(config?.extra_payload || {}),
        }),
      });
      const respText = await res.text();
      return Response.json({ success: res.ok, status: res.status, message: `Webhook responded: ${res.status}`, response: respText.slice(0, 500) });
    }

    // ── MANUAL ────────────────────────────────────────────────────────────
    if (task_type === 'manual') {
      return Response.json({ success: true, message: config?.instructions || 'Manual step — please complete this task manually.' });
    }

    return Response.json({ error: `Unknown task_type: ${task_type}` }, { status: 400 });

  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { createConnection } from 'npm:mysql2@3.11.0/promise';
import { companyFor } from '../../shared/company.ts';

const rawHost = (Deno.env.get("NETLOCK_MYSQL_HOST") || "").trim().replace(/^https?:\/\//, "").replace(/\/$/, "").replace(/:\d+$/, "");
const dbConfig = {
  host: rawHost,
  port: parseInt(Deno.env.get("NETLOCK_MYSQL_PORT") || "3307"),
  database: (Deno.env.get("NETLOCK_MYSQL_DATABASE") || "").trim(),
  user: (Deno.env.get("NETLOCK_MYSQL_USER") || "").trim(),
  password: Deno.env.get("NETLOCK_MYSQL_PASSWORD"),
  ssl: false,
  connectTimeout: 8000,
};

// Format an ISO/date-only string as UK dd-mm-yyyy (matches the app's frontend formatDate helper).
function fmtUK(value: string | undefined | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}-${month}-${year}`;
}

async function getPatchData(tenantName) {
  if (!tenantName) return null;
  let conn;
  try {
    conn = await createConnection(dbConfig);
    const [[summary]] = await conn.query(`
      SELECT
        COUNT(CASE WHEN du.status='Available' THEN 1 END) as pending,
        COUNT(CASE WHEN du.status='Installed' THEN 1 END) as installed,
        COUNT(CASE WHEN du.status='Failed' THEN 1 END) as failed,
        COUNT(CASE WHEN (au.severity='Critical' OR au.severity='Important') AND du.status='Available' THEN 1 END) as critical_pending,
        COUNT(DISTINCT d.id) as total_devices,
        COUNT(DISTINCT CASE WHEN du.status='Available' THEN d.id END) as devices_with_pending
      FROM devices d
      LEFT JOIN device_updates du ON du.device_id = d.id
      LEFT JOIN devices_available_updates au ON du.update_id = au.id
      WHERE d.tenant_name = ?`, [tenantName]);

    const [deviceRows] = await conn.query(`
      SELECT d.device_name,
        COUNT(CASE WHEN du.status='Available' THEN 1 END) as pending_count,
        COUNT(CASE WHEN du.status='Failed' THEN 1 END) as failed_count,
        COUNT(CASE WHEN (au.severity='Critical' OR au.severity='Important') AND du.status='Available' THEN 1 END) as critical_count
      FROM devices d
      LEFT JOIN device_updates du ON du.device_id = d.id
      LEFT JOIN devices_available_updates au ON du.update_id = au.id
      WHERE d.tenant_name = ?
      GROUP BY d.id
      HAVING pending_count > 0 OR failed_count > 0
      ORDER BY critical_count DESC, pending_count DESC
      LIMIT 20`, [tenantName]);

    return { ...summary, devices_needing_patches: deviceRows };
  } catch(e) {
    console.log('[generateManagedReport] NetLock patch fetch failed:', e.message);
    return null;
  } finally {
    if (conn) await conn.end();
  }
}

const BASE_API = 'https://unityapi.webrootcloudav.com/service/api';
const GSM_API = `${BASE_API}/console/gsm`;

async function getWebrootToken() {
  const username = Deno.env.get('WEBROOT_USERNAME');
  const password = Deno.env.get('WEBROOT_PASSWORD');
  const clientId = Deno.env.get('WEBROOT_PARTNER_ID');
  const clientSecret = Deno.env.get('WEBROOT_API_KEY');
  if (!username || !password || !clientId || !clientSecret) return null;

  const res = await fetch('https://unityapi.webrootcloudav.com/auth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'password', username, password, client_id: clientId, client_secret: clientSecret, scope: 'Console.GSM' }),
  });
  if (!res.ok) return null;
  const { access_token } = await res.json();
  return access_token;
}

async function getWebrootSiteData(gsmKey, clientName, token) {
  const headers = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };
  const res = await fetch(`${GSM_API}/${gsmKey}/sites`, { headers });
  if (!res.ok) return null;
  const data = await res.json();
  const sites = data?.Sites || [];
  const nameLower = clientName.toLowerCase().trim();
  const site = sites.find(s => (s.SiteName || '').toLowerCase().trim() === nameLower)
    || sites.find(s => (s.SiteName || '').toLowerCase().includes(nameLower) || nameLower.includes((s.SiteName || '').toLowerCase()));
  if (!site) return null;

  // Get endpoint details
  const epRes = await fetch(`${GSM_API}/${gsmKey}/sites/${site.SiteId}/endpoints?pageSize=500&pageNr=1`, { headers });
  const epData = epRes.ok ? await epRes.json() : {};
  const endpoints = epData?.Endpoints || [];

  return {
    site_name: site.SiteName,
    total_endpoints: site.TotalEndpoints || 0,
    pcs_infected_24h: site.PCsInfected24 || 0,
    active_infection: site.Infect || false,
    endpoints: endpoints.map(ep => ({
      name: ep.HostName,
      status: ep.AgentStatus,
      last_seen: ep.LastPollDate,
      infected: ep.InfectedNow || false,
      last_infected: ep.LastInfected,
      os: ep.OSName,
    }))
  };
}

async function generateAIDeviceReview(devices, clientName) {
  // Build a prompt describing all devices and asking for per-device recommendations
  const deviceList = devices.map((d, i) => {
    const parts = [];
    if (d.name) parts.push(`Name: ${d.name}`);
    if (d.os || d.os_version) parts.push(`OS: ${[d.os, d.os_version].filter(Boolean).join(' ')}`);
    if (d.asset_type) parts.push(`Type: ${d.asset_type}`);
    if (d.manufacturer) parts.push(`Manufacturer: ${d.manufacturer}`);
    if (d.model) parts.push(`Model: ${d.model}`);
    if (d.cpu_usage != null) parts.push(`CPU Usage: ${d.cpu_usage}%`);
    if (d.ram_usage != null) parts.push(`RAM Usage: ${d.ram_usage}%`);
    if (d.disk_usage != null) parts.push(`Disk Usage: ${d.disk_usage}%`);
    if (d.purchase_date) parts.push(`Purchase Date: ${d.purchase_date}`);
    if (d.warranty_expiry) parts.push(`Warranty Expiry: ${d.warranty_expiry}`);
    if (d.status) parts.push(`Status: ${d.status}`);
    if (d.alerts_count) parts.push(`Active Alerts: ${d.alerts_count}`);
    if (d.webroot_status) parts.push(`Security: ${d.webroot_status}`);
    if (d.open_tickets) parts.push(`Open Tickets: ${d.open_tickets}`);
    return `Device ${i + 1}:\n  ${parts.join('\n  ')}`;
  }).join('\n\n');

  const prompt = `You are an IT consultant preparing a managed services review for client "${clientName}".

Below is a list of their managed devices. For EACH device, provide:
1. A brief overview (2-3 sentences) of its current health and performance
2. Specific upgrade or improvement recommendations (e.g. RAM upgrade, SSD, OS upgrade, warranty renewal, security improvements)
3. A priority level: Critical, High, Medium, or Low

Be practical and specific. If you don't have enough info about a device, note what would help.

Devices:
${deviceList}

Respond in JSON format:
{
  "device_reviews": [
    {
      "device_name": "...",
      "overview": "...",
      "recommendations": ["...", "..."],
      "priority": "Medium",
      "health_score": 85
    }
  ],
  "executive_summary": "2-3 sentence overall summary of the client's IT estate health"
}`;

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${Deno.env.get('OPENAI_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: prompt }]
    })
  });

  if (!res.ok) return null;
  const data = await res.json();
  try {
    return JSON.parse(data.choices[0].message.content);
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { client_id, send_email, is_automated, date_from, date_to } = body;

  if (!client_id) return Response.json({ error: 'client_id is required' }, { status: 400 });

  // 1. Load client
  const client = await base44.asServiceRole.entities.Client.get(client_id);
  if (!client) return Response.json({ error: 'Client not found' }, { status: 404 });

  const now = new Date();
  const toStr = date_to || now.toISOString().split('T')[0];
  const defaultFrom = new Date(now); defaultFrom.setDate(now.getDate() - 30);
  const fromStr = date_from || defaultFrom.toISOString().split('T')[0];
  const fromDate = new Date(fromStr);

  // 2. Parallel: load contracts, invoices, tickets, assets, RMM nodes, company settings
  const [contracts, invoices, tickets, assets, rmmNodes, companySettingsRaw] = await Promise.all([
    base44.asServiceRole.entities.Contract.filter({ client_id }),
    base44.asServiceRole.entities.Invoice.filter({ client_id }),
    base44.asServiceRole.entities.Ticket.filter({ client_id }),
    base44.asServiceRole.entities.Asset.filter({ client_id }),
    base44.asServiceRole.entities.RMMNode.filter({ client_id }),
    base44.asServiceRole.entities.AppSetting.filter({ category: 'company' }),
  ]);
  const co = {};
  Object.assign(co, await companyFor(base44));

  // 3. Contract summary
  const activeContracts = contracts.filter(c => c.status === 'Active');
  const contractSummary = activeContracts.map(c => ({
    title: c.title,
    billing_cycle: c.billing_cycle,
    value: c.value,
    start_date: c.start_date,
    end_date: fmtUK(c.end_date),
    services: c.services || [],
  }));

  // 4. Invoice / financial summary (last 12 months)
  const twelveMonthsAgo = new Date(now); twelveMonthsAgo.setFullYear(now.getFullYear() - 1);
  const recentInvoices = invoices.filter(i => i.invoice_date && new Date(i.invoice_date) >= twelveMonthsAgo);
  const totalBilled = recentInvoices.reduce((s, i) => s + (i.total || 0), 0);
  const totalPaid = recentInvoices.filter(i => i.status === 'Paid').reduce((s, i) => s + (i.total || 0), 0);
  const outstanding = recentInvoices.filter(i => ['Sent','Overdue','Partial'].includes(i.status))
    .reduce((s, i) => s + ((i.total || 0) - (i.amount_paid || 0)), 0);
  const overdueCount = invoices.filter(i => i.status === 'Overdue').length;

  // Last 3 payments
  const recentPayments = invoices
    .flatMap(inv => (inv.payments || []).map(p => ({ ...p, invoice_number: inv.invoice_number })))
    .filter(p => p.payment_date)
    .sort((a, b) => new Date(b.payment_date) - new Date(a.payment_date))
    .slice(0, 5);

  // 5. Ticket summary (last 30 days)
  const recentTickets = tickets.filter(t => t.created_date && new Date(t.created_date) >= fromDate);
  const openTickets = tickets.filter(t => !['Resolved','Closed','Cancelled'].includes(t.status));
  const resolvedLast30 = recentTickets.filter(t => t.resolved_date).length;

  // 6. NetLock patch data
  const patchData = await getPatchData(client.netlock_location || client.company_name);

  // 7. Webroot security data
  let webrootData = null;
  try {
    const webrootToken = await getWebrootToken();
    if (webrootToken) {
      const gsmKey = Deno.env.get('WEBROOT_GSM_KEY');
      if (gsmKey) {
        webrootData = await getWebrootSiteData(gsmKey, client.company_name, webrootToken);
      }
    }
  } catch (e) {
    console.log('[generateManagedReport] Webroot fetch failed:', e.message);
  }

  // 7. Build unified device list (merge assets + RMM nodes)
  const deviceMap = {};
  assets.forEach(a => {
    deviceMap[a.id] = {
      id: a.id,
      name: a.name,
      asset_type: a.asset_type,
      manufacturer: a.manufacturer,
      model: a.model,
      os: a.os,
      os_version: a.os_version,
      purchase_date: a.purchase_date,
      warranty_expiry: a.warranty_expiry,
      status: a.status,
      serial_number: a.serial_number,
      managed_security: a.managed_security,
      managed_backup: a.managed_backup,
      auto_patching: a.auto_patching,
      is_monitored: a.is_monitored,
      open_tickets: openTickets.filter(t => t.asset_id === a.id).length,
    };
  });
  rmmNodes.forEach(node => {
    const key = node.asset_id || `rmm_${node.id}`;
    if (deviceMap[key]) {
      deviceMap[key].cpu_usage = node.cpu_usage;
      deviceMap[key].ram_usage = node.ram_usage;
      deviceMap[key].disk_usage = node.disk_usage;
      deviceMap[key].alerts_count = node.alerts_count;
      deviceMap[key].rmm_status = node.status;
      deviceMap[key].last_seen = node.last_seen;
    } else {
      deviceMap[key] = {
        id: key,
        name: node.name,
        os: node.os,
        os_version: node.os_version,
        cpu_usage: node.cpu_usage,
        ram_usage: node.ram_usage,
        disk_usage: node.disk_usage,
        alerts_count: node.alerts_count,
        rmm_status: node.status,
        last_seen: node.last_seen,
        open_tickets: openTickets.filter(t => t.asset_id === node.asset_id).length,
      };
    }
    // Tag webroot infection status
    if (webrootData) {
      const ep = webrootData.endpoints.find(e => (e.name || '').toLowerCase() === (node.name || '').toLowerCase());
      if (ep) deviceMap[key].webroot_status = ep.infected ? 'INFECTED' : 'Clean';
    }
  });

  const devices = Object.values(deviceMap);

  // 8. AI device reviews (use InvokeLLM via SDK integration for no extra API key needed)
  let aiReview = null;
  try {
    aiReview = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: `You are an IT consultant preparing a managed services review for client "${client.company_name}".

Below is a list of their managed devices. For EACH device, provide:
1. A brief overview (2-3 sentences) of its current health and performance
2. Specific upgrade or improvement recommendations (e.g. RAM upgrade, SSD, OS upgrade, warranty renewal, security improvements)
3. A priority level: Critical, High, Medium, or Low
4. A health score out of 100

Be practical and specific. If key data is missing, say what would be worth checking.

Devices:
${devices.map((d, i) => {
  const parts = [];
  if (d.name) parts.push(`Name: ${d.name}`);
  if (d.os || d.os_version) parts.push(`OS: ${[d.os, d.os_version].filter(Boolean).join(' ')}`);
  if (d.asset_type) parts.push(`Type: ${d.asset_type}`);
  if (d.manufacturer) parts.push(`Manufacturer: ${d.manufacturer}`);
  if (d.model) parts.push(`Model: ${d.model}`);
  if (d.cpu_usage != null) parts.push(`CPU Usage: ${d.cpu_usage}%`);
  if (d.ram_usage != null) parts.push(`RAM Usage: ${d.ram_usage}%`);
  if (d.disk_usage != null) parts.push(`Disk Usage: ${d.disk_usage}%`);
  if (d.purchase_date) parts.push(`Purchase Date: ${d.purchase_date}`);
  if (d.warranty_expiry) parts.push(`Warranty Expiry: ${d.warranty_expiry}`);
  if (d.alerts_count) parts.push(`Active Alerts: ${d.alerts_count}`);
  if (d.webroot_status) parts.push(`Security Status: ${d.webroot_status}`);
  if (d.open_tickets) parts.push(`Open Tickets: ${d.open_tickets}`);
  if (d.managed_backup === false) parts.push('Managed Backup: No');
  if (d.auto_patching === false) parts.push('Auto Patching: No');
  return `Device ${i+1}:\n  ${parts.join('\n  ')}`;
}).join('\n\n')}

Also provide:
- An executive_summary (3-4 sentences) of the client's overall IT estate health
- An overall_health_score out of 100

Respond in JSON with this structure:
{
  "executive_summary": "...",
  "overall_health_score": 85,
  "device_reviews": [
    {
      "device_name": "...",
      "overview": "...",
      "recommendations": ["...", "..."],
      "priority": "Medium",
      "health_score": 85
    }
  ]
}`,
      response_json_schema: {
        type: 'object',
        properties: {
          executive_summary: { type: 'string' },
          overall_health_score: { type: 'number' },
          device_reviews: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                device_name: { type: 'string' },
                overview: { type: 'string' },
                recommendations: { type: 'array', items: { type: 'string' } },
                priority: { type: 'string' },
                health_score: { type: 'number' }
              }
            }
          }
        }
      }
    });
  } catch (e) {
    console.log('[generateManagedReport] AI review failed:', e.message);
  }

  const reportData = {
    generated_at: now.toISOString(),
    report_date: fmtUK(now.toISOString()),
    company_name: co.company_name || '',
    period: `${fmtUK(fromStr)} to ${fmtUK(toStr)}`,
    client: {
      id: client.id,
      name: client.company_name,
      email: client.email,
      phone: client.phone,
      address: [client.address_line1, client.city, client.postcode].filter(Boolean).join(', '),
      client_type: client.client_type,
      status: client.status,
    },
    contracts: contractSummary,
    financials: {
      total_billed_12m: totalBilled,
      total_paid_12m: totalPaid,
      outstanding,
      overdue_count: overdueCount,
      recent_payments: recentPayments,
    },
    support: {
      open_tickets: openTickets.length,
      tickets_last_30d: recentTickets.length,
      resolved_last_30d: resolvedLast30,
      critical_open: openTickets.filter(t => t.priority === 'Critical').length,
      high_open: openTickets.filter(t => t.priority === 'High').length,
      open_ticket_list: openTickets.slice(0, 10).map(t => ({
        number: t.ticket_number,
        title: t.title,
        priority: t.priority,
        status: t.status,
        created: t.created_date,
      })),
    },
    security: webrootData ? {
      site_name: webrootData.site_name,
      total_managed: webrootData.total_endpoints,
      active_infection: webrootData.active_infection,
      pcs_infected_24h: webrootData.pcs_infected_24h,
      endpoints: webrootData.endpoints,
    } : null,
    devices,
    ai_review: aiReview,
    patching: patchData ? {
      total_devices: patchData.total_devices || 0,
      devices_with_pending: patchData.devices_with_pending || 0,
      pending: patchData.pending || 0,
      installed: patchData.installed || 0,
      failed: patchData.failed || 0,
      critical_pending: patchData.critical_pending || 0,
      devices_needing_patches: patchData.devices_needing_patches || [],
    } : null,
  };

  // Optionally send by email
  if (send_email && client.email) {
    const emailBody = buildEmailBody(reportData);
    await base44.asServiceRole.integrations.Core.SendEmail({
      to: client.email,
      subject: `Monthly Managed Services Review — ${client.company_name} — ${now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`,
      body: emailBody,
    });
  }

  return Response.json({ success: true, data: reportData });
});

function buildEmailBody(report) {
  const { client, financials, support, security, devices, ai_review, report_date, period, company_name } = report;
  const healthColor = (score) => score >= 80 ? '#065f46' : score >= 60 ? '#92400e' : '#991b1b';
  const healthBg = (score) => score >= 80 ? '#d1fae5' : score >= 60 ? '#fef3c7' : '#fee2e2';

  const priorityColor = (p) => ({ Critical: '#dc2626', High: '#f97316', Medium: '#2563eb', Low: '#16a34a' })[p] || '#666';

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
body{font-family:Arial,sans-serif;color:#1e293b;background:#f8fafc;margin:0;padding:0}
.wrap{max-width:700px;margin:0 auto;background:#fff}
.header{background:linear-gradient(135deg,#1e3a5f,#2563eb);color:#fff;padding:32px 28px}
.header h1{margin:0 0 6px;font-size:22px}
.header p{margin:0;opacity:.8;font-size:13px}
.section{padding:24px 28px;border-bottom:1px solid #e2e8f0}
.section h2{font-size:15px;color:#1e3a5f;margin:0 0 14px;border-left:4px solid #2563eb;padding-left:10px}
.label{font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:.5px}
.value{font-size:16px;font-weight:700;margin-top:2px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}
.metric{background:#f1f5f9;border-radius:8px;padding:12px}
.device-card{border:1px solid #e2e8f0;border-radius:8px;padding:14px;margin-bottom:10px}
.device-name{font-weight:700;font-size:14px;color:#1e3a5f}
.rec-list{margin:6px 0 0;padding-left:18px}
.rec-list li{font-size:12px;color:#475569;margin-bottom:3px}
.badge{display:inline-block;padding:2px 8px;border-radius:12px;font-size:11px;font-weight:600}
.summary-box{background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:16px;font-size:13px;line-height:1.6;color:#1e40af}
.footer{padding:20px 28px;font-size:11px;color:#94a3b8;text-align:center}
.alert{background:#fee2e2;border:1px solid #fca5a5;border-radius:8px;padding:12px;color:#991b1b;font-size:13px;margin-bottom:12px}
</style></head>
<body>
<div class="wrap">
  <div class="header">
    <h1>📊 Monthly Managed Services Review</h1>
    <p>${client.name} &nbsp;·&nbsp; ${report_date} &nbsp;·&nbsp; Period: ${period}</p>
  </div>

  ${ai_review?.executive_summary ? `
  <div class="section">
    <h2>Executive Summary</h2>
    ${ai_review.overall_health_score != null ? `<div style="display:inline-block;background:${healthBg(ai_review.overall_health_score)};color:${healthColor(ai_review.overall_health_score)};border-radius:8px;padding:8px 16px;margin-bottom:12px"><span style="font-size:28px;font-weight:800">${ai_review.overall_health_score}</span><span style="font-size:12px;display:block">Overall Health Score</span></div>` : ''}
    <div class="summary-box">${ai_review.executive_summary}</div>
  </div>` : ''}

  <div class="section">
    <h2>Contract & Services Overview</h2>
    <p style="font-size:12px;color:#64748b;margin-top:0">Your managed services contract outlines the scope of IT support and services we provide. Below is a summary of your active agreements.</p>
    ${report.contracts.length === 0 ? '<p style="color:#94a3b8;font-size:13px">No active contracts on file.</p>' :
    report.contracts.map(c => `<div class="metric" style="margin-bottom:8px">
      <strong style="font-size:13px">${c.title}</strong>
      <div style="font-size:12px;color:#64748b;margin-top:4px">${c.billing_cycle} · £${(c.value||0).toFixed(2)} · Expires: ${c.end_date || 'N/A'}</div>
      ${c.services?.length ? `<div style="font-size:12px;color:#475569;margin-top:4px">Services: ${c.services.map(s=>s.name||s).join(', ')}</div>` : ''}
    </div>`).join('')}
  </div>

  <div class="section">
    <h2>Financial Summary (Last 12 Months)</h2>
    <p style="font-size:12px;color:#64748b;margin-top:0">This section summarises your account activity including invoicing and payment history with us over the past year.</p>
    <div class="grid3">
      <div class="metric"><div class="label">Total Billed</div><div class="value">£${(financials.total_billed_12m||0).toFixed(2)}</div></div>
      <div class="metric"><div class="label">Total Paid</div><div class="value" style="color:#16a34a">£${(financials.total_paid_12m||0).toFixed(2)}</div></div>
      <div class="metric"><div class="label">Outstanding</div><div class="value" style="color:${financials.outstanding > 0 ? '#dc2626' : '#16a34a'}">£${(financials.outstanding||0).toFixed(2)}</div></div>
    </div>
    ${financials.overdue_count > 0 ? `<div class="alert" style="margin-top:12px">⚠️ You have ${financials.overdue_count} overdue invoice(s). Please contact us to arrange payment.</div>` : ''}
  </div>

  <div class="section">
    <h2>Support Activity (Last 30 Days)</h2>
    <p style="font-size:12px;color:#64748b;margin-top:0">Support tickets represent requests for help, maintenance tasks, and issues we've worked on. Monitoring open tickets helps ensure nothing is missed.</p>
    <div class="grid3">
      <div class="metric"><div class="label">Open Tickets</div><div class="value" style="color:${support.open_tickets>0?'#f97316':'#16a34a'}">${support.open_tickets}</div></div>
      <div class="metric"><div class="label">Raised Last 30d</div><div class="value">${support.tickets_last_30d}</div></div>
      <div class="metric"><div class="label">Resolved Last 30d</div><div class="value" style="color:#16a34a">${support.resolved_last_30d}</div></div>
    </div>
    ${support.critical_open > 0 ? `<div class="alert" style="margin-top:12px">🔴 ${support.critical_open} CRITICAL ticket(s) currently open — please contact us immediately.</div>` : ''}
  </div>

  ${security ? `
  <div class="section">
    <h2>Security Overview (Webroot)</h2>
    <p style="font-size:12px;color:#64748b;margin-top:0">Webroot provides real-time antivirus and threat protection across your managed devices. An active infection means malware has been detected that has not yet been fully removed.</p>
    ${security.active_infection ? `<div class="alert">🚨 ACTIVE INFECTION DETECTED — ${security.pcs_infected_24h} PC(s) currently infected. Please contact our support team urgently.</div>` : ''}
    <div class="grid3">
      <div class="metric"><div class="label">Managed Endpoints</div><div class="value">${security.total_managed}</div></div>
      <div class="metric"><div class="label">Infected (24h)</div><div class="value" style="color:${security.pcs_infected_24h>0?'#dc2626':'#16a34a'}">${security.pcs_infected_24h}</div></div>
      <div class="metric"><div class="label">Status</div><div class="value" style="color:${security.active_infection?'#dc2626':'#16a34a'}">${security.active_infection?'ACTION NEEDED':'Protected'}</div></div>
    </div>
  </div>` : ''}

  ${ai_review?.device_reviews?.length ? `
  <div class="section">
    <h2>Device Health & Recommendations (AI Analysis)</h2>
    <p style="font-size:12px;color:#64748b;margin-top:0">Each of your managed devices has been reviewed by our AI-powered analysis engine. Recommendations are based on performance metrics, age, and security status.</p>
    ${ai_review.device_reviews.map(d => `
    <div class="device-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <span class="device-name">${d.device_name}</span>
        <span style="display:flex;gap:8px;align-items:center">
          ${d.health_score != null ? `<span style="background:${healthBg(d.health_score)};color:${healthColor(d.health_score)};border-radius:12px;padding:2px 10px;font-size:11px;font-weight:700">${d.health_score}/100</span>` : ''}
          <span class="badge" style="background:${priorityColor(d.priority)}20;color:${priorityColor(d.priority)}">${d.priority}</span>
        </span>
      </div>
      <p style="font-size:13px;color:#374151;margin:0 0 8px">${d.overview}</p>
      ${d.recommendations?.length ? `<ul class="rec-list">${d.recommendations.map(r=>`<li>${r}</li>`).join('')}</ul>` : ''}
    </div>`).join('')}
  </div>` : ''}

  <div class="footer">
    <p>This report was automatically generated by ${company_name || 'our support system'} on ${report_date}.</p>
    <p>For questions about this report, please contact your account manager.</p>
  </div>
</div>
</body>
</html>`;
}
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const BASE_API = 'https://unityapi.webrootcloudav.com/service/api';
const GSM_API = `${BASE_API}/console/gsm`;

async function getWebrootToken() {
  const username = Deno.env.get('WEBROOT_USERNAME');
  const password = Deno.env.get('WEBROOT_PASSWORD');
  const clientId = Deno.env.get('WEBROOT_PARTNER_ID');
  const clientSecret = Deno.env.get('WEBROOT_API_KEY');

  const tokenResponse = await fetch('https://unityapi.webrootcloudav.com/auth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'password',
      username,
      password,
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'Console.GSM',
    }),
  });

  if (!tokenResponse.ok) {
    const err = await tokenResponse.text();
    throw new Error(`Webroot auth failed: ${tokenResponse.status} - ${err}`);
  }

  const { access_token } = await tokenResponse.json();
  return access_token;
}

function getGsmKey() {
  const key = Deno.env.get('WEBROOT_GSM_KEY');
  if (!key) throw new Error('WEBROOT_GSM_KEY secret is not set');
  return key;
}

// Fetch all sites for the GSM keycode and find matching site by name
async function findSiteForClient(gsmKey, clientName, headers) {
  const res = await fetch(`${GSM_API}/${gsmKey}/sites`, { headers });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Failed to list Webroot sites: ${res.status} - ${err}`);
  }
  const data = await res.json();
  const sites = data?.Sites || data?.sites || data?.data || [];

  if (!sites.length) {
    console.warn('[wbrootSecurityReport] No sites returned from GSM');
    return null;
  }

  // Try exact match first, then case-insensitive partial match
  const nameLower = clientName.toLowerCase().trim();
  const exact = sites.find(s => (s.SiteName || s.siteName || s.name || '').toLowerCase().trim() === nameLower);
  if (exact) return exact;

  const partial = sites.find(s => (s.SiteName || s.siteName || s.name || '').toLowerCase().includes(nameLower) ||
    nameLower.includes((s.SiteName || s.siteName || s.name || '').toLowerCase()));
  return partial || null;
}

// Fetch threat history for a site — Webroot limits to max 90 days per request
// If range > 90 days, chunk into multiple requests
async function getSiteThreatHistory(gsmKey, siteId, startDate, endDate, headers) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const diffDays = (end - start) / (1000 * 60 * 60 * 24);

  // Chunk into 89-day windows if needed
  const chunks = [];
  if (diffDays > 89) {
    let cursor = new Date(start);
    while (cursor < end) {
      const chunkEnd = new Date(Math.min(cursor.getTime() + 89 * 86400000, end.getTime()));
      chunks.push({ from: cursor.toISOString().split('T')[0], to: chunkEnd.toISOString().split('T')[0] });
      cursor = new Date(chunkEnd.getTime() + 86400000);
    }
  } else {
    chunks.push({ from: startDate, to: endDate });
  }

  const allRecords = [];
  for (const chunk of chunks) {
    let pageNr = 1;
    while (true) {
      const url = `${GSM_API}/${gsmKey}/sites/${siteId}/threathistory?startDate=${chunk.from}&endDate=${chunk.to}&pageSize=1000&pageNr=${pageNr}`;
      const res = await fetch(url, { headers });
      if (!res.ok) {
        const err = await res.text();
        console.error(`[wbrootSecurityReport] Threat history error: ${res.status} - ${err}`);
        break;
      }
      const data = await res.json();
      const records = data?.ThreatRecords || data?.threatRecords || data?.data || [];
      allRecords.push(...records);
      if (!data?.MoreAvailable) break;
      pageNr++;
    }
  }
  return allRecords;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { action, client_id, date_from, date_to, period_label } = body;

  try {
    const access_token = await getWebrootToken();

    const webrootHeaders = {
      'Authorization': `Bearer ${access_token}`,
      'Content-Type': 'application/json',
    };

    const gsmKey = getGsmKey();

    if (action === 'generateReport') {
      const client = await base44.asServiceRole.entities.Client.get(client_id);
      if (!client) return Response.json({ error: 'Client not found' }, { status: 404 });

      // Default to last 30 days if no dates supplied
      const toDate = date_to || new Date().toISOString().split('T')[0];
      const fromDate = date_from || new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0];

      // Find the matching Webroot site for this client
      const site = await findSiteForClient(gsmKey, client.company_name, webrootHeaders);
      if (!site) {
        console.warn(`[wbrootSecurityReport] No Webroot site found matching: ${client.company_name}`);
        return Response.json({
          success: true,
          data: {
            client_name: client.company_name,
            report_date: new Date().toLocaleDateString('en-GB'),
            period_label: period_label || `${fromDate} to ${toDate}`,
            date_from: fromDate,
            date_to: toDate,
            security_score: null,
            total_threats: 0,
            critical: 0,
            high: 0,
            medium: 0,
            low: 0,
            patches_required: 0,
            recommendation: 'No matching Webroot site found for this client. Please ensure the client name matches their Webroot site name.',
            no_site_found: true,
          }
        });
      }

      const siteId = site.SiteId || site.siteId || site.id;
      console.log(`[wbrootSecurityReport] Found site: ${site.SiteName || site.siteName || site.name} (ID: ${siteId})`);

      const threats = await getSiteThreatHistory(gsmKey, siteId, fromDate, toDate, webrootHeaders);
      console.log(`[wbrootSecurityReport] Total threat records found: ${threats.length}`);

      // Derive severity from MalwareGroup name (Webroot doesn't return a severity field)
      const counts = { critical: 0, high: 0, medium: 0, low: 0 };
      for (const t of threats) {
        const group = (t.MalwareGroup || t.malwareGroup || '').toLowerCase();
        // Known high-severity indicators
        if (group.includes('ransom') || group.includes('trojan') || group.includes('rootkit') || group.includes('backdoor') || group.includes('exploit')) {
          counts.critical++;
        } else if (group.includes('virus') || group.includes('worm') || group.includes('spyware') || group.includes('keylogger')) {
          counts.high++;
        } else if (group.includes('adware') || group.includes('hijack') || group.includes('downloader')) {
          counts.medium++;
        } else {
          // PUA, generic, etc.
          counts.low++;
        }
      }
      const total = threats.length;
      const securityScore = Math.max(0, Math.min(100, 100 - (counts.critical * 15) - (counts.high * 8) - (counts.medium * 3) - (counts.low * 1)));

      const reportData = {
        client_name: client.company_name,
        webroot_site_name: site.SiteName || site.siteName || site.name,
        report_date: new Date().toLocaleDateString('en-GB'),
        period_label: period_label || `${fromDate} to ${toDate}`,
        date_from: fromDate,
        date_to: toDate,
        security_score: securityScore,
        total_threats: total,
        critical: counts.critical,
        high: counts.high,
        medium: counts.medium,
        low: counts.low,
        patches_required: 0,
        recommendation: securityScore > 80 ? 'Good security posture. Continue regular scans and patching.' : securityScore > 60 ? 'Security needs attention. Review and remediate high-priority threats.' : 'Urgent action required. Critical threats detected — immediate remediation recommended.',
      };

      return Response.json({ success: true, data: reportData });
    }

  } catch (error) {
    console.error('[wbrootSecurityReport] Error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ error: 'Invalid action' }, { status: 400 });
});
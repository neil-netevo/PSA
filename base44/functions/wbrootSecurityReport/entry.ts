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

// Fetch the GSM keycode from the API (it's different from WEBROOT_PARTNER_ID)
async function getGsmKey(headers) {
  // Fetch GSM consoles from the API to get the keycode
  const res = await fetch(`${GSM_API}`, { headers });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Failed to fetch GSM consoles: ${res.status} - ${err}`);
  }
  const data = await res.json();
  const consoles = data?.Consoles || data?.consoles || data?.data || [];
  if (!consoles.length) throw new Error('No GSM consoles found for this account');
  // Return the keycode of the first console
  const key = consoles[0]?.GsmKey || consoles[0]?.gsmKey || consoles[0]?.keycode || consoles[0]?.Keycode;
  if (!key) throw new Error(`Could not extract GSM keycode from console data: ${JSON.stringify(consoles[0])}`);
  console.log(`[wbrootSecurityReport] Using GSM key from API: ${key}`);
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

// Fetch threat history for a site within a date range
async function getSiteThreatHistory(gsmKey, siteId, startDate, endDate, headers) {
  const url = `${GSM_API}/${gsmKey}/sites/${siteId}/threathistory?startDate=${startDate}&endDate=${endDate}&pageSize=1000&pageNr=1`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const err = await res.text();
    console.error(`[wbrootSecurityReport] Threat history error: ${res.status} - ${err}`);
    return null;
  }
  return await res.json();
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

    const gsmKey = await getGsmKey(webrootHeaders);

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

      const threatData = await getSiteThreatHistory(gsmKey, siteId, fromDate, toDate, webrootHeaders);
      const threats = threatData?.ThreatHistory || threatData?.threatHistory || threatData?.data || [];

      // Count by severity
      const counts = { critical: 0, high: 0, medium: 0, low: 0 };
      for (const t of threats) {
        const sev = (t.Severity || t.severity || '').toLowerCase();
        if (sev === 'critical') counts.critical++;
        else if (sev === 'high') counts.high++;
        else if (sev === 'medium' || sev === 'med') counts.medium++;
        else if (sev === 'low') counts.low++;
      }
      const total = threats.length;
      const securityScore = Math.max(0, Math.min(100, 100 - (counts.critical * 10) - (counts.high * 5) - (counts.medium * 2) - (counts.low * 1)));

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
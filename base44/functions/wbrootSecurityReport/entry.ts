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

async function findSiteForClient(gsmKey, clientName, headers) {
  const res = await fetch(`${GSM_API}/${gsmKey}/sites`, { headers });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Failed to list Webroot sites: ${res.status} - ${err}`);
  }
  const data = await res.json();
  const sites = data?.Sites || [];

  const nameLower = clientName.toLowerCase().trim();
  const exact = sites.find(s => (s.SiteName || '').toLowerCase().trim() === nameLower);
  if (exact) return exact;

  const partial = sites.find(s =>
    (s.SiteName || '').toLowerCase().includes(nameLower) ||
    nameLower.includes((s.SiteName || '').toLowerCase())
  );
  return partial || null;
}

// Fetch threat history per endpoint — max 89 days per request, chunked if needed
async function getSiteThreats(gsmKey, siteId, endpoints, startDate, endDate, headers) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const diffDays = (end - start) / (1000 * 60 * 60 * 24);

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

  // Try site-level threathistory first
  for (const chunk of chunks) {
    let pageNr = 1;
    while (true) {
      const url = `${GSM_API}/${gsmKey}/sites/${siteId}/threathistory?startDate=${chunk.from}&endDate=${chunk.to}&pageSize=1000&pageNr=${pageNr}`;
      const res = await fetch(url, { headers });
      if (!res.ok) break;
      const data = await res.json();
      const records = data?.ThreatRecords || [];
      allRecords.push(...records);
      if (!data?.MoreAvailable) break;
      pageNr++;
    }
  }

  if (allRecords.length > 0) {
    console.log(`[wbrootSecurityReport] Site-level threats: ${allRecords.length}`);
    return allRecords;
  }

  // Per-endpoint fallback
  for (const ep of endpoints) {
    const epId = ep.EndpointId;
    if (!epId) continue;
    for (const chunk of chunks) {
      let pageNr = 1;
      while (true) {
        const url = `${GSM_API}/${gsmKey}/sites/${siteId}/endpoints/${epId}/threathistory?startDate=${chunk.from}&endDate=${chunk.to}&pageSize=1000&pageNr=${pageNr}`;
        const res = await fetch(url, { headers });
        if (!res.ok) break;
        const data = await res.json();
        const records = data?.ThreatRecords || [];
        if (records.length) console.log(`[wbrootSecurityReport] Endpoint ${ep.HostName}: ${records.length} threats`);
        allRecords.push(...records);
        if (!data?.MoreAvailable) break;
        pageNr++;
      }
    }
  }

  console.log(`[wbrootSecurityReport] Total threats from all sources: ${allRecords.length}`);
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

      const toDate = date_to || new Date().toISOString().split('T')[0];
      const fromDate = date_from || new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0];

      const site = await findSiteForClient(gsmKey, client.company_name, webrootHeaders);
      if (!site) {
        return Response.json({
          success: true,
          data: {
            client_name: client.company_name,
            report_date: new Date().toLocaleDateString('en-GB'),
            period_label: period_label || `${fromDate} to ${toDate}`,
            security_score: null,
            total_threats: 0,
            critical: 0, high: 0, medium: 0, low: 0,
            patches_required: 0,
            recommendation: 'No matching Webroot site found for this client.',
            no_site_found: true,
          }
        });
      }

      const siteId = site.SiteId;
      const pcsInfected24 = site.PCsInfected24 || 0;
      const siteInfected = site.Infect || false;
      const totalEndpoints = site.TotalEndpoints || 0;
      console.log(`[wbrootSecurityReport] Site: ${site.SiteName}, PCsInfected24: ${pcsInfected24}, Infect: ${siteInfected}`);

      // Get endpoints list
      const epRes = await fetch(`${GSM_API}/${gsmKey}/sites/${siteId}/endpoints?pageSize=500&pageNr=1`, { headers: webrootHeaders });
      const epData = epRes.ok ? await epRes.json() : {};
      const endpoints = epData?.Endpoints || [];

      // Get threat history (API may return limited data — see note)
      const threats = await getSiteThreats(gsmKey, siteId, endpoints, fromDate, toDate, webrootHeaders);
      console.log(`[wbrootSecurityReport] Threat history records: ${threats.length}`);

      // Count active infections from endpoint data
      const infectedEndpoints = endpoints.filter(ep => ep.InfectedNow === true).length;
      const recentlyInfected = endpoints.filter(ep => {
        if (!ep.LastInfected || ep.LastInfected.startsWith('2000')) return false;
        const last = new Date(ep.LastInfected);
        return last >= new Date(fromDate);
      }).length;

      // Classify threats from threathistory if available
      const counts = { critical: 0, high: 0, medium: 0, low: 0 };
      for (const t of threats) {
        const group = (t.MalwareGroup || '').toLowerCase();
        if (group.includes('ransom') || group.includes('trojan') || group.includes('rootkit') || group.includes('backdoor') || group.includes('exploit')) {
          counts.critical++;
        } else if (group.includes('virus') || group.includes('worm') || group.includes('spyware') || group.includes('keylogger')) {
          counts.high++;
        } else if (group.includes('adware') || group.includes('hijack') || group.includes('downloader')) {
          counts.medium++;
        } else {
          counts.low++;
        }
      }

      // If threathistory is empty but site signals infection, use PCsInfected24 as threat count
      // Note: Webroot Unity API doesn't expose real-time blocked detections via threathistory.
      // PCsInfected24 and Infect flags reflect active persistent infections.
      if (threats.length === 0 && (pcsInfected24 > 0 || siteInfected)) {
        counts.critical = pcsInfected24 || 1;
      }

      const total = threats.length > 0 ? threats.length : (counts.critical + counts.high + counts.medium + counts.low);

      // Active infection from site flags carries heavy penalty regardless of threat classification
      const activeInfectionPenalty = siteInfected ? 40 : 0;
      const infectedPcPenalty = pcsInfected24 * 10;
      const securityScore = Math.max(0, Math.min(100,
        100 - activeInfectionPenalty - infectedPcPenalty
            - (counts.critical * 15) - (counts.high * 8) - (counts.medium * 3) - (counts.low * 1)
      ));

      let recommendation;
      if (siteInfected || pcsInfected24 > 0) {
        recommendation = `ACTIVE INFECTION DETECTED: ${pcsInfected24} PC(s) currently infected. Immediate remediation required — please contact our support team urgently.`;
      } else if (securityScore < 60) {
        recommendation = 'Urgent action required. Critical threats detected — immediate remediation recommended.';
      } else if (securityScore < 80) {
        recommendation = 'Security needs attention. Review and remediate high-priority threats.';
      } else {
        recommendation = 'Good security posture. Continue regular scans and patching.';
      }

      return Response.json({
        success: true,
        data: {
          client_name: client.company_name,
          webroot_site_name: site.SiteName,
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
          infected_endpoints: infectedEndpoints,
          pcs_infected_24h: pcsInfected24,
          total_endpoints: totalEndpoints,
          active_infection: siteInfected || pcsInfected24 > 0,
          recommendation,
        }
      });
    }

  } catch (error) {
    console.error('[wbrootSecurityReport] Error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ error: 'Invalid action' }, { status: 400 });
});
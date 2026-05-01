import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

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

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { action, client_id, date_from, date_to, period_label } = body;

  const apiEndpoint = 'https://unityapi.webrootcloudav.com/service/api/console/gsm/';

  try {
    const access_token = await getWebrootToken();

    const webrootHeaders = {
      'Authorization': `Bearer ${access_token}`,
      'Content-Type': 'application/json',
    };

    // Fetch threat & vulnerability data from Webroot
    if (action === 'fetchSecurityData') {
      const res = await fetch(`${apiEndpoint}threats`, { headers: webrootHeaders });

      if (!res.ok) {
        console.error(`[wbrootSecurityReport] Webroot API error: ${res.status}`);
        return Response.json({ error: 'Failed to fetch Webroot data', status: res.status }, { status: res.status });
      }

      const threats = await res.json();
      const summary = {
        total_threats: threats?.count || 0,
        critical: threats?.data?.filter(t => t.severity === 'critical')?.length || 0,
        high: threats?.data?.filter(t => t.severity === 'high')?.length || 0,
        medium: threats?.data?.filter(t => t.severity === 'medium')?.length || 0,
        low: threats?.data?.filter(t => t.severity === 'low')?.length || 0,
        vulnerabilities: threats?.vulnerabilities || [],
        patches_required: threats?.pending_patches || 0,
        last_scan: threats?.last_scan_date || new Date().toISOString(),
      };

      return Response.json({ success: true, data: summary });
    }

    // Generate report for a specific client
    if (action === 'generateReport') {
      const client = await base44.asServiceRole.entities.Client.get(client_id);
      if (!client) return Response.json({ error: 'Client not found' }, { status: 404 });

      const dataRes = await fetch(`${apiEndpoint}threats`, { headers: webrootHeaders });
      const threats = await dataRes.json();
      const securityScore = Math.max(0, 100 - (threats?.count || 0) * 5);

      const reportData = {
        client_name: client.company_name,
        report_date: new Date().toLocaleDateString('en-GB'),
        period_label: period_label || null,
        date_from: date_from || null,
        date_to: date_to || null,
        security_score: securityScore,
        total_threats: threats?.count || 0,
        critical: threats?.data?.filter(t => t.severity === 'critical')?.length || 0,
        high: threats?.data?.filter(t => t.severity === 'high')?.length || 0,
        medium: threats?.data?.filter(t => t.severity === 'medium')?.length || 0,
        low: threats?.data?.filter(t => t.severity === 'low')?.length || 0,
        patches_required: threats?.pending_patches || 0,
        recommendation: securityScore > 80 ? 'Good posture' : securityScore > 60 ? 'Needs attention' : 'Urgent action required',
      };

      return Response.json({ success: true, data: reportData });
    }

  } catch (error) {
    console.error('[wbrootSecurityReport] Error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ error: 'Invalid action' }, { status: 400 });
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { action, device_id, client_id } = body;

  const apiKey = Deno.env.get('WEBROOT_API_KEY');
  const apiEndpoint = Deno.env.get('WEBROOT_API_ENDPOINT');
  const partnerId = Deno.env.get('WEBROOT_PARTNER_ID');

  if (!apiKey || !apiEndpoint) {
    return Response.json({ error: 'Webroot API not configured' }, { status: 500 });
  }

  const webrootHeaders = {
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    ...(partnerId ? { 'X-Partner-Id': partnerId } : {}),
  };

  try {
    // Fetch threat & vulnerability data from Webroot
    if (action === 'fetchSecurityData') {
      const res = await fetch(`${apiEndpoint}threats`, {
        headers: webrootHeaders,
      });

      if (!res.ok) {
        console.error(`[wbrootSecurityReport] Webroot API error: ${res.status}`);
        return Response.json({ error: 'Failed to fetch Webroot data' }, { status: res.status });
      }

      const threats = await res.json();
      
      // Parse & summarize threat data
      const summary = {
        total_threats: threats?.count || 0,
        critical: threats?.data?.filter((t: any) => t.severity === 'critical')?.length || 0,
        high: threats?.data?.filter((t: any) => t.severity === 'high')?.length || 0,
        medium: threats?.data?.filter((t: any) => t.severity === 'medium')?.length || 0,
        low: threats?.data?.filter((t: any) => t.severity === 'low')?.length || 0,
        vulnerabilities: threats?.vulnerabilities || [],
        patches_required: threats?.pending_patches || 0,
        last_scan: threats?.last_scan_date || new Date().toISOString(),
      };

      return Response.json({ success: true, data: summary });
    }

    // Generate & send report
    if (action === 'generateReport') {
      const client = await base44.asServiceRole.entities.Client.get(client_id);
      if (!client) return Response.json({ error: 'Client not found' }, { status: 404 });

      // Fetch fresh security data
      const dataRes = await fetch(`${apiEndpoint}threats`, {
        headers: webrootHeaders,
      });

      const threats = await dataRes.json();
      const securityScore = Math.max(0, 100 - (threats?.count || 0) * 5);

      const reportData = {
        client_name: client.company_name,
        report_date: new Date().toLocaleDateString('en-GB'),
        security_score: securityScore,
        total_threats: threats?.count || 0,
        critical: threats?.data?.filter((t: any) => t.severity === 'critical')?.length || 0,
        high: threats?.data?.filter((t: any) => t.severity === 'high')?.length || 0,
        medium: threats?.data?.filter((t: any) => t.severity === 'medium')?.length || 0,
        low: threats?.data?.filter((t: any) => t.severity === 'low')?.length || 0,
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
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const apiKey = Deno.env.get('SYNCRO_API_KEY');
    const subdomain = Deno.env.get('SYNCRO_SUBDOMAIN');
    const base = `https://${subdomain}.syncromsp.com/api/v1`;

    // Check a few specific Syncro invoice IDs that have no client
    const testIds = ['1649704166', '1649705407', '1649707293', '1649713667', '1649714741'];

    const results = [];
    for (const syncroId of testIds) {
      const resp = await fetch(`${base}/invoices/${syncroId}?api_key=${apiKey}`);
      const data = await resp.json();
      const inv = data.invoice || data;
      results.push({
        syncro_id: syncroId,
        customer_id: inv.customer_id,
        customer_business_name: inv.customer_business_name,
        customer_firstname: inv.customer_firstname,
        customer_lastname: inv.customer_lastname,
        invoice_number: inv.number,
      });
    }

    return Response.json({ results });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});
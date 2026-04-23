import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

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

    const body = await req.json().catch(() => ({}));
    const { invoice_numbers } = body;

    const results = [];
    for (const num of invoice_numbers) {
      const found = await base44.asServiceRole.entities.Invoice.filter({ invoice_number: String(num) });
      if (!found || found.length === 0) {
        results.push({ invoice_number: num, error: 'Not found in DB' });
        continue;
      }
      const inv = found[0];
      const syncroId = inv.custom_fields?.syncro_invoice_id;

      await sleep(500);
      const resp = await fetch(`${base}/invoices/${syncroId}?api_key=${apiKey}`);
      const data = await resp.json();
      const syncroInv = data.invoice || {};

      results.push({
        invoice_number: num,
        syncro_id: syncroId,
        customer_field: syncroInv.customer,
        customer_id_field: syncroInv.customer_id,
        name_field: syncroInv.name,
      });
    }

    return Response.json({ results });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});
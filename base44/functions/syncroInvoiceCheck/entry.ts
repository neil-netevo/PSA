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

      await sleep(1000);
      const resp = await fetch(`${base}/invoices/${syncroId}?api_key=${apiKey}`);
      const data = await resp.json();
      const syncroInv = data.invoice || {};

      // Return the full raw payments array so we can see all fields
      results.push({
        invoice_number: num,
        syncro_id: syncroId,
        our_payments: inv.payments || [],
        raw_syncro_payments: syncroInv.payments || [],
        // Also show all top-level keys to spot any payment-related fields
        syncro_top_level_keys: Object.keys(syncroInv),
        is_paid: syncroInv.is_paid,
        tech_marked_paid: syncroInv.tech_marked_paid,
        balance_due: syncroInv.balance_due,
        total: syncroInv.total,
      });
    }

    return Response.json({ results });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});
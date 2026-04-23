import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const fetchWithRetry = async (url, retries = 4) => {
  for (let i = 0; i < retries; i++) {
    const resp = await fetch(url);
    if (resp.status === 429) {
      const wait = (i + 1) * 8000;
      console.log(`Rate limited, waiting ${wait}ms...`);
      await sleep(wait);
      continue;
    }
    return resp;
  }
  throw new Error('Rate limit exceeded after retries');
};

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

    // Get all invoices without a client_id
    const allInvoices = await base44.asServiceRole.entities.Invoice.list();
    const unlinked = allInvoices.filter(inv => !inv.client_id && inv.custom_fields?.syncro_invoice_id);

    console.log(`Found ${unlinked.length} unlinked invoices to fix`);

    // Build client ref map (syncro customer id -> base44 client id)
    const allClients = await base44.asServiceRole.entities.Client.list();
    const clientRefMap = {};
    for (const c of allClients) {
      if (c.client_ref) clientRefMap[String(c.client_ref)] = c.id;
    }

    let fixed = 0;
    let noCustomer = 0;
    let noClientMatch = 0;
    const errors = [];
    const noMatchDetails = [];

    for (const inv of unlinked) {
      try {
        await sleep(400);
        const syncroId = inv.custom_fields.syncro_invoice_id;
        const resp = await fetchWithRetry(`${base}/invoices/${syncroId}?api_key=${apiKey}`);
        const data = await resp.json();
        const syncroInv = data.invoice || {};

        // Customer is nested under .customer object
        const customerId = syncroInv.customer?.id;

        if (!customerId) {
          noCustomer++;
          continue;
        }

        const clientId = clientRefMap[String(customerId)];
        if (!clientId) {
          noClientMatch++;
          noMatchDetails.push({
            invoice_number: inv.invoice_number,
            syncro_customer_id: customerId,
            customer_name: syncroInv.customer?.business_and_full_name || syncroInv.customer?.fullname,
          });
          continue;
        }

        await base44.asServiceRole.entities.Invoice.update(inv.id, {
          client_id: clientId,
          custom_fields: {
            ...inv.custom_fields,
            syncro_customer_id: String(customerId),
          },
        });
        fixed++;
      } catch (e) {
        errors.push(`Invoice ${inv.invoice_number}: ${e.message}`);
      }
    }

    return Response.json({
      total_unlinked: unlinked.length,
      fixed,
      no_customer_in_syncro: noCustomer,
      no_client_match_in_db: noClientMatch,
      no_match_details: noMatchDetails,
      errors,
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.message }, { status: 500 });
  }
});
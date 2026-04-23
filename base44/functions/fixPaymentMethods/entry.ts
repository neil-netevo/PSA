import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const SYNCRO_BASE = (subdomain) => `https://${subdomain}.syncromsp.com/api/v1`;

const fetchWithRetry = async (url, retries = 8) => {
  for (let i = 0; i < retries; i++) {
    const resp = await fetch(url);
    if (resp.status === 429) {
      const wait = Math.min((i + 1) * 20000, 120000); // 20s, 40s, 60s... max 120s
      console.log(`429 rate limited, waiting ${wait / 1000}s (attempt ${i + 1}/${retries})`);
      await sleep(wait);
      continue;
    }
    return resp;
  }
  throw new Error('Rate limit exceeded after all retries');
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
    if (!apiKey || !subdomain) {
      return Response.json({ error: 'SYNCRO_API_KEY and SYNCRO_SUBDOMAIN must be set' }, { status: 400 });
    }

    const base = SYNCRO_BASE(subdomain);
    const body = await req.json().catch(() => ({}));
    const { page = 1 } = body;

    // Fetch all invoices with a syncro_invoice_id
    const allInvoices = await base44.asServiceRole.entities.Invoice.list('-invoice_date', 500);
    const syncroInvoices = allInvoices.filter(inv => inv.custom_fields?.syncro_invoice_id);

    // Small batches to avoid rate limits
    const batchSize = 3;
    const start = (page - 1) * batchSize;
    const batch = syncroInvoices.slice(start, start + batchSize);
    const totalPages = Math.ceil(syncroInvoices.length / batchSize);
    const hasMore = page < totalPages;

    let fixed = 0;
    const errors = [];

    for (const inv of batch) {
      try {
        const syncroId = inv.custom_fields.syncro_invoice_id;

        // Generous delay between each request
        await sleep(2500);

        const resp = await fetchWithRetry(`${base}/invoices/${syncroId}?api_key=${apiKey}`);
        if (!resp.ok) {
          errors.push(`INV ${inv.invoice_number}: HTTP ${resp.status}`);
          continue;
        }

        const data = await resp.json();
        const detail = data.invoice;
        if (!detail) {
          errors.push(`INV ${inv.invoice_number}: no invoice data returned`);
          continue;
        }

        const rawPayments = detail.payments || [];
        if (rawPayments.length === 0) continue; // nothing to fix

        const payments = rawPayments
          .filter(p => p.success !== false && p.success !== null)
          .map(p => ({
            payment_date: p.applied_at || (p.created_at ? p.created_at.slice(0, 10) : ''),
            amount: parseFloat(p.payment_amount) || 0,
            payment_type: p.payment_method ? (p.payment_method.trim() || 'Other') : 'Other',
            reference: p.ref_num || '',
            notes: '',
            syncro_payment_id: String(p.id || ''),
          }));

        const amountPaid = payments.reduce((s, p) => s + p.amount, 0);

        await base44.asServiceRole.entities.Invoice.update(inv.id, {
          payments,
          amount_paid: Math.max(0, amountPaid),
        });
        fixed++;
      } catch (e) {
        errors.push(`INV ${inv.invoice_number}: ${e.message}`);
      }
    }

    return Response.json({
      fixed,
      page,
      totalPages,
      hasMore,
      total: syncroInvoices.length,
      batchStart: start + 1,
      batchEnd: start + batch.length,
      errors,
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.message }, { status: 500 });
  }
});
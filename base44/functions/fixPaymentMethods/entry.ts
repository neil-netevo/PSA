import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const SYNCRO_BASE = (subdomain) => `https://${subdomain}.syncromsp.com/api/v1`;

const fetchWithRetry = async (url, options = {}, retries = 6) => {
  for (let i = 0; i < retries; i++) {
    const resp = await fetch(url, options);
    if (resp.status === 429) {
      const wait = (i + 1) * 15000; // 15s, 30s, 45s, 60s, 75s, 90s
      console.log(`Rate limited, waiting ${wait}ms (attempt ${i + 1})`);
      await sleep(wait);
      continue;
    }
    return resp;
  }
  throw new Error('Rate limit exceeded after retries');
};

function preservePaymentType(method) {
  if (!method) return 'Other';
  const m = method.trim();
  if (!m) return 'Other';
  return m.charAt(0).toUpperCase() + m.slice(1);
}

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

    // Fetch all invoices with a syncro_invoice_id in this page batch
    const allInvoices = await base44.asServiceRole.entities.Invoice.list('-invoice_date', 500);
    const syncroInvoices = allInvoices.filter(inv => inv.custom_fields?.syncro_invoice_id);

    // Slice into page batches of 5 (smaller to reduce rate limit hits)
    const batchSize = 5;
    const start = (page - 1) * batchSize;
    const batch = syncroInvoices.slice(start, start + batchSize);
    const totalPages = Math.ceil(syncroInvoices.length / batchSize);
    const hasMore = page < totalPages;

    let fixed = 0;
    const errors = [];

    for (const inv of batch) {
      try {
        const syncroId = inv.custom_fields.syncro_invoice_id;
        await sleep(1500);

        const resp = await fetchWithRetry(`${base}/invoices/${syncroId}?api_key=${apiKey}`);
        if (!resp.ok) { errors.push(`INV ${inv.invoice_number}: HTTP ${resp.status}`); continue; }

        const data = await resp.json();
        const detail = data.invoice;
        if (!detail) { errors.push(`INV ${inv.invoice_number}: no detail`); continue; }

        const payments = (detail.payments || [])
          .filter(p => p.success !== false)
          .map(p => ({
            payment_date: p.applied_at || (p.created_at ? p.created_at.slice(0, 10) : ''),
            amount: parseFloat(p.payment_amount) || 0,
            payment_type: preservePaymentType(p.payment_method),
            reference: p.ref_num || '',
            notes: '',
            syncro_payment_id: String(p.id || ''),
          }));

        await base44.asServiceRole.entities.Invoice.update(inv.id, { payments });
        fixed++;
      } catch (e) {
        errors.push(`INV ${inv.invoice_number}: ${e.message}`);
      }
    }

    return Response.json({ fixed, page, totalPages, hasMore, total: syncroInvoices.length, errors });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.message }, { status: 500 });
  }
});
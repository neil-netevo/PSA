import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const fetchWithRetry = async (url, options = {}, retries = 4) => {
  for (let i = 0; i < retries; i++) {
    const resp = await fetch(url, options);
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

const SYNCRO_BASE = (subdomain) => `https://${subdomain}.syncromsp.com/api/v1`;

function mapStatus(syncroStatus) {
  if (!syncroStatus) return 'Draft';
  const s = syncroStatus.toLowerCase();
  if (s.includes('paid') || s === 'payment_applied') return 'Paid';
  if (s.includes('partial')) return 'Partial';
  if (s.includes('void') || s.includes('cancel')) return 'Cancelled';
  if (s.includes('sent') || s.includes('email')) return 'Sent';
  if (s.includes('over')) return 'Overdue';
  if (s.includes('draft')) return 'Draft';
  return 'Draft';
}

function mapPaymentType(method) {
  if (!method) return 'Other';
  const m = method.toLowerCase();
  if (m.includes('cash')) return 'Cash';
  if (m.includes('card') || m.includes('stripe') || m.includes('credit')) return 'Card';
  if (m.includes('bank') || m.includes('transfer') || m.includes('bacs') || m.includes('bac')) return 'Bank Transfer';
  if (m.includes('cheque') || m.includes('check')) return 'Cheque';
  if (m.includes('gocardless') || m.includes('direct')) return 'Bank Transfer';
  if (m.includes('paypal')) return 'Card';
  return 'Other';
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

    // Fetch paginated invoices from Syncro
    const listUrl = `${base}/invoices?api_key=${apiKey}&page=${page}&per_page=20`;
    const listResp = await fetchWithRetry(listUrl);
    if (!listResp.ok) {
      return Response.json({ error: `Syncro API error: ${listResp.status}` }, { status: 500 });
    }
    const listData = await listResp.json();

    const syncroInvoices = listData.invoices || [];
    const totalPages = listData.meta?.total_pages || 1;
    const hasMore = page < totalPages;

    if (syncroInvoices.length === 0) {
      return Response.json({ created: 0, updated: 0, totalPages, hasMore, page, errors: [] });
    }

    // Build client ref map once
    const allClients = await base44.asServiceRole.entities.Client.list();
    const clientRefMap = {};
    for (const c of allClients) {
      if (c.client_ref) clientRefMap[String(c.client_ref)] = c.id;
    }

    let created = 0;
    let updated = 0;
    const errors = [];

    for (const inv of syncroInvoices) {
      try {
        await sleep(400);

        const clientId = inv.customer_id ? (clientRefMap[String(inv.customer_id)] || null) : null;

        // Build line items from Syncro invoice line items
        const items = (inv.line_items || []).map(li => ({
          name: li.name || li.description || '',
          description: li.description || '',
          qty: parseFloat(li.quantity) || 1,
          price: parseFloat(li.price) || 0,
          vat_rate: parseFloat(li.tax_rate) || 0,
          total: parseFloat(li.total) || 0,
        }));

        // Build payments array from Syncro payment entries
        const payments = (inv.payments || []).map(p => ({
          payment_date: p.created_at ? p.created_at.slice(0, 10) : '',
          amount: parseFloat(p.amount) || 0,
          payment_type: mapPaymentType(p.payment_method),
          reference: p.payment_type || p.stripe_charge_id || p.check_number || '',
          notes: p.memo || '',
          syncro_payment_id: String(p.id || ''),
        }));

        const subtotal = parseFloat(inv.subtotal) || 0;
        const vatAmount = parseFloat(inv.tax) || 0;
        const total = parseFloat(inv.total) || 0;
        const amountPaid = payments.reduce((s, p) => s + p.amount, 0);

        // Determine status based on paid amount vs total
        let status = mapStatus(inv.status);
        if (amountPaid >= total && total > 0) status = 'Paid';
        else if (amountPaid > 0 && amountPaid < total) status = 'Partial';

        const invoiceData = {
          invoice_number: String(inv.number || inv.id),
          ...(clientId ? { client_id: clientId } : {}),
          status,
          invoice_date: inv.date ? inv.date.slice(0, 10) : '',
          due_date: inv.due_date ? inv.due_date.slice(0, 10) : '',
          subtotal,
          vat_amount: vatAmount,
          total,
          amount_paid: amountPaid,
          items,
          payments,
          notes: inv.notes || '',
          source_type: 'Manual',
          custom_fields: {
            syncro_invoice_id: String(inv.id),
            syncro_customer_id: String(inv.customer_id || ''),
          },
        };

        // Check if already imported
        const existing = await base44.asServiceRole.entities.Invoice.filter({
          'custom_fields.syncro_invoice_id': String(inv.id)
        });

        if (existing && existing.length > 0) {
          await base44.asServiceRole.entities.Invoice.update(existing[0].id, invoiceData);
          updated++;
        } else {
          await base44.asServiceRole.entities.Invoice.create(invoiceData);
          created++;
        }
      } catch (e) {
        errors.push(`Invoice ${inv.id}: ${e.message}`);
      }
    }

    return Response.json({ created, updated, totalPages, hasMore, page, errors });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.message }, { status: 500 });
  }
});
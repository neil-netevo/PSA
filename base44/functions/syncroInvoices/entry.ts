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

function deriveStatus(inv, payments) {
  const total = parseFloat(inv.total) || 0;
  const balanceDue = parseFloat(inv.balance_due ?? inv.balance ?? total) ;
  const amountPaid = payments.reduce((s, p) => s + (parseFloat(p.payment_amount) || 0), 0);

  if (inv.is_paid || inv.tech_marked_paid || inv.verified_paid || balanceDue <= 0) return 'Paid';
  if (amountPaid > 0 && amountPaid < total) return 'Partial';
  return 'Draft';
}

function mapPaymentType(method) {
  if (!method) return 'Other';
  // Preserve the original method name with proper capitalisation
  // Only normalise obvious variants to keep consistency
  const m = method.trim();
  // Title-case single words, otherwise return as-is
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
    const { page = 1, resetCheckpoint = false } = body;

    // Load checkpoint (last successfully synced invoice ID)
    let checkpoint = null;
    if (!resetCheckpoint) {
      const settings = await base44.asServiceRole.entities.AppSetting.filter({ key: 'syncro_invoice_checkpoint' });
      if (settings.length > 0) {
        checkpoint = settings[0].value;
      }
    }

    // Fetch paginated invoices from Syncro
    const listUrl = `${base}/invoices?api_key=${apiKey}&page=${page}&per_page=20`;
    const listResp = await fetchWithRetry(listUrl);
    if (!listResp.ok) {
      return Response.json({ error: `Syncro API error: ${listResp.status}` }, { status: 500 });
    }
    const listData = await listResp.json();

    let syncroInvoices = listData.invoices || [];
    const totalPages = listData.meta?.total_pages || 1;
    const hasMore = page < totalPages;

    // If we have a checkpoint, skip invoices until after it
    if (checkpoint && page === 1) {
      const checkpointIndex = syncroInvoices.findIndex(inv => String(inv.id) === checkpoint);
      if (checkpointIndex !== -1) {
        syncroInvoices = syncroInvoices.slice(checkpointIndex + 1);
      }
    }

    if (syncroInvoices.length === 0) {
      return Response.json({ created: 0, updated: 0, totalPages, hasMore, page, errors: [] });
    }

    // Build client ref map once
    const allClients = await base44.asServiceRole.entities.Client.list();
    const clientRefMap = {};
    for (const c of allClients) {
      if (c.client_ref) clientRefMap[String(c.client_ref)] = c.id;
    }

    // Build existing invoice map (syncro_invoice_id -> base44 invoice id) to avoid duplicates
    const allExistingInvoices = await base44.asServiceRole.entities.Invoice.list();
    const existingInvoiceMap = {};
    for (const inv of allExistingInvoices) {
      const sid = inv.custom_fields?.syncro_invoice_id;
      if (sid) existingInvoiceMap[String(sid)] = inv.id;
    }

    let created = 0;
    let updated = 0;
    const errors = [];
    let lastSuccessfulId = checkpoint;

    for (const inv of syncroInvoices) {
      try {
        await sleep(400);

        // Fetch full invoice detail to get payments and line items
        const detailResp = await fetchWithRetry(`${base}/invoices/${inv.id}?api_key=${apiKey}`);
        const detailData = await detailResp.json();
        const detail = detailData.invoice || inv;

        // Customer is embedded as a nested object in the detail endpoint
        const syncroCustomerId = detail.customer?.id || detail.customer_id;
        const clientId = syncroCustomerId ? (clientRefMap[String(syncroCustomerId)] || null) : null;

        // Build line items
        const items = (detail.line_items || []).map(li => ({
          name: li.item || li.name || '',
          description: li.name || '',
          qty: parseFloat(li.quantity) || 1,
          price: parseFloat(li.price) || 0,
          vat_rate: li.taxable ? 20 : 0,
          total: parseFloat(li.price) * (parseFloat(li.quantity) || 1),
        }));

        // Build payments — detail endpoint uses payment_amount and applied_at
        const payments = (detail.payments || [])
          .filter(p => p.success !== false)
          .map(p => ({
            payment_date: p.applied_at || (p.created_at ? p.created_at.slice(0, 10) : ''),
            amount: parseFloat(p.payment_amount) || 0,
            payment_type: mapPaymentType(p.payment_method),
            reference: p.ref_num || '',
            notes: '',
            syncro_payment_id: String(p.id || ''),
          }));

        const subtotal = parseFloat(detail.subtotal) || 0;
        const vatAmount = parseFloat(detail.tax) || 0;
        const total = parseFloat(detail.total) || 0;
        const amountPaid = payments.reduce((s, p) => s + p.amount, 0);
        const status = deriveStatus(detail, payments);

        // Try to find linked local ticket via Syncro's ticket_id on the invoice
        const syncroTicketId = detail.ticket_id ? String(detail.ticket_id) : null;
        let localTicketId = null;
        if (syncroTicketId) {
          try {
            const matchedTickets = await base44.asServiceRole.entities.Ticket.filter({ ticket_number: syncroTicketId });
            if (matchedTickets.length === 0) {
              // fallback: search by syncro_id in custom_fields
              const allT = await base44.asServiceRole.entities.Ticket.list();
              const found = allT.find(t => String(t.custom_fields?.syncro_id) === syncroTicketId);
              if (found) localTicketId = found.id;
            } else {
              localTicketId = matchedTickets[0].id;
            }
          } catch (_) {}
        }

        const invoiceData = {
          invoice_number: String(detail.number || detail.id),
          ...(clientId ? { client_id: clientId } : {}),
          status,
          invoice_date: detail.date ? detail.date.slice(0, 10) : '',
          due_date: detail.due_date ? detail.due_date.slice(0, 10) : '',
          subtotal,
          vat_amount: vatAmount,
          total,
          amount_paid: amountPaid,
          items,
          payments,
          notes: detail.note || '',
          source_type: localTicketId ? 'Ticket' : 'Manual',
          ...(localTicketId ? { ticket_id: localTicketId, source_id: localTicketId } : {}),
          custom_fields: {
            syncro_invoice_id: String(detail.id),
            syncro_customer_id: String(syncroCustomerId || ''),
            ...(syncroTicketId ? { syncro_ticket_id: syncroTicketId } : {}),
          },
        };

        // Check if already imported using pre-built map
        const existingId = existingInvoiceMap[String(detail.id)];
        if (existingId) {
          await base44.asServiceRole.entities.Invoice.update(existingId, invoiceData);
          updated++;
        } else {
          const newInv = await base44.asServiceRole.entities.Invoice.create(invoiceData);
          existingInvoiceMap[String(detail.id)] = newInv.id;
          created++;
        }

        // Update checkpoint after successful sync
        lastSuccessfulId = String(detail.id);
        const checkpointSettings = await base44.asServiceRole.entities.AppSetting.filter({ key: 'syncro_invoice_checkpoint' });
        if (checkpointSettings.length > 0) {
          await base44.asServiceRole.entities.AppSetting.update(checkpointSettings[0].id, { value: lastSuccessfulId });
        } else {
          await base44.asServiceRole.entities.AppSetting.create({ key: 'syncro_invoice_checkpoint', value: lastSuccessfulId });
        }
      } catch (e) {
        errors.push(`Invoice ${inv.id || '?'}: ${e.message}`);
      }
    }

    return Response.json({ created, updated, totalPages, hasMore, page, errors, checkpoint: lastSuccessfulId });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.message }, { status: 500 });
  }
});
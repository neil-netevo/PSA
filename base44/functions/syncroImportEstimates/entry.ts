/**
 * Syncs Syncro Estimates → local Quote entity.
 * Maps all available fields including line items, status, linked ticket, client.
 * Processes one page at a time — call in a loop from the frontend until hasMore=false.
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const SYNCRO_BASE = (subdomain) => `https://${subdomain}.syncromsp.com/api/v1`;

async function fetchWithRetry(url, retries = 5) {
  for (let i = 0; i < retries; i++) {
    const resp = await fetch(url);
    if (resp.status === 429) {
      const wait = Math.pow(2, i) * 3000;
      console.log(`[syncroImportEstimates] Rate limited, waiting ${wait}ms`);
      await sleep(wait);
      continue;
    }
    return resp;
  }
  throw new Error('Rate limit exceeded after retries');
}

function stripHtml(html) {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function mapEstimateStatus(syncroStatus) {
  if (!syncroStatus) return 'draft';
  const s = syncroStatus.toLowerCase();
  if (s.includes('approved') || s.includes('accept')) return 'approved';
  if (s.includes('reject') || s.includes('declin')) return 'rejected';
  if (s.includes('sent') || s.includes('email')) return 'sent';
  if (s.includes('viewed') || s.includes('open')) return 'viewed';
  if (s.includes('expir')) return 'expired';
  if (s.includes('void') || s.includes('cancel')) return 'rejected';
  return 'draft';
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
    const perPage = 20;

    // Fetch estimate list page from Syncro
    const listResp = await fetchWithRetry(`${base}/estimates?api_key=${apiKey}&page=${page}&per_page=${perPage}`);
    if (!listResp.ok) {
      return Response.json({ error: `Syncro API error: ${listResp.status}` }, { status: 500 });
    }
    const listData = await listResp.json();

    const estimates = listData.estimates || [];
    const totalPages = listData.meta?.total_pages || 1;
    const hasMore = page < totalPages;

    if (estimates.length === 0) {
      return Response.json({ created: 0, updated: 0, totalPages, hasMore, page, errors: [] });
    }

    // Build client ref map for this page's customers only
    const customerIds = [...new Set(estimates.map(e => String(e.customer_id || '')).filter(Boolean))];
    const clientRefMap = {};
    for (const custId of customerIds) {
      try {
        const matches = await base44.asServiceRole.entities.Client.filter({ client_ref: custId });
        if (matches[0]) clientRefMap[custId] = matches[0].id;
        await sleep(60);
      } catch (_) {}
    }

    // Build existing quotes map: syncro_estimate_id → local Quote
    const allQuotes = await base44.asServiceRole.entities.Quote.list();
    const existingEstimateMap = {};
    for (const q of allQuotes) {
      const eid = q.custom_fields?.syncro_estimate_id;
      if (eid) existingEstimateMap[String(eid)] = q;
    }

    // Build ticket map for linking: syncro_id / ticket_number → local Ticket
    const allTickets = await base44.asServiceRole.entities.Ticket.list();
    const ticketBySyncroId = {};
    const ticketByNumber = {};
    for (const t of allTickets) {
      if (t.custom_fields?.syncro_id) ticketBySyncroId[String(t.custom_fields.syncro_id)] = t;
      if (t.ticket_number) ticketByNumber[String(t.ticket_number)] = t;
    }

    let created = 0;
    let updated = 0;
    const errors = [];

    for (const est of estimates) {
      try {
        await sleep(200);

        // Fetch full estimate detail for line items, notes, linked ticket
        const detailResp = await fetchWithRetry(`${base}/estimates/${est.id}?api_key=${apiKey}`);
        if (!detailResp.ok) {
          errors.push(`Estimate ${est.id}: HTTP ${detailResp.status}`);
          continue;
        }
        const detailData = await detailResp.json();
        const e = detailData.estimate || est;

        const syncroCustomerId = e.customer?.id || e.customer_id;
        const clientId = syncroCustomerId ? (clientRefMap[String(syncroCustomerId)] || null) : null;

        // Resolve linked ticket
        const syncroTicketId = e.ticket_id ? String(e.ticket_id) : null;
        const linkedTicket = syncroTicketId
          ? (ticketBySyncroId[syncroTicketId] || ticketByNumber[syncroTicketId] || null)
          : null;

        // Build sections/items from Syncro line_items
        const lineItems = e.line_items || [];
        const subtotal = lineItems.reduce((sum, li) => sum + (parseFloat(li.price) || 0) * (parseFloat(li.quantity) || 1), 0);
        const vatAmount = lineItems.reduce((sum, li) =>
          sum + (li.taxable ? (parseFloat(li.price) || 0) * (parseFloat(li.quantity) || 1) * 0.20 : 0), 0);
        const total = subtotal + vatAmount;

        // Map to our Quote sections schema: one default section with all items
        const sectionItems = lineItems.map(li => ({
          id: String(li.id || Math.random().toString(36).slice(2)),
          name: li.item || li.name || '',
          description: li.name || '',
          quantity: parseFloat(li.quantity) || 1,
          unit_price: parseFloat(li.price) || 0,
          unit_price_inc_vat: li.taxable
            ? (parseFloat(li.price) || 0) * 1.20
            : (parseFloat(li.price) || 0),
          total_price: (parseFloat(li.price) || 0) * (parseFloat(li.quantity) || 1),
          total_price_inc_vat: li.taxable
            ? (parseFloat(li.price) || 0) * (parseFloat(li.quantity) || 1) * 1.20
            : (parseFloat(li.price) || 0) * (parseFloat(li.quantity) || 1),
          margin_percent: 0,
        }));

        const sections = sectionItems.length > 0 ? [{
          id: 'default',
          title: 'Items',
          description: '',
          is_optional: false,
          section_total: subtotal,
          section_total_inc_vat: subtotal + vatAmount,
          items: sectionItems,
        }] : [];

        const quoteData = {
          client_id: clientId,
          status: mapEstimateStatus(e.status),
          quote_number: String(e.number || e.id),
          title: e.subject || e.title || `Estimate #${e.number || e.id}`,
          notes: e.note ? stripHtml(e.note) : '',
          quote_date: e.date ? e.date.slice(0, 10) : '',
          valid_until: e.valid_until ? e.valid_until.slice(0, 10) : '',
          subtotal,
          vat_amount: vatAmount,
          total,
          sections,
          // Approval info
          ...(e.approved_at ? { approved_at: e.approved_at } : {}),
          ...(e.approved_by ? { approved_by_name: e.approved_by } : {}),
          // Link to local ticket if found
          ...(linkedTicket ? {
            custom_fields: {
              syncro_estimate_id: String(e.id),
              syncro_customer_id: String(syncroCustomerId || ''),
              syncro_ticket_id: syncroTicketId,
              syncro_created_at: e.created_at || null,
              syncro_updated_at: e.updated_at || null,
              linked_ticket_id: linkedTicket.id,
            },
          } : {
            custom_fields: {
              syncro_estimate_id: String(e.id),
              syncro_customer_id: String(syncroCustomerId || ''),
              syncro_ticket_id: syncroTicketId,
              syncro_created_at: e.created_at || null,
              syncro_updated_at: e.updated_at || null,
            },
          }),
        };

        const existing = existingEstimateMap[String(e.id)];
        if (existing) {
          await base44.asServiceRole.entities.Quote.update(existing.id, quoteData);
          updated++;
        } else {
          const newQuote = await base44.asServiceRole.entities.Quote.create(quoteData);
          existingEstimateMap[String(e.id)] = newQuote;
          created++;
        }

        await sleep(80);
      } catch (e) {
        errors.push(`Estimate ${est.id}: ${e.message}`);
      }
    }

    return Response.json({ created, updated, totalPages, hasMore, page, errors });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.message }, { status: 500 });
  }
});
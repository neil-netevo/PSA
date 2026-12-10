// Staff: health check price list and the Cyber Essentials draft quote.
//   price_list                      → the current list (defaults filled in) and the booking link
//   save_price_list {price_list, booking_url?} → admin / manager
//   ce_quote_preview {id, include_prep}
//   ce_create_quote  {id, include_prep}  → draft Quote, linked to the submission
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { CE_CHECK, ceQuoteLines, ceQuoteRecord, normalisePriceList } from '../../shared/healthChecks.ts';
import { vatFor } from '../../shared/vat.ts';

const KEY = 'health_check_price_list';
const STAFF = ['admin', 'manager', 'sales'];

async function loadPriceList(sr: any) {
  const [r] = await sr.entities.AppSetting.filter({ key: KEY }).catch(() => []);
  let v: any = null;
  try { v = r?.value ? JSON.parse(r.value) : null; } catch { /* defaults */ }
  const list = normalisePriceList(v || {});
  // The managed service line can follow a product's price.
  if (list.managed.product_id) {
    const [p] = await sr.entities.Product.filter({ id: list.managed.product_id }).catch(() => []);
    if (p) list.managed.price = Number(p.pre_vat_sell_price ?? p.sell_price) || list.managed.price;
  }
  return { row: r, list };
}

// The result page's "Book a free 30 minute call" link (functions/submitHealthCheck reads it).
const BOOKING_KEY = 'consultation_booking_url';
async function loadBookingUrl(sr: any) {
  const [r] = await sr.entities.AppSetting.filter({ key: BOOKING_KEY }).catch(() => []);
  return { row: r, url: String(r?.value || '').trim() };
}

const quoteNumber = (d = new Date()) => `NET-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${Math.floor(1000 + Math.random() * 9000)}`;

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!STAFF.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const sr = base44.asServiceRole;
  const body = await req.json().catch(() => ({}));
  const { action } = body;
  try {
    if (action === 'price_list') return Response.json({ price_list: (await loadPriceList(sr)).list, booking_url: (await loadBookingUrl(sr)).url });

    if (action === 'save_price_list') {
      if (!['admin', 'manager'].includes(user.role)) return Response.json({ error: 'Only an admin or manager can change prices' }, { status: 403 });
      if (typeof body.booking_url === 'string' && body.booking_url.trim() && !/^https:\/\/[^\s]+$/.test(body.booking_url.trim())) {
        return Response.json({ error: 'The booking link must start with https://' }, { status: 400 });
      }
      const list = normalisePriceList(body.price_list || {});
      const { row } = await loadPriceList(sr);
      if (row) await sr.entities.AppSetting.update(row.id, { value: JSON.stringify(list) });
      else await sr.entities.AppSetting.create({ category: 'sales', key: KEY, value: JSON.stringify(list) });
      if (typeof body.booking_url === 'string') {
        const url = body.booking_url.trim().slice(0, 500);
        const b = await loadBookingUrl(sr);
        if (b.row) await sr.entities.AppSetting.update(b.row.id, { value: url });
        else if (url) await sr.entities.AppSetting.create({ category: 'sales', key: BOOKING_KEY, value: url });
      }
      return Response.json({ success: true, price_list: (await loadPriceList(sr)).list, booking_url: (await loadBookingUrl(sr)).url });
    }

    if (action === 'ce_quote_preview' || action === 'ce_create_quote') {
      if (!body.id) return Response.json({ error: 'Submission not found' }, { status: 404 });
      const [sub]: any[] = await sr.entities.ITHealthCheck.filter({ id: String(body.id) });
      if (!sub || sub.check_type !== CE_CHECK.id) return Response.json({ error: 'Submission not found' }, { status: 404 });
      const { list } = await loadPriceList(sr);
      const lines = ceQuoteLines(sub, list, { includePrep: body.include_prep === true });
      if (action === 'ce_quote_preview') return Response.json({ lines });
      if (sub.linked_quote_id) return Response.json({ error: 'A quote has already been made from this check', quote_id: sub.linked_quote_id }, { status: 409 });
      if (!sub.linked_client_id) return Response.json({ error: 'The check is not linked to a client' }, { status: 400 });
      const vat = await vatFor(base44);
      const today = new Date().toISOString().slice(0, 10);
      const quote = await base44.entities.Quote.create(ceQuoteRecord(sub, lines, { vatRate: vat.on ? vat.rate : 0, quoteNumber: quoteNumber(), today }));
      await sr.entities.ITHealthCheck.update(sub.id, { linked_quote_id: quote.id });
      return Response.json({ success: true, quote_id: quote.id, lines });
    }
    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});

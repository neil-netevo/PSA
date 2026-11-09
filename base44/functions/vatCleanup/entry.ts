import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { loadCompanyProfiles } from '../../shared/company.ts';
import { vatFromCompany } from '../../shared/vat.ts';

// Settings → Company → VAT: finds invoices and quotes issued by the current company that
// charge VAT although it isn't VAT registered (e.g. made before VAT was switched off),
// and removes the VAT from the ones that can still change.
//
//   { action: "check" }   → lists them (nothing changes)
//   { action: "apply" }   → removes VAT from unpaid invoices and open quotes
//
// Paid or part-paid invoices are only listed: they need a credit note or refund.

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const OPEN_QUOTE = ['draft', 'sent', 'viewed', 'Draft', 'Sent', 'Viewed'];

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Only an admin can do this' }, { status: 403 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const apply = body.action === 'apply';

  const profiles = await loadCompanyProfiles(base44);
  const db = base44.asServiceRole.entities;
  const date = (d: any) => String(d.invoice_date || d.quote_date || d.created_date || '').slice(0, 10);
  // Documents of the current company (dated on/after the cutover) for which VAT doesn't apply.
  const noVat = (d: any) => date(d) >= profiles.cutover && !vatFromCompany(profiles.current, d).on;

  const [invoices, quotes] = await Promise.all([db.Invoice.list('-invoice_date', 5000), db.Quote.list('-created_date', 5000)]);
  const inv = invoices.filter((i: any) => noVat(i) && Number(i.vat_amount) > 0.004 && !['Cancelled', 'Void'].includes(i.status));
  const changeableInv = inv.filter((i: any) => i.status !== 'Paid' && !(Number(i.amount_paid) > 0));
  const paidInv = inv.filter((i: any) => !changeableInv.includes(i));
  const qs = quotes.filter((q: any) => noVat(q) && Number(q.vat_amount) > 0.004);
  const changeableQ = qs.filter((q: any) => OPEN_QUOTE.includes(q.status));
  const lockedQ = qs.filter((q: any) => !changeableQ.includes(q));

  const summary = (x: any, kind: string) => ({
    id: x.id, kind, number: x.invoice_number || x.quote_number || '', date: date(x), status: x.status,
    vat: r2(x.vat_amount), total: r2(x.total),
  });

  if (apply) {
    for (const i of changeableInv) {
      const subtotal = r2(i.subtotal);
      await db.Invoice.update(i.id, { vat_amount: 0, total: subtotal });
    }
    for (const q of changeableQ) {
      const sections = (q.sections || []).map((s: any) => {
        const items = (s.items || []).map((it: any) => ({ ...it, unit_price_inc_vat: r2(it.unit_price), total_price_inc_vat: r2(it.total_price) }));
        return { ...s, items, section_total_inc_vat: r2(s.section_total) };
      });
      await db.Quote.update(q.id, { sections, vat_rate: 0, vat_amount: 0, total: r2(q.subtotal) });
    }
  }

  return Response.json({
    success: true,
    applied: apply,
    cutover: profiles.cutover,
    fixed_or_fixable: [...changeableInv.map((i: any) => summary(i, 'invoice')), ...changeableQ.map((q: any) => summary(q, 'quote'))],
    needs_credit_note: paidInv.map((i: any) => summary(i, 'invoice')),
    accepted_quotes: lockedQ.map((q: any) => summary(q, 'quote')),
  });
});

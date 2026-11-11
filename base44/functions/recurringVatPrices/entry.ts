import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Settings → Company → VAT → "Recurring invoice prices". While not VAT registered, invoices
// carry no VAT, so recurring invoices would drop by the VAT the customer used to pay. This puts
// each line's VAT rate into its price once (20% for most, 0% for zero-rated lines), so the
// customer pays exactly what they did before:
//   - percentage discounts stay the same percentage (same result on the higher price);
//   - fixed discounts are scaled by the same factor as the schedule's subtotal, so the total
//     after discount still matches what it was with VAT.
//
//   { action: "check" }  what would change, with before/after totals (nothing changes)
//   { action: "apply" }  does it once (schedules already done are skipped)
//   { action: "undo" }   takes the VAT back out (e.g. after registering for VAT)
//
// Each schedule keeps its original lines and discount (pre_vat_line_items /
// pre_vat_discount_value) and is marked prices_include_vat.

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const rateOf = (i: any) => { const r = parseFloat(i?.vat_rate); return Number.isFinite(r) ? r : 20; };
const qty = (i: any) => Number(i?.qty) || 1; // same as processRecurringSchedules
const sub = (items: any[]) => items.reduce((s, i) => s + (Number(i.price) || 0) * qty(i), 0);

/** What the customer pays for a schedule: with each line's VAT (old) or without (new). */
function payable(items: any[], dType: string, dValue: number, withVat: boolean) {
  let net = sub(items);
  let vat = withVat ? items.reduce((s, i) => s + (Number(i.price) || 0) * qty(i) * rateOf(i) / 100, 0) : 0;
  if (dType !== 'none' && dValue > 0 && net > 0) {
    const d = dType === 'percentage' ? net * dValue / 100 : Math.min(dValue, net);
    vat *= (net - d) / net;
    net -= d;
  }
  return r2(net + vat);
}

function scaleLine(i: any, k: number) {
  const out = { ...i, price: r2((Number(i.price) || 0) * k) };
  if (i.unit_price != null) out.unit_price = r2((Number(i.unit_price) || 0) * k);
  if (i.total_price != null) out.total_price = r2((Number(i.total_price) || 0) * k);
  return out;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Only an admin can do this' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const action = body.action || 'check';
  const S = base44.asServiceRole.entities.RecurringSchedule;
  const all = (await S.list('name', 5000)).filter((s: any) => s.reference_entity_type === 'Invoice' && Array.isArray(s.line_items) && s.line_items.length);

  if (action === 'undo') {
    const done = all.filter((s: any) => s.prices_include_vat);
    for (const s of done) {
      const lines = s.line_items.map((i: any) => scaleLine(i, 1 / (1 + rateOf(i) / 100)));
      const upd: any = { line_items: lines, prices_include_vat: false };
      if (s.discount_type === 'fixed' && Number(s.discount_value) > 0 && sub(s.line_items) > 0) {
        upd.discount_value = r2(Number(s.discount_value) * sub(lines) / sub(s.line_items));
      }
      await S.update(s.id, upd);
    }
    return Response.json({ success: true, action, restored: done.length });
  }

  const todo = all.filter((s: any) => !s.prices_include_vat);
  const changes = todo.map((s: any) => {
    const lines = s.line_items.map((i: any) => scaleLine(i, 1 + rateOf(i) / 100));
    const dType = s.discount_type || 'none';
    const oldD = Number(s.discount_value) || 0;
    const newD = dType === 'fixed' && oldD > 0 && sub(s.line_items) > 0 ? r2(oldD * sub(lines) / sub(s.line_items)) : oldD;
    return {
      s, lines, newD,
      before_with_vat: payable(s.line_items, dType, oldD, true),   // what they paid (ClickIT, with VAT)
      before_now: payable(s.line_items, dType, oldD, false),       // what they'd pay now without this
      after: payable(lines, dType, newD, false),                   // what they'll pay after
    };
  });
  const affected = changes.filter((c) => Math.abs(c.after - c.before_now) > 0.004);

  if (action === 'apply') {
    for (const c of changes) {
      const upd: any = { line_items: c.lines, prices_include_vat: true, pre_vat_line_items: c.s.line_items };
      if (c.newD !== (Number(c.s.discount_value) || 0)) { upd.discount_value = c.newD; upd.pre_vat_discount_value = Number(c.s.discount_value) || 0; }
      await S.update(c.s.id, upd);
    }
    return Response.json({ success: true, action, updated: changes.length, changed_price: affected.length });
  }

  return Response.json({
    success: true, action: 'check',
    total: all.length, already_done: all.length - todo.length,
    will_change: affected.length, unchanged: changes.length - affected.length,
    examples: affected.slice(0, 8).map((c) => ({
      name: c.s.name, active: c.s.is_active !== false, discount: c.s.discount_type && c.s.discount_type !== 'none' ? `${c.s.discount_type === 'percentage' ? `${c.s.discount_value}%` : `£${r2(c.s.discount_value)} → £${c.newD}`}` : '',
      was: c.before_with_vat, now_without: c.before_now, after: c.after,
    })),
  });
});

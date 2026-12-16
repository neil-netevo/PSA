import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { productRate } from '../../shared/vat.ts';

// Settings → Company → VAT → "Product prices": while not VAT registered, supplier VAT is
// a real cost and customers should pay the same as before, so every product's cost and
// sell price have their own VAT rate added (20% for most, 0% for zero-rated / non-taxable).
//
//   { action: "check" }  how many products would change, with examples (nothing changes)
//   { action: "apply" }  adds the VAT once (products already done are skipped)
//   { action: "undo" }   takes the VAT back out (e.g. after registering for VAT)
//
// Each product keeps its original prices (pre_vat_cost_price / pre_vat_sell_price) and is
// marked prices_include_vat, so running "apply" twice can't add VAT twice.

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Only an admin can do this' }, { status: 403 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const action = body.action || 'check';
  const P = base44.asServiceRole.entities.Product;
  const products = await P.list('name', 20000);

  if (action === 'undo') {
    // Takes the VAT back out of today's prices (so price changes made since are kept).
    const done = products.filter((p: any) => p.prices_include_vat);
    for (const p of done) {
      const k = 1 + productRate(p) / 100;
      await P.update(p.id, {
        cost_price: r2((Number(p.cost_price) || 0) / k), sell_price: r2((Number(p.sell_price) || 0) / k),
        ...(Number(p.business_sell_price) > 0 ? { business_sell_price: r2(Number(p.business_sell_price) / k) } : {}),
        prices_include_vat: false,
      });
    }
    return Response.json({ success: true, action, restored: done.length });
  }

  const todo = products.filter((p: any) => !p.prices_include_vat);
  const changes = todo.map((p: any) => {
    const rate = productRate(p);
    const k = 1 + rate / 100;
    return { p, rate, cost: r2((Number(p.cost_price) || 0) * k), sell: r2((Number(p.sell_price) || 0) * k) };
  });
  const affected = changes.filter((c) => c.rate > 0 && ((Number(c.p.cost_price) || 0) > 0 || (Number(c.p.sell_price) || 0) > 0));

  if (action === 'apply') {
    for (const c of changes) {
      await P.update(c.p.id, {
        cost_price: c.cost, sell_price: c.sell, prices_include_vat: true,
        ...(Number(c.p.business_sell_price) > 0 ? { business_sell_price: r2(Number(c.p.business_sell_price) * (1 + c.rate / 100)) } : {}),
        pre_vat_cost_price: Number(c.p.cost_price) || 0, pre_vat_sell_price: Number(c.p.sell_price) || 0,
      });
    }
    return Response.json({ success: true, action, updated: changes.length, changed_price: affected.length });
  }

  return Response.json({
    success: true, action: 'check',
    total: products.length, already_done: products.length - todo.length,
    will_change: affected.length, unchanged: changes.length - affected.length,
    examples: affected.slice(0, 6).map((c) => ({
      name: c.p.name, rate: c.rate,
      cost_from: r2(c.p.cost_price), cost_to: c.cost, sell_from: r2(c.p.sell_price), sell_to: c.sell,
    })),
  });
});

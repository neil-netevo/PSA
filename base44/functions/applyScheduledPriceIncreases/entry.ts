import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Allow both scheduled (service role) and manual admin calls
    let user = null;
    try { user = await base44.auth.me(); } catch {}
    if (user && user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

    // Fetch all products — filter those with a pending price increase
    const products = await base44.asServiceRole.entities.Product.list();
    const due = products.filter(p => {
      const pi = p.custom_fields?.price_increase;
      return pi && !pi.applied && pi.effective_date && pi.new_sell_price && pi.effective_date <= today;
    });

    let applied = 0;
    for (const p of due) {
      const pi = p.custom_fields.price_increase;
      const newSell = parseFloat(pi.new_sell_price);
      const cost = p.cost_price || 0;
      const margin = cost > 0 && newSell > 0
        ? parseFloat(((newSell - cost) / newSell * 100).toFixed(2))
        : p.margin_percent || 0;

      await base44.asServiceRole.entities.Product.update(p.id, {
        sell_price: newSell,
        margin_percent: margin,
        custom_fields: {
          ...(p.custom_fields || {}),
          price_increase: {
            ...pi,
            applied: true,
            applied_at: new Date().toISOString(),
            previous_sell_price: p.sell_price,
          },
        },
      });
      applied++;
    }

    return Response.json({ success: true, checked: products.length, applied });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
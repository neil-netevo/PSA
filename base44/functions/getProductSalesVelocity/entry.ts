import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const now = new Date();
    const days30ago = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
    const days90ago = new Date(now - 90 * 24 * 60 * 60 * 1000).toISOString();

    // Fetch recent sales and invoices in parallel
    const [sales, invoices] = await Promise.all([
      base44.asServiceRole.entities.Sale.list('-created_date', 5000),
      base44.asServiceRole.entities.Invoice.list('-created_date', 5000),
    ]);

    // Map: product_id -> { qty30, qty90, revenue30, revenue90 }
    const stats = {};

    const addStat = (productId, qty, price, dateStr) => {
      if (!productId) return;
      if (!stats[productId]) stats[productId] = { qty30: 0, qty90: 0, revenue30: 0, revenue90: 0 };
      const isIn30 = dateStr >= days30ago;
      const isIn90 = dateStr >= days90ago;
      if (isIn90) {
        stats[productId].qty90 += qty;
        stats[productId].revenue90 += qty * price;
      }
      if (isIn30) {
        stats[productId].qty30 += qty;
        stats[productId].revenue30 += qty * price;
      }
    };

    // Process EPOS sales
    for (const sale of sales) {
      if (!sale.items || !Array.isArray(sale.items)) continue;
      const dateStr = sale.created_date || '';
      for (const item of sale.items) {
        const pid = item.product_id || item.id;
        const qty = Number(item.quantity || item.qty || 1);
        const price = Number(item.sell_price || item.unit_price || item.price || 0);
        addStat(pid, qty, price, dateStr);
      }
    }

    // Process invoice line items
    for (const inv of invoices) {
      if (!inv.items || !Array.isArray(inv.items)) continue;
      const dateStr = inv.invoice_date || inv.created_date || '';
      for (const item of inv.items) {
        const pid = item.product_id || item.id;
        if (!pid) continue;
        const qty = Number(item.quantity || item.qty || 1);
        const price = Number(item.unit_price || item.sell_price || item.price || 0);
        addStat(pid, qty, price, dateStr);
      }
    }

    return Response.json({ stats });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
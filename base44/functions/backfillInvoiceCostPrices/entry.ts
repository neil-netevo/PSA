import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const b44 = base44.asServiceRole;

    // Load all products into a lookup map
    const products = await b44.entities.Product.list('-created_date', 5000);
    await new Promise(r => setTimeout(r, 2000));
    const productsById = new Map(products.map(p => [p.id, p]));
    const productsByExactName = new Map(products.map(p => [p.name?.toLowerCase()?.trim(), p]));

    // Load all invoices
    const invoices = await b44.entities.Invoice.list('-invoice_date', 5000);
    await new Promise(r => setTimeout(r, 2000));

    let updatedCount = 0;
    let itemsUpdated = 0;
    let matchedByPid = 0;
    let matchedByName = 0;
    let noMatch = 0;
    const updates = [];

    for (const inv of invoices) {
      if (!inv.items || inv.items.length === 0) continue;
      let changed = false;
      const newItems = inv.items.map(item => {
        // Skip only if a positive cost price is already set (0 means "not entered")
        if (item.cost_price != null && item.cost_price > 0) return item;

        let costPrice = null;
        let productId = item.product_id || null;

        // Try by product_id first
        if (productId) {
          const prod = productsById.get(productId);
          if (prod && prod.cost_price != null) {
            costPrice = prod.cost_price;
            matchedByPid++;
          }
        }

        // Try by exact description/name match
        if (costPrice == null) {
          const desc = (item.description || item.name || '').toLowerCase().trim();
          if (desc) {
            const prod = productsByExactName.get(desc);
            if (prod && prod.cost_price != null) {
              costPrice = prod.cost_price;
              if (!productId) productId = prod.id;
              matchedByName++;
            }
          }
        }

        if (costPrice == null) {
          noMatch++;
          return item; // Leave unchanged — likely a service/labour item with zero cost
        }

        changed = true;
        itemsUpdated++;
        return { ...item, cost_price: costPrice, product_id: productId || item.product_id };
      });

      if (changed) {
        updatedCount++;
        updates.push({ id: inv.id, items: newItems });
        // Process one at a time with delay to avoid rate limits
        if (updates.length >= 5) {
          const batch = updates.splice(0);
          for (const u of batch) {
            await b44.entities.Invoice.update(u.id, { items: u.items });
            await new Promise(r => setTimeout(r, 1000));
          }
        }
      }
    }

    // Flush remaining
    for (const u of updates) {
      await b44.entities.Invoice.update(u.id, { items: u.items });
      await new Promise(r => setTimeout(r, 1000));
    }

    return Response.json({
      status: 'success',
      totalInvoices: invoices.length,
      invoicesUpdated: updatedCount,
      itemsUpdated,
      matchedByProductId: matchedByPid,
      matchedByName: matchedByName,
      noMatchLikelyService: noMatch,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
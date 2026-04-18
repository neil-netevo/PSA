import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();

    // Works for both Sale and Invoice entities
    const items = body?.data?.items || [];
    const today = new Date().toISOString().split('T')[0];

    // Collect unique product_ids from line items
    const productIds = [...new Set(
      items
        .map(item => item.product_id)
        .filter(id => id)
    )];

    if (productIds.length === 0) {
      return Response.json({ message: 'No product_ids found in items' });
    }

    // Update last_ordered_date on each product
    await Promise.all(
      productIds.map(id =>
        base44.asServiceRole.entities.Product.update(id, { last_ordered_date: today })
      )
    );

    return Response.json({ updated: productIds.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
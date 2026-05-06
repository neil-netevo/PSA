import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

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

    const body = await req.json().catch(() => ({}));
    const page = parseInt(body.page || 1);
    const base = `https://${subdomain}.syncromsp.com/api/v1`;

    // Fetch one page of Syncro products
    const url = `${base}/products?api_key=${apiKey}&page=${page}&per_page=100`;
    const resp = await fetch(url);
    if (!resp.ok) {
      return Response.json({ error: `Syncro API error: HTTP ${resp.status}` }, { status: 502 });
    }
    const data = await resp.json();
    const items = (data.products || []).filter(item => (item.upc_code || item.upc || '').trim());
    const totalPages = data.meta?.total_pages || 1;

    if (items.length === 0) {
      return Response.json({ success: true, updated: 0, skipped: 0, notFound: 0, page, totalPages, hasMore: page < totalPages });
    }

    // Fetch all local products once (needed for matching)
    const localProducts = await base44.asServiceRole.entities.Product.list(undefined, 5000);

    // Build lookup maps
    const byPartNumber = {};
    const byName = {};
    for (const p of localProducts) {
      if (p.sku) byPartNumber[p.sku.trim().toLowerCase()] = p;
      if (p.product_id) byPartNumber[p.product_id.trim().toLowerCase()] = p;
      if (p.name) byName[p.name.trim().toLowerCase()] = p;
    }

    let updated = 0;
    let skipped = 0;
    let notFound = 0;
    const errors = [];

    for (const item of items) {
      const upc = (item.upc_code || item.upc || '').trim();
      const partNumber = (item.part_number || '').trim().toLowerCase();
      const itemName = (item.name || '').trim().toLowerCase();

      // Match by part_number/SKU first, then by name
      let match = null;
      if (partNumber) match = byPartNumber[partNumber];
      if (!match && itemName) match = byName[itemName];

      if (!match) { notFound++; continue; }
      if (match.barcode === upc) { skipped++; continue; }

      try {
        await base44.asServiceRole.entities.Product.update(match.id, { barcode: upc });
        updated++;
        await sleep(300);
      } catch (e) {
        errors.push(`"${match.name}": ${e.message}`);
        await sleep(500);
      }
    }

    return Response.json({
      success: true,
      updated,
      skipped,
      notFound,
      page,
      totalPages,
      hasMore: page < totalPages,
      errors
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.message }, { status: 500 });
  }
});
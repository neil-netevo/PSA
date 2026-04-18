import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const NUM_FIELDS = ["cost_price", "sell_price", "discount_percent", "vat_rate", "stock_quantity", "min_stock_level", "reorder_at", "desired_stock_level"];
const BOOL_FIELDS = ["taxable", "maintain_stock", "is_active", "disabled", "can_be_asset", "can_be_rmm"];
const REQUIRED_NUM = ["sell_price"];

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { rows } = await req.json();
    if (!rows || !Array.isArray(rows)) return Response.json({ error: 'No rows provided' }, { status: 400 });

    // Fetch all existing products for matching
    const existing = await base44.asServiceRole.entities.Product.list(undefined, 5000);

    const toCreate = [];
    const toUpdate = [];

    for (const row of rows) {
      // Parse numeric fields
      NUM_FIELDS.forEach(f => {
        if (row[f] === "" || row[f] === undefined || row[f] === null) {
          if (REQUIRED_NUM.includes(f)) row[f] = 0; else delete row[f];
        } else {
          const n = parseFloat(row[f]);
          if (isNaN(n)) { if (REQUIRED_NUM.includes(f)) row[f] = 0; else delete row[f]; }
          else row[f] = n;
        }
      });
      BOOL_FIELDS.forEach(f => { if (row[f] !== undefined) row[f] = row[f] === "true" || row[f] === "1" || row[f] === true; });

      const match = existing.find(p =>
        (row.sku && p.sku && row.sku === p.sku) ||
        (row.barcode && p.barcode && row.barcode === p.barcode) ||
        (row.name && p.name && row.name.toLowerCase() === p.name.toLowerCase())
      );
      if (match) toUpdate.push({ id: match.id, data: row });
      else toCreate.push(row);
    }

    const errors = [];
    let updated = 0;
    let created = 0;

    // Process updates in batches of 5 with delay
    const BATCH = 5;
    const delay = ms => new Promise(r => setTimeout(r, ms));

    for (let i = 0; i < toUpdate.length; i += BATCH) {
      const batch = toUpdate.slice(i, i + BATCH);
      await Promise.all(batch.map(({ id, data }) =>
        base44.asServiceRole.entities.Product.update(id, data)
          .then(() => updated++)
          .catch(err => errors.push(`UPDATE "${data.name || id}": ${err.message || err}`))
      ));
      await delay(200);
    }

    for (let i = 0; i < toCreate.length; i += BATCH) {
      const batch = toCreate.slice(i, i + BATCH);
      await Promise.all(batch.map(data =>
        base44.asServiceRole.entities.Product.create(data)
          .then(() => created++)
          .catch(err => errors.push(`CREATE "${data.name || '?'}": ${err.message || err}`))
      ));
      await delay(200);
    }

    return Response.json({ success: true, created, updated, errors });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
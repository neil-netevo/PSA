import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const sr = base44.asServiceRole;
    const settings = await sr.entities.AppSetting.filter({ key: 'parts_order_counter' });
    let currentNum = 0;

    if (settings.length > 0) {
      currentNum = parseInt(settings[0].value) || 12100;
      await sr.entities.AppSetting.update(settings[0].id, { value: String(currentNum + 1) });
    } else {
      // Bootstrap: find highest existing parts order number, floor at 12100
      const partsOrders = await sr.entities.PartsOrder.list('-created_date', 500);
      const numbers = partsOrders
        .map(po => { const m = po.order_number?.match(/\d+$/); return m ? parseInt(m[0]) : 0; })
        .filter(n => n > 0);
      const maxExisting = numbers.length > 0 ? Math.max(...numbers) : 0;
      currentNum = Math.max(maxExisting, 12100);
      await sr.entities.AppSetting.create({ key: 'parts_order_counter', value: String(currentNum + 1), category: 'parts_ordering' });
    }

    const order_number = `PO${String(currentNum).padStart(5, "0")}`;
    return Response.json({ order_number });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
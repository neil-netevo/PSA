import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const sr = base44.asServiceRole;

    const settings = await sr.entities.AppSetting.filter({ key: 'receipt_counter' });
    let currentNum = 0;

    if (settings.length > 0) {
      currentNum = parseInt(settings[0].value) || 0;
      await sr.entities.AppSetting.update(settings[0].id, { value: String(currentNum + 1) });
    } else {
      // Bootstrap from existing sales
      const sales = await sr.entities.Sale.list();
      const numbers = sales
        .map(s => { const m = s.sale_number?.match(/\d+$/); return m ? parseInt(m[0]) : 0; })
        .filter(n => n > 0);
      currentNum = numbers.length > 0 ? Math.max(...numbers) : 0;
      await sr.entities.AppSetting.create({ key: 'receipt_counter', value: String(currentNum + 1), category: 'epos' });
    }

    const sale_number = `EPOS${String(currentNum + 1).padStart(6, '0')}`;
    return Response.json({ sale_number });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
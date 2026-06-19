import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const sr = base44.asServiceRole;

    // Read prefix and padding settings
    const [prefixSettings, paddingSettings, counterSettings] = await Promise.all([
      sr.entities.AppSetting.filter({ key: 'invoice_number_prefix' }),
      sr.entities.AppSetting.filter({ key: 'invoice_number_padding' }),
      sr.entities.AppSetting.filter({ key: 'invoice_counter' }),
    ]);
    const prefix = prefixSettings[0]?.value ?? 'INV';
    const padding = parseInt(paddingSettings[0]?.value) || 3;

    let currentNum = 0;
    if (counterSettings.length > 0) {
      currentNum = parseInt(counterSettings[0].value) || 0;
      await sr.entities.AppSetting.update(counterSettings[0].id, { value: String(currentNum + 1) });
    } else {
      // Bootstrap: find the highest existing invoice number so we don't reuse one
      const invoices = await sr.entities.Invoice.list('-created_date', 500);
      const numbers = invoices
        .map(inv => { const m = inv.invoice_number?.match(/\d+$/); return m ? parseInt(m[0]) : 0; })
        .filter(n => n > 0);
      currentNum = numbers.length > 0 ? Math.max(...numbers) : 0;
      await sr.entities.AppSetting.create({ key: 'invoice_counter', value: String(currentNum + 1), category: 'invoicing' });
    }

    const nextNum = currentNum + 1;
    const invoice_number = `${prefix}${String(nextNum).padStart(padding, '0')}`;
    return Response.json({ invoice_number });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
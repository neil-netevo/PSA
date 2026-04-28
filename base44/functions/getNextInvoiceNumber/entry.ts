import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    // Use service role to read/write the counter atomically
    const sr = base44.asServiceRole;

    // Find the counter setting
    const settings = await sr.entities.AppSetting.filter({ key: 'invoice_counter' });
    let currentNum = 0;

    if (settings.length > 0) {
      currentNum = parseInt(settings[0].value) || 0;
      // Increment and save
      await sr.entities.AppSetting.update(settings[0].id, { value: String(currentNum + 1) });
    } else {
      // Bootstrap: find the highest existing invoice number so we don't reuse one
      const invoices = await sr.entities.Invoice.list();
      const numbers = invoices
        .map(inv => { const m = inv.invoice_number?.match(/\d+$/); return m ? parseInt(m[0]) : 0; })
        .filter(n => n > 0);
      currentNum = numbers.length > 0 ? Math.max(...numbers) : 0;
      // Create the counter set to next value
      await sr.entities.AppSetting.create({ key: 'invoice_counter', value: String(currentNum + 1), category: 'invoicing' });
    }

    const nextNum = currentNum + 1;
    const invoice_number = `INV${String(nextNum).padStart(3, '0')}`;
    return Response.json({ invoice_number });

  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
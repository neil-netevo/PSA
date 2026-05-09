import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const sr = base44.asServiceRole;
    const settings = await sr.entities.AppSetting.filter({ key: 'ticket_counter' });
    let currentNum = 0;

    if (settings.length > 0) {
      currentNum = parseInt(settings[0].value) || 24000;
      await sr.entities.AppSetting.update(settings[0].id, { value: String(currentNum + 1) });
    } else {
      // Bootstrap: find highest existing ticket number, floor at 24000
      const tickets = await sr.entities.Ticket.list('-created_date', 500);
      const numbers = tickets
        .map(t => { const m = t.ticket_number?.match(/\d+$/); return m ? parseInt(m[0]) : 0; })
        .filter(n => n > 0);
      const maxExisting = numbers.length > 0 ? Math.max(...numbers) : 0;
      currentNum = Math.max(maxExisting, 24000);
      await sr.entities.AppSetting.create({ key: 'ticket_counter', value: String(currentNum + 1), category: 'ticketing' });
    }

    const ticket_number = String(currentNum + 1);
    return Response.json({ ticket_number });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
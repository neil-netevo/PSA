import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    // Process in a small batch to avoid timeout — call repeatedly until done
    const BATCH = 15;
    const clients = await base44.asServiceRole.entities.Client.list('company_name', 5000);
    const toUpdate = clients.filter((c) => !c.client_category).slice(0, BATCH);

    let updated = 0;
    for (const c of toUpdate) {
      const fullName = [c.first_name, c.last_name].filter(Boolean).join(' ').trim().toLowerCase();
      const companyName = (c.company_name || '').trim().toLowerCase();
      const isJustPersonName = fullName && companyName === fullName;
      const hasBusinessName = c.company_name && !isJustPersonName;
      const category = hasBusinessName ? 'Business' : 'Domestic';
      await base44.asServiceRole.entities.Client.update(c.id, { client_category: category });
      updated++;
      await new Promise((r) => setTimeout(r, 500));
    }

    const remaining = clients.filter((c) => !c.client_category).length - updated;
    return Response.json({ total: clients.length, updated, remaining });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
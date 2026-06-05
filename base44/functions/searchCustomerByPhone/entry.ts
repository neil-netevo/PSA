import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { phone, name } = await req.json();

    if (!phone && !name) return Response.json({ clients: [] });

    const allClients = await base44.asServiceRole.entities.Client.list('-created_date', 1000);
    let matches = [];

    if (phone && phone.length >= 5) {
      const normalized = phone.replace(/[\s\-\(\)]/g, '');
      matches = allClients.filter(c => {
        const p = (c.phone || '').replace(/[\s\-\(\)]/g, '');
        const m = (c.mobile || '').replace(/[\s\-\(\)]/g, '');
        const h = (c.home_phone || '').replace(/[\s\-\(\)]/g, '');
        return p.includes(normalized) || m.includes(normalized) || h.includes(normalized) ||
          normalized.includes(p.slice(-6)) || normalized.includes(m.slice(-6));
      });
    } else if (name && name.length >= 2) {
      const lower = name.toLowerCase();
      matches = allClients.filter(c => {
        const cn = (c.company_name || '').toLowerCase();
        const fn = `${c.first_name || ''} ${c.last_name || ''}`.toLowerCase();
        return cn.includes(lower) || fn.includes(lower);
      });
    }

    return Response.json({
      clients: matches.slice(0, 8).map(c => ({
        id: c.id,
        company_name: c.company_name,
        first_name: c.first_name,
        last_name: c.last_name,
        phone: c.phone,
        mobile: c.mobile,
        email: c.email,
        address_line1: c.address_line1,
        city: c.city,
        postcode: c.postcode,
      }))
    });
  } catch (error) {
    return Response.json({ error: error.message, clients: [] }, { status: 500 });
  }
});
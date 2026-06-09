import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { phone, name } = await req.json();

    if (!phone && !name) return Response.json({ clients: [] });

    // Use service role to bypass RLS — this function is called from the kiosk booking form
    // where the user may be a staff member with limited role, not necessarily admin
    let allClients = [];
    try {
      allClients = await base44.asServiceRole.entities.Client.list('-created_date', 2000);
    } catch (e) {
      // Fallback: try user-scoped call
      allClients = await base44.entities.Client.list('-created_date', 2000);
    }

    const matches = new Map();

    // Phone search
    if (phone && phone.replace(/[\s\-\(\)\+]/g, '').length >= 4) {
      const normalized = phone.replace(/[\s\-\(\)\+]/g, '');
      allClients.forEach(c => {
        const p = (c.phone || '').replace(/[\s\-\(\)\+]/g, '');
        const m = (c.mobile || '').replace(/[\s\-\(\)\+]/g, '');
        const h = (c.home_phone || '').replace(/[\s\-\(\)\+]/g, '');
        if (p.includes(normalized) || m.includes(normalized) || h.includes(normalized) ||
          normalized.includes(p.slice(-6)) || normalized.includes(m.slice(-6))) {
          matches.set(c.id, c);
        }
      });
    }

    // Name search — always run if name is provided
    if (name && name.trim().length >= 2) {
      const lower = name.trim().toLowerCase();
      allClients.forEach(c => {
        const cn = (c.company_name || '').toLowerCase();
        const fn = `${c.first_name || ''} ${c.last_name || ''}`.toLowerCase().trim();
        const email = (c.email || '').toLowerCase();
        if (cn.includes(lower) || fn.includes(lower) || email.includes(lower)) {
          matches.set(c.id, c);
        }
      });
    }

    return Response.json({
      clients: Array.from(matches.values()).slice(0, 10).map(c => ({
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
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'manager', 'technician', 'billing', 'sales'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { phone, name } = await req.json();

    if (!phone && !name) return Response.json({ clients: [] });

    // Paginate through ALL clients to ensure nothing is missed
    let allClients = [];
    let skip = 0;
    const pageSize = 500;
    while (true) {
      let page = [];
      try {
        page = await base44.asServiceRole.entities.Client.list('-created_date', pageSize, skip);
      } catch {
        page = await base44.entities.Client.list('-created_date', pageSize, skip);
      }
      allClients = allClients.concat(page);
      if (page.length < pageSize) break;
      skip += pageSize;
    }

    const matches = new Map();

    // Phone search
    if (phone && phone.replace(/[\s\-\(\)\+]/g, '').length >= 4) {
      const normalized = phone.replace(/[\s\-\(\)\+]/g, '');
      allClients.forEach(c => {
        const p = (c.phone || '').replace(/[\s\-\(\)\+]/g, '');
        const m = (c.mobile || '').replace(/[\s\-\(\)\+]/g, '');
        const h = (c.home_phone || '').replace(/[\s\-\(\)\+]/g, '');
        // Guard the last-6-digits check: "".slice(-6) is "" and would match every client
        if (p.includes(normalized) || m.includes(normalized) || h.includes(normalized) ||
          (p.length >= 6 && normalized.includes(p.slice(-6))) || (m.length >= 6 && normalized.includes(m.slice(-6)))) {
          matches.set(c.id, c);
        }
      });
    }

    // Name search — split into words so "Peter Abel" matches first_name="Peter" last_name="Abel"
    if (name && name.trim().length >= 2) {
      const lower = name.trim().toLowerCase();
      const words = lower.split(/\s+/).filter(w => w.length >= 2);
      allClients.forEach(c => {
        const cn = (c.company_name || '').toLowerCase();
        const fn = (c.first_name || '').toLowerCase();
        const ln = (c.last_name || '').toLowerCase();
        const fullName = `${fn} ${ln}`.trim();
        const email = (c.email || '').toLowerCase();

        // Full string match
        if (cn.includes(lower) || fullName.includes(lower) || email.includes(lower)) {
          matches.set(c.id, c);
          return;
        }
        // All words match somewhere in the record (handles "Peter Abel" split across first/last)
        if (words.length > 1) {
          const allFields = `${cn} ${fn} ${ln} ${email}`;
          if (words.every(w => allFields.includes(w))) {
            matches.set(c.id, c);
          }
        }
      });
    }

    return Response.json({
      clients: Array.from(matches.values()).slice(0, 15).map(c => ({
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
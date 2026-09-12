import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!['admin', 'manager', 'technician'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { client_id } = await req.json();

    if (!client_id) {
      return Response.json({ error: 'Missing client_id' }, { status: 400 });
    }

    const clients = await base44.asServiceRole.entities.Client.filter({ id: client_id });
    const found = clients[0];

    if (!found) {
      return Response.json({ error: 'Client not found' }, { status: 404 });
    }

    return Response.json({
      id: found.id,
      company_name: found.company_name,
      email: found.email,
      phone: found.phone,
      tax_rate: found.tax_rate || 20
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
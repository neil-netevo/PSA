import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const body = await req.json().catch(() => ({}));
  const { action, pin, email } = body;

  try {
    if (action === 'verify_pin') {
      // Look up client by email
      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      if (!clients || clients.length === 0) {
        return Response.json({ success: false, error: 'No client account found for this email.' });
      }
      const client = clients[0];

      // Check portal_pin stored in custom_fields
      const storedPin = client.custom_fields?.portal_pin;
      if (!storedPin) {
        return Response.json({ success: false, error: 'No portal PIN configured for this account. Please contact support.' });
      }

      if (String(storedPin).trim() !== String(pin).trim()) {
        return Response.json({ success: false, error: 'Incorrect PIN. Please try again.' });
      }

      // PIN correct — return client id so frontend can load data
      return Response.json({ success: true, client_id: client.id, client_name: client.company_name });
    }

    if (action === 'get_portal_data') {
      // Must be authenticated app user — verify PIN again via client_id
      const user = await base44.auth.me();
      if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

      const { client_id } = body;
      if (!client_id) return Response.json({ error: 'Missing client_id' }, { status: 400 });

      // Re-verify this client belongs to the user's email
      const clients = await base44.asServiceRole.entities.Client.filter({ email: user.email });
      const client = clients.find(c => c.id === client_id);
      if (!client) return Response.json({ error: 'Forbidden' }, { status: 403 });

      const [invoices, tickets, assets] = await Promise.all([
        base44.asServiceRole.entities.Invoice.filter({ client_id }),
        base44.asServiceRole.entities.Ticket.filter({ client_id }),
        base44.asServiceRole.entities.Asset.filter({ client_id }),
      ]);

      return Response.json({
        success: true,
        invoices: invoices.filter(i => i.status !== 'Draft'),
        tickets,
        assets,
        client,
      });
    }

    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('[clientPortalAuth]', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});
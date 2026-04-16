import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quoteId, pin } = await req.json();

    if (!quoteId || !pin) {
      return Response.json({ error: 'quoteId and pin required' }, { status: 400 });
    }

    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
    const quote = quotes[0];

    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });
    if (quote.pin !== pin) return Response.json({ error: 'Incorrect PIN' }, { status: 403 });

    // Fetch client data
    let client = null;
    if (quote.client_id) {
      const clients = await base44.asServiceRole.entities.Client.filter({ id: quote.client_id });
      client = clients[0] || null;
    }

    if (quote.status === 'sent') {
      await base44.asServiceRole.entities.Quote.update(quoteId, {
        status: 'viewed',
        viewed_at: new Date().toISOString(),
      });
      quote.status = 'viewed';
    }

    return Response.json({ quote, client });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
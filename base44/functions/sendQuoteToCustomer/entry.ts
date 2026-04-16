import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { quoteId } = await req.json();
    if (!quoteId) return Response.json({ error: 'quoteId required' }, { status: 400 });

    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
    const quote = quotes[0];
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });
    if (!quote.contact_email) return Response.json({ error: 'No customer email on this quote.' }, { status: 400 });

    const origin = req.headers.get('origin') || 'https://app.clickitgroup.co.uk';
    const viewUrl = `${origin}/view-quote/${quoteId}`;

    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: `Click IT Group <${Deno.env.get('RESEND_FROM_EMAIL') || 'sales@email.clickitservice.co.uk'}>`,
        to: [quote.contact_email],
        subject: `Your Quotation is Ready – ${quote.quote_number}`,
        text: `Dear ${quote.contact_name || 'Valued Customer'},

We are pleased to share your quotation from Click IT Group.

Quote Reference: ${quote.quote_number}
Company: ${quote.company_name}
${quote.valid_until ? `Valid Until: ${new Date(quote.valid_until).toLocaleDateString('en-GB')}` : ''}

View and approve your quotation online:
${viewUrl}

Your Access PIN: ${quote.pin}

If you have any questions, please don't hesitate to get in touch.

Kind regards,
The Click IT Group Team`.trim(),
      }),
    });

    if (!emailRes.ok) {
      const err = await emailRes.json();
      throw new Error(err.message || 'Failed to send email');
    }

    await base44.asServiceRole.entities.Quote.update(quoteId, { status: 'sent' });
    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
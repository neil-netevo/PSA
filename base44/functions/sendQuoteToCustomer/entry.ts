import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { checkQuietHours } from '../../shared/quietHours.ts';
import { companyFor, companyLine } from '../../shared/company.ts';
import { publicBase } from '../../shared/campaign.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'manager', 'technician', 'sales'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { quoteId, extraEmails, _skip_quiet_hours } = await req.json();
    if (!quoteId) return Response.json({ error: 'quoteId required' }, { status: 400 });

    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
    const quote = quotes[0];
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });
    if (!quote.client_id) return Response.json({ error: 'No client linked to this quote.' }, { status: 400 });

    const clients = await base44.asServiceRole.entities.Client.filter({ id: quote.client_id });
    const client = clients[0];
    if (!client) return Response.json({ error: 'Client not found.' }, { status: 404 });

    const primaryEmail = client.quote_contact_email || client.email;
    if (!primaryEmail) return Response.json({ error: 'No customer email on the client record.' }, { status: 400 });

    // Quiet hours check — queue if outside working hours
    const qh = await checkQuietHours(base44.asServiceRole, 'email', 'sendQuoteToCustomer', { quoteId, extraEmails }, user?.email, _skip_quiet_hours);
    if (qh.queued) return Response.json({ success: true, queued: true, send_after: qh.send_after });
    // Merge primary email with any extra emails, deduplicating
    const toEmails = [...new Set([primaryEmail, ...(Array.isArray(extraEmails) ? extraEmails : [])])].filter(Boolean);

    const contactName = client.quote_contact_name || [client.first_name, client.last_name].filter(Boolean).join(' ') || client.company_name || 'Valued Customer';
    const companyName = client.company_name || [client.first_name, client.last_name].filter(Boolean).join(' ') || 'N/A';
    const clientRef = client.client_ref ? `Client Ref: ${client.client_ref}` : '';

    const co = await companyFor(base44, quote);
    // Customers can't reach the LAN address, so prefer the public one once it's set.
    // The customer's link must use the public portal: the staff host is behind Cloudflare Access.
    const origin = publicBase() || (req.headers.get('origin') || '').replace(/\/$/, '');
    const viewUrl = `${origin}/view-quote/${quoteId}`;

    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: `${co.company_trading_name} <${Deno.env.get('RESEND_FROM_EMAIL')}>`,
        to: toEmails,
        subject: `Your Quotation is Ready – ${quote.quote_number}`,
        text: `Dear ${contactName},

We are pleased to share your quotation from ${co.company_trading_name}.

Quote Reference: ${quote.quote_number}
Client: ${companyName}${clientRef ? `\n${clientRef}` : ''}
${quote.valid_until ? `Valid Until: ${new Date(quote.valid_until).toLocaleDateString('en-GB')}` : ''}

View and approve your quotation online:
${viewUrl}

Your Access PIN: ${quote.pin}

If you have any questions, please don't hesitate to get in touch.

Kind regards,
The ${co.company_trading_name} Team
${[co.company_phone, co.company_sales_email].filter(Boolean).join(' · ')}`.trim(),
      }),
    });

    if (!emailRes.ok) {
      const err = await emailRes.json();
      throw new Error(err.message || 'Failed to send email');
    }

    await base44.asServiceRole.entities.Quote.update(quoteId, { status: 'sent' });
    return Response.json({ success: true, sentTo: toEmails.join(', ') });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
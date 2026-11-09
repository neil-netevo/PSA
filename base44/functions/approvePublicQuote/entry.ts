import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { vatFor } from '../../shared/vat.ts';
import { companyFor, companyLine } from '../../shared/company.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quoteId, pin, approvedSections, approvedItems, sectionNotes, approvalName, signatureData, selectedOptionId } = await req.json();

    if (!quoteId || !pin) return Response.json({ error: 'quoteId and pin required' }, { status: 400 });

    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
    const quote = quotes[0];
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });
    if (quote.pin !== pin) return Response.json({ error: 'Incorrect PIN' }, { status: 403 });
    const vat = await vatFor(base44, quote);

    // Fetch client for notification email and company name
    let client = null;
    if (quote.client_id) {
      const clients = await base44.asServiceRole.entities.Client.filter({ id: quote.client_id });
      client = clients[0] || null;
    }
    const companyName = client?.company_name || [client?.first_name, client?.last_name].filter(Boolean).join(' ') || quote.quote_number;
    const notificationEmail = client?.quote_notification_email;

    // Upload signature if it's base64
    let signatureUrl = signatureData;
    if (signatureData && signatureData.startsWith('data:')) {
      const base64 = signatureData.replace(/^data:image\/\w+;base64,/, '');
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'image/png' });
      const result = await base44.asServiceRole.integrations.Core.UploadFile({ file: blob });
      signatureUrl = result.file_url;
    }

    await base44.asServiceRole.entities.Quote.update(quoteId, {
      status: 'approved',
      approved_sections: approvedSections,
      approved_items: approvedItems,
      section_approval_notes: sectionNotes,
      approved_at: new Date().toISOString(),
      approved_by_name: approvalName,
      signature_data: signatureUrl,
      selected_option_id: selectedOptionId || null,
    });

    // Send notification email if configured on the client
    if (notificationEmail) {
      const co = await companyFor(base44, quote);
      const approvedList = (quote.sections || []).filter(s => (approvedSections || []).includes(s.id));
      const declinedList = (quote.sections || []).filter(s => !(approvedSections || []).includes(s.id));

      const body = `Hello,

A quotation has been approved.

Quote: ${quote.quote_number}
Customer: ${companyName}
Approved by: ${approvalName}
Date: ${new Date().toLocaleDateString('en-GB')}

APPROVED:
${approvedList.map(s => `  ✅ ${s.title} — £${(vat.on ? Number(s.section_total_inc_vat || (s.section_total || 0) * (1 + vat.rate / 100)) : Number(s.section_total || 0)).toFixed(2)}${vat.on ? ' inc. VAT' : ''}`).join('\n')}
${declinedList.length > 0 ? `\nNOT APPROVED:\n${declinedList.map(s => `  ❌ ${s.title}`).join('\n')}` : ''}

Best regards,
${co.company_trading_name} Quote System`.trim();

      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: `${co.company_trading_name} <${Deno.env.get('RESEND_FROM_EMAIL')}>`,
          to: [notificationEmail],
          subject: `✅ Quote Approved: ${companyName} - ${quote.quote_number}`,
          text: body,
        }),
      });
    }

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
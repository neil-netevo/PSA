import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

function replacePlaceholders(text, vars) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] || '');
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { to, subject, body, from_name = 'ClickIT Services', pdf_url, invoice_id, client_id } = await req.json();
    if (!to || !subject || !body) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Build variable map for placeholder replacement
    let vars = {};
    if (invoice_id) {
      const invoices = await base44.asServiceRole.entities.Invoice.filter({ id: invoice_id });
      const invoice = invoices[0];
      if (invoice) {
        vars.invoice_number = invoice.invoice_number || invoice.id?.slice(0, 6) || '';
        vars.invoice_total = invoice.total ? `£${invoice.total.toFixed(2)}` : '';
        vars.invoice_due_date = invoice.due_date ? new Date(invoice.due_date).toLocaleDateString('en-GB') : '';
        vars.amount_outstanding = invoice.total && invoice.amount_paid != null
          ? `£${(invoice.total - invoice.amount_paid).toFixed(2)}` : '';
      }
    }
    if (client_id) {
      const clients = await base44.asServiceRole.entities.Client.filter({ id: client_id });
      const client = clients[0];
      if (client) {
        vars.client_name = client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim();
        vars.client_first_name = client.first_name || vars.client_name;
        vars.client_last_name = client.last_name || '';
        vars.client_phone = client.phone || client.mobile || '';
        vars.client_email = client.email || '';
        vars.company_name = 'ClickIT Services';
      }
    }

    let finalSubject = replacePlaceholders(subject, vars);
    const finalBody = replacePlaceholders(body, vars);

    // Ensure the invoice number appears in the subject line
    if (vars.invoice_number && !finalSubject.includes(vars.invoice_number)) {
      finalSubject = `[Invoice #${vars.invoice_number}] ${finalSubject}`;
    }

    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL');
    const apiKey = Deno.env.get('RESEND_API_KEY');

    const emailPayload = {
      from: `${from_name} <${fromEmail}>`,
      to,
      subject: finalSubject,
      text: finalBody,
    };

    // Add attachment if PDF URL provided
    if (pdf_url) {
      const pdfResponse = await fetch(pdf_url);
      const pdfBuffer = await pdfResponse.arrayBuffer();
      const pdfBytes = new Uint8Array(pdfBuffer);
      let base64Pdf = '';
      for (let i = 0; i < pdfBytes.length; i++) {
        base64Pdf += String.fromCharCode(pdfBytes[i]);
      }
      base64Pdf = btoa(base64Pdf);
      emailPayload.attachments = [{
        filename: 'invoice.pdf',
        content: base64Pdf,
      }];
    }

    const result = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(emailPayload),
    });

    const data = await result.json();
    if (!result.ok) {
      return Response.json({ error: data.message || 'Failed to send email' }, { status: 500 });
    }

    return Response.json({ success: true, id: data.id });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
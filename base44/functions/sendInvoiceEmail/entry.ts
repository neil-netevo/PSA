import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { encodeBase64 } from 'https://deno.land/std@0.208.0/encoding/base64.ts';

function replacePlaceholders(text, vars) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] || '');
}

async function buildInvoicePdfBase64(inv, client, company = {}) {
  const { jsPDF } = await import('npm:jspdf@2.5.1');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = 210;
  let y = 20;

  const companyName = company.company_name || 'ClickIT Group Ltd';
  const companyAddress = (company.company_address || '11 Brook Square\nRugeley\nStaffs WS15 2DU').replace(/\n/g, ', ');
  const regLine = [
    company.company_reg_number ? `REG No. ${company.company_reg_number}` : '',
    company.company_vat_number ? `VAT No. ${company.company_vat_number}` : '',
  ].filter(Boolean).join(' | ');

  doc.setFontSize(22).setFont(undefined, 'bold').setTextColor(30, 64, 175);
  doc.text('INVOICE', pageW - 20, y, { align: 'right' });
  doc.setFontSize(14).setTextColor(0, 0, 0);
  doc.text(`#${inv.invoice_number || ''}`, pageW - 20, y + 8, { align: 'right' });

  doc.setFontSize(10).setFont(undefined, 'normal');
  doc.text(companyName, 20, y);
  doc.text(companyAddress, 20, y + 5);
  if (regLine) doc.text(regLine, 20, y + 10);

  y += 22;
  doc.setDrawColor(50, 50, 50).setLineWidth(0.5).line(20, y, pageW - 20, y);
  y += 6;

  doc.setFont(undefined, 'bold').setFontSize(10).text('Bill To:', 20, y);
  doc.setFont(undefined, 'normal');
  doc.text(client?.company_name || client?.first_name || 'Customer', 20, y + 5);
  if (client?.address_line1) doc.text(client.address_line1, 20, y + 10);
  const cityLine = [client?.city, client?.postcode].filter(Boolean).join(' ');
  if (cityLine) doc.text(cityLine, 20, y + 15);

  doc.setFont(undefined, 'bold').text('Invoice Date:', pageW - 60, y);
  doc.setFont(undefined, 'normal').text(inv.invoice_date || '', pageW - 20, y, { align: 'right' });
  doc.setFont(undefined, 'bold').text('Due Date:', pageW - 60, y + 5);
  doc.setFont(undefined, 'normal').text(inv.due_date || '', pageW - 20, y + 5, { align: 'right' });
  if (inv.payment_terms) {
    doc.setFont(undefined, 'bold').text('Terms:', pageW - 60, y + 10);
    doc.setFont(undefined, 'normal').text(inv.payment_terms, pageW - 20, y + 10, { align: 'right' });
  }

  y += 26;
  doc.setFillColor(245, 245, 245).rect(20, y, pageW - 40, 7, 'F');
  doc.setFont(undefined, 'bold').setFontSize(9);
  doc.text('Description', 22, y + 5);
  doc.text('Qty', 130, y + 5, { align: 'right' });
  doc.text('Unit Price', 155, y + 5, { align: 'right' });
  doc.text('VAT%', 172, y + 5, { align: 'right' });
  doc.text('Total', pageW - 22, y + 5, { align: 'right' });
  y += 9;

  doc.setFont(undefined, 'normal');
  for (const item of (inv.items || [])) {
    const lineTotal = (item.price || 0) * (item.qty || 1);
    doc.text(String(item.description || item.name || ''), 22, y + 4);
    doc.text(String(item.qty || 1), 130, y + 4, { align: 'right' });
    doc.text(`£${(item.price || 0).toFixed(2)}`, 155, y + 4, { align: 'right' });
    doc.text(`${item.vat_rate ?? 20}%`, 172, y + 4, { align: 'right' });
    doc.text(`£${lineTotal.toFixed(2)}`, pageW - 22, y + 4, { align: 'right' });
    doc.setDrawColor(220, 220, 220).line(20, y + 6, pageW - 20, y + 6);
    y += 8;
    if (y > 240) { doc.addPage(); y = 20; }
  }

  y += 4;
  const totalsX = 145;
  doc.setFont(undefined, 'normal').text('Subtotal:', totalsX, y);
  doc.text(`£${(inv.subtotal || 0).toFixed(2)}`, pageW - 22, y, { align: 'right' });
  y += 6;
  doc.text('VAT:', totalsX, y);
  doc.text(`£${(inv.vat_amount || 0).toFixed(2)}`, pageW - 22, y, { align: 'right' });
  y += 2;
  doc.setDrawColor(50, 50, 50).line(totalsX, y, pageW - 20, y);
  y += 5;
  doc.setFont(undefined, 'bold').text('Total:', totalsX, y);
  doc.text(`£${(inv.total || 0).toFixed(2)}`, pageW - 22, y, { align: 'right' });

  if (inv.notes) {
    y += 12;
    doc.setFont(undefined, 'bold').setFontSize(9).text('Notes:', 20, y);
    doc.setFont(undefined, 'normal').text(inv.notes, 20, y + 5);
  }

  y = 260;
  doc.setDrawColor(50, 50, 50).line(20, y, pageW - 20, y);
  y += 5;
  const bankParts = [
    company.bank_name ? `Bank: ${company.bank_name}` : '',
    company.bank_account_name ? `Account: ${company.bank_account_name}` : '',
    company.bank_account_number ? `Acc No: ${company.bank_account_number}` : '',
    company.bank_sort_code ? `Sort: ${company.bank_sort_code}` : '',
  ].filter(Boolean).join(' | ') || 'Bank: Barclays | Account: Click IT Group Ltd | Acc No: 23904121 | Sort: 20-84-13';
  const queriesText = company.invoice_queries_text || `Queries: ${company.company_email || 'contact@clickitgroup.co.uk'} | All goods remain property of ${companyName} until paid in full`;
  doc.setFontSize(8).setFont(undefined, 'bold').text('PAYMENT DETAILS:', 20, y);
  doc.setFont(undefined, 'normal');
  doc.text(bankParts, 20, y + 4);
  doc.text(queriesText.split('\n')[0], 20, y + 8);

  const pdfArrayBuffer = doc.output('arraybuffer');
  return encodeBase64(new Uint8Array(pdfArrayBuffer));
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { to, subject, body, from_name, invoice_id, client_id, pdf_url } = await req.json();
    if (!to || !subject || !body) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Load company settings
    const companySettings = await base44.asServiceRole.entities.AppSetting.filter({ category: 'company' }).catch(() => []);
    const company = {};
    companySettings.forEach(s => { company[s.key] = s.value; });
    const companyName = from_name || company.company_name || 'ClickIT Services';

    // Build variable map
    let vars = {};
    let invoice = null;
    let client = null;

    if (invoice_id) {
      const invoices = await base44.asServiceRole.entities.Invoice.filter({ id: invoice_id });
      invoice = invoices[0] || null;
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
      client = clients[0] || null;
      if (client) {
        vars.client_name = client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim();
        vars.client_first_name = client.first_name || vars.client_name;
        vars.client_last_name = client.last_name || '';
        vars.client_phone = client.phone || client.mobile || '';
        vars.client_email = client.email || '';
        vars.company_name = companyName;
      }
    }

    let finalSubject = replacePlaceholders(subject, vars);
    const finalBody = replacePlaceholders(body, vars);

    if (vars.invoice_number && !finalSubject.includes(vars.invoice_number)) {
      finalSubject = `[Invoice #${vars.invoice_number}] ${finalSubject}`;
    }

    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL');
    const apiKey = Deno.env.get('RESEND_API_KEY');

    const emailPayload = {
      from: `${companyName} <${fromEmail}>`,
      to,
      subject: finalSubject,
      html: finalBody.replace(/\n/g, '<br>'),
    };

    // Attach PDF: use uploaded pdf_url if available, otherwise generate inline from invoice data
    if (pdf_url) {
      try {
        const pdfRes = await fetch(pdf_url, { signal: AbortSignal.timeout(15000) });
        if (pdfRes.ok) {
          const pdfBuf = await pdfRes.arrayBuffer();
          const pdfBase64 = encodeBase64(new Uint8Array(pdfBuf));
          emailPayload.attachments = [{
            filename: `invoice-${vars.invoice_number || invoice_id || 'doc'}.pdf`,
            content: pdfBase64,
          }];
        }
      } catch (fetchErr) {
        console.error('Failed to fetch pdf_url, falling back to inline generation:', fetchErr.message);
      }
    }
    if (!emailPayload.attachments && invoice) {
      const pdfBase64 = await buildInvoicePdfBase64(invoice, client, company);
      emailPayload.attachments = [{
        filename: `invoice-${vars.invoice_number || invoice_id}.pdf`,
        content: pdfBase64,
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
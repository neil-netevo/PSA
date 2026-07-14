import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { jsPDF } from 'npm:jspdf@2.5.1';
import { encodeBase64 } from 'https://deno.land/std@0.208.0/encoding/base64.ts';

async function fetchImageAsBase64Deno(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const mime = res.headers.get('content-type') || 'image/png';
    const b64 = encodeBase64(bytes);
    return { dataUrl: `data:${mime};base64,${b64}`, mime };
  } catch { return null; }
}

async function buildInvoicePdfBase64(inv, client, company = {}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = 210;
  let y = 20;

  const companyName = company.company_name || 'ClickIT Group Ltd';
  const companyAddress = (company.company_address || '11 Brook Square\nRugeley\nStaffs WS15 2DU').replace(/\n/g, ', ');
  const regLine = [company.company_reg_number ? `REG No. ${company.company_reg_number}` : '', company.company_vat_number ? `VAT No. ${company.company_vat_number}` : ''].filter(Boolean).join(' | ');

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
  doc.text(client?.company_name || 'Customer', 20, y + 5);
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

  if (company._disclaimer_img) {
    const { dataUrl, mime } = company._disclaimer_img;
    const imgFormat = mime.includes('png') ? 'PNG' : 'JPEG';
    try { doc.addImage(dataUrl, imgFormat, 20, y + 14, 80, 20); y += 26; } catch (_) {}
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

  // Use arraybuffer output and re-encode to base64 to avoid data URI prefix parsing issues
  const pdfArrayBuffer = doc.output('arraybuffer');
  const pdfBytes = new Uint8Array(pdfArrayBuffer);
  return encodeBase64(pdfBytes);
}

async function sendInvoiceEmailWithPdf(invoice, client, schedule, company = {}) {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const fromEmail = Deno.env.get('RESEND_FROM_EMAIL') || company.company_email;
  const companyName = company.company_name || 'ClickIT Group';
  const contactEmail = company.company_email || '';
  const pdfBase64 = await buildInvoicePdfBase64(invoice, client, company);

  const subject = `Invoice ${invoice.invoice_number || ''} – ${schedule.name}`;
  const body = `<p>Dear ${client?.company_name || 'Customer'},</p>
<p>Please find attached your invoice generated as part of your recurring schedule <strong>${schedule.name}</strong>.</p>
<table style="border-collapse:collapse;margin:16px 0;">
  <tr><td style="padding:4px 12px 4px 0;font-weight:bold;">Invoice Date:</td><td>${invoice.invoice_date}</td></tr>
  <tr><td style="padding:4px 12px 4px 0;font-weight:bold;">Amount:</td><td>£${(invoice.total || 0).toFixed(2)}</td></tr>
  ${invoice.payment_terms ? `<tr><td style="padding:4px 12px 4px 0;font-weight:bold;">Payment Terms:</td><td>${invoice.payment_terms}</td></tr>` : ''}
</table>
<p>Please use the payment details on the invoice. Contact us at <a href="mailto:${contactEmail}">${contactEmail}</a> if you have any questions.</p>
<p>Kind regards,<br><strong>${companyName}</strong></p>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: `${companyName} <${fromEmail}>`,
      to: schedule.notify_email,
      subject,
      html: body,
      attachments: [{ filename: `invoice-${invoice.invoice_number || invoice.id}.pdf`, content: pdfBase64 }],
    }),
  });

  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.message || 'Resend error');
  }
}

function calcNextRunDate(fromDate, schedule) {
  const interval = schedule.interval || 1;
  const d = new Date(fromDate);
  switch (schedule.frequency) {
    case 'Daily': d.setDate(d.getDate() + interval); break;
    case 'Weekly': d.setDate(d.getDate() + (7 * interval)); break;
    case 'Monthly':
      d.setMonth(d.getMonth() + interval);
      if (schedule.day_of_month) d.setDate(schedule.day_of_month);
      break;
    case 'Annually': d.setFullYear(d.getFullYear() + interval); break;
    default: d.setMonth(d.getMonth() + 1);
  }
  return d.toISOString().split('T')[0];
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const today = new Date().toISOString().split('T')[0];

  // Load company settings once for use in PDFs and emails
  const companySettings = await base44.asServiceRole.entities.AppSetting.filter({ category: 'company' }).catch(() => []);
  const company = {};
  companySettings.forEach(s => { company[s.key] = s.value; });
  if (company.invoice_disclaimer_image) {
    company._disclaimer_img = await fetchImageAsBase64Deno(company.invoice_disclaimer_image);
  }

  const schedules = await base44.asServiceRole.entities.RecurringSchedule.filter({ is_active: true });
  const due = schedules.filter(s => s.next_run_date && s.next_run_date <= today);

  const results = [];

  for (const schedule of due) {
    // Deactivate if past end date
    if (schedule.end_date && today > schedule.end_date) {
      await base44.asServiceRole.entities.RecurringSchedule.update(schedule.id, { is_active: false });
      results.push({ id: schedule.id, action: 'deactivated - past end date' });
      continue;
    }

    // ── Invoice schedule ──
    if (schedule.reference_entity_type === 'Invoice') {
      // Use the stored line_items template if present; otherwise create a fresh (empty) invoice
      const fromTemplate = Array.isArray(schedule.line_items) && schedule.line_items.length > 0;
      let items = fromTemplate ? schedule.line_items : [];

      // If keep_prices_updated: re-fetch current sell prices for each item that has a product_id
      if (schedule.keep_prices_updated && fromTemplate) {
        const productIds = [...new Set(items.map(i => i.product_id).filter(Boolean))];
        const freshProducts = {};
        for (const pid of productIds) {
          const prods = await base44.asServiceRole.entities.Product.filter({ id: pid });
          if (prods[0]) freshProducts[pid] = prods[0];
        }
        items = items.map(item => {
          if (item.product_id && freshProducts[item.product_id]) {
            const prod = freshProducts[item.product_id];
            return {
              ...item,
              price: parseFloat(prod.sell_price) || item.price,
              vat_rate: parseFloat(prod.vat_rate) ?? item.vat_rate,
            };
          }
          return item;
        });
      }

      // Recalculate totals
      const subtotal = Math.round(items.reduce((s, i) => s + (i.price * (i.qty || 1)), 0) * 100) / 100;
      const vat_amount = Math.round(items.reduce((s, i) => s + (i.price * (i.qty || 1) * ((i.vat_rate || 20) / 100)), 0) * 100) / 100;
      const total = Math.round((subtotal + vat_amount) * 100) / 100;

      // Get next invoice number (inline using service role — no user session in scheduled context)
      let invoiceNumber = null;
      try {
        const sr = base44.asServiceRole;
        const [prefixSettings, paddingSettings, counterSettings] = await Promise.all([
          sr.entities.AppSetting.filter({ key: 'invoice_number_prefix' }),
          sr.entities.AppSetting.filter({ key: 'invoice_number_padding' }),
          sr.entities.AppSetting.filter({ key: 'invoice_counter' }),
        ]);
        const invPrefix = prefixSettings[0]?.value ?? 'INV';
        const invPadding = parseInt(paddingSettings[0]?.value) || 3;
        let currentNum = 0;
        if (counterSettings.length > 0) {
          currentNum = parseInt(counterSettings[0].value) || 0;
          await sr.entities.AppSetting.update(counterSettings[0].id, { value: String(currentNum + 1) });
        } else {
          // Bootstrap from highest existing invoice number
          const allInvoices = await sr.entities.Invoice.list('-created_date', 500);
          const numbers = allInvoices
            .map(inv => { const m = inv.invoice_number?.match(/(\d+)$/); return m ? parseInt(m[1]) : 0; })
            .filter(n => n > 0);
          currentNum = numbers.length > 0 ? Math.max(...numbers) : 0;
          await sr.entities.AppSetting.create({ key: 'invoice_counter', value: String(currentNum + 1), category: 'invoicing' });
        }
        invoiceNumber = `${invPrefix}${String(currentNum + 1).padStart(invPadding, '0')}`;
      } catch (numErr) {
        console.error('Failed to get invoice number:', numErr.message);
      }
      if (!invoiceNumber) {
        invoiceNumber = `INV${Date.now().toString().slice(-6)}`;
      }

      // Calculate due date from payment terms
      const termsDays = parseInt((schedule.payment_terms || "Immediate").match(/\d+/)?.[0] || "0", 10);
      const dueDate = termsDays > 0
        ? new Date(Date.now() + termsDays * 86400000).toISOString().split('T')[0]
        : today;

      const newInvoice = {
        invoice_number: invoiceNumber,
        client_id: schedule.client_id,
        status: (schedule.send_notification && total > 0) ? 'Sent' : 'Draft',
        invoice_date: today,
        due_date: dueDate,
        items,
        subtotal,
        vat_amount,
        total,
        amount_paid: 0,
        notes: schedule.invoice_notes || "",
        payment_terms: schedule.payment_terms || "Immediate",
        source_type: 'Recurring',
        source_id: schedule.id,
        is_recurring: true,
        recurring_schedule_id: schedule.id,
      };

      const createdInvoice = await base44.asServiceRole.entities.Invoice.create(newInvoice);

      // Auto-apply available client credit if configured
      if (schedule.auto_apply_credit && schedule.client_id && total > 0) {
        try {
          const [availCredits, partialCredits] = await Promise.all([
            base44.asServiceRole.entities.ClientCredit.filter({ client_id: schedule.client_id, status: 'Available' }),
            base44.asServiceRole.entities.ClientCredit.filter({ client_id: schedule.client_id, status: 'Partially Used' }),
          ]);
          const credits = [...availCredits, ...partialCredits].filter(c => (c.amount - (c.amount_used || 0)) > 0);
          const totalAvailableCredit = credits.reduce((s, c) => s + (c.amount - (c.amount_used || 0)), 0);

          if (totalAvailableCredit > 0) {
            const creditToApply = Math.min(totalAvailableCredit, total);
            const payments = [{ id: `pay_${Date.now()}_cr`, payment_type: 'Credit', amount: creditToApply, payment_date: today, reference: 'Auto-applied account credit (recurring schedule)' }];
            const newAmountPaid = Math.round(creditToApply * 100) / 100;
            const newStatus = newAmountPaid >= total ? 'Paid' : 'Partial';

            await base44.asServiceRole.entities.Invoice.update(createdInvoice.id, { payments, amount_paid: newAmountPaid, status: newStatus });
            createdInvoice.payments = payments;
            createdInvoice.amount_paid = newAmountPaid;
            createdInvoice.status = newStatus;

            // Deduct from credit records oldest first
            let remaining = creditToApply;
            for (const cr of credits) {
              if (remaining <= 0) break;
              const crAvail = cr.amount - (cr.amount_used || 0);
              const toDeduct = Math.min(remaining, crAvail);
              const newUsed = (cr.amount_used || 0) + toDeduct;
              await base44.asServiceRole.entities.ClientCredit.update(cr.id, {
                amount_used: newUsed,
                status: newUsed >= cr.amount ? 'Fully Used' : 'Partially Used',
              });
              remaining -= toDeduct;
            }
          }
        } catch (creditErr) {
          console.error('Failed to auto-apply credit:', creditErr.message);
        }
      }

      // Send email notification (skip for blank invoices created from new)
      if (schedule.send_notification && total > 0) {
        try {
          let client = null;
          if (schedule.client_id) {
            const clients = await base44.asServiceRole.entities.Client.filter({ id: schedule.client_id });
            client = clients[0] || null;
          }
          // Use notify_email from schedule, fall back to client email
          const emailTarget = schedule.notify_email || client?.email;
          if (emailTarget) {
            const scheduleWithEmail = { ...schedule, notify_email: emailTarget };
            await sendInvoiceEmailWithPdf(createdInvoice, client, scheduleWithEmail, company);
            // Mark as Sent only if credit didn't already mark it Paid/Partial
            if (createdInvoice.status === 'Draft' || createdInvoice.status === 'Sent') {
              await base44.asServiceRole.entities.Invoice.update(createdInvoice.id, { status: 'Sent' });
              createdInvoice.status = 'Sent';
            }
          }
        } catch (emailErr) {
          console.error('Failed to send invoice email:', emailErr.message);
        }
      }

      const nextRun = calcNextRunDate(today, schedule);
      await base44.asServiceRole.entities.RecurringSchedule.update(schedule.id, {
        last_run_date: today,
        next_run_date: nextRun,
      });

      results.push({ id: schedule.id, name: schedule.name, action: fromTemplate ? 'invoice_created_from_template' : 'invoice_created_from_new', invoice_id: createdInvoice.id, prices_refreshed: !!(schedule.keep_prices_updated && fromTemplate), next_run_date: nextRun });

    } else if (schedule.reference_entity_type === 'Ticket') {
      // Ticket schedule — use existing reference_entity_id as template
      if (!schedule.reference_entity_id) {
        results.push({ id: schedule.id, action: 'skipped - no ticket template id' });
        continue;
      }
      const templates = await base44.asServiceRole.entities.Ticket.filter({ id: schedule.reference_entity_id });
      const template = templates[0];
      if (!template) {
        results.push({ id: schedule.id, action: 'skipped - ticket template not found' });
        continue;
      }
      const { id, created_date, updated_date, created_by, ticket_number, ...templateData } = template;

      // Get next ticket number from settings
      let newTicketNumber = `TK-${Date.now()}`;
      try {
        const sr = base44.asServiceRole;
        const [tkPrefixSettings, tkCounterSettings] = await Promise.all([
          sr.entities.AppSetting.filter({ key: 'ticket_number_prefix' }),
          sr.entities.AppSetting.filter({ key: 'ticket_counter' }),
        ]);
        const tkPrefix = tkPrefixSettings[0]?.value ?? '';
        let tkCurrentNum = 0;
        if (tkCounterSettings.length > 0) {
          tkCurrentNum = parseInt(tkCounterSettings[0].value) || 24000;
          await sr.entities.AppSetting.update(tkCounterSettings[0].id, { value: String(tkCurrentNum + 1) });
        } else {
          const allTickets = await sr.entities.Ticket.list('-created_date', 500);
          const nums = allTickets.map(t => { const m = t.ticket_number?.match(/\d+$/); return m ? parseInt(m[0]) : 0; }).filter(n => n > 0);
          tkCurrentNum = Math.max(nums.length > 0 ? Math.max(...nums) : 0, 24000);
          await sr.entities.AppSetting.create({ key: 'ticket_counter', value: String(tkCurrentNum + 1), category: 'ticketing' });
        }
        newTicketNumber = tkPrefix ? `${tkPrefix}${tkCurrentNum + 1}` : String(tkCurrentNum + 1);
      } catch (tkErr) {
        console.error('Failed to get ticket number for recurring ticket:', tkErr.message);
      }

      const newTicket = {
        ...templateData,
        ticket_number: newTicketNumber,
        status: 'Open',
        resolved_date: null,
        sla_paused: false,
        sla_due_date: null,
        is_recurring: true,
        recurring_schedule_id: schedule.id,
      };
      await base44.asServiceRole.entities.Ticket.create(newTicket);

      const nextRun = calcNextRunDate(today, schedule);
      await base44.asServiceRole.entities.RecurringSchedule.update(schedule.id, {
        last_run_date: today,
        next_run_date: nextRun,
      });

      results.push({ id: schedule.id, name: schedule.name, action: 'ticket_created', next_run_date: nextRun });
    }
  }

  return Response.json({ processed: results.length, results });
});
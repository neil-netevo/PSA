import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { jsPDF } from 'npm:jspdf@2.5.1';

function buildInvoicePdfBase64(inv, client) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = 210;
  let y = 20;

  // Header
  doc.setFontSize(22).setFont(undefined, 'bold').setTextColor(30, 64, 175);
  doc.text('INVOICE', pageW - 20, y, { align: 'right' });
  doc.setFontSize(14).setTextColor(0, 0, 0);
  doc.text(`#${inv.invoice_number || ''}`, pageW - 20, y + 8, { align: 'right' });

  doc.setFontSize(10).setFont(undefined, 'normal');
  doc.text('ClickIT Group Ltd', 20, y);
  doc.text('11 Brook Square, Rugeley, Staffs WS15 2DU', 20, y + 5);
  doc.text('REG No. 13934056 | VAT No. GB314337722', 20, y + 10);

  y += 22;
  doc.setDrawColor(50, 50, 50).setLineWidth(0.5).line(20, y, pageW - 20, y);
  y += 6;

  // Bill To
  doc.setFont(undefined, 'bold').setFontSize(10).text('Bill To:', 20, y);
  doc.setFont(undefined, 'normal');
  doc.text(client?.company_name || 'Customer', 20, y + 5);
  if (client?.address_line1) doc.text(client.address_line1, 20, y + 10);
  const cityLine = [client?.city, client?.postcode].filter(Boolean).join(' ');
  if (cityLine) doc.text(cityLine, 20, y + 15);

  // Invoice meta on right
  doc.setFont(undefined, 'bold').text('Invoice Date:', pageW - 60, y);
  doc.setFont(undefined, 'normal').text(inv.invoice_date || '', pageW - 20, y, { align: 'right' });
  doc.setFont(undefined, 'bold').text('Due Date:', pageW - 60, y + 5);
  doc.setFont(undefined, 'normal').text(inv.due_date || '', pageW - 20, y + 5, { align: 'right' });
  if (inv.payment_terms) {
    doc.setFont(undefined, 'bold').text('Terms:', pageW - 60, y + 10);
    doc.setFont(undefined, 'normal').text(inv.payment_terms, pageW - 20, y + 10, { align: 'right' });
  }

  y += 26;

  // Items table header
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
    doc.text(String(item.name || item.description || ''), 22, y + 4);
    doc.text(String(item.qty || 1), 130, y + 4, { align: 'right' });
    doc.text(`£${(item.price || 0).toFixed(2)}`, 155, y + 4, { align: 'right' });
    doc.text(`${item.vat_rate ?? 20}%`, 172, y + 4, { align: 'right' });
    doc.text(`£${lineTotal.toFixed(2)}`, pageW - 22, y + 4, { align: 'right' });
    doc.setDrawColor(220, 220, 220).line(20, y + 6, pageW - 20, y + 6);
    y += 8;
    if (y > 240) { doc.addPage(); y = 20; }
  }

  // Totals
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

  // Notes
  if (inv.notes) {
    y += 12;
    doc.setFont(undefined, 'bold').setFontSize(9).text('Notes:', 20, y);
    doc.setFont(undefined, 'normal').text(inv.notes, 20, y + 5);
  }

  // Footer
  y = 260;
  doc.setDrawColor(50, 50, 50).line(20, y, pageW - 20, y);
  y += 5;
  doc.setFontSize(8).setFont(undefined, 'bold').text('PAYMENT DETAILS:', 20, y);
  doc.setFont(undefined, 'normal');
  doc.text('Bank: Barclays | Account: Click IT Group Ltd | Acc No: 23904121 | Sort: 20-84-13', 20, y + 4);
  doc.text('Queries: contact@clickitgroup.co.uk | All goods remain property of ClickIT Group Ltd until paid in full', 20, y + 8);

  return doc.output('datauristring').split(',')[1];
}

async function sendInvoiceEmail(invoice, client, schedule) {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const fromEmail = Deno.env.get('RESEND_FROM_EMAIL') || 'noreply@clickitgroup.co.uk';

  const pdfBase64 = buildInvoicePdfBase64(invoice, client);

  const subject = `Invoice ${invoice.invoice_number || ''} – ${schedule.name}`;
  const body = `<p>Dear ${client?.company_name || 'Customer'},</p>
<p>Please find attached your invoice generated as part of your recurring schedule <strong>${schedule.name}</strong>.</p>
<table style="border-collapse:collapse;margin:16px 0;">
  <tr><td style="padding:4px 12px 4px 0;font-weight:bold;">Invoice Date:</td><td>${invoice.invoice_date}</td></tr>
  <tr><td style="padding:4px 12px 4px 0;font-weight:bold;">Amount:</td><td>£${(invoice.total || 0).toFixed(2)}</td></tr>
  ${invoice.payment_terms ? `<tr><td style="padding:4px 12px 4px 0;font-weight:bold;">Payment Terms:</td><td>${invoice.payment_terms}</td></tr>` : ''}
</table>
<p>Please use the payment details on the invoice. Contact us at <a href="mailto:contact@clickitgroup.co.uk">contact@clickitgroup.co.uk</a> if you have any questions.</p>
<p>Kind regards,<br><strong>ClickIT Group</strong></p>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: `ClickIT Group <${fromEmail}>`,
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

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  const today = new Date().toISOString().split('T')[0];

  // Get all active schedules due today or overdue
  const schedules = await base44.asServiceRole.entities.RecurringSchedule.filter({ is_active: true });
  const due = schedules.filter(s => s.next_run_date && s.next_run_date <= today);

  const results = [];

  for (const schedule of due) {
    // Check end_date
    if (schedule.end_date && today > schedule.end_date) {
      await base44.asServiceRole.entities.RecurringSchedule.update(schedule.id, { is_active: false });
      results.push({ id: schedule.id, action: 'deactivated - past end date' });
      continue;
    }

    // Fetch the template entity
    let template = null;
    if (schedule.reference_entity_type === 'Invoice') {
      template = await base44.asServiceRole.entities.Invoice.filter({ id: schedule.reference_entity_id });
      template = template[0];
    } else if (schedule.reference_entity_type === 'Ticket') {
      template = await base44.asServiceRole.entities.Ticket.filter({ id: schedule.reference_entity_id });
      template = template[0];
    }

    if (!template) {
      results.push({ id: schedule.id, action: 'skipped - template not found' });
      continue;
    }

    // Create the new entity based on template
    const { id, created_date, updated_date, created_by, invoice_number, ticket_number, ...templateData } = template;

    let createdEntity = null;

    if (schedule.reference_entity_type === 'Invoice') {
      const newInvoice = {
        ...templateData,
        invoice_date: today,
        due_date: today,
        status: 'Draft',
        amount_paid: 0,
        source_type: 'Recurring',
        source_id: schedule.id,
        is_recurring: true,
        recurring_schedule_id: schedule.id,
      };
      createdEntity = await base44.asServiceRole.entities.Invoice.create(newInvoice);
    } else if (schedule.reference_entity_type === 'Ticket') {
      const newTicket = {
        ...templateData,
        status: 'Open',
        resolved_date: null,
        sla_paused: false,
        sla_due_date: null,
        is_recurring: true,
        recurring_schedule_id: schedule.id,
      };
      createdEntity = await base44.asServiceRole.entities.Ticket.create(newTicket);
    }

    // Send email with PDF attachment for invoices only
    if (schedule.send_notification && schedule.notify_email && createdEntity && schedule.reference_entity_type === 'Invoice') {
      try {
        let client = null;
        if (schedule.client_id) {
          const clients = await base44.asServiceRole.entities.Client.filter({ id: schedule.client_id });
          client = clients[0] || null;
        }
        await sendInvoiceEmail(createdEntity, client, schedule);
      } catch (emailErr) {
        console.error('Failed to send invoice email:', emailErr.message);
      }
    }

    // Calculate next run date
    const nextRun = calcNextRunDate(today, schedule);

    await base44.asServiceRole.entities.RecurringSchedule.update(schedule.id, {
      last_run_date: today,
      next_run_date: nextRun,
    });

    results.push({ id: schedule.id, name: schedule.name, action: 'created', next_run_date: nextRun });
  }

  return Response.json({ processed: results.length, results });
});

function calcNextRunDate(fromDate, schedule) {
  const interval = schedule.interval || 1;
  const d = new Date(fromDate);

  switch (schedule.frequency) {
    case 'Daily':
      d.setDate(d.getDate() + interval);
      break;
    case 'Weekly':
      d.setDate(d.getDate() + (7 * interval));
      break;
    case 'Monthly':
      d.setMonth(d.getMonth() + interval);
      if (schedule.day_of_month) d.setDate(schedule.day_of_month);
      break;
    case 'Annually':
      d.setFullYear(d.getFullYear() + interval);
      break;
    default:
      d.setMonth(d.getMonth() + 1);
  }

  return d.toISOString().split('T')[0];
}
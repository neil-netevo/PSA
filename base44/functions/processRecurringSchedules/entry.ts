import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { buildInvoicePdfBase64, fetchImageAsBase64 } from '../../shared/invoicePdf.ts';
import { companyFor } from '../../shared/company.ts';
import { vatFor, lineRate } from '../../shared/vat.ts';
import { checkQuietHours } from '../../shared/quietHours.ts';
import { productPriceFor } from '../../shared/pricing.ts';
import { prospectIdSet } from '../../shared/prospects.ts';

async function sendInvoiceEmailWithPdf(invoice, client, schedule, company = {}) {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const fromEmail = Deno.env.get('RESEND_FROM_EMAIL') || company.company_email;
  const companyName = company.company_trading_name || company.company_name;
  const contactEmail = company.company_email || '';
  if (!apiKey || !fromEmail) {
    throw new Error('RESEND_API_KEY or RESEND_FROM_EMAIL not configured');
  }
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
      headers: { 'X-PSA-Urgent': '1' }, // invoices are never held back by the same-person spacing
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


/** Email a recurring invoice (now, or later from the quiet-hours queue) and mark it emailed. */
async function emailRecurringInvoice(base44, createdInvoice, schedule, company) {
  let client = null;
  if (schedule.client_id) {
    const clients = await base44.asServiceRole.entities.Client.filter({ id: schedule.client_id });
    client = clients[0] || null;
  }
  // Resolve recipient: schedule notify_email (explicit) → accounts contact → primary contact → client email
  // Explicit notify_email takes precedence so it's never silently overridden by a stale contact
  let emailTarget = '';
  let resolvedFromContact = '';
  if (client) {
    const contacts = await base44.asServiceRole.entities.ClientContact.filter({ client_id: client.id }).catch(() => []);
    if (client.accounts_contact_id) {
      const ac = contacts.find(c => c.id === client.accounts_contact_id);
      if (ac?.email) resolvedFromContact = ac.email;
    }
    if (!resolvedFromContact) {
      const primary = contacts.find(c => c.is_primary) || contacts[0];
      if (primary?.email) resolvedFromContact = primary.email;
    }
  }
  emailTarget = schedule.notify_email || resolvedFromContact || client?.email || '';
  if (emailTarget) {
    const scheduleWithEmail = { ...schedule, notify_email: emailTarget };
    await sendInvoiceEmailWithPdf(createdInvoice, client, scheduleWithEmail, company);
    // Mark as Sent only if credit didn't already mark it Paid/Partial
    const emailUpdate = { emailed: true, emailed_at: new Date().toISOString() };
    if (createdInvoice.status === 'Draft' || createdInvoice.status === 'Sent') emailUpdate.status = 'Sent';
    await base44.asServiceRole.entities.Invoice.update(createdInvoice.id, emailUpdate);
    createdInvoice.emailed = true;
    createdInvoice.emailed_at = emailUpdate.emailed_at;
    if (emailUpdate.status) createdInvoice.status = emailUpdate.status;
    // Log to comms log for audit trail (consistent with manual sendInvoiceEmail)
    base44.asServiceRole.entities.ClientCommsLog.create({
      client_id: schedule.client_id,
      channel: 'Email',
      direction: 'Outbound',
      subject: `Invoice ${createdInvoice.invoice_number || ''} – ${schedule.name}`,
      body: `Recurring invoice email sent to ${emailTarget}`,
      sent_at: new Date().toISOString(),
      related_entity_type: 'Invoice',
      related_entity_id: createdInvoice.id,
      source: 'Auto - Recurring Schedule',
    }).catch(() => {});
  } else {
    console.warn(`No email recipient resolved for recurring schedule ${schedule.id} (client ${schedule.client_id})`);
  }
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const today = new Date().toISOString().split('T')[0];
  const reqBody = await req.json().catch(() => ({}));

  // From the quiet-hours queue: email one recurring invoice that was made during quiet hours.
  // Only an invoice that hasn't been emailed yet, and only to its own client's address.
  if (reqBody.action === 'send_queued_invoice') {
    if (!reqBody._skip_quiet_hours) return Response.json({ error: 'Only from the quiet-hours queue' }, { status: 400 });
    const [inv] = await base44.asServiceRole.entities.Invoice.filter({ id: String(reqBody.invoice_id || '') });
    if (!inv || !inv.recurring_schedule_id || inv.emailed) return Response.json({ success: true, skipped: true });
    const [sched] = await base44.asServiceRole.entities.RecurringSchedule.filter({ id: inv.recurring_schedule_id });
    if (!sched) return Response.json({ success: true, skipped: true });
    const co = { ...(await companyFor(base44)) };
    if (co.invoice_disclaimer_image) co._disclaimer_img = await fetchImageAsBase64(co.invoice_disclaimer_image);
    await emailRecurringInvoice(base44, inv, sched, co);
    return Response.json({ success: true, sent: true });
  }

  // Load company settings once for use in PDFs and emails
  // New invoices are always issued by the current company.
  const company = { ...(await companyFor(base44)) };
  if (company.invoice_disclaimer_image) {
    company._disclaimer_img = await fetchImageAsBase64(company.invoice_disclaimer_image);
  }

  const schedules = await base44.asServiceRole.entities.RecurringSchedule.filter({ is_active: true });
  // A schedule is "due" when today >= (next_run_date - advance_days).
  // advance_days lets invoices generate early (e.g. 30 = 1 month before the run date).
  const due = schedules.filter(s => {
    if (!s.next_run_date) return false;
    const advanceDays = s.advance_days || 0;
    if (advanceDays <= 0) return s.next_run_date <= today;
    const triggerDate = new Date(s.next_run_date + 'T00:00:00');
    triggerDate.setDate(triggerDate.getDate() - advanceDays);
    return triggerDate.toISOString().split('T')[0] <= today;
  });

  const results = [];

  // Prospects (not yet customers) are never billed: leave their schedules alone until they're won.
  const prospects = await prospectIdSet(base44.asServiceRole.entities, due.map(s => s.client_id));
  for (const s of due.filter(s => prospects.has(s.client_id))) results.push({ id: s.id, name: s.name, action: 'skipped - client is a prospect' });
  const billable = due.filter(s => !prospects.has(s.client_id));

  // VAT only when the company is VAT registered (Settings → Company → VAT).
  const vat = await vatFor(base44, { invoice_date: today });
  for (const schedule of billable) {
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
        // Business / Both clients get a product's business price, when it has one.
        const priceClient = schedule.client_id
          ? (await base44.asServiceRole.entities.Client.filter({ id: schedule.client_id }).catch(() => []))[0] || null
          : null;
        for (const pid of productIds) {
          const prods = await base44.asServiceRole.entities.Product.filter({ id: pid });
          if (prods[0]) freshProducts[pid] = prods[0];
        }
        items = items.map(item => {
          if (item.product_id && freshProducts[item.product_id]) {
            const prod = freshProducts[item.product_id];
            return {
              ...item,
              price: productPriceFor(prod, priceClient) || item.price,
              vat_rate: Number.isFinite(parseFloat(prod.vat_rate)) ? parseFloat(prod.vat_rate) : item.vat_rate,
              cost_price: parseFloat(prod.cost_price) || item.cost_price || 0,
            };
          }
          return item;
        });
      }

      // Recalculate totals, then apply the schedule-level discount
      let subtotal = items.reduce((s, i) => s + (i.price * (i.qty || 1)), 0);
      items = items.map(i => ({ ...i, vat_rate: lineRate(i.vat_rate, vat) }));
      let vat_amount = items.reduce((s, i) => s + (i.price * (i.qty || 1) * ((i.vat_rate || 0) / 100)), 0);
      const discountType = schedule.discount_type || 'none';
      const discountValue = parseFloat(schedule.discount_value) || 0;
      if (discountType !== 'none' && discountValue > 0 && subtotal > 0) {
        const discountAmount = discountType === 'percentage'
          ? subtotal * (discountValue / 100)
          : Math.min(discountValue, subtotal);
        const ratio = (subtotal - discountAmount) / subtotal;
        vat_amount = vat_amount * ratio;
        subtotal = subtotal - discountAmount;
      }
      subtotal = Math.round(subtotal * 100) / 100;
      vat_amount = Math.round(vat_amount * 100) / 100;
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
          // Quiet hours (Settings → Quiet Hours): the email waits until they end; the invoice is made now.
          const qh = await checkQuietHours(base44.asServiceRole, 'email', 'processRecurringSchedules', { action: 'send_queued_invoice', invoice_id: createdInvoice.id }, 'system');
          if (qh.queued) console.log(`Recurring invoice ${createdInvoice.invoice_number} email queued until ${qh.send_after} (quiet hours)`);
          else await emailRecurringInvoice(base44, createdInvoice, schedule, company);
        } catch (emailErr) {
          console.error('Failed to send invoice email:', emailErr.message);
        }
      }

      // Advance from the SCHEDULED date (not today) when it's in the future, so an
      // early fire (advance_days > 0) jumps a full period forward and doesn't
      // re-trigger every day during the advance window.
      const baseDate = (schedule.next_run_date && schedule.next_run_date > today) ? schedule.next_run_date : today;
      const nextRun = calcNextRunDate(baseDate, schedule);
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

      // Advance from the SCHEDULED date (not today) when it's in the future, so an
      // early fire (advance_days > 0) jumps a full period forward and doesn't
      // re-trigger every day during the advance window.
      const baseDate = (schedule.next_run_date && schedule.next_run_date > today) ? schedule.next_run_date : today;
      const nextRun = calcNextRunDate(baseDate, schedule);
      await base44.asServiceRole.entities.RecurringSchedule.update(schedule.id, {
        last_run_date: today,
        next_run_date: nextRun,
      });

      results.push({ id: schedule.id, name: schedule.name, action: 'ticket_created', next_run_date: nextRun });
    }
  }

  return Response.json({ processed: results.length, results });
});
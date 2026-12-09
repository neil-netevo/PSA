import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor, loadCompanyProfiles, pickCompany, companyLine, companyFrom } from '../../shared/company.ts';
import { invoiceOutstanding, isDraftStatus } from '../../shared/invoiceStatus.ts';

function replacePlaceholders(text, vars) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? '');
}

function fmtDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('en-GB');
}

function fmtGBP(n) {
  return `£${(parseFloat(n) || 0).toFixed(2)}`;
}

// Build a plain-text invoice summary list for the email body
function buildInvoiceListText(invoices) {
  return invoices.map(inv => {
    const outstanding = ((inv.total || 0) - (inv.amount_paid || 0)).toFixed(2);
    return `  • Invoice #${inv.invoice_number || inv.id?.slice(0, 8)} — Due: ${fmtDate(inv.due_date)} — Outstanding: £${outstanding}`;
  }).join('\n');
}

function buildInvoiceListHTML(invoices) {
  const rows = invoices.map(inv => {
    const outstanding = ((inv.total || 0) - (inv.amount_paid || 0)).toFixed(2);
    return `<tr>
      <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;">#${inv.invoice_number || inv.id?.slice(0, 8)}</td>
      <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;">${fmtDate(inv.due_date)}</td>
      <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">£${outstanding}</td>
    </tr>`;
  }).join('');
  return `<table style="width:100%;border-collapse:collapse;font-size:13px;">
    <thead>
      <tr style="background:#f8fafc;">
        <th style="padding:6px 10px;text-align:left;border-bottom:2px solid #cbd5e1;">Invoice #</th>
        <th style="padding:6px 10px;text-align:left;border-bottom:2px solid #cbd5e1;">Due Date</th>
        <th style="padding:6px 10px;text-align:right;border-bottom:2px solid #cbd5e1;">Outstanding</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Allow both scheduled (no user) and manual (admin) invocations
    let isScheduled = false;
    try {
      const user = await base44.auth.me();
      if (user && user.role !== 'admin') {
        return Response.json({ error: 'Forbidden' }, { status: 403 });
      }
    } catch (_) {
      // No user = called from scheduler
      isScheduled = true;
    }

    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL');
    const apiKey = Deno.env.get('RESEND_API_KEY');
    if (!fromEmail || !apiKey) {
      return Response.json({ error: 'RESEND_FROM_EMAIL or RESEND_API_KEY not configured' }, { status: 500 });
    }

    // Load all active invoice_reminder templates
    const allTemplates = await base44.asServiceRole.entities.EmailTemplate.filter({ template_type: 'invoice_reminder', is_active: true });
    if (!allTemplates.length) {
      return Response.json({ sent: 0, skipped: 0, message: 'No active invoice reminder templates found' });
    }

    // Load all unpaid/overdue invoices
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Invoices issued before the brand cutover (1 Nov 2026, ClickIT) never get automatic
    // reminders: those are chased by hand, if at all.
    const companyProfiles = await loadCompanyProfiles(base44);
    const issued = (inv) => String(inv.invoice_date || inv.created_date || '').slice(0, 10);

    const allInvoices = await base44.asServiceRole.entities.Invoice.list('-due_date', 2000);
    const overdueInvoices = allInvoices.filter(inv => {
      if (!inv.due_date) return false;
      if (issued(inv) < companyProfiles.cutover) return false;
      const due = new Date(inv.due_date);
      due.setHours(0, 0, 0, 0);
      if (due >= today) return false; // not yet overdue
      // Never chase paid, cancelled, written-off (any spelling) or draft invoices
      if (isDraftStatus(inv.status)) return false;
      return invoiceOutstanding(inv) > 0.01;
    });

    if (!overdueInvoices.length) {
      return Response.json({ sent: 0, skipped: 0, message: 'No overdue unpaid invoices found' });
    }

    // Load all clients (use large limit to avoid pagination missing clients)
    const clients = await base44.asServiceRole.entities.Client.list(undefined, 5000);
    const clientMap = {};
    clients.forEach(c => { clientMap[c.id] = c; });


    // Group invoices by client
    const byClient = {};
    overdueInvoices.forEach(inv => {
      if (!inv.client_id) return;
      if (!byClient[inv.client_id]) byClient[inv.client_id] = [];
      byClient[inv.client_id].push(inv);
    });

    let sent = 0;
    let skipped = 0;
    const errors = [];

    for (const [clientId, invoices] of Object.entries(byClient)) {
      const client = clientMap[clientId];
      if (!client || client.status === 'Prospect') { skipped += invoices.length; continue; }
      const emailTo = client.email;
      if (!emailTo) { skipped += invoices.length; continue; }

      // For each invoice, find which template(s) should fire today
      // We group by template so one email per template per client
      for (const template of allTemplates) {
        const daysAfter = parseInt(template.reminder_days_after_due) || 30;
        const repeatEvery = parseInt(template.reminder_repeat_every_days) || 0;

        // Find invoices that qualify for THIS template today
        const qualifying = invoices.filter(inv => {
          const due = new Date(inv.due_date);
          due.setHours(0, 0, 0, 0);
          const daysOverdue = Math.floor((today - due) / (1000 * 60 * 60 * 24));

          if (daysOverdue === daysAfter) return true; // Exact trigger day
          if (repeatEvery > 0 && daysOverdue > daysAfter) {
            // Repeat: fires on daysAfter, daysAfter+repeatEvery, daysAfter+2*repeatEvery, ...
            return (daysOverdue - daysAfter) % repeatEvery === 0;
          }
          return false;
        });

        if (!qualifying.length) continue;

        // Build total outstanding for this client across qualifying invoices
        const totalOutstanding = qualifying.reduce((s, inv) => s + ((inv.total || 0) - (inv.amount_paid || 0)), 0);
        const firstInv = qualifying[0];
        const companyName = pickCompany(companyProfiles, firstInv).company_trading_name;

        const vars = {
          client_name: client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim(),
          client_first_name: client.first_name || client.company_name || '',
          client_last_name: client.last_name || '',
          client_phone: client.phone || client.mobile || '',
          client_email: emailTo,
          company_name: companyName,
          invoice_number: qualifying.length === 1 ? (firstInv.invoice_number || firstInv.id?.slice(0, 8)) : `${qualifying.length} invoices`,
          invoice_total: fmtGBP(firstInv.total),
          invoice_due_date: fmtDate(firstInv.due_date),
          amount_outstanding: fmtGBP(totalOutstanding),
          invoice_list: buildInvoiceListText(qualifying),
          invoice_list_html: buildInvoiceListHTML(qualifying),
          days_overdue: String(Math.floor((today - new Date(firstInv.due_date)) / (1000 * 60 * 60 * 24))),
        };

        const finalSubject = replacePlaceholders(template.subject, vars);
        // Replace {{invoice_list_html}} in body first, then other vars
        let finalBody = (template.body || '').replace(/\{\{invoice_list_html\}\}/g, vars.invoice_list_html);
        finalBody = replacePlaceholders(finalBody, vars);

        const emailPayload = {
          from: `${companyName} <${fromEmail}>`,
          to: emailTo,
          subject: finalSubject,
          html: finalBody,
        };

        // Attach PDFs if template requests it
        if (template.attach_invoice_pdf) {
          // For multi-invoice reminders, attach all qualifying invoice PDFs
          // We'll use the generateInvoiceStatement function to get a combined statement instead
          // For now attach the first invoice as a note — full multi-PDF support via statement
          const pdfAttachments = [];
          for (const inv of qualifying) {
            try {
              // Generate simple PDF per invoice via generateInvoiceStatement function
              const stmtRes = await base44.asServiceRole.functions.invoke('generateInvoiceStatement', {
                client_id: clientId,
                invoice_ids: [inv.id],
              });
              if (stmtRes?.pdf_url) {
                const pdfResp = await fetch(stmtRes.pdf_url);
                const buf = await pdfResp.arrayBuffer();
                const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
                pdfAttachments.push({ filename: `Invoice-${inv.invoice_number || inv.id.slice(0,8)}.pdf`, content: b64 });
              }
            } catch (_) {
              // Skip attachment on error
            }
          }
          if (pdfAttachments.length) {
            emailPayload.attachments = pdfAttachments;
          }
        }

        try {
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
            errors.push(`${client.company_name}: ${data.message}`);
          } else {
            sent++;
            // Log to comms log
            base44.asServiceRole.entities.ClientCommsLog.create({
              client_id: clientId,
              channel: 'Email',
              direction: 'Outbound',
              subject: finalSubject,
              body: `Overdue invoice reminder sent (${qualifying.length} invoice(s), total outstanding: ${fmtGBP(totalOutstanding)})`,
              sent_at: new Date().toISOString(),
              related_entity_type: 'Invoice',
              related_entity_id: firstInv.id,
              source: 'Auto - Email',
            }).catch(() => {});
          }
        } catch (e) {
          errors.push(`${client.company_name}: ${e.message}`);
        }
      }
    }

    return Response.json({
      sent,
      skipped,
      errors,
      message: `Sent ${sent} reminder email(s). ${errors.length ? 'Errors: ' + errors.join('; ') : ''}`,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
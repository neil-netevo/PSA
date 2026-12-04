import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { encodeBase64 } from 'https://deno.land/std@0.208.0/encoding/base64.ts';
import { buildInvoicePdfBase64 } from '../../shared/invoicePdf.ts';
import { checkQuietHours } from '../../shared/quietHours.ts';
import { isSafeFetchUrl } from '../../shared/urlValidation.ts';
import { companyFor, loadCompanyProfiles, pickCompany, companyLine, companyFrom } from '../../shared/company.ts';

function replacePlaceholders(text, vars) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] || '');
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'manager', 'billing', 'technician'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { to, subject, body, from_name, invoice_id, client_id, pdf_url, attachment_urls, _skip_quiet_hours } = await req.json();
    if (!to || !subject || !body) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Quiet hours check — queue if outside working hours
    const qh = await checkQuietHours(base44.asServiceRole, 'email', 'sendInvoiceEmail', { to, subject, body, from_name, invoice_id, client_id, pdf_url }, user?.email, _skip_quiet_hours);
    if (qh.queued) return Response.json({ success: true, queued: true, send_after: qh.send_after });

    // Load company settings
    // Invoices dated before the cutover go out under the previous company's details.
    const invForCompany = invoice_id ? await base44.asServiceRole.entities.Invoice.get(invoice_id).catch(() => null) : null;
    const company = await companyFor(base44, invForCompany);
    const companyName = from_name || company.company_trading_name;

    // Build variable map
    let vars = {};
    let invoice = null;
    let client = null;

    vars.company_name = companyName;

    if (invoice_id) {
      try {
        invoice = await base44.asServiceRole.entities.Invoice.get(invoice_id);
      } catch (_) { invoice = null; }
      if (invoice) {
        vars.invoice_number = invoice.invoice_number || invoice.id?.slice(0, 6) || '';
        vars.invoice_total = invoice.total ? `£${invoice.total.toFixed(2)}` : '';
        vars.invoice_due_date = invoice.due_date ? new Date(invoice.due_date).toLocaleDateString('en-GB') : '';
        vars.amount_outstanding = invoice.total && invoice.amount_paid != null
          ? `£${(invoice.total - invoice.amount_paid).toFixed(2)}` : '';
      }
    }
    if (client_id) {
      try {
        client = await base44.asServiceRole.entities.Client.get(client_id);
      } catch (_) { client = null; }
    } else if (invoice?.client_id) {
      try {
        client = await base44.asServiceRole.entities.Client.get(invoice.client_id);
      } catch (_) { client = null; }
    }
    if (client) {
      vars.client_name = client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim();
      vars.client_first_name = client.first_name || vars.client_name;
      vars.client_last_name = client.last_name || '';
      vars.client_phone = client.phone || client.mobile || '';
      vars.client_email = client.email || '';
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
    if (pdf_url && isSafeFetchUrl(pdf_url)) {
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

    // Append any additional user-uploaded attachments
    if (attachment_urls?.length) {
      if (!emailPayload.attachments) emailPayload.attachments = [];
      for (const url of attachment_urls) {
        if (!isSafeFetchUrl(url)) continue;
        const fileName = url.split("/").pop()?.split("?")[0] || "attachment";
        try {
          const fileRes = await fetch(url, { signal: AbortSignal.timeout(15000) });
          if (fileRes.ok) {
            const buf = await fileRes.arrayBuffer();
            const b64 = encodeBase64(new Uint8Array(buf));
            emailPayload.attachments.push({ filename: fileName, content: b64 });
          }
        } catch (e) {
          console.warn("Failed to fetch attachment:", url, e.message);
        }
      }
    }

    const result = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      // Invoices are never held back by the same-person spacing (server/lib/emailguard.ts).
      body: JSON.stringify({ ...(emailPayload), headers: { ...((emailPayload).headers || {}), 'X-PSA-Urgent': '1' } }),
    });

    const data = await result.json();
    if (!result.ok) {
      return Response.json({ error: data.message || 'Failed to send email' }, { status: 500 });
    }

    // Update invoice emailed flag + timestamp (consistent regardless of caller)
    if (invoice_id) {
      const emailUpdate = { emailed: true, emailed_at: new Date().toISOString() };
      try {
        const inv = await base44.asServiceRole.entities.Invoice.get(invoice_id);
        if (inv && (inv.status === 'Draft' || inv.status === 'New')) {
          emailUpdate.status = 'Sent';
        }
        await base44.asServiceRole.entities.Invoice.update(invoice_id, emailUpdate);
      } catch (_) { /* best-effort */ }
    }

    // Log to comms log for audit trail
    if (client_id || invoice?.client_id) {
      const logClientId = client_id || invoice?.client_id;
      base44.asServiceRole.entities.ClientCommsLog.create({
        client_id: logClientId,
        channel: 'Email',
        direction: 'Outbound',
        subject: finalSubject,
        body: typeof body === 'string' ? body : '',
        sent_at: new Date().toISOString(),
        related_entity_type: 'Invoice',
        related_entity_id: invoice_id || undefined,
        source: 'Auto - Email',
      }).catch(() => {});
    }

    return Response.json({ success: true, id: data.id });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
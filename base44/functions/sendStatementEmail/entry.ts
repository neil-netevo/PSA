import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { encodeBase64 } from 'https://deno.land/std@0.208.0/encoding/base64.ts';
import { checkQuietHours } from '../../shared/quietHours.ts';
import { isSafeFetchUrl } from '../../shared/urlValidation.ts';
import { companyFor, companyKey, loadCompanyProfiles } from '../../shared/company.ts';
import { invoiceOutstanding, isVoidInvoice } from '../../shared/invoiceStatus.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'manager', 'billing'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { client_id, company, email_to, attachment_urls, _skip_quiet_hours } = await req.json();
    if (!client_id || !email_to) {
      return Response.json({ error: 'Missing client_id or email_to' }, { status: 400 });
    }

    // Quiet hours check — queue if outside working hours
    const qh = await checkQuietHours(base44.asServiceRole, 'email', 'sendStatementEmail', { client_id, company, email_to, attachment_urls }, user?.email, _skip_quiet_hours);
    if (qh.queued) return Response.json({ success: true, queued: true, send_after: qh.send_after });

    // Generate the statement HTML by re-using the same logic inline
    const [client, invoices, companySettings] = await Promise.all([
      base44.asServiceRole.entities.Client.get(client_id).catch(() => null),
      base44.asServiceRole.entities.Invoice.filter({ client_id }),
      base44.asServiceRole.entities.AppSetting.filter({ category: 'company' }),
    ]);

    if (!client) return Response.json({ error: 'Client not found' }, { status: 404 });

    const co = {};
    // company: 'clickit' or 'netevo' lists only that company's invoices on its letterhead;
    // anything else lists them all on the current company's letterhead.
    const scope = company === 'clickit' || company === 'netevo' ? company : null;
    Object.assign(co, await companyFor(base44, scope || undefined));
    if (scope) {
      const { cutover } = await loadCompanyProfiles(base44);
      for (let i = invoices.length - 1; i >= 0; i--) if (companyKey(invoices[i], cutover) !== scope) invoices.splice(i, 1);
    }

    const companyName = co.company_name || 'Your Company';
    const companyAddress = (co.company_address || '').replace(/\n/g, '<br>');
    const companyPostcode = co.company_postcode || '';
    const companyPhone = co.company_phone || '';
    const companyEmail = co.company_email || '';
    const companySupportEmail = co.company_support_email || companyEmail;
    const companyWebsite = co.company_website || '';
    const companyFacebook = co.company_facebook || '';
    const companyLinkedIn = co.company_linkedin || '';
    const companyReg = co.company_reg_number || '';
    const companyVat = co.vat_registered ? (co.company_vat_number || '') : '';
    const logoUrl = co.company_logo_url || '';
    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL');

    invoices.sort((a, b) => (b.invoice_date || '').localeCompare(a.invoice_date || ''));

    let totalAmount = 0, totalPaid = 0, totalOutstanding = 0;

    const rows = invoices.map(inv => {
      const amount = parseFloat(inv.total) || 0;
      const paid = parseFloat(inv.amount_paid) || 0;
      // Paid, cancelled and written-off invoices (any spelling) owe nothing; void ones stay
      // listed for history but don't count towards the totals.
      const outstanding = invoiceOutstanding(inv);
      if (!isVoidInvoice(inv)) {
        totalAmount += amount;
        totalPaid += paid;
      }
      totalOutstanding += outstanding;

      const isOverdue = outstanding > 0 && (
        inv.status === 'Overdue' || (inv.due_date && new Date(inv.due_date) < new Date())
      );
      const isPaid = inv.status === 'Paid';
      const statusColor = isPaid ? '#16a34a' : isOverdue ? '#dc2626' : inv.status === 'Partial' ? '#d97706' : '#2563eb';
      const rowBg = isOverdue ? '#fff7f7' : 'white';
      const fmt = (v) => v ? new Date(v).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
      const fmtMoney = (n) => `£${n.toFixed(2)}`;

      return `
        <tr style="background:${rowBg};border-bottom:1px solid #e5e7eb;">
          <td style="padding:8px 10px;font-family:monospace;font-size:12px;color:#374151">${inv.invoice_number || inv.id.slice(0,8)}</td>
          <td style="padding:8px 10px;font-size:12px;color:#374151">${fmt(inv.invoice_date)}</td>
          <td style="padding:8px 10px;font-size:12px;color:${isOverdue ? '#dc2626' : '#374151'}">${fmt(inv.due_date)}</td>
          <td style="padding:8px 10px;font-size:12px;color:#374151;text-align:right">${fmtMoney(amount)}</td>
          <td style="padding:8px 10px;font-size:12px;color:#16a34a;text-align:right">${fmtMoney(paid)}</td>
          <td style="padding:8px 10px;font-size:13px;font-weight:600;color:${outstanding > 0 ? (isOverdue ? '#dc2626' : '#1d4ed8') : '#16a34a'};text-align:right">${fmtMoney(outstanding)}</td>
          <td style="padding:8px 10px;text-align:center">
            <span style="display:inline-block;padding:2px 8px;border-radius:9999px;font-size:10px;font-weight:600;color:${statusColor};background:${statusColor}18;border:1px solid ${statusColor}40">${inv.status || 'Unknown'}</span>
          </td>
        </tr>`;
    }).join('');

    const clientAddr = [client.address_line1, client.address_line2, client.city, client.county, client.postcode].filter(Boolean).join(', ');
    const statementDate = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const logoHtml = `<img src="${logoUrl}" alt="${companyName}" style="max-height:70px;max-width:200px;object-fit:contain;display:block;" />`;

    const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8">
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 13px; color: #1f2937; background: white; }
</style>
</head>
<body>
  <div style="background:#1e3a5f;padding:28px 36px 20px;display:flex;justify-content:space-between;align-items:flex-start;">
    <div>
      ${logoHtml}
      <div style="margin-top:10px;color:#94a3b8;font-size:11px;line-height:1.7;">
        ${companyAddress ? `<div>${companyAddress}</div>` : ''}
        ${companyPostcode ? `<div>${companyPostcode}</div>` : ''}
        ${companyPhone ? `<div>Tel: ${companyPhone}</div>` : ''}
        ${companySupportEmail ? `<div>${companySupportEmail}</div>` : ''}
        ${companyWebsite ? `<div>${companyWebsite}</div>` : ''}
        ${companyReg ? `<div>Co. Reg: ${companyReg}</div>` : ''}
        ${companyVat ? `<div>VAT: ${companyVat}</div>` : ''}
      </div>
    </div>
    <div style="text-align:right;">
      <div style="color:white;font-size:26px;font-weight:700;letter-spacing:-0.5px;">STATEMENT</div>
      <div style="color:#94a3b8;font-size:11px;margin-top:6px;">Date: ${statementDate}</div>
    </div>
  </div>

  <div style="background:#f8fafc;border-bottom:1px solid #e2e8f0;padding:18px 36px;display:flex;justify-content:space-between;align-items:flex-start;">
    <div>
      <div style="font-size:10px;color:#64748b;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:4px;">Prepared For</div>
      <div style="font-size:16px;font-weight:700;color:#1e3a5f;">${client.company_name || 'Unknown'}</div>
      ${clientAddr ? `<div style="font-size:11px;color:#64748b;margin-top:3px;">${clientAddr}</div>` : ''}
      ${client.email ? `<div style="font-size:11px;color:#64748b;">${client.email}</div>` : ''}
      ${client.phone ? `<div style="font-size:11px;color:#64748b;">${client.phone}</div>` : ''}
    </div>
    <div style="text-align:right;">
      <div style="font-size:10px;color:#64748b;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:4px;">Account Summary</div>
      <div style="font-size:22px;font-weight:800;color:${totalOutstanding > 0 ? '#dc2626' : '#16a34a'};">£${totalOutstanding.toFixed(2)}</div>
      <div style="font-size:10px;color:#64748b;margin-top:2px;">Total Outstanding</div>
    </div>
  </div>

  <div style="padding:24px 36px;">
    <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;">
      <thead>
        <tr style="background:#1e3a5f;">
          <th style="padding:10px;text-align:left;font-size:11px;color:#e2e8f0;font-weight:600;">INVOICE #</th>
          <th style="padding:10px;text-align:left;font-size:11px;color:#e2e8f0;font-weight:600;">DATE</th>
          <th style="padding:10px;text-align:left;font-size:11px;color:#e2e8f0;font-weight:600;">DUE DATE</th>
          <th style="padding:10px;text-align:right;font-size:11px;color:#e2e8f0;font-weight:600;">AMOUNT</th>
          <th style="padding:10px;text-align:right;font-size:11px;color:#e2e8f0;font-weight:600;">PAID</th>
          <th style="padding:10px;text-align:right;font-size:11px;color:#e2e8f0;font-weight:600;">OUTSTANDING</th>
          <th style="padding:10px;text-align:center;font-size:11px;color:#e2e8f0;font-weight:600;">STATUS</th>
        </tr>
      </thead>
      <tbody>
        ${rows || `<tr><td colspan="7" style="padding:24px;text-align:center;color:#9ca3af;">No invoices found.</td></tr>`}
      </tbody>
      <tfoot>
        <tr style="background:#f1f5f9;border-top:2px solid #1e3a5f;">
          <td colspan="3" style="padding:10px;font-size:12px;font-weight:700;color:#1e3a5f;">TOTALS</td>
          <td style="padding:10px;font-size:13px;font-weight:700;color:#1f2937;text-align:right;">£${totalAmount.toFixed(2)}</td>
          <td style="padding:10px;font-size:13px;font-weight:700;color:#16a34a;text-align:right;">£${totalPaid.toFixed(2)}</td>
          <td style="padding:10px;font-size:14px;font-weight:800;color:${totalOutstanding > 0 ? '#dc2626' : '#16a34a'};text-align:right;">£${totalOutstanding.toFixed(2)}</td>
          <td></td>
        </tr>
      </tfoot>
    </table>
  </div>

  <div style="margin:0 36px;padding:16px 0;border-top:1px solid #e5e7eb;">
    <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
      <div style="font-size:10px;color:#9ca3af;line-height:1.7;">
        <div>This statement was generated on ${statementDate}. Please contact us if you have any queries.</div>
        ${companySupportEmail ? `<div>Support: ${companySupportEmail}</div>` : ''}
        ${companyWebsite ? `<div>${companyWebsite}</div>` : ''}
      </div>
      <div style="font-size:10px;color:#9ca3af;text-align:right;line-height:1.7;">
        ${companyReg ? `<div>Co. Reg: ${companyReg}</div>` : ''}
        ${companyVat ? `<div>VAT No: ${companyVat}</div>` : ''}
        ${companyFacebook ? `<div>Facebook: ${companyFacebook}</div>` : ''}
        ${companyLinkedIn ? `<div>LinkedIn: ${companyLinkedIn}</div>` : ''}
      </div>
    </div>
  </div>
</body>
</html>`;

    // Send via Resend
    const resendKey = Deno.env.get('RESEND_API_KEY');
    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${companyName} <${fromEmail}>`,
        to: [email_to],
        subject: `Account Statement — ${client.company_name || [client.first_name, client.last_name].filter(Boolean).join(' ')}`,
        html,
        ...(attachment_urls?.length ? { attachments: await Promise.all(attachment_urls.filter(isSafeFetchUrl).map(async (url) => {
          const fileName = url.split("/").pop()?.split("?")[0] || "attachment";
          const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
          const buf = await r.arrayBuffer();
          const b64 = encodeBase64(new Uint8Array(buf));
          return { filename: fileName, content: b64 };
        })) } : {}),
      }),
    });

    const resendData = await resendRes.json();
    if (!resendRes.ok) {
      return Response.json({ error: resendData.message || 'Resend error' }, { status: 500 });
    }

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
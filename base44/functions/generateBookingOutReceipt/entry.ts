import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { companyFor } from '../../shared/company.ts';
import { publicBase } from '../../shared/campaign.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    // Allow service-role invokes; block non-staff direct calls
    const user = await base44.auth.me().catch(() => null);
    if (user && !['admin', 'manager', 'technician'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { ticket_id, payments, collection_notes } = await req.json();

    if (!ticket_id) return Response.json({ error: 'Missing ticket_id' }, { status: 400 });

    const [ticket, companySettings] = await Promise.all([
      base44.asServiceRole.entities.Ticket.get(ticket_id),
      base44.asServiceRole.entities.AppSetting.filter({ category: 'company' }),
    ]);

    if (!ticket) return Response.json({ error: 'Ticket not found' }, { status: 404 });

    const co = {};
    Object.assign(co, await companyFor(base44, ticket));

    const companyName    = co.company_name || 'Repair Shop';
    const companyPhone   = co.company_phone || '';
    const companyEmail   = co.company_support_email || co.company_email || '';
    const companyAddress = (co.company_address || '').replace(/\n/g, ', ');
    const logoUrl        = co.company_logo_url || '';

    // Fetch invoice
    let invoice = null;
    const invoices = await base44.asServiceRole.entities.Invoice.filter({ ticket_id });
    invoice = invoices.filter(i => i.status !== 'Cancelled').sort((a, b) => new Date(b.created_date) - new Date(a.created_date))[0] || null;

    // Fetch booking in for accessories
    let booking = null;
    if (ticket.booking_in_id) {
      booking = await base44.asServiceRole.entities.BookingIn.get(ticket.booking_in_id).catch(() => null);
    } else if (ticket.booking_ref) {
      const bks = await base44.asServiceRole.entities.BookingIn.filter({ booking_ref: ticket.booking_ref });
      booking = bks[0] || null;
    }

    // Fetch client
    let client = null;
    if (ticket.client_id) {
      client = await base44.asServiceRole.entities.Client.get(ticket.client_id).catch(() => null);
    }

    const origin = req.headers.get('origin') || req.headers.get('referer') || '';
    // Customers can only reach the public portal host, never the staff one.
    const baseUrl = publicBase() || (origin ? origin.replace(/\/$/, '').split('/').slice(0, 3).join('/') : '');

    const customerEmail = client?.email || booking?.customer_email || '';
    const scanUrl = customerEmail
      ? `${baseUrl}/portal?email=${encodeURIComponent(customerEmail)}`
      : `${baseUrl}/portal`;

    const reviewUrl = co.review_url || `${baseUrl}/portal`;
    const reviewQrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(reviewUrl)}&color=000000&bgcolor=ffffff&margin=4`;
    const portalQrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(scanUrl)}&color=000000&bgcolor=ffffff&margin=4`;

    const collectedDate = new Date().toLocaleDateString('en-GB', {
      day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    const accessories = (booking?.accessories || []);
    const paymentsHtml = (payments || [])
      .filter(p => p.method && parseFloat(p.amount) > 0)
      .map(p => `
        <tr>
          <td style="padding:4px 8px;font-size:13px;color:#374151;">${p.method}</td>
          <td style="padding:4px 8px;font-size:13px;font-weight:700;color:#111827;text-align:right;">£${parseFloat(p.amount).toFixed(2)}</td>
        </tr>
      `).join('');

    const totalPaid = (payments || []).reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
    const invoiceTotal = invoice?.total || 0;
    const changeDue = Math.max(0, totalPaid - invoiceTotal);

    const LABEL = 'font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#6b7280;margin-bottom:4px;';

    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  @page { size: A5 portrait; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 14px; color: #111827; background: white; max-width: 600px; margin: 0 auto; }
  table { border-collapse: collapse; }
</style>
</head>
<body>

<!-- Header -->
<table width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border-bottom:2px solid #4338ca;">
  <tr>
    <td style="padding:16px 20px;vertical-align:middle;width:25%;">
      ${logoUrl ? `<img src="${logoUrl}" style="max-height:80px;max-width:140px;object-fit:contain;" />` : ''}
    </td>
    <td style="padding:16px 20px;vertical-align:middle;width:75%;text-align:right;">
      <div style="color:#4338ca;font-size:20px;font-weight:900;letter-spacing:-0.3px;margin-bottom:4px;">${companyName}</div>
      ${companyPhone ? `<div style="color:#374151;font-size:16px;font-weight:600;margin-bottom:4px;">${companyPhone}</div>` : ''}
      <div style="color:#4338ca;font-size:13px;font-weight:700;letter-spacing:1px;margin-bottom:3px;">COLLECTION RECEIPT</div>
      <div style="color:#6b7280;font-size:10px;">${collectedDate}</div>
    </td>
  </tr>
</table>

<!-- Ticket ref + QR row -->
<table width="100%" cellpadding="0" cellspacing="0" style="border-bottom:1.5px solid #e5e7eb;">
  <tr>
    <td style="padding:16px 20px;vertical-align:middle;">
      <div style="${LABEL}">Ticket Reference</div>
      <div style="font-size:28px;font-weight:900;color:#4338ca;letter-spacing:2px;line-height:1.1;">${ticket.ticket_number || '—'}</div>
      ${ticket.booking_ref ? `<div style="font-size:11px;color:#6b7280;margin-top:4px;">Booking Ref: ${ticket.booking_ref}</div>` : ''}
      <div style="margin-top:10px;">
        <span style="display:inline-block;padding:4px 12px;border-radius:6px;font-size:12px;font-weight:700;background:#dcfce7;color:#16a34a;border:1px solid #86efac;">
          ✓ COLLECTED
        </span>
      </div>
    </td>
    <td style="width:160px;text-align:center;vertical-align:middle;padding:14px;border-left:1.5px solid #e5e7eb;">
      <img src="${portalQrUrl}" style="width:120px;height:120px;display:block;margin:0 auto;" />
      <div style="font-size:9px;color:#6b7280;margin-top:6px;text-align:center;line-height:1.4;">Scan to access<br/>your Client Portal</div>
    </td>
  </tr>
</table>

<!-- Customer + Device -->
<table width="100%" cellpadding="0" cellspacing="0" style="border-bottom:1.5px solid #e5e7eb;">
  <tr>
    <td style="padding:12px 20px;vertical-align:top;width:50%;">
      <div style="${LABEL}">Customer</div>
      <div style="font-size:14px;font-weight:700;color:#111827;">${client?.company_name || booking?.customer_name || ticket.title || '—'}</div>
      ${(client?.phone || booking?.customer_phone) ? `<div style="font-size:11px;color:#374151;margin-top:3px;">&#128222; ${client?.phone || booking?.customer_phone}</div>` : ''}
      ${(client?.mobile || booking?.customer_mobile) ? `<div style="font-size:11px;color:#374151;margin-top:2px;">&#128241; ${client?.mobile || booking?.customer_mobile}</div>` : ''}
    </td>
    <td style="padding:12px 20px;vertical-align:top;width:50%;border-left:1.5px solid #e5e7eb;">
      <div style="${LABEL}">Device</div>
      <div style="font-size:14px;font-weight:700;color:#111827;">${[booking?.asset_make, booking?.asset_model].filter(Boolean).join(' ') || booking?.asset_name || '—'}</div>
      ${booking?.asset_serial ? `<div style="font-size:11px;color:#6b7280;font-family:monospace;margin-top:3px;">S/N: ${booking.asset_serial}</div>` : ''}
      <div style="font-size:11px;color:#374151;margin-top:2px;">${ticket.title || ''}</div>
    </td>
  </tr>
</table>

${accessories.length > 0 ? `
<!-- Accessories -->
<div style="padding:12px 20px;border-bottom:1.5px solid #e5e7eb;">
  <div style="${LABEL}">Items Returned With Device</div>
  ${accessories.map(a => `<div style="font-size:13px;color:#111827;padding:2px 0;">&#10003; ${a}</div>`).join('')}
</div>
` : ''}

${collection_notes ? `
<!-- Collection Notes -->
<div style="padding:12px 20px;border-bottom:1.5px solid #e5e7eb;border-left:4px solid #ef4444;">
  <div style="${LABEL}color:#111827;">⚠ Important Collection Notes</div>
  <div style="font-size:13px;color:#111827;white-space:pre-wrap;margin-top:4px;">${collection_notes.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</div>
</div>
` : ''}

${invoice ? `
<!-- Payment -->
<div style="padding:12px 20px;border-bottom:1.5px solid #e5e7eb;">
  <div style="${LABEL}">Payment Summary</div>
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr>
      <td style="padding:4px 8px;font-size:12px;color:#6b7280;">Invoice Total</td>
      <td style="padding:4px 8px;font-size:12px;color:#374151;text-align:right;">£${(invoice.total || 0).toFixed(2)}</td>
    </tr>
    ${paymentsHtml}
    ${changeDue > 0 ? `
    <tr style="border-top:1px solid #e5e7eb;">
      <td style="padding:6px 8px;font-size:13px;font-weight:700;color:#92400e;">Change Due</td>
      <td style="padding:6px 8px;font-size:13px;font-weight:700;color:#92400e;text-align:right;">£${changeDue.toFixed(2)}</td>
    </tr>` : ''}
    <tr style="border-top:2px solid #e5e7eb;">
      <td style="padding:6px 8px;font-size:14px;font-weight:900;color:#16a34a;">PAID</td>
      <td style="padding:6px 8px;font-size:14px;font-weight:900;color:#16a34a;text-align:right;">£${Math.min(totalPaid, invoiceTotal).toFixed(2)}</td>
    </tr>
  </table>
</div>
` : ''}

<!-- Review request -->
<table width="100%" cellpadding="0" cellspacing="0" style="border-bottom:1.5px solid #e5e7eb;">
  <tr>
    <td style="padding:14px 20px;vertical-align:middle;">
      <div style="font-size:14px;font-weight:700;color:#111827;margin-bottom:4px;">&#11088; Enjoyed our service?</div>
      <div style="font-size:12px;color:#374151;line-height:1.5;">We'd love to hear from you!<br/>Scan the QR code or visit the link below<br/>to leave us a Google Review —<br/>it really helps our small business.</div>
      <div style="margin-top:8px;"><a href="https://g.page/r/CXSc6fTL-0m0EBM/review" style="font-size:11px;color:#4338ca;font-weight:600;">g.page/r/CXSc6fTL-0m0EBM/review</a></div>
    </td>
    <td style="width:110px;text-align:center;vertical-align:middle;padding:14px;border-left:1.5px solid #e5e7eb;">
      <img src="https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent('https://g.page/r/CXSc6fTL-0m0EBM/review')}&color=000000&bgcolor=ffffff&margin=4" style="width:90px;height:90px;display:block;margin:0 auto;" />
      <div style="font-size:9px;color:#6b7280;margin-top:4px;">Leave a Google Review</div>
    </td>
  </tr>
</table>

<!-- Footer -->
<table width="100%" cellpadding="0" cellspacing="0">
  <tr>
    <td style="padding:10px 20px;vertical-align:middle;">
      <div style="font-size:11px;font-weight:700;color:#374151;">${companyName}</div>
      ${companyPhone ? `<div style="font-size:10px;color:#374151;">${companyPhone}</div>` : ''}
      ${companyEmail ? `<div style="font-size:10px;color:#374151;">${companyEmail}</div>` : ''}
      ${companyAddress ? `<div style="font-size:10px;color:#374151;">${companyAddress}</div>` : ''}
    </td>
    <td style="padding:10px 20px;text-align:right;vertical-align:middle;">
      <div style="font-size:9px;color:#6b7280;">Thank you for choosing us<br/>Please retain this receipt</div>
    </td>
  </tr>
</table>

</body>
</html>`;

    return Response.json({ success: true, html });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
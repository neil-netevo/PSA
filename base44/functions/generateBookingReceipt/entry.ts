import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { companyFor } from '../../shared/company.ts';
import { publicBase } from '../../shared/campaign.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    // Allow service-role invokes (from sendBookingReceipt); block non-staff direct calls
    const user = await base44.auth.me().catch(() => null);
    if (user && !['admin', 'manager', 'technician'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { booking_id } = await req.json();

    if (!booking_id) return Response.json({ error: 'Missing booking_id' }, { status: 400 });

    const [booking, companySettings, bookingSettings] = await Promise.all([
      base44.asServiceRole.entities.BookingIn.get(booking_id),
      base44.asServiceRole.entities.AppSetting.filter({ category: 'company' }),
      base44.asServiceRole.entities.AppSetting.filter({ category: 'booking_in' }),
    ]);

    if (!booking) return Response.json({ error: 'Booking not found' }, { status: 404 });

    const co = {};
    Object.assign(co, await companyFor(base44, booking));

    const bs = {};
    bookingSettings.forEach(s => {
      try { bs[s.key] = JSON.parse(s.value); } catch { bs[s.key] = s.value; }
    });

    const companyName = co.company_name || 'Repair Shop';
    const companyPhone = co.company_phone || '';
    const companyEmail = co.company_support_email || co.company_email || '';
    const companyAddress = (co.company_address || '').replace(/\n/g, ', ');
    const logoUrl = co.company_logo_url || '';

    const origin = req.headers.get('origin') || req.headers.get('referer') || '';
    // Customers can only reach the public portal host, never the staff one.
    const baseUrl = publicBase() || (origin ? origin.replace(/\/$/, '').split('/').slice(0, 3).join('/') : '');
    const scanUrl = booking.customer_email
      ? `${baseUrl}/portal?email=${encodeURIComponent(booking.customer_email)}`
      : `${baseUrl}/portal`;

    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(scanUrl)}&color=000000&bgcolor=ffffff&margin=4`;

    const priorityBadge = booking.priority === 'Urgent' ? '🔴 URGENT' :
      booking.priority === 'High' ? '🟠 HIGH' : '🟢 NORMAL';

    const priorityBg = booking.priority === 'Urgent' ? '#fef2f2' : booking.priority === 'High' ? '#fff7ed' : '#f0fdf4';
    const priorityColor = booking.priority === 'Urgent' ? '#dc2626' : booking.priority === 'High' ? '#ea580c' : '#16a34a';
    const priorityBorder = booking.priority === 'Urgent' ? '#fca5a5' : booking.priority === 'High' ? '#fed7aa' : '#86efac';

    const accessories = (booking.accessories || []).join(', ') || 'None';
    const damageItems = (booking.damage_items || []).join(', ') || 'None noted';

    const bookedDate = new Date(booking.created_date || new Date()).toLocaleDateString('en-GB', {
      day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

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
<table width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border-bottom:2px solid #1a3050;">
  <tr>
    <td style="padding:16px 20px;vertical-align:middle;width:25%;">
      ${logoUrl ? `<img src="${logoUrl}" style="max-height:80px;max-width:140px;object-fit:contain;" />` : ''}
    </td>
    <td style="padding:16px 20px;vertical-align:middle;width:75%;text-align:right;">
      <div style="color:#1a3050;font-size:20px;font-weight:900;letter-spacing:-0.3px;margin-bottom:4px;">${companyName}</div>
      ${companyPhone ? `<div style="color:#374151;font-size:16px;font-weight:600;margin-bottom:4px;">${companyPhone}</div>` : ''}
      <div style="color:#1a3050;font-size:13px;font-weight:700;letter-spacing:1px;margin-bottom:3px;">REPAIR RECEIPT</div>
      <div style="color:#6b7280;font-size:10px;">${bookedDate}</div>
    </td>
  </tr>
</table>

<!-- Ref + QR row -->
<table width="100%" cellpadding="0" cellspacing="0" style="border-bottom:1.5px solid #e5e7eb;">
  <tr>
    <td style="padding:16px 20px;vertical-align:middle;">
      <div style="${LABEL}">Booking Reference</div>
      <div style="font-size:28px;font-weight:900;color:#1a3050;letter-spacing:2px;line-height:1.1;">${booking.booking_ref || '—'}</div>
      <div style="margin-top:10px;">
        <span style="display:inline-block;padding:4px 12px;border-radius:6px;font-size:12px;font-weight:700;background:${priorityBg};color:${priorityColor};border:1px solid ${priorityBorder};">
          ${priorityBadge}
        </span>
        ${(booking.priority_extra_charge || 0) > 0
          ? `<div style="font-size:11px;color:#92400e;margin-top:4px;">+£${booking.priority_extra_charge} priority charge</div>`
          : ''}
      </div>
      ${booking.ticket_id ? `<div style="margin-top:10px;font-size:11px;font-weight:700;color:#16a34a;">✓ Ticket logged in system</div>` : ''}
    </td>
    <td style="width:170px;text-align:center;vertical-align:middle;padding:14px;border-left:1.5px solid #e5e7eb;">
      <img src="${qrUrl}" style="width:140px;height:140px;display:block;margin:0 auto;" />
      <div style="font-size:9px;color:#6b7280;margin-top:6px;text-align:center;line-height:1.4;">Scan to track<br/>your repair</div>
    </td>
  </tr>
</table>

<!-- Customer + Device -->
<table width="100%" cellpadding="0" cellspacing="0" style="border-bottom:1.5px solid #e5e7eb;">
  <tr>
    <td style="padding:12px 20px;vertical-align:top;width:50%;">
      <div style="${LABEL}">Customer</div>
      <div style="font-size:15px;font-weight:700;color:#111827;">${booking.customer_name || '—'}</div>
      ${booking.customer_phone ? `<div style="font-size:12px;color:#374151;margin-top:3px;">&#128222; ${booking.customer_phone}</div>` : ''}
      ${booking.customer_mobile ? `<div style="font-size:12px;color:#374151;margin-top:2px;">&#128241; ${booking.customer_mobile}</div>` : ''}
      ${booking.customer_email ? `<div style="font-size:12px;color:#374151;margin-top:2px;">${booking.customer_email}</div>` : ''}
    </td>
    <td style="padding:12px 20px;vertical-align:top;width:50%;border-left:1.5px solid #e5e7eb;">
      <div style="${LABEL}">Device</div>
      <div style="font-size:15px;font-weight:700;color:#111827;">${[booking.asset_make, booking.asset_model].filter(Boolean).join(' ') || booking.asset_name || '—'}</div>
      ${booking.asset_serial ? `<div style="font-size:11px;color:#6b7280;font-family:monospace;margin-top:3px;">S/N: ${booking.asset_serial}</div>` : ''}
      <div style="font-size:12px;color:#374151;margin-top:2px;">Condition: <strong>${booking.asset_condition || '—'}</strong></div>
    </td>
  </tr>
</table>

<!-- Problem -->
<div style="padding:12px 20px;border-bottom:1.5px solid #e5e7eb;">
  <div style="${LABEL}">Reported Problem</div>
  <div style="font-size:13px;color:#111827;line-height:1.6;white-space:pre-wrap;">${(booking.problem_description || '—').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</div>
</div>

<!-- Damage + Accessories -->
<table width="100%" cellpadding="0" cellspacing="0" style="border-bottom:1.5px solid #e5e7eb;">
  <tr>
    <td style="padding:12px 20px;vertical-align:top;width:50%;">
      <div style="${LABEL}">Damage Noted</div>
      <div style="font-size:13px;color:#374151;line-height:1.5;">${damageItems}</div>
      ${booking.damage_notes ? `<div style="font-size:12px;color:#6b7280;margin-top:4px;font-style:italic;">${booking.damage_notes.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</div>` : ''}
    </td>
    <td style="padding:12px 20px;vertical-align:top;width:50%;border-left:1.5px solid #e5e7eb;">
      <div style="${LABEL}">Items Left With Us</div>
      <div style="font-size:13px;color:#374151;line-height:1.5;">${accessories}</div>
    </td>
  </tr>
</table>

<!-- Footer -->
<table width="100%" cellpadding="0" cellspacing="0" style="border-top:1.5px solid #e5e7eb;">
  <tr>
    <td style="padding:10px 20px;vertical-align:middle;">
      <div style="font-size:11px;font-weight:700;color:#374151;">${companyName}</div>
      ${companyPhone ? `<div style="font-size:10px;color:#374151;">${companyPhone}</div>` : ''}
      ${companyEmail ? `<div style="font-size:10px;color:#374151;">${companyEmail}</div>` : ''}
      ${companyAddress ? `<div style="font-size:10px;color:#374151;">${companyAddress}</div>` : ''}
    </td>
    <td style="padding:10px 20px;text-align:right;vertical-align:middle;">
      <div style="font-size:9px;color:#6b7280;">T&amp;Cs accepted by customer &#10003;<br/>Please retain this receipt</div>
    </td>
  </tr>
</table>

</body>
</html>`;

    return Response.json({ success: true, html, booking_ref: booking.booking_ref });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
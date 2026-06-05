import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { booking_id } = await req.json();

    if (!booking_id) return Response.json({ error: 'Missing booking_id' }, { status: 400 });

    const [booking, companySettings, bookingSettings] = await Promise.all([
      base44.asServiceRole.entities.BookingIn.get(booking_id),
      base44.asServiceRole.entities.AppSetting.filter({ category: 'company' }),
      base44.asServiceRole.entities.AppSetting.filter({ category: 'booking_in' }),
    ]);

    if (!booking) return Response.json({ error: 'Booking not found' }, { status: 404 });

    const co = {};
    companySettings.forEach(s => { co[s.key] = s.value; });

    const bs = {};
    bookingSettings.forEach(s => {
      try { bs[s.key] = JSON.parse(s.value); } catch { bs[s.key] = s.value; }
    });

    const receiptCodeType = bs.receipt_code_type || 'qr';

    const companyName = co.company_name || 'Repair Shop';
    const companyPhone = co.company_phone || '';
    const companyEmail = co.company_support_email || co.company_email || '';
    const companyAddress = (co.company_address || '').replace(/\n/g, ', ');
    const logoUrl = co.company_logo_url || '';

    const scanRef = encodeURIComponent(booking.booking_ref || booking.id);

    // Build the scan URL — points to public ticket status page
    const appId = Deno.env.get('BASE44_APP_ID') || '';
    const ticketId = booking.ticket_id || '';
    const baseUrl = appId ? `https://${appId}.base44.app` : '';
    const scanUrl = ticketId && baseUrl
      ? `${baseUrl}/ticket-status/${ticketId}`
      : booking.booking_ref || booking.id;

    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(scanUrl)}`;
    // Barcode (Code 128 via bwipjs CDN — inline SVG approach via chart API)
    const barcodeData = encodeURIComponent(booking.booking_ref || booking.id);
    const barcodeUrl = `https://bwipjs-api.metafloor.com/?bcid=code128&text=${barcodeData}&scale=2&height=10&includetext&textxalign=center`;

    const codeImageHtml = receiptCodeType === 'barcode'
      ? `<img src="${barcodeUrl}" style="max-width:220px;height:60px;display:block;" />
         <div style="font-size:9px;color:#333;margin-top:2px;text-align:center;font-family:monospace;">${booking.booking_ref || booking.id}</div>`
      : `<img src="${qrUrl}" style="width:100px;height:100px;" />
         <div style="font-size:9px;color:#94a3b8;margin-top:2px;text-align:center;">Scan for status</div>`;

    const priorityBadge = booking.priority === 'Urgent' ? '🔴 URGENT' :
      booking.priority === 'High' ? '🟠 HIGH' : '🟢 NORMAL';

    const accessories = (booking.accessories || []).join(', ') || 'None';
    const damageItems = (booking.damage_items || []).join(', ') || 'None noted';

    const bookedDate = new Date(booking.created_date || new Date()).toLocaleDateString('en-GB', {
      day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: A5 portrait; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, sans-serif; font-size: 13px; color: #1f2937; background: white; }
</style>
</head>
<body>
  <div style="background:#1e3a5f;padding:20px 24px 16px;display:flex;justify-content:space-between;align-items:center;">
    ${logoUrl ? `<img src="${logoUrl}" style="max-height:50px;max-width:140px;object-fit:contain;" />` : `<div style="color:white;font-size:18px;font-weight:700;">${companyName}</div>`}
    <div style="text-align:right;color:white;">
      <div style="font-size:18px;font-weight:700;letter-spacing:-0.3px;">REPAIR RECEIPT</div>
      <div style="font-size:10px;color:#94a3b8;margin-top:2px;">${bookedDate}</div>
    </div>
  </div>

  <div style="display:flex;gap:16px;padding:16px 24px;border-bottom:1px solid #e5e7eb;">
    <div style="flex:1;">
      <div style="font-size:10px;color:#64748b;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">Booking Reference</div>
      <div style="font-size:26px;font-weight:800;color:#1e3a5f;letter-spacing:1px;">${booking.booking_ref || '—'}</div>
      <div style="margin-top:8px;">
        <span style="display:inline-block;padding:3px 10px;border-radius:9999px;font-size:11px;font-weight:600;background:#f1f5f9;color:#475569;">Priority: ${priorityBadge}</span>
        ${(booking.priority_extra_charge || 0) > 0 ? `<span style="display:inline-block;padding:3px 10px;border-radius:9999px;font-size:11px;font-weight:600;background:#fef9c3;color:#92400e;margin-left:4px;">+£${booking.priority_extra_charge} priority charge</span>` : ''}
      </div>
    </div>
    <div style="text-align:center;margin-top:4px;">
      <div style="margin-top:8px;">${codeImageHtml}</div>
    </div>
  </div>

  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:16px 24px;border-bottom:1px solid #e5e7eb;">
    <div>
      <div style="font-size:10px;color:#64748b;text-transform:uppercase;letter-spacing:.04em;margin-bottom:6px;">Customer</div>
      <div style="font-size:13px;font-weight:600;color:#1f2937;">${booking.customer_name || '—'}</div>
      ${booking.customer_phone ? `<div style="font-size:12px;color:#64748b;margin-top:2px;">📞 ${booking.customer_phone}</div>` : ''}
      ${booking.customer_mobile ? `<div style="font-size:12px;color:#64748b;margin-top:2px;">📱 ${booking.customer_mobile}</div>` : ''}
      ${booking.customer_email ? `<div style="font-size:12px;color:#64748b;">${booking.customer_email}</div>` : ''}
    </div>
    <div>
      <div style="font-size:10px;color:#64748b;text-transform:uppercase;letter-spacing:.04em;margin-bottom:6px;">Device</div>
      <div style="font-size:13px;font-weight:600;color:#1f2937;">${booking.asset_name || '—'}</div>
      ${booking.asset_make || booking.asset_model ? `<div style="font-size:12px;color:#64748b;">${[booking.asset_make, booking.asset_model].filter(Boolean).join(' ')}</div>` : ''}
      ${booking.asset_serial ? `<div style="font-size:11px;color:#9ca3af;font-family:monospace;">S/N: ${booking.asset_serial}</div>` : ''}
      <div style="font-size:11px;color:#64748b;margin-top:2px;">Condition: ${booking.asset_condition || '—'}</div>
    </div>
  </div>

  <div style="padding:12px 24px;border-bottom:1px solid #e5e7eb;">
    <div style="font-size:10px;color:#64748b;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">Reported Problem</div>
    <div style="font-size:12px;color:#374151;line-height:1.5;">${booking.problem_description || '—'}</div>
  </div>

  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:12px 24px;border-bottom:1px solid #e5e7eb;">
    <div>
      <div style="font-size:10px;color:#64748b;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">Damage Noted</div>
      <div style="font-size:12px;color:#374151;">${damageItems}</div>
    </div>
    <div>
      <div style="font-size:10px;color:#64748b;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">Items Left</div>
      <div style="font-size:12px;color:#374151;">${accessories}</div>
    </div>
  </div>

  ${booking.ticket_id ? `
  <div style="background:#f0fdf4;border:1px solid #86efac;padding:10px 24px;margin:12px 24px;border-radius:8px;">
    <div style="font-size:10px;color:#166534;font-weight:600;">✓ TICKET CREATED</div>
    <div style="font-size:11px;color:#16a34a;margin-top:2px;">Your repair has been logged in our system.</div>
  </div>` : ''}

  <div style="padding:12px 24px;background:#f8fafc;">
    <div style="font-size:10px;color:#64748b;margin-bottom:4px;">T&Cs accepted by customer ✓</div>
    <div style="display:flex;justify-content:space-between;font-size:10px;color:#94a3b8;">
      <div>
        <div style="font-weight:600;color:#64748b;">${companyName}</div>
        ${companyEmail ? `<div>${companyEmail}</div>` : ''}
        ${companyPhone ? `<div>${companyPhone}</div>` : ''}
      </div>
    </div>
  </div>
</body>
</html>`;

    return Response.json({ success: true, html, booking_ref: booking.booking_ref });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
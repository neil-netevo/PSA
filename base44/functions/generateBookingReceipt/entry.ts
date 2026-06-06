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
    const baseUrl = appId ? `https://${appId}.base44.app` : 'https://app.base44.com';
    const scanUrl = ticketId
      ? `${baseUrl}/ticket-status/${ticketId}`
      : `${baseUrl}/ticket-status/${booking.booking_ref || booking.id}`;

    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(scanUrl)}&color=000000&bgcolor=ffffff&margin=4`;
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
  body { font-family: 'Arial', sans-serif; font-size: 14px; color: #111827; background: white; }
  .label { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #6b7280; margin-bottom: 4px; }
  .section { padding: 12px 20px; border-bottom: 1.5px solid #e5e7eb; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
</style>
</head>
<body>

  <!-- Header bar: centred company name + Repair Receipt, no border -->
  <div style="background:#1a3050;padding:20px 20px 16px;text-align:center;">
    ${logoUrl
      ? `<img src="${logoUrl}" style="max-height:50px;max-width:160px;object-fit:contain;display:block;margin:0 auto 6px;" />`
      : `<div style="color:white;font-size:20px;font-weight:900;letter-spacing:-0.3px;">${companyName}</div>`
    }
    <div style="color:#93c5fd;font-size:13px;font-weight:700;letter-spacing:1px;margin-top:4px;">REPAIR RECEIPT</div>
    <div style="color:#64a3d8;font-size:10px;margin-top:3px;">${bookedDate}</div>
  </div>

  <!-- Ref + QR row -->
  <div style="display:flex;align-items:stretch;border-bottom:1.5px solid #e5e7eb;">
    <!-- Left: ref + priority -->
    <div style="flex:1;padding:16px 20px;background:#ffffff;">
      <div class="label">Booking Reference</div>
      <div style="font-size:28px;font-weight:900;color:#1a3050;letter-spacing:2px;line-height:1.1;">${booking.booking_ref || '—'}</div>
      <div style="margin-top:10px;">
        <span style="display:inline-block;padding:4px 12px;border-radius:6px;font-size:12px;font-weight:700;
          background:${booking.priority === 'Urgent' ? '#fef2f2' : booking.priority === 'High' ? '#fff7ed' : '#f0fdf4'};
          color:${booking.priority === 'Urgent' ? '#dc2626' : booking.priority === 'High' ? '#ea580c' : '#16a34a'};
          border:1px solid ${booking.priority === 'Urgent' ? '#fca5a5' : booking.priority === 'High' ? '#fed7aa' : '#86efac'};">
          ${priorityBadge}
        </span>
        ${(booking.priority_extra_charge || 0) > 0
          ? `<div style="font-size:11px;color:#92400e;margin-top:4px;">+£${booking.priority_extra_charge} priority charge</div>`
          : ''}
      </div>
      ${booking.ticket_id ? `<div style="margin-top:10px;font-size:11px;font-weight:700;color:#16a34a;">✓ Ticket logged in system</div>` : ''}
    </div>
    <!-- Right: QR code — large and printable -->
    <div style="width:170px;background:#ffffff;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:14px;border-left:1.5px solid #e5e7eb;">
      <img src="${qrUrl}" style="width:140px;height:140px;display:block;" crossorigin="anonymous" onerror="this.style.display='none';this.nextSibling.style.display='block';" /><div style="display:none;width:140px;height:140px;background:#f3f4f6;border:1px solid #e5e7eb;display:flex;align-items:center;justify-content:center;font-size:10px;color:#6b7280;text-align:center;padding:8px;">${booking.booking_ref || booking.id}</div>
      <div style="font-size:9px;color:#6b7280;margin-top:6px;text-align:center;line-height:1.4;">Scan to track<br/>your repair</div>
    </div>
  </div>

  <!-- Customer + Device -->
  <div class="section grid2">
    <div>
      <div class="label">Customer</div>
      <div style="font-size:15px;font-weight:700;color:#111827;">${booking.customer_name || '—'}</div>
      ${booking.customer_phone ? `<div style="font-size:12px;color:#374151;margin-top:3px;">📞 ${booking.customer_phone}</div>` : ''}
      ${booking.customer_mobile ? `<div style="font-size:12px;color:#374151;margin-top:2px;">📱 ${booking.customer_mobile}</div>` : ''}
      ${booking.customer_email ? `<div style="font-size:12px;color:#374151;margin-top:2px;">${booking.customer_email}</div>` : ''}
    </div>
    <div>
      <div class="label">Device</div>
      <div style="font-size:15px;font-weight:700;color:#111827;">${[booking.asset_make, booking.asset_model].filter(Boolean).join(' ') || booking.asset_name || '—'}</div>
      ${booking.asset_serial ? `<div style="font-size:11px;color:#6b7280;font-family:monospace;margin-top:3px;">S/N: ${booking.asset_serial}</div>` : ''}
      <div style="font-size:12px;color:#374151;margin-top:2px;">Condition: <strong>${booking.asset_condition || '—'}</strong></div>
    </div>
  </div>

  <!-- Problem -->
  <div class="section">
    <div class="label">Reported Problem</div>
    <div style="font-size:13px;color:#111827;line-height:1.6;">${booking.problem_description || '—'}</div>
  </div>

  <!-- Damage + Items -->
  <div class="section grid2">
    <div>
      <div class="label">Damage Noted</div>
      <div style="font-size:13px;color:#374151;line-height:1.5;">${damageItems}</div>
    </div>
    <div>
      <div class="label">Items Left With Us</div>
      <div style="font-size:13px;color:#374151;line-height:1.5;">${accessories}</div>
    </div>
  </div>

  <!-- Footer -->
  <div style="padding:10px 20px;background:#ffffff;display:flex;justify-content:space-between;align-items:center;border-top:1.5px solid #e5e7eb;">
    <div style="font-size:10px;color:#374151;">
      <div style="font-weight:700;font-size:11px;">${companyName}</div>
      ${companyPhone ? `<div>${companyPhone}</div>` : ''}
      ${companyEmail ? `<div>${companyEmail}</div>` : ''}
      ${companyAddress ? `<div>${companyAddress}</div>` : ''}
    </div>
    <div style="font-size:9px;color:#6b7280;text-align:right;max-width:140px;">T&amp;Cs accepted by customer ✓<br/>Please retain this receipt</div>
  </div>

</body>
</html>`;

    return Response.json({ success: true, html, booking_ref: booking.booking_ref });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
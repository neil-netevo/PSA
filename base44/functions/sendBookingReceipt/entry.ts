import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { checkQuietHours } from '../../shared/quietHours.ts';
import { companyFor } from '../../shared/company.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'manager', 'technician'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { booking_id, email_to, _skip_quiet_hours } = await req.json();

    if (!booking_id || !email_to) {
      return Response.json({ error: 'Missing booking_id or email_to' }, { status: 400 });
    }

    // Quiet hours check — queue if outside working hours
    const qh = await checkQuietHours(base44.asServiceRole, 'email', 'sendBookingReceipt', { booking_id, email_to }, undefined, _skip_quiet_hours);
    if (qh.queued) return Response.json({ success: true, queued: true, send_after: qh.send_after });

    // Generate receipt HTML
    const receiptRes = await base44.asServiceRole.functions.invoke('generateBookingReceipt', { booking_id });
    // asServiceRole.functions.invoke returns the parsed JSON body directly
    const receiptData = receiptRes?.data || receiptRes;
    const { html, booking_ref } = receiptData;

    const companySettings = await base44.asServiceRole.entities.AppSetting.filter({ category: 'company' });
    const co = {};
    Object.assign(co, await companyFor(base44));
    const companyName = co.company_name || 'Repair Shop';
    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL');

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${companyName} <${fromEmail}>`,
        to: [email_to],
        subject: `Your Repair Booking – ${booking_ref}`,
        html,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      return Response.json({ error: `Email failed: ${err}` }, { status: 500 });
    }

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
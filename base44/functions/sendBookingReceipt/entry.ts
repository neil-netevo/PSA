import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { booking_id, email_to } = await req.json();

    if (!booking_id || !email_to) {
      return Response.json({ error: 'Missing booking_id or email_to' }, { status: 400 });
    }

    // Generate receipt HTML
    const receiptRes = await base44.asServiceRole.functions.invoke('generateBookingReceipt', { booking_id });
    // asServiceRole.functions.invoke returns the parsed JSON body directly
    const receiptData = receiptRes?.data || receiptRes;
    const { html, booking_ref } = receiptData;

    const companySettings = await base44.asServiceRole.entities.AppSetting.filter({ category: 'company' });
    const co = {};
    companySettings.forEach(s => { co[s.key] = s.value; });
    const companyName = co.company_name || 'Repair Shop';
    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL') || 'noreply@example.com';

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
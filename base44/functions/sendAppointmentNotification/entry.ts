import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { Resend } from 'npm:resend@4.0.0';
import { checkQuietHours } from '../../shared/quietHours.ts';
import { companyFor, companyLine } from '../../shared/company.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { appointment_id, channel, _skip_quiet_hours } = await req.json();
  if (!appointment_id || !channel) return Response.json({ error: 'Missing params' }, { status: 400 });

  // Quiet hours check — queue if outside working hours
  const qhChannel = channel === 'sms' ? 'sms' : 'email';
  const qh = await checkQuietHours(base44.asServiceRole, qhChannel, 'sendAppointmentNotification', { appointment_id, channel }, user?.email, _skip_quiet_hours);
  if (qh.queued) return Response.json({ success: true, queued: true, send_after: qh.send_after });

  const appointments = await base44.asServiceRole.entities.Appointment.filter({ id: appointment_id });
  const appt = appointments[0];
  if (!appt) return Response.json({ error: 'Appointment not found' }, { status: 404 });

  let clientRecord = null;
  if (appt.client_id) {
    const clients = await base44.asServiceRole.entities.Client.filter({ id: appt.client_id });
    clientRecord = clients[0] || null;
  }

  const startDate = new Date(appt.start_time);
  const endDate = new Date(appt.end_time);
  const dateStr = startDate.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const startStr = startDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const endStr = endDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  const clientName = clientRecord?.company_name || clientRecord?.first_name || 'Customer';
  const addressLine = appt.address ? `\nAddress: ${appt.address}` : '';
  const engineerLine = appt.assigned_to ? `\nEngineer: ${appt.assigned_to}` : '';

  const co = await companyFor(base44);
  const smsBody = `Hi ${clientName}, your appointment "${appt.title}" has been rescheduled to ${dateStr} at ${startStr}–${endStr}.${addressLine}${engineerLine} - ${co.company_trading_name}`;

  const emailSubject = `Appointment Rescheduled – ${appt.title}`;
  const emailBody = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
      <h2 style="color:#1e40af">Appointment Rescheduled</h2>
      <p>Hi ${clientName},</p>
      <p>Your appointment has been rescheduled. Please see the updated details below:</p>
      <div style="background:#f1f5f9;border-radius:8px;padding:16px;margin:16px 0;">
        <p style="margin:0 0 8px"><strong>Appointment:</strong> ${appt.title}</p>
        <p style="margin:0 0 8px"><strong>Date:</strong> ${dateStr}</p>
        <p style="margin:0 0 8px"><strong>Time:</strong> ${startStr} – ${endStr}</p>
        ${appt.address ? `<p style="margin:0 0 8px"><strong>Address:</strong> ${appt.address}</p>` : ''}
        ${appt.assigned_to ? `<p style="margin:0"><strong>Engineer:</strong> ${appt.assigned_to}</p>` : ''}
      </div>
      <p>If you have any questions, please don't hesitate to contact us.</p>
      <p style="color:#64748b;font-size:12px;">${companyLine(co)}</p>
    </div>`;

  const results = { sms: null, email: null };

  // SMS
  if ((channel === 'sms' || channel === 'both') && clientRecord?.mobile) {
    const accountSid = Deno.env.get('TWILIO_ACCOUNT_SID');
    const authToken = Deno.env.get('TWILIO_AUTH_TOKEN');
    const fromNumber = Deno.env.get('TWILIO_PHONE_NUMBER');
    const toNumber = clientRecord.mobile.replace(/\s/g, '');
    const twilioRes = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: 'POST',
        headers: {
          'Authorization': 'Basic ' + btoa(`${accountSid}:${authToken}`),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ From: fromNumber, To: toNumber, Body: smsBody }),
      }
    );
    results.sms = twilioRes.ok ? 'sent' : 'failed';
  }

  // Email
  if ((channel === 'email' || channel === 'both') && clientRecord?.email) {
    const resend = new Resend(Deno.env.get('RESEND_API_KEY'));
    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL');
    const emailRes = await resend.emails.send({
      from: `${co.company_trading_name} <${fromEmail}>`,
      to: clientRecord.email,
      subject: emailSubject,
      html: emailBody,
    });
    results.email = emailRes.error ? 'failed' : 'sent';
  }

  return Response.json({ success: true, results });
});
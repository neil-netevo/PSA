/**
 * Scheduled function — runs every 5 minutes.
 * 1. Sends engineer reminder notifications 30 mins before appointment.
 * 2. Sends a client SMS/email communication note on the morning of the appointment (8:30am).
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor, companyLine } from '../../shared/company.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const co = await companyFor(base44);
    // Allow scheduled (no-user) calls; block non-staff direct HTTP calls
    const user = await base44.auth.me().catch(() => null);
    if (user && !['admin', 'manager'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    const now = new Date();

    const allAppointments = await base44.asServiceRole.entities.Appointment.filter({
      status: { $nin: ['Cancelled', 'Completed'] }
    });

    let remindersCount = 0;
    let clientNotesCount = 0;
    const errors = [];

    for (const appt of allAppointments) {
      try {
        // Convert both times to user's local timezone (Europe/London) for comparison
        const userTz = 'Europe/London';
        const formatter = new Intl.DateTimeFormat('en-GB', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
          timeZone: userTz
        });
        
        const startTime = new Date(appt.start_time);
        const nowLocal = new Date(formatter.format(now).replace(/(\d+)\/(\d+)\/(\d+),\s(\d+):(\d+):(\d+)/, '$3-$2-$1T$4:$5:$6'));
        const startLocal = new Date(formatter.format(startTime).replace(/(\d+)\/(\d+)\/(\d+),\s(\d+):(\d+):(\d+)/, '$3-$2-$1T$4:$5:$6'));
        
        const msUntilStart = startLocal - nowLocal;
        const minutesUntilStart = msUntilStart / 60000;

        // --- 1. Engineer reminder: 1 hour before ---
        if (!appt.reminder_sent && minutesUntilStart > 0 && minutesUntilStart <= 60) {
          const apptTimeStr = startTime.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: userTz });

          // Notify engineer via email
          if (appt.assigned_to) {
            const allUsers = await base44.asServiceRole.entities.User.list();
            const engineer = allUsers.find(u =>
              u.full_name === appt.assigned_to || u.email === appt.assigned_to
            );
            if (engineer?.email) {
              await base44.asServiceRole.integrations.Core.SendEmail({
                to: engineer.email,
                subject: `Reminder: Appointment in 1 hour — ${appt.title}`,
                body: `<p>Hi ${engineer.full_name || appt.assigned_to},</p>
<p>This is a reminder that you have an appointment starting at <strong>${apptTimeStr}</strong>.</p>
<h3 style="margin:12px 0 4px">${appt.title}</h3>
<p><strong>Type:</strong> ${appt.appointment_type}</p>
${appt.address ? `<p><strong>Address:</strong> ${appt.address}</p>` : ''}
${appt.description ? `<p><strong>Notes:</strong> ${appt.description}</p>` : ''}
<p style="color:#666;font-size:12px;margin-top:16px">This reminder was sent automatically by the system.</p>`
              });
            }
          }

          // In-app notification (1 hour popup)
          await base44.asServiceRole.entities.Notification.create({
            title: `Appointment in 1 hour: ${appt.title}`,
            message: `${appt.appointment_type} at ${startTime.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: userTz })}${appt.address ? ' — ' + appt.address : ''}`,
            type: 'general',
            user_email: appt.assigned_to || '',
            entity_type: 'Appointment',
            entity_id: appt.id,
            is_read: false,
          }).catch(() => {});

          await base44.asServiceRole.entities.Appointment.update(appt.id, { reminder_sent: true });
          remindersCount++;
        }

        // --- 2. Client morning note: on the day of appointment, between 08:00 and 09:00 ---
        if (!appt.client_morning_note_sent && appt.client_id) {
          const apptDate = startLocal.toDateString();
          const todayDate = nowLocal.toDateString();
          const hour = parseInt(formatter.format(now).split(',')[1].trim().split(':')[0], 10);

          if (apptDate === todayDate && hour >= 8 && hour < 9) {
            // Mark sent FIRST, before sending, so overlapping/next runs cannot
            // re-send the same morning note (this runs every 5 minutes).
            await base44.asServiceRole.entities.Appointment.update(appt.id, { client_morning_note_sent: true });

            // Get client details
            const clients = await base44.asServiceRole.entities.Client.filter({ id: appt.client_id });
            const client = clients[0];

            if (client) {
              const apptTimeStr = startTime.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: userTz });
              const endTimeStr = new Date(appt.end_time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: userTz });
              const clientName = client.first_name || client.company_name;
              const smsMessage = `Hi ${clientName}, your ${appt.appointment_type} appointment is today at ${apptTimeStr}${appt.address ? ` at ${appt.address}` : ''}.${appt.assigned_to ? ` Engineer: ${appt.assigned_to}.` : ''} Questions? Call us${co.company_phone ? ` on ${co.company_phone}` : ''}. - ${co.company_trading_name}`;

              const emailBody = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
  <h2 style="color:#1e3a5f;margin-bottom:4px;">Appointment Reminder</h2>
  <p style="color:#64748b;margin-top:0;">Your appointment is today</p>
  <p>Hi ${clientName},</p>
  <p>This is a reminder that you have an appointment booked with us today. Please see the details below:</p>
  <div style="background:#f1f5f9;border-radius:8px;padding:16px;margin:16px 0;border-left:4px solid #1e3a5f;">
    <p style="margin:0 0 8px;font-size:16px;font-weight:bold;">${appt.title}</p>
    <p style="margin:0 0 6px"><strong>Type:</strong> ${appt.appointment_type}</p>
    <p style="margin:0 0 6px"><strong>Date:</strong> ${startTime.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: userTz })}</p>
    <p style="margin:0 0 6px"><strong>Time:</strong> ${apptTimeStr} – ${endTimeStr}</p>
    ${appt.address ? `<p style="margin:0 0 6px"><strong>Address:</strong> ${appt.address}</p>` : ''}
    ${appt.assigned_to ? `<p style="margin:0"><strong>Engineer:</strong> ${appt.assigned_to}</p>` : ''}
  </div>
  ${appt.description ? `<p><strong>Notes:</strong> ${appt.description}</p>` : ''}
  <p>If you need to reschedule or have any questions, please contact us as soon as possible.</p>
  <p style="color:#64748b;font-size:12px;margin-top:24px;">${companyLine(co)}</p>
</div>`;

              // Send SMS if mobile available, otherwise email
              if (client.mobile) {
                await base44.asServiceRole.functions.invoke('sendTicketSMS', {
                  to: client.mobile,
                  message: smsMessage,
                  ticket_id: appt.ticket_id || null,
                }).catch(() => {});
              } else if (client.email) {
                await base44.asServiceRole.integrations.Core.SendEmail({
                  to: client.email,
                  subject: `Appointment Reminder — Today at ${apptTimeStr}`,
                  body: emailBody,
                }).catch(() => {});
              }

              // Log in ClientCommsLog
              await base44.asServiceRole.entities.ClientCommsLog.create({
                client_id: appt.client_id,
                direction: 'Outbound',
                channel: client.mobile ? 'SMS' : 'Email',
                subject: `Appointment Reminder — Today at ${apptTimeStr}`,
                body: smsMessage,
                sent_at: now.toISOString(),
                sent_by: 'System',
                source: client.mobile ? 'Auto - SMS' : 'Auto - Email',
                related_entity_type: 'Appointment',
                related_entity_id: appt.id,
              }).catch(() => {});

              clientNotesCount++;
            }
          }
        }
      } catch (e) {
        errors.push(`Appt ${appt.id}: ${e.message}`);
      }
    }

    return Response.json({ ok: true, remindersCount, clientNotesCount, errors });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});
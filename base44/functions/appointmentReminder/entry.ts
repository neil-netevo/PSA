/**
 * Scheduled function — runs every 5 minutes.
 * 1. Sends engineer reminder notifications 30 mins before appointment.
 * 2. Sends a client SMS/email communication note on the morning of the appointment (8:30am).
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    // Allow scheduled calls (no user) via service role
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

        // --- 1. Engineer reminder: 30 mins before ---
        if (!appt.reminder_sent && minutesUntilStart > 0 && minutesUntilStart <= 30) {
          // Notify engineer via email
          if (appt.assigned_to) {
            // Look up user email from assigned_to name
            const allUsers = await base44.asServiceRole.entities.User.list();
            const engineer = allUsers.find(u =>
              u.full_name === appt.assigned_to || u.email === appt.assigned_to
            );
            if (engineer?.email) {
              await base44.asServiceRole.integrations.Core.SendEmail({
                to: engineer.email,
                subject: `Reminder: Appointment in 30 minutes — ${appt.title}`,
                body: `<p>Hi ${engineer.full_name || appt.assigned_to},</p>
<p>This is a reminder that you have an appointment starting at <strong>${startTime.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: userTz })}</strong>.</p>
<h3 style="margin:12px 0 4px">${appt.title}</h3>
<p><strong>Type:</strong> ${appt.appointment_type}</p>
${appt.address ? `<p><strong>Address:</strong> ${appt.address}</p>` : ''}
${appt.description ? `<p><strong>Notes:</strong> ${appt.description}</p>` : ''}
<p style="color:#666;font-size:12px;margin-top:16px">This reminder was sent automatically by the system.</p>`
              });
            }
          }

          // Also create an in-app notification
          await base44.asServiceRole.entities.Notification.create({
            title: `Appointment in 30 mins: ${appt.title}`,
            body: `${appt.appointment_type} at ${startTime.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: userTz })}${appt.address ? ' — ' + appt.address : ''}`,
            type: 'appointment',
            target_user: appt.assigned_to || '',
            related_entity_type: 'Appointment',
            related_entity_id: appt.id,
            is_read: false,
          }).catch(() => {}); // Non-fatal

          await base44.asServiceRole.entities.Appointment.update(appt.id, { reminder_sent: true });
          remindersCount++;
        }

        // --- 2. Client morning note: on the day of appointment, between 08:00 and 09:00 ---
        if (!appt.client_morning_note_sent && appt.client_id) {
          const apptDate = startLocal.toDateString();
          const todayDate = nowLocal.toDateString();
          const hour = parseInt(formatter.format(now).split(',')[1].trim().split(':')[0], 10);

          if (apptDate === todayDate && hour >= 8 && hour < 9) {
            // Get client details
            const clients = await base44.asServiceRole.entities.Client.filter({ id: appt.client_id });
            const client = clients[0];

            if (client) {
              const apptTimeStr = startTime.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: userTz });
              const message = `Hi ${client.first_name || client.company_name}, this is a reminder that your ${appt.appointment_type.toLowerCase()} appointment is today at ${apptTimeStr}.${appt.address ? ` Address: ${appt.address}.` : ''} If you need to reschedule, please contact us.`;

              // Create a TicketNote if there's a linked ticket
              if (appt.ticket_id) {
                await base44.asServiceRole.entities.TicketNote.create({
                  ticket_id: appt.ticket_id,
                  content: message,
                  note_type: client.mobile ? 'sms' : 'email',
                  is_public: true,
                  author_name: 'System',
                  recipient_name: client.company_name,
                  recipient_address: client.mobile || client.email || '',
                  send_status: 'pending',
                });
              }

              // Send SMS if mobile available
              if (client.mobile) {
                await base44.asServiceRole.functions.invoke('sendTicketSMS', {
                  to: client.mobile,
                  message,
                  ticket_id: appt.ticket_id || null,
                }).catch(() => {});
              } else if (client.email) {
                // Send email reminder
                await base44.asServiceRole.integrations.Core.SendEmail({
                  to: client.email,
                  subject: `Appointment Reminder — Today at ${apptTimeStr}`,
                  body: `<p>${message}</p>`
                }).catch(() => {});
              }

              // Log in ClientCommsLog
              await base44.asServiceRole.entities.ClientCommsLog.create({
                client_id: appt.client_id,
                direction: 'Outbound',
                channel: client.mobile ? 'SMS' : 'Email',
                subject: `Appointment Reminder — Today at ${apptTimeStr}`,
                body: message,
                sent_at: now.toISOString(),
                sent_by: 'System',
                source: client.mobile ? 'Auto - SMS' : 'Auto - Email',
                related_entity_type: 'None',
                related_entity_id: appt.id,
              }).catch(() => {});

              await base44.asServiceRole.entities.Appointment.update(appt.id, { client_morning_note_sent: true });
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
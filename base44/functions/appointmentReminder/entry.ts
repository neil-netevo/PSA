/**
 * Scheduled — runs every 5 minutes ("Appointment Reminders" workflow).
 *  1. Engineer: email + in-app notification 1 hour before.
 *  2. Client: reminder on the morning of the appointment (08:00–09:00 UK time).
 *  3. Client: reminder 30 minutes before it starts.
 * Client reminders go by email and SMS (whichever the client has) unless the appointment has
 * "Message the client" turned off. Each is sent once; moving the appointment re-arms them.
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { notifyClientOfAppointment, ukDay, ukHour, ukTime } from '../../shared/appointmentNotify.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    // Allow scheduled (no-user) calls; block non-staff direct HTTP calls
    const user = await base44.auth.me().catch(() => null);
    if (user && !['admin', 'manager'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    const db = base44.asServiceRole.entities;
    const now = new Date();
    const today = ukDay(now);
    const hour = ukHour(now);

    const appts = await db.Appointment.filter({ status: { $nin: ['Cancelled', 'Completed'] } });
    let engineer = 0, morning = 0, soon = 0;
    const errors: string[] = [];
    let users: any[] | null = null;

    for (const appt of appts) {
      try {
        const start = new Date(appt.start_time);
        const mins = (start.getTime() - now.getTime()) / 60000;
        if (mins < -5) continue; // already started

        // --- 1. Engineer, 1 hour before ---
        if (!appt.reminder_sent && mins > 0 && mins <= 60) {
          await db.Appointment.update(appt.id, { reminder_sent: true });
          const at = ukTime(appt.start_time);
          if (appt.assigned_to) {
            users ??= await db.User.list();
            const eng = users.find((u) => u.full_name?.toLowerCase() === String(appt.assigned_to).toLowerCase() || u.email === appt.assigned_to);
            if (eng?.email) {
              await base44.asServiceRole.integrations.Core.SendEmail({
                to: eng.email,
                subject: `Reminder: appointment at ${at} — ${appt.title}`,
                body: `<p>Hi ${eng.full_name || appt.assigned_to},</p>
<p>You have an appointment starting at <strong>${at}</strong>.</p>
<h3 style="margin:12px 0 4px">${appt.title}</h3>
<p><strong>Type:</strong> ${appt.appointment_type || ''}</p>
${appt.address ? `<p><strong>Address:</strong> ${appt.address}</p>` : ''}
${appt.description ? `<p><strong>Notes:</strong> ${appt.description}</p>` : ''}
<p style="color:#666;font-size:12px;margin-top:16px">Sent automatically by the PSA.</p>`,
              }).catch(() => {});
            }
            await db.Notification.create({
              title: `Appointment at ${at}: ${appt.title}`,
              message: `${appt.appointment_type || 'Appointment'} at ${at}${appt.address ? ' — ' + appt.address : ''}`,
              type: 'general',
              user_email: eng?.email || appt.assigned_to,
              link: '/calendar',
              entity_type: 'Appointment',
              entity_id: appt.id,
              is_read: false,
            }).catch(() => {});
          }
          engineer++;
        }

        if (!appt.client_id || appt.notify_client === false) continue;

        // Don't repeat ourselves: no morning note if they were already messaged today (e.g. booked
        // this morning), and no 30-minute note if they were messaged in the last 45 minutes.
        const last = appt.client_last_messaged_at ? new Date(appt.client_last_messaged_at) : null;
        const messagedToday = last && ukDay(last) === today;
        const messagedRecently = last && now.getTime() - last.getTime() < 45 * 60000;

        // --- 2. Client, morning of the appointment (08:00–09:00) ---
        // Skipped for appointments at 9:30 or earlier: the 30-minute reminder covers those.
        if (!appt.client_morning_note_sent && ukDay(start) === today && hour === 8 && mins > 60 && !messagedToday) {
          await db.Appointment.update(appt.id, { client_morning_note_sent: true }); // first, so a slow send can't repeat
          await notifyClientOfAppointment(base44, appt, 'morning');
          morning++;
        }

        // --- 3. Client, 30 minutes before ---
        if (!appt.client_soon_reminder_sent && mins > 0 && mins <= 30 && !messagedRecently) {
          await db.Appointment.update(appt.id, { client_soon_reminder_sent: true });
          await notifyClientOfAppointment(base44, appt, 'soon');
          soon++;
        }
      } catch (e) {
        errors.push(`Appt ${appt.id}: ${(e as Error).message}`);
      }
    }

    return Response.json({ ok: true, engineer, morning, soon, errors });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});

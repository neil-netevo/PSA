/**
 * Scheduled — runs every 5 minutes ("Appointment Reminders" workflow).
 *  1. Your reminder: the appointment's "Remind me" time (5 min – 2 hours, default 1 hour) before you
 *     need to LEAVE for site visits, or before it starts for remote/private ones. Bell + phone + email.
 *  2. Driving plan: works out the drive (with the traffic expected then) for on-site appointments in
 *     the next 36 hours, when they're new or changed and every 6 hours. Warns if the gap after the
 *     previous appointment is too short to get there.
 *  3. Traffic watch: from 3 hours before you need to leave, re-checks live traffic every 10 minutes
 *     (5 in the last 45) and warns when you need to leave earlier, when it eases, or when you'll be late.
 *  4. Client: reminder on the morning of the appointment (08:00–09:00 UK time).
 *  5. Client: reminder 30 minutes before it starts.
 * Client reminders go by email and SMS (whichever the client has) unless the appointment has
 * "Message the client" turned off. Each is sent once; moving the appointment re-arms them.
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { notifyClientOfAppointment, ukDay, ukHour, ukTime } from '../../shared/appointmentNotify.ts';
import { hm, needsTravel, planFields, planKey, planTravel, previousAppointment, travelSettings } from '../../shared/travel.ts';

const MIN = 60_000;
const MAX_PLANS_PER_RUN = 10;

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
    const t = now.getTime();
    const today = ukDay(now);
    const hour = ukHour(now);

    const appts = await db.Appointment.filter({ status: { $nin: ['Cancelled', 'Completed'] } });
    // Anything around now, finished ones included: a visit you've just completed is where you're driving from.
    const nearby = await db.Appointment.filter({ start_time: { $gte: new Date(t - 24 * 3600_000).toISOString(), $lte: new Date(t + 48 * 3600_000).toISOString() } }, 'start_time', 500)
      .then((r: any[]) => r.filter((a) => a.status !== 'Cancelled')).catch(() => appts);
    const s = await travelSettings(base44);

    let users: any[] | null = null;
    const findUser = async (name: string) => {
      users ??= await db.User.list();
      return users!.find((u) => u.full_name?.toLowerCase() === String(name).toLowerCase() || u.email === name) || null;
    };
    const tell = async (appt: any, title: string, message: string, email = false) => {
      if (!appt.assigned_to) return;
      const eng = await findUser(appt.assigned_to);
      await db.Notification.create({
        title, message, type: 'travel', user_email: eng?.email || appt.assigned_to,
        link: `/calendar?appt=${appt.id}`, entity_type: 'Appointment', entity_id: appt.id, is_read: false,
      }).catch(() => {});
      if (email && eng?.email) {
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: eng.email, subject: title,
          body: `<p>${message.replace(/\n/g, '<br>')}</p>
<h3 style="margin:12px 0 4px">${appt.title}</h3>
<p><strong>Starts:</strong> ${ukTime(appt.start_time)}${appt.address ? ` &nbsp;·&nbsp; ${appt.address}` : ''}</p>
${appt.description ? `<p><strong>Notes:</strong> ${appt.description}</p>` : ''}
<p style="color:#666;font-size:12px;margin-top:16px">Sent automatically by the PSA.</p>`,
        }).catch(() => {});
      }
    };

    let reminders = 0, plans = 0, live = 0, alerts = 0, morning = 0, soon = 0;
    const errors: string[] = [];

    for (const appt0 of appts) {
      let appt = appt0;
      try {
        const start = new Date(appt.start_time);
        const mins = (start.getTime() - t) / MIN;
        if (mins < -5) continue; // already started
        const travel = needsTravel(appt);
        const alerted: string[] = Array.isArray(appt.travel_alerts) ? appt.travel_alerts : [];
        const save = async (fields: any) => { await db.Appointment.update(appt.id, fields); appt = { ...appt, ...fields }; };

        // --- 2. Driving plan (traffic expected at that time) ---
        if (travel && s.provider && mins < 36 * 60) {
          const prev = previousAppointment(appt, nearby);
          const key = planKey(appt, prev);
          const changed = key !== appt.travel_plan_key;
          const stale = !appt.travel_checked_at || t - new Date(appt.travel_checked_at).getTime() > 6 * 3600_000;
          const beforeLiveWindow = !appt.leave_by || new Date(appt.leave_by).getTime() - t > 3 * 3600_000;
          if ((changed || (stale && beforeLiveWindow)) && plans < MAX_PLANS_PER_RUN) {
            plans++;
            const p = await planTravel(appt, nearby, s);
            const keep = changed ? [] : alerted;
            await save({ ...planFields(p), travel_plan_key: key, travel_alerts: keep, travel_alert_shift: changed ? 0 : appt.travel_alert_shift || 0, travel_alert_late: changed ? 0 : appt.travel_alert_late || 0 });
            if (p.conflict_minutes && !keep.includes(`conflict:${p.conflict_minutes > 15 ? 'big' : 'small'}`)) {
              alerts++;
              await tell(appt, `Tight schedule: ${appt.title}`,
                `${p.travel_minutes} min drive from ${p.origin_label} (finishing ${hm(prev.end_time)}) means arriving about ${p.conflict_minutes} min after the ${hm(start)} start, allowing ${s.buffer} min to arrive.\nConsider moving it, or shortening the earlier visit.`, true);
              await save({ travel_alerts: [...keep, `conflict:${p.conflict_minutes > 15 ? 'big' : 'small'}`] });
            }
            if (p.error && !keep.includes('error')) {
              await tell(appt, `Couldn't work out the drive: ${appt.title}`, p.error);
              await save({ travel_alerts: [...(appt.travel_alerts || []), 'error'] });
            }
          }
        }

        // --- 3. Traffic watch (live) ---
        if (travel && s.provider && s.watch && appt.leave_by) {
          const planned = new Date(appt.leave_by).getTime();
          const every = planned - t < 45 * MIN ? 5 : 10;
          const lastLive = appt.travel_live_checked_at ? new Date(appt.travel_live_checked_at).getTime() : 0;
          if (t >= planned - 3 * 3600_000 && t - lastLive >= every * MIN - 30_000) {
            live++;
            const p = await planTravel(appt, nearby, s, { live: true });
            await save({ ...planFields(p, true), travel_live_checked_at: now.toISOString() });
            if (!p.error && p.leave_by) {
              const newLeave = new Date(p.leave_by).getTime();
              const prev = p.origin_kind === 'previous' ? nearby.find((x: any) => x.id === p.previous_id) : null;
              const earliest = Math.max(t, prev ? new Date(prev.end_time).getTime() : 0);
              const lateBy = Math.round((earliest - newLeave) / MIN);
              const shift = Math.round((planned - newLeave) / MIN);     // + = must leave earlier than planned
              const lastShift = Number(appt.travel_alert_shift || 0);
              const a = [...(appt.travel_alerts || [])];
              const traffic = `${p.travel_minutes} min drive from ${p.origin_label}${p.travel_delay_minutes ? ` (${p.travel_delay_minutes} min of it traffic)` : ''}`;
              // A clash already flagged when it was planned only counts if traffic makes it worse.
              const known = Number(appt.travel_conflict_minutes || 0);
              const lastLate = Number(appt.travel_alert_late || 0);
              if (lateBy >= 3 && lateBy >= known + 5 && lateBy >= lastLate + 5) {
                alerts++;
                await tell(appt, `Running late: ${appt.title} — about ${lateBy} min`,
                  `${traffic}. Leaving ${prev && earliest > t ? `when ${prev.title} finishes at ${hm(prev.end_time)}` : 'now'}, you'd arrive about ${lateBy} min after ${hm(start)} (allowing ${s.buffer} min to arrive).\nConsider moving the appointment or letting the client know.`, true);
                await save({ travel_alert_late: lateBy, travel_alert_shift: shift });
              } else if (lastLate > 0 && lateBy <= lastLate - Math.max(5, s.warn / 2)) {
                alerts++;
                await tell(appt, lateBy >= 3 ? `Traffic easing: ${appt.title} — now about ${lateBy} min late` : `Traffic eased: back on time for ${appt.title}`,
                  `${traffic}. Leave by ${hm(newLeave)}${lateBy >= 3 ? ` — still about ${lateBy} min after ${hm(start)}` : ` to arrive by ${hm(start)}`}.`);
                await save({ travel_alert_late: lateBy >= 3 ? lateBy : 0, travel_alert_shift: Math.max(0, shift) });
              } else if (lateBy < 3 && shift >= s.warn && shift - lastShift >= Math.max(5, s.warn / 2)) {
                alerts++;
                await tell(appt, `Traffic: leave by ${hm(newLeave)} for ${appt.title}`,
                  `${traffic} — leave ${shift} min earlier than planned (${hm(planned)}) to arrive by ${hm(start)}.`);
                await save({ travel_alert_shift: shift });
              } else if (lateBy < 3 && lastLate === 0 && lastShift >= s.warn && shift <= lastShift - Math.max(5, s.warn / 2)) {
                alerts++;
                await tell(appt, `Traffic easing: leave by ${hm(newLeave)} for ${appt.title}`, `${traffic}.`);
                await save({ travel_alert_shift: Math.max(0, shift) });
              }
            }
          }
        }

        // --- 1. Your reminder ---
        const remind = appt.reminder_minutes === undefined || appt.reminder_minutes === null ? 60 : Number(appt.reminder_minutes);
        if (!appt.reminder_sent && remind > 0 && mins > 0) {
          const leave = travel ? (appt.leave_by_live || appt.leave_by) : null;
          const base = leave ? new Date(leave).getTime() : start.getTime();
          if (t >= base - remind * MIN) {
            await db.Appointment.update(appt.id, { reminder_sent: true });
            const at = ukTime(appt.start_time);
            const drive = leave
              ? `Leave by ${hm(leave)} — ${appt.travel_live_minutes ?? appt.travel_minutes} min drive from ${appt.travel_origin_label || 'Home'}${appt.travel_delay_minutes ? ` (incl. ${appt.travel_delay_minutes} min traffic)` : ''}.\n`
              : '';
            await tell(appt, leave ? `Leave by ${hm(leave)}: ${appt.title}` : `Appointment at ${at}: ${appt.title}`,
              `${drive}${appt.appointment_type || 'Appointment'} at ${at}${appt.address ? ' — ' + appt.address : ''}`, true);
            reminders++;
          }
        }

        if (!appt.client_id || appt.notify_client === false) continue;

        // Don't repeat ourselves: no morning note if they were already messaged today (e.g. booked
        // this morning), and no 30-minute note if they were messaged in the last 45 minutes.
        const last = appt.client_last_messaged_at ? new Date(appt.client_last_messaged_at) : null;
        const messagedToday = last && ukDay(last) === today;
        const messagedRecently = last && t - last.getTime() < 45 * MIN;

        // --- 4. Client, morning of the appointment (08:00–09:00) ---
        // Skipped for appointments at 9:30 or earlier: the 30-minute reminder covers those.
        if (!appt.client_morning_note_sent && ukDay(start) === today && hour === 8 && mins > 60 && !messagedToday) {
          await db.Appointment.update(appt.id, { client_morning_note_sent: true }); // first, so a slow send can't repeat
          await notifyClientOfAppointment(base44, appt, 'morning');
          morning++;
        }

        // --- 5. Client, 30 minutes before ---
        if (!appt.client_soon_reminder_sent && mins > 0 && mins <= 30 && !messagedRecently) {
          await db.Appointment.update(appt.id, { client_soon_reminder_sent: true });
          await notifyClientOfAppointment(base44, appt, 'soon');
          soon++;
        }
      } catch (e) {
        errors.push(`Appt ${appt.id}: ${(e as Error).message}`);
      }
    }

    return Response.json({ ok: true, reminders, plans, live, alerts, morning, soon, traffic_service: s.provider, errors });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});

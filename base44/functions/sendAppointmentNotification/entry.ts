import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { checkQuietHours } from '../../shared/quietHours.ts';
import { notifyClientOfAppointment, type NotifyKind } from '../../shared/appointmentNotify.ts';

// Tells the client about an appointment: { appointment_id, kind?, channel? }
//   kind     booked | changed | cancelled            (default: changed)
//   channel  email | sms | both                      (default: both — whichever the client has)
// Called by the appointment form after a save, and by the calendar after a drag-and-drop move.
// During quiet hours the message is queued and sent when they end.

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  const body = await req.json().catch(() => ({}));
  const { appointment_id, _skip_quiet_hours } = body;
  const kind: NotifyKind = ['booked', 'changed', 'cancelled'].includes(body.kind) ? body.kind : 'changed';
  const channel = ['sms', 'email', 'both'].includes(body.channel) ? body.channel : 'both';
  // Staff only, or a queued message being released by the scheduler.
  if (!user && !_skip_quiet_hours) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!appointment_id) return Response.json({ error: 'Missing appointment_id' }, { status: 400 });

  const qh = await checkQuietHours(base44.asServiceRole, channel === 'sms' ? 'sms' : 'email', 'sendAppointmentNotification',
    { appointment_id, kind, channel }, user?.email, _skip_quiet_hours);
  if (qh.queued) return Response.json({ success: true, queued: true, send_after: qh.send_after });

  const appt = (await base44.asServiceRole.entities.Appointment.filter({ id: appointment_id }))[0];
  if (!appt) return Response.json({ error: 'Appointment not found' }, { status: 404 });

  const results = await notifyClientOfAppointment(base44, appt, kind, channel);
  return Response.json({ success: true, kind, results });
});

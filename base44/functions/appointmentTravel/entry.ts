/**
 * Driving time for appointments (see shared/travel.ts).
 *
 *   { op: "plan", appointment }              → the drive for a draft appointment (New/Edit form)
 *   { op: "check", appointment_id, live }    → work it out again now and save it (calendar "Check traffic")
 *   { op: "status" }                         → which traffic service is set up, home address
 *   { op: "test", to }                       → Home → `to` in today's traffic (Settings → Travel & Traffic)
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { describe, hm, planFields, planKey, planTravel, previousAppointment, route, travelSettings } from '../../shared/travel.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || user.role === 'client') return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const db = base44.asServiceRole.entities;
  const s = await travelSettings(base44);

  if (body.op === 'status') {
    return Response.json({ provider: s.provider, home: s.home, buffer: s.buffer, warn: s.warn, watch: s.watch });
  }

  if (body.op === 'test') {
    if (!s.home) return Response.json({ error: 'Set your home address first' }, { status: 400 });
    try {
      const leg = await route(s.home, String(body.to || ''), new Date());
      return Response.json({ ok: true, ...leg, provider: s.provider, text: `${leg.minutes} min right now (${leg.km} km${leg.delay_minutes ? `, ${leg.delay_minutes} min of it traffic` : ', no hold-ups'})` });
    } catch (e) {
      return Response.json({ ok: false, error: (e as Error).message });
    }
  }

  const sameDay = async (startIso: string) => {
    const d = new Date(startIso);
    const from = new Date(d.getTime() - 24 * 3600_000).toISOString(), to = new Date(d.getTime() + 24 * 3600_000).toISOString();
    return (await db.Appointment.filter({ start_time: { $gte: from, $lte: to } }, 'start_time', 200)).filter((a: any) => a.status !== 'Cancelled');
  };

  if (body.op === 'plan') {
    const a = body.appointment || {};
    if (!a.start_time) return Response.json({ needed: false });
    const plan = await planTravel(a, await sameDay(a.start_time), s);
    return Response.json({ ...plan, text: describe(plan), buffer: s.buffer, provider: s.provider });
  }

  if (body.op === 'check') {
    const a = (await db.Appointment.filter({ id: body.appointment_id }))[0];
    if (!a) return Response.json({ error: 'Appointment not found' }, { status: 404 });
    const all = await sameDay(a.start_time);
    // Live traffic only makes sense for a trip you're about to make.
    const soon = new Date(a.start_time).getTime() - Date.now() < 4 * 3600_000;
    const live = body.live !== false && soon;
    const plan = await planTravel(a, all, s, { live });
    const fields = planFields(plan, live);
    // A predicted plan is the baseline the traffic watch compares against.
    if (!live) Object.assign(fields, { travel_plan_key: planKey(a, previousAppointment(a, all)), travel_alerts: [], travel_alert_shift: 0, travel_alert_late: 0 });
    await db.Appointment.update(a.id, fields);
    return Response.json({ ...plan, live, text: describe(plan) + (live && plan.leave_by ? ` (live traffic, ${hm(new Date())})` : '') });
  }

  return Response.json({ error: 'Unknown op' }, { status: 400 });
});

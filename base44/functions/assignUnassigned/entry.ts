import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Settings → Company → "Assign new work to": gives the chosen person everything that's still
// open and unassigned.  { action: "check" } counts, { action: "apply" } assigns.
// New items are assigned automatically by the server as they're created.

const CLOSED_TICKET = ['closed', 'resolved', 'cancelled', 'complete', 'completed'];
const cap = (s: string) => s.split(' ').map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w)).join(' ');
const blank = (v: any) => !String(v ?? '').trim();

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Only an admin can do this' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const db = base44.asServiceRole.entities;

  const setting = (await db.AppSetting.filter({ category: 'assignment', key: 'default_assignee' }))[0];
  const email = String(setting?.value || '').trim().toLowerCase();
  if (!email) return Response.json({ error: 'Choose who to assign work to first' }, { status: 400 });
  const person = (await db.User.list()).find((u: any) => String(u.email).toLowerCase() === email);
  if (!person) return Response.json({ error: `No user ${email}` }, { status: 400 });
  const plain = person.full_name || person.email;
  const display = cap(plain);

  const now = Date.now();
  const [tickets, appts, tasks, statuses] = await Promise.all([
    db.Ticket.list('-created_date', 5000), db.Appointment.list('-start_time', 5000), db.CRMTask.list('-created_date', 5000),
    db.StatusConfig.list().catch(() => []),
  ]);
  const closed = new Set([...CLOSED_TICKET, ...statuses.filter((s: any) => s.is_closed).map((s: any) => String(s.name).toLowerCase())]);
  const t = tickets.filter((x: any) => blank(x.assigned_to) && !closed.has(String(x.status || '').toLowerCase()));
  const a = appts.filter((x: any) => blank(x.assigned_to) && !['Cancelled', 'Completed'].includes(x.status) && new Date(x.end_time || x.start_time).getTime() > now);
  const k = tasks.filter((x: any) => blank(x.assigned_to) && !['Completed', 'Cancelled'].includes(x.status));

  if (body.action === 'apply') {
    for (const x of t) await db.Ticket.update(x.id, { assigned_to: display });
    for (const x of a) await db.Appointment.update(x.id, { assigned_to: display });
    for (const x of k) await db.CRMTask.update(x.id, { assigned_to: plain });
  }
  return Response.json({ success: true, applied: body.action === 'apply', assignee: display, tickets: t.length, appointments: a.length, tasks: k.length });
});

// Client messages about an appointment, in one place:
//
//   booked     when it's created
//   changed    when the date/time, address or engineer change
//   cancelled  when it's cancelled
//   morning    on the morning of the appointment (08:00–09:00)
//   soon       30 minutes before it starts
//
// Each goes by email (client.email) and by SMS (client.mobile) — whichever the client has —
// and is logged in the client's communications log. Times are always shown in UK time.
// An appointment with notify_client === false never messages the client.

import { companyFor, companyLine } from './company.ts';
import { sendSms } from './sms.ts';

export type NotifyKind = 'booked' | 'changed' | 'cancelled' | 'morning' | 'soon';
export type Channel = 'sms' | 'email' | 'both';

const TZ = 'Europe/London';
const esc = (s: any) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export const ukTime = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
export const ukDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });
/** "2026-11-11" in UK time. */
export const ukDay = (d: Date | string) => new Date(d).toLocaleDateString('sv-SE', { timeZone: TZ });
/** Hour of the day (0–23) in UK time. */
export const ukHour = (d: Date) => Number(d.toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: TZ })) % 24;

const HEAD: Record<NotifyKind, string> = {
  booked: 'Appointment booked',
  changed: 'Appointment changed',
  cancelled: 'Appointment cancelled',
  morning: 'Your appointment is today',
  soon: 'Your appointment starts soon',
};

export async function notifyClientOfAppointment(
  base44: any, appt: any, kind: NotifyKind, channel: Channel = 'both',
): Promise<{ email: string | null; sms: string | null; skipped?: string }> {
  const db = base44.asServiceRole ? base44.asServiceRole : base44;
  if (!appt?.client_id) return { email: null, sms: null, skipped: 'no client' };
  if (appt.notify_client === false) return { email: null, sms: null, skipped: 'client messages turned off for this appointment' };
  const client = (await db.entities.Client.filter({ id: appt.client_id }))[0];
  if (!client) return { email: null, sms: null, skipped: 'client not found' };

  const co = await companyFor(base44);
  const name = client.first_name || client.company_name || 'there';
  const date = ukDate(appt.start_time);
  const start = ukTime(appt.start_time);
  const end = appt.end_time ? ukTime(appt.end_time) : '';
  const when = kind === 'morning' ? `today at ${start}` : kind === 'soon' ? `at ${start} (in about 30 minutes)` : `on ${date} at ${start}`;
  const remote = appt.appointment_type === 'Remote';
  const where = appt.address && !remote ? ` at ${appt.address}` : remote ? ' (remote session)' : '';
  const who = appt.assigned_to ? ` Engineer: ${appt.assigned_to}.` : '';
  const phone = co.company_phone ? ` on ${co.company_phone}` : '';
  const sign = ` - ${co.company_trading_name}`;

  const sms = {
    booked: `Hi ${name}, your appointment is booked for ${date} at ${start}${where}.${who} Need to change it? Call us${phone}.${sign}`,
    changed: `Hi ${name}, your appointment has changed. It's now ${date} at ${start}${where}.${who} Questions? Call us${phone}.${sign}`,
    cancelled: `Hi ${name}, your appointment on ${date} at ${start} has been cancelled. To rebook, call us${phone}.${sign}`,
    morning: `Hi ${name}, a reminder that your appointment is today at ${start}${where}.${who} Questions? Call us${phone}.${sign}`,
    soon: `Hi ${name}, your appointment starts at ${start}${where}.${remote ? ' We\'ll be in touch to connect shortly.' : appt.assigned_to ? ` ${appt.assigned_to} will be with you soon.` : ''}${sign}`,
  }[kind];

  const subject = {
    booked: `Appointment booked – ${date} at ${start}`,
    changed: `Appointment changed – now ${date} at ${start}`,
    cancelled: `Appointment cancelled – ${date} at ${start}`,
    morning: `Reminder: your appointment is today at ${start}`,
    soon: `Your appointment starts at ${start}`,
  }[kind];

  const intro = {
    booked: 'Thanks — your appointment is booked. The details are below.',
    changed: 'Your appointment has changed. The new details are below.',
    cancelled: 'Your appointment below has been cancelled. If you\'d like to rebook, just get in touch.',
    morning: 'Just a reminder that your appointment is today.',
    soon: `Your appointment starts ${when}.`,
  }[kind];

  const row = (k: string, v: string) => `<p style="margin:0 0 6px"><strong>${k}:</strong> ${esc(v)}</p>`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
  <h2 style="color:#1e3a5f;margin-bottom:12px;">${HEAD[kind]}</h2>
  <p>Hi ${esc(name)},</p>
  <p>${intro}</p>
  <div style="background:#f1f5f9;border-radius:8px;padding:16px;margin:16px 0;border-left:4px solid ${kind === 'cancelled' ? '#b91c1c' : '#1e3a5f'};">
    <p style="margin:0 0 8px;font-size:16px;font-weight:bold;">${esc(appt.title)}</p>
    ${row('Date', date)}
    ${row('Time', end ? `${start} – ${end}` : start)}
    ${remote ? row('Where', 'Remote session') : appt.address ? row('Address', appt.address) : ''}
    ${appt.assigned_to ? row('Engineer', appt.assigned_to) : ''}
  </div>
  ${kind !== 'cancelled' ? `<p>If you need to change this, please contact us${esc(phone)} as soon as possible.</p>` : ''}
  <p style="color:#64748b;font-size:12px;margin-top:24px;">${companyLine(co)}</p>
</div>`;

  const out: { email: string | null; sms: string | null } = { email: null, sms: null };
  let smsTrack: Record<string, unknown> = {};
  if ((channel === 'email' || channel === 'both') && client.email) {
    const to = (String(client.email).match(/[^\s<>;,]+@[^\s<>;,]+/) || [])[0];
    if (to) {
      try { await db.integrations.Core.SendEmail({ to, subject, body: html }); out.email = 'sent'; }
      catch (e) { out.email = `failed: ${(e as Error).message}`; }
    }
  }
  if ((channel === 'sms' || channel === 'both') && client.mobile) {
    try {
      const r = await sendSms(client.mobile, sms);
      out.sms = r.results[0]?.ok ? 'sent' : `failed: ${r.results[0]?.error || 'no SMS provider'}`;
      // Delivery reports from the phone update this log entry, so a failed reminder shows (and can be resent).
      smsTrack = r.results[0]?.ok
        ? { sms_message_id: r.results[0]?.id || null, delivery_status: r.provider === 'phone' ? 'waiting' : 'sent' }
        : { delivery_status: 'failed', delivery_error: String(r.results[0]?.error || 'No SMS provider').slice(0, 500) };
    } catch (e) {
      out.sms = `failed: ${(e as Error).message}`;
      smsTrack = { delivery_status: 'failed', delivery_error: (e as Error).message.slice(0, 500) };
    }
  }

  if (out.email === 'sent' || out.sms === 'sent') {
    await db.entities.Appointment.update(appt.id, { client_last_messaged_at: new Date().toISOString() }).catch(() => {});
  }
  // One log entry per channel that went out.
  for (const [ch, ok] of [['Email', out.email === 'sent'], ['SMS', out.sms === 'sent' || !!out.sms?.startsWith('failed')]] as const) {
    if (!ok) continue;
    await db.entities.ClientCommsLog.create({
      client_id: appt.client_id,
      direction: 'Outbound',
      channel: ch,
      subject,
      body: ch === 'SMS' ? sms : `${intro}\n${appt.title} — ${date}, ${end ? `${start}–${end}` : start}`,
      sent_at: new Date().toISOString(),
      sent_by: 'System',
      source: ch === 'SMS' ? 'Auto - SMS' : 'Auto - Email',
      related_entity_type: 'Appointment',
      related_entity_id: appt.id,
      ...(ch === 'SMS' ? { recipient: String(client.mobile), ...smsTrack } : {}),
    }).catch(() => {});
  }
  return out;
}

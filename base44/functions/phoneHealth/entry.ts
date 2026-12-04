// Is the business mobile working? Texts and call pop-ups both depend on apps on that phone
// (SMS Gateway, MacroDroid). If texts sit waiting in the gateway, the phone has stopped talking to it.
// Runs every 10 minutes (workflow "Phone Health Check"): tells admins, managers and technicians
// once when it goes offline (in the PSA and by email), every 6 hours while it stays offline, and when it's back.
//   check (scheduled) | get (staff: for the banner)
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { gatewayRequest, phoneConfigured, smsProvider } from '../../shared/sms.ts';
import { companyFor, companyFrom } from '../../shared/company.ts';

const STUCK_MIN = 15;          // a text waiting this long means the phone isn't collecting them
const QUIET_DAYS = 3;          // nothing heard from the phone at all for this long
const REMIND_H = 6;
const STAFF = ['admin', 'manager', 'technician', 'billing', 'sales'];

async function getState(sr: any) {
  const [row] = await sr.entities.AppSetting.filter({ category: 'phone', key: 'health' }).catch(() => []);
  let v: any = {};
  try { v = row?.value ? JSON.parse(row.value) : {}; } catch { /* none */ }
  return { row, v };
}

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const sr = b.asServiceRole;
  const body = await req.json().catch(() => ({}));
  const user = await b.auth.me().catch(() => null);
  if (!user || !STAFF.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });

  if (body.action === 'get') {
    const { v } = await getState(sr);
    return Response.json({ success: true, ...v });
  }

  // ── check ──
  if (!phoneConfigured() || smsProvider(false) !== 'phone') return Response.json({ success: true, skipped: 'phone gateway not in use' });
  const now = Date.now();
  const [dev, msgs] = await Promise.all([gatewayRequest('/devices').catch(() => null), gatewayRequest('/messages?limit=100').catch(() => null)]);
  if (!dev?.ok && !msgs?.ok) return Response.json({ success: false, error: 'Could not reach the SMS Gateway service' });
  const device = (Array.isArray(dev?.data) ? dev!.data : []).sort((x: any, y: any) => String(y.lastSeen || '').localeCompare(String(x.lastSeen || '')))[0];
  const lastSeen = device?.lastSeen ? Date.parse(device.lastSeen) : null;
  const pending = (Array.isArray(msgs?.data) ? msgs!.data : []).filter((m: any) => m.state === 'Pending' && m.createdAt);
  const stuck = pending.filter((m: any) => now - Date.parse(m.createdAt) > STUCK_MIN * 60_000);
  const oldest = stuck.map((m: any) => Date.parse(m.createdAt)).sort((a: number, c: number) => a - c)[0] || null;
  const silent = lastSeen !== null && now - lastSeen > QUIET_DAYS * 86_400_000;
  const offline = stuck.length > 0 || silent;

  const { row, v: prev } = await getState(sr);
  const since = offline ? (prev.offline ? prev.since : new Date(Math.min(oldest || now, lastSeen && silent ? lastSeen : now)).toISOString()) : null;
  const state: any = {
    offline, since, waiting: pending.length, stuck: stuck.length, oldest_waiting: oldest ? new Date(oldest).toISOString() : null,
    last_seen: lastSeen ? new Date(lastSeen).toISOString() : null, device: device?.name || '', checked_at: new Date(now).toISOString(),
    notified_at: prev.notified_at || null,
    reason: !offline ? '' : stuck.length ? `${stuck.length} text${stuck.length === 1 ? ' has' : 's have'} been waiting for the phone since ${new Date(oldest!).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : `Nothing heard from the phone since ${new Date(lastSeen!).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`,
  };

  // Tell people: when it goes offline, every few hours while it stays offline, and when it's back.
  const wentOffline = offline && !prev.offline;
  const remind = offline && prev.offline && (!prev.notified_at || now - Date.parse(prev.notified_at) > REMIND_H * 3600_000);
  const backOnline = !offline && prev.offline;
  if (wentOffline || remind || backOnline) {
    const title = backOnline ? 'Business mobile is back online' : 'Business mobile is offline';
    const message = backOnline
      ? `Texts and call pop-ups are working again. ${prev.stuck ? 'Texts that were waiting are being sent now.' : ''}`.trim()
      : `${state.reason}. Until it's back, texts to clients aren't sent, and incoming texts and call pop-ups don't reach the PSA. On the phone, check SMS Gateway (Cloud server, online) and MacroDroid are running, and set both apps' battery use to Unrestricted.`;
    const staff = (await sr.entities.User.list('-created_date', 200).catch(() => [])).filter((u: any) => !u.disabled && ['admin', 'manager', 'technician'].includes(u.role));
    for (const u of staff) await sr.entities.Notification.create({ user_email: u.email, type: 'system_alert', is_read: false, title, message, link: '/settings?tab=cli' }).catch(() => {});
    // Email the admins too, since the phone being down can go unnoticed in the PSA.
    try {
      const co: any = await companyFor(b);
      const to = staff.filter((u: any) => u.role === 'admin').map((u: any) => u.email);
      if (to.length) await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: companyFrom(co, Deno.env.get('RESEND_FROM_EMAIL')), to, subject: `PSA: ${title}`, text: message, headers: { 'X-PSA-Urgent': '1' } }),
      });
    } catch { /* the notification is enough */ }
    state.notified_at = backOnline ? null : new Date(now).toISOString();
  }

  const value = JSON.stringify(state);
  if (row) await sr.entities.AppSetting.update(row.id, { value });
  else await sr.entities.AppSetting.create({ category: 'phone', key: 'health', value });
  return Response.json({ success: true, ...state, alerted: wentOffline || remind || backOnline });
});

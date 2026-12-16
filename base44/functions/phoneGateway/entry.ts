import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { findByPhone } from '../../shared/phoneMatch.ts';
import { gatewayRequest, phoneConfigured, sendSms, smsProvider, toE164, twilioConfigured } from '../../shared/sms.ts';

// Business mobile (Android) integration for Settings → Phone, SMS & Caller ID and click-to-call.
//   status            admin: what's configured + the URLs to put in the phone apps
//   register_webhooks admin: point SMS Gateway's webhooks at this server
//   test_sms          admin: send a test text
//   dial              staff: make the business mobile ring a number (MacroDroid webhook)

const env = (k: string) => (Deno.env.get(k) || '').trim();
const STAFF = ['admin', 'manager', 'technician', 'billing', 'sales'];
const SMS_EVENTS = ['sms:received', 'sms:sent', 'sms:delivered', 'sms:failed'];

function appBase(): string {
  return (env('APP_URL') || '').replace(/\/$/, '');
}

// Where the phone posts texts and call events. Staff addresses (APP_URL) sit behind Cloudflare
// Access, which answers the phone with a login page, so use the public host (the customer portal)
// that lets webhooks through: WEBHOOK_BASE_URL, else the first PUBLIC_HOSTS entry, else APP_URL.
function hookBase(): string {
  const explicit = env('WEBHOOK_BASE_URL');
  if (explicit) return explicit.replace(/\/$/, '');
  const pub = env('PUBLIC_HOSTS').split(',').map((h) => h.trim()).filter(Boolean)[0];
  return pub ? `https://${pub}` : appBase();
}

function urls() {
  const secret = encodeURIComponent(env('INBOUND_WEBHOOK_SECRET'));
  const base = hookBase();
  const call = `${base}/functions/incomingCall?secret=${secret}&action=phone`;
  return {
    sms_webhook: `${base}/functions/receiveSMS?secret=${secret}`,
    call_ringing: `${call}&event=ringing&number=`,
    call_outgoing: `${call}&event=outgoing&number=`,
    call_missed: `${call}&event=missed&number=`,
  };
}

/** Ask the business mobile (MacroDroid) to ring a number. Returns an error message, or null. */
async function ringPhone(dialUrl: string, number: string): Promise<string | null> {
  try {
    const u = new URL(dialUrl);
    u.searchParams.set('number', number);
    const r = await fetch(u.toString(), { method: 'GET' });
    return r.ok ? null : `Phone didn't answer the request (${r.status}).`;
  } catch (e) {
    return `Couldn't reach the phone: ${(e as Error).message}`;
  }
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || !STAFF.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const action = body.action || 'status';
  const admin = user.role === 'admin';

  if (action === 'dial_info') {
    return Response.json({ dial_configured: !!env('MACRODROID_DIAL_URL') });
  }

  if (action === 'dial') {
    const dialUrl = env('MACRODROID_DIAL_URL');
    if (!dialUrl) return Response.json({ ok: false, error: 'Click-to-call is not set up (MACRODROID_DIAL_URL in .env).' });
    const number = String(body.number || '').replace(/[^\d+]/g, '');
    // Listening to network voicemail: ring the short code (e.g. 22203) from the alert text.
    // Only 3–6 digit codes, and not logged as a call to anyone.
    const voicemail = body.purpose === 'voicemail';
    if (voicemail ? !/^\d{3,6}$/.test(number) : number.replace(/\D/g, '').length < 6) {
      return Response.json({ ok: false, error: voicemail ? 'Not a voicemail number.' : 'Not a phone number.' });
    }
    if (voicemail) {
      const err = await ringPhone(dialUrl, number);
      return Response.json(err ? { ok: false, error: err } : { ok: true });
    }
    // Log the call against the client whose number this is, if we know them. The log is written
    // before the phone is asked to dial: the phone reports "missed" within a second of starting
    // our call, and incomingCall uses this log to recognise that as our own outgoing call.
    let client: any = body.client_id ? await base44.asServiceRole.entities.Client.get(body.client_id).catch(() => null) : null;
    let who = '';
    if (!client) {
      const m = await findByPhone(base44, number);   // client numbers, then contacts; live before archived
      client = m?.client || null; who = m?.name || '';
    }
    const log: any = await base44.asServiceRole.entities.ClientCommsLog.create({
      ...(client ? { client_id: client.id } : {}), channel: 'Phone Call', direction: 'Outbound',
      subject: `Outbound call to ${number}`, body: 'Dialled from the PSA on the business mobile.',
      sent_at: new Date().toISOString(), sent_by: user.full_name || user.email,
      contact_name: who || (client ? (client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim()) : number),
      source: 'Auto - Phone',
    }).catch(() => null);
    const err = await ringPhone(dialUrl, number);
    if (err) {
      if (log?.id) await base44.asServiceRole.entities.ClientCommsLog.delete(log.id).catch(() => {});
      return Response.json({ ok: false, error: err });
    }
    return Response.json({ ok: true });
  }

  if (!admin) return Response.json({ error: 'Admin only' }, { status: 403 });

  if (action === 'status') {
    let device: any = null, deviceError: string | null = null, webhooks: any[] = [];
    if (phoneConfigured()) {
      const d = await gatewayRequest('/devices').catch((e) => ({ ok: false, status: 0, data: (e as Error).message }));
      if (d.ok && Array.isArray(d.data)) {
        device = d.data.sort((a: any, b: any) => String(b.lastSeen || '').localeCompare(String(a.lastSeen || '')))[0] || null;
      } else deviceError = `Gateway ${d.status}: ${typeof d.data === 'string' ? d.data : JSON.stringify(d.data)}`.slice(0, 200);
      const w = await gatewayRequest('/webhooks').catch(() => ({ ok: false, status: 0, data: [] }));
      if (w.ok && Array.isArray(w.data)) webhooks = w.data.map((x: any) => ({ event: x.event, stale: !String(x.url || '').startsWith(hookBase()), url: String(x.url || '').replace(/secret=[^&]+/, 'secret=…') }));
    }
    return Response.json({
      sms_provider: smsProvider(false), bulk_provider: smsProvider(true),
      phone_configured: phoneConfigured(), twilio_configured: twilioConfigured(),
      signing_key: !!env('SMS_GATEWAY_SIGNING_KEY'), webhook_secret: !!env('INBOUND_WEBHOOK_SECRET'),
      dial_configured: !!env('MACRODROID_DIAL_URL'), app_url: appBase(), hook_base: hookBase(),
      device: device && { name: device.name, model: device.model, last_seen: device.lastSeen }, device_error: deviceError,
      webhooks, urls: env('INBOUND_WEBHOOK_SECRET') ? urls() : null,
    });
  }

  if (action === 'register_webhooks') {
    if (!phoneConfigured()) return Response.json({ ok: false, error: 'Add SMS_GATEWAY_USERNAME and SMS_GATEWAY_PASSWORD to .env first.' });
    if (!env('INBOUND_WEBHOOK_SECRET')) return Response.json({ ok: false, error: 'Add INBOUND_WEBHOOK_SECRET to .env first.' });
    const target = urls().sms_webhook;
    const existing = await gatewayRequest('/webhooks');
    // Remove earlier registrations pointing at this server, then add one per event.
    if (existing.ok && Array.isArray(existing.data)) {
      for (const w of existing.data) {
        // Any earlier PSA registration (old Base44 address, staff address or this one).
        if (String(w.url || '').includes('/functions/receiveSMS') && w.id) {
          await gatewayRequest(`/webhooks/${encodeURIComponent(w.id)}`, { method: 'DELETE' });
        }
      }
    }
    const out: any[] = [];
    for (const event of SMS_EVENTS) {
      const r = await gatewayRequest('/webhooks', { method: 'POST', body: JSON.stringify({ url: target, event }) });
      out.push({ event, ok: r.ok, error: r.ok ? undefined : `${r.status} ${typeof r.data === 'string' ? r.data : JSON.stringify(r.data)}`.slice(0, 200) });
    }
    return Response.json({ ok: out.every((o) => o.ok), results: out });
  }

  if (action === 'test_sms') {
    const to = String(body.to || '').trim();
    if (!to) return Response.json({ ok: false, error: 'Enter a mobile number.' });
    const r = await sendSms(to, body.message || 'Test message from the PSA. If you got this, texts from the PSA are working.', { bulk: !!body.bulk });
    return Response.json({ ok: r.results[0]?.ok, provider: r.provider, to: toE164(to), error: r.results[0]?.error, id: r.results[0]?.id });
  }

  return Response.json({ error: 'Unknown action' }, { status: 400 });
});

// One way to send a text, used by every function that sends SMS.
//
// Providers:
//   phone  — "SMS Gateway for Android" on the business mobile (sms-gate.app, cloud mode).
//            Texts go out from the EE SIM, so customers see the same number they ring.
//   twilio — Twilio Messaging (kept for bulk/marketing sends and as a fallback).
//
// .env:
//   SMS_PROVIDER=phone | twilio            default: phone if SMS_GATEWAY_USERNAME is set, else twilio
//   SMS_BULK_PROVIDER=twilio | phone       default: twilio if configured, else the normal provider
//   SMS_GATEWAY_USERNAME / SMS_GATEWAY_PASSWORD   from the app's Home tab (Cloud server)
//   SMS_GATEWAY_URL                        default https://api.sms-gate.app/3rdparty/v1
//   TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_PHONE_NUMBER

export type SmsProvider = 'phone' | 'twilio';
export type SmsResult = { to: string; ok: boolean; id?: string; error?: string };

const env = (k: string) => (Deno.env.get(k) || '').trim();

export function phoneConfigured(): boolean {
  return !!(env('SMS_GATEWAY_USERNAME') && env('SMS_GATEWAY_PASSWORD'));
}

export function twilioConfigured(): boolean {
  return !!(env('TWILIO_ACCOUNT_SID') && env('TWILIO_AUTH_TOKEN') && env('TWILIO_PHONE_NUMBER'));
}

export function smsProvider(bulk = false): SmsProvider | null {
  const normal = (env('SMS_PROVIDER') as SmsProvider) || (phoneConfigured() ? 'phone' : 'twilio');
  if (bulk) {
    const b = (env('SMS_BULK_PROVIDER') as SmsProvider) || (twilioConfigured() ? 'twilio' : normal);
    if (b === 'twilio' && twilioConfigured()) return 'twilio';
    if (b === 'phone' && phoneConfigured()) return 'phone';
  }
  if (normal === 'phone' && phoneConfigured()) return 'phone';
  if (normal === 'twilio' && twilioConfigured()) return 'twilio';
  return phoneConfigured() ? 'phone' : twilioConfigured() ? 'twilio' : null;
}

/** UK-friendly E.164: 07700 900123 -> +447700900123. */
export function toE164(n: string): string {
  let s = String(n || '').replace(/[^\d+]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (s.startsWith('+')) return s;
  if (s.startsWith('44')) return '+' + s;
  if (s.startsWith('0')) return '+44' + s.slice(1);
  return s ? '+44' + s : s;
}

function gatewayBase(): string {
  return (env('SMS_GATEWAY_URL') || 'https://api.sms-gate.app/3rdparty/v1').replace(/\/$/, '');
}

export function gatewayAuth(): string {
  return 'Basic ' + btoa(`${env('SMS_GATEWAY_USERNAME')}:${env('SMS_GATEWAY_PASSWORD')}`);
}

/** Call the SMS Gateway cloud API (also used to register webhooks). */
export async function gatewayRequest(path: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; data: any }> {
  const res = await fetch(gatewayBase() + path, {
    signal: AbortSignal.timeout(20_000), // a stuck gateway must not hold up the sender
    ...init,
    headers: { Authorization: gatewayAuth(), 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const text = await res.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch { /* plain text */ }
  return { ok: res.ok, status: res.status, data };
}

async function sendViaPhone(to: string, text: string): Promise<SmsResult> {
  try {
    const r = await gatewayRequest('/messages', {
      method: 'POST',
      // Texts older than 12 hours (phone off) are dropped rather than sent late.
      body: JSON.stringify({ textMessage: { text }, phoneNumbers: [toE164(to)], ttl: 43200 }),
    });
    if (!r.ok) return { to, ok: false, error: `Phone gateway ${r.status}: ${typeof r.data === 'string' ? r.data : (r.data?.message || JSON.stringify(r.data))}`.slice(0, 300) };
    return { to, ok: true, id: r.data?.id };
  } catch (e) {
    return { to, ok: false, error: `Phone gateway unreachable: ${(e as Error).message}` };
  }
}

async function sendViaTwilio(to: string, text: string): Promise<SmsResult> {
  const sid = env('TWILIO_ACCOUNT_SID');
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      signal: AbortSignal.timeout(20_000),
      headers: {
        Authorization: 'Basic ' + btoa(`${sid}:${env('TWILIO_AUTH_TOKEN')}`),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: toE164(to), From: env('TWILIO_PHONE_NUMBER'), Body: text }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { to, ok: false, error: data.message || `Twilio ${res.status}` };
    return { to, ok: true, id: data.sid };
  } catch (e) {
    return { to, ok: false, error: `Twilio unreachable: ${(e as Error).message}` };
  }
}

/** Send one text to each number. Never throws. */
export async function sendSms(to: string | string[], text: string, opts: { bulk?: boolean } = {}):
  Promise<{ provider: SmsProvider | null; results: SmsResult[] }> {
  const list = (Array.isArray(to) ? to : [to]).map((s) => String(s || '').trim()).filter(Boolean);
  const provider = smsProvider(!!opts.bulk);
  if (!provider) {
    return {
      provider,
      results: list.map((n) => ({
        to: n, ok: false,
        error: 'SMS is not set up: add SMS_GATEWAY_USERNAME and SMS_GATEWAY_PASSWORD (phone) or the TWILIO_ settings to .env',
      })),
    };
  }
  const results: SmsResult[] = [];
  for (const n of list) results.push(provider === 'phone' ? await sendViaPhone(n, text) : await sendViaTwilio(n, text));
  return { provider, results };
}

/** Check an SMS Gateway webhook signature (HMAC-SHA256 of raw body + timestamp). */
export async function verifyGatewaySignature(rawBody: string, signature: string | null, timestamp: string | null): Promise<boolean> {
  const key = env('SMS_GATEWAY_SIGNING_KEY');
  if (!key || !signature || !timestamp) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(rawBody + timestamp)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (hex.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ signature.toLowerCase().charCodeAt(i);
  return diff === 0;
}

// Square card payments: payment links for invoices and pay-as-you-go top-ups, and recording
// the payment when Square says it's done (webhook, or the 10-minute check of pending links).
//
// .env: SQUARE_ACCESS_TOKEN            (Developer dashboard → your app → Credentials)
//       SQUARE_ENVIRONMENT=production   (or sandbox, for testing with sandbox credentials)
//       SQUARE_LOCATION_ID              (optional: the first active location is used)
//       SQUARE_WEBHOOK_SIGNATURE_KEY    (optional but recommended: Webhooks → subscription)
// Webhook URL to give Square: <public portal address>/functions/squareWebhook, event payment.updated.
import { publicBase } from './campaign.ts';

const env = (k: string) => (Deno.env.get(k) ?? '').trim();
const SQUARE_VERSION = '2024-10-17';

export function squareConfig() {
  const sandbox = env('SQUARE_ENVIRONMENT').toLowerCase() === 'sandbox';
  return {
    token: env('SQUARE_ACCESS_TOKEN'),
    sandbox,
    base: sandbox ? 'https://connect.squareupsandbox.com' : 'https://connect.squareup.com',
    locationId: env('SQUARE_LOCATION_ID'),
    signatureKey: env('SQUARE_WEBHOOK_SIGNATURE_KEY'),
    webhookUrl: `${publicBase()}/functions/squareWebhook`,
  };
}
export const squareConfigured = () => !!squareConfig().token;

export async function sq(method: string, path: string, body?: any): Promise<any> {
  const c = squareConfig();
  if (!c.token) throw new Error('Square is not connected: add SQUARE_ACCESS_TOKEN to /srv/netevo-psa/.env');
  const r = await fetch(`${c.base}${path}`, {
    method,
    headers: { Authorization: `Bearer ${c.token}`, 'Square-Version': SQUARE_VERSION, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await r.text();
  let data: any = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!r.ok) {
    const why = (data.errors || []).map((e: any) => e.detail || e.code).join('; ') || text.slice(0, 200);
    throw new Error(`Square ${method} ${path.split('?')[0]} → ${r.status}: ${why}`);
  }
  return data;
}

let locationCache: { id: string; name: string; currency: string } | null = null;
export async function squareLocation() {
  if (locationCache) return locationCache;
  const c = squareConfig();
  const { locations = [] } = await sq('GET', '/v2/locations');
  const loc = (c.locationId ? locations.find((l: any) => l.id === c.locationId) : null) || locations.find((l: any) => l.status === 'ACTIVE') || locations[0];
  if (!loc) throw new Error('No Square location found on this account');
  locationCache = { id: loc.id, name: loc.name, currency: loc.currency || 'GBP' };
  return locationCache;
}

/** A Square checkout page for a fixed amount. */
export async function createPaymentLink(o: { name: string; amount: number; note?: string; email?: string; redirect?: string }) {
  const loc = await squareLocation();
  const pence = Math.round(o.amount * 100);
  if (pence < 100) throw new Error('Card payments must be at least £1.00');
  const r = await sq('POST', '/v2/online-checkout/payment-links', {
    idempotency_key: crypto.randomUUID(),
    quick_pay: { name: o.name.slice(0, 255), price_money: { amount: pence, currency: loc.currency }, location_id: loc.id },
    ...(o.note ? { payment_note: o.note.slice(0, 500) } : {}),
    ...(o.redirect ? { checkout_options: { redirect_url: o.redirect } } : {}),
    ...(o.email ? { pre_populated_data: { buyer_email: o.email } } : {}),
  });
  const l = r.payment_link || {};
  return { id: String(l.id || ''), url: String(l.url || l.long_url || ''), order_id: String(l.order_id || '') };
}

export async function deletePaymentLink(id: string) {
  if (id) await sq('DELETE', `/v2/online-checkout/payment-links/${id}`).catch(() => {});
}

/** The completed card payment on an order, if any. */
export async function completedPaymentForOrder(orderId: string): Promise<{ id: string; amount: number; receipt_url: string } | null> {
  const { order } = await sq('GET', `/v2/orders/${orderId}`);
  for (const t of order?.tenders || []) {
    if (!t.payment_id) continue;
    const { payment } = await sq('GET', `/v2/payments/${t.payment_id}`);
    if (payment?.status === 'COMPLETED') return { id: payment.id, amount: (Number(payment.amount_money?.amount) || 0) / 100, receipt_url: payment.receipt_url || '' };
  }
  return null;
}

/** Square signs webhooks: base64(HMAC-SHA256(key, notification URL + raw body)). */
export async function verifySquareSignature(rawBody: string, signature: string, key: string, url: string): Promise<boolean> {
  if (!key || !signature) return false;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(url + rawBody)));
  const expected = btoa(String.fromCharCode(...mac));
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/London' });

/**
 * Record a completed Square payment against its CardPayment: a payment on the invoice, or
 * account credit for a top-up. Safe to call twice (webhook and the check can both see it).
 */
export async function recordCardPayment(db: any, cp: any, pay: { id: string; amount: number; receipt_url?: string }) {
  if (cp.status === 'paid' || (cp.square_payment_id && cp.square_payment_id === pay.id)) return { already: true };
  const [fresh] = await db.CardPayment.filter({ id: cp.id });
  if (fresh?.status === 'paid') return { already: true };
  const amount = round2(pay.amount || cp.amount);
  const ref = `Square card payment ${pay.id}`;
  const upd: any = { status: 'paid', square_payment_id: pay.id, paid_amount: amount, paid_at: new Date().toISOString() };
  let message = '';
  if (cp.kind === 'invoice' && cp.invoice_id) {
    const [inv] = await db.Invoice.filter({ id: cp.invoice_id });
    if (inv) {
      const payments = [...(inv.payments || [])];
      if (!payments.some((p: any) => p.reference === ref)) {
        payments.push({ id: `pay_${Date.now()}_sq`, payment_type: 'Square', amount, payment_date: today(), reference: ref, notes: pay.receipt_url ? `Receipt: ${pay.receipt_url}` : '' });
        const paid = round2((Number(inv.amount_paid) || 0) + amount);
        await db.Invoice.update(inv.id, { payments, amount_paid: paid, status: paid >= (Number(inv.total) || 0) - 0.004 ? 'Paid' : 'Partial' });
      }
      message = `£${amount.toFixed(2)} paid by card on invoice ${inv.invoice_number}`;
    }
  } else if (cp.kind === 'topup' && cp.client_id) {
    const credit = await db.ClientCredit.create({ client_id: cp.client_id, amount, amount_used: 0, payment_type: 'Square', payment_date: today(), reference: ref, notes: 'Pay-as-you-go top-up by card', status: 'Available' });
    upd.credit_id = credit.id;
    message = `£${amount.toFixed(2)} pay-as-you-go top-up paid by card`;
  }
  await db.CardPayment.update(cp.id, upd);
  if (cp.square_link_id) await deletePaymentLink(cp.square_link_id); // a paid link can't be paid again
  return { recorded: true, message };
}

/** The card payment link for what's left to pay on an invoice: reused while the balance is the same. */
export async function invoiceCardLink(db: any, invoice: any, o: { by?: string; source?: string; email?: string } = {}) {
  if (['Paid', 'Cancelled', 'Write-off', 'Draft'].includes(invoice.status)) throw new Error(invoice.status === 'Draft' ? 'Send the invoice before taking a card payment' : `This invoice is ${invoice.status}`);
  const balance = round2((Number(invoice.total) || 0) - (Number(invoice.amount_paid) || 0));
  if (balance < 1) throw new Error('Nothing left to pay on this invoice');
  const pending = (await db.CardPayment.filter({ invoice_id: invoice.id }).catch(() => [])).filter((p: any) => p.status === 'pending');
  const same = pending.find((p: any) => round2(p.amount) === balance && p.url);
  if (same) return same;
  for (const p of pending) { await deletePaymentLink(p.square_link_id); await db.CardPayment.update(p.id, { status: 'cancelled' }); }
  const name = `Invoice ${invoice.invoice_number || ''}`.trim();
  const link = await createPaymentLink({ name, amount: balance, note: name, email: o.email, redirect: `${publicBase()}/portal?paid=${encodeURIComponent(invoice.invoice_number || '')}` });
  return await db.CardPayment.create({
    kind: 'invoice', status: 'pending', client_id: invoice.client_id || '', invoice_id: invoice.id, amount: balance, description: name,
    url: link.url, square_link_id: link.id, square_order_id: link.order_id, created_by_email: o.by || '', source: o.source || 'staff',
  });
}

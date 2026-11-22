// Public (portal host), signed webhook from Square: payment.updated → record the card payment.
// Square → Developer dashboard → Webhooks: URL <portal>/functions/squareWebhook, event payment.updated;
// copy its signature key into SQUARE_WEBHOOK_SIGNATURE_KEY.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { recordCardPayment, squareConfig, verifySquareSignature } from '../../shared/square.ts';

Deno.serve(async (req) => {
  const c = squareConfig();
  if (!c.signatureKey) return Response.json({ error: 'Webhook signature key not configured' }, { status: 401 });
  const raw = await req.text();
  const ok = await verifySquareSignature(raw, req.headers.get('x-square-hmacsha256-signature') || '', c.signatureKey, c.webhookUrl);
  if (!ok) return Response.json({ error: 'Invalid signature' }, { status: 401 });
  let evt: any = {};
  try { evt = JSON.parse(raw); } catch { return Response.json({ error: 'Bad JSON' }, { status: 400 }); }
  const pay = evt?.data?.object?.payment;
  if (!String(evt?.type || '').startsWith('payment.') || pay?.status !== 'COMPLETED' || !pay.order_id) return Response.json({ ok: true, ignored: true });

  const db = createClientFromRequest(req).asServiceRole.entities;
  const [cp] = await db.CardPayment.filter({ square_order_id: pay.order_id }).catch(() => []);
  if (!cp) return Response.json({ ok: true, unknown: true }); // a payment not made through the PSA
  const r = await recordCardPayment(db, cp, { id: pay.id, amount: (Number(pay.amount_money?.amount) || 0) / 100, receipt_url: pay.receipt_url || '' });
  if (r.recorded) {
    const staff = (await db.User.list('-created_date', 200).catch(() => [])).filter((u: any) => !u.disabled && ['admin', 'manager'].includes(u.role));
    for (const u of staff) await db.Notification.create({ user_email: u.email, type: 'info', is_read: false, title: 'Card payment received', message: r.message || 'Paid by card through Square',
      link: cp.invoice_id ? `/invoices/${cp.invoice_id}` : `/clients/${cp.client_id}`, entity_type: 'CardPayment' }).catch(() => {});
  }
  return Response.json({ ok: true, ...r });
});

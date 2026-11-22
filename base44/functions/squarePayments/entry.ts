// Square card payments for staff: payment links for invoices and pay-as-you-go top-ups.
// actions: status | invoice_link | topup_link | check | cancel | list | check_pending (scheduled)
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { completedPaymentForOrder, createPaymentLink, deletePaymentLink, invoiceCardLink, recordCardPayment, squareConfig, squareConfigured, squareLocation } from '../../shared/square.ts';
import { publicBase } from '../../shared/campaign.ts';

const STAFF = ['admin', 'manager', 'technician', 'sales'];
const errText = (e: unknown) => String((e as any)?.message || e).slice(0, 300);

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user || !STAFF.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const db = b.asServiceRole.entities;
  const body = await req.json().catch(() => ({}));
  const one = async (entity: string, id: string) => (id ? (await db[entity].filter({ id }))[0] : null) || null;

  // Tell admins and managers about a card payment that came in.
  const notify = async (title: string, message: string, link: string) => {
    const staff = (await db.User.list('-created_date', 200).catch(() => [])).filter((u: any) => !u.disabled && ['admin', 'manager'].includes(u.role));
    for (const u of staff) await db.Notification.create({ user_email: u.email, type: 'info', is_read: false, title, message, link, entity_type: 'CardPayment' }).catch(() => {});
  };
  const check = async (cp: any) => {
    if (cp.status !== 'pending' || !cp.square_order_id) return { status: cp.status };
    const pay = await completedPaymentForOrder(cp.square_order_id);
    if (!pay) return { status: 'pending' };
    const r = await recordCardPayment(db, cp, pay);
    if (r.recorded) {
      const client = await one('Client', cp.client_id);
      const name = client?.company_name || `${client?.first_name || ''} ${client?.last_name || ''}`.trim() || 'A client';
      await notify(`Card payment: ${name}`, r.message || 'Paid by card through Square', cp.invoice_id ? `/invoices/${cp.invoice_id}` : `/clients/${cp.client_id}`);
    }
    return { status: 'paid' };
  };

  try {
    if (body.action === 'status') {
      const c = squareConfig();
      let location = null, error = '';
      if (c.token) location = await squareLocation().catch((e) => { error = errText(e); return null; });
      return Response.json({ configured: !!c.token, sandbox: c.sandbox, location, error, webhook_url: c.webhookUrl, webhook_signed: !!c.signatureKey });
    }
    if (body.action === 'list') {
      const q: any = body.invoice_id ? { invoice_id: body.invoice_id } : body.client_id ? { client_id: body.client_id } : null;
      if (!q) throw new Error('Give an invoice or a client');
      return Response.json({ configured: squareConfigured(), payments: await db.CardPayment.filter(q, '-created_date', 50) });
    }
    if (body.action === 'invoice_link') {
      const inv = await one('Invoice', body.invoice_id);
      if (!inv) throw new Error('Invoice not found');
      const client = inv.client_id ? await one('Client', inv.client_id) : null;
      return Response.json({ payment: await invoiceCardLink(db, inv, { by: user.email, source: 'staff', email: client?.email || undefined }) });
    }
    if (body.action === 'topup_link') {
      const client = await one('Client', body.client_id);
      if (!client) throw new Error('Client not found');
      const amount = Math.round((Number(body.amount) || 0) * 100) / 100;
      if (amount < 1) throw new Error('Enter an amount of at least £1');
      const name = `Pay-as-you-go credit – ${client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim()}`;
      const link = await createPaymentLink({ name, amount, note: name, email: client.email || undefined, redirect: `${publicBase()}/portal?topup=1` });
      const cp = await db.CardPayment.create({ kind: 'topup', status: 'pending', client_id: client.id, service_id: body.service_id || '', amount, description: name,
        url: link.url, square_link_id: link.id, square_order_id: link.order_id, created_by_email: user.email, source: 'staff' });
      return Response.json({ payment: cp });
    }
    if (body.action === 'check') {
      const cp = await one('CardPayment', body.id);
      if (!cp) throw new Error('Card payment not found');
      const r = await check(cp);
      return Response.json({ ...r, payment: await one('CardPayment', cp.id) });
    }
    if (body.action === 'cancel') {
      const cp = await one('CardPayment', body.id);
      if (!cp) throw new Error('Card payment not found');
      if (cp.status !== 'pending') throw new Error(`This payment is ${cp.status}`);
      const r = await check(cp); // don't cancel one that was just paid
      if (r.status === 'paid') return Response.json({ payment: await one('CardPayment', cp.id), note: 'It had already been paid.' });
      await deletePaymentLink(cp.square_link_id);
      return Response.json({ payment: await db.CardPayment.update(cp.id, { status: 'cancelled' }) });
    }
    // Scheduled every 10 minutes: catches payments if the webhook isn't set up or missed one.
    if (body.action === 'check_pending') {
      if (!squareConfigured()) return Response.json({ ok: true, skipped: 'Square not connected' });
      const since = new Date(Date.now() - 60 * 86400000).toISOString();
      const pending = (await db.CardPayment.filter({ status: 'pending' }, '-created_date', 200)).filter((p: any) => String(p.created_date || '') >= since);
      const out: any[] = [];
      for (const cp of pending) out.push({ id: cp.id, ...(await check(cp).catch((e) => ({ error: errText(e) }))) });
      return Response.json({ ok: true, checked: pending.length, results: out.filter((x) => x.status !== 'pending') });
    }
    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: errText(e) }, { status: 500 });
  }
});

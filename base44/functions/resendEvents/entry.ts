// Public (portal host), Svix-signed webhook from Resend: bounces and spam complaints.
// Every bounce, failure or suppression (any email, not just campaigns) puts the address on the bounce list
// (EmailSuppression), so future emails to it are skipped. A complaint unsubscribes them from marketing.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { Webhook } from 'npm:svix@1';
import { withdrawConsent } from '../../shared/campaign.ts';
import { type BounceKind, recordBounce, SOFT_LIMIT } from '../../shared/emailSuppression.ts';

Deno.serve(async (req) => {
  const secret = Deno.env.get('RESEND_EVENTS_WEBHOOK_SECRET');
  if (!secret) return Response.json({ error: 'Webhook secret not configured' }, { status: 401 });
  const raw = await req.text();
  let evt: any;
  try {
    evt = new Webhook(secret).verify(raw, {
      'svix-id': req.headers.get('svix-id') || '',
      'svix-timestamp': req.headers.get('svix-timestamp') || '',
      'svix-signature': req.headers.get('svix-signature') || '',
    });
  } catch {
    return Response.json({ error: 'Invalid signature' }, { status: 401 });
  }

  const type = evt?.type;
  const emailId = evt?.data?.email_id;
  const PROBLEMS = ['email.bounced', 'email.complained', 'email.failed', 'email.suppressed'];
  if (!PROBLEMS.includes(type) || !emailId) return Response.json({ ok: true, ignored: true });

  const sr = createClientFromRequest(req).asServiceRole;
  const now = new Date().toISOString();
  const b = evt.data.bounce || {};
  const kind: BounceKind = type === 'email.complained' ? 'complaint' : type === 'email.failed' ? 'failed' : type === 'email.suppressed' ? 'suppressed'
    : (!b.type || /permanent|hard/i.test(b.type)) ? 'hard' : 'soft';
  const reason = (type === 'email.bounced' ? [b.type, b.subType, b.message] : type === 'email.failed' ? [evt.data.failed?.reason || 'Resend could not send it'] : type === 'email.suppressed' ? ['On Resend’s suppression list (bounced or complained before)'] : ['Marked as spam'])
    .filter(Boolean).join(' · ').slice(0, 500);
  const subject = String(evt.data.subject || '');
  const to: string[] = (Array.isArray(evt.data.to) ? evt.data.to : [evt.data.to]).filter(Boolean);

  const [send] = await sr.entities.CampaignSend.filter({ resend_id: emailId }).catch(() => []);
  const [client] = send ? await sr.entities.Client.filter({ id: send.client_id }).catch(() => []) : [];

  // Campaign email: its send record, and spam complaints withdraw marketing consent.
  if (send) {
    if (kind === 'complaint') {
      await sr.entities.CampaignSend.update(send.id, { status: 'complained', unsubscribed_at: now });
      await sr.entities.CampaignEvent.create({ send_id: send.id, client_id: send.client_id, template_id: send.template_id, type: 'complaint', at: now });
      if (client) await withdrawConsent(sr, client, 'spam_complaint', { send_id: send.id, recorded_by: 'system' });
    } else {
      await sr.entities.CampaignSend.update(send.id, { status: kind === 'failed' || kind === 'suppressed' ? 'failed' : 'bounced', bounced_at: now, bounce_reason: reason, ...(kind === 'failed' || kind === 'suppressed' ? { error: reason } : {}) });
      await sr.entities.CampaignEvent.create({ send_id: send.id, client_id: send.client_id, template_id: send.template_id, type: 'bounce', at: now });
    }
  }

  // Mark the email failed on the client's Communication log, so it shows there with a Resend button.
  if (kind !== 'complaint' && !(kind === 'soft')) {
    const logs = await sr.entities.ClientCommsLog.filter({ email_message_id: emailId }).catch(() => []);
    for (const l of logs) await sr.entities.ClientCommsLog.update(l.id, { delivery_status: 'failed', delivery_error: reason || 'Bounced' }).catch(() => {});
  }

  // Every email (campaigns, invoices, tickets, quotes…): the address goes on the bounce list.
  const results: any[] = [];
  for (const addr of to.length ? to : [send?.recipient_email].filter(Boolean)) {
    results.push(await recordBounce(sr, { email: addr, kind, reason, subject: subject || send?.template_name, client_id: send?.client_id, send_id: send?.id, at: now }).catch(() => null));
  }

  // Not a campaign: staff need to know the invoice / ticket / quote email didn't arrive.
  if (!send && kind !== 'complaint') {
    const r = results.find(Boolean);
    const who = r?.clients?.map((c: any) => c.name).filter(Boolean).join(', ');
    const staff = (await sr.entities.User.list('-created_date', 200).catch(() => [])).filter((u: any) => !u.disabled && ['admin', 'manager'].includes(u.role));
    const title = kind === 'soft' && !r?.suppression?.active ? 'Email delayed (temporary bounce)' : 'Email bounced';
    const msg = `"${subject || 'An email'}" to ${to.join(', ')}${who ? ` (${who})` : ''} ${kind === 'soft' ? 'bounced temporarily' : 'could not be delivered'}: ${reason}.${r?.suppression?.active ? ' Future emails to this address will be skipped until the address is changed or the bounce is cleared on the client.' : ` It will be skipped after ${SOFT_LIMIT} temporary bounces.`}`;
    for (const u of staff) await sr.entities.Notification.create({ user_email: u.email, type: 'system_alert', is_read: false, title, message: msg.slice(0, 600), link: r?.clients?.[0]?.id ? `/clients/${r.clients[0].id}` : '/settings?tab=email_limits' }).catch(() => {});
  }
  return Response.json({ ok: true });
});

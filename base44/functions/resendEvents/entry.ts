// Public (portal host), Svix-signed webhook from Resend: bounces and spam complaints.
// A hard bounce marks the client's address as bounced; a complaint unsubscribes them.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { Webhook } from 'npm:svix@1';
import { withdrawConsent } from '../../shared/campaign.ts';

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
  if (!['email.bounced', 'email.complained'].includes(type) || !emailId) return Response.json({ ok: true, ignored: true });

  const sr = createClientFromRequest(req).asServiceRole;
  const [send] = await sr.entities.CampaignSend.filter({ resend_id: emailId }).catch(() => []);
  if (!send) return Response.json({ ok: true, unknown: true }); // not a campaign email
  const [client] = await sr.entities.Client.filter({ id: send.client_id }).catch(() => []);
  const now = new Date().toISOString();

  if (type === 'email.bounced') {
    const b = evt.data.bounce || {};
    const hard = !b.type || /permanent|hard/i.test(b.type);
    await sr.entities.CampaignSend.update(send.id, { status: 'bounced', bounced_at: now, bounce_reason: [b.type, b.subType, b.message].filter(Boolean).join(' · ').slice(0, 500) });
    await sr.entities.CampaignEvent.create({ send_id: send.id, client_id: send.client_id, template_id: send.template_id, type: 'bounce', at: now });
    if (hard && client && String(client.email || '').toLowerCase() === String(send.recipient_email || '').toLowerCase()) {
      await sr.entities.Client.update(client.id, { email_bounced: true });
    }
  } else {
    await sr.entities.CampaignSend.update(send.id, { status: 'complained', unsubscribed_at: now });
    await sr.entities.CampaignEvent.create({ send_id: send.id, client_id: send.client_id, template_id: send.template_id, type: 'complaint', at: now });
    if (client) await withdrawConsent(sr, client, 'spam_complaint', { send_id: send.id, recorded_by: 'system' });
  }
  return Response.json({ ok: true });
});

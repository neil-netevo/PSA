// Public (portal host): unsubscribe and opt-in pages for marketing email.
//   GET  ?c=<client>&s=<sig>&a=unsub|optin[&t=<send token>] → confirmation page
//   POST same URL → does it (also RFC 8058 one-click unsubscribe from the List-Unsubscribe header)
// GET never changes anything, so link scanners can't unsubscribe people.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor } from '../../shared/company.ts';
import { giveConsent, verifyClient, withdrawConsent } from '../../shared/campaign.ts';

const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function page(co: any, title: string, inner: string, status = 200) {
  const logo = co.company_logo_url ? `<img src="${esc(co.company_logo_url)}" alt="${esc(co.company_trading_name)}" style="max-height:56px;max-width:220px;margin-bottom:20px">` : '';
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f3f4f6;color:#111827}
.card{max-width:440px;margin:48px auto;background:#fff;border-radius:12px;padding:32px 28px;box-shadow:0 1px 3px rgba(0,0,0,.08);text-align:center}
h1{font-size:20px;margin:0 0 12px}p{color:#4b5563;line-height:1.55;margin:0 0 16px}
button{background:#1d4ed8;color:#fff;border:0;border-radius:8px;padding:12px 22px;font-size:15px;font-weight:600;cursor:pointer}
.muted{font-size:13px;color:#6b7280;margin-top:20px}@media(max-width:480px){.card{margin:16px}}</style></head>
<body><div class="card">${logo}${inner}<p class="muted">${esc(co.company_trading_name || '')}${co.company_phone ? ' · ' + esc(co.company_phone) : ''}</p></div></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const sr = base44.asServiceRole;
  const co = await companyFor(base44).catch(() => ({} as any));
  const url = new URL(req.url);
  const clientId = url.searchParams.get('c') || '';
  const action = url.searchParams.get('a') === 'optin' ? 'optin' : 'unsub';
  const token = url.searchParams.get('t') || '';

  if (!(await verifyClient(clientId, url.searchParams.get('s') || ''))) {
    return page(co, 'Link not valid', `<h1>This link isn't valid</h1><p>Please use the link from your most recent email, or reply to it and we'll update your preferences.</p>`, 400);
  }
  const [client] = await sr.entities.Client.filter({ id: clientId }).catch(() => []);
  if (!client) return page(co, 'Not found', `<h1>We couldn't find your details</h1><p>Reply to our email and we'll update your preferences.</p>`, 404);
  const email = esc(client.email || 'your address');

  if (req.method !== 'POST') {
    return action === 'unsub'
      ? page(co, 'Unsubscribe', `<h1>Unsubscribe?</h1><p>Stop marketing emails to <strong>${email}</strong>. You'll still get emails about your repairs, tickets and invoices.</p>
         <form method="post"><button type="submit">Unsubscribe</button></form>`)
      : page(co, 'Stay in touch', `<h1>Stay in touch?</h1><p>Get occasional emails from ${esc(co.company_trading_name || 'us')} at <strong>${email}</strong>: security alerts, tips and offers. You can unsubscribe at any time.</p>
         <form method="post"><button type="submit">Yes, keep me updated</button></form>`);
  }

  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',')[0] || '';
  const [send] = token ? await sr.entities.CampaignSend.filter({ tracking_token: token }).catch(() => []) : [];
  const now = new Date().toISOString();
  const extra = { ip, send_id: send?.id || null, recorded_by: 'client' };

  if (action === 'unsub') {
    const oneClick = url.searchParams.get('one') === '1';
    await withdrawConsent(sr, client, oneClick ? 'one_click_unsubscribe' : 'unsubscribe_link', extra);
    if (send) {
      await sr.entities.CampaignSend.update(send.id, { unsubscribed_at: now }).catch(() => {});
      await sr.entities.CampaignEvent.create({ send_id: send.id, client_id: client.id, template_id: send.template_id, type: 'unsubscribe', at: now, ip }).catch(() => {});
    }
    if (oneClick) return new Response('Unsubscribed', { status: 200 });
    return page(co, 'Unsubscribed', `<h1>You're unsubscribed</h1><p>We won't send marketing emails to <strong>${email}</strong> again. Changed your mind? Just reply to any of our emails.</p>`);
  }

  await giveConsent(sr, client, 'optin_link', extra);
  if (send) await sr.entities.CampaignEvent.create({ send_id: send.id, client_id: client.id, template_id: send.template_id, type: 'opt_in', at: now, ip }).catch(() => {});
  return page(co, 'Thank you', `<h1>Thank you</h1><p>We'll keep <strong>${email}</strong> up to date. Every email has an unsubscribe link if you change your mind.</p>`);
});

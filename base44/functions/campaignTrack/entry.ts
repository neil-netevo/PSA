// Public (portal host): records email opens and link clicks, then serves a pixel or redirects.
//   /functions/campaignTrack?t=<token>&o=1   → 1×1 gif, counts an open
//   /functions/campaignTrack?t=<token>&l=<n> → 302 to the n-th link of that email, counts a click
// Only links stored on the send can be redirected to, so this is not an open redirect.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { publicBase } from '../../shared/campaign.ts';

const GIF = Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), (c) => c.charCodeAt(0));
const pixel = () => new Response(GIF, { headers: { 'content-type': 'image/gif', 'cache-control': 'no-store, max-age=0' } });

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const token = url.searchParams.get('t') || '';
  const isOpen = url.searchParams.get('o') === '1';
  const li = url.searchParams.get('l');
  const fallback = `${publicBase()}/portal`;
  if (!/^[a-f0-9]{32}$/.test(token)) return isOpen ? pixel() : Response.redirect(fallback, 302);

  const sr = createClientFromRequest(req).asServiceRole;
  const [send] = await sr.entities.CampaignSend.filter({ tracking_token: token }).catch(() => []);
  if (!send) return isOpen ? pixel() : Response.redirect(fallback, 302);

  const now = new Date().toISOString();
  const ua = (req.headers.get('user-agent') || '').slice(0, 300);
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',')[0] || '';
  const base = { send_id: send.id, client_id: send.client_id, template_id: send.template_id, at: now, user_agent: ua, ip };

  if (isOpen) {
    await Promise.all([
      sr.entities.CampaignEvent.create({ ...base, type: 'open' }),
      sr.entities.CampaignSend.update(send.id, { open_count: (send.open_count || 0) + 1, first_opened_at: send.first_opened_at || now }),
    ]).catch(() => {});
    return pixel();
  }

  const target = (send.links || [])[Number(li)];
  if (!target) return Response.redirect(fallback, 302);
  await Promise.all([
    sr.entities.CampaignEvent.create({ ...base, type: 'click', url: target }),
    sr.entities.CampaignSend.update(send.id, {
      click_count: (send.click_count || 0) + 1, first_clicked_at: send.first_clicked_at || now, last_clicked_url: target,
      // A click means it was opened, even if images were blocked.
      first_opened_at: send.first_opened_at || now, open_count: Math.max(send.open_count || 0, 1),
    }),
  ]).catch(() => {});
  return Response.redirect(target, 302);
});

// Public (portal host): records email opens and link clicks, then serves a pixel or redirects.
//   /functions/campaignTrack?t=<token>&o=1   → 1×1 gif, counts an open
//   /functions/campaignTrack?t=<token>&l=<n> → 302 to the n-th link of that email, counts a click
// Only links stored on the send can be redirected to, so this is not an open redirect.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { articleUrl, isScannerClick, publicBase } from '../../shared/campaign.ts';

const GIF = Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), (c) => c.charCodeAt(0));
const pixel = () => new Response(GIF, { headers: { 'content-type': 'image/gif', 'cache-control': 'no-store, max-age=0' } });

// Article reads from the portal page: { t?, post_id, seconds, scroll }
async function recordRead(req: Request) {
  const b = await req.json().catch(() => ({}));
  const sr = createClientFromRequest(req).asServiceRole;
  const [post] = /^[a-f0-9]{24}$/.test(String(b.post_id || '')) ? await sr.entities.Post.filter({ id: b.post_id }).catch(() => []) : [];
  if (!post) return new Response(null, { status: 204 });
  const token = String(b.t || '');
  const [send] = /^[a-f0-9]{32}$/.test(token) ? await sr.entities.CampaignSend.filter({ tracking_token: token }).catch(() => []) : [];
  const seconds = Math.max(0, Math.min(3600, Math.round(Number(b.seconds) || 0)));
  const scroll = Math.max(0, Math.min(100, Math.round(Number(b.scroll) || 0)));
  const ev = {
    type: 'read', post_id: post.id, send_id: send?.id || null, client_id: send?.client_id || null, template_id: send?.template_id || null,
    at: new Date().toISOString(), read_seconds: seconds, scroll_pct: scroll,
    referrer: String(b.src || b.ref || '').toLowerCase().replace(/[^a-z0-9.-]/g, '').slice(0, 40), user_agent: (req.headers.get('user-agent') || '').slice(0, 300),
  };
  // One read event per page view: the page sends an id and we update it as they keep reading.
  if (b.view_id && /^[a-f0-9]{24}$/.test(b.view_id)) {
    const [old] = await sr.entities.CampaignEvent.filter({ id: b.view_id, type: 'read', post_id: post.id }).catch(() => []);
    if (old) { await sr.entities.CampaignEvent.update(old.id, { read_seconds: Math.max(old.read_seconds || 0, seconds), scroll_pct: Math.max(old.scroll_pct || 0, scroll) }); return Response.json({ view_id: old.id }); }
  }
  const created = await sr.entities.CampaignEvent.create(ev);
  await sr.entities.Post.update(post.id, { read_count: (post.read_count || 0) + 1 }).catch(() => {});
  return Response.json({ view_id: created.id });
}

Deno.serve(async (req) => {
  if (req.method === 'POST') return await recordRead(req);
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
  // A link checker: send it on, but don't count it as the client clicking (or opening).
  const scanner = isScannerClick({ type: 'click', at: now }, send.sent_at);
  await Promise.all([
    sr.entities.CampaignEvent.create({ ...base, type: 'click', url: target, ...(scanner ? { scanner: true } : {}) }),
    scanner ? sr.entities.CampaignSend.update(send.id, { scanner_click_count: (send.scanner_click_count || 0) + 1 }) : sr.entities.CampaignSend.update(send.id, {
      click_count: (send.click_count || 0) + 1, first_clicked_at: send.first_clicked_at || now, last_clicked_url: target,
      // A click means it was opened, even if images were blocked.
      first_opened_at: send.first_opened_at || now, open_count: Math.max(send.open_count || 0, 1),
    }),
  ]).catch(() => {});
  // Article links carry the token so the portal page can tie the read to this client.
  const dest = target.startsWith(articleUrl('')) ? `${target}${target.includes('?') ? '&' : '?'}t=${token}` : target;
  return Response.redirect(dest, 302);
});

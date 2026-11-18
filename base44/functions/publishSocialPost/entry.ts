// Publish an approved post to a Facebook Page (now or scheduled), record LinkedIn posts,
// and refresh reach / reactions / comments / shares (daily job).
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { decrypt, graph, postLink } from '../../shared/social.ts';
import { publicBase, publicFileUrls } from '../../shared/campaign.ts';

const STAFF = ['admin', 'manager', 'sales'];

async function fbStats(fbPostId: string, token: string) {
  const out: any = { updated_at: new Date().toISOString() };
  const p = await graph(fbPostId, { fields: 'permalink_url,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)', access_token: token });
  out.permalink = p.permalink_url || null;
  out.reactions = p.reactions?.summary?.total_count ?? 0;
  out.comments = p.comments?.summary?.total_count ?? 0;
  out.shares = p.shares?.count ?? 0;
  // Meta renames insight metrics from time to time: ask for each one separately and skip any it rejects.
  for (const [key, metric] of [['reach', 'post_impressions_unique'], ['views', 'post_media_view'], ['clicks', 'post_clicks']]) {
    try {
      const r = await graph(`${fbPostId}/insights`, { metric, access_token: token });
      const v = r.data?.[0]?.values?.[0]?.value;
      if (typeof v === 'number') out[key] = v;
    } catch { /* metric not available */ }
  }
  return out;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || !STAFF.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const sr = base44.asServiceRole;
  const body = await req.json().catch(() => ({}));
  const now = new Date().toISOString();

  const loadPost = async () => {
    const [p] = await sr.entities.Post.filter({ id: body.post_id });
    if (!p) throw new Error('Post not found');
    return p;
  };
  const account = async (id?: string) => {
    const all = await sr.entities.SocialAccount.filter({ platform: 'facebook' });
    const a = id ? all.find((x: any) => x.id === id) : (all.find((x: any) => x.is_default) || all[0]);
    if (!a) throw new Error('No Facebook Page connected. Connect one under Campaigns → Social.');
    return { ...a, token: await decrypt(a.token_enc) };
  };
  const saveSocial = async (p: any, key: string, val: any) => {
    const social = { ...(p.social || {}), [key]: { ...(p.social?.[key] || {}), ...val } };
    await sr.entities.Post.update(p.id, { social });
    return social;
  };

  try {
    // ── Facebook: publish now, or schedule (10 minutes to 30 days ahead) ──
    if (body.action === 'publish_facebook') {
      const p = await loadPost();
      if (!['approved', 'sent'].includes(p.status)) return Response.json({ error: 'Only approved posts can be published' }, { status: 400 });
      const text = String(p.facebook_text || '').trim();
      if (!text) return Response.json({ error: 'The Facebook text is empty' }, { status: 400 });
      const a = await account(body.account_id);
      const link = postLink(p, publicBase(), 'facebook');
      const message = link ? `${text}\n\n${link}` : text;
      const image = p.images?.facebook_url ? publicFileUrls(p.images.facebook_url) : '';
      let when = 0;
      if (body.schedule_at) {
        when = Math.floor(new Date(body.schedule_at).getTime() / 1000);
        const secs = when - Math.floor(Date.now() / 1000);
        if (!(secs >= 600 && secs <= 30 * 86400)) return Response.json({ error: 'Schedule between 10 minutes and 30 days from now' }, { status: 400 });
      }
      const sched = when ? { published: 'false', scheduled_publish_time: String(when) } : {};
      const res = image
        ? await graph(`${a.page_id}/photos`, { url: image, caption: message, access_token: a.token, ...sched }, 'POST')
        : await graph(`${a.page_id}/feed`, { message, ...(link ? { link } : {}), access_token: a.token, ...sched }, 'POST');
      const fbPostId = res.post_id || res.id;
      const social = await saveSocial(p, 'facebook', {
        account_id: a.id, page_name: a.name, fb_post_id: fbPostId, photo_id: image ? res.id : null,
        status: when ? 'scheduled' : 'published', published_at: when ? null : now, scheduled_for: when ? new Date(when * 1000).toISOString() : null,
        published_by: user.email, error: null,
      });
      if (!when) {
        await sr.entities.Post.update(p.id, { status: 'sent', last_sent_at: now });
        try { const st = await fbStats(fbPostId, a.token); await saveSocial({ ...p, social }, 'facebook', { permalink: st.permalink, stats: st }); } catch { /* stats come later */ }
      }
      return Response.json({ success: true, scheduled: !!when, fb_post_id: fbPostId });
    }

    // Cancel a scheduled Facebook post
    if (body.action === 'cancel_facebook') {
      const p = await loadPost();
      const f = p.social?.facebook;
      if (!f?.fb_post_id || f.status !== 'scheduled') return Response.json({ error: 'Nothing scheduled' }, { status: 400 });
      const a = await account(f.account_id);
      await graph(f.photo_id || f.fb_post_id, { access_token: a.token }, 'DELETE').catch(() => {});
      const social = { ...(p.social || {}) }; delete social.facebook;
      await sr.entities.Post.update(p.id, { social });
      return Response.json({ success: true });
    }

    // ── LinkedIn: posted by hand; record it so it shows on the post ───────
    if (body.action === 'linkedin_mark') {
      const p = await loadPost();
      const u = String(body.url || '').trim();
      if (u && !/^https:\/\/(www\.)?linkedin\.com\//.test(u)) return Response.json({ error: 'That doesn\'t look like a LinkedIn link' }, { status: 400 });
      await saveSocial(p, 'linkedin', { url: u || null, posted_at: now, posted_by: user.email, status: 'published' });
      if (p.status === 'approved') await sr.entities.Post.update(p.id, { status: 'sent', last_sent_at: now });
      return Response.json({ success: true });
    }

    // ── Refresh stats: one post, or every post published in the last 90 days (daily job) ──
    if (body.action === 'refresh_stats') {
      const posts = body.post_id ? [await loadPost()] : (await sr.entities.Post.list('-updated_date', 500)).filter((p: any) => p.social?.facebook?.fb_post_id);
      const cutoff = Date.now() - 90 * 86400_000;
      let updated = 0; const errors: string[] = [];
      for (const p of posts) {
        const f = p.social?.facebook;
        if (!f?.fb_post_id) continue;
        // Scheduled posts that have gone out: flip to published.
        const due = f.status === 'scheduled' && f.scheduled_for && Date.parse(f.scheduled_for) <= Date.now();
        if (!body.post_id && !due && f.published_at && Date.parse(f.published_at) < cutoff) continue;
        try {
          const a = await account(f.account_id);
          const st = await fbStats(f.fb_post_id, a.token);
          const extra: any = { stats: st, permalink: st.permalink || f.permalink };
          if (due) { extra.status = 'published'; extra.published_at = f.scheduled_for; await sr.entities.Post.update(p.id, { status: 'sent', last_sent_at: f.scheduled_for }); }
          await saveSocial(p, 'facebook', extra);
          updated++;
        } catch (e) { errors.push(`${p.title}: ${(e as Error).message}`); }
      }
      return Response.json({ success: true, updated, errors });
    }

    // Article reads for a post, split by where readers came from
    if (body.action === 'reads') {
      const ev = await sr.entities.CampaignEvent.filter({ post_id: body.post_id, type: 'read' }, '-at', 5000);
      const by: Record<string, { reads: number; seconds: number; finished: number }> = {};
      for (const e of ev) {
        const k = e.send_id ? 'email' : (e.referrer || 'direct');
        by[k] ||= { reads: 0, seconds: 0, finished: 0 };
        by[k].reads++; by[k].seconds += e.read_seconds || 0; if ((e.scroll_pct || 0) >= 80) by[k].finished++;
      }
      return Response.json({ total: ev.length, by });
    }

    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    const msg = (e as Error).message;
    if (body.action === 'publish_facebook' && body.post_id) {
      const [p] = await sr.entities.Post.filter({ id: body.post_id }).catch(() => []);
      if (p) await sr.entities.Post.update(p.id, { social: { ...(p.social || {}), facebook: { ...(p.social?.facebook || {}), last_error: msg, last_error_at: now } } }).catch(() => {});
    }
    return Response.json({ success: false, error: msg }, { status: 500 });
  }
});

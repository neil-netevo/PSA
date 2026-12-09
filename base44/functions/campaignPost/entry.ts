// Posts: build channel versions from an idea, edit, review and approve, photos, test sends.
// Approval is only done here, so a post's email template is switched on only once approved.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor } from '../../shared/company.ts';
import { articleUrl, describeRules, slugify } from '../../shared/campaign.ts';
import { learnContent, learnedBrief, scoreAndSave } from '../../shared/contentScore.ts';

const STAFF = ['admin', 'manager', 'sales'];
// Reviewers: admins, plus anyone with "Campaign reviewer" ticked in Users.
const ADMINS = ['admin'];
const EDITABLE = ['title', 'brief', 'audience_id', 'audience_name', 'email', 'linkedin_text', 'facebook_text', 'image', 'images', 'article', 'sources', 'topics', 'evergreen', 'reuse_gap_months'];
const CONTENT = ['title', 'email', 'linkedin_text', 'facebook_text', 'image', 'images', 'article'];

const PART_SCHEMAS: Record<string, any> = {
  email: {
    type: 'object', description: 'Marketing email',
    properties: {
      subject: { type: 'string', description: 'Under 45 characters (the send adds "Netevo | IT News | " in front), no clickbait. Avoid words spam filters link with phishing: refund, verify, account suspended, bank details, password, urgent, free, winner, £ amounts' },
      preview: { type: 'string', description: 'Inbox preview line, under 90 characters' },
      body_html: { type: 'string', description: 'Email body as simple HTML (<p>, <strong>, <ul><li>). Start "Hi {{first_name}},". 120-220 words. Do not add a sign-off or signature: the sender signature is added automatically. Write it as a helpful note from a local IT company, not a warning bulletin. No images, no buttons (added separately).' },
      button_label: { type: 'string', description: 'Call-to-action button text, 2-5 words' },
    },
    required: ['subject', 'preview', 'body_html', 'button_label'],
  },
  linkedin_text: { type: 'string', description: 'LinkedIn company-page post, professional tone for business owners, 80-200 words, short paragraphs, 2-4 relevant hashtags at the end, no links in the text' },
  facebook_text: { type: 'string', description: 'Facebook page post, friendly and plain for home users, 40-100 words, one or two emoji at most, 1-2 hashtags' },
  image: {
    type: 'object', description: 'Text and photo for the branded graphic',
    properties: {
      headline: { type: 'string', description: 'Graphic headline, at most 7 words' },
      subhead: { type: 'string', description: 'Graphic subheading, at most 12 words' },
      photo_query: { type: 'string', description: '2-4 word stock-photo search, e.g. "laptop home office"' },
    },
    required: ['headline', 'subhead', 'photo_query'],
  },
  article: {
    type: 'object', description: 'Longer article for the customer portal that the email links to',
    properties: {
      title: { type: 'string' },
      body_html: { type: 'string', description: '400-700 words of simple HTML (<h2>, <p>, <ul><li>, <strong>). Practical, accurate, UK English. End with how the company can help and its phone number.' },
    },
    required: ['title', 'body_html'],
  },
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const sr = base44.asServiceRole;
  const reviewerEmails = async () => (await sr.entities.UserPermission.filter({ campaign_reviewer: true }).catch(() => [])).map((x: any) => String(x.user_email || '').toLowerCase());
  const isReviewer = ADMINS.includes(user.role) || (await reviewerEmails()).includes(String(user.email).toLowerCase());
  if (!STAFF.includes(user.role) && !isReviewer) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const { action } = body;
  const now = () => new Date().toISOString();

  const getPost = async () => {
    const [p] = await sr.entities.Post.filter({ id: body.post_id });
    if (!p) throw new Error('Post not found');
    return p;
  };

  // Ask Claude for some or all channel versions.
  const generate = async (ctx: { headline: string; summary?: string; why?: string; sources?: any[]; audience?: any; brief?: string; instructions?: string; current?: any }, parts: string[]) => {
    const OUR = await companyFor(base44);
    // Write the subject and opening the way our clients have responded to best.
    const steer = learnedBrief(await learnContent(sr).catch(() => null)).replace('Favour ideas like the ones that did well.', 'Write the subject line, preview and opening in the style that got opened and clicked most.');
    const props: any = {}; for (const k of parts) props[k] = PART_SCHEMAS[k];
    const schema = { type: 'object', properties: { ...props, title: { type: 'string', description: 'Internal title for the post' } }, required: [...parts, 'title'] };
    const prompt = `Write marketing content for ${OUR.company_trading_name}, a UK IT support company. Phone ${OUR.company_phone || ''}, website ${OUR.website_url || ''}.
UK English, plain and warm, accurate, no hype or scare tactics. Use the placeholders {{first_name}} and {{our_company}} in the email exactly as written.

Topic: ${ctx.headline}
${ctx.summary ? `Summary: ${ctx.summary}\n` : ''}${ctx.why ? `Why it suits the audience: ${ctx.why}\n` : ''}${ctx.brief ? `Brief from staff: ${ctx.brief}\n` : ''}Audience: ${ctx.audience ? `${ctx.audience.name}: ${describeRules(ctx.audience.rules || {})}` : 'all clients'}
${ctx.sources?.length ? `Sources (check facts against these):\n${ctx.sources.map((s: any) => `- ${s.title}: ${s.url}`).join('\n')}\n` : ''}${ctx.current ? `Current draft, to improve rather than replace wholesale:\n${JSON.stringify(ctx.current).slice(0, 6000)}\n` : ''}${ctx.instructions ? `Changes asked for: ${ctx.instructions}\n` : ''}
${steer ? `\n${steer}\n` : ''}
Check any facts, dates and figures on the web before using them. Write these parts: ${parts.join(', ')}.`;
    return await sr.integrations.Core.InvokeLLM({ prompt, response_json_schema: schema, add_context_from_internet: true }) as any;
  };

  // Keep the post's email template in step. Inactive until approved.
  const syncTemplate = async (p: any, active: boolean) => {
    const e = p.email || {};
    const img = p.images?.email_url;
    const url = p.article_slug && p.article?.body_html ? articleUrl(p.article_slug) : (e.button_url || '');
    const html = (e.preview ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${e.preview}</div>` : '')
      + (img ? `<p style="margin:0 0 20px"><img src="${img}" alt="${(p.image?.headline || p.title || '').replace(/"/g, '&quot;')}" width="600" style="width:100%;max-width:600px;height:auto;border-radius:8px;display:block"></p>` : '')
      + (e.body_html || '');
    const data = {
      name: `Post: ${p.title}`, campaign_type: 'Marketing', is_marketing: true, is_active: active,
      subject: e.subject || p.title, body_html: html, post_id: p.id,
      button_links: url && e.button_label ? [{ label: e.button_label, url, color: p.image?.color || '#0b63f4' }] : [],
    };
    if (p.template_id) {
      const [t] = await sr.entities.CampaignTemplate.filter({ id: p.template_id });
      if (t) { await sr.entities.CampaignTemplate.update(t.id, data); return t.id; }
    }
    const t = await sr.entities.CampaignTemplate.create(data);
    await sr.entities.Post.update(p.id, { template_id: t.id });
    return t.id;
  };

  // Free stock photos: Pexels when a key is set, otherwise Openverse public-domain (CC0) photos, which need no key or credit.
  const searchPhotos = async (query: string, count: number, orientation = 'landscape') => {
    const key = Deno.env.get('PEXELS_API_KEY');
    const q = encodeURIComponent(String(query || 'computer').slice(0, 80));
    if (key) {
      const r = await fetch(`https://api.pexels.com/v1/search?query=${q}&per_page=${count}&orientation=${orientation}`, { headers: { Authorization: key } });
      if (!r.ok) throw new Error(`Pexels: ${r.status}`);
      return ((await r.json()).photos || []).map((ph: any) => ({ id: ph.id, thumb: ph.src?.medium, full: ph.src?.large2x || ph.src?.large, photographer: ph.photographer, page: ph.url, alt: ph.alt }));
    }
    const aspect = orientation === 'square' ? 'square' : orientation === 'portrait' ? 'tall' : 'wide';
    const ov = async (extra: string, qq = q) => {
      const r = await fetch(`https://api.openverse.org/v1/images/?q=${qq}&license=cc0,pdm&aspect_ratio=${aspect}&mature=false&page_size=${count}${extra}`, { headers: { 'user-agent': 'NetevoPSA/1.0' } });
      if (!r.ok) throw new Error(`Openverse: ${r.status}`);
      return ((await r.json()).results || []).filter((x: any) => x.url && /^https:/.test(x.url));
    };
    // Openverse matches every word, so drop leading words until enough photos come back.
    const words = String(query || 'computer').trim().split(/\s+/).slice(0, 5);
    let res: any[] = [];
    for (let i = 0; i < words.length && res.length < Math.min(count, 4); i++) {
      const sub = encodeURIComponent(words.slice(i).join(' '));
      // Proper stock libraries first: Flickr's public-domain photos are often unrelated news shots.
      res = [...res, ...(await ov('&category=photograph&source=stocksnap,rawpixel', sub))];
      if (res.length < Math.min(count, 4)) res = [...res, ...(await ov('&size=large', sub))];
    }
    res = res.filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i).slice(0, count);
    return res.map((x: any) => ({ id: x.id, thumb: x.thumbnail || x.url, full: x.url, photographer: x.creator || x.source || '', page: x.foreign_landing_url, alt: x.title }));
  };
  const PHOTO_HOSTS = /(^|\.)(pexels\.com|stocksnap\.io|openverse\.org|staticflickr\.com|wikimedia\.org|rawpixel\.com)$/;

  // Pick the first suitable free stock photo for the header graphic, or fall back to plain brand colour.
  const headerPhoto = async (query?: string) => {
    if (!query) return { layout: 'plain' };
    try {
      const ph = (await searchPhotos(query, 3))[0];
      const url = ph?.full;
      if (!url || !PHOTO_HOSTS.test(new URL(url).hostname)) return { layout: 'plain' };
      const img = await fetch(url);
      if (!img.ok) return { layout: 'plain' };
      const type = img.headers.get('content-type') || 'image/jpeg';
      const file = new File([new Uint8Array(await img.arrayBuffer())], 'photo.jpg', { type });
      const up: any = await sr.integrations.Core.UploadFile({ file });
      return { layout: 'photo', photo_url: up.file_url, photo_credit: ph.photographer || '' };
    } catch { return { layout: 'plain' }; }
  };

  try {
    // ── Build a post from an idea, or from a staff brief ──────────────────
    if (action === 'build' || action === 'from_briefing') {
      let idea: any = null;
      if (body.idea_id) [idea] = await sr.entities.ContentIdea.filter({ id: body.idea_id });
      let brief = body.brief || '';
      // An item from the morning IT briefing: keep it as an idea, then rewrite it for clients.
      if (action === 'from_briefing') {
        const [b] = await sr.entities.DailyBriefing.filter({ id: body.briefing_id });
        const it = b?.sections?.[body.section]?.items?.[body.item];
        if (!it) return Response.json({ error: 'Briefing item not found' }, { status: 404 });
        if (it.post_id) return Response.json({ success: true, post_id: it.post_id, existing: true });
        idea = await sr.entities.ContentIdea.create({
          headline: it.title, summary: it.summary, why: it.why_it_matters, status: 'accepted', origin: 'staff',
          sources: (it.sources || []).map((x: any) => ({ title: x.name || x.url, url: x.url })),
          topics: [b.sections[body.section].key], found_at: now(), created_by_name: user.full_name || user.email,
        });
        brief = `${brief ? brief + '\n' : ''}This comes from our internal IT news briefing, written for IT staff. Rewrite it for our clients, who are small business owners and staff, not IT people: explain any jargon in plain words, say what it means for their business, give 2-4 simple things they should do or look out for, and how we can help (e.g. we can check or patch this for them). Do not copy the source articles' wording.${it.compare ? ` How it compares with what's available: ${it.compare}` : ''}`;
      }
      const audienceId = body.audience_id || idea?.audience_id;
      const [audience] = audienceId ? await sr.entities.Audience.filter({ id: audienceId }) : [null];
      const ctx = { headline: idea?.headline || brief || 'Untitled', summary: idea?.summary, why: idea?.why, sources: idea?.sources, audience, brief };
      const g = await generate(ctx, ['email', 'linkedin_text', 'facebook_text', 'image', 'article']);
      const title = g.title || ctx.headline;
      const post = await sr.entities.Post.create({
        title, idea_id: idea?.id || null, audience_id: audience?.id || null, audience_name: audience?.name || null,
        status: 'draft', brief, email: g.email || {}, linkedin_text: g.linkedin_text || '', facebook_text: g.facebook_text || '',
        image: { ...(g.image || {}), color: '#0b63f4', ...(await headerPhoto(g.image?.photo_query)) }, images: {}, article: g.article || {},
        article_slug: `${slugify(g.article?.title || title)}-${Math.random().toString(36).slice(2, 6)}`,
        sources: idea?.sources || [], topics: idea?.topics || [], evergreen: false, reuse_gap_months: 12, comments: [], read_count: 0,
      });
      if (idea) await sr.entities.ContentIdea.update(idea.id, { status: 'used', post_id: post.id });
      await scoreAndSave(sr, { post_ids: [post.id] }).catch(() => {});
      if (action === 'from_briefing') {
        const [b] = await sr.entities.DailyBriefing.filter({ id: body.briefing_id });
        const sections = b.sections.map((sec: any, si: number) => si !== body.section ? sec : { ...sec, items: sec.items.map((x: any, ii: number) => ii === body.item ? { ...x, post_id: post.id } : x) });
        await sr.entities.DailyBriefing.update(b.id, { sections });
      }
      return Response.json({ success: true, post_id: post.id });
    }

    // ── Rewrite one part (or all) with optional instructions ──────────────
    if (action === 'regenerate') {
      const p = await getPost();
      const parts = body.part === 'all' || !body.part ? ['email', 'linkedin_text', 'facebook_text', 'image', 'article'] : [body.part];
      if (!parts.every((k) => PART_SCHEMAS[k])) return Response.json({ error: 'Unknown part' }, { status: 400 });
      const [audience] = p.audience_id ? await sr.entities.Audience.filter({ id: p.audience_id }) : [null];
      const current: any = {}; for (const k of parts) current[k] = p[k];
      const g = await generate({ headline: p.title, brief: p.brief, sources: p.sources, audience, instructions: body.instructions, current }, parts);
      const upd: any = {};
      for (const k of parts) if (g[k] !== undefined) upd[k] = k === 'image' ? { ...(p.image || {}), ...g.image } : g[k];
      return Response.json({ success: true, changes: upd });  // the editor shows them; Save keeps them
    }

    // ── Save edits. Changing content of a post in review/approved sends it back to draft.
    if (action === 'save') {
      const p = await getPost();
      const ch = body.changes || {};
      const upd: any = {};
      for (const k of EDITABLE) if (k in ch) upd[k] = ch[k];
      const contentChanged = CONTENT.some((k) => k in upd && JSON.stringify(upd[k]) !== JSON.stringify(p[k]));
      if (contentChanged && ['in_review', 'approved'].includes(p.status)) {
        upd.status = 'draft'; upd.approved_by = null; upd.approved_at = null;
        upd.comments = [...(p.comments || []), { by: user.full_name || user.email, at: now(), text: 'Edited after review, so it needs approving again.', system: true }];
        if (p.template_id) await sr.entities.CampaignTemplate.update(p.template_id, { is_active: false }).catch(() => {});
      }
      // A new title or subject needs scoring again.
      if (p.score && (('title' in upd && upd.title !== p.title) || ('email' in upd && (upd.email?.subject !== p.email?.subject || upd.email?.preview !== p.email?.preview)))) upd.score = { ...p.score, stale: true };
      await sr.entities.Post.update(p.id, upd);
      return Response.json({ success: true, status: upd.status || p.status });
    }

    if (action === 'comment') {
      const p = await getPost();
      if (!String(body.text || '').trim()) return Response.json({ error: 'Empty comment' }, { status: 400 });
      await sr.entities.Post.update(p.id, { comments: [...(p.comments || []), { by: user.full_name || user.email, at: now(), text: String(body.text).slice(0, 2000) }] });
      return Response.json({ success: true });
    }

    if (action === 'am_reviewer') return Response.json({ reviewer: isReviewer });

    if (action === 'submit') {
      const p = await getPost();
      if (!p.email?.subject || !p.email?.body_html) return Response.json({ error: 'The email needs a subject and body first' }, { status: 400 });
      await syncTemplate(p, false);
      await sr.entities.Post.update(p.id, { status: 'in_review', submitted_by: user.email, submitted_at: now() });
      const ticked = await reviewerEmails();
      const approvers = (await sr.entities.User.list('-created_date', 200).catch(() => []))
        .filter((u: any) => !u.disabled && (ADMINS.includes(u.role) || ticked.includes(String(u.email).toLowerCase())) && u.email !== user.email);
      for (const a of approvers) {
        await sr.functions.invoke('createNotification', {
          user_email: a.email, type: 'info', title: 'Campaign post to review',
          message: `${user.full_name || user.email} sent "${p.title}" for approval.`, link: `/campaigns/posts/${p.id}`,
        }).catch(() => {});
      }
      return Response.json({ success: true });
    }

    if (action === 'approve') {
      if (!isReviewer) return Response.json({ error: 'Only admins and campaign reviewers can approve posts' }, { status: 403 });
      const p = await getPost();
      if (!['in_review', 'draft'].includes(p.status)) return Response.json({ error: `Can't approve a post that is ${p.status}` }, { status: 400 });
      await syncTemplate({ ...p }, true);
      await sr.entities.Post.update(p.id, {
        status: 'approved', approved_by: user.email, approved_at: now(), article_published: !!p.article?.body_html,
        comments: [...(p.comments || []), { by: user.full_name || user.email, at: now(), text: body.comment || 'Approved.', system: !body.comment }],
      });
      return Response.json({ success: true, template_id: p.template_id });
    }

    if (action === 'request_changes') {
      if (!isReviewer) return Response.json({ error: 'Only admins and campaign reviewers can review posts' }, { status: 403 });
      const p = await getPost();
      if (p.template_id) await sr.entities.CampaignTemplate.update(p.template_id, { is_active: false }).catch(() => {});
      await sr.entities.Post.update(p.id, {
        status: 'draft', approved_by: null, approved_at: null,
        comments: [...(p.comments || []), { by: user.full_name || user.email, at: now(), text: `Changes requested: ${body.comment || ''}`.trim() }],
      });
      return Response.json({ success: true });
    }

    if (action === 'archive' || action === 'unarchive') {
      const p = await getPost();
      if (p.template_id) await sr.entities.CampaignTemplate.update(p.template_id, { is_active: action === 'unarchive' && !!p.approved_at }).catch(() => {});
      await sr.entities.Post.update(p.id, { status: action === 'archive' ? 'archived' : (p.approved_at ? 'approved' : 'draft'), article_published: action === 'unarchive' && !!p.approved_at });
      return Response.json({ success: true });
    }

    // ── Send the email version to yourself ────────────────────────────────
    if (action === 'send_test') {
      const p = await getPost();
      const tid = await syncTemplate(p, p.status === 'approved' || p.status === 'sent');
      const r = await sr.functions.invoke('sendCampaignEmail', { action: 'send_test', template_id: tid, to: user.email, name: user.full_name || '', _service_invoke: true });
      return Response.json(r?.data || r);
    }

    // ── Stock photos (Pexels, free) ───────────────────────────────────────
    if (action === 'photos') {
      try {
        return Response.json({ configured: true, photos: await searchPhotos(body.query, 15, body.orientation || 'landscape') });
      } catch (e) { return Response.json({ configured: true, photos: [], error: (e as Error).message }); }
    }

    // Copy a stock photo into our own files so the browser can draw it on a canvas.
    if (action === 'import_photo') {
      const u = new URL(String(body.url || ''));
      if (u.protocol !== 'https:' || !PHOTO_HOSTS.test(u.hostname)) return Response.json({ error: 'Only stock photos from the photo search can be imported' }, { status: 400 });
      const r = await fetch(u);
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !type.startsWith('image/')) return Response.json({ error: 'Could not download photo' }, { status: 400 });
      const buf = new Uint8Array(await r.arrayBuffer());
      if (buf.length > 15_000_000) return Response.json({ error: 'Photo too large' }, { status: 400 });
      const file = new File([buf], `photo.${type.includes('png') ? 'png' : 'jpg'}`, { type });
      const up: any = await sr.integrations.Core.UploadFile({ file });
      return Response.json({ file_url: up.file_url });
    }

    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    return Response.json({ success: false, error: (e as Error).message }, { status: 500 });
  }
});

// Public (portal host): an approved post's article for /portal/article/:slug.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor } from '../../shared/company.ts';
import { cleanHtml, publicFileUrls } from '../../shared/campaign.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const body = await req.json().catch(() => ({}));
  const slug = String(body.slug || new URL(req.url).searchParams.get('slug') || '');
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return Response.json({ error: 'Not found' }, { status: 404 });
  const [p] = await base44.asServiceRole.entities.Post.filter({ article_slug: slug }).catch(() => []);
  // Staff can preview before approval by passing ?preview=1 while signed in on the staff site.
  const user = await base44.auth.me().catch(() => null);
  const visible = p && (p.article_published || (user && ['admin', 'manager', 'sales'].includes(user.role)));
  if (!visible || !p.article?.body_html) return Response.json({ error: 'Not found' }, { status: 404 });
  const co = await companyFor(base44);
  return Response.json({
    id: p.id, title: p.article.title || p.title,
    body_html: publicFileUrls(cleanHtml(p.article.body_html)),
    image_url: p.images?.linkedin_url ? publicFileUrls(p.images.linkedin_url) : null,
    published_at: p.approved_at || null, draft: !p.article_published,
    company: { name: co.company_trading_name, phone: co.company_phone || '', website: co.website_url || '', logo: co.company_logo_url || '', email: co.company_email || '' },
  });
});

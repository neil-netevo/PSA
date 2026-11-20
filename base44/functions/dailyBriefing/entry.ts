// Morning IT briefing, written overnight by a scheduled Claude routine and read in the PSA before the day's tasks.
// Public (portal host) but only usable with the x-briefing-token header matching BRIEFING_INGEST_TOKEN.
//   { action: "context" } → what the last briefing covered (so the next one starts there) plus live service status
//   { action: "save", briefing: {...} } → stores today's briefing (replaces one already saved today)
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { checkSource, londonDate } from '../../shared/serviceStatus.ts';
import { collectNews } from '../../shared/newsFeeds.ts';

const SECTIONS: Record<string, string> = {
  client_risk: 'Could affect your clients',
  security: 'Security and vulnerabilities',
  new_tech: 'New tech and how it compares',
  vendors: 'Vendor, licensing and price changes',
  trends: 'Trends in IT',
  business: 'Business movers and shakers',
  other: 'Also worth knowing',
};
const IMPACT = ['high', 'medium', 'low'];

const str = (v: unknown, max: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, max);
const url = (v: unknown) => { const s = str(v, 1000); return /^https?:\/\/[^\s]+$/i.test(s) ? s : ''; };
const iso = (v: unknown) => { const d = new Date(String(v || '')); return isNaN(d.getTime()) ? null : d.toISOString(); };

function sameToken(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function cleanItem(it: any) {
  const sources = (Array.isArray(it?.sources) ? it.sources : []).slice(0, 6)
    .map((s: any) => (typeof s === 'string' ? { name: '', url: url(s) } : { name: str(s?.name, 80), url: url(s?.url) }))
    .filter((s: any) => s.url);
  const item = {
    title: str(it?.title, 200),
    summary: str(it?.summary, 1500),
    why_it_matters: str(it?.why_it_matters, 800),
    compare: str(it?.compare, 800),
    impact: IMPACT.includes(it?.impact) ? it.impact : 'medium',
    date: str(it?.date, 40),
    sources,
  };
  return item.title ? item : null;
}

function cleanBriefing(b: any) {
  const sections = (Array.isArray(b?.sections) ? b.sections : [])
    .map((s: any) => {
      const key = SECTIONS[s?.key] ? s.key : 'other';
      const items = (Array.isArray(s?.items) ? s.items : []).slice(0, 12).map(cleanItem).filter(Boolean);
      return { key, title: SECTIONS[key], items };
    })
    .filter((s: any) => s.items.length);
  const actions = (Array.isArray(b?.actions) ? b.actions : []).slice(0, 10)
    .map((a: any) => (typeof a === 'string' ? { text: str(a, 300) } : { text: str(a?.text, 300), client_impact: !!a?.client_impact }))
    .filter((a: any) => a.text);
  return {
    headline: str(b?.headline, 1500),
    period_from: iso(b?.period_from),
    period_to: iso(b?.period_to) || new Date().toISOString(),
    actions,
    sections,
    item_count: sections.reduce((n: number, s: any) => n + s.items.length, 0),
    generated_by: str(b?.generated_by, 80) || 'Claude',
  };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return Response.json({ error: 'POST only' }, { status: 405 });
  const expected = Deno.env.get('BRIEFING_INGEST_TOKEN') || '';
  if (!sameToken(req.headers.get('x-briefing-token') || '', expected)) return Response.json({ error: 'Not authorised' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const sr = createClientFromRequest(req).asServiceRole;

  if (body.action === 'context') {
    // A re-run on the same day replaces today's briefing, so start from the one before it.
    const recent = (await sr.entities.DailyBriefing.list('-briefing_date', 6)).filter((r: any) => r.briefing_date !== londonDate());
    const last = recent[0];
    const since = last?.period_to || new Date(Date.now() - 72 * 3600e3).toISOString();
    const newsP = collectNews(since).catch((e) => ({ articles: [], cisa_kev_added: [], feeds_checked: 0, feed_errors: [String(e?.message || e)] }));
    const sources = (await sr.entities.StatusSource.list('sort_order', 200)).filter((s: any) => s.enabled !== false);
    const status = await Promise.all(sources.map(async (s: any) => {
      const r = await checkSource(s).catch((e) => ({ status: 'unknown', summary: String(e?.message || e), issues: [] } as any));
      return { name: s.name, status: r.status, summary: r.summary, issues: (r.issues || []).slice(0, 5).map((i: any) => ({ title: i.title, status: i.status, updated: i.updated })) };
    }));
    return Response.json({
      today: londonDate(),
      now: new Date().toISOString(),
      cover_from: since,
      already_reported: recent.flatMap((r: any) => (r.sections || []).flatMap((s: any) => (s.items || []).map((i: any) => i.title))).slice(0, 150),
      service_status: status,
      news: await newsP,
      sections: SECTIONS,
    });
  }

  if (body.action === 'save') {
    const b = cleanBriefing(body.briefing);
    if (!b.headline || !b.item_count) return Response.json({ error: 'A briefing needs a headline and at least one item' }, { status: 400 });
    const briefing_date = londonDate();
    const [existing] = await sr.entities.DailyBriefing.filter({ briefing_date });
    const rec = existing
      ? await sr.entities.DailyBriefing.update(existing.id, { ...b, read_by: [] })
      : await sr.entities.DailyBriefing.create({ ...b, briefing_date, read_by: [] });
    return Response.json({ ok: true, id: rec.id, briefing_date, items: b.item_count, replaced: !!existing });
  }

  return Response.json({ error: 'Unknown action' }, { status: 400 });
});

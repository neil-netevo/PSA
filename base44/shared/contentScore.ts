// Learning what our clients open, click and read, and scoring ideas and posts by how likely
// they are to be opened (readability of the subject/headline), clicked and read through.
//
// learnContent(): per sent post: delivered, opened (ignoring Apple prefetch opens in the first
// 3 minutes), clicked, article reads (30s+ or 60%+ scrolled), split by business / home clients,
// plus Facebook engagement; per topic, smoothed towards our average so one post doesn't swing it;
// and a few plain-English lessons from the AI. Cached in AppSetting content_insights/learned.
//
// scoreContent(): the AI rates each candidate against what worked (50 = our average), then the
// topic history nudges it. Saved on the idea or post as `score`.
import { clientKind, engagement } from './sendTimes.ts';
import { isScannerClick } from './campaign.ts';

const PREFETCH_MS = 3 * 60_000;
const SMOOTH = 60;               // sends of "average" mixed into each topic's rate
const STALE_MS = 6 * 3600_000;   // re-learn at most every 6 hours unless asked

type Rates = { delivered: number; opened: number; clicked: number; reads: number; engaged_reads: number };
const zero = (): Rates => ({ delivered: 0, opened: 0, clicked: 0, reads: 0, engaged_reads: 0 });
const add = (a: Rates, b: Rates) => { for (const k of Object.keys(b) as (keyof Rates)[]) a[k] += b[k]; };
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : null);
const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(n)));

export function audienceKind(a: any): 'business' | 'home' | 'mixed' {
  const c: string[] = a?.rules?.categories || [];
  if (c.length === 1 && c[0] === 'Business') return 'business';
  if (c.length === 1 && c[0] === 'Residential') return 'home';
  return 'mixed';
}

export async function learnContent(sr: any, force = false) {
  const [row] = await sr.entities.AppSetting.filter({ category: 'content_insights', key: 'learned' }).catch(() => []);
  let cached: any = null;
  try { cached = row?.value ? JSON.parse(row.value) : null; } catch { cached = null; }
  if (!force && cached && Date.now() - Date.parse(cached.learned_at) < STALE_MS) return cached;

  const posts = await sr.entities.Post.list('-updated_date', 500).catch(() => []);
  const sends = (await sr.entities.CampaignSend.filter({ post_id: { $ne: null } }, '-sent_at', 20000).catch(() => []))
    .filter((s: any) => s.post_id && s.tracking_token && s.sent_at && ['sent', 'bounced', 'complained'].includes(s.status) && !/@resend\.dev$/i.test(s.recipient_email || ''));
  const events = await sr.entities.CampaignEvent.filter({ type: { $in: ['open', 'click', 'read'] } }, '-at', 50000).catch(() => []);
  const clientIds = [...new Set(sends.map((s: any) => s.client_id).filter(Boolean))] as string[];
  const kindOf = new Map<string, string>();
  for (let i = 0; i < clientIds.length; i += 200) {
    for (const c of await sr.entities.Client.filter({ id: { $in: clientIds.slice(i, i + 200) } }).catch(() => [])) kindOf.set(c.id, clientKind(c));
  }

  const sendById = new Map<string, any>(sends.map((s: any) => [s.id, s]));
  const opened = new Set<string>(), clicked = new Set<string>(), read = new Set<string>(), engaged = new Set<string>();
  const anonReads = new Map<string, { reads: number; engaged: number; secs: number }>();
  const readSecs = new Map<string, number[]>();
  for (const e of events) {
    const s = e.send_id ? sendById.get(e.send_id) : null;
    if (e.type === 'read') {
      const deep = (Number(e.read_seconds) || 0) >= 30 || (Number(e.scroll_pct) || 0) >= 60;
      // Scanners load the page for a few seconds; only count reading time from real visits.
      if ((Number(e.read_seconds) || 0) < 10 && (Number(e.scroll_pct) || 0) < 60) continue;
      if (e.post_id) { const l = readSecs.get(e.post_id) || []; l.push(Number(e.read_seconds) || 0); readSecs.set(e.post_id, l); }
      if (s) { read.add(s.id); if (deep) engaged.add(s.id); opened.add(s.id); }
      else if (e.post_id) { const a = anonReads.get(e.post_id) || { reads: 0, engaged: 0, secs: 0 }; a.reads++; if (deep) a.engaged++; anonReads.set(e.post_id, a); }
      continue;
    }
    if (!s) continue;
    if (e.type === 'click') { if (isScannerClick(e, s.sent_at)) continue; clicked.add(s.id); opened.add(s.id); }
    else if (Date.parse(e.at) - Date.parse(s.sent_at) >= PREFETCH_MS) opened.add(s.id);
  }

  const total = zero();
  const out: any[] = [];
  for (const p of posts) {
    const mine = sends.filter((s: any) => s.post_id === p.id && s.status === 'sent');
    const fb = p.social?.facebook?.status === 'published' ? engagement(p.social.facebook.stats) : null;
    if (!mine.length && fb === null) continue;
    const r = zero(); const byKind: Record<string, Rates> = { business: zero(), home: zero() };
    for (const s of mine) {
      const x: Rates = { delivered: 1, opened: +opened.has(s.id), clicked: +clicked.has(s.id), reads: +read.has(s.id), engaged_reads: +engaged.has(s.id) };
      add(r, x); const k = kindOf.get(s.client_id); if (k && byKind[k]) add(byKind[k], x);
    }
    add(total, r);
    const secs = (readSecs.get(p.id) || []).sort((a, b) => a - b);
    out.push({
      id: p.id, title: p.title, subject: p.email?.subject || null, preview: p.email?.preview || null, topics: p.topics || [],
      audience: p.audience_name || null, sent: p.last_sent_at || mine[0]?.sent_at || null,
      ...r, open_rate: pct(r.opened, r.delivered), click_rate: pct(r.clicked, r.delivered), read_rate: pct(r.engaged_reads, r.delivered),
      click_to_open: pct(r.clicked, r.opened),
      by_kind: Object.fromEntries(Object.entries(byKind).filter(([, v]) => v.delivered).map(([k, v]) => [k, { delivered: v.delivered, open_rate: pct(v.opened, v.delivered), click_rate: pct(v.clicked, v.delivered) }])),
      median_read_seconds: secs.length ? secs[Math.floor(secs.length / 2)] : null,
      other_reads: anonReads.get(p.id)?.reads || 0,
      facebook_engagement: fb === null ? null : Math.round(fb * 1000) / 10,
    });
  }
  const base = { open: total.delivered ? total.opened / total.delivered : 0.25, click: total.delivered ? total.clicked / total.delivered : 0.03, read: total.delivered ? total.engaged_reads / total.delivered : 0.02 };

  // Topics, smoothed towards the average.
  const tAgg = new Map<string, Rates & { posts: number }>();
  for (const p of out) for (const t of p.topics) {
    const a = tAgg.get(t) || { ...zero(), posts: 0 }; a.posts++;
    add(a, { delivered: p.delivered, opened: p.opened, clicked: p.clicked, reads: p.reads, engaged_reads: p.engaged_reads }); tAgg.set(t, a);
  }
  const topics = [...tAgg.entries()].filter(([, a]) => a.delivered).map(([t, a]) => ({
    topic: t, posts: a.posts, delivered: a.delivered,
    open_lift: Math.round(((a.opened + SMOOTH * base.open) / (a.delivered + SMOOTH)) / (base.open || 1) * 100) / 100,
    click_lift: Math.round(((a.clicked + SMOOTH * base.click) / (a.delivered + SMOOTH)) / (base.click || 1) * 100) / 100,
  })).sort((a, b) => (b.open_lift + b.click_lift) - (a.open_lift + a.click_lift));

  const learned: any = {
    learned_at: new Date().toISOString(),
    posts_measured: out.filter((p) => p.delivered).length, emails_measured: total.delivered,
    average: { open_rate: pct(total.opened, total.delivered), click_rate: pct(total.clicked, total.delivered), read_rate: pct(total.engaged_reads, total.delivered) },
    base, posts: out.sort((a, b) => (b.open_rate ?? -1) - (a.open_rate ?? -1)), topics, lessons: cached?.lessons || [],
  };

  // Plain-English lessons, only when there's new evidence.
  const sig = `${total.delivered}|${total.opened}|${total.clicked}|${total.engaged_reads}|${out.length}`;
  if (out.length && (force || sig !== cached?.sig)) {
    try {
      const r: any = await sr.integrations.Core.InvokeLLM({
        prompt: `We are a UK IT support company emailing tips and news to our clients (homes and small businesses). Here is how our past emails and articles did. open_rate = % of delivered emails opened, click_rate = % clicked through to the article, read_rate = % who read the article properly, by_kind splits business and home clients. Clicks within 2 minutes of sending (email security scanners) and page loads under 10 seconds are already excluded. other_reads = article reads from people we couldn't tie to an email (shared links, social, or before tracking was fixed).

${JSON.stringify({ average: learned.average, posts: out.map(({ id, ...x }) => x), topics }, null, 1)}

Give 3 to 6 short, practical lessons about what our clients open, click and read: subject wording, topics, timing, business vs home differences. Base each on the numbers; when there is too little data to be sure, say so plainly in that lesson. One sentence each, plain English.`,
        response_json_schema: { type: 'object', properties: { lessons: { type: 'array', items: { type: 'string' } } }, required: ['lessons'] },
      });
      learned.lessons = (r?.lessons || []).map(String).slice(0, 6);
    } catch { /* keep the old lessons */ }
  }
  learned.sig = sig;
  const value = JSON.stringify(learned);
  if (row) await sr.entities.AppSetting.update(row.id, { value }).catch(() => {});
  else await sr.entities.AppSetting.create({ category: 'content_insights', key: 'learned', value }).catch(() => {});
  return learned;
}

/** A short summary of what works, for the idea finder's prompt. */
export function learnedBrief(l: any): string {
  if (!l?.posts_measured) return '';
  const best = l.posts.filter((p: any) => p.delivered >= 10).slice(0, 4).map((p: any) => `- "${p.subject || p.title}": ${p.open_rate}% opened, ${p.click_rate}% clicked`).join('\n');
  return `What our clients have opened and clicked so far (${l.emails_measured} emails, average ${l.average.open_rate}% opened, ${l.average.click_rate}% clicked):
${best}
${(l.lessons || []).map((x: string) => `- ${x}`).join('\n')}
Favour ideas like the ones that did well.`;
}

export type Candidate = { id: string; kind: 'idea' | 'post'; headline: string; subject?: string; preview?: string; summary?: string; topics?: string[]; audience?: string; audience_kind?: string };

/** Score candidates (open, click, read potential 0-100; 50 = our average) and estimate their rates. */
export async function scoreContent(sr: any, cands: Candidate[], learned: any) {
  const results = new Map<string, any>();
  const examples = (learned.posts || []).filter((p: any) => p.delivered >= 5).slice(0, 12).map((p: any) => ({
    subject: p.subject || p.title, topics: p.topics, audience: p.audience, open_rate: p.open_rate, click_rate: p.click_rate, read_rate: p.read_rate, by_kind: p.by_kind, facebook_engagement: p.facebook_engagement,
  }));
  for (let i = 0; i < cands.length; i += 12) {
    const batch = cands.slice(i, i + 12);
    const r: any = await sr.integrations.Core.InvokeLLM({
      prompt: `You judge marketing emails and articles for a UK IT support company whose readers are homes and small businesses (mostly non-technical).

What our clients have actually opened, clicked and read (average: ${learned.average?.open_rate ?? '?'}% opened, ${learned.average?.click_rate ?? '?'}% clicked, ${learned.average?.read_rate ?? '?'}% read the article):
${JSON.stringify(examples, null, 1) || '(no results yet)'}
Lessons so far:
${(learned.lessons || []).map((x: string) => `- ${x}`).join('\n') || '- none yet'}

Rate each candidate below for our readers, using the results above as your main guide and general email marketing knowledge where data is thin:
- open: how likely the subject or headline gets the email opened (clear, specific, relevant, timely, curiosity without clickbait, short)
- click: how likely they click through to read more (practical value, a clear reason to find out more)
- read: how likely they read the article to the end (useful, easy to follow)
Scores are 0-100 where 50 means as good as our average so far. Also give a one-sentence reason in plain English, naming which past email it is most like if any, and one concrete tip to score higher (e.g. a better subject line).

CANDIDATES:
${JSON.stringify(batch.map((c) => ({ id: c.id, headline: c.headline, subject: c.subject, preview: c.preview, summary: (c.summary || '').slice(0, 400), topics: c.topics, audience: c.audience, audience_kind: c.audience_kind })), null, 1)}`,
      response_json_schema: {
        type: 'object', required: ['scores'],
        properties: { scores: { type: 'array', items: { type: 'object', required: ['id', 'open', 'click', 'read', 'reason'], properties: {
          id: { type: 'string' }, open: { type: 'number' }, click: { type: 'number' }, read: { type: 'number' }, reason: { type: 'string' }, tip: { type: 'string' },
        } } } },
      },
    });
    for (const s of r?.scores || []) {
      const c = batch.find((x) => x.id === s.id);
      if (!c) continue;
      // Topic history nudges the AI's view (lift 1.2 = 20% better than average).
      const ts = (learned.topics || []).filter((t: any) => (c.topics || []).includes(t.topic));
      const lift = (k: 'open_lift' | 'click_lift') => ts.length ? ts.reduce((a: number, t: any) => a + t[k], 0) / ts.length : 1;
      const open = clamp((Number(s.open) || 50) * (0.7 + 0.3 * lift('open_lift')));
      const click = clamp((Number(s.click) || 50) * (0.7 + 0.3 * lift('click_lift')));
      const read = clamp(Number(s.read) || 50);
      const b = learned.base || { open: 0.25, click: 0.03, read: 0.02 };
      results.set(c.id, {
        open, click, read, overall: clamp(open * 0.4 + click * 0.4 + read * 0.2),
        est_open_rate: Math.round(Math.min(0.9, b.open * open / 50) * 1000) / 10,
        est_click_rate: Math.round(Math.min(0.5, b.click * click / 50) * 1000) / 10,
        reason: String(s.reason || '').slice(0, 300), tip: String(s.tip || '').slice(0, 300),
        based_on: { posts: learned.posts_measured || 0, emails: learned.emails_measured || 0 },
        scored_at: new Date().toISOString(),
      });
    }
  }
  return results;
}

/** Score ideas and/or posts and save the score on each. */
export async function scoreAndSave(sr: any, opts: { idea_ids?: string[]; post_ids?: string[]; all?: boolean; force_learn?: boolean }) {
  const learned = await learnContent(sr, !!opts.force_learn);
  const audiences = await sr.entities.Audience.list('name', 200).catch(() => []);
  const aud = (id: string) => audiences.find((a: any) => a.id === id);
  let ideas: any[] = [], posts: any[] = [];
  if (opts.idea_ids?.length) ideas = await sr.entities.ContentIdea.filter({ id: { $in: opts.idea_ids } }).catch(() => []);
  else if (opts.all) ideas = await sr.entities.ContentIdea.filter({ status: 'new' }, '-created_date', 60).catch(() => []);
  if (opts.post_ids?.length) posts = await sr.entities.Post.filter({ id: { $in: opts.post_ids } }).catch(() => []);
  else if (opts.all) posts = (await sr.entities.Post.list('-updated_date', 200).catch(() => [])).filter((p: any) => p.status !== 'archived' && (p.status !== 'sent' || p.evergreen));
  const cands: Candidate[] = [
    ...ideas.map((i) => ({ id: i.id, kind: 'idea' as const, headline: i.headline, summary: i.summary, topics: i.topics, audience: i.audience_name, audience_kind: audienceKind(aud(i.audience_id)) })),
    ...posts.map((p) => ({ id: p.id, kind: 'post' as const, headline: p.title, subject: p.email?.subject, preview: p.email?.preview, summary: p.brief || String(p.article?.body_html || '').replace(/<[^>]+>/g, ' ').slice(0, 400), topics: p.topics, audience: p.audience_name, audience_kind: audienceKind(aud(p.audience_id)) })),
  ];
  if (!cands.length) return { learned, scored: 0 };
  const scores = await scoreContent(sr, cands, learned);
  for (const c of cands) {
    const s = scores.get(c.id);
    if (!s) continue;
    if (c.kind === 'idea') await sr.entities.ContentIdea.update(c.id, { score: s }).catch(() => {});
    else await sr.entities.Post.update(c.id, { score: s }).catch(() => {});
  }
  return { learned, scored: scores.size, scores: Object.fromEntries(scores) };
}

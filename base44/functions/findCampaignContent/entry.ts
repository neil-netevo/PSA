// Content finder: asks Claude (with web search) for timely, relevant ideas per audience
// and drops them into the Content Ideas inbox. Runs weekly, or on demand for one audience.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor } from '../../shared/company.ts';
import { describeRules } from '../../shared/campaign.ts';
import { learnContent, learnedBrief, scoreAndSave } from '../../shared/contentScore.ts';

const SCHEMA = {
  type: 'object',
  properties: {
    ideas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          headline: { type: 'string', description: 'Short, plain-English headline a customer would click' },
          summary: { type: 'string', description: '2-3 sentences: what the post would say' },
          why: { type: 'string', description: 'Why this suits this audience right now' },
          topics: { type: 'array', items: { type: 'string' }, description: '1-3 short topic tags, e.g. scams, windows-10, backup' },
          sources: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, url: { type: 'string' } }, required: ['title', 'url'] } },
        },
        required: ['headline', 'summary', 'why', 'sources'],
      },
    },
  },
  required: ['ideas'],
};

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || !['admin', 'manager', 'sales'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const sr = base44.asServiceRole;
  const body = await req.json().catch(() => ({}));
  const per = Math.min(Math.max(Number(body.count) || 3, 1), 6);

  const OUR = await companyFor(base44);
  const [audiences, sources, recent] = await Promise.all([
    body.audience_id ? sr.entities.Audience.filter({ id: body.audience_id }) : sr.entities.Audience.list('name', 50),
    sr.entities.ContentSource.filter({ is_active: true }).catch(() => []),
    sr.entities.ContentIdea.list('-created_date', 80).catch(() => []),
  ]);
  // No audiences yet: one general run for all clients.
  const targets = audiences.length ? audiences : [{ id: null, name: 'All clients', rules: {} }];
  const sourceList = sources.map((s: any) => `- ${s.name}: ${s.url}${s.notes ? ` (${s.notes})` : ''}`).join('\n');
  const already = recent.map((i: any) => `- ${i.headline}`).join('\n');
  const today = new Date().toISOString().slice(0, 10);

  // What our clients actually open and click steers the search.
  const learned = await learnContent(sr).catch(() => null);
  const steer = learned ? learnedBrief(learned) : '';
  const newIds: string[] = [];
  let created = 0;
  const errors: string[] = [];
  for (const a of targets) {
    const prompt = `You find content ideas for ${OUR.company_trading_name}, a UK IT support company (${OUR.company_tagline || 'IT support for homes and small businesses'}).
Today is ${today}. Suggest ${per} ideas for short marketing emails and social posts for this audience:

Audience: "${a.name}" — ${describeRules(a.rules || {})}${a.description ? `. ${a.description}` : ''}

Good ideas are timely and useful to this audience: current scams and security warnings, end-of-support dates (Windows, Office, phones), backup and data-loss advice, seasonal topics, practical tips, and services ${OUR.company_trading_name} offers (repairs, upgrades, managed IT, security, backup). Explain things for non-technical readers. Avoid fear-mongering.

Search the web and base every idea on real, current, checkable facts. Give 1-3 source links per idea, preferring these trusted sources:
${sourceList || '- NCSC (ncsc.gov.uk), Action Fraud (actionfraud.police.uk), Microsoft (microsoft.com), Which? (which.co.uk)'}

${steer ? `${steer}\n\n` : ''}Don't repeat these recent ideas:
${already || '(none yet)'}`;
    try {
      const res: any = await sr.integrations.Core.InvokeLLM({ prompt, response_json_schema: SCHEMA, add_context_from_internet: true });
      for (const i of (res?.ideas || []).slice(0, per)) {
        if (!i?.headline) continue;
        const made = await sr.entities.ContentIdea.create({
          headline: i.headline, summary: i.summary || '', why: i.why || '', topics: i.topics || [],
          sources: (i.sources || []).filter((s: any) => /^https?:\/\//.test(s?.url || '')).slice(0, 4),
          audience_id: a.id, audience_name: a.name, status: 'new', origin: 'finder', found_at: new Date().toISOString(),
        });
        if (made?.id) newIds.push(made.id);
        created++;
      }
    } catch (e) {
      errors.push(`${a.name}: ${(e as Error).message}`);
    }
  }
  // Score the new ideas for read and click potential (best effort).
  if (newIds.length) await scoreAndSave(sr, { idea_ids: newIds }).catch((e) => errors.push(`Scoring: ${(e as Error).message}`));
  return Response.json({ success: errors.length === 0, created, errors });
});

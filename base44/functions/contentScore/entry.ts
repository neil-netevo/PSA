// Learns what clients open, click and read, and scores ideas and posts by their potential.
// actions: insights (what we've learned) | score ({ idea_ids?, post_ids?, all?, relearn? })
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { learnContent, scoreAndSave } from '../../shared/contentScore.ts';

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user || !['admin', 'manager', 'sales'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const sr = b.asServiceRole;
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === 'insights') return Response.json({ success: true, learned: await learnContent(sr, body.relearn === true) });
    if (body.action === 'score') {
      const ids = (v: any) => (Array.isArray(v) ? v.map(String).slice(0, 60) : undefined);
      const r = await scoreAndSave(sr, { idea_ids: ids(body.idea_ids), post_ids: ids(body.post_ids), all: body.all === true, force_learn: body.relearn === true });
      return Response.json({ success: true, scored: r.scored, scores: r.scores || {}, learned: r.learned });
    }
    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});

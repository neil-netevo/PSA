// Best sending times: the settings, what the PSA has learned from email opens and Facebook posts,
// and the suggested time for a Facebook post.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { DEFAULT_SEND_TIMES, emailInsights, facebookBestTime, facebookInsights, loadSendTimes, saveSendTimes } from '../../shared/sendTimes.ts';

const STAFF = ['admin', 'manager', 'sales'];

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || !STAFF.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const sr = base44.asServiceRole;
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === 'get') {
      const [config, email, facebook] = await Promise.all([loadSendTimes(sr), emailInsights(sr), facebookInsights(sr)]);
      return Response.json({ config, defaults: DEFAULT_SEND_TIMES, email, facebook, can_edit: ['admin', 'manager'].includes(user.role) });
    }
    if (body.action === 'save') {
      if (!['admin', 'manager'].includes(user.role)) return Response.json({ error: 'Only admins and managers can change sending times' }, { status: 403 });
      return Response.json({ success: true, config: await saveSendTimes(sr, body.config) });
    }
    if (body.action === 'facebook_best') {
      const [post] = body.post_id ? await sr.entities.Post.filter({ id: body.post_id }) : [];
      return Response.json({ success: true, ...(await facebookBestTime(sr, post)) });
    }
    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});

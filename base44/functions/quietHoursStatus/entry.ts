// Are quiet hours on right now? For the send forms (Client → Communication), so staff can see a
// message will be held until they end, and choose to send it now instead.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { quietStatus } from '../../shared/quietHours.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  return Response.json(await quietStatus(base44.asServiceRole));
});

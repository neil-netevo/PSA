import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { records } = await req.json();
  if (!records || !records.length) return Response.json({ created: 0 });

  const created = await base44.asServiceRole.entities.Client.bulkCreate(records);
  return Response.json({ created: created.length });
});
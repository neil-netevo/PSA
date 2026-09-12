import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

  const { records = [], updates = [] } = await req.json();

  let created = 0, updated = 0;

  if (records.length > 0) {
    const result = await base44.asServiceRole.entities.Client.bulkCreate(records);
    created = result.length;
  }

  for (const { id, data } of updates) {
    await base44.asServiceRole.entities.Client.update(id, data);
    updated++;
  }

  return Response.json({ created, updated });
});
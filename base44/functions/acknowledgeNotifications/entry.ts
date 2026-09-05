import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { title, type, entity_id, acknowledge_all } = await req.json();
  const by = user.email || "unknown";

  if (acknowledge_all) {
    await base44.asServiceRole.entities.Notification.updateMany(
      {},
      { $set: { acknowledged_by: by, is_read: true } }
    );
    return Response.json({ success: true });
  }

  const filter = { title, type };
  if (entity_id) filter.entity_id = entity_id;
  await base44.asServiceRole.entities.Notification.updateMany(
    filter,
    { $set: { acknowledged_by: by, is_read: true } }
  );

  return Response.json({ success: true });
});
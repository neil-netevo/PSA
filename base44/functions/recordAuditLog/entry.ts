import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const payload = await req.json();
    
    // Extract from automation trigger payload
    const event = payload.event || {};
    const data = payload.data;
    const old_data = payload.old_data;

    if (!event.entity_name || !event.entity_id) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Determine who made the change — try auth, fall back to data.created_by or 'system'
    let changed_by = 'system';
    try {
      const user = await base44.auth.me();
      if (user?.email) changed_by = user.email;
    } catch (_) {
      // No user auth context (e.g. called from automation) — use entity data
      changed_by = data?.created_by || old_data?.created_by || 'system';
    }

    // Determine changed fields for updates
    let changed_fields = [];
    if (event.type === 'update' && old_data && data) {
      changed_fields = Object.keys(data).filter(key => 
        JSON.stringify(data[key]) !== JSON.stringify(old_data[key])
      );
    }

    // Generate summary
    let summary = '';
    if (event.type === 'create') {
      summary = `Created new ${event.entity_name}`;
    } else if (event.type === 'update') {
      summary = `Updated ${changed_fields.length} field${changed_fields.length !== 1 ? 's' : ''}: ${changed_fields.slice(0, 3).join(', ')}${changed_fields.length > 3 ? '...' : ''}`;
    } else if (event.type === 'delete') {
      summary = `Deleted ${event.entity_name}`;
    }

    // Create audit log entry using service role so it always works regardless of auth
    await base44.asServiceRole.entities.AuditLog.create({
      entity_type: event.entity_name,
      entity_id: event.entity_id,
      action: event.type,
      changed_by,
      changed_at: new Date().toISOString(),
      old_data: old_data || null,
      new_data: data || null,
      changed_fields,
      summary
    });

    return Response.json({ success: true });
  } catch (error) {
    console.error('Audit log error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

/**
 * Creates a notification for a user.
 * Payload: { user_email, type, title, message, link?, entity_type?, entity_id? }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { user_email, type, title, message, link, entity_type, entity_id } = body;

    if (!user_email || !type || !title || !message) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const notification = await base44.asServiceRole.entities.Notification.create({
      user_email,
      type,
      title,
      message,
      link: link || null,
      entity_type: entity_type || null,
      entity_id: entity_id || null,
      is_read: false,
    });

    return Response.json({ notification });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
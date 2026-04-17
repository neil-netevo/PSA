import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

/**
 * Entity automation: fires on Ticket create/update.
 * Creates a notification when assigned_to changes.
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const { data, old_data, event } = body;

    const assignee = data?.assigned_to;
    if (!assignee) return Response.json({ ok: true });

    // Only notify if assigned_to changed (or is a new ticket with assignment)
    if (event?.type === 'update' && old_data?.assigned_to === assignee) {
      return Response.json({ ok: true, skipped: 'no change' });
    }

    await base44.asServiceRole.entities.Notification.create({
      user_email: assignee,
      type: 'ticket_assigned',
      title: `Ticket Assigned: ${data.title || data.ticket_number || 'New Ticket'}`,
      message: `You have been assigned ticket #${data.ticket_number || ''}: "${data.title}". Priority: ${data.priority || 'N/A'}.`,
      link: `/tickets/${data.id}`,
      entity_type: 'Ticket',
      entity_id: data.id,
      is_read: false,
    });

    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
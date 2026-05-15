import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    // Get all notifications related to tickets
    const ticketNotifications = await base44.entities.Notification.filter({
      entity_type: "Ticket"
    });

    if (ticketNotifications.length === 0) {
      return Response.json({ cleared: 0, message: 'No ticket-related notifications found' });
    }

    // Get all ticket IDs from notifications
    const ticketIds = [...new Set(ticketNotifications.map(n => n.entity_id).filter(Boolean))];
    
    if (ticketIds.length === 0) {
      return Response.json({ cleared: 0, message: 'No ticket IDs found in notifications' });
    }

    // Fetch all tickets to check their status
    const tickets = await base44.entities.Ticket.filter({});
    const resolvedTicketIds = new Set(
      tickets
        .filter(t => t.status?.toLowerCase() === 'resolved' || t.status?.toLowerCase() === 'closed')
        .map(t => t.id)
    );

    // Find notifications for resolved tickets
    const notificationsToClear = ticketNotifications.filter(n => 
      n.entity_id && resolvedTicketIds.has(n.entity_id)
    );

    if (notificationsToClear.length === 0) {
      return Response.json({ cleared: 0, message: 'No notifications found for resolved tickets' });
    }

    // Delete the notifications in smaller batches with longer delays to avoid rate limiting
    for (let i = 0; i < notificationsToClear.length; i += 5) {
      const batch = notificationsToClear.slice(i, i + 5);
      await Promise.all(batch.map(n => base44.entities.Notification.delete(n.id)));
      // Wait 200ms between batches to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 200));
    }

    return Response.json({ 
      cleared: notificationsToClear.length,
      message: `Cleared ${notificationsToClear.length} notifications for resolved tickets`
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
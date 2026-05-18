import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    // Fetch resolved/closed tickets and ticket notifications in parallel
    const [ticketNotifications, resolvedTickets, closedTickets] = await Promise.all([
      base44.asServiceRole.entities.Notification.filter({ entity_type: "Ticket" }),
      base44.asServiceRole.entities.Ticket.filter({ status: "Resolved" }),
      base44.asServiceRole.entities.Ticket.filter({ status: "Closed" }),
    ]);

    if (ticketNotifications.length === 0) {
      return Response.json({ cleared: 0, message: 'No ticket-related notifications found' });
    }

    const resolvedTicketIds = new Set(
      [...resolvedTickets, ...closedTickets].map(t => t.id)
    );

    const notificationsToClear = ticketNotifications.filter(n =>
      n.entity_id && resolvedTicketIds.has(n.entity_id) && !n.is_read
    );

    if (notificationsToClear.length === 0) {
      return Response.json({ cleared: 0, message: 'No unread notifications found for resolved tickets' });
    }

    // Mark as read in batches of 10 (concurrent, no delay needed for updates)
    const batchSize = 10;
    for (let i = 0; i < notificationsToClear.length; i += batchSize) {
      const batch = notificationsToClear.slice(i, i + batchSize);
      await Promise.all(batch.map(n =>
        base44.asServiceRole.entities.Notification.update(n.id, { is_read: true })
      ));
    }

    return Response.json({
      cleared: notificationsToClear.length,
      message: `Cleared ${notificationsToClear.length} notifications for resolved tickets`
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

/**
 * Scheduled function: checks for SLA breaches on open tickets
 * and creates notifications for the assigned user.
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const now = new Date();

    // Fetch open tickets with an SLA due date
    const tickets = await base44.asServiceRole.entities.Ticket.list('-sla_due_date', 500);

    const breached = tickets.filter(t => {
      if (!t.sla_due_date || !t.assigned_to) return false;
      const closed = ['Closed', 'Resolved', 'Cancelled'];
      if (closed.includes(t.status)) return false;
      return new Date(t.sla_due_date) < now;
    });

    for (const ticket of breached) {
      // Check if we already notified recently (last 24h) to avoid spam
      const existing = await base44.asServiceRole.entities.Notification.filter({
        entity_id: ticket.id,
        type: 'sla_breach',
        user_email: ticket.assigned_to,
      }, '-created_date', 1);

      if (existing.length > 0) {
        const lastNotif = new Date(existing[0].created_date);
        const hoursSince = (now - lastNotif) / 3600000;
        if (hoursSince < 24) continue;
      }

      await base44.asServiceRole.entities.Notification.create({
        user_email: ticket.assigned_to,
        type: 'sla_breach',
        title: `SLA Breached: ${ticket.title || ticket.ticket_number}`,
        message: `Ticket #${ticket.ticket_number || ''} "${ticket.title}" has exceeded its SLA deadline. Immediate attention required.`,
        link: `/tickets/${ticket.id}`,
        entity_type: 'Ticket',
        entity_id: ticket.id,
        is_read: false,
      });
    }

    return Response.json({ checked: tickets.length, breached: breached.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
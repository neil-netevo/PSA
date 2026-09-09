import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

/**
 * Scheduled function: checks for SLA breaches on open tickets
 * and creates notifications for the assigned user.
 *
 * Optimized: fetches recent SLA-breach notifications in a single query and
 * deduplicates in memory, instead of running one filter query per ticket
 * (which caused MongoDB MaxTimeMSExpired / connection timeouts).
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    // Allow scheduled (no-user) calls; block non-staff direct HTTP calls
    const user = await base44.auth.me().catch(() => null);
    if (user && !['admin', 'manager'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    const now = new Date();
    const twentyFourHoursAgo = new Date(now.getTime() - 24 * 3600000);

    // Fetch open tickets with an SLA due date (1 query)
    const tickets = await base44.asServiceRole.entities.Ticket.list('-sla_due_date', 500);

    const closedStatuses = new Set(['Closed', 'Resolved', 'Cancelled']);
    const breached = tickets.filter(t => {
      if (!t.sla_due_date || !t.assigned_to) return false;
      if (closedStatuses.has(t.status)) return false;
      return new Date(t.sla_due_date) < now;
    });

    if (breached.length === 0) {
      return Response.json({ checked: tickets.length, breached: 0, notified: 0 });
    }

    // Fetch recent notifications once (1 query, sorted by the indexed
    // created_date field) and filter for SLA-breach type in memory —
    // filtering on the unindexed `type` field causes MaxTimeMSExpired.
    const recentNotifs = await base44.asServiceRole.entities.Notification.list(
      '-created_date',
      1000
    );

    const recentlyNotified = new Set();
    for (const n of recentNotifs) {
      if (n.type !== 'sla_breach') continue;
      if (n.created_date && new Date(n.created_date) >= twentyFourHoursAgo) {
        recentlyNotified.add(`${n.entity_id}|${n.user_email}`);
      }
    }

    // Only create notifications for tickets not already notified in the last 24h
    let notified = 0;
    for (const ticket of breached) {
      const key = `${ticket.id}|${ticket.assigned_to}`;
      if (recentlyNotified.has(key)) continue;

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
      notified++;
    }

    return Response.json({ checked: tickets.length, breached: breached.length, notified });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
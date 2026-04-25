/**
 * Links already-imported invoices to their local tickets.
 * Invoices now store syncro_ticket_id in custom_fields (set during invoice import).
 * This function reads that field, finds the matching local ticket by ticket_number or syncro_id,
 * and writes ticket_id onto the invoice.
 * Processes in batches of 50 — call repeatedly until done=true.
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { offset = 0 } = body;
    const batchSize = 50;

    // Load all local invoices that have a syncro_ticket_id but no ticket_id yet
    const allInvoices = await base44.asServiceRole.entities.Invoice.list();
    const toLink = allInvoices.filter(inv =>
      inv.custom_fields?.syncro_ticket_id && !inv.ticket_id
    );

    const batch = toLink.slice(offset, offset + batchSize);

    if (batch.length === 0) {
      return Response.json({ linked: 0, skipped: 0, done: true, total: toLink.length, offset });
    }

    // Build lookup maps for tickets: by ticket_number and by syncro_id
    const allTickets = await base44.asServiceRole.entities.Ticket.list();
    const ticketByNumber = {};
    const ticketBySyncroId = {};
    for (const t of allTickets) {
      if (t.ticket_number) ticketByNumber[String(t.ticket_number)] = t;
      if (t.custom_fields?.syncro_id) ticketBySyncroId[String(t.custom_fields.syncro_id)] = t;
    }

    let linked = 0;
    let skipped = 0;
    const errors = [];

    for (const inv of batch) {
      try {
        const syncroTicketId = String(inv.custom_fields.syncro_ticket_id);

        // Try matching by ticket_number first, then by syncro_id
        const localTicket = ticketByNumber[syncroTicketId] || ticketBySyncroId[syncroTicketId];

        if (!localTicket) {
          skipped++;
          continue;
        }

        await base44.asServiceRole.entities.Invoice.update(inv.id, {
          ticket_id: localTicket.id,
          source_type: 'Ticket',
          source_id: localTicket.id,
        });

        linked++;
        await sleep(80);
      } catch (e) {
        errors.push(`Invoice ${inv.id}: ${e.message}`);
        skipped++;
      }
    }

    const nextOffset = offset + batchSize;
    const done = nextOffset >= toLink.length;

    return Response.json({
      linked, skipped, errors,
      done,
      offset: nextOffset,
      total: toLink.length,
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.message }, { status: 500 });
  }
});
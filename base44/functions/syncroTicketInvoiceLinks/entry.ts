/**
 * Links already-imported invoices to their local tickets.
 * Strategy:
 *   1. For invoices that already have syncro_ticket_id in custom_fields → match locally (no API call).
 *   2. For invoices that only have syncro_invoice_id → fetch the invoice detail from Syncro to get ticket_id.
 * Processes in batches of 20 — call repeatedly until done=true.
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const SYNCRO_BASE = (subdomain) => `https://${subdomain}.syncromsp.com/api/v1`;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const apiKey = Deno.env.get('SYNCRO_API_KEY');
    const subdomain = Deno.env.get('SYNCRO_SUBDOMAIN');
    if (!apiKey || !subdomain) {
      return Response.json({ error: 'SYNCRO_API_KEY and SYNCRO_SUBDOMAIN must be set' }, { status: 400 });
    }

    const base = SYNCRO_BASE(subdomain);
    const body = await req.json().catch(() => ({}));
    const { offset = 0 } = body;
    const batchSize = 20;

    // All invoices that came from Syncro (have syncro_invoice_id) and are NOT yet linked to a ticket
    const allInvoices = await base44.asServiceRole.entities.Invoice.list();
    const toLink = allInvoices.filter(inv =>
      inv.custom_fields?.syncro_invoice_id && !inv.ticket_id
    );

    const batch = toLink.slice(offset, offset + batchSize);

    if (batch.length === 0) {
      return Response.json({ linked: 0, skipped: 0, done: true, total: toLink.length, offset });
    }

    // Build local ticket lookup maps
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
        let syncroTicketId = inv.custom_fields?.syncro_ticket_id
          ? String(inv.custom_fields.syncro_ticket_id)
          : null;

        // If we don't have syncro_ticket_id locally, fetch from Syncro API
        if (!syncroTicketId) {
          const syncroInvId = inv.custom_fields.syncro_invoice_id;
          await sleep(250);
          const resp = await fetch(`${base}/invoices/${syncroInvId}?api_key=${apiKey}`);
          if (!resp.ok) { skipped++; continue; }
          const data = await resp.json();
          const detail = data.invoice;
          if (!detail?.ticket_id) { skipped++; continue; }
          syncroTicketId = String(detail.ticket_id);

          // Cache it so future runs don't need API
          await base44.asServiceRole.entities.Invoice.update(inv.id, {
            custom_fields: {
              ...inv.custom_fields,
              syncro_ticket_id: syncroTicketId,
            },
          });
        }

        // Match to local ticket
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
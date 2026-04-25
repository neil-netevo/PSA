/**
 * Syncs ticket ↔ invoice links from Syncro.
 * For each local ticket that has a syncro_id, fetches the ticket detail from Syncro,
 * reads its invoice_ids, finds the matching local invoice by syncro_invoice_id,
 * then writes ticket_id onto the invoice and syncro_invoice_id onto the ticket's custom_fields.
 * Processes in batches of 15 to avoid timeouts — call repeatedly until done=true.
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

    const body = await req.json().catch(() => ({}));
    const { offset = 0 } = body;
    const batchSize = 15;

    const base = SYNCRO_BASE(subdomain);

    // Load all local tickets that came from Syncro
    const allTickets = await base44.asServiceRole.entities.Ticket.list();
    const syncroTickets = allTickets.filter(t => t.custom_fields?.syncro_id);
    const batch = syncroTickets.slice(offset, offset + batchSize);

    if (batch.length === 0) {
      return Response.json({ linked: 0, skipped: 0, done: true, total: syncroTickets.length, offset });
    }

    // Pre-load all local invoices (we'll match by syncro_invoice_id in custom_fields)
    const allInvoices = await base44.asServiceRole.entities.Invoice.list();
    const invoiceBySyncroId = {};
    for (const inv of allInvoices) {
      const sid = inv.custom_fields?.syncro_invoice_id;
      if (sid) invoiceBySyncroId[String(sid)] = inv;
    }

    let linked = 0;
    let skipped = 0;
    const errors = [];

    for (const ticket of batch) {
      try {
        const syncroId = ticket.custom_fields.syncro_id;
        await sleep(200);

        const resp = await fetch(`${base}/tickets/${syncroId}?api_key=${apiKey}`);
        if (!resp.ok) { skipped++; continue; }
        const data = await resp.json();
        const t = data.ticket;
        if (!t) { skipped++; continue; }

        // Syncro returns invoice_ids as an array of numeric IDs
        const invoiceIds = (t.invoice_ids || []).map(String);
        if (invoiceIds.length === 0) { skipped++; continue; }

        // Use the first invoice (most tickets have one)
        let linkedAny = false;
        for (const syncroInvId of invoiceIds) {
          const localInv = invoiceBySyncroId[syncroInvId];
          if (!localInv) continue;

          // Link invoice → ticket
          if (localInv.ticket_id !== ticket.id) {
            await base44.asServiceRole.entities.Invoice.update(localInv.id, {
              ticket_id: ticket.id,
              source_type: 'Ticket',
              source_id: ticket.id,
            });
          }

          // Store syncro invoice ref on ticket custom_fields if not already there
          const existingInvIds = ticket.custom_fields?.syncro_invoice_ids || [];
          if (!existingInvIds.includes(syncroInvId)) {
            await base44.asServiceRole.entities.Ticket.update(ticket.id, {
              custom_fields: {
                ...ticket.custom_fields,
                syncro_invoice_ids: [...existingInvIds, syncroInvId],
                // Also store the primary local invoice id for quick lookup
                linked_invoice_id: localInv.id,
              },
            });
          }
          linkedAny = true;
          break; // link first matched invoice only
        }

        if (linkedAny) linked++;
        else skipped++;
      } catch (e) {
        errors.push(`Ticket ${ticket.id}: ${e.message}`);
        skipped++;
      }
    }

    const nextOffset = offset + batchSize;
    const done = nextOffset >= syncroTickets.length;

    return Response.json({
      linked, skipped, errors,
      done,
      offset: nextOffset,
      total: syncroTickets.length,
      processed: Math.min(nextOffset, syncroTickets.length),
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.message }, { status: 500 });
  }
});
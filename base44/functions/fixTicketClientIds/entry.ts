import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

/**
 * One-time fix: resolves Syncro customer IDs stored in ticket.client_id
 * to the actual Base44 Client record IDs, by matching on client_ref.
 */
Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

  // Load all clients and all tickets
  const [allClients, allTickets] = await Promise.all([
    base44.asServiceRole.entities.Client.list(),
    base44.asServiceRole.entities.Ticket.list(),
  ]);

  // Build a map from client_ref -> Base44 client id
  const refToId = {};
  for (const c of allClients) {
    if (c.client_ref) refToId[String(c.client_ref)] = c.id;
  }

  // Build a set of valid Base44 client IDs for quick lookup
  const validIds = new Set(allClients.map(c => c.id));

  let fixed = 0;
  let skipped = 0;
  const errors = [];

  for (const ticket of allTickets) {
    const cid = ticket.client_id;
    if (!cid) { skipped++; continue; }

    // If already a valid Base44 ID, skip
    if (validIds.has(cid)) { skipped++; continue; }

    // Try to find a matching client by client_ref
    const realId = refToId[String(cid)];
    if (!realId) { 
      errors.push(`Ticket ${ticket.ticket_number || ticket.id}: no client found for ref "${cid}"`);
      skipped++;
      continue;
    }

    try {
      await base44.asServiceRole.entities.Ticket.update(ticket.id, { client_id: realId });
      fixed++;
    } catch (e) {
      errors.push(`Ticket ${ticket.ticket_number || ticket.id}: ${e.message}`);
    }
  }

  return Response.json({ fixed, skipped, errors });
});
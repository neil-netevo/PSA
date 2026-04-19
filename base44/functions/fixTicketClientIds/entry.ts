import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

  const [allClients, allTickets] = await Promise.all([
    base44.asServiceRole.entities.Client.list(),
    base44.asServiceRole.entities.Ticket.list(),
  ]);

  // Build map: syncro_customer_id (as string) -> Base44 client id
  const refToId = {};
  for (const c of allClients) {
    if (c.client_ref) refToId[String(c.client_ref)] = c.id;
  }

  let fixed = 0;
  let skipped = 0;
  const errors = [];

  for (const ticket of allTickets) {
    const syncroCustomerId = ticket.custom_fields?.syncro_customer_id;

    if (!syncroCustomerId || ticket.client_id) { skipped++; continue; }

    const realId = refToId[String(syncroCustomerId)];
    if (!realId) {
      errors.push(`Ticket ${ticket.ticket_number}: no client for syncro_customer_id "${syncroCustomerId}"`);
      skipped++;
      continue;
    }

    let attempts = 0;
    while (attempts < 3) {
      try {
        await base44.asServiceRole.entities.Ticket.update(ticket.id, { client_id: realId });
        fixed++;
        break;
      } catch (e) {
        if (e.message?.includes('Rate limit')) {
          attempts++;
          await sleep(2000 * attempts);
        } else {
          errors.push(`Ticket ${ticket.ticket_number}: ${e.message}`);
          break;
        }
      }
    }
    if (attempts === 3) errors.push(`Ticket ${ticket.ticket_number}: gave up after rate limit retries`);

    // Small delay between each update to avoid hitting rate limits
    await sleep(150);
  }

  return Response.json({ fixed, skipped, errors });
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user || user.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  // Fetch all tickets
  const allTickets = await base44.asServiceRole.entities.Ticket.list();

  // Group by ticket_number
  const byNumber = {};
  for (const t of allTickets) {
    const key = t.ticket_number || t.id;
    if (!byNumber[key]) byNumber[key] = [];
    byNumber[key].push(t);
  }

  let deleted = 0;
  const errors = [];

  for (const [num, group] of Object.entries(byNumber)) {
    if (group.length <= 1) continue;

    // Keep the one with the most recent updated_date; delete the rest
    group.sort((a, b) => new Date(b.updated_date) - new Date(a.updated_date));
    const toDelete = group.slice(1);

    for (const t of toDelete) {
      try {
        await base44.asServiceRole.entities.Ticket.delete(t.id);
        deleted++;
        await sleep(150);
      } catch (e) {
        errors.push(`${t.id}: ${e.message}`);
        await sleep(500);
      }
    }
  }

  const duplicateGroups = Object.values(byNumber).filter(g => g.length > 1).length;
  return Response.json({ duplicateGroups, deleted, errors });
});
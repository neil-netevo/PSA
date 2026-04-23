import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Fetch all invoices
    const all = await base44.asServiceRole.entities.Invoice.list();

    // Group by invoice_number
    const groups = {};
    for (const inv of all) {
      const num = inv.invoice_number;
      if (!num) continue;
      if (!groups[num]) groups[num] = [];
      groups[num].push(inv);
    }

    // Find duplicates — keep the one with the latest created_date
    const toDelete = [];
    for (const [num, invs] of Object.entries(groups)) {
      if (invs.length <= 1) continue;
      // Sort by created_date descending, keep first, delete rest
      invs.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      for (let i = 1; i < invs.length; i++) {
        toDelete.push(invs[i].id);
      }
    }

    // Delete duplicates
    let deleted = 0;
    for (const id of toDelete) {
      await base44.asServiceRole.entities.Invoice.delete(id);
      deleted++;
    }

    return Response.json({ deleted, total: all.length, duplicateGroups: toDelete.length });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});
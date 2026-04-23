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

    // Group by invoice_number to find duplicate invoices
    const groups = {};
    for (const inv of all) {
      const num = inv.invoice_number;
      if (!num) continue;
      if (!groups[num]) groups[num] = [];
      groups[num].push(inv);
    }

    // Find & delete duplicate invoices — keep the one with the latest created_date
    const toDelete = [];
    for (const [num, invs] of Object.entries(groups)) {
      if (invs.length <= 1) continue;
      // Sort by created_date descending, keep first, delete rest
      invs.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      for (let i = 1; i < invs.length; i++) {
        toDelete.push(invs[i].id);
      }
    }

    let deleted = 0;
    for (const id of toDelete) {
      await base44.asServiceRole.entities.Invoice.delete(id);
      deleted++;
    }

    // Now deduplicate payments within remaining invoices
    let paymentsDeduped = 0;
    const remaining = await base44.asServiceRole.entities.Invoice.list();
    for (const inv of remaining) {
      if (!inv.payments || inv.payments.length <= 1) continue;

      // Build a key for each payment to detect duplicates
      const seen = new Map();
      const dedupedPayments = [];

      for (const payment of inv.payments) {
        // Key: payment_date + amount + payment_type (most common duplicate pattern)
        const key = `${payment.payment_date || ''}|${payment.amount || 0}|${payment.payment_type || 'Other'}`;
        if (!seen.has(key)) {
          seen.set(key, true);
          dedupedPayments.push(payment);
        } else {
          paymentsDeduped++;
        }
      }

      // Update invoice if payments were removed
      if (dedupedPayments.length < inv.payments.length) {
        await base44.asServiceRole.entities.Invoice.update(inv.id, { payments: dedupedPayments });
      }
    }

    return Response.json({ deleted, paymentsDeduped, total: all.length, duplicateGroups: toDelete.length });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});
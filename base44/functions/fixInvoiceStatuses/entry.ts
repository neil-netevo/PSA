import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (user?.role !== 'admin') {
    return Response.json({ error: 'Admin only' }, { status: 403 });
  }

  const invoices = await base44.asServiceRole.entities.Invoice.list();
  const fixed = [];

  for (const inv of invoices) {
    if (inv.status === 'Cancelled' || inv.status === 'Write-off') continue;

    const total = Math.round((inv.total || 0) * 100) / 100;
    const paid = Math.round((inv.amount_paid || 0) * 100) / 100;
    const balance = Math.round((total - paid) * 100) / 100;

    let correctStatus = null;

    // Fully paid but status isn't "Paid"
    if (balance <= 0 && paid >= total && total > 0 && inv.status !== 'Paid') {
      correctStatus = 'Paid';
    }
    // Has balance remaining but status is "Paid"
    else if (balance > 0.005 && paid > 0 && inv.status === 'Paid') {
      correctStatus = 'Partial';
    }
    // Partial status but balance is 0
    else if (balance <= 0 && inv.status === 'Partial') {
      correctStatus = 'Paid';
    }

    if (correctStatus) {
      await base44.asServiceRole.entities.Invoice.update(inv.id, { status: correctStatus });
      fixed.push({ id: inv.id, invoice_number: inv.invoice_number, old_status: inv.status, new_status: correctStatus, total, paid, balance });
    }
  }

  return Response.json({ fixed_count: fixed.length, fixed });
});
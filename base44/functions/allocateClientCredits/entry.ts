import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Auto-allocates available ClientCredit records to outstanding invoices for a client
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { client_id } = await req.json();
    if (!client_id) return Response.json({ error: 'client_id required' }, { status: 400 });

    // Get available credits for this client
    const credits = await base44.asServiceRole.entities.ClientCredit.filter({ client_id, status: "Available" });
    const partialCredits = await base44.asServiceRole.entities.ClientCredit.filter({ client_id, status: "Partially Used" });
    const allCredits = [...credits, ...partialCredits].filter(c => (c.amount - (c.amount_used || 0)) > 0);

    if (allCredits.length === 0) return Response.json({ allocated: 0, message: "No credits available" });

    // Get outstanding invoices (Sent, Overdue, Partial, Draft) sorted oldest first
    const invoices = await base44.asServiceRole.entities.Invoice.filter({ client_id });
    const outstanding = invoices
      .filter(inv => ["Sent", "Overdue", "Partial"].includes(inv.status))
      .sort((a, b) => (a.invoice_date || "").localeCompare(b.invoice_date || ""));

    let totalAllocated = 0;

    for (const credit of allCredits) {
      let creditRemaining = credit.amount - (credit.amount_used || 0);

      for (const invoice of outstanding) {
        if (creditRemaining <= 0) break;
        const balance = (invoice.total || 0) - (invoice.amount_paid || 0);
        if (balance <= 0) continue;

        const toApply = Math.min(creditRemaining, balance);
        const newAmountPaid = (invoice.amount_paid || 0) + toApply;
        const newStatus = newAmountPaid >= (invoice.total || 0) ? "Paid" : "Partial";

        const payment = {
          id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          payment_type: "On Account",
          amount: toApply,
          payment_date: new Date().toISOString().split("T")[0],
          reference: `Auto-allocated from credit ${credit.id?.slice(0, 8)}`,
        };

        await base44.asServiceRole.entities.Invoice.update(invoice.id, {
          amount_paid: newAmountPaid,
          status: newStatus,
          payments: [...(invoice.payments || []), payment],
        });

        creditRemaining -= toApply;
        totalAllocated += toApply;

        // Update the invoice in our local array so next iteration reflects the payment
        invoice.amount_paid = newAmountPaid;
        invoice.status = newStatus;
      }

      // Update the credit record
      const amountUsed = credit.amount - creditRemaining;
      const newCreditStatus = creditRemaining <= 0 ? "Fully Used" : "Partially Used";
      await base44.asServiceRole.entities.ClientCredit.update(credit.id, {
        amount_used: amountUsed,
        status: newCreditStatus,
      });
    }

    return Response.json({ allocated: totalAllocated, message: `Allocated £${totalAllocated.toFixed(2)} from credits` });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
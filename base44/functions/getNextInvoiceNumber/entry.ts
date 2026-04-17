import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get all invoices sorted by invoice_number
    const invoices = await base44.entities.Invoice.list();
    
    // Extract numeric part from invoice numbers (e.g., "INV001" -> 1)
    const numbers = invoices
      .map(inv => {
        const match = inv.invoice_number?.match(/\d+$/);
        return match ? parseInt(match[0]) : 0;
      })
      .filter(n => n > 0)
      .sort((a, b) => b - a);
    
    // Get next number
    const nextNum = (numbers[0] || 0) + 1;
    const nextInvoiceNumber = `INV${String(nextNum).padStart(3, '0')}`;

    return Response.json({ invoice_number: nextInvoiceNumber });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
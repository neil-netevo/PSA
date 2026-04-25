import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get all tickets sorted by ticket_number
    const tickets = await base44.entities.Ticket.list();
    
    // Extract numeric part from ticket numbers (e.g., "24001" -> 24001)
    const numbers = tickets
      .map(ticket => {
        const match = ticket.ticket_number?.match(/\d+$/);
        return match ? parseInt(match[0]) : 0;
      })
      .filter(n => n > 0)
      .sort((a, b) => b - a);
    
    // Get next number, start at 24001 if no tickets exist
    const nextNum = Math.max(numbers[0] || 24000, 24000) + 1;
    const nextTicketNumber = String(nextNum);

    return Response.json({ ticket_number: nextTicketNumber });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
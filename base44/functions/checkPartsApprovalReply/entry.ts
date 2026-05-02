import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { ticketId } = await req.json();
    if (!ticketId) return Response.json({ error: 'Missing ticketId' }, { status: 400 });

    const ticket = await base44.entities.Ticket.get(ticketId);
    if (!ticket) return Response.json({ error: 'Ticket not found' }, { status: 404 });

    // Check if approval already received
    if (ticket.parts_approval_received) {
      return Response.json({ approved: true, message: 'Parts already approved' });
    }

    // Fetch all ticket notes and look for approval keywords in SMS replies
    const notes = await base44.entities.TicketNote.filter({ ticket_id: ticketId }, '-created_date', 100);
    const approvalRequestDate = new Date(ticket.parts_approval_requested_date);

    // Look for SMS replies after approval was requested with "APPROVED" keyword
    const approvalNote = notes.find(note => 
      note.note_type === 'sms' && 
      note.send_status === 'received' &&
      new Date(note.created_date) > approvalRequestDate &&
      note.content.toUpperCase().includes('APPROVED')
    );

    if (approvalNote) {
      // Mark as approved
      await base44.entities.Ticket.update(ticketId, {
        parts_approval_received: true
      });
      return Response.json({ 
        approved: true, 
        message: 'Approval received',
        approved_at: approvalNote.created_date,
        approved_by: approvalNote.recipient_name
      });
    }

    return Response.json({ 
      approved: false, 
      message: 'No approval received yet',
      awaiting_since: ticket.parts_approval_requested_date
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { ticket_id } = await req.json();

    if (!ticket_id) return Response.json({ error: 'Missing ticket_id' }, { status: 400 });

    let ticket = null;

    // Try direct ticket ID lookup first
    try {
      ticket = await base44.asServiceRole.entities.Ticket.get(ticket_id);
    } catch {
      // Not a ticket ID — try booking_ref on Ticket
      const byRef = await base44.asServiceRole.entities.Ticket.filter({ booking_ref: ticket_id });
      if (byRef && byRef.length > 0) ticket = byRef[0];
    }

    // If still not found, look up BookingIn by booking_ref and follow ticket_id
    if (!ticket) {
      const bookings = await base44.asServiceRole.entities.BookingIn.filter({ booking_ref: ticket_id });
      if (bookings && bookings.length > 0 && bookings[0].ticket_id) {
        try {
          ticket = await base44.asServiceRole.entities.Ticket.get(bookings[0].ticket_id);
        } catch {}
      }
    }

    if (!ticket) return Response.json({ error: 'Ticket not found' }, { status: 404 });

    // Public notes only
    const allNotes = await base44.asServiceRole.entities.TicketNote.filter({ ticket_id: ticket.id });
    const publicNotes = allNotes.filter(n => n.is_public || n.note_type === 'public');

    // Company settings
    const settings = await base44.asServiceRole.entities.AppSetting.filter({ category: 'company' });
    const company = {};
    settings.forEach(s => { company[s.key] = s.value; });

    return Response.json({ ticket, notes: publicNotes, company });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
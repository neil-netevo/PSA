import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'manager', 'technician'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { booking_ref, booking_id } = await req.json();

    let booking = null;
    if (booking_id) {
      booking = await base44.asServiceRole.entities.BookingIn.get(booking_id);
    } else if (booking_ref) {
      const results = await base44.asServiceRole.entities.BookingIn.filter({ booking_ref });
      booking = results[0] || null;
    }

    if (!booking) {
      return Response.json({ error: 'Booking not found' }, { status: 404 });
    }

    return Response.json({ booking });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
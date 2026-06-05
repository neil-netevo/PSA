import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { booking_id, data } = await req.json();

    if (booking_id) {
      const updated = await base44.asServiceRole.entities.BookingIn.update(booking_id, data);
      return Response.json({ booking: updated });
    } else {
      const now = new Date();
      const dateStr = now.getFullYear().toString().slice(-2) +
        String(now.getMonth() + 1).padStart(2, '0');
      const randomPart = Math.random().toString(36).slice(2, 7).toUpperCase();
      const booking_ref = `BI-${dateStr}-${randomPart}`;

      const created = await base44.asServiceRole.entities.BookingIn.create({
        ...data,
        booking_ref,
        status: 'pending_approval',
      });
      return Response.json({ booking: created, booking_ref });
    }
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
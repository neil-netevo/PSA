import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { booking_id } = await req.json();
    if (!booking_id) return Response.json({ error: 'Missing booking_id' }, { status: 400 });

    const booking = await base44.asServiceRole.entities.BookingIn.get(booking_id);
    if (!booking) return Response.json({ error: 'Booking not found' }, { status: 404 });
    if (booking.status === 'processed') return Response.json({ error: 'Already processed' }, { status: 400 });

    // 1. Handle client
    let client_id = booking.client_id;
    if (!client_id) {
      const nameParts = (booking.customer_name || 'Unknown').trim().split(' ');
      const newClient = await base44.asServiceRole.entities.Client.create({
        company_name: booking.customer_name || 'Unknown',
        first_name: nameParts[0] || '',
        last_name: nameParts.slice(1).join(' ') || '',
        phone: booking.customer_phone || '',
        mobile: booking.customer_phone || '',
        email: booking.customer_email || '',
        address_line1: booking.customer_address || '',
        client_type: 'Retail',
        status: 'Active',
        is_walk_in: true,
      });
      client_id = newClient.id;
    }

    // 2. Get next ticket number
    let ticket_number = `TK-${Date.now()}`;
    try {
      const res = await base44.asServiceRole.functions.invoke('getNextTicketNumber', {});
      if (res?.number) ticket_number = res.number;
      else if (res?.ticket_number) ticket_number = res.ticket_number;
    } catch (_e) { /* fallback to timestamp */ }

    // 3. Create ticket
    const deviceName = booking.asset_name || 'Device';
    const problemSummary = (booking.problem_description || '').slice(0, 80);
    const title = `${deviceName} - ${problemSummary}${problemSummary.length >= 80 ? '...' : ''}` || `Workshop Repair - ${deviceName}`;

    const ticket = await base44.asServiceRole.entities.Ticket.create({
      ticket_number,
      title,
      description: booking.problem_description || '',
      ticket_type: 'Workshop Repair',
      status: 'New',
      priority: booking.priority || 'Normal',
      client_id,
      booking_in_id: booking.id,
      booking_ref: booking.booking_ref,
      intake_signed: true,
      custom_fields: {
        accessories: booking.accessories || [],
        damage_items: booking.damage_items || [],
        booking_priority_extra: booking.priority_extra_charge || 0,
        damage_photos: booking.damage_photos || [],
      },
    });

    // 4. Handle asset
    let asset_id = booking.asset_id;
    if (!asset_id && booking.asset_name) {
      const damageNotes = [
        booking.damage_notes,
        booking.damage_items?.length ? `Damage: ${booking.damage_items.join(', ')}` : '',
      ].filter(Boolean).join('\n');

      const asset = await base44.asServiceRole.entities.Asset.create({
        name: booking.asset_name,
        asset_type: booking.asset_type || 'Other',
        manufacturer: booking.asset_make || '',
        model: booking.asset_model || '',
        serial_number: booking.asset_serial || '',
        client_id,
        status: booking.asset_condition || 'Unknown',
        notes: damageNotes,
      });
      asset_id = asset.id;
    }

    if (asset_id) {
      await base44.asServiceRole.entities.Ticket.update(ticket.id, { asset_id });
    }

    // 5. Lock booking
    await base44.asServiceRole.entities.BookingIn.update(booking.id, {
      status: 'processed',
      ticket_id: ticket.id,
      created_asset_id: asset_id || null,
      client_id,
      processed_at: new Date().toISOString(),
    });

    return Response.json({
      success: true,
      ticket_id: ticket.id,
      ticket_number,
      client_id,
      asset_id: asset_id || null,
      booking_ref: booking.booking_ref,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
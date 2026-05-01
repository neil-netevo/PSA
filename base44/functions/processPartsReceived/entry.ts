import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { order_line_id, received_date } = await req.json();

    if (!order_line_id) {
      return Response.json({ error: 'order_line_id required' }, { status: 400 });
    }

    // Get order line
    const orderLine = await base44.asServiceRole.entities.PartsOrderLine.list('-created_date', 1);
    const line = orderLine.find(l => l.id === order_line_id);

    if (!line) {
      return Response.json({ error: 'Order line not found' }, { status: 404 });
    }

    // Update line as received
    await base44.asServiceRole.entities.PartsOrderLine.update(order_line_id, {
      received: true
    });

    // Add to each linked ticket's parts list
    if (line.linked_tickets && line.linked_tickets.length > 0) {
      for (const ticketId of line.linked_tickets) {
        const ticket = await base44.asServiceRole.entities.Ticket.list('-created_date', 1);
        const t = ticket.find(tk => tk.id === ticketId);

        if (t) {
          const parts = t.parts || [];
          const newPart = {
            name: line.product_name,
            description: line.description,
            cost_price: line.cost_price,
            sell_price: line.sell_price,
            quantity: line.quantity,
            order_line_id: order_line_id,
            parts_order_id: line.order_id
          };

          parts.push(newPart);
          await base44.asServiceRole.entities.Ticket.update(ticketId, { parts });
        }
      }
    }

    // Create invoice line item if not already invoiced
    if (!line.invoiced) {
      const lineTotal = (line.sell_price || 0) * (line.quantity || 1);

      const invoiceItem = {
        description: `${line.product_name}${line.description ? ' - ' + line.description : ''}`,
        quantity: line.quantity || 1,
        unit_price: line.sell_price || 0,
        total: lineTotal
      };

      // Update line as invoiced
      await base44.asServiceRole.entities.PartsOrderLine.update(order_line_id, {
        invoiced: true
      });

      return Response.json({
        success: true,
        message: 'Part marked as received and added to tickets',
        invoice_item: invoiceItem
      });
    }

    return Response.json({
      success: true,
      message: 'Part marked as received and added to tickets'
    });
  } catch (error) {
    console.error('[processPartsReceived] Error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});
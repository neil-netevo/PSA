import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { ticketId } = await req.json();
    if (!ticketId) return Response.json({ error: 'Missing ticketId' }, { status: 400 });

    // Fetch ticket and client
    const ticket = await base44.entities.Ticket.get(ticketId);
    if (!ticket) return Response.json({ error: 'Ticket not found' }, { status: 404 });

    const clients = await base44.entities.Client.filter({ id: ticket.client_id });
    const client = clients[0];
    if (!client) return Response.json({ error: 'Client not found' }, { status: 404 });

    // Check if parts approval already requested
    if (ticket.parts_approval_requested) {
      return Response.json({ 
        message: 'Approval already requested',
        approval_status: ticket.parts_approval_received ? 'approved' : 'pending'
      });
    }

    // Calculate total cost
    const totalCost = (ticket.parts || []).reduce((sum, p) => 
      sum + ((parseFloat(p.unit_price) || 0) * (parseFloat(p.qty) || 1)), 0);

    const partsCount = (ticket.parts || []).length;
    const approvalMessage = `Ticket Ref #${ticket.ticket_number}: Hi ${client.first_name || client.company_name}, we need approval to proceed with parts:\n${partsCount} part(s) totaling £${totalCost.toFixed(2)}\n\nPlease reply with the word APPROVED to proceed or contact us if you have questions.`;

    let sentVia = '';

    // Try SMS first if mobile available
    if (client.mobile) {
      await base44.functions.invoke("sendTicketSMS", {
        to: client.mobile,
        message: approvalMessage,
        ticket_id: ticketId
      });
      sentVia = 'SMS';
    } else if (client.email) {
      // Fallback to email
      await base44.integrations.Core.SendEmail({
        to: client.email,
        subject: `Ticket Ref #${ticket.ticket_number}: Approval Needed for Parts`,
        body: `<p>${approvalMessage.replace(/\n/g, '</p><p>')}</p>`
      });
      sentVia = 'Email';
    } else {
      return Response.json({ error: 'Client has no mobile or email' }, { status: 400 });
    }

    // Update ticket
    await base44.entities.Ticket.update(ticketId, {
      parts_approval_requested: true,
      parts_approval_requested_date: new Date().toISOString()
    });

    return Response.json({
      success: true,
      message: `Approval request sent via ${sentVia}`,
      total_cost: totalCost,
      parts_count: partsCount
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
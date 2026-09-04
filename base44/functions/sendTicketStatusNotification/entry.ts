import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { ticket_id, note_id, workflow_status, send_notification, content } = await req.json();

    if (!ticket_id || !send_notification || send_notification === 'none') {
      return Response.json({ success: true, sent: false });
    }

    // Fetch ticket and client details
    const tickets = await base44.asServiceRole.entities.Ticket.filter({ id: ticket_id });
    const ticket = tickets[0];
    
    if (!ticket || !ticket.client_id) {
      return Response.json({ error: 'Ticket or client not found' }, { status: 404 });
    }

    const clients = await base44.asServiceRole.entities.Client.filter({ id: ticket.client_id });
    const client = clients[0];

    if (!client) {
      return Response.json({ error: 'Client not found' }, { status: 404 });
    }

    // Build message with workflow status details
    const statusLabel = workflow_status ? workflow_status.replace(/_/g, ' ').toUpperCase() : '';
    
    // Only include items/details on first message (booked_in status)
    const isFirstMessage = workflow_status === 'booked_in';
    
    const ticketRef = `Ticket Ref #${ticket.ticket_number || ticket_id}`;
    const messageBody = `${ticketRef}: Status: ${statusLabel}

${content || ''}

${isFirstMessage && ticket.parts && ticket.parts.length > 0 ? `
Items left with device:
${ticket.parts.map(p => `• ${p.product_name || p.description}`).join('\n')}
` : ''}`.trim();

    const emailSubject = `${ticketRef}: ${statusLabel}`;

    // Send SMS if requested
    if ((send_notification === 'sms' || send_notification === 'both') && client.mobile) {
      try {
        await base44.functions.invoke('sendTicketSMS', {
          to: client.mobile,
          message: messageBody,
          ticket_id: ticket_id,
          client_id: ticket.client_id,
          note_id: note_id
        });
      } catch (err) {
        console.error('SMS send failed:', err.message);
      }
    }

    // Send Email if requested
    if ((send_notification === 'email' || send_notification === 'both') && client.email) {
      try {
        await base44.functions.invoke('sendTicketEmail', {
          to: client.email,
          subject: emailSubject,
          body: messageBody,
          ticket_id: ticket_id,
          client_id: ticket.client_id,
          note_id: note_id
        });
      } catch (err) {
        console.error('Email send failed:', err.message);
      }
    }

    // Update note with send status
    if (note_id) {
      await base44.asServiceRole.entities.TicketNote.update(note_id, {
        send_status: 'sent',
        recipient_name: client.company_name || `${client.first_name} ${client.last_name}`,
        recipient_address: client.mobile || client.email
      });
    }

    return Response.json({ success: true, sent: true });
  } catch (error) {
    console.error('Error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});
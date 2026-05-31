import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

/**
 * Inbound Email Webhook Handler
 * 
 * Accepts POST from Resend inbound webhook (or any service that sends JSON with):
 *   { from, to, subject, text, html }
 * 
 * Routing logic:
 * 1. Subject contains a ticket number (e.g. TKT-00123) → add as ticket note + notify
 * 2. No ticket number, but sender email matches a client with exactly 1 open ticket → add note + notify
 * 3. No ticket match, sender email matches a client → add to ClientCommsLog + notify
 * 4. No match at all → create a "Unknown Client" notification
 */

// Extract a ticket number from the subject (e.g. TKT-00123, TICK-00001, #00123)
function extractTicketNumber(subject) {
  if (!subject) return null;
  // Match patterns like TKT-00123, TICKET-00123, T-00123, or plain #00123
  const match = subject.match(/\b(?:TKT|TICK(?:ET)?|T)-?(\d{3,6})\b|#(\d{3,6})\b/i);
  if (match) return match[1] || match[2];
  return null;
}

// Notify all admin users
async function notifyAdmins(base44, type, title, message, link, entity_type, entity_id) {
  const users = await base44.asServiceRole.entities.User.list();
  const admins = users.filter(u => u.role === 'admin' || u.role === 'user');
  for (const admin of admins) {
    await base44.asServiceRole.entities.Notification.create({
      user_email: admin.email,
      type,
      title,
      message,
      link: link || null,
      entity_type: entity_type || null,
      entity_id: entity_id || null,
      is_read: false,
    });
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // No auth check — Resend inbound webhooks POST directly without custom headers

    const payload = await req.json();

    // Resend wraps inbound data under payload.data; fall back to flat payload for testing
    const emailData = payload.data || payload;
    const emailId = emailData.email_id || emailData.id;

    let from = emailData.from;
    let subject = emailData.subject;
    let text = emailData.text || '';
    let html = emailData.html || '';

    // If we have an email_id, fetch the full email body from Resend API
    if (emailId) {
      const resendKey = Deno.env.get('RESEND_API_KEY');
      if (resendKey) {
        const emailRes = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, {
          headers: { 'Authorization': `Bearer ${resendKey}` }
        });
        if (emailRes.ok) {
          const fullEmail = await emailRes.json();
          from = fullEmail.from || from;
          subject = fullEmail.subject || subject;
          text = fullEmail.text || '';
          // html may be a large data_uri — strip to plain text only
          html = fullEmail.html || '';
        }
      }
    }

    if (!from || !subject) {
      return Response.json({ error: 'Missing from or subject' }, { status: 400 });
    }

    // Extract sender email
    const senderEmail = (from.match(/<(.+?)>/) || [null, from])[1]?.trim().toLowerCase();
    const emailBody = text || (html ? html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '');
    const receivedAt = new Date().toISOString();
    const noteContent = `📧 Inbound Email from ${from}\nSubject: ${subject}\n\n${emailBody}`;

    // ─── ROUTE 1: Subject contains a ticket number ───────────────────────────
    const ticketNum = extractTicketNumber(subject);
    if (ticketNum) {
      const tickets = await base44.asServiceRole.entities.Ticket.list();
      const ticket = tickets.find(t =>
        t.ticket_number && (
          t.ticket_number === ticketNum ||
          t.ticket_number.replace(/\D/g, '') === ticketNum.replace(/\D/g, '')
        )
      );

      if (ticket) {
        // Add as a ticket note
        await base44.asServiceRole.entities.TicketNote.create({
          ticket_id: ticket.id,
          content: noteContent,
          note_type: 'inbound_email',
          created_at: receivedAt,
          author: senderEmail,
          is_internal: false,
        });

        // Log to comms if client exists
        if (ticket.client_id) {
          await base44.asServiceRole.entities.ClientCommsLog.create({
            client_id: ticket.client_id,
            channel: 'Email',
            direction: 'Inbound',
            subject: subject,
            body: emailBody,
            sent_at: receivedAt,
            contact_name: from,
            related_entity_type: 'Ticket',
            related_entity_id: ticket.id,
            source: 'Auto - Email',
          });
        }

        await notifyAdmins(
          base44,
          'general',
          `Inbound email on Ticket #${ticket.ticket_number}`,
          `Reply from ${senderEmail}: "${subject}"`,
          `/tickets/${ticket.id}`,
          'Ticket',
          ticket.id
        );

        return Response.json({ routed: 'ticket_by_number', ticket_id: ticket.id });
      }
    }

    // ─── ROUTE 2 & 3: Match by sender email to a client ─────────────────────
    const allClients = await base44.asServiceRole.entities.Client.list();
    const allContacts = await base44.asServiceRole.entities.ClientContact.list();

    // Match client by email or contact email
    let matchedClient = allClients.find(c => c.email?.toLowerCase() === senderEmail);
    if (!matchedClient) {
      const contact = allContacts.find(c => c.email?.toLowerCase() === senderEmail);
      if (contact) {
        matchedClient = allClients.find(c => c.id === contact.client_id);
      }
    }

    if (matchedClient) {
      // Check for open tickets for this client
      const clientTickets = await base44.asServiceRole.entities.Ticket.filter({ client_id: matchedClient.id });
      const openTickets = clientTickets.filter(t =>
        !['Closed', 'Resolved', 'Cancelled', 'Complete', 'Completed'].includes(t.status)
      );

      if (openTickets.length === 1) {
        // ROUTE 2: Exactly one open ticket — add note to it
        const ticket = openTickets[0];

        await base44.asServiceRole.entities.TicketNote.create({
          ticket_id: ticket.id,
          content: noteContent,
          note_type: 'inbound_email',
          created_at: receivedAt,
          author: senderEmail,
          is_internal: false,
        });

        await base44.asServiceRole.entities.ClientCommsLog.create({
          client_id: matchedClient.id,
          channel: 'Email',
          direction: 'Inbound',
          subject: subject,
          body: emailBody,
          sent_at: receivedAt,
          contact_name: from,
          related_entity_type: 'Ticket',
          related_entity_id: ticket.id,
          source: 'Auto - Email',
        });

        await notifyAdmins(
          base44,
          'general',
          `Inbound email matched to Ticket #${ticket.ticket_number}`,
          `Email from ${matchedClient.company_name} (${senderEmail}): "${subject}"`,
          `/tickets/${ticket.id}`,
          'Ticket',
          ticket.id
        );

        return Response.json({ routed: 'ticket_by_client_single_open', ticket_id: ticket.id, client_id: matchedClient.id });

      } else {
        // ROUTE 3: Client found but 0 or multiple open tickets — log to comms only
        await base44.asServiceRole.entities.ClientCommsLog.create({
          client_id: matchedClient.id,
          channel: 'Email',
          direction: 'Inbound',
          subject: subject,
          body: emailBody,
          sent_at: receivedAt,
          contact_name: from,
          related_entity_type: 'None',
          source: 'Auto - Email',
        });

        const multipleMsg = openTickets.length > 1
          ? ` (${openTickets.length} open tickets found — please assign manually)`
          : ' (no open tickets found)';

        await notifyAdmins(
          base44,
          'client_chat',
          `Inbound email from ${matchedClient.company_name}`,
          `Email from ${senderEmail}: "${subject}"${multipleMsg}`,
          `/clients/${matchedClient.id}`,
          'Client',
          matchedClient.id
        );

        return Response.json({ routed: 'client_comms', client_id: matchedClient.id, open_tickets: openTickets.length });
      }
    }

    // ─── ROUTE 4: No match found — Unknown client ────────────────────────────
    await notifyAdmins(
      base44,
      'general',
      `Inbound email from Unknown Sender`,
      `Email from ${senderEmail}: "${subject}" — no matching client or ticket found.`,
      null,
      null,
      null
    );

    return Response.json({ routed: 'unknown', from: senderEmail });

  } catch (error) {
    console.error('receiveInboundEmail error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

/**
 * Inbound Email Webhook Handler (Resend)
 * 
 * Routing logic:
 * 1. Subject contains a ticket number (e.g. TKT-00123) → add as ticket note + notify
 * 2. No ticket number, sender email matches a client with exactly 1 open ticket → add note + notify
 * 3. Sender email matches a client, 0 or multiple open tickets → log to ClientCommsLog + notify
 * 4. No match → "Unknown Sender" notification
 */

function extractTicketNumber(subject) {
  if (!subject) return null;
  const match = subject.match(/\b(?:TKT|TICK(?:ET)?|T)-?(\d{3,6})\b|#(\d{3,6})\b/i);
  if (match) return match[1] || match[2];
  return null;
}

async function notifyAdmins(base44, type, title, message, link, entity_type, entity_id) {
  const users = await base44.entities.User.list();
  const recipients = users.filter(u => u.role === 'admin' || u.role === 'user');
  for (const user of recipients) {
    await base44.entities.Notification.create({
      user_email: user.email,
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
    // Use service role — this is an unauthenticated webhook endpoint
    const base44 = createClientFromRequest(req).asServiceRole;

    const payload = await req.json();

    // Resend wraps inbound data under payload.data
    const emailData = payload.data || payload;
    const emailId = emailData.email_id || emailData.id;

    let from = emailData.from;
    let subject = emailData.subject;
    let text = emailData.text || '';
    let html = emailData.html || '';
    let messageId = emailData.message_id || emailId || null;

    // Fetch full email body from Resend API using email_id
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
          html = fullEmail.html || '';
          messageId = fullEmail.message_id || messageId;
        }
      }
    }

    if (!from || !subject) {
      return Response.json({ error: 'Missing from or subject' }, { status: 400 });
    }

    // ─── DEDUPLICATION: check if we already processed this message_id ──────
    if (messageId) {
      const existing = await base44.entities.ClientCommsLog.filter({ call_ref: messageId });
      if (existing.length > 0) {
        return Response.json({ routed: 'duplicate', message_id: messageId });
      }
    }

    const senderEmail = (from.match(/<(.+?)>/) || [null, from])[1]?.trim().toLowerCase();
    const emailBody = text || (html ? html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '');
    const receivedAt = new Date().toISOString();
    const noteContent = `📧 Inbound Email from ${from}\nSubject: ${subject}\n\n${emailBody}`;

    // ─── ROUTE 1: Subject contains a ticket number ───────────────────────────
    const ticketNum = extractTicketNumber(subject);
    if (ticketNum) {
      const tickets = await base44.entities.Ticket.list();
      const ticket = tickets.find(t =>
        t.ticket_number && (
          t.ticket_number === ticketNum ||
          t.ticket_number.replace(/\D/g, '') === ticketNum.replace(/\D/g, '')
        )
      );

      if (ticket) {
        await base44.entities.TicketNote.create({
          ticket_id: ticket.id,
          content: noteContent,
          note_type: 'inbound_email',
          created_at: receivedAt,
          author: senderEmail,
          is_internal: false,
        });

        if (ticket.client_id) {
          await base44.entities.ClientCommsLog.create({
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
            call_ref: messageId || null,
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
    const [allClients, allContacts] = await Promise.all([
      base44.entities.Client.list(),
      base44.entities.ClientContact.list(),
    ]);

    let matchedClient = allClients.find(c => c.email?.toLowerCase() === senderEmail);
    if (!matchedClient) {
      const contact = allContacts.find(c => c.email?.toLowerCase() === senderEmail);
      if (contact) matchedClient = allClients.find(c => c.id === contact.client_id);
    }

    if (matchedClient) {
      const clientTickets = await base44.entities.Ticket.filter({ client_id: matchedClient.id });
      const openTickets = clientTickets.filter(t =>
        !['Closed', 'Resolved', 'Cancelled', 'Complete', 'Completed'].includes(t.status)
      );

      if (openTickets.length === 1) {
        const ticket = openTickets[0];

        await base44.entities.TicketNote.create({
          ticket_id: ticket.id,
          content: noteContent,
          note_type: 'inbound_email',
          created_at: receivedAt,
          author: senderEmail,
          is_internal: false,
        });

        await base44.entities.ClientCommsLog.create({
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
          call_ref: messageId || null,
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
        await base44.entities.ClientCommsLog.create({
          client_id: matchedClient.id,
          channel: 'Email',
          direction: 'Inbound',
          subject: subject,
          body: emailBody,
          sent_at: receivedAt,
          contact_name: from,
          related_entity_type: 'None',
          source: 'Auto - Email',
          call_ref: messageId || null,
        });

        const multipleMsg = openTickets.length > 1
          ? ` (${openTickets.length} open tickets — please assign manually)`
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

    // ─── ROUTE 4: No match ───────────────────────────────────────────────────
    // Store a placeholder comms log to deduplicate future retries
    await base44.entities.ClientCommsLog.create({
      channel: 'Email',
      direction: 'Inbound',
      subject: subject,
      body: emailBody,
      sent_at: receivedAt,
      contact_name: from,
      related_entity_type: 'None',
      source: 'Auto - Email',
      call_ref: messageId || null,
    });

    await notifyAdmins(
      base44,
      'general',
      `Inbound email from Unknown Sender`,
      `Email from ${senderEmail}: "${subject}" — no matching client or ticket found.`,
      null, null, null
    );

    return Response.json({ routed: 'unknown', from: senderEmail });

  } catch (error) {
    console.error('receiveInboundEmail error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});
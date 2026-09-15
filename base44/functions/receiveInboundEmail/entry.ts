import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { Webhook } from 'npm:svix@1';
import { waitUntil } from "base44:runtime";
import { handleShopClosureAutoReply } from "../../shared/shopClosure.ts";

/**
 * Inbound Email Webhook Handler (Resend)
 * 
 * Verifies Resend's Svix-signed webhook (svix-id/timestamp/signature headers
 * with a whsec_ signing secret). Falls back to a shared query-param secret for
 * backward compatibility.
 * 
 * Routing logic:
 * 1. Subject/body contains a ticket reference (TKT-xxxxx) → add as ticket note
 * 2. Sender email matches a client/contact → match by email
 * 3. Sender name or email domain matches a client name → match by name
 * 4. Sender phone found in subject → match by phone
 * 5. No match → associate to "Unknown Client" placeholder
 */

function extractTicketNumber(text) {
  if (!text) return null;
  const match = text.match(/\b(?:TKT|TICK(?:ET)?|T)-?(\d{3,6})\b|#(\d{3,6})\b/i);
  if (match) return match[1] || match[2];
  return null;
}

function extractPhoneFromText(text) {
  if (!text) return null;
  // Look for UK-style phone numbers in text
  const match = text.match(/(?:\+44|0)[\s\-]?(?:\d[\s\-]?){9,10}/);
  return match ? match[0].replace(/[\s\-]/g, '') : null;
}

function normalisePhone(phone) {
  if (!phone) return null;
  const clean = phone.replace(/[\s\-\(\)]/g, '');
  // Normalise +44 → 0
  return clean.startsWith('+44') ? '0' + clean.slice(3) : clean;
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

async function getOrCreateUnknownClient(base44) {
  // Look for an existing "Unknown Client" placeholder
  const existing = await base44.entities.Client.filter({ company_name: 'Unknown Client' });
  if (existing.length > 0) return existing[0];
  // Create one if not found
  return await base44.entities.Client.create({
    company_name: 'Unknown Client',
    client_type: 'Retail',
    status: 'Active',
    notes: 'Auto-created placeholder for unmatched inbound emails.',
  });
}

Deno.serve(async (req) => {
  try {
    // Read raw body once — Svix needs the exact bytes for signature verification
    const rawBody = await req.text();
    let payload;

    // ─── Verify webhook authenticity ───────────────────────────────────────
    const svixId = req.headers.get('svix-id');
    const svixTimestamp = req.headers.get('svix-timestamp');
    const svixSignature = req.headers.get('svix-signature');
    const resendWebhookSecret = Deno.env.get('RESEND_WEBHOOK_SECRET');
    const sharedSecret = Deno.env.get('INBOUND_WEBHOOK_SECRET');

    let verifiedBySvix = false;

    // Primary: Svix signature verification (Resend's standard mechanism)
    if (resendWebhookSecret && svixId && svixTimestamp && svixSignature) {
      try {
        const wh = new Webhook(resendWebhookSecret);
        payload = wh.verify(rawBody, {
          'svix-id': svixId,
          'svix-timestamp': svixTimestamp,
          'svix-signature': svixSignature,
        });
        verifiedBySvix = true;
      } catch (err) {
        return Response.json({ error: 'Invalid webhook signature' }, { status: 401 });
      }
    } else if (sharedSecret) {
      // Fallback: shared secret via query param or header
      const provided = new URL(req.url).searchParams.get('secret') ||
        req.headers.get('x-webhook-secret') || '';
      if (provided !== sharedSecret) {
        return Response.json({ error: 'Unauthorized webhook' }, { status: 401 });
      }
    } else {
      // No verification method configured — reject for safety
      return Response.json({ error: 'No webhook secret configured' }, { status: 401 });
    }

    // Parse payload if not already parsed by Svix
    if (!verifiedBySvix) {
      try {
        payload = JSON.parse(rawBody);
      } catch {
        return Response.json({ error: 'Invalid JSON payload' }, { status: 400 });
      }
    }

    const base44 = createClientFromRequest(req).asServiceRole;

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

    // Deduplication
    if (messageId) {
      const existing = await base44.entities.ClientCommsLog.filter({ call_ref: messageId });
      if (existing.length > 0) {
        return Response.json({ routed: 'duplicate', message_id: messageId });
      }
    }

    const senderEmail = (from.match(/<(.+?)>/) || [null, from])[1]?.trim().toLowerCase();
    // Extract sender display name from "Name <email>" format
    const senderNameMatch = from.match(/^"?([^"<]+)"?\s*</);
    const senderDisplayName = senderNameMatch ? senderNameMatch[1].trim() : '';

    const emailBody = text || (html ? html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '');
    const fullSearchText = `${subject} ${emailBody}`;
    const receivedAt = new Date().toISOString();
    const noteContent = `📧 Inbound Email from ${from}\nSubject: ${subject}\n\n${emailBody}`;

    // ─── ROUTE 1: Ticket ref in subject or body ──────────────────────────────
    const ticketNum = extractTicketNumber(subject) || extractTicketNumber(emailBody);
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

        await notifyAdmins(base44, 'general',
          `Inbound email on Ticket #${ticket.ticket_number}`,
          `Reply from ${senderEmail}: "${subject}"`,
          `/tickets/${ticket.id}`, 'Ticket', ticket.id
        );

        // Shop closure AI auto-reply
        waitUntil(handleShopClosureAutoReply(base44, { message: `${subject} ${emailBody}`, fromEmail: senderEmail, client_id: ticket.client_id }));
        return Response.json({ routed: 'ticket_by_number', ticket_id: ticket.id });
      }
    }

    // ─── Load clients + contacts for matching ────────────────────────────────
    const [allClients, allContacts] = await Promise.all([
      base44.entities.Client.list(),
      base44.entities.ClientContact.list(),
    ]);

    let matchedClient = null;
    let matchMethod = '';

    // ─── ROUTE 2: Match by sender email ──────────────────────────────────────
    matchedClient = allClients.find(c => c.email?.toLowerCase() === senderEmail);
    if (matchedClient) {
      matchMethod = 'email';
    } else {
      const contact = allContacts.find(c => c.email?.toLowerCase() === senderEmail);
      if (contact) {
        matchedClient = allClients.find(c => c.id === contact.client_id);
        if (matchedClient) matchMethod = 'contact_email';
      }
    }

    // ─── ROUTE 3: Match by client name in subject/body or display name ───────
    if (!matchedClient && senderDisplayName) {
      const nameLower = senderDisplayName.toLowerCase();
      // Try to match display name against company name
      matchedClient = allClients.find(c => {
        const company = c.company_name?.toLowerCase() || '';
        if (!company || company === 'unknown client') return false;
        return company.includes(nameLower) || nameLower.includes(company);
      });
      if (!matchedClient) {
        // Try full name match on individual client names
        matchedClient = allClients.find(c => {
          const fullName = `${c.first_name || ''} ${c.last_name || ''}`.trim().toLowerCase();
          return fullName && (fullName === nameLower || nameLower.includes(fullName));
        });
      }
      if (matchedClient) matchMethod = 'name';
    }

    // Also try matching company name mentioned in subject
    if (!matchedClient) {
      for (const c of allClients) {
        if (!c.company_name || c.company_name === 'Unknown Client') continue;
        const company = c.company_name.toLowerCase();
        if (company.length > 3 && subject.toLowerCase().includes(company)) {
          matchedClient = c;
          matchMethod = 'name_in_subject';
          break;
        }
      }
    }

    // ─── ROUTE 4: Match by phone number found in subject/body ────────────────
    if (!matchedClient) {
      const phone = extractPhoneFromText(fullSearchText);
      if (phone) {
        const normPhone = normalisePhone(phone);
        matchedClient = allClients.find(c => {
          const clientPhone = normalisePhone(c.phone);
          const clientMobile = normalisePhone(c.mobile);
          return (clientPhone && clientPhone === normPhone) || (clientMobile && clientMobile === normPhone);
        });
        if (!matchedClient) {
          const contact = allContacts.find(c => {
            const cp = normalisePhone(c.phone);
            const cm = normalisePhone(c.mobile);
            return (cp && cp === normPhone) || (cm && cm === normPhone);
          });
          if (contact) {
            matchedClient = allClients.find(c => c.id === contact.client_id);
          }
        }
        if (matchedClient) matchMethod = 'phone';
      }
    }

    // ─── Route matched client ─────────────────────────────────────────────────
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
          source: `Auto - Email (${matchMethod})`,
          call_ref: messageId || null,
        });

        await notifyAdmins(base44, 'general',
          `Inbound email matched to Ticket #${ticket.ticket_number}`,
          `Email from ${matchedClient.company_name} (${senderEmail}) via ${matchMethod}: "${subject}"`,
          `/tickets/${ticket.id}`, 'Ticket', ticket.id
        );

        // Shop closure AI auto-reply
        waitUntil(handleShopClosureAutoReply(base44, { message: `${subject} ${emailBody}`, fromEmail: senderEmail, client_id: matchedClient.id, client_name: matchedClient.company_name }));
        return Response.json({ routed: 'ticket_by_client_single_open', ticket_id: ticket.id, client_id: matchedClient.id, match_method: matchMethod });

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
          source: `Auto - Email (${matchMethod})`,
          call_ref: messageId || null,
        });

        const ticketList = openTickets.map(t => `#${t.ticket_number}`).join(', ');
        const multipleMsg = openTickets.length > 1
          ? ` (${openTickets.length} open tickets: ${ticketList} — please assign manually)`
          : ' (no open tickets found)';

        await notifyAdmins(base44, 'client_chat',
          `Inbound email from ${matchedClient.company_name}`,
          `Email from ${senderEmail} via ${matchMethod}: "${subject}"${multipleMsg}`,
          `/clients/${matchedClient.id}`, 'Client', matchedClient.id
        );

        // Shop closure AI auto-reply
        waitUntil(handleShopClosureAutoReply(base44, { message: `${subject} ${emailBody}`, fromEmail: senderEmail, client_id: matchedClient.id, client_name: matchedClient.company_name }));
        return Response.json({ routed: 'client_comms', client_id: matchedClient.id, open_tickets: openTickets.length, match_method: matchMethod });
      }
    }

    // ─── ROUTE 5: No match → Unknown Client ──────────────────────────────────
    const unknownClient = await getOrCreateUnknownClient(base44);

    await base44.entities.ClientCommsLog.create({
      client_id: unknownClient.id,
      channel: 'Email',
      direction: 'Inbound',
      subject: subject,
      body: emailBody,
      sent_at: receivedAt,
      contact_name: from,
      related_entity_type: 'None',
      source: 'Auto - Email (unmatched)',
      call_ref: messageId || null,
    });

    await notifyAdmins(base44, 'general',
      `Inbound email from Unknown Sender`,
      `Email from ${senderEmail}: "${subject}" — no matching client found. Assigned to Unknown Client.`,
      `/clients/${unknownClient.id}`, 'Client', unknownClient.id
    );

    // Shop closure AI auto-reply
    waitUntil(handleShopClosureAutoReply(base44, { message: `${subject} ${emailBody}`, fromEmail: senderEmail }));
    return Response.json({ routed: 'unknown_client', client_id: unknownClient.id, from: senderEmail });

  } catch (error) {
    console.error('receiveInboundEmail error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});
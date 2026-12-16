import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { Webhook } from 'npm:svix@1';
import { companyFor, companyFrom } from '../../shared/company.ts';
import { customerAddressFor, inboundAddress, isAutomatedEmail } from '../../shared/inboundEmail.ts';
import { nextTicketNumber } from '../../shared/ticketNumber.ts';
import { handleInboundReply } from '../../shared/sequences.ts';
import { loadAssistant, triageReply } from '../../shared/salesAssistant.ts';
import { aiConfigured } from '../../shared/aiClient.ts';

/**
 * Inbound Email Webhook Handler (Resend)
 * 
 * Verifies Resend's Svix-signed webhook (svix-id/timestamp/signature headers
 * with a whsec_ signing secret). Falls back to a shared query-param secret for
 * backward compatibility.
 * 
 * Mail to psa@netevo.co.uk is forwarded to Resend's receiving address, and Resend posts it here.
 *
 * Routing:
 * 1. Subject/body has a ticket reference (TKT-xxxxx, #12345) → note on that ticket
 * 2. Sender's address matches a client's email (main or quote contact address, as a
 *    plain address or "Name <address>", ignoring case and any "+tag") or one of its
 *    contacts → a reply ("Re: …") goes on the client's ticket when it has exactly one
 *    open; anything else opens a NEW ticket for that client, and the sender gets an
 *    acknowledgement quoting the ticket number (so their replies land on it).
 * 3. No match → a new ticket under the client "Unknown" (created if missing). No
 *    acknowledgement, so spam doesn't get answered.
 * Mail from one of our own addresses (the website contact form, or a customer email forwarded
 *    by staff) is treated as from the customer inside it: Reply-To, then its Email/From lines.
 * Out-of-office replies, bounces and other automated mail never open tickets.
 * Every email raises a notification for all staff, matched or not.
 */

function extractTicketNumber(text) {
  if (!text) return null;
  const match = text.match(/\b(?:TKT|TICK(?:ET)?|T)-?(\d{3,6})\b|#(\d{3,6})\b/i);
  if (match) return match[1] || match[2];
  return null;
}

async function notifyAdmins(base44, type, title, message, link, entity_type, entity_id) {
  // Every staff account (admin, manager, technician, billing, sales, user) that's active.
  const users = await base44.entities.User.list();
  const recipients = users.filter(u => u.email && !u.disabled && u.is_active !== false);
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

const UNKNOWN = 'Unknown';
const isUnknownName = (n) => /^unknown( client)?$/i.test(String(n || '').trim());

async function getOrCreateUnknownClient(base44) {
  // The client "Unknown" (an older "Unknown Client" placeholder is reused if that's what exists).
  const exact = await base44.entities.Client.filter({ company_name: UNKNOWN });
  if (exact.length > 0) return exact[0];
  const legacy = await base44.entities.Client.filter({ company_name: 'Unknown Client' });
  if (legacy.length > 0) {
    // Rename the older placeholder so there's one client called "Unknown".
    await base44.entities.Client.update(legacy[0].id, { company_name: UNKNOWN });
    return { ...legacy[0], company_name: UNKNOWN };
  }
  return await base44.entities.Client.create({
    company_name: UNKNOWN,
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

    // Resend sends other event types to the same webhook if they're ticked: only mail matters.
    if (payload?.type && payload.type !== 'email.received') {
      return Response.json({ ignored: payload.type });
    }

    const base44 = createClientFromRequest(req).asServiceRole;

    const emailData = payload.data || payload;
    const emailId = emailData.email_id || emailData.id;

    let from = emailData.from;
    let subject = emailData.subject;
    let text = emailData.text || '';
    let html = emailData.html || '';
    let messageId = emailData.message_id || emailId || null;
    let headers = emailData.headers || {};
    let toAddrs = emailData.to || [];
    let ccAddrs = emailData.cc || [];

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
          headers = fullEmail.headers || headers;
          toAddrs = fullEmail.to || toAddrs;
          ccAddrs = fullEmail.cc || ccAddrs;
        }
      }
    }

    if (!from) {
      return Response.json({ error: 'Missing sender' }, { status: 400 });
    }
    subject = subject || '(no subject)';
    if (typeof from === 'object') from = from.name ? `${from.name} <${from.email || from.address}>` : (from.email || from.address || '');

    // Deduplication
    if (messageId) {
      const existing = await base44.entities.ClientCommsLog.filter({ call_ref: messageId });
      if (existing.length > 0) {
        return Response.json({ routed: 'duplicate', message_id: messageId });
      }
    }

    // Pull plain addresses out of anything: "Name <a@b.com>", "mailto:a@b.com", "a@b.com; c@d.com".
    const EMAIL_RE = /[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
    const emailsIn = (v) => (String(v || '').match(EMAIL_RE) || []).map(x => x.toLowerCase());
    // a.b+tag@x → a.b@x, so "neil+psa@gmail.com" still matches "neil@gmail.com".
    const baseAddr = (e) => e.replace(/\+[^@]*@/, '@');
    const emailBody = text || (html ? html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '');
    const fromAddress = emailsIn((from.match(/<(.+?)>/) || [null, from])[1])[0] || emailsIn(from)[0] || '';
    // From one of our own addresses (website contact form, or forwarded by staff)? Then it's
    // really from the customer named inside it, and that's who it's matched, logged and answered as.
    const customerEmail = customerAddressFor(fromAddress, headers, emailBody);
    const senderEmail = customerEmail || fromAddress;
    if (customerEmail) console.log(`inbound email from ${fromAddress} treated as from ${customerEmail}`);
    const receivedAt = new Date().toISOString();
    const noteContent = `📧 Inbound Email from ${from}\nSubject: ${subject}\n\n${emailBody}`;
    const automated = isAutomatedEmail(from, subject, headers);

    // Replies to campaign / sequence emails (psa+<token>@…, or "Re: <campaign subject>" from the
    // client's address): logged against the send, the sequence stops, no ticket.
    try {
      const r = await handleInboundReply(base44.entities, { to: toAddrs, cc: ccAddrs, headers, from, senderEmail, subject, text: emailBody, message_id: messageId }, {
        appUrl: (Deno.env.get('APP_URL') || '').replace(/\/$/, ''),
        notify: async (emails, title, message, link) => {
          for (const e of [...new Set(emails.filter(Boolean))]) await base44.entities.Notification.create({ user_email: e, type: 'general', title, message: message.slice(0, 600), link, is_read: false });
        },
      });
      if (r.handled) {
        // Spec 7: the sales assistant reads the reply, acts on it and drafts an answer for approval (never sent).
        // In the background so the webhook answers at once; the 06:30 job picks up any it missed.
        if ((r as any).reply && aiConfigured()) {
          loadAssistant(base44.entities).then((settings) => triageReply(base44.entities, (r as any).reply, { settings }))
            .catch((tErr) => console.error('reply triage failed (the daily job retries):', (tErr as Error).message));
        }
        return Response.json({ routed: 'campaign_reply', ...r });
      }
    } catch (replyErr) {
      console.error('campaign reply handling failed, routing as normal email:', replyErr.message);
    }

    // New ticket from this email, with the email as its first note
    const createTicketFromEmail = async (client, contact, how) => {
      const ticket_number = await nextTicketNumber(base44);
      const title = subject.replace(/^\s*((fw|fwd)\s*:\s*)+/i, '').trim().slice(0, 150) || `Email from ${senderEmail}`;
      const ticket = await base44.entities.Ticket.create({
        ticket_number,
        client_id: client.id,
        ...(contact ? { contact_id: contact.id } : {}),
        title,
        description: emailBody.slice(0, 20000),
        ticket_type: 'Managed Services',
        status: 'New',
        priority: 'Normal',
        source: 'Email',
        tags: ['email'],
      });
      await base44.entities.TicketNote.create({
        ticket_id: ticket.id,
        content: noteContent,
        note_type: 'inbound_email',
        created_at: receivedAt,
        author: senderEmail,
        is_internal: false,
      });
      await base44.entities.ClientCommsLog.create({
        client_id: client.id,
        channel: 'Email',
        direction: 'Inbound',
        subject,
        body: emailBody,
        sent_at: receivedAt,
        contact_name: from,
        related_entity_type: 'Ticket',
        related_entity_id: ticket.id,
        source: `Auto - Email (${how}, new ticket)`,
        call_ref: messageId || null,
      });
      await notifyAdmins(base44, 'general',
        `New ticket #${ticket_number} from email`,
        `${isUnknownName(client.company_name) ? senderEmail : `${client.company_name} (${senderEmail})`}: "${subject}"`,
        `/tickets/${ticket.id}`, 'Ticket', ticket.id
      );
      return ticket;
    };

    // Tell a known client their ticket number; replies to it come back to this inbox
    const acknowledge = async (ticket, client) => {
      const apiKey = Deno.env.get('RESEND_API_KEY');
      if (!apiKey || !senderEmail) return false;
      try {
        const co = await companyFor(base44);
        const name = matchedContact?.first_name || client.first_name || '';
        const ackSubject = `Ticket Ref #${ticket.ticket_number}: ${ticket.title}`;
        const ackBody = `Hi${name ? ' ' + name : ''},\n\nThanks for your email. We've logged it as ticket #${ticket.ticket_number} and a member of the team will be in touch.\n\nIf you need to add anything, just reply to this email and keep "Ticket Ref #${ticket.ticket_number}" in the subject.\n\nKind regards,\n${co.company_trading_name || co.company_name || 'Support'}${co.company_phone ? '\n' + co.company_phone : ''}`;
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: companyFrom(co), to: [senderEmail], reply_to: inboundAddress(), subject: ackSubject, text: ackBody,
            headers: { 'Auto-Submitted': 'auto-replied', 'X-PSA-Urgent': '1', ...(messageId && /@/.test(messageId) ? { 'In-Reply-To': `<${String(messageId).replace(/^<|>$/g, '')}>`, 'References': `<${String(messageId).replace(/^<|>$/g, '')}>` } : {}) },
          }),
        });
        if (!res.ok) { console.warn('ticket acknowledgement failed:', await res.text()); return false; }
        await base44.entities.ClientCommsLog.create({
          client_id: client.id, channel: 'Email', direction: 'Outbound', subject: ackSubject, body: ackBody,
          sent_at: new Date().toISOString(), related_entity_type: 'Ticket', related_entity_id: ticket.id, source: 'Auto - Ticket acknowledgement',
        });
        return true;
      } catch (e) { console.warn('ticket acknowledgement failed:', e); return false; }
    };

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

        return Response.json({ routed: 'ticket_by_number', ticket_id: ticket.id });
      }
    }

    // ─── Load clients + contacts for matching ────────────────────────────────
    const [allClients, allContacts] = await Promise.all([
      base44.entities.Client.list(),
      base44.entities.ClientContact.list(),
    ]);

    let matchedClient = null;
    let matchedContact = null;
    let matchMethod = '';

    // ─── ROUTE 2: Match by sender email (client addresses, then contacts) ───
    const real = allClients.filter(c => !isUnknownName(c.company_name) && c.status !== 'Archived' && !c.archived);
    const has = (v, exact) => emailsIn(v).some(e => exact ? e === senderEmail : baseAddr(e) === baseAddr(senderEmail));
    // Exact address first, then the same address ignoring any "+tag".
    for (const exact of [true, false]) {
      if (matchedClient || !senderEmail) break;
      matchedClient = real.find(c => has(c.email, exact));
      if (matchedClient) { matchMethod = 'email'; break; }
      matchedClient = real.find(c => has(c.quote_contact_email, exact));
      if (matchedClient) { matchMethod = 'quote contact email'; break; }
      const contact = allContacts.find(c => has(c.email, exact) && real.some(x => x.id === c.client_id));
      if (contact) { matchedClient = real.find(c => c.id === contact.client_id); matchedContact = contact; matchMethod = 'contact email'; break; }
    }

    // ─── Route matched client ─────────────────────────────────────────────────
    if (matchedClient) {
      const clientTickets = await base44.entities.Ticket.filter({ client_id: matchedClient.id });
      const openTickets = clientTickets.filter(t =>
        !['Closed', 'Resolved', 'Cancelled', 'Complete', 'Completed'].includes(t.status)
      );

      const isReply = /^\s*(re|aw|sv)\s*:/i.test(subject);
      if (openTickets.length === 1 && isReply) {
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

        return Response.json({ routed: 'ticket_by_client_single_open', ticket_id: ticket.id, client_id: matchedClient.id, match_method: matchMethod });

      } else if (!automated) {
        const ticket = await createTicketFromEmail(matchedClient, matchedContact, matchMethod);
        const acked = await acknowledge(ticket, matchedClient);
        return Response.json({ routed: 'new_ticket', ticket_id: ticket.id, ticket_number: ticket.ticket_number, client_id: matchedClient.id, match_method: matchMethod, acknowledged: acked });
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

        return Response.json({ routed: 'client_comms', client_id: matchedClient.id, open_tickets: openTickets.length, match_method: matchMethod });
      }
    }

    // ─── ROUTE 5: No match → Unknown Client ──────────────────────────────────
    const unknownClient = await getOrCreateUnknownClient(base44);
    if (!automated) {
      const ticket = await createTicketFromEmail(unknownClient, null, 'unmatched');
      return Response.json({ routed: 'new_ticket_unknown', ticket_id: ticket.id, ticket_number: ticket.ticket_number, client_id: unknownClient.id, from: senderEmail });
    }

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

    await notifyAdmins(base44, 'client_chat',
      `Email from unknown sender ${senderEmail}`,
      `"${subject}" — no client has this email address, so it's filed under ${unknownClient.company_name}.`,
      `/clients/${unknownClient.id}`, 'Client', unknownClient.id
    );

    return Response.json({ routed: 'unknown_client', client_id: unknownClient.id, from: senderEmail });

  } catch (error) {
    console.error('receiveInboundEmail error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});
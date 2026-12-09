import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { findByPhone } from '../../shared/phoneMatch.ts';
import { verifyGatewaySignature } from "../../shared/sms.ts";

// Delivery reports from the phone: mark the ticket note and the comms log as sent / delivered / failed.
async function recordDeliveryStatus(base44, event, p) {
  const id = p.messageId;
  if (!id) return;
  // The comms log entry (Communication section and ticket texts alike).
  const st = event === 'sms:failed' ? 'failed' : event === 'sms:delivered' ? 'delivered' : event === 'sms:sent' ? 'sent' : null;
  if (st) {
    for (const l of await base44.asServiceRole.entities.ClientCommsLog.filter({ sms_message_id: id }).catch(() => [])) {
      if (st === 'sent' && l.delivery_status === 'delivered') continue;
      await base44.asServiceRole.entities.ClientCommsLog.update(l.id, { delivery_status: st, ...(st === 'failed' ? { delivery_error: p.reason || 'The phone could not send it' } : {}), ...(st !== 'failed' ? { delivered_at: new Date().toISOString() } : {}) }).catch(() => {});
    }
  }
  const [note] = await base44.asServiceRole.entities.TicketNote.filter({ sms_message_id: id }).catch(() => []);
  // "Generic failure" from Android almost always means no credit or no signal on the business mobile.
  const why = (p.reason || 'The phone could not send this text.') + (/GENERIC_FAILURE|NO_SERVICE|RADIO_OFF/i.test(p.reason || '') ? ' This usually means the business mobile has no credit or no signal.' : '');
  if (!note) {
    // Not a ticket text (Communication log, appointment reminders…): still tell staff, linking to the client.
    if (event === 'sms:failed') {
      const [log] = await base44.asServiceRole.entities.ClientCommsLog.filter({ sms_message_id: id }).catch(() => []);
      const users = await base44.asServiceRole.entities.User.list().catch(() => []);
      await Promise.all(users.filter((u) => ['admin', 'manager', 'technician'].includes(u.role)).map((u) =>
        base44.asServiceRole.entities.Notification.create({
          user_email: u.email, type: 'sms_failed', title: `SMS to ${p.recipient || 'customer'} failed`,
          message: why, link: log?.client_id ? `/clients/${log.client_id}` : '/settings?tab=cli', is_read: false,
        }).catch(() => {}))).catch(() => {});
    }
    return;
  }
  if (event === 'sms:failed') {
    await base44.asServiceRole.entities.TicketNote.update(note.id, { send_status: 'failed', send_error: `Phone could not send: ${p.reason || 'unknown reason'}` }).catch(() => {});
    const users = await base44.asServiceRole.entities.User.list().catch(() => []);
    await Promise.all(users.filter((u) => ['admin', 'manager', 'technician'].includes(u.role)).map((u) =>
      base44.asServiceRole.entities.Notification.create({
        user_email: u.email, type: 'sms_failed', title: `SMS to ${p.recipient || 'customer'} failed`,
        message: why, link: `/tickets/${note.ticket_id}`, is_read: false,
      }).catch(() => {}))).catch(() => {});
  } else if (event === 'sms:delivered') {
    await base44.asServiceRole.entities.TicketNote.update(note.id, { send_status: 'delivered', send_error: null }).catch(() => {});
  } else if (event === 'sms:sent' && note.send_status !== 'delivered') {
    await base44.asServiceRole.entities.TicketNote.update(note.id, { send_status: 'sent', send_error: null }).catch(() => {});
  }
}

// Twilio webhook for inbound SMS replies.
// Configure in Twilio console: Phone Numbers → Active Numbers → Messaging → Webhook URL
// URL: https://portal.netevo.co.uk/functions/receiveSMS?secret=<TWILIO_WEBHOOK_SECRET>

function escapeHtml(str: string): string {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Extract a ticket number from free-text (e.g. TKT-12345, #12345, TICKET 123)
function extractTicketNumber(text: string): string | null {
  if (!text) return null;
  const match = text.match(/\b(?:TKT|TICK(?:ET)?|T)-?(\d{3,6})\b|#(\d{3,6})\b/i);
  if (match) return match[1] || match[2];
  return null;
}

async function getOrCreateUnknownClient(base44) {
  const existing = await base44.asServiceRole.entities.Client.filter({ company_name: 'Unknown Client' });
  if (existing.length > 0) return existing[0];
  return await base44.asServiceRole.entities.Client.create({
    company_name: 'Unknown Client',
    client_type: 'Retail',
    status: 'Active',
    notes: 'Auto-created placeholder for unmatched inbound messages.',
  });
}

// Log an inbound SMS to a client's comms log (not a ticket).
// Tries to match a client by phone number; otherwise associates to "Unknown Client".
async function logSMSToClientComms(base44, from, body, fromNormalized) {
  try {
    // Client numbers, then their contacts' numbers; live clients before archived ones.
    const match = await findByPhone(base44, from);
    let client = match?.client || null;

    let source = "Auto - SMS";
    if (!client) {
      client = await getOrCreateUnknownClient(base44);
      source = "Auto - SMS (unmatched)";
    }

    // Check for open tickets on this client to link the notification
    let openTickets = [];
    let linkedTicket = null;
    if (client.company_name !== 'Unknown Client') {
      const clientTickets = await base44.asServiceRole.entities.Ticket.filter({ client_id: client.id });
      openTickets = clientTickets.filter(t =>
        !['Closed', 'Resolved', 'Cancelled', 'Complete', 'Completed'].includes(t.status)
      );
      if (openTickets.length === 1) {
        linkedTicket = openTickets[0];
      }
    }

    // If exactly one open ticket, add SMS as a ticket note + link comms to ticket
    if (linkedTicket) {
      await base44.asServiceRole.entities.TicketNote.create({
        ticket_id: linkedTicket.id,
        content: escapeHtml(body),
        note_type: "sms",
        is_public: true,
        author_name: `${from} (Customer Reply)`,
        recipient_name: from,
        recipient_address: from,
        send_status: "received",
      });

      await base44.asServiceRole.entities.ClientCommsLog.create({
        client_id: client.id,
        channel: "SMS",
        direction: "Inbound",
        subject: `Inbound SMS from ${from}`,
        body: body,
        sent_at: new Date().toISOString(),
        related_entity_type: "Ticket",
        related_entity_id: linkedTicket.id,
        contact_name: from,
        source,
      });

      const users = await base44.asServiceRole.entities.User.list();
      const ticketInfo = linkedTicket.ticket_number ? `#${linkedTicket.ticket_number}` : "";
      await Promise.all(users.map(u =>
        base44.asServiceRole.entities.Notification.create({
          user_email: u.email,
          type: "inbound_sms",
          title: `New SMS ${ticketInfo} from ${from}`,
          message: body.substring(0, 100) + (body.length > 100 ? "..." : ""),
          link: `/tickets/${linkedTicket.id}`,
          entity_type: "Ticket",
          entity_id: linkedTicket.id,
          is_read: false,
        }).catch(() => {})
      )).catch(() => {});

      console.log(`[receiveSMS] SMS from ${from} linked to ticket ${linkedTicket.id} (${ticketInfo}).`);
      return;
    }

    // Multiple or no open tickets — log to client comms
    await base44.asServiceRole.entities.ClientCommsLog.create({
      client_id: client.id,
      channel: "SMS",
      direction: "Inbound",
      subject: `Inbound SMS from ${from}`,
      body: body,
      sent_at: new Date().toISOString(),
      related_entity_type: "None",
      contact_name: from,
      source,
    });

    const users = await base44.asServiceRole.entities.User.list();
    // The network (EE "150" etc.) saying the business mobile is out of credit: make that unmissable.
    const creditWarning = /^(150|EE|O2|Vodafone|Three|giffgaff)$/i.test(String(from).trim()) && /top ?up|balance is £0|£0\.00|credit|plan to (start|renew)/i.test(body);
    const ticketList = openTickets.map(t => `#${t.ticket_number}`).join(', ');
    const ticketNote = openTickets.length > 1
      ? ` (Open tickets: ${ticketList} — please assign manually)`
      : '';
    await Promise.all(users.map(u =>
      base44.asServiceRole.entities.Notification.create({
        user_email: u.email,
        type: "inbound_sms",
        title: creditWarning ? '⚠️ Business mobile needs topping up' : client.company_name === 'Unknown Client' ? `New SMS from Unknown ${from}` : `New SMS from ${client.company_name}`,
        message: creditWarning
          ? `Texts from the PSA will fail until the phone has credit. ${from} says: ${body.substring(0, 160)}${body.length > 160 ? "..." : ""}`
          : body.substring(0, 100) + (body.length > 100 ? "..." : "") + ticketNote,
        link: `/clients/${client.id}`,
        is_read: false,
      }).catch(() => {})
    )).catch(() => {});

    console.log(`[receiveSMS] SMS from ${from} logged to client ${client.id} (${client.company_name}).`);
  } catch (e) {
    console.warn("[receiveSMS] Failed to log SMS to client comms:", e.message);
  }
}

// The phone sometimes posts the same text two or three times within a second. Functions run in
// one long-lived process, so remember what was just handled and drop repeats.
const RECENT = new Map<string, number>();
const DUP_WINDOW_MS = 90_000;
function seenRecently(key: string): boolean {
  const now = Date.now();
  for (const [k, t] of RECENT) if (now - t > DUP_WINDOW_MS) RECENT.delete(k);
  if (RECENT.has(key)) return true;
  RECENT.set(key, now);
  return false;
}

// Network voicemail alerts arrive as a text from the caller's own number, e.g.
// "Voicemail message received 09:23 on 18th Nov. Duration 22 sec. Click or call 22203 to hear this message…"
const VOICEMAIL_ALERT = /^\s*voicemail message received/i;

async function logVoicemailAlert(base44, from: string, body: string, fromNormalized: string) {
  const duration = body.match(/duration\s+(\d+)\s*sec/i)?.[1];
  const listen = body.match(/call\s+(\d{3,6})\s+to hear/i)?.[1];
  const received = body.match(/received\s+(\d{1,2}:\d{2})/i)?.[1];
  const match = await findByPhone(base44, from);
  const matched = !!match;
  const client = match?.client || await getOrCreateUnknownClient(base44);
  const who = match ? match.name : from;

  let ticket = null;
  if (matched) {
    const ts = await base44.asServiceRole.entities.Ticket.filter({ client_id: client.id }).catch(() => []);
    const open = ts.filter((t) => !['Closed', 'Resolved', 'Cancelled', 'Complete', 'Completed'].includes(t.status));
    if (open.length === 1) ticket = open[0];
  }
  const summary = `Voicemail from ${who}${matched ? ` (${from})` : ''}${received ? ` at ${received}` : ''}${duration ? `, ${duration} sec` : ''}.`;
  const how = listen ? ` Call ${listen} from the business mobile to listen.` : ' Listen on the business mobile.';

  const log = await base44.asServiceRole.entities.ClientCommsLog.create({
    client_id: client.id, channel: 'Voicemail', direction: 'Inbound',
    subject: `Voicemail from ${who}`, body: summary + how + `\n\n${body}`,
    sent_at: new Date().toISOString(), contact_name: from,
    source: matched ? 'Auto - Phone' : 'Auto - Phone (unmatched)',
    related_entity_type: ticket ? 'Ticket' : 'None', ...(ticket ? { related_entity_id: ticket.id } : {}),
    ...(duration ? { call_duration: Number(duration) } : {}),
  });
  if (ticket) {
    await base44.asServiceRole.entities.TicketNote.create({
      ticket_id: ticket.id, note_type: 'voicemail', is_public: false, send_notification: 'none',
      author_name: `${from} (Voicemail)`, recipient_name: '', content: escapeHtml(summary + how), alert_log_id: log.id,
    }).catch(() => {});
  }
  const users = await base44.asServiceRole.entities.User.list().catch(() => []);
  await Promise.all(users.filter((u) => ['admin', 'manager', 'technician'].includes(u.role)).map((u) =>
    base44.asServiceRole.entities.Notification.create({
      user_email: u.email, type: 'voicemail', title: `Voicemail from ${who}`,
      message: (duration ? `${duration} sec.` : '') + how, link: ticket ? `/tickets/${ticket.id}` : `/clients/${client.id}`,
      ...(ticket ? { entity_type: 'Ticket', entity_id: ticket.id } : {}), is_read: false,
    }).catch(() => {}))).catch(() => {});
  console.log(`[receiveSMS] voicemail alert from ${from} logged to ${who}${ticket ? ` and ticket ${ticket.id}` : ''}.`);
}

Deno.serve(async (req) => {
  // Two senders post here:
  //  - Twilio (form-encoded From/Body), with ?secret=TWILIO_WEBHOOK_SECRET
  //  - SMS Gateway for Android on the business mobile (JSON {event, payload}), with
  //    ?secret=INBOUND_WEBHOOK_SECRET and/or a valid X-Signature (SMS_GATEWAY_SIGNING_KEY).
  const url = new URL(req.url);
  const raw = await req.text();
  const provided = url.searchParams.get('secret') || '';
  const secrets = [Deno.env.get('TWILIO_WEBHOOK_SECRET'), Deno.env.get('INBOUND_WEBHOOK_SECRET')].filter(Boolean);
  const signed = await verifyGatewaySignature(raw, req.headers.get('x-signature'), req.headers.get('x-timestamp'));
  if (!signed && !(provided && secrets.includes(provided))) {
    console.warn('[receiveSMS] rejected: missing or wrong secret/signature');
    return new Response("<Response></Response>", { status: 401, headers: { "Content-Type": "text/xml" } });
  }

  const base44 = createClientFromRequest(req);

  let from, body;

  const contentType = req.headers.get("content-type") || "";
  let json: any = null;
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const fd = new URLSearchParams(raw);
    from = fd.get("From");
    body = fd.get("Body");
  } else {
    try { json = JSON.parse(raw); } catch { json = {}; }
    from = json.From;
    body = json.Body;
  }

  // SMS Gateway for Android events
  if (json?.event) {
    const p = json.payload || {};
    if (json.event === 'sms:received') {
      from = p.sender || p.phoneNumber;
      body = p.message;
    } else if (['sms:sent', 'sms:delivered', 'sms:failed'].includes(json.event)) {
      await recordDeliveryStatus(base44, json.event, p);
      return Response.json({ ok: true });
    } else {
      return Response.json({ ok: true });   // ping, app started, etc.
    }
  }

  const twimlOk = new Response("<?xml version='1.0' encoding='UTF-8'?><Response></Response>", {
    headers: { "Content-Type": "text/xml" }
  });

  if (!from || !body) {
    return twimlOk;
  }

  // Normalise to bare digits without leading 0 or 44
  const normalizePhone = (p) => {
    if (!p) return "";
    let digits = String(p).replace(/\D/g, "");
    if (digits.startsWith("44") && digits.length >= 12) digits = digits.slice(2);
    if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
    return digits;
  };

  const fromNormalized = normalizePhone(from);
  console.log(`[receiveSMS] from=${from} normalized=${fromNormalized} body="${body}"`);

  if (seenRecently(`${fromNormalized}|${String(body).trim()}`)) {
    console.log(`[receiveSMS] repeat of a text from ${from} just handled — skipping.`);
    return twimlOk;
  }

  if (VOICEMAIL_ALERT.test(body)) {
    try { await logVoicemailAlert(base44, from, body, fromNormalized); }
    catch (e) { console.warn('[receiveSMS] voicemail alert failed:', (e as Error).message); }
    return twimlOk;
  }

  // ─── ROUTE 1: Ticket number found in SMS body ──────────────────────────
  const ticketNum = extractTicketNumber(body);
  if (ticketNum) {
    const tickets = await base44.asServiceRole.entities.Ticket.list();
    const ticket = tickets.find(t =>
      t.ticket_number && (
        t.ticket_number === ticketNum ||
        t.ticket_number.replace(/\D/g, '') === ticketNum.replace(/\D/g, '')
      )
    );

    if (ticket) {
      console.log(`[receiveSMS] Matched to ticket ${ticket.id} via ticket number ${ticketNum}`);

      // Dedup guard: check if we already received this exact message in the last 60 seconds
      const recentReceived = await base44.asServiceRole.entities.TicketNote.filter({
        ticket_id: ticket.id,
        send_status: "received",
      }, "-created_date", 5).catch(() => []);
      const isDuplicate = recentReceived.some(n => {
        const age = Date.now() - new Date(n.created_date).getTime();
        return n.content === body && n.recipient_address === from && age < 60000;
      });
      if (isDuplicate) {
        console.log(`[receiveSMS] Duplicate webhook detected for ${from} — skipping.`);
        return twimlOk;
      }

      // Create inbound SMS note on the matched ticket (escape HTML to prevent stored XSS)
      await base44.asServiceRole.entities.TicketNote.create({
        ticket_id: ticket.id,
        content: escapeHtml(body),
        note_type: "sms",
        is_public: true,
        author_name: `${from} (Customer Reply)`,
        recipient_name: from,
        recipient_address: from,
        send_status: "received",
      });

      // Check for APPROVED keyword
      const isApproval = body.trim().toUpperCase().includes("APPROVED");
      if (isApproval) {
        await base44.asServiceRole.entities.Ticket.update(ticket.id, {
          parts_approval_received: true,
        });
        console.log(`[receiveSMS] Ticket ${ticket.id} parts approved via SMS from ${from}`);
      }

      // Auto-log to ClientCommsLog
      try {
        const cid = ticket.client_id;
        if (cid) {
          await base44.asServiceRole.entities.ClientCommsLog.create({
            client_id: cid,
            channel: "SMS",
            direction: "Inbound",
            subject: isApproval ? `APPROVAL received via SMS from ${from}` : `Inbound SMS from ${from}`,
            body: body,
            sent_at: new Date().toISOString(),
            related_entity_type: "Ticket",
            related_entity_id: ticket.id,
            contact_name: from,
            source: "Auto - SMS",
          });
        }
      } catch (e) {
        console.warn("[receiveSMS] Failed to log inbound SMS comms:", e.message);
      }

      // Create notifications for all users
      try {
        const users = await base44.asServiceRole.entities.User.list();
        const ticketInfo = ticket.ticket_number ? `#${ticket.ticket_number}` : "";
        const title = isApproval
          ? `✅ Parts APPROVED ${ticketInfo} from ${from}`
          : `New SMS ${ticketInfo} from ${from}`;
        const message = body.substring(0, 100) + (body.length > 100 ? "..." : "");

        // Race-condition guard: if a notification with this exact title was
        // created in the last 30s (concurrent Twilio webhook retries), skip
        const recentNotif = await base44.asServiceRole.entities.Notification.filter({
          type: "inbound_sms",
          title,
        }, '-created_date', 1).catch(() => []);
        if (recentNotif.length > 0) {
          const age = Date.now() - new Date(recentNotif[0].created_date).getTime();
          if (age < 30000) {
            console.log(`[receiveSMS] Recent notification "${title}" already exists (${age}ms old) — skipping.`);
            // Still update the existing one to re-alert (un-acknowledge)
            await base44.asServiceRole.entities.Notification.updateMany(
              { type: "inbound_sms", title },
              { $set: { message, is_read: false, acknowledged_by: null } }
            ).catch(() => {});
            console.log(`[receiveSMS] Inbound SMS from ${from} logged on ticket ${ticket.id}${isApproval ? " — APPROVED" : ""}`);
            return twimlOk;
          }
        }

        await Promise.all(users.map(async u => {
          const existing = await base44.asServiceRole.entities.Notification.filter({
            user_email: u.email,
            type: "inbound_sms",
            link: `/tickets/${ticket.id}`,
          }, '-created_date', 1).catch(() => []);

          if (existing.length > 0) {
            return base44.asServiceRole.entities.Notification.update(existing[0].id, {
              title, message, is_read: false, acknowledged_by: null,
            }).catch(() => {});
          }

          return base44.asServiceRole.entities.Notification.create({
            user_email: u.email,
            type: "inbound_sms",
            title,
            message,
            link: `/tickets/${ticket.id}`,
            is_read: false,
          }).catch(() => {});
        })).catch(() => {});
      } catch (e) {
        console.warn("[receiveSMS] Failed to create notifications:", e.message);
      }

      console.log(`[receiveSMS] Inbound SMS from ${from} logged on ticket ${ticket.id}${isApproval ? " — APPROVED" : ""}`);
      return twimlOk;
    }
  }

  // ─── ROUTE 2: No ticket number → log to client comms (not last ticket) ──
  console.log(`[receiveSMS] No ticket number found in SMS from ${from} — logging to client comms.`);
  await logSMSToClientComms(base44, from, body, fromNormalized);
  return twimlOk;
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { Resend } from 'npm:resend@4.0.0';
import { companyFor } from '../../shared/company.ts';
import { portalSecurityReport } from '../../shared/portalSecurity.ts';
import { invoiceCardLink, squareConfigured } from '../../shared/square.ts';

const resend = new Resend(Deno.env.get('RESEND_API_KEY'));
const FROM_EMAIL = Deno.env.get('RESEND_FROM_EMAIL');

function generateTempPin() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

// In-memory rate limiter for PIN brute-force protection
const pinAttempts = new Map<string, { count: number; lockedUntil: number }>();
const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

function checkPinRateLimit(key: string): { allowed: boolean; locked: boolean } {
  const entry = pinAttempts.get(key);
  const now = Date.now();
  if (entry && entry.lockedUntil > now) {
    return { allowed: false, locked: true };
  }
  return { allowed: true, locked: false };
}

function recordPinFailure(key: string) {
  const now = Date.now();
  const entry = pinAttempts.get(key) || { count: 0, lockedUntil: 0 };
  if (entry.lockedUntil <= now) entry.count = 0;
  entry.count++;
  if (entry.count >= MAX_PIN_ATTEMPTS) {
    entry.lockedUntil = now + LOCKOUT_MS;
  }
  pinAttempts.set(key, entry);
}

function clearPinFailures(key: string) {
  pinAttempts.delete(key);
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const body = await req.json().catch(() => ({}));
  const { action, pin, email, new_pin, reset_token } = body;

  try {
    // ── Check if account exists and has PIN set (used on QR scan / first visit) ─
    if (action === 'check_account') {
      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      // Always return the same shape to prevent account enumeration
      if (!clients || clients.length === 0) {
        return Response.json({ exists: true, has_pin: false });
      }
      const client = clients[0];
      const cf = client.custom_fields || {};
      const hasPin = !!(cf.portal_pin);
      // If no PIN set, auto-send a setup PIN so they can get in
      if (!hasPin) {
        const tempPin = generateTempPin();
        const expiry = Date.now() + 60 * 60 * 1000; // 1 hour for setup
        await base44.asServiceRole.entities.Client.update(client.id, {
          custom_fields: { ...cf, portal_temp_pin: tempPin, portal_temp_pin_expiry: String(expiry) },
        });
        await resend.emails.send({
        headers: { 'X-PSA-Urgent': '1' }, // sign-in codes and links: never delayed
          from: FROM_EMAIL,
          to: email,
          subject: 'Set up your Client Portal access',
          html: `
            <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#0f172a;color:#e2e8f0;border-radius:12px;">
              <h2 style="color:#3b82f6;margin-bottom:8px;">Welcome to your Client Portal</h2>
              <p style="color:#94a3b8;">Hi ${client.company_name},</p>
              <p>Your Client Portal account is ready. Use the temporary PIN below to log in and set up your own 4-digit PIN.</p>
              <div style="text-align:center;margin:28px 0;">
                <div style="display:inline-block;background:#1e3a5f;border:2px solid #3b82f6;border-radius:12px;padding:16px 32px;">
                  <p style="margin:0;font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:1px;">Setup PIN</p>
                  <p style="margin:8px 0 0;font-size:36px;font-weight:bold;color:#3b82f6;letter-spacing:8px;">${tempPin}</p>
                </div>
              </div>
              <p style="color:#94a3b8;font-size:13px;">This PIN expires in <strong style="color:#e2e8f0;">1 hour</strong>.</p>
            </div>`,
        });
      }
      return Response.json({ exists: true, has_pin: hasPin });
    }

    // ── Verify PIN ────────────────────────────────────────────────────────────
    if (action === 'verify_pin') {
      const rateKey = `pin:${email}`;
      const rl = checkPinRateLimit(rateKey);
      if (!rl.allowed) {
        return Response.json({ success: false, error: 'Too many failed attempts. Please try again in 15 minutes.' }, { status: 429 });
      }

      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      if (!clients || clients.length === 0) {
        return Response.json({ success: false, error: 'No client account found for this email.' });
      }
      const client = clients[0];
      const cf = client.custom_fields || {};

      // Accept temp PIN if within expiry
      const now = Date.now();
      const tempPin = cf.portal_temp_pin;
      const tempExpiry = cf.portal_temp_pin_expiry;
      if (tempPin && tempExpiry && now < Number(tempExpiry) && String(tempPin).trim() === String(pin).trim()) {
        clearPinFailures(rateKey);
        return Response.json({ success: true, client_id: client.id, client_name: client.company_name, must_change_pin: true });
      }

      const storedPin = cf.portal_pin;
      if (!storedPin) {
        return Response.json({ success: false, error: 'No portal PIN set. Please check your email for a setup PIN.' });
      }
      if (String(storedPin).trim() !== String(pin).trim()) {
        recordPinFailure(rateKey);
        return Response.json({ success: false, error: 'Incorrect PIN. Please try again.' });
      }
      clearPinFailures(rateKey);
      return Response.json({ success: true, client_id: client.id, client_name: client.company_name });
    }

    // ── Request PIN reset (sends temp PIN by email) ────────────────────────────
    if (action === 'request_pin_reset') {
      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      if (!clients || clients.length === 0) {
        // Don't reveal if account exists — return generic success
        return Response.json({ success: true });
      }
      const client = clients[0];
      const tempPin = generateTempPin();
      const expiry = Date.now() + 15 * 60 * 1000; // 15 min

      await base44.asServiceRole.entities.Client.update(client.id, {
        custom_fields: {
          ...(client.custom_fields || {}),
          portal_temp_pin: tempPin,
          portal_temp_pin_expiry: String(expiry),
        },
      });

      await resend.emails.send({
        headers: { 'X-PSA-Urgent': '1' }, // sign-in codes and links: never delayed
        from: FROM_EMAIL,
        to: email,
        subject: 'Your Client Portal PIN Reset',
        html: `
          <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#0f172a;color:#e2e8f0;border-radius:12px;">
            <h2 style="color:#3b82f6;margin-bottom:8px;">Client Portal PIN Reset</h2>
            <p style="color:#94a3b8;">Hi ${client.company_name},</p>
            <p>A PIN reset was requested for your Client Portal account. Use the temporary PIN below to log in, then set a new PIN when prompted.</p>
            <div style="text-align:center;margin:28px 0;">
              <div style="display:inline-block;background:#1e3a5f;border:2px solid #3b82f6;border-radius:12px;padding:16px 32px;">
                <p style="margin:0;font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:1px;">Temporary PIN</p>
                <p style="margin:8px 0 0;font-size:36px;font-weight:bold;color:#3b82f6;letter-spacing:8px;">${tempPin}</p>
              </div>
            </div>
            <p style="color:#94a3b8;font-size:13px;">This PIN expires in <strong style="color:#e2e8f0;">15 minutes</strong>. If you did not request a reset, you can safely ignore this email.</p>
          </div>`,
      });

      return Response.json({ success: true });
    }

    // ── Set new PIN after temp PIN login ──────────────────────────────────────
    if (action === 'set_new_pin') {
      const { client_id, current_pin } = body;
      if (!client_id || !email) return Response.json({ error: 'Missing client_id or email' }, { status: 400 });

      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      const client = clients.find(c => c.id === client_id);
      if (!client) return Response.json({ error: 'Forbidden' }, { status: 403 });

      // Verify prior authentication: the caller must prove they know the
      // temp PIN (from setup/reset email) or the current stored PIN.
      const cf = client.custom_fields || {};
      const now = Date.now();
      const tempPin = cf.portal_temp_pin;
      const tempExpiry = cf.portal_temp_pin_expiry;
      const storedPin = cf.portal_pin;

      const tempPinValid = tempPin && tempExpiry && now < Number(tempExpiry) &&
        String(tempPin).trim() === String(current_pin || '').trim();
      const storedPinValid = storedPin &&
        String(storedPin).trim() === String(current_pin || '').trim();

      if (!tempPinValid && !storedPinValid) {
        return Response.json({ success: false, error: 'PIN verification required. Please enter your current PIN or temp PIN.' }, { status: 403 });
      }

      if (!new_pin || String(new_pin).length !== 4 || !/^\d{4}$/.test(new_pin)) {
        return Response.json({ success: false, error: 'PIN must be exactly 4 digits.' });
      }

      await base44.asServiceRole.entities.Client.update(client.id, {
        custom_fields: {
          ...cf,
          portal_pin: new_pin,
          portal_temp_pin: null,
          portal_temp_pin_expiry: null,
        },
      });

      return Response.json({ success: true });
    }

    // ── Get portal data ────────────────────────────────────────────────────────
    if (action === 'get_portal_data') {
      const { client_id } = body;
      if (!client_id || !email) return Response.json({ error: 'Missing client_id or email' }, { status: 400 });

      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      const client = clients.find(c => c.id === client_id);
      if (!client) return Response.json({ error: 'Forbidden' }, { status: 403 });

      const [invoices, tickets, assets, quotes] = await Promise.all([
        base44.asServiceRole.entities.Invoice.filter({ client_id }),
        base44.asServiceRole.entities.Ticket.filter({ client_id }),
        base44.asServiceRole.entities.Asset.filter({ client_id }),
        base44.asServiceRole.entities.Quote.filter({ client_id }),
      ]);

      return Response.json({
        success: true,
        invoices: invoices.filter(i => i.status !== 'Draft'),
        tickets,
        assets,
        quotes: quotes.filter(q => q.status !== 'Draft'),
        client,
        card_payments: squareConfigured(),
      });
    }

    // ── Pay an invoice by card (Square checkout page) ──────────────────────────
    if (action === 'invoice_pay_link') {
      const { client_id, invoice_id } = body;
      if (!client_id || !email || !invoice_id) return Response.json({ error: 'Missing params' }, { status: 400 });
      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      const client = clients.find(c => c.id === client_id);
      if (!client) return Response.json({ error: 'Forbidden' }, { status: 403 });
      const [inv] = await base44.asServiceRole.entities.Invoice.filter({ id: invoice_id });
      if (!inv || inv.client_id !== client.id) return Response.json({ error: 'Invoice not found' }, { status: 404 });
      if (!squareConfigured()) return Response.json({ error: 'Card payments are not available yet. Please contact us to pay.' }, { status: 503 });
      try {
        const cp = await invoiceCardLink(base44.asServiceRole.entities, inv, { by: email, source: 'portal', email });
        return Response.json({ success: true, url: cp.url });
      } catch (e) { return Response.json({ error: (e as Error).message }, { status: 400 }); }
    }

    // ── Security tab: ThreatDown, last 30 days ─────────────────────────────────
    if (action === 'security_report') {
      const { client_id } = body;
      if (!client_id || !email) return Response.json({ error: 'Missing client_id or email' }, { status: 400 });
      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      const client = clients.find(c => c.id === client_id);
      if (!client) return Response.json({ error: 'Forbidden' }, { status: 403 });
      try { return Response.json({ success: true, data: await portalSecurityReport(client) }); }
      catch (e) { console.error('[clientPortalAuth] security_report:', (e as Error).message); return Response.json({ error: 'The security report is not available right now. Please try again later.' }, { status: 502 }); }
    }

    // ── Update client details ──────────────────────────────────────────────────
    if (action === 'update_client') {
      const { client_id, updates } = body;
      if (!client_id || !email) return Response.json({ error: 'Missing params' }, { status: 400 });
      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      const client = clients.find(c => c.id === client_id);
      if (!client) return Response.json({ error: 'Forbidden' }, { status: 403 });
      // Only allow safe fields
      const allowed = ['company_name','first_name','last_name','phone','mobile','home_phone','address_line1','address_line2','city','county','postcode'];
      const safe = {};
      allowed.forEach(k => { if (updates[k] !== undefined) safe[k] = updates[k]; });
      const updated = await base44.asServiceRole.entities.Client.update(client_id, safe);
      return Response.json({ success: true, client: updated });
    }

    // ── Add contact ────────────────────────────────────────────────────────────
    if (action === 'add_contact') {
      const { client_id, contact } = body;
      if (!client_id || !email) return Response.json({ error: 'Missing params' }, { status: 400 });
      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      const client = clients.find(c => c.id === client_id);
      if (!client) return Response.json({ error: 'Forbidden' }, { status: 403 });
      const newContact = await base44.asServiceRole.entities.ClientContact.create({ ...contact, client_id });
      return Response.json({ success: true, contact: newContact });
    }

    // ── Get ticket notes (public only) ─────────────────────────────────────────
    if (action === 'get_ticket_notes') {
      const { client_id, ticket_id } = body;
      if (!client_id || !email) return Response.json({ error: 'Missing params' }, { status: 400 });
      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      const client = clients.find(c => c.id === client_id);
      if (!client) return Response.json({ error: 'Forbidden' }, { status: 403 });
      const tickets = await base44.asServiceRole.entities.Ticket.filter({ client_id, id: ticket_id });
      if (!tickets.length) return Response.json({ error: 'Forbidden' }, { status: 403 });
      const notes = await base44.asServiceRole.entities.TicketNote.filter({ ticket_id });
      const publicNotes = notes.filter(n => n.is_public || n.note_type === 'public');
      return Response.json({ success: true, notes: publicNotes });
    }

    // ── Get contacts ────────────────────────────────────────────────────────────
    if (action === 'get_contacts') {
      const { client_id } = body;
      if (!client_id || !email) return Response.json({ error: 'Missing params' }, { status: 400 });
      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      const client = clients.find(c => c.id === client_id);
      if (!client) return Response.json({ error: 'Forbidden' }, { status: 403 });
      const contacts = await base44.asServiceRole.entities.ClientContact.filter({ client_id });
      return Response.json({ success: true, contacts });
    }

    // ── Request account deletion (sends confirmation email) ────────────────────
    if (action === 'request_deletion') {
      const { client_id } = body;
      if (!client_id || !email) return Response.json({ error: 'Missing params' }, { status: 400 });
      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      const client = clients.find(c => c.id === client_id);
      if (!client) return Response.json({ error: 'Forbidden' }, { status: 403 });

      const token = Math.random().toString(36).slice(2) + Date.now().toString(36);
      const expiry = Date.now() + 24 * 60 * 60 * 1000; // 24 hours
      await base44.asServiceRole.entities.Client.update(client_id, {
        custom_fields: { ...(client.custom_fields || {}), deletion_token: token, deletion_token_expiry: String(expiry) }
      });

      const origin = req.headers.get('origin') || req.headers.get('referer') || '';
      const baseUrl = origin ? origin.replace(/\/$/, '').split('/').slice(0, 3).join('/') : (Deno.env.get('PUBLIC_APP_URL') || Deno.env.get('APP_URL') || '').replace(/\/$/, '');

      await resend.emails.send({
        headers: { 'X-PSA-Urgent': '1' }, // sign-in codes and links: never delayed
        from: FROM_EMAIL,
        to: email,
        subject: 'Confirm Account & Data Deletion Request',
        html: `
          <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0f172a;color:#e2e8f0;border-radius:12px;">
            <h2 style="color:#ef4444;margin-bottom:8px;">⚠️ Account Deletion Request</h2>
            <p style="color:#94a3b8;">Hi ${client.company_name},</p>
            <p>We received a request to permanently delete your account and all associated data from our system.</p>
            <div style="background:#1e293b;border:1px solid #ef4444;border-radius:8px;padding:16px;margin:20px 0;">
              <p style="color:#fca5a5;font-weight:bold;margin:0 0 8px;">⚠️ Important — Please Read Before Confirming</p>
              <p style="color:#94a3b8;font-size:13px;margin:0;">Deleting your account means we will no longer have your repair history, invoices, warranty records, or any previous service information. This will make it significantly harder for us to process future repairs or provide support. This action cannot be undone.</p>
            </div>
            <p style="color:#94a3b8;">If you still wish to proceed, please contact us directly at <a href="mailto:${(await companyFor(base44)).company_support_email}" style="color:#3b82f6;">${(await companyFor(base44)).company_support_email}</a> referencing your deletion request, or reply to this email.</p>
            <p style="color:#94a3b8;font-size:12px;margin-top:20px;">If you did not request this, you can safely ignore this email. No data has been deleted.</p>
          </div>`,
      });

      // Also notify staff
      const staffEmail = Deno.env.get('RESEND_FROM_EMAIL');
      if (staffEmail) {
        await resend.emails.send({
        headers: { 'X-PSA-Urgent': '1' }, // sign-in codes and links: never delayed
          from: FROM_EMAIL,
          to: staffEmail,
          subject: `Portal Deletion Request: ${client.company_name}`,
          html: `<p>Client <strong>${client.company_name}</strong> (${email}) has requested account deletion via the client portal. Please contact them to confirm and process if appropriate.</p>`,
        }).catch(() => {});
      }

      return Response.json({ success: true });
    }

    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('[clientPortalAuth]', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { Resend } from 'npm:resend@4.0.0';

const resend = new Resend(Deno.env.get('RESEND_API_KEY'));
const FROM_EMAIL = Deno.env.get('RESEND_FROM_EMAIL') || 'noreply@clickitgroup.co.uk';

function generateTempPin() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const body = await req.json().catch(() => ({}));
  const { action, pin, email, new_pin, reset_token } = body;

  try {
    // ── Check if account exists and has PIN set (used on QR scan / first visit) ─
    if (action === 'check_account') {
      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      if (!clients || clients.length === 0) {
        return Response.json({ exists: false });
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
              <p style="color:#64748b;font-size:11px;margin-top:24px;border-top:1px solid #1e293b;padding-top:16px;">ClickIT Group Ltd · support@clickitgroup.co.uk</p>
            </div>`,
        });
      }
      return Response.json({ exists: true, has_pin: hasPin });
    }

    // ── Verify PIN ────────────────────────────────────────────────────────────
    if (action === 'verify_pin') {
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
        // Temp PIN accepted — signal frontend to prompt for new PIN
        return Response.json({ success: true, client_id: client.id, client_name: client.company_name, must_change_pin: true });
      }

      const storedPin = cf.portal_pin;
      if (!storedPin) {
        return Response.json({ success: false, error: 'No portal PIN set. Please check your email for a setup PIN.' });
      }
      if (String(storedPin).trim() !== String(pin).trim()) {
        return Response.json({ success: false, error: 'Incorrect PIN. Please try again.' });
      }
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
            <p style="color:#64748b;font-size:11px;margin-top:24px;border-top:1px solid #1e293b;padding-top:16px;">ClickIT Group Ltd · support@clickitgroup.co.uk</p>
          </div>`,
      });

      return Response.json({ success: true });
    }

    // ── Set new PIN after temp PIN login ──────────────────────────────────────
    if (action === 'set_new_pin') {
      const { client_id } = body;
      if (!client_id || !email) return Response.json({ error: 'Missing client_id or email' }, { status: 400 });

      const clients = await base44.asServiceRole.entities.Client.filter({ email });
      const client = clients.find(c => c.id === client_id);
      if (!client) return Response.json({ error: 'Forbidden' }, { status: 403 });

      if (!new_pin || String(new_pin).length !== 4 || !/^\d{4}$/.test(new_pin)) {
        return Response.json({ success: false, error: 'PIN must be exactly 4 digits.' });
      }

      const cf = client.custom_fields || {};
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
      });
    }

    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('[clientPortalAuth]', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});
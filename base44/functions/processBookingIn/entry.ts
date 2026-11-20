import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { secrets } from 'base44:runtime';

const enc = new TextEncoder();

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function bytesToB64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

// Encrypt a plaintext value with the vault AES-GCM key before storing.
async function encryptForVault(plaintext) {
  if (!plaintext) return '';
  const keyHex = secrets.get('VAULT_ENCRYPTION_KEY');
  if (!keyHex || keyHex.length !== 64) throw new Error('VAULT_ENCRYPTION_KEY not configured');
  const key = await crypto.subtle.importKey('raw', hexToBytes(keyHex), { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext));
  const combined = new Uint8Array(12 + cipher.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(cipher), 12);
  return bytesToB64(combined);
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { booking_id } = await req.json();
    if (!booking_id) return Response.json({ error: 'Missing booking_id' }, { status: 400 });

    const booking = await base44.asServiceRole.entities.BookingIn.get(booking_id);
    if (!booking) return Response.json({ error: 'Booking not found' }, { status: 404 });
    if (booking.status === 'processed') return Response.json({ error: 'Already processed' }, { status: 400 });

    // 1. Handle client
    let client_id = booking.client_id;
    if (!client_id) {
      const nameParts = (booking.customer_name || 'Unknown').trim().split(' ');
      const newClient = await base44.asServiceRole.entities.Client.create({
        company_name: booking.customer_name || 'Unknown',
        first_name: nameParts[0] || '',
        last_name: nameParts.slice(1).join(' ') || '',
        phone: booking.customer_phone || '',
        mobile: booking.customer_mobile || booking.customer_phone || '',
        email: booking.customer_email || '',
        address_line1: booking.customer_address || '',
        client_type: 'Retail',
        status: 'Active',
        is_walk_in: true,
      });
      client_id = newClient.id;
    }

    // 2. Get next ticket number from settings counter
    let ticket_number = `TK-${Date.now()}`;
    try {
      // Read prefix from settings
      const prefixSettings = await base44.asServiceRole.entities.AppSetting.filter({ key: 'ticket_number_prefix' });
      const prefix = prefixSettings[0]?.value || '';

      const counterSettings = await base44.asServiceRole.entities.AppSetting.filter({ key: 'ticket_counter' });
      if (counterSettings.length > 0) {
        const currentNum = parseInt(counterSettings[0].value) || 24000;
        const nextNum = currentNum + 1;
        await base44.asServiceRole.entities.AppSetting.update(counterSettings[0].id, { value: String(nextNum) });
        ticket_number = prefix ? `${prefix}${nextNum}` : String(nextNum);
      } else {
        // Bootstrap counter
        const tickets = await base44.asServiceRole.entities.Ticket.list('-created_date', 500);
        const numbers = tickets
          .map(t => { const m = t.ticket_number?.match(/\d+$/); return m ? parseInt(m[0]) : 0; })
          .filter(n => n > 0);
        const maxExisting = numbers.length > 0 ? Math.max(...numbers) : 0;
        const currentNum = Math.max(maxExisting, 24000);
        await base44.asServiceRole.entities.AppSetting.create({ key: 'ticket_counter', value: String(currentNum + 1), category: 'ticketing' });
        ticket_number = prefix ? `${prefix}${currentNum + 1}` : String(currentNum + 1);
      }
    } catch (_e) { /* fallback to timestamp */ }

    // 3. Create ticket
    const deviceName = booking.asset_name || 'Device';
    const problemSummary = (booking.problem_description || '').slice(0, 80);
    const title = `${deviceName} - ${problemSummary}${problemSummary.length >= 80 ? '...' : ''}` || `Workshop Repair - ${deviceName}`;

    // Build initial parts array — add priority uplift if Urgent
    const initialParts = [];
    const priorityCharge = parseFloat(booking.priority_extra_charge) || 0;
    if (booking.priority === 'Urgent' && priorityCharge > 0) {
      initialParts.push({
        name: 'Priority Job Uplift',
        description: `Urgent priority surcharge agreed by customer`,
        qty: 1,
        unit_price: priorityCharge,
        vat_rate: 20,
        type: 'Service',
      });
    }

    const ticket = await base44.asServiceRole.entities.Ticket.create({
      ticket_number,
      title,
      description: booking.problem_description || '',
      ticket_type: 'Workshop Repair',
      status: 'Booked In',
      priority: booking.priority || 'Normal',
      client_id,
      booking_in_id: booking.id,
      booking_ref: booking.booking_ref,
      intake_signed: true,
      install_essentials: booking.install_essentials !== false,
      parts: initialParts,
      custom_fields: {
        accessories: { accessories: booking.accessories || [], bag: '', notes: '' },
        damage_items: booking.damage_items || [],
        damage_notes: booking.damage_notes || '',
        booking_priority_extra: priorityCharge,
        damage_photos: booking.damage_photos || [],
        description_locked: true,
      },
    });

    // 4. Handle asset
    let asset_id = booking.asset_id;
    if (!asset_id && booking.asset_name) {
      const damageNotes = [
        booking.damage_notes,
        booking.damage_items?.length ? `Damage: ${booking.damage_items.join(', ')}` : '',
      ].filter(Boolean).join('\n');

      const asset = await base44.asServiceRole.entities.Asset.create({
        name: booking.asset_name,
        asset_type: booking.asset_type || 'Other',
        manufacturer: booking.asset_make || '',
        model: booking.asset_model || '',
        serial_number: booking.asset_serial || '',
        client_id,
        status: booking.asset_condition || 'Unknown',
        notes: damageNotes,
      });
      asset_id = asset.id;
    }

    if (asset_id) {
      await base44.asServiceRole.entities.Ticket.update(ticket.id, { asset_id });
    }

    // 5. Save device password to vault if provided
    if (booking.device_password && client_id) {
      await base44.asServiceRole.entities.SecureCredential.create({
        client_id,
        ticket_id: ticket.id,
        asset_id: asset_id || undefined,
        name: `Device Password - ${booking.asset_name || 'Device'} (${booking.booking_ref || ''})`,
        credential_type: 'Login',
        username: '',
        encrypted_password: await encryptForVault(booking.device_password),
        notes: `Auto-saved from booking ${booking.booking_ref || booking.id}`,
      });
    }

    // 6. Create IntakeForm record from booking data (customer already signed in booking app)
    const deviceDescription = [
      booking.asset_make || '',
      booking.asset_model || '',
      booking.asset_type || '',
    ].filter(Boolean).join(' ').trim() || booking.asset_name || '';

    await base44.asServiceRole.entities.IntakeForm.create({
      ticket_id: ticket.id,
      client_id,
      asset_id: asset_id || '',
      customer_name: booking.customer_name || '',
      customer_signature: booking.tc_signature || '',
      signed_at: booking.tc_accepted_at || new Date().toISOString(),
      device_description: deviceDescription || '',
      reported_issue: booking.problem_description || '',
      accessories: { accessories: booking.accessories || [], bag: '', notes: '' },
      terms_accepted: booking.tc_accepted || true,
      staff_name: 'Booking App',
    });

    // 7. Lock booking
    await base44.asServiceRole.entities.BookingIn.update(booking.id, {
      status: 'processed',
      ticket_id: ticket.id,
      created_asset_id: asset_id || null,
      client_id,
      processed_at: new Date().toISOString(),
    });

    return Response.json({
      success: true,
      ticket_id: ticket.id,
      ticket_number,
      client_id,
      asset_id: asset_id || null,
      booking_ref: booking.booking_ref,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
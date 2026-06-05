import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const DEFAULTS = {
  damage_types: ['Screen Cracked', 'Battery Dead', 'No Power', 'Overheating', 'Liquid Damage',
    'Physical Damage', 'Virus/Malware', "Won't Boot", 'Data Loss', 'Keyboard Fault',
    'Charging Issue', 'Speaker Fault', 'Camera Fault', 'Touchpad Fault', 'Slow Performance'],
  accessories_list: ['Charger', 'Mouse', 'Laptop Bag', 'Plastic Bag', 'Case / Cover', 'Keyboard', 'Power Cable', 'USB Dongle'],
  transcription_enabled: true,
  urgent_extra_charge: 30,
  high_extra_charge: 0,
  receipt_code_type: 'qr',
  tc_text: `TERMS & CONDITIONS OF REPAIR

1. ACCEPTANCE: By submitting this booking, you agree to these terms and conditions.

2. ESTIMATES: All estimates are non-binding. If the repair cost exceeds the estimate, you will be contacted before work proceeds.

3. DATA: We take no responsibility for loss of data. Please ensure you have backed up your data before leaving your device with us.

4. COLLECTION: Devices left uncollected for 60 days may be subject to a storage charge or disposal.

5. LIABILITY: Our liability is limited to the repair cost paid. We are not liable for any consequential or indirect loss.

6. PAYMENT: Payment is due on collection. We accept cash and card payments.

7. WARRANTY: All repairs carry a 30-day warranty against the same fault returning.

8. PERSONAL DATA: Your personal data will be processed in accordance with our Privacy Policy.`,
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const appSettings = await base44.asServiceRole.entities.AppSetting.filter({ category: 'booking_in' });

    const result = { ...DEFAULTS };
    appSettings.forEach(s => {
      try { result[s.key] = JSON.parse(s.value); } catch { result[s.key] = s.value; }
    });

    return Response.json({ settings: result });
  } catch (error) {
    return Response.json({ settings: DEFAULTS });
  }
});
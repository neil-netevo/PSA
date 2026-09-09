import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'manager', 'technician'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { booking_id, data } = await req.json();

    // If tc_signature is a raw base64 data URL, upload it and replace with a file URL
    let saveData = { ...data };
    if (saveData.tc_signature && saveData.tc_signature.startsWith('data:')) {
      try {
        const base64Data = saveData.tc_signature.split(',')[1];
        const mimeType = saveData.tc_signature.split(';')[0].split(':')[1] || 'image/png';
        const binaryStr = atob(base64Data);
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
        const blob = new Blob([bytes], { type: mimeType });
        const formData = new FormData();
        formData.append('file', blob, 'signature.png');
        const uploadResult = await base44.asServiceRole.integrations.Core.UploadFile({ file: blob });
        saveData.tc_signature = uploadResult.file_url;
      } catch (_) {
        // If upload fails, strip the signature rather than crash
        saveData.tc_signature = null;
      }
    }

    if (booking_id) {
      const updated = await base44.asServiceRole.entities.BookingIn.update(booking_id, saveData);
      return Response.json({ booking: updated });
    } else {
      const now = new Date();
      const dateStr = now.getFullYear().toString().slice(-2) +
        String(now.getMonth() + 1).padStart(2, '0');
      const randomPart = Math.random().toString(36).slice(2, 7).toUpperCase();
      const booking_ref = `BI-${dateStr}-${randomPart}`;

      const created = await base44.asServiceRole.entities.BookingIn.create({
        ...saveData,
        booking_ref,
        status: 'pending_approval',
      });
      return Response.json({ booking: created, booking_ref });
    }
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
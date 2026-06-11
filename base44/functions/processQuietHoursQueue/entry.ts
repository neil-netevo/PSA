import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  // Allow both scheduled (service role) and admin-triggered invocations
  let user = null;
  try { user = await base44.auth.me(); } catch {}
  if (user && user.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const now = new Date();

  // Fetch all pending scheduled messages whose send_after time has passed
  const pending = await base44.asServiceRole.entities.ScheduledMessage.list('-send_after', 200);
  const due = pending.filter(m => m.status === 'pending' && new Date(m.send_after) <= now);

  if (due.length === 0) {
    return Response.json({ success: true, processed: 0 });
  }

  let processed = 0;
  let failed = 0;

  for (const msg of due) {
    try {
      let result;
      if (msg.channel === 'email') {
        result = await base44.asServiceRole.functions.invoke('sendTicketEmail', {
          ...msg.payload,
          _skip_quiet_hours: true
        });
      } else if (msg.channel === 'sms') {
        result = await base44.asServiceRole.functions.invoke('sendTicketSMS', {
          ...msg.payload,
          _skip_quiet_hours: true
        });
      }

      await base44.asServiceRole.entities.ScheduledMessage.update(msg.id, {
        status: 'sent',
        sent_at: new Date().toISOString()
      });
      processed++;
    } catch (e) {
      await base44.asServiceRole.entities.ScheduledMessage.update(msg.id, {
        status: 'failed',
        error: e.message
      });
      failed++;
    }
  }

  return Response.json({ success: true, processed, failed });
});
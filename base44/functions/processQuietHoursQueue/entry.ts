import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let user = null;
  try { user = await base44.auth.me(); } catch {}
  if (user && user.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const now = new Date();

  const pending = await base44.asServiceRole.entities.ScheduledMessage.list('-send_after', 200);
  const due = pending.filter(m => m.status === 'pending' && new Date(m.send_after) <= now);

  if (due.length === 0) {
    return Response.json({ success: true, processed: 0 });
  }

  let processed = 0;
  let failed = 0;

  for (const msg of due) {
    try {
      const targetFn = msg.payload?._target_function || (msg.channel === 'email' ? 'sendTicketEmail' : 'sendTicketSMS');
      const { _target_function, ...sendPayload } = msg.payload;
      const res = await base44.asServiceRole.functions.invoke(targetFn, { ...sendPayload, _skip_quiet_hours: true });
      // The send functions report some failures (e.g. SMS gateway down) as success: false.
      if (res?.data?.success === false) throw new Error(res.data.error || 'Send failed');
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
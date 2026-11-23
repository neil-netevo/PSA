import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let user = null;
  try { user = await base44.auth.me(); } catch {}
  if (user && user.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const now = new Date();

  // Oldest first, and only what's due: scheduled campaigns can put many future rows on the queue.
  const due = await base44.asServiceRole.entities.ScheduledMessage.filter(
    { status: 'pending', send_after: { $lte: now.toISOString() } }, 'send_after', 100);

  if (due.length === 0) {
    return Response.json({ success: true, processed: 0 });
  }

  let processed = 0;
  let failed = 0;

  // Runs every 5 minutes: stop starting new sends after 4, so runs don't overlap.
  const started = Date.now();
  for (const msg of due) {
    if (Date.now() - started > 4 * 60_000) break;
    // Claim it first, so a second run can't send the same message.
    const [fresh] = await base44.asServiceRole.entities.ScheduledMessage.filter({ id: msg.id });
    if (fresh?.status !== 'pending') continue;
    await base44.asServiceRole.entities.ScheduledMessage.update(msg.id, { status: 'sending' });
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
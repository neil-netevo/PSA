import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// Unlocks ClickIT records for the signed-in person for 15 minutes once they type their own PSA
// password (checked through the normal login, so its lockout applies). Logged in the audit log.
//   status → { unlocked_until, cutover }    unlock { password }    lock
const STAFF = ['admin', 'manager', 'technician', 'billing', 'sales'];

Deno.serve(async (req) => {
  try {
    // Provided by the PSA server (server/lib/clickitLock.ts); functions run in the same process.
    const L = (globalThis as any).__clickitLock;
    if (!L) return Response.json({ error: 'ClickIT lock not available on this server' }, { status: 503 });
    const { relock, unlockFor, unlockedUntil, cutoverDate, UNLOCK_MINUTES } = L;
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const until = (t: number) => (t ? new Date(t).toISOString() : null);

    if (body.action === 'lock') {
      relock(user.id);
      return Response.json({ unlocked_until: null });
    }
    if (body.action === 'unlock') {
      if (!STAFF.includes(user.role)) return Response.json({ error: 'Staff only' }, { status: 403 });
      if (!body.password) return Response.json({ error: 'Enter your password' }, { status: 400 });
      try {
        await base44.auth.loginViaEmailPassword(user.email, String(body.password));
      } catch (e) {
        const code = (e as any)?.status || (e as any)?.response?.status;
        return Response.json({ error: code === 429 ? 'Too many wrong passwords. Try again in 15 minutes.' : 'Wrong password' }, { status: code === 429 ? 429 : 401 });
      }
      const t = unlockFor(user.id);
      await base44.asServiceRole.entities.AuditLog.create({
        entity_type: 'ClickIT', entity_id: user.id, action: 'unlock', changed_by: user.email, changed_at: new Date().toISOString(),
        summary: `Unlocked ClickIT records for ${UNLOCK_MINUTES} minutes after password check${body.reason ? ` (${String(body.reason).slice(0, 120)})` : ''}`,
      }).catch(() => {});
      return Response.json({ unlocked_until: until(t), minutes: UNLOCK_MINUTES });
    }
    return Response.json({ unlocked_until: until(unlockedUntil(user.id)), cutover: await cutoverDate() });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
});

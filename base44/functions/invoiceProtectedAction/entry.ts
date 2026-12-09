import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// Deleting invoices or changing their status needs the signed-in person to type their own
// PSA password again. The check goes through the normal login, so its lockout applies
// (8 wrong tries in 15 minutes). Every change is written to the audit log.
const STAFF = ['admin', 'manager', 'technician', 'billing', 'sales'];

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!STAFF.includes(user.role)) return Response.json({ error: 'Staff only' }, { status: 403 });

    const { action, invoice_ids, status, password } = await req.json();
    const ids = [...new Set((Array.isArray(invoice_ids) ? invoice_ids : [invoice_ids]).filter(Boolean).map(String))];
    if (!ids.length) return Response.json({ error: 'No invoices chosen' }, { status: 400 });
    if (action !== 'delete' && action !== 'status') return Response.json({ error: 'Unknown action' }, { status: 400 });
    if (action === 'status' && !String(status || '').trim()) return Response.json({ error: 'Choose a status' }, { status: 400 });
    if (!password) return Response.json({ error: 'Enter your password' }, { status: 400 });

    try {
      await base44.auth.loginViaEmailPassword(user.email, String(password));
    } catch (e) {
      const code = (e as any)?.status || (e as any)?.response?.status;
      return Response.json({ error: code === 429 ? 'Too many wrong passwords. Try again in 15 minutes.' : 'Wrong password' }, { status: code === 429 ? 429 : 401 });
    }

    const db = base44.asServiceRole.entities;
    const now = new Date().toISOString();
    const done: string[] = [];
    const missing: string[] = [];
    const applied: Record<string, Record<string, unknown>> = {};
    for (const id of ids) {
      let inv: any = null;
      try { inv = await db.Invoice.get(id); } catch { /* gone */ }
      if (!inv) { missing.push(id); continue; }
      if (action === 'delete') {
        await db.Invoice.delete(id);
      } else {
        // Same side effects as the invoice page: a write-off counts as settled, a cancel is stamped.
        const fields: Record<string, unknown> = { status };
        if (String(status).toLowerCase().replace(/[-\s]+/g, '') === 'writeoff') fields.amount_paid = inv.total || 0;
        if (status === 'Cancelled') { fields.cancelled_at = now.split('T')[0]; fields.cancelled_by = user.full_name || user.email; }
        await db.Invoice.update(id, fields);
        applied[id] = fields;
      }
      await db.AuditLog.create({
        entity_type: 'Invoice', entity_id: id, action: action === 'delete' ? 'delete' : 'update',
        changed_by: user.email, changed_at: now,
        old_data: action === 'delete' ? inv : { status: inv.status },
        new_data: action === 'delete' ? null : { status },
        summary: action === 'delete'
          ? `Deleted invoice ${inv.invoice_number || id} (£${Number(inv.total || 0).toFixed(2)}) after password check`
          : `Changed invoice ${inv.invoice_number || id} status from ${inv.status || '—'} to ${status} after password check`,
      }).catch(() => {});
      done.push(id);
    }
    return Response.json({ ok: true, done, missing, applied });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
});

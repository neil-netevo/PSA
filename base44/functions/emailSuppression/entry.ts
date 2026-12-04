// Bounced email addresses (see shared/emailSuppression.ts).
//   list | status { client_id } | clear { email | client_id } | backfill (admin: from past campaign bounces)
//   record { token, email, kind, reason, subject }   (from the server's email guard only)
//   skipped { token, emails, subject }                (the guard skipped these)
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { clearBounce, clientBounced, normEmail, recordBounce } from '../../shared/emailSuppression.ts';

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const sr = b.asServiceRole;
  const db = sr.entities;
  const body = await req.json().catch(() => ({}));
  const guardToken = Deno.env.get('EMAIL_GUARD_TOKEN') || '';
  const fromGuard = !!guardToken && body.token === guardToken;
  try {
    if (fromGuard && body.action === 'record') {
      return Response.json({ success: true, ...(await recordBounce(sr, { email: body.email, kind: body.kind, reason: body.reason, subject: body.subject })) });
    }
    if (fromGuard && body.action === 'skipped') {
      for (const e of (body.emails || []).slice(0, 50)) {
        const [r] = await db.EmailSuppression.filter({ email: normEmail(e) }).catch(() => []);
        if (r) await db.EmailSuppression.update(r.id, { skipped_count: (r.skipped_count || 0) + 1, last_skipped_at: new Date().toISOString() }).catch(() => {});
      }
      return Response.json({ success: true });
    }

    const user = await b.auth.me().catch(() => null);
    if (!user || !['admin', 'manager', 'technician', 'sales'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });

    if (body.action === 'list') {
      const rows = await db.EmailSuppression.filter(body.all ? {} : { active: true }, '-last_at', 2000);
      const ids = [...new Set(rows.flatMap((r: any) => r.client_ids || []))];
      const clients = new Map<string, any>();
      for (let i = 0; i < ids.length; i += 500) for (const c of await db.Client.filter({ id: { $in: ids.slice(i, i + 500) } }, '-created_date', 500)) clients.set(c.id, c);
      return Response.json({ success: true, rows: rows.map((r: any) => ({ ...r, clients: (r.client_ids || []).map((id: string) => clients.get(id)).filter(Boolean).map((c: any) => ({ id: c.id, name: c.company_name || [c.first_name, c.last_name].filter(Boolean).join(' '), email: c.email })) })) });
    }

    if (body.action === 'status') {
      const [c] = await db.Client.filter({ id: body.client_id });
      if (!c) return Response.json({ error: 'Client not found' }, { status: 404 });
      const [row] = c.email ? await db.EmailSuppression.filter({ email: normEmail(c.email) }) : [];
      return Response.json({ success: true, bounced: clientBounced(c) || !!row?.active, row: row || null, reason: c.email_bounce_reason || row?.reason || '', at: c.email_bounced_at || row?.last_at || null });
    }

    if (body.action === 'clear') {
      if (!['admin', 'manager', 'technician'].includes(user.role)) return Response.json({ error: 'Your role can’t do this' }, { status: 403 });
      let email = body.email;
      if (!email && body.client_id) { const [c] = await db.Client.filter({ id: body.client_id }); email = c?.email_bounced_address || c?.email; }
      if (!email) return Response.json({ error: 'No address' }, { status: 400 });
      return Response.json({ success: true, ...(await clearBounce(sr, email, user.email)) });
    }

    // Past campaign bounces into the list, oldest first so temporary bounces add up.
    if (body.action === 'backfill') {
      if (user.role !== 'admin') return Response.json({ error: 'Admins only' }, { status: 403 });
      const sends = (await db.CampaignSend.filter({ status: 'bounced' }, 'bounced_at', 10000)).filter((s: any) => s.recipient_email);
      let blocked = 0;
      for (const s of sends) {
        const hard = !/^Transient/i.test(s.bounce_reason || '');
        const r = await recordBounce(sr, { email: s.recipient_email, kind: hard ? 'hard' : 'soft', reason: s.bounce_reason, subject: s.template_name, client_id: s.client_id, send_id: s.id, at: s.bounced_at || s.updated_date });
        if (r?.newly_blocked) blocked++;
      }
      return Response.json({ success: true, bounces: sends.length, blocked });
    }

    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});

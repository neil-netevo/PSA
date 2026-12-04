// Staff: audience counts and member lists, consent recording, and opt-in links.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { giveConsent, preferenceLink, resolveAudience, withdrawConsent } from '../../shared/campaign.ts';
import { clearBounce } from '../../shared/emailSuppression.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const sr = base44.asServiceRole;
  const body = await req.json().catch(() => ({}));
  const { action } = body;

  const summary = (members: any[]) => {
    const reasons: Record<string, number> = {};
    const basis: Record<string, number> = {};
    for (const m of members) {
      if (m.can_email) basis[m.basis] = (basis[m.basis] || 0) + 1;
      else reasons[m.reason] = (reasons[m.reason] || 0) + 1;
    }
    return { total: members.length, contactable: members.filter((m) => m.can_email).length, basis, reasons };
  };

  const marketingRoles = ['admin', 'manager', 'sales'];

  // Live count while building an audience
  if (action === 'preview' || action === 'members') {
    if (!marketingRoles.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    let rules = body.rules || {};
    let audience: any = null;
    if (body.audience_id) {
      [audience] = await sr.entities.Audience.filter({ id: body.audience_id });
      if (!audience) return Response.json({ error: 'Audience not found' }, { status: 404 });
      rules = audience.rules || {};
    }
    const members = await resolveAudience(sr, rules);
    const s = summary(members);
    if (audience) {
      await sr.entities.Audience.update(audience.id, { last_count: s.total, last_contactable: s.contactable, last_counted_at: new Date().toISOString() }).catch(() => {});
    }
    return Response.json({ ...s, members: action === 'members' ? members : members.slice(0, 25) });
  }

  // Refresh the stored counts on every saved audience
  if (action === 'refresh_counts') {
    if (!marketingRoles.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const audiences = await sr.entities.Audience.list('name', 200);
    for (const a of audiences) {
      const s = summary(await resolveAudience(sr, a.rules || {}));
      await sr.entities.Audience.update(a.id, { last_count: s.total, last_contactable: s.contactable, last_counted_at: new Date().toISOString() });
    }
    return Response.json({ ok: true, count: audiences.length });
  }

  // Staff record consent given/withdrawn (phone call, form, in person …)
  if (action === 'record_consent') {
    const { client_id, status, source, note } = body;
    const [client] = await sr.entities.Client.filter({ id: client_id });
    if (!client) return Response.json({ error: 'Client not found' }, { status: 404 });
    const extra = { note: note || '', recorded_by: user.email };
    if (status === 'given') await giveConsent(sr, client, source || 'staff', extra);
    else if (status === 'withdrawn') await withdrawConsent(sr, client, source || 'staff', extra);
    else return Response.json({ error: 'status must be given or withdrawn' }, { status: 400 });
    return Response.json({ ok: true });
  }

  // Clear the bounced flag after the address has been corrected
  if (action === 'clear_bounce') {
    // Also takes the address off the bounce list, so invoices and tickets go to it again.
    const [c] = await sr.entities.Client.filter({ id: body.client_id });
    if (c) await clearBounce(sr, c.email_bounced_address || c.email || '', user?.email || 'staff');
    await sr.entities.Client.update(body.client_id, { email_bounced: false });
    return Response.json({ ok: true });
  }

  // A signed opt-in or unsubscribe link for one client (to paste into a message or receipt)
  if (action === 'preference_link') {
    return Response.json({ url: await preferenceLink(body.client_id, body.kind === 'unsub' ? 'unsub' : 'optin') });
  }

  return Response.json({ error: 'Invalid action' }, { status: 400 });
});

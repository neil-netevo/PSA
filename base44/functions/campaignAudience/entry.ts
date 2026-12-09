// Staff: audience counts and member lists, consent recording, and opt-in links.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { CONSENT_LABELS, consentSummary, emailConsent, giveConsent, pastCustomerIds, preferenceLink, resolveAudience, withdrawConsent } from '../../shared/campaign.ts';
import { isProspect } from '../../shared/prospects.ts';
import { clearBounce } from '../../shared/emailSuppression.ts';

Deno.serve(async (req) => {
  // A missing id must find nothing (filter({ id: undefined }) would match every record).
  const byId = async (e: any, id: any): Promise<any[]> => (id ? await e.filter({ id: String(id) }) : []);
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
    return { total: members.length, contactable: members.filter((m) => m.can_email).length, basis, reasons, labels: CONSENT_LABELS, summary_text: consentSummary(members.length, reasons) };
  };

  const marketingRoles = ['admin', 'manager', 'sales'];

  // Live count while building an audience
  if (action === 'preview' || action === 'members') {
    if (!marketingRoles.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    let rules = body.rules || {};
    let audience: any = null;
    if (body.audience_id) {
      [audience] = await byId(sr.entities.Audience, body.audience_id);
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

  // One client's marketing consent, for the Marketing panel (same rules as audiences and sends).
  if (action === 'client_consent') {
    const [client] = await byId(sr.entities.Client, body.client_id);
    if (!client) return Response.json({ error: 'Client not found' }, { status: 404 });
    const consent = emailConsent(client);
    const past = (await pastCustomerIds(sr, [client.id])).has(client.id);
    const soft = !consent.ok && ['sole_trader_no_opt_in', 'partnership_no_opt_in', 'legal_form_unknown', 'no_consent'].includes(consent.reason!) && past
      ? emailConsent(client, { softOptIn: true, isCustomer: true }) : null;
    let privacyUrl = 'https://netevo.co.uk/privacy-policy/';
    const [ps] = await sr.entities.AppSetting.filter({ key: 'privacy_notice_url' }).catch(() => []);
    if (ps?.value) privacyUrl = String(ps.value);
    return Response.json({
      ...consent,
      // Soft opt-in only applies in audiences that allow it.
      soft_opt_in_audiences: soft?.ok ? 'Can be emailed in audiences that allow soft opt-in (bought from or quoted by us)' : null,
      // PECR allows it for a corporate prospect; UK GDPR still needs a lawful basis for the named person.
      lawful_basis: consent.basis === 'business' && isProspect(client) ? { text: 'Lawful basis: legitimate interests (B2B prospecting)', privacy_url: privacyUrl } : null,
      needs_legal_form: isProspect(client) && !['Ltd', 'LLP', 'PLC', 'Charity', 'Other corporate body', 'Sole trader', 'Partnership'].includes(client.legal_form || 'Unknown'),
    });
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
    const [client] = await byId(sr.entities.Client, client_id);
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
    const [c] = await byId(sr.entities.Client, body.client_id);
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

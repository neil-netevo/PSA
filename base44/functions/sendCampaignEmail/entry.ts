import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { Resend } from 'npm:resend@4.0.0';
import { checkQuietHours } from '../../shared/quietHours.ts';
import { companyFor } from '../../shared/company.ts';
import { clientName, emailConsent, newToken, preferenceLink, publicBase, publicFileUrls } from '../../shared/campaign.ts';

const resend = new Resend(Deno.env.get('RESEND_API_KEY'));
// Marketing can go from its own address/subdomain so it can't hurt support-email delivery.
const FROM_EMAIL = Deno.env.get('MARKETING_FROM_EMAIL') || Deno.env.get('RESEND_FROM_EMAIL');
const BATCH_MAX = 25;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function replacePlaceholders(text: string, vars: Record<string, string>) {
  return String(text || '').replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? '');
}
const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Swap every http(s) link for a tracked redirect; returns new html and the original links (indexed). */
function trackLinks(html: string, token: string, skip: string[]) {
  const links: string[] = [];
  const out = html.replace(/href\s*=\s*"(https?:\/\/[^"]+)"/gi, (m, url) => {
    const real = url.replace(/&amp;/g, '&');
    if (skip.some((s) => real.startsWith(s))) return m;
    let i = links.indexOf(real);
    if (i < 0) { links.push(real); i = links.length - 1; }
    return `href="${publicBase()}/functions/campaignTrack?t=${token}&l=${i}"`;
  });
  return { html: out, links };
}

async function sendOne(sr: any, OUR: any, template: any, client: any, o: { ticket_id?: string; trigger_type?: string; audience_id?: string; audience_name?: string; batch_id?: string; soft_opt_in?: boolean; is_customer?: boolean }) {
  const name = clientName(client);
  const email = String(client.email || '').trim();
  if (!email) return { client_id: client.id, success: false, error: 'Client has no email address' };

  let basis: string | null = null;
  if (template.is_marketing === true) {
    const c = emailConsent(client, { softOptIn: o.soft_opt_in, isCustomer: o.is_customer });
    if (!c.ok) return { client_id: client.id, success: false, skipped: true, error: { no_email: 'No valid email', unsubscribed: 'Unsubscribed', bounced: 'Email bounced', no_consent: 'No marketing consent' }[c.reason!] };
    basis = c.basis!;
  }

  const token = newToken();
  const unsubLink = await preferenceLink(client.id, 'unsub', token);
  const optinLink = await preferenceLink(client.id, 'optin', token);
  const vars: Record<string, string> = {
    client_name: name, company_name: name,
    client_first_name: client.first_name || name, first_name: client.first_name || name,
    client_last_name: client.last_name || '',
    client_phone: client.phone || client.mobile || '', client_email: email,
    our_company: OUR.company_trading_name, phone: OUR.company_phone || '',
    website: OUR.website_url || '', review_link: OUR.company_google_review_link || '',
    unsubscribe_link: unsubLink, optin_link: optinLink,
  };

  if (o.ticket_id) {
    const ticket = (await sr.entities.Ticket.filter({ id: o.ticket_id }))[0];
    if (ticket) {
      Object.assign(vars, {
        ticket_number: ticket.ticket_number || ticket.id?.slice(0, 6) || '',
        ticket_ref: ticket.title || ticket.ticket_number || '', ticket_title: ticket.title || '',
        ticket_status: ticket.status || '', ticket_priority: ticket.priority || '', ticket_description: ticket.description || '',
        due_date: ticket.due_date ? new Date(ticket.due_date).toLocaleDateString('en-GB') : '',
        assigned_to: ticket.assigned_to || '', ticket_url: `${Deno.env.get('APP_URL') || ''}/tickets/${ticket.id}`,
      });
      if (ticket.asset_id) {
        const asset = (await sr.entities.Asset.filter({ id: ticket.asset_id }))[0];
        if (asset) Object.assign(vars, { asset_name: asset.name || '', asset_type: asset.asset_type || '', asset_model: asset.model || '', asset_serial: asset.serial_number || '' });
      }
    }
  }

  const subject = replacePlaceholders(template.subject, vars);
  let bodyHtml = replacePlaceholders(template.body_html, vars);
  const buttons = (template.button_links || []).filter((b: any) => b.label && b.url).map((b: any) =>
    `<a href="${esc(replacePlaceholders(b.url, vars))}" style="display:inline-block;background:${b.color || '#1d4ed8'};color:white;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:bold;margin:6px 8px 6px 0;">${esc(b.label)}</a>`).join('');
  if (buttons) bodyHtml += `<p style="text-align:center;margin:24px 0;">${buttons}</p>`;

  // Customers can't reach the staff host, so uploaded images must come from the portal.
  bodyHtml = publicFileUrls(bodyHtml);
  // Tracked links + open pixel + unsubscribe footer.
  const tracked = trackLinks(bodyHtml, token, [`${publicBase()}/functions/campaignPreferences`]);
  bodyHtml = tracked.html
    + `<hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 12px">`
    + `<p style="font-size:12px;color:#6b7280;line-height:1.5">You're receiving this from ${esc(OUR.company_trading_name || '')} because you're a customer.`
    + ` <a href="${unsubLink}" style="color:#6b7280">Unsubscribe from marketing emails</a>.</p>`
    + `<img src="${publicBase()}/functions/campaignTrack?t=${token}&o=1" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px">`;

  const sendLog = await sr.entities.CampaignSend.create({
    template_id: template.id, template_name: template.name, client_id: client.id, client_name: name,
    recipient_email: email, recipient_name: name, subject, status: 'pending',
    trigger_type: o.trigger_type || 'manual', ticket_id: o.ticket_id || null,
    audience_id: o.audience_id || null, audience_name: o.audience_name || null, batch_id: o.batch_id || null,
    tracking_token: token, links: tracked.links, post_id: template.post_id || null, consent_basis: basis, open_count: 0, click_count: 0,
  });

  try {
    const r: any = await resend.emails.send({
      from: `${OUR.company_trading_name || 'Netevo'} <${FROM_EMAIL}>`,
      to: email, subject, html: bodyHtml,
      headers: { 'List-Unsubscribe': `<${unsubLink}&one=1>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    });
    if (r?.error) throw new Error(r.error.message || String(r.error));
    await sr.entities.CampaignSend.update(sendLog.id, { status: 'sent', sent_at: new Date().toISOString(), resend_id: r?.data?.id || null });
    sr.entities.ClientCommsLog.create({
      client_id: client.id, channel: 'Email', direction: 'Outbound', subject,
      body: bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').substring(0, 500),
      sent_at: new Date().toISOString(), sent_by: 'Campaign', source: 'Auto - Email', related_entity_type: 'None',
    }).catch(() => {});
    return { client_id: client.id, success: true, send_id: sendLog.id };
  } catch (err) {
    await sr.entities.CampaignSend.update(sendLog.id, { status: 'failed', error: (err as Error).message });
    return { client_id: client.id, success: false, error: (err as Error).message };
  }
}

/** A post's template may only go out once the post is approved. */
async function postBlock(sr: any, template: any): Promise<string | null> {
  if (!template.post_id) return null;
  const [p] = await sr.entities.Post.filter({ id: template.post_id }).catch(() => []);
  if (!p) return 'Post not found';
  return ['approved', 'sent'].includes(p.status) ? null : 'This post has not been approved';
}

async function markPostSent(sr: any, template: any) {
  if (template.post_id) await sr.entities.Post.update(template.post_id, { status: 'sent', last_sent_at: new Date().toISOString() }).catch(() => {});
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const sr = base44.asServiceRole;
  const user = await base44.auth.me().catch(() => null);
  const body = await req.json().catch(() => ({}));
  const { action, template_id, client_id, client_ids, ticket_id, trigger_type = 'manual', _skip_quiet_hours } = body;

  // 'send' may come from the workflow / quiet-hours queue (service role, no user).
  if (!user && !(body._service_invoke === true && ['send', 'send_batch', 'auto_trigger', 'send_test'].includes(action))) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (user && !['admin', 'manager', 'sales'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const OUR = await companyFor(base44);

  // ── One client (auto-trigger, quiet-hours queue, older callers) ──────────
  if (action === 'send') {
    const [template] = await sr.entities.CampaignTemplate.filter({ id: template_id });
    const [client] = await sr.entities.Client.filter({ id: client_id });
    if (!template) return Response.json({ success: false, error: 'Template not found' }, { status: 404 });
    if (!client) return Response.json({ success: false, error: 'Client not found' }, { status: 404 });
    const qh = await checkQuietHours(sr, 'email', 'sendCampaignEmail', { action, template_id, client_id, ticket_id, trigger_type, _service_invoke: true }, user?.email || 'system', _skip_quiet_hours);
    if (qh.queued) return Response.json({ success: true, queued: true, send_after: qh.send_after });
    const blockOne = await postBlock(sr, template);
    if (blockOne) return Response.json({ success: false, error: blockOne });
    const one = await sendOne(sr, OUR, template, client, { ticket_id, trigger_type });
    if (one.success) await markPostSent(sr, template);
    return Response.json(one);
  }

  // ── A batch of clients from the Send Campaign screen ─────────────────────
  if (action === 'send_batch') {
    const ids: string[] = Array.isArray(client_ids) ? client_ids.slice(0, BATCH_MAX) : [];
    const [template] = await sr.entities.CampaignTemplate.filter({ id: template_id });
    if (!template) return Response.json({ success: false, error: 'Template not found' }, { status: 404 });
    const block = await postBlock(sr, template);
    if (block) return Response.json({ success: false, error: block, results: ids.map((id) => ({ client_id: id, success: false, error: block })) });
    const { audience_id, audience_name, batch_id, soft_opt_in } = body;
    const qh = await checkQuietHours(sr, 'email', 'sendCampaignEmail',
      { action, template_id, client_ids: ids, audience_id, audience_name, batch_id, soft_opt_in, trigger_type, _service_invoke: true }, user?.email || 'system', _skip_quiet_hours);
    if (qh.queued) return Response.json({ success: true, queued: true, send_after: qh.send_after, results: [] });
    const clients = ids.length ? await sr.entities.Client.filter({ id: { $in: ids } }) : [];
    // Soft opt-in only covers people who have bought from us: check for a ticket or invoice.
    const customers = new Set<string>();
    if (soft_opt_in && ids.length) {
      const [t, inv] = await Promise.all([
        sr.entities.Ticket.filter({ client_id: { $in: ids } }, '-created_date', 5000).catch(() => []),
        sr.entities.Invoice.filter({ client_id: { $in: ids } }, '-created_date', 5000).catch(() => []),
      ]);
      for (const r of [...t, ...inv]) customers.add(r.client_id);
    }
    const results = [];
    for (const c of clients) {
      results.push(await sendOne(sr, OUR, template, c, { trigger_type, audience_id, audience_name, batch_id, soft_opt_in: !!soft_opt_in, is_customer: customers.has(c.id) }));
      await sleep(550); // Resend allows 2 requests a second
    }
    if (results.some((r: any) => r.success)) await markPostSent(sr, template);
    return Response.json({ success: true, results });
  }

  // ── Test send to a staff member: no tracking, no records ─────────────────
  if (action === 'send_test') {
    const [template] = await sr.entities.CampaignTemplate.filter({ id: template_id });
    if (!template) return Response.json({ success: false, error: 'Template not found' }, { status: 404 });
    const to = String(body.to || user?.email || '');
    if (!/^[^\s@]+@[^\s@]+$/.test(to)) return Response.json({ success: false, error: 'No address to send the test to' });
    const first = String(body.name || user?.full_name || '').split(' ')[0] || 'there';
    const vars: Record<string, string> = { first_name: first, client_first_name: first, client_name: body.name || first, company_name: body.name || first,
      our_company: OUR.company_trading_name, phone: OUR.company_phone || '', website: OUR.website_url || '', review_link: OUR.company_google_review_link || '',
      unsubscribe_link: '#', optin_link: '#' };
    let html = replacePlaceholders(template.body_html, vars);
    const buttons = (template.button_links || []).filter((b: any) => b.label && b.url).map((b: any) =>
      `<a href="${esc(replacePlaceholders(b.url, vars))}" style="display:inline-block;background:${b.color || '#1d4ed8'};color:white;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:bold;margin:6px 8px 6px 0;">${esc(b.label)}</a>`).join('');
    if (buttons) html += `<p style="text-align:center;margin:24px 0;">${buttons}</p>`;
    html = `<p style="background:#fef3c7;color:#92400e;padding:8px 12px;border-radius:6px;font-size:13px">Test email. Real sends add tracked links and an unsubscribe footer.</p>` + publicFileUrls(html);
    try {
      const r: any = await resend.emails.send({ from: `${OUR.company_trading_name || 'Netevo'} <${FROM_EMAIL}>`, to, subject: `[Test] ${replacePlaceholders(template.subject, vars)}`, html });
      if (r?.error) throw new Error(r.error.message || String(r.error));
      return Response.json({ success: true, to });
    } catch (e) {
      return Response.json({ success: false, error: (e as Error).message });
    }
  }

  // ── Auto-trigger: templates matching a ticket status ─────────────────────
  if (action === 'auto_trigger') {
    const { status, ticket_id: tId } = body;
    if (!status || !tId) return Response.json({ error: 'Missing status or ticket_id' }, { status: 400 });
    const [ticket] = await sr.entities.Ticket.filter({ id: tId });
    if (!ticket) return Response.json({ error: 'Ticket not found' }, { status: 404 });
    const templates = await sr.entities.CampaignTemplate.filter({ auto_trigger_status: status, is_active: true });
    const results = [];
    for (const template of templates) {
      const delayHours = template.auto_trigger_delay_hours || 0;
      if (delayHours > 0) {
        results.push({ template: template.name, skipped: true, reason: `Delay: ${delayHours}h (send manually or set delay to 0)` });
        continue;
      }
      const sendRes = await sr.functions.invoke('sendCampaignEmail', {
        action: 'send', template_id: template.id, client_id: ticket.client_id, ticket_id: tId, trigger_type: 'auto', _service_invoke: true,
      });
      results.push({ template: template.name, ...(sendRes?.data || sendRes || {}) });
    }
    return Response.json({ success: true, results });
  }

  return Response.json({ error: 'Invalid action' }, { status: 400 });
});

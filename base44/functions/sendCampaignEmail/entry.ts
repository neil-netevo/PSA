import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { Resend } from 'npm:resend@4.0.0';
import { checkQuietHours } from '../../shared/quietHours.ts';
import { planEmail, scheduledCampaignMessages } from '../../shared/sendTimes.ts';
import { companyFor } from '../../shared/company.ts';
import { campaignBudget, limitNote } from '../../shared/emailLimits.ts';
import { NETEVO_SIGNATURE_HTML } from '../../shared/emailSignature.ts';
import { markPromoUsed, pickPromo, promoHtml, stripSignOff } from '../../shared/campaignPromo.ts';
import { clientName, emailButtons, emailConsent, newToken, pastCustomerIds, preferenceLink, publicBase, publicFileUrls } from '../../shared/campaign.ts';
import { replyToAddress } from '../../shared/sequences.ts';
import { dropEmptyParagraphs, isProspectTemplate, prospectFooter, prospectVars, SAMPLE_PROSPECT } from '../../shared/prospectEmail.ts';

const resend = new Resend(Deno.env.get('RESEND_API_KEY'));
// Marketing can go from its own address/subdomain so it can't hurt support-email delivery.
const FROM_EMAIL = Deno.env.get('MARKETING_FROM_EMAIL') || Deno.env.get('RESEND_FROM_EMAIL');
const BATCH_MAX = 25;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const QUOTA_NOTE = 'Not sent: the email sending quota was used up';

/** Resend's daily/monthly allowance is spent: every further send will fail the same way. */
function isQuotaError(e: any) {
  return /quota_exceeded/i.test(String(e?.name || '')) || /sending quota/i.test(String(e?.message || ''));
}

function replacePlaceholders(text: string, vars: Record<string, string>) {
  return String(text || '').replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? '');
}
// Marketing campaigns (IT news posts, opt-in requests) are labelled so people recognise them.
const NEWS_PREFIX = 'Netevo | IT News | ';
const newsSubject = (subject: string, template: any) =>
  template?.is_marketing === true && !isProspectTemplate(template) && !subject.startsWith(NEWS_PREFIX.trim()) ? NEWS_PREFIX + subject : subject;
/** Signature, then why they're getting it and how to stop. */
const campaignFooter = (company: string, unsubLink: string) =>
  `<div style="margin-top:28px">${NETEVO_SIGNATURE_HTML}</div>`
  + `<hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0 12px">`
  + `<p style="font-size:12px;color:#6b7280;line-height:1.5">You're receiving this from ${esc(company)} because you're a customer.`
  + ` <a href="${unsubLink}" style="color:#6b7280">Unsubscribe from marketing emails</a>.</p>`;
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

type SendOpts = { ticket_id?: string; trigger_type?: string; audience_id?: string; audience_name?: string; batch_id?: string; soft_opt_in?: boolean; is_customer?: boolean;
  sequence_id?: string; enrollment_id?: string; step_index?: number };
const seqFields = (o: SendOpts) => (o.enrollment_id ? { sequence_id: o.sequence_id || null, enrollment_id: o.enrollment_id, step_index: o.step_index ?? null } : {});

async function sendOne(sr: any, OUR: any, template: any, client: any, o: SendOpts) {
  const name = clientName(client);
  const email = String(client.email || '').trim();
  if (!email) return { client_id: client.id, success: false, error: 'Client has no email address' };

  let basis: string | null = null;
  if (template.is_marketing === true) {
    const c = emailConsent(client, { softOptIn: o.soft_opt_in, isCustomer: o.is_customer });
    if (!c.ok) return { client_id: client.id, success: false, skipped: true, error: c.label };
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
  const prospect = isProspectTemplate(template);
  if (prospect) Object.assign(vars, prospectVars(client, publicBase()));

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

  const subject = newsSubject(replacePlaceholders(template.subject, vars), template);
  let bodyHtml = replacePlaceholders(stripSignOff(template.body_html), vars);
  if (prospect) bodyHtml = dropEmptyParagraphs(bodyHtml);
  bodyHtml += emailButtons((template.button_links || []).map((b: any) => ({ ...b, url: replacePlaceholders(b.url, vars) })));
  // Marketing emails end with one of our services, a different one each time for each client.
  const promo = template.is_marketing === true && !prospect ? await pickPromo(sr, client) : null;
  bodyHtml += promoHtml(promo, (t) => replacePlaceholders(t, vars));

  // Customers can't reach the staff host, so uploaded images must come from the portal.
  bodyHtml = publicFileUrls(bodyHtml);
  // Tracked links + open pixel + unsubscribe footer.
  const tracked = trackLinks(bodyHtml, token, [`${publicBase()}/functions/campaignPreferences`]);
  bodyHtml = tracked.html
    + (prospect ? prospectFooter(OUR, NETEVO_SIGNATURE_HTML, unsubLink) : campaignFooter(OUR.company_trading_name || 'Netevo', unsubLink))
    + `<img src="${publicBase()}/functions/campaignTrack?t=${token}&o=1" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px">`;

  const sendLog = await sr.entities.CampaignSend.create({
    template_id: template.id, template_name: template.name, client_id: client.id, client_name: name,
    recipient_email: email, recipient_name: name, subject, status: 'pending',
    trigger_type: o.trigger_type || 'manual', ticket_id: o.ticket_id || null,
    audience_id: o.audience_id || null, audience_name: o.audience_name || null, batch_id: o.batch_id || null,
    tracking_token: token, links: tracked.links, post_id: template.post_id || null, promo_id: promo?.id || null, consent_basis: basis, open_count: 0, click_count: 0,
    soft_opt_in: !!o.soft_opt_in, ...seqFields(o),
  });

  try {
    const r: any = await resend.emails.send({
      from: `${OUR.company_trading_name || 'Netevo'} <${FROM_EMAIL}>`,
      to: email, subject, html: bodyHtml,
      // Replies come back to the PSA inbox with this send's token, so they can be matched (sequences stop on a reply).
      ...(template.is_marketing === true && replyToAddress(token) ? { replyTo: replyToAddress(token) } : {}),
      headers: { 'List-Unsubscribe': `<${unsubLink}&one=1>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click', ...(o.ticket_id ? { 'X-PSA-Urgent': '1' } : {}) },  // ticket updates: never held back
    });
    if (r?.error) throw Object.assign(new Error(r.error.message || String(r.error)), { name: r.error.name || 'Error' });
    // Spaced out from another email to the same person: it's delivered later (server/lib/emailguard.ts).
    const deliverAt = (globalThis as any).__psaEmailScheduled?.get(r?.data?.id) || new Date().toISOString();
    await sr.entities.CampaignSend.update(sendLog.id, { status: 'sent', sent_at: deliverAt, resend_id: r?.data?.id || null });
    await markPromoUsed(sr, promo);
    sr.entities.ClientCommsLog.create({
      client_id: client.id, channel: 'Email', direction: 'Outbound', subject,
      body: bodyHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').substring(0, 500),
      sent_at: new Date().toISOString(), sent_by: 'Campaign', source: 'Auto - Email', related_entity_type: 'None',
    }).catch(() => {});
    return { client_id: client.id, success: true, send_id: sendLog.id };
  } catch (err) {
    await sr.entities.CampaignSend.update(sendLog.id, { status: 'failed', error: (err as Error).message });
    return { client_id: client.id, success: false, error: (err as Error).message, send_id: sendLog.id, quota: isQuotaError(err) };
  }
}

/** Record a client the send never reached (quota used up), so it can be retried later. */
async function logUnsent(sr: any, template: any, client: any, o: SendOpts, note = QUOTA_NOTE) {
  const name = clientName(client);
  await sr.entities.CampaignSend.create({
    template_id: template.id, template_name: template.name, client_id: client.id, client_name: name,
    recipient_email: String(client.email || '').trim() || '(none)', recipient_name: name, status: 'failed', error: note,
    trigger_type: o.trigger_type || 'manual', audience_id: o.audience_id || null, audience_name: o.audience_name || null,
    batch_id: o.batch_id || null, post_id: template.post_id || null, soft_opt_in: !!o.soft_opt_in, open_count: 0, click_count: 0, ...seqFields(o),
  });
}

/** After a retry attempt, earlier failed rows for that client and template are superseded. */
async function clearOldFailures(sr: any, templateId: string, clientId: string, keepId?: string) {
  const old = await sr.entities.CampaignSend.filter({ template_id: templateId, client_id: clientId, status: 'failed' }).catch(() => []);
  for (const f of old) if (f.id !== keepId) await sr.entities.CampaignSend.delete(f.id).catch(() => {});
}

/** Admins and managers hear when the month's email usage passes the warning level. */
let notifyAdmins: (msg: string) => Promise<void> = async () => {};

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
  notifyAdmins = async (msg: string) => {
    const staff = (await sr.entities.User.list('-created_date', 200).catch(() => [])).filter((u: any) => !u.disabled && ['admin', 'manager'].includes(u.role));
    for (const u of staff) await sr.entities.Notification.create({ user_email: u.email, type: 'system_alert', is_read: false, title: 'Email allowance', message: `${msg} Campaign sending stops when only the reserve for ticket and invoice emails is left.`, link: '/settings?tab=email_limits' }).catch(() => {});
  };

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
    const b1 = await campaignBudget(sr, notifyAdmins);
    if (b1.campaign_left === 0) return Response.json({ success: false, error: limitNote(b1.reason), quota: true });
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
    // A sequence step (one client): its send is tied to the enrolment.
    const seq = body.enrollment_id ? { sequence_id: String(body.sequence_id || ''), enrollment_id: String(body.enrollment_id), step_index: Number(body.step_index) } : {};
    const retry = body.retry === true;
    // Scheduled batches also never re-send to someone already reached (in case the queue runs twice).
    const dedupe = retry || body.scheduled === true;
    const qh = await checkQuietHours(sr, 'email', 'sendCampaignEmail',
      { action, template_id, client_ids: ids, audience_id, audience_name, batch_id, soft_opt_in, trigger_type, retry, scheduled: body.scheduled === true, _service_invoke: true, ...seq }, user?.email || 'system', _skip_quiet_hours);
    if (qh.queued) return Response.json({ success: true, queued: true, send_after: qh.send_after, results: [] });
    const clients = ids.length ? await sr.entities.Client.filter({ id: { $in: ids } }) : [];
    // Soft opt-in only covers people who have bought from or been quoted by us (ticket, invoice or sent quote).
    const customers = soft_opt_in && ids.length ? await pastCustomerIds(sr, ids) : new Set<string>();
    // A retry never re-sends to someone this template already reached.
    const reached = new Set<string>();
    if (dedupe && ids.length) {
      // A sequence step only counts as reached by its own earlier send (the same template may have gone out in a campaign).
      const prior = await sr.entities.CampaignSend.filter({ template_id, client_id: { $in: ids }, status: { $in: ['sent', 'bounced', 'complained', 'pending'] },
        ...((seq as any).enrollment_id ? { enrollment_id: (seq as any).enrollment_id, step_index: (seq as any).step_index } : {}) }, '-created_date', 5000).catch(() => []);
      for (const p of prior) reached.add(p.client_id);
    }
    const results: any[] = [];
    let quotaStopped = false;
    // Our own limits (Settings → Email Limits): stop before Resend's allowance, keeping the reserve for ticket and invoice emails.
    const budget = await campaignBudget(sr, notifyAdmins);
    let left = budget.campaign_left ?? Infinity;
    const gap = Math.ceil(1000 / budget.limits.rate_per_second);
    let note = QUOTA_NOTE;
    for (const c of clients) {
      const o = { trigger_type, audience_id, audience_name, batch_id, soft_opt_in: !!soft_opt_in, is_customer: customers.has(c.id), ...seq };
      if (!quotaStopped && left <= 0 && !reached.has(c.id)) { quotaStopped = true; note = limitNote(budget.reason); }
      if (quotaStopped) {
        if (!retry) await logUnsent(sr, template, c, o, note); // a retry keeps the earlier failed row instead
        results.push({ client_id: c.id, success: false, error: note, quota: true });
        continue;
      }
      if (reached.has(c.id)) { if (retry) await clearOldFailures(sr, template_id, c.id); results.push({ client_id: c.id, success: true, already_sent: true }); continue; }
      const r: any = await sendOne(sr, OUR, template, c, o);
      if (retry) await clearOldFailures(sr, template_id, c.id, r.send_id);
      results.push(r);
      if (r.quota) { quotaStopped = true; continue; }
      if (r.success) left--;
      await sleep(gap); // sending speed from Settings → Email Limits
    }
    if (results.some((r: any) => r.success && !r.already_sent)) await markPostSent(sr, template);
    return Response.json({ success: true, results, quota_stopped: quotaStopped, stop_reason: quotaStopped ? note : undefined });
  }

  // ── When each client would get it: now, at a set time, or at the best time ──
  // plan: a preview only. schedule: books the batches on the send queue (checked every 5 minutes).
  if (action === 'plan' || action === 'schedule') {
    const ids: string[] = Array.isArray(client_ids) ? [...new Set(client_ids.map(String))].slice(0, 20000) : [];
    const [template] = await sr.entities.CampaignTemplate.filter({ id: template_id });
    if (!template) return Response.json({ success: false, error: 'Template not found' }, { status: 404 });
    const mode = ['now', 'at', 'best'].includes(body.mode) ? body.mode : 'best';
    const at = body.at ? new Date(body.at) : undefined;
    if (mode === 'at' && (!at || isNaN(at.getTime()) || at.getTime() < Date.now() + 5 * 60_000)) return Response.json({ success: false, error: 'Pick a time at least 5 minutes from now' });
    if (mode === 'at' && at!.getTime() > Date.now() + 60 * 86400_000) return Response.json({ success: false, error: 'Pick a time in the next 60 days' });
    const clients: any[] = [];
    for (let i = 0; i < ids.length; i += 500) clients.push(...await sr.entities.Client.filter({ id: { $in: ids.slice(i, i + 500) } }, '-created_date', 500));
    const plan = await planEmail(sr, clients, mode, at, { marketing: template.is_marketing === true, template_id });
    const summary = plan.slots.map((s) => ({ at: s.at, count: s.client_ids.length, personal: s.personal }));
    if (action === 'plan') {
      const b = await campaignBudget(sr).catch(() => null);
      return Response.json({ success: true, mode, slots: summary, personal: plan.personal, pushed: plan.pushed, spaced: plan.spaced, gap_days: plan.gap_days, cap: plan.cap, total: clients.length,
        budget: b ? { campaign_left: b.campaign_left, reason: b.reason, used: b.usage.count, allowance: b.limits.monthly_allowance } : null });
    }
    if (!['admin', 'manager', 'sales'].includes(user?.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
    const block = await postBlock(sr, template);
    if (block) return Response.json({ success: false, error: block });
    const { audience_id, audience_name, soft_opt_in } = body;
    const batch_id = String(body.batch_id || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
    const nowIso = new Date().toISOString();
    let rows = 0;
    for (const s of plan.slots) {
      for (let i = 0; i < s.client_ids.length; i += BATCH_MAX) {
        await sr.entities.ScheduledMessage.create({
          channel: 'email', status: 'pending', send_after: s.at < nowIso ? nowIso : s.at, queued_by: user?.email || 'system',
          payload: {
            _target_function: 'sendCampaignEmail', action: 'send_batch', template_id, client_ids: s.client_ids.slice(i, i + BATCH_MAX),
            batch_id, audience_id: audience_id || null, audience_name: audience_name || null, soft_opt_in: !!soft_opt_in,
            trigger_type: 'manual', scheduled: true, _service_invoke: true,
            _campaign: { template_name: template.name, mode, by: user?.email || '' },
          },
        });
        rows++;
      }
    }
    return Response.json({ success: true, scheduled: true, batch_id, slots: summary, personal: plan.personal, pushed: plan.pushed, spaced: plan.spaced, gap_days: plan.gap_days, cap: plan.cap, queue_rows: rows });
  }

  // ── Send-outs waiting on the queue, by batch ─────────────────────────────
  if (action === 'scheduled_list') {
    const by = new Map<string, any>();
    for (const m of await scheduledCampaignMessages(sr)) {
      const p = m.payload;
      const k = p.batch_id || m.id;
      const g = by.get(k) || { batch_id: k, template_id: p.template_id, template_name: p._campaign?.template_name || '', audience_name: p.audience_name || '', mode: p._campaign?.mode, by: p._campaign?.by || m.queued_by, count: 0, first: m.send_after, last: m.send_after, times: new Map<string, number>() };
      g.count += p.client_ids?.length || 0;
      if (m.send_after < g.first) g.first = m.send_after;
      if (m.send_after > g.last) g.last = m.send_after;
      g.times.set(m.send_after, (g.times.get(m.send_after) || 0) + (p.client_ids?.length || 0));
      by.set(k, g);
    }
    const list = [...by.values()].map((g) => ({ ...g, times: [...g.times.entries()].sort().map(([at, count]) => ({ at, count })) })).sort((a, b) => a.first.localeCompare(b.first));
    return Response.json({ success: true, scheduled: list });
  }

  if (action === 'cancel_scheduled') {
    const bid = String(body.batch_id || '');
    if (!bid) return Response.json({ success: false, error: 'Missing batch_id' });
    const rows = (await scheduledCampaignMessages(sr)).filter((m: any) => (m.payload.batch_id || m.id) === bid);
    for (const m of rows) await sr.entities.ScheduledMessage.update(m.id, { status: 'cancelled', error: `Cancelled by ${user?.email || 'staff'}` });
    return Response.json({ success: true, cancelled: rows.reduce((a: number, m: any) => a + (m.payload.client_ids?.length || 0), 0) });
  }

  // ── The rest of a send-out after the quota ran out: log them, don't call Resend ──
  if (action === 'log_unsent') {
    const ids: string[] = Array.isArray(client_ids) ? client_ids.slice(0, 2000) : [];
    const [template] = await sr.entities.CampaignTemplate.filter({ id: template_id });
    if (!template) return Response.json({ success: false, error: 'Template not found' }, { status: 404 });
    const clients = ids.length ? await sr.entities.Client.filter({ id: { $in: ids } }) : [];
    const { audience_id, audience_name, batch_id, soft_opt_in } = body;
    for (const c of clients) await logUnsent(sr, template, c, { trigger_type, audience_id, audience_name, batch_id, soft_opt_in: !!soft_opt_in });
    return Response.json({ success: true, logged: clients.length });
  }

  // ── How a promotion will look in an email (Promotions tab preview) ─────────
  if (action === 'promo_preview') {
    const vars: Record<string, string> = { our_company: OUR.company_trading_name || 'Netevo', phone: OUR.company_phone || '', website: OUR.website_url || '', first_name: 'there' };
    return Response.json({ success: true, html: promoHtml(body.promo || {}, (t) => replacePlaceholders(t, vars)) });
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
    const prospect = isProspectTemplate(template);
    if (prospect) Object.assign(vars, prospectVars({ ...SAMPLE_PROSPECT, first_name: first }, publicBase()));
    let html = replacePlaceholders(stripSignOff(template.body_html), vars);
    if (prospect) html = dropEmptyParagraphs(html);
    html += emailButtons((template.button_links || []).map((b: any) => ({ ...b, url: replacePlaceholders(b.url, vars) })));
    // Shows the promo next in line; a test doesn't count as showing it.
    const testPromo = template.is_marketing === true && !prospect
      ? (body.promo_id ? (await sr.entities.CampaignPromo.filter({ id: body.promo_id }))[0] : await pickPromo(sr, null))
      : null;
    html += promoHtml(testPromo, (t) => replacePlaceholders(t, vars));
    html = `<p style="background:#fef3c7;color:#92400e;padding:8px 12px;border-radius:6px;font-size:13px">Test email. Real sends track links; the unsubscribe link below is inactive.</p>` + publicFileUrls(html)
      + (prospect ? prospectFooter(OUR, NETEVO_SIGNATURE_HTML, '#') : campaignFooter(OUR.company_trading_name || 'Netevo', '#'));
    try {
      const r: any = await resend.emails.send({ from: `${OUR.company_trading_name || 'Netevo'} <${FROM_EMAIL}>`, to, subject: `[Test] ${newsSubject(replacePlaceholders(template.subject, vars), template)}`, html });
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

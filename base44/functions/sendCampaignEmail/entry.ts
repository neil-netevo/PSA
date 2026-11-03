import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { Resend } from 'npm:resend@4.0.0';
import { checkQuietHours } from '../../shared/quietHours.ts';
import { companyFor, companyLine } from '../../shared/company.ts';

const resend = new Resend(Deno.env.get('RESEND_API_KEY'));
const FROM_EMAIL = Deno.env.get('RESEND_FROM_EMAIL');
// Sender name: the company's trading name from Settings (loaded per request).
let FROM_NAME = 'Netevo';
let OUR: any = {};

function replacePlaceholders(text, vars) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] || '');
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  OUR = await companyFor(base44);
  FROM_NAME = OUR.company_trading_name;
  const user = await base44.auth.me().catch(() => null);

  const body = await req.json().catch(() => ({}));
  const { action, template_id, client_id, ticket_id, trigger_type = 'manual', _skip_quiet_hours } = body;

  // ── Auth: 'send' requires staff session; 'auto_trigger' allows service-role (workflow) ──
  const isServiceInvoke = body._service_invoke === true;
  if (action === 'send') {
    if (!user && !isServiceInvoke) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user && !['admin', 'manager', 'sales'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
  } else if (user && !['admin', 'manager', 'sales'].includes(user.role)) {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  // ── Send a campaign email ────────────────────────────────────────────────
  if (action === 'send') {
    const [templates, clients] = await Promise.all([
      base44.asServiceRole.entities.CampaignTemplate.filter({ id: template_id }),
      base44.asServiceRole.entities.Client.filter({ id: client_id }),
    ]);

    const template = templates[0];
    const client = clients[0];

    if (!template) return Response.json({ success: false, error: 'Template not found' }, { status: 404 });
    if (!client) return Response.json({ success: false, error: 'Client not found' }, { status: 404 });

    const email = client.email;
    if (!email) return Response.json({ success: false, error: 'Client has no email address' });

    // Quiet hours check — queue if outside working hours
    const qh = await checkQuietHours(base44.asServiceRole, 'email', 'sendCampaignEmail', { action, template_id, client_id, ticket_id, trigger_type }, 'system', _skip_quiet_hours);
    if (qh.queued) return Response.json({ success: true, queued: true, send_after: qh.send_after });

    const clientName = client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim();

    // Base variables
    const vars = {
      client_name: clientName,
      client_first_name: client.first_name || clientName,
      client_last_name: client.last_name || '',
      client_phone: client.phone || client.mobile || '',
      client_email: client.email || '',
      company_name: clientName,
      first_name: client.first_name || clientName,
      // Our own details, from Settings → Company.
      our_company: OUR.company_trading_name,
      phone: OUR.company_phone || '',
      website: OUR.website_url || '',
      review_link: OUR.company_google_review_link || '',
    };

    // Add ticket/asset variables if ticket_id provided
    if (ticket_id) {
      const tickets = await base44.asServiceRole.entities.Ticket.filter({ id: ticket_id });
      const ticket = tickets[0];
      if (ticket) {
        vars.ticket_number = ticket.ticket_number || ticket.id?.slice(0, 6) || '';
        vars.ticket_ref = ticket.title || vars.ticket_number;
        vars.ticket_title = ticket.title || '';
        vars.ticket_status = ticket.status || '';
        vars.ticket_priority = ticket.priority || '';
        vars.ticket_description = ticket.description || '';
        vars.due_date = ticket.due_date ? new Date(ticket.due_date).toLocaleDateString('en-GB') : '';
        vars.assigned_to = ticket.assigned_to || '';
        vars.ticket_url = `${Deno.env.get('APP_URL') || 'https://app.base44.com'}/tickets/${ticket.id}`;

        // Asset variables
        if (ticket.asset_id) {
          const assets = await base44.asServiceRole.entities.Asset.filter({ id: ticket.asset_id });
          const asset = assets[0];
          if (asset) {
            vars.asset_name = asset.name || '';
            vars.asset_type = asset.asset_type || '';
            vars.asset_model = asset.model || '';
            vars.asset_serial = asset.serial_number || '';
          }
        }
      }
    }

    const subject = replacePlaceholders(template.subject, vars);
    let bodyHtml = replacePlaceholders(template.body_html, vars);

    // Append button links if defined
    if (template.button_links && template.button_links.length > 0) {
      const buttonsHtml = template.button_links
        .filter(btn => btn.label && btn.url)
        .map(btn => {
          const url = replacePlaceholders(btn.url, vars);
          const color = btn.color || '#1d4ed8';
          return `<a href="${url}" style="display:inline-block;background:${color};color:white;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:bold;margin:6px 8px 6px 0;">${btn.label}</a>`;
        })
        .join('');
      if (buttonsHtml) {
        bodyHtml += `<p style="text-align:center;margin:24px 0;">${buttonsHtml}</p>`;
      }
    }

    const sendLog = await base44.asServiceRole.entities.CampaignSend.create({
      template_id,
      template_name: template.name,
      client_id,
      client_name: clientName,
      recipient_email: email,
      recipient_name: clientName,
      subject,
      status: 'pending',
      trigger_type,
      ticket_id: ticket_id || null,
    });

    try {
      await resend.emails.send({
        from: `${FROM_NAME} <${FROM_EMAIL}>`,
        to: email,
        subject,
        html: bodyHtml,
      });

      await base44.asServiceRole.entities.CampaignSend.update(sendLog.id, {
        status: 'sent',
        sent_at: new Date().toISOString(),
      });

      // Log in comms log
      base44.asServiceRole.entities.ClientCommsLog.create({
        client_id,
        channel: 'Email',
        direction: 'Outbound',
        subject,
        body: bodyHtml.replace(/<[^>]+>/g, ' ').substring(0, 500),
        sent_at: new Date().toISOString(),
        sent_by: 'Campaign',
        source: 'Auto - Email',
        related_entity_type: 'None',
      }).catch(() => {});

      return Response.json({ success: true, send_id: sendLog.id });
    } catch (err) {
      await base44.asServiceRole.entities.CampaignSend.update(sendLog.id, {
        status: 'failed',
        error: err.message,
      });
      return Response.json({ success: false, error: err.message });
    }
  }

  // ── Auto-trigger: check templates matching a ticket status ───────────────
  if (action === 'auto_trigger') {
    const { status, ticket_id: tId } = body;
    if (!status || !tId) return Response.json({ error: 'Missing status or ticket_id' }, { status: 400 });

    const tickets = await base44.asServiceRole.entities.Ticket.filter({ id: tId });
    const ticket = tickets[0];
    if (!ticket) return Response.json({ error: 'Ticket not found' }, { status: 404 });

    const templates = await base44.asServiceRole.entities.CampaignTemplate.filter({
      auto_trigger_status: status,
      is_active: true,
    });

    const results = [];
    for (const template of templates) {
      const delayHours = template.auto_trigger_delay_hours || 0;
      if (delayHours > 0) {
        // For delayed sends — just log as pending, a scheduled function would pick these up.
        // For now we send immediately if delay is 0, otherwise skip (user can configure delay=0 for instant).
        results.push({ template: template.name, skipped: true, reason: `Delay: ${delayHours}h (send manually or set delay to 0)` });
        continue;
      }
      const sendRes = await base44.asServiceRole.functions.invoke('sendCampaignEmail', {
        action: 'send', template_id: template.id, client_id: ticket.client_id, ticket_id: tId, trigger_type: 'auto', _service_invoke: true,
      });
      const data = sendRes?.data || sendRes || {};
      results.push({ template: template.name, ...data });
    }

    return Response.json({ success: true, results });
  }

  return Response.json({ error: 'Invalid action' }, { status: 400 });
});
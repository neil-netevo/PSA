import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { checkQuietHours } from '../../shared/quietHours.ts';
import { companyFor, companyLine } from '../../shared/company.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { client_id, template_id, custom_message, _skip_quiet_hours } = body;

    if (!client_id || !template_id) {
      return Response.json({ error: 'Missing required parameters' }, { status: 400 });
    }

    // Fetch client and template
    const client = await base44.entities.Client.get(client_id);
    const template = await base44.entities.RMMTemplate.get(template_id);

    if (!client?.email) {
      return Response.json({ error: 'Client has no email address' }, { status: 400 });
    }

    // Quiet hours check — queue if outside working hours
    const qh = await checkQuietHours(base44.asServiceRole, 'email', 'sendRMMInstructions', { client_id, template_id, custom_message }, user?.email, _skip_quiet_hours);
    if (qh.queued) return Response.json({ success: true, queued: true, send_after: qh.send_after });

    // Build email body
    let emailBody = template.body_html || '';
    
    if (custom_message) {
      emailBody = `<p>${custom_message}</p>\n\n${emailBody}`;
    }

    if (template.instructions) {
      emailBody += `\n\n<hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;">\n\n`;
      emailBody += `<h3 style="color: #333; font-size: 16px;">Installation Instructions</h3>\n`;
      emailBody += `<pre style="background: #f5f5f5; padding: 15px; border-radius: 5px; font-size: 13px; line-height: 1.5;">${template.instructions}</pre>\n`;
    }

    // Send email
    const co = await companyFor(base44);
    const emailParams = {
      to: client.email,
      from_name: co.company_trading_name,
      subject: template.subject,
      body: emailBody
    };

    // If there's an attachment, upload it first then send
    if (template.attachment_file_url) {
      // The file is already uploaded, we need to download it and re-upload for email
      // For now, we'll just include the URL in the email
      emailBody += `\n\n<p style="margin-top: 20px;"><strong>Attachment:</strong> Download the installation file from the link below or contact us if you need assistance.</p>\n`;
      emailBody += `<p style="margin-top: 10px;"><a href="${template.attachment_file_url}" style="color: #1d4ed8; text-decoration: underline;">Download Installation File</a></p>\n`;
      
      // Update email body
      emailParams.body = emailBody;
    }

    await base44.integrations.Core.SendEmail(emailParams);

    // Log in client comms
    await base44.entities.ClientCommsLog.create({
      client_id: client_id,
      channel: "Email",
      direction: "Outbound",
      subject: template.subject,
      body: emailBody,
      sent_at: new Date().toISOString(),
      related_entity_type: "RMMTemplate",
      related_entity_id: template_id,
      source: "RMM Installation Instructions"
    }).catch(() => {});

    return Response.json({ 
      success: true, 
      message: `Instructions sent to ${client.email}` 
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
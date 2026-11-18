import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const body = await req.json().catch(() => ({}));

  const { event, data, old_data } = body;
  if (event?.type !== 'update') return Response.json({ skipped: true });

  const newStatus = data?.status;
  const oldStatus = old_data?.status;

  if (!newStatus || newStatus === oldStatus) return Response.json({ skipped: true, reason: 'Status unchanged' });

  // Check if any active templates are configured to trigger on this status
  const templates = await base44.asServiceRole.entities.CampaignTemplate.filter({
    auto_trigger_status: newStatus,
    is_active: true,
  });

  if (templates.length === 0) return Response.json({ skipped: true, reason: 'No matching templates' });

  const ticket = data;
  if (!ticket?.client_id) return Response.json({ skipped: true, reason: 'No client on ticket' });

  // Get client to check they have email
  const clients = await base44.asServiceRole.entities.Client.filter({ id: ticket.client_id });
  const client = clients[0];
  if (!client?.email) return Response.json({ skipped: true, reason: 'Client has no email' });

  const results = [];
  for (const template of templates) {
    // If template has a ticket type filter, skip if ticket type doesn't match
    if (template.auto_trigger_ticket_type && template.auto_trigger_ticket_type !== ticket.ticket_type) {
      results.push({ template: template.name, skipped: true, reason: `Ticket type mismatch (${ticket.ticket_type})` });
      continue;
    }

    // If template has tag filters, ticket must have ALL specified tags
    if (template.auto_trigger_tags?.length > 0) {
      const ticketTags = ticket.tags || [];
      const hasAllTags = template.auto_trigger_tags.every(tag =>
        ticketTags.some(t => t.toLowerCase() === tag.toLowerCase())
      );
      if (!hasAllTags) {
        results.push({ template: template.name, skipped: true, reason: `Ticket tag mismatch` });
        continue;
      }
    }

    const delayHours = template.auto_trigger_delay_hours || 0;
    if (delayHours > 0) {
      results.push({ template: template.name, skipped: true, reason: `Delay ${delayHours}h — send manually` });
      continue;
    }

    const res = await base44.asServiceRole.functions.invoke('sendCampaignEmail', {
      action: 'send',
      template_id: template.id,
      client_id: ticket.client_id,
      ticket_id: ticket.id || event?.entity_id,
      trigger_type: 'auto',
      _service_invoke: true,
    });
    results.push({ template: template.name, ...(res?.data || {}) });
  }

  return Response.json({ success: true, results });
});
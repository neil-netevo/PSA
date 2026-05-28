import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Backend function used by the Data Analyst AI agent to query business data.
// Accepts: { entity, filters, sort, limit, fields_summary }

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json();
  const { entity, filters = {}, sort = '-created_date', limit = 5000 } = body;

  const ALLOWED_ENTITIES = [
    'Ticket', 'Client', 'Invoice', 'Quote', 'Asset', 'Product',
    'Contract', 'ClientCommsLog', 'TimeLog', 'Appointment',
    'RecurringSchedule', 'TicketNote', 'CRMTask', 'ClientContact',
    'PartsOrder', 'Sale', 'RMMAlert', 'Expense', 'AppSetting'
  ];

  if (!entity || !ALLOWED_ENTITIES.includes(entity)) {
    return Response.json({ error: `Entity '${entity}' not allowed. Allowed: ${ALLOWED_ENTITIES.join(', ')}` }, { status: 400 });
  }

  try {
    let data;
    if (Object.keys(filters).length > 0) {
      data = await base44.asServiceRole.entities[entity].filter(filters, sort, limit);
    } else {
      data = await base44.asServiceRole.entities[entity].list(sort, limit);
    }

    return Response.json({ entity, count: data.length, data });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
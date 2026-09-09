import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Backend function used by the Data Analyst AI agent to query business data.
// Accepts: { entity, filters, sort, limit, search, search_fields }
// - filters: exact-match key/value pairs
// - search: a text string to search for (case-insensitive substring match)
// - search_fields: array of field names to search in (e.g. ["description", "notes", "title"])
//   if omitted, searches across all string fields

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  // Block client-portal / low-privilege users from bulk data access
  if (!['admin', 'manager', 'technician', 'billing', 'sales'].includes(user.role)) {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json();
  const { entity, filters = {}, sort = '-created_date', limit = 5000, search, search_fields } = body;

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

    // Apply text search if provided
    if (search && search.trim()) {
      const term = search.trim().toLowerCase();
      data = data.filter(record => {
        const fieldsToSearch = search_fields && search_fields.length > 0
          ? search_fields
          : Object.keys(record).filter(k => typeof record[k] === 'string');

        return fieldsToSearch.some(field => {
          const val = record[field];
          if (typeof val === 'string') return val.toLowerCase().includes(term);
          if (Array.isArray(val)) return val.some(v => typeof v === 'string' && v.toLowerCase().includes(term));
          if (typeof val === 'object' && val !== null) return JSON.stringify(val).toLowerCase().includes(term);
          return false;
        });
      });
    }

    return Response.json({ entity, count: data.length, data });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const RECOVERY_ENTITIES = ['Ticket', 'Invoice', 'Client', 'Asset', 'Product', 'Quote', 'ClientContact', 'TimeLog', 'TicketNote', 'PartsOrder'];

// Parse a CSV string into array of objects
function parseCSV(text) {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  if (lines.length < 2) return [];

  const parseRow = (line) => {
    const fields = [];
    let cur = '';
    let inQuote = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuote) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQuote = false;
        else cur += ch;
      } else {
        if (ch === '"') inQuote = true;
        else if (ch === ',') { fields.push(cur); cur = ''; }
        else cur += ch;
      }
    }
    fields.push(cur);
    return fields;
  };

  const headers = parseRow(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const vals = parseRow(lines[i]);
    const obj = {};
    headers.forEach((h, idx) => {
      const v = vals[idx] ?? '';
      obj[h.trim()] = v;
    });
    rows.push(obj);
  }
  return rows;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden — admin only' }, { status: 403 });
    }
  } catch {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body = {};
  try { body = await req.json(); } catch {}

  const { entity, file_url, mode = 'update_only' } = body;
  // mode: 'update_only' = only update existing records by id
  //       'upsert'      = update existing + create new (no id)

  if (!entity || !RECOVERY_ENTITIES.includes(entity)) {
    return Response.json({ error: `Invalid entity. Allowed: ${RECOVERY_ENTITIES.join(', ')}` }, { status: 400 });
  }
  if (!file_url) {
    return Response.json({ error: 'file_url is required' }, { status: 400 });
  }

  // Fetch the CSV file
  const csvRes = await fetch(file_url);
  if (!csvRes.ok) return Response.json({ error: 'Could not fetch CSV file' }, { status: 400 });
  const csvText = await csvRes.text();
  const rows = parseCSV(csvText);

  if (rows.length === 0) return Response.json({ error: 'No data rows found in CSV' }, { status: 400 });

  let updated = 0;
  let created = 0;
  let skipped = 0;
  const errors = [];

  for (const row of rows) {
    const { id, created_date, updated_date, created_by_id, ...fields } = row;

    // Clean up empty string values — treat as null
    const cleanFields = {};
    for (const [k, v] of Object.entries(fields)) {
      cleanFields[k] = v === '' ? null : v;
    }

    if (id) {
      // Update existing record
      try {
        await base44.asServiceRole.entities[entity].update(id, cleanFields);
        updated++;
      } catch (e) {
        errors.push(`Row id=${id}: ${e.message}`);
        skipped++;
      }
    } else if (mode === 'upsert') {
      // Create new record
      try {
        await base44.asServiceRole.entities[entity].create(cleanFields);
        created++;
      } catch (e) {
        errors.push(`New row: ${e.message}`);
        skipped++;
      }
    } else {
      skipped++;
    }
  }

  return Response.json({
    success: true,
    entity,
    total_rows: rows.length,
    updated,
    created,
    skipped,
    errors: errors.slice(0, 20), // cap error list
  });
});
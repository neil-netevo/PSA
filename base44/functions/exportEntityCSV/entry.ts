import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Entities available for CSV export/import (recovery-focused)
const RECOVERY_ENTITIES = ['Ticket', 'Invoice', 'Client', 'Asset', 'Product', 'Quote', 'ClientContact', 'TimeLog', 'TicketNote', 'PartsOrder'];

function toCSV(records) {
  if (!records || records.length === 0) return '';

  // Collect all keys from all records (flat only — skip nested objects/arrays)
  const allKeys = new Set();
  for (const r of records) {
    for (const k of Object.keys(r)) {
      const v = r[k];
      if (v === null || v === undefined || typeof v !== 'object') allKeys.add(k);
      else if (Array.isArray(v) && v.every(x => typeof x !== 'object')) allKeys.add(k); // simple arrays ok
    }
  }
  // Always put id first
  const keys = ['id', ...Array.from(allKeys).filter(k => k !== 'id')];

  const escape = (val) => {
    if (val === null || val === undefined) return '';
    const s = Array.isArray(val) ? val.join('|') : String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  };

  const header = keys.join(',');
  const rows = records.map(r => keys.map(k => escape(r[k])).join(','));
  return [header, ...rows].join('\n');
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (user && user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
  } catch { /* scheduler */ }

  let body = {};
  try { body = await req.json(); } catch {}

  const { entity } = body;

  if (!entity || !RECOVERY_ENTITIES.includes(entity)) {
    return Response.json({ error: `Invalid entity. Allowed: ${RECOVERY_ENTITIES.join(', ')}` }, { status: 400 });
  }

  const records = await base44.asServiceRole.entities[entity].list('-created_date', 2000);
  const csv = toCSV(records);
  const filename = `${entity}-export-${new Date().toISOString().slice(0, 10)}.csv`;
  const file = new File([csv], filename, { type: 'text/csv' });
  const uploadRes = await base44.asServiceRole.integrations.Core.UploadFile({ file });

  return Response.json({
    success: true,
    entity,
    count: records.length,
    file_url: uploadRes.file_url,
    filename,
  });
});
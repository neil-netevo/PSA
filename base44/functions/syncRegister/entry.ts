import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Parses CSV text into array of objects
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

  const headers = parseRow(lines[0]).map(h => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const vals = parseRow(lines[i]);
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = (vals[idx] ?? '').trim(); });
    rows.push(obj);
  }
  return rows;
}

function parseAmount(str) {
  if (!str) return null;
  const n = parseFloat(str.replace(/[£$€,\s]/g, ''));
  return isNaN(n) ? null : n;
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

  const { file_url } = body;
  if (!file_url) return Response.json({ error: 'file_url is required' }, { status: 400 });

  const csvRes = await fetch(file_url);
  if (!csvRes.ok) return Response.json({ error: 'Could not fetch CSV file' }, { status: 400 });
  const csvText = await csvRes.text();
  const rows = parseCSV(csvText);

  // Only process rows that have NO source_id (i.e. were added manually in the spreadsheet)
  const newRows = rows.filter(r => !r.source_id && r.action && r.client_name);

  let created_tickets = 0;
  let created_invoices = 0;
  let skipped = 0;
  const errors = [];

  // Build client lookup by name
  const allClients = await base44.asServiceRole.entities.Client.list('company_name', 5000);
  const clientByName = {};
  for (const c of allClients) {
    const name = (c.company_name || '').toLowerCase().trim();
    if (name) clientByName[name] = c.id;
  }

  // Get next ticket/invoice numbers
  let ticketCounter = 0;
  let invoiceCounter = 0;
  try {
    const res = await base44.asServiceRole.entities.Ticket.list('-ticket_number', 1);
    if (res[0]?.ticket_number) ticketCounter = parseInt(res[0].ticket_number.replace(/\D/g, '')) || 0;
  } catch {}
  try {
    const res = await base44.asServiceRole.entities.Invoice.list('-invoice_number', 1);
    if (res[0]?.invoice_number) invoiceCounter = parseInt(res[0].invoice_number.replace(/\D/g, '')) || 0;
  } catch {}

  for (const row of newRows) {
    const action = (row.action || '').toUpperCase().trim();
    const clientId = clientByName[(row.client_name || '').toLowerCase().trim()] || null;

    try {
      if (action === 'NEW_TICKET' || action === 'UPDATE_TICKET') {
        ticketCounter++;
        await base44.asServiceRole.entities.Ticket.create({
          ticket_number: `T${String(ticketCounter).padStart(4, '0')}`,
          title: row.title_description || 'Imported from register',
          status: row.status || 'Open',
          ticket_type: row.priority_type || 'Break/Fix Onsite',
          priority: 'Normal',
          assigned_to: row.assigned_to || '',
          client_id: clientId,
          description: row.notes || '',
        });
        created_tickets++;
      } else if (action === 'NEW_INVOICE') {
        invoiceCounter++;
        const amt = parseAmount(row.amount);
        await base44.asServiceRole.entities.Invoice.create({
          invoice_number: `INV${String(invoiceCounter).padStart(4, '0')}`,
          client_id: clientId,
          status: row.status || 'Draft',
          invoice_date: new Date().toISOString().slice(0, 10),
          total: amt || 0,
          subtotal: amt || 0,
          notes: row.notes || row.title_description || '',
          items: [],
        });
        created_invoices++;
      } else if (action === 'NOTE') {
        // Store as a client note if we have a client
        if (clientId) {
          await base44.asServiceRole.entities.ClientNote.create({
            client_id: clientId,
            note: row.title_description || row.notes || '',
            note_type: 'General',
          });
          created_tickets++; // reuse counter for notes
        } else {
          skipped++;
        }
      } else {
        skipped++;
      }
    } catch (e) {
      errors.push(`Row ${row.row_id || '?'} (${action}): ${e.message}`);
      skipped++;
    }
  }

  return Response.json({
    success: true,
    new_rows_found: newRows.length,
    created_tickets,
    created_invoices,
    skipped,
    errors: errors.slice(0, 20),
  });
});
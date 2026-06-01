import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Columns in the daily register (flat, human-readable)
// action: NEW_TICKET | UPDATE_TICKET | NEW_INVOICE | UPDATE_INVOICE | PAYMENT | NEW_CLIENT | NOTE
const COLUMNS = [
  'row_id', 'logged_at', 'action', 'ref_number', 'client_name', 'title_description',
  'status', 'priority_type', 'assigned_to', 'amount', 'notes', 'source_id'
];

function fmt(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt)) return '';
  return dt.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function escape(val) {
  if (val === null || val === undefined) return '';
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) return '"' + s.replace(/"/g, '""') + '"';
  return s;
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

  const { date_from, date_to, action: reqAction } = body;

  // Default: today
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const from = date_from || todayStr;
  const to = date_to || todayStr;

  const fromDt = new Date(from + 'T00:00:00');
  const toDt = new Date(to + 'T23:59:59');

  // Fetch all needed data in parallel
  const [allTickets, allInvoices, allClients] = await Promise.all([
    base44.asServiceRole.entities.Ticket.list('-created_date', 2000),
    base44.asServiceRole.entities.Invoice.list('-created_date', 2000),
    base44.asServiceRole.entities.Client.list('company_name', 5000),
  ]);

  const clientMap = {};
  for (const c of allClients) {
    clientMap[c.id] = c.company_name || `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.id;
  }

  const rows = [];
  let rowId = 1;

  // New tickets created in range
  for (const t of allTickets) {
    const d = new Date(t.created_date || '');
    if (d >= fromDt && d <= toDt) {
      rows.push({
        row_id: rowId++,
        logged_at: fmt(t.created_date),
        action: 'NEW_TICKET',
        ref_number: t.ticket_number || '',
        client_name: clientMap[t.client_id] || '',
        title_description: t.title || '',
        status: t.status || '',
        priority_type: t.ticket_type || '',
        assigned_to: t.assigned_to || '',
        amount: '',
        notes: t.description ? t.description.slice(0, 120) : '',
        source_id: t.id,
      });
    }
  }

  // Updated tickets in range (not newly created)
  for (const t of allTickets) {
    const created = new Date(t.created_date || '');
    const updated = new Date(t.updated_date || '');
    if (updated >= fromDt && updated <= toDt && !(created >= fromDt && created <= toDt)) {
      rows.push({
        row_id: rowId++,
        logged_at: fmt(t.updated_date),
        action: 'UPDATE_TICKET',
        ref_number: t.ticket_number || '',
        client_name: clientMap[t.client_id] || '',
        title_description: t.title || '',
        status: t.status || '',
        priority_type: t.ticket_type || '',
        assigned_to: t.assigned_to || '',
        amount: '',
        notes: '',
        source_id: t.id,
      });
    }
  }

  // New invoices in range
  for (const inv of allInvoices) {
    const d = new Date(inv.created_date || '');
    if (d >= fromDt && d <= toDt) {
      rows.push({
        row_id: rowId++,
        logged_at: fmt(inv.created_date),
        action: 'NEW_INVOICE',
        ref_number: inv.invoice_number || '',
        client_name: clientMap[inv.client_id] || '',
        title_description: `Invoice ${inv.invoice_number || ''} — ${inv.status || ''}`,
        status: inv.status || '',
        priority_type: inv.source_type || '',
        assigned_to: '',
        amount: inv.total != null ? `£${Number(inv.total).toFixed(2)}` : '',
        notes: inv.notes ? inv.notes.slice(0, 120) : '',
        source_id: inv.id,
      });
    }
  }

  // Payments received in range
  for (const inv of allInvoices) {
    for (const p of (inv.payments || [])) {
      const d = new Date(p.payment_date || '');
      if (d >= fromDt && d <= toDt) {
        rows.push({
          row_id: rowId++,
          logged_at: fmt(p.payment_date),
          action: 'PAYMENT',
          ref_number: inv.invoice_number || '',
          client_name: clientMap[inv.client_id] || '',
          title_description: `Payment on invoice ${inv.invoice_number || ''}`,
          status: 'Paid',
          priority_type: p.payment_type || '',
          assigned_to: '',
          amount: p.amount != null ? `£${Number(p.amount).toFixed(2)}` : '',
          notes: p.reference || '',
          source_id: inv.id,
        });
      }
    }
  }

  // New clients in range
  for (const c of allClients) {
    const d = new Date(c.created_date || '');
    if (d >= fromDt && d <= toDt) {
      rows.push({
        row_id: rowId++,
        logged_at: fmt(c.created_date),
        action: 'NEW_CLIENT',
        ref_number: c.client_ref || '',
        client_name: clientMap[c.id] || '',
        title_description: `${c.client_type || ''} — ${c.status || ''}`,
        status: c.status || '',
        priority_type: c.client_type || '',
        assigned_to: '',
        amount: '',
        notes: '',
        source_id: c.id,
      });
    }
  }

  // Sort by logged_at
  rows.sort((a, b) => a.logged_at.localeCompare(b.logged_at));

  // Re-number after sort
  rows.forEach((r, i) => { r.row_id = i + 1; });

  // Build CSV
  const header = COLUMNS.join(',');
  const csvRows = rows.map(r => COLUMNS.map(k => escape(r[k])).join(','));

  // Add blank "new entry" rows at the bottom so staff can type in offline work
  const blankRow = COLUMNS.map(k => k === 'row_id' ? '' : k === 'logged_at' ? fmt(new Date().toISOString()) : k === 'action' ? 'NEW_TICKET' : '').join(',');
  for (let i = 0; i < 20; i++) csvRows.push(blankRow);

  const csv = [header, ...csvRows].join('\n');

  const dateLabel = from === to ? from : `${from}_to_${to}`;
  const filename = `ClickIT-Register-${dateLabel}.csv`;
  const file = new File([csv], filename, { type: 'text/csv' });
  const uploadRes = await base44.asServiceRole.integrations.Core.UploadFile({ file });

  // Store in AppSetting
  await base44.asServiceRole.entities.AppSetting.create({
    key: `register_${todayStr}_${Date.now()}`,
    value: JSON.stringify({ url: uploadRes.file_url, date: todayStr, count: rows.length, filename }),
    category: 'operations_register',
  });

  // Keep last 30 registers
  try {
    const all = await base44.asServiceRole.entities.AppSetting.filter({ category: 'operations_register' });
    all.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    for (const old of all.slice(30)) {
      await base44.asServiceRole.entities.AppSetting.delete(old.id);
    }
  } catch (_) {}

  return Response.json({
    success: true,
    date_from: from,
    date_to: to,
    row_count: rows.length,
    file_url: uploadRes.file_url,
    filename,
  });
});
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { authorizeReportRequest } from '../../shared/schedulerAuth.ts';
import { companyFor, companyLine } from '../../shared/company.ts';

// End-of-day full snapshot (6pm) + merge-with-hourly mode.
// Also used for manual "generate CSV" from the UI.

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

const DEFAULT_NOTIFY_EMAIL = 'backup@netevo.co.uk';

async function getNotifyEmail(base44, override) {
  if (override) return override;
  try {
    const settings = await base44.asServiceRole.entities.AppSetting.filter({ key: 'ops_register_email' });
    if (settings.length > 0 && settings[0].value) return settings[0].value;
  } catch (_) {}
  return DEFAULT_NOTIFY_EMAIL;
}

async function buildRows(base44, fromDt, toDt) {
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

  for (const t of allTickets) {
    const d = new Date(t.created_date || '');
    if (d >= fromDt && d <= toDt) {
      rows.push({
        logged_at: fmt(t.created_date), action: 'NEW_TICKET',
        ref_number: t.ticket_number || '', client_name: clientMap[t.client_id] || '',
        title_description: t.title || '', status: t.status || '',
        priority_type: t.ticket_type || '', assigned_to: t.assigned_to || '',
        amount: '', notes: (t.description || '').slice(0, 120), source_id: t.id,
      });
    }
  }

  for (const t of allTickets) {
    const created = new Date(t.created_date || '');
    const updated = new Date(t.updated_date || '');
    if (updated >= fromDt && updated <= toDt && !(created >= fromDt && created <= toDt)) {
      rows.push({
        logged_at: fmt(t.updated_date), action: 'UPDATE_TICKET',
        ref_number: t.ticket_number || '', client_name: clientMap[t.client_id] || '',
        title_description: t.title || '', status: t.status || '',
        priority_type: t.ticket_type || '', assigned_to: t.assigned_to || '',
        amount: '', notes: '', source_id: t.id,
      });
    }
  }

  for (const inv of allInvoices) {
    const d = new Date(inv.created_date || '');
    if (d >= fromDt && d <= toDt) {
      rows.push({
        logged_at: fmt(inv.created_date), action: 'NEW_INVOICE',
        ref_number: inv.invoice_number || '', client_name: clientMap[inv.client_id] || '',
        title_description: `Invoice ${inv.invoice_number || ''} — ${inv.status || ''}`,
        status: inv.status || '', priority_type: inv.source_type || '', assigned_to: '',
        amount: inv.total != null ? `£${Number(inv.total).toFixed(2)}` : '',
        notes: (inv.notes || '').slice(0, 120), source_id: inv.id,
      });
    }
  }

  for (const inv of allInvoices) {
    for (const p of (inv.payments || [])) {
      const d = new Date(p.payment_date || '');
      if (d >= fromDt && d <= toDt) {
        rows.push({
          logged_at: fmt(p.payment_date), action: 'PAYMENT',
          ref_number: inv.invoice_number || '', client_name: clientMap[inv.client_id] || '',
          title_description: `Payment on invoice ${inv.invoice_number || ''}`,
          status: 'Paid', priority_type: p.payment_type || '', assigned_to: '',
          amount: p.amount != null ? `£${Number(p.amount).toFixed(2)}` : '',
          notes: p.reference || '', source_id: inv.id,
        });
      }
    }
  }

  for (const c of allClients) {
    const d = new Date(c.created_date || '');
    if (d >= fromDt && d <= toDt) {
      rows.push({
        logged_at: fmt(c.created_date), action: 'NEW_CLIENT',
        ref_number: c.client_ref || '', client_name: clientMap[c.id] || '',
        title_description: `${c.client_type || ''} — ${c.status || ''}`,
        status: c.status || '', priority_type: c.client_type || '', assigned_to: '',
        amount: '', notes: '', source_id: c.id,
      });
    }
  }

  rows.sort((a, b) => a.logged_at.localeCompare(b.logged_at));
  rows.forEach((r, i) => { r.row_id = i + 1; });
  return rows;
}

function rowsToCSV(rows, includeBlankRows = false) {
  const header = COLUMNS.join(',');
  const csvRows = rows.map(r => COLUMNS.map(k => escape(r[k])).join(','));
  if (includeBlankRows) {
    const blankRow = COLUMNS.map(() => '').join(',');
    for (let i = 0; i < 20; i++) csvRows.push(blankRow);
  }
  return [header, ...csvRows].join('\n');
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let body = {};
  try { body = await req.json(); } catch {}

  const authError = await authorizeReportRequest(base44, body);
  if (authError) return authError;

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);

  const {
    date_from,
    date_to,
    mode = 'manual', // 'eod' | 'manual' | 'merge'
    notify_email: notifyEmailOverride,
  } = body;

  const notifyEmail = await getNotifyEmail(base44, notifyEmailOverride);

  const from = date_from || todayStr;
  const to = date_to || todayStr;
  const fromDt = new Date(from + 'T00:00:00');
  const toDt = new Date(to + 'T23:59:59');

  // --- MERGE MODE: combine last EOD snapshot CSV with all hourly snapshots since ---
  if (mode === 'merge') {
    // Load last EOD snapshot
    const eodSettings = await base44.asServiceRole.entities.AppSetting.filter({ category: 'eod_snapshot' });
    eodSettings.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));

    if (eodSettings.length === 0) {
      return Response.json({ error: 'No EOD snapshot found to merge with' }, { status: 404 });
    }

    const eodMeta = JSON.parse(eodSettings[0].value);

    // Fetch the EOD CSV
    const eodRes = await fetch(eodMeta.file_url);
    const eodCSV = await eodRes.text();

    // Load all hourly snapshots since the EOD
    const hourlySettings = await base44.asServiceRole.entities.AppSetting.filter({ category: 'hourly_snapshot' });
    const eodTime = new Date(eodMeta.generated_at || eodSettings[0].created_date);
    const relevantHourly = hourlySettings.filter(h => new Date(h.created_date) > eodTime);
    relevantHourly.sort((a, b) => new Date(a.created_date) - new Date(b.created_date));

    // Collect all source_ids from EOD to avoid duplicates
    const eodLines = eodCSV.split('\n');
    const existingSourceIds = new Set();
    const headers = eodLines[0]?.split(',') || [];
    const srcIdx = headers.indexOf('source_id');
    for (let i = 1; i < eodLines.length; i++) {
      const cols = eodLines[i].split(',');
      if (cols[srcIdx]) existingSourceIds.add(cols[srcIdx].trim().replace(/"/g, ''));
    }

    // Build new rows from hourly snapshots
    const newRows = [];
    let rowId = eodLines.length; // continue numbering

    for (const h of relevantHourly) {
      try {
        const meta = JSON.parse(h.value);
        const signedRes = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: meta.file_uri, expires_in: 300 });
        const dataRes = await fetch(signedRes.signed_url);
        const snap = await dataRes.json();

        for (const t of (snap.tickets || [])) {
          if (!existingSourceIds.has(t.id)) {
            existingSourceIds.add(t.id);
            newRows.push(COLUMNS.map(k => {
              const map = {
                row_id: rowId++, logged_at: fmt(t.updated), action: t.is_new ? 'NEW_TICKET' : 'UPDATE_TICKET',
                ref_number: t.num, client_name: t.client, title_description: t.title,
                status: t.status, priority_type: t.type, assigned_to: t.assigned,
                amount: '', notes: '', source_id: t.id,
              };
              return escape(map[k]);
            }).join(','));
          }
        }

        for (const inv of (snap.invoices || [])) {
          if (inv.is_new && !existingSourceIds.has(inv.id)) {
            existingSourceIds.add(inv.id);
            newRows.push(COLUMNS.map(k => {
              const map = {
                row_id: rowId++, logged_at: fmt(inv.updated), action: 'NEW_INVOICE',
                ref_number: inv.num, client_name: inv.client,
                title_description: `Invoice ${inv.num}`, status: inv.status,
                priority_type: '', assigned_to: '',
                amount: `£${Number(inv.total || 0).toFixed(2)}`, notes: '', source_id: inv.id,
              };
              return escape(map[k]);
            }).join(','));
          }
        }

        for (const p of (snap.payments || [])) {
          newRows.push(COLUMNS.map(k => {
            const map = {
              row_id: rowId++, logged_at: fmt(p.date), action: 'PAYMENT',
              ref_number: p.inv_num, client_name: p.client,
              title_description: `Payment on invoice ${p.inv_num}`,
              status: 'Paid', priority_type: p.method, assigned_to: '',
              amount: `£${Number(p.amount || 0).toFixed(2)}`, notes: '', source_id: '',
            };
            return escape(map[k]);
          }).join(','));
        }
      } catch (_) {}
    }

    const mergedCSV = newRows.length > 0
      ? eodCSV.trimEnd() + '\n' + newRows.join('\n')
      : eodCSV;

    const dateLabel = todayStr;
    const filename = `Register-MERGED-${dateLabel}.csv`;
    const file = new File([mergedCSV], filename, { type: 'text/csv' });
    const uploadRes = await base44.asServiceRole.integrations.Core.UploadFile({ file });

    // Email merged file
    try {
      await base44.asServiceRole.integrations.Core.SendEmail({
        to: notifyEmail, from_name: `${(await companyFor(base44)).company_trading_name} Ops Register`,
        subject: `Merged Register — ${todayStr}`,
        body: `<h3 style="color:#7c3aed">Merged Operations Register — ${todayStr}</h3>
<p style="font-family:Arial,sans-serif;font-size:13px">EOD snapshot merged with ${relevantHourly.length} hourly snapshot(s). ${newRows.length} new rows added.</p>
<p><a href="${uploadRes.file_url}" style="background:#7c3aed;color:white;padding:8px 16px;border-radius:6px;text-decoration:none;font-family:Arial,sans-serif">Download Merged CSV</a></p>`,
      });
    } catch (_) {}

    return Response.json({
      success: true, mode: 'merge', date: todayStr,
      eod_date: eodMeta.date || todayStr,
      hourly_snapshots_merged: relevantHourly.length,
      new_rows_added: newRows.length,
      file_url: uploadRes.file_url, filename,
    });
  }

  // --- EOD or MANUAL mode: full snapshot ---
  const rows = await buildRows(base44, fromDt, toDt);
  const csv = rowsToCSV(rows, true); // include blank rows for offline editing

  const dateLabel = from === to ? from : `${from}_to_${to}`;
  const filename = mode === 'eod'
    ? `EOD-${dateLabel}.csv`
    : `Register-${dateLabel}.csv`;

  const file = new File([csv], filename, { type: 'text/csv' });
  const uploadRes = await base44.asServiceRole.integrations.Core.UploadFile({ file });

  const meta = {
    url: uploadRes.file_url, date: todayStr,
    generated_at: now.toISOString(),
    count: rows.length, filename, mode,
  };

  if (mode === 'eod') {
    // Store as EOD snapshot (for hourly diff baseline)
    await base44.asServiceRole.entities.AppSetting.create({
      key: `eod_${todayStr}`,
      value: JSON.stringify(meta),
      category: 'eod_snapshot',
    });
    // Keep last 14 EOD snapshots
    try {
      const all = await base44.asServiceRole.entities.AppSetting.filter({ category: 'eod_snapshot' });
      all.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      for (const old of all.slice(14)) await base44.asServiceRole.entities.AppSetting.delete(old.id);
    } catch (_) {}
  } else {
    // Manual — store in operations_register category
    await base44.asServiceRole.entities.AppSetting.create({
      key: `register_${todayStr}_${Date.now()}`,
      value: JSON.stringify(meta),
      category: 'operations_register',
    });
    try {
      const all = await base44.asServiceRole.entities.AppSetting.filter({ category: 'operations_register' });
      all.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      for (const old of all.slice(30)) await base44.asServiceRole.entities.AppSetting.delete(old.id);
    } catch (_) {}
  }

  // Email the file
  try {
    const subject = mode === 'eod'
      ? `EOD Operations Register — ${from}`
      : `Operations Register — ${from}${from !== to ? ' to ' + to : ''}`;
    const color = mode === 'eod' ? '#ea580c' : '#1d4ed8';
    await base44.asServiceRole.integrations.Core.SendEmail({
      to: notifyEmail, from_name: `${(await companyFor(base44)).company_trading_name} Ops Register`,
      subject,
      body: `<h3 style="color:${color}">${subject}</h3>
<p style="font-family:Arial,sans-serif;font-size:13px">${rows.length} transactions captured.</p>
<p><a href="${uploadRes.file_url}" style="background:${color};color:white;padding:8px 16px;border-radius:6px;text-decoration:none;font-family:Arial,sans-serif">Download CSV</a></p>
<p style="color:#64748b;font-size:11px;margin-top:12px">Generated ${new Date().toLocaleString('en-GB')} — ${(await companyFor(base44)).company_trading_name} Ops Register</p>`,
    });
  } catch (_) {}

  return Response.json({
    success: true, mode, date_from: from, date_to: to,
    row_count: rows.length, file_url: uploadRes.file_url, filename,
  });
});
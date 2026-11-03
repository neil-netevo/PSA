import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { authorizeReportRequest } from '../../shared/schedulerAuth.ts';
import { companyFor, companyLine } from '../../shared/company.ts';

// Format a date string as DD/MM/YYYY
function fmt(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt)) return d;
  return `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()}`;
}

// Pad a string to fixed width for plain-text tables
function pad(str, len) {
  const s = String(str ?? '');
  return s.length >= len ? s.slice(0, len) : s + ' '.repeat(len - s.length);
}

function txtTable(rows, cols) {
  if (rows.length === 0) return '  (none)\n';
  const widths = cols.map(c => Math.max(c.label.length, ...rows.map(r => String(r[c.key] ?? '').length)));
  const sep = '  ' + widths.map(w => '-'.repeat(w)).join('  ') + '\n';
  const header = '  ' + cols.map((c, i) => pad(c.label, widths[i])).join('  ') + '\n';
  const body = rows.map(r => '  ' + cols.map((c, i) => pad(r[c.key] ?? '', widths[i])).join('  ')).join('\n') + '\n';
  return header + sep + body;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  let body = {};
  try { body = await req.json(); } catch {}

  const authError = await authorizeReportRequest(base44, body);
  if (authError) return authError;

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const displayDate = fmt(todayStr);
  const dayName = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][now.getDay()];

  // Fetch data in parallel
  const [allTickets, allInvoices, allRecurring, allClients, allUsers, snapshotSettings] = await Promise.all([
    base44.asServiceRole.entities.Ticket.list('-created_date', 2000),
    base44.asServiceRole.entities.Invoice.list('-invoice_date', 2000),
    base44.asServiceRole.entities.RecurringSchedule.list('next_run_date', 1000),
    base44.asServiceRole.entities.Client.list('company_name', 5000),
    base44.asServiceRole.entities.UserPermission.list('user_email', 100),
    base44.asServiceRole.entities.AppSetting.filter({ category: 'weekly_snapshot' }),
  ]);

  // Build client map
  const clientMap = {};
  for (const c of allClients) clientMap[c.id] = c.company_name || `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.id;

  // Get the most recent Monday snapshot (data stored as a private file)
  snapshotSettings.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
  let snapshot = null;
  try {
    if (snapshotSettings[0]) {
      const meta = JSON.parse(snapshotSettings[0].value);
      if (meta.snapshot_uri) {
        // Fetch full snapshot data from private file
        const signedRes = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: meta.snapshot_uri, expires_in: 300 });
        const dataRes = await fetch(signedRes.signed_url);
        snapshot = await dataRes.json();
      } else if (meta.date) {
        // Legacy: small snapshot stored inline
        snapshot = meta;
      }
    }
  } catch (_) {}

  // Filter to today
  const todayTickets = allTickets.filter(t => (t.created_date || '').startsWith(todayStr));
  const todayUpdatedTickets = allTickets.filter(t =>
    (t.updated_date || '').startsWith(todayStr) &&
    !(t.created_date || '').startsWith(todayStr)
  );
  const todayInvoices = allInvoices.filter(i => (i.invoice_date || '').startsWith(todayStr));

  // Payments made today
  const todayPayments = [];
  for (const inv of allInvoices) {
    for (const p of (inv.payments || [])) {
      if ((p.payment_date || '').startsWith(todayStr)) {
        todayPayments.push({
          invoice_number: inv.invoice_number || '',
          client: clientMap[inv.client_id] || '-',
          amount: `£${parseFloat(p.amount || 0).toFixed(2)}`,
          method: p.payment_type || '',
          reference: p.reference || '',
        });
      }
    }
  }

  const totalRevenue = todayPayments.reduce((s, p) => s + parseFloat(p.amount.replace('£','') || 0), 0);

  // Outstanding invoices (as of today)
  const todayDate = new Date(todayStr);
  const outstandingInvoices = allInvoices.filter(i => !['Paid', 'Cancelled', 'Write-off'].includes(i.status));
  const overdueInvoices = outstandingInvoices.filter(i => i.due_date && new Date(i.due_date) < todayDate);
  const overdueTotal = overdueInvoices.reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0);

  // Recurring schedules ran today + due this week
  const weekEnd = new Date(todayStr);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const ranToday = allRecurring.filter(r => (r.last_run_date || '').startsWith(todayStr));
  const dueThisWeek = allRecurring.filter(r => {
    if (!r.next_run_date || !r.is_active) return false;
    const d = new Date(r.next_run_date);
    return d >= todayDate && d <= weekEnd;
  });

  // --- Diff vs Monday snapshot ---
  let diffLines = [];
  let diffHtmlRows = '';
  if (snapshot && snapshot.tickets) {
    const CLOSED = ['Resolved', 'Closed', 'Cancelled', 'Complete', 'Completed', 'Done'];

    // Ticket diff
    const ticketSnapshotIds = new Set(snapshot.ticket_ids || snapshot.tickets.map(t => t.id));
    const ticketSnapshotMap = {};
    for (const t of (snapshot.tickets || [])) ticketSnapshotMap[t.id] = t;
    const newTicketsSince = allTickets.filter(t => !ticketSnapshotIds.has(t.id));
    const resolvedSince = allTickets.filter(t =>
      ticketSnapshotIds.has(t.id) &&
      CLOSED.some(s => (t.status || '').toLowerCase() === s.toLowerCase()) &&
      !CLOSED.some(s => (ticketSnapshotMap[t.id]?.status || '').toLowerCase() === s.toLowerCase())
    );
    const statusChanged = allTickets.filter(t => {
      if (!ticketSnapshotIds.has(t.id)) return false;
      if (CLOSED.some(s => (t.status || '').toLowerCase() === s.toLowerCase())) return false;
      return ticketSnapshotMap[t.id] && ticketSnapshotMap[t.id].status !== t.status;
    });

    // Invoice diff
    const invSnapshotIds = new Set(snapshot.invoice_ids || snapshot.invoices?.map(i => i.id) || []);
    const invSnapshotMap = {};
    for (const i of (snapshot.invoices || [])) invSnapshotMap[i.id] = i;
    const newInvoicesSince = outstandingInvoices.filter(i => !invSnapshotIds.has(i.id));
    const paidSince = allInvoices.filter(i =>
      invSnapshotIds.has(i.id) && ['Paid', 'Write-off'].includes(i.status) &&
      !['Paid', 'Write-off'].includes(invSnapshotMap[i.id]?.status || '')
    );
    const invDelta = outstandingInvoices.length - (snapshot.outstanding_invoices || invSnapshotIds.size);

    diffLines.push('');
    diffLines.push('='.repeat(72));
    diffLines.push(`  CHANGES SINCE MONDAY SNAPSHOT (${snapshot.date})`);
    diffLines.push('='.repeat(72));
    diffLines.push('');
    diffLines.push('  TICKET CHANGES');
    diffLines.push(`  New Tickets This Week    : ${newTicketsSince.length}`);
    diffLines.push(`  Resolved / Closed        : ${resolvedSince.length}`);
    diffLines.push(`  Status Changes           : ${statusChanged.length}`);
    diffLines.push('');
    if (newTicketsSince.length > 0) {
      diffLines.push(`  New Tickets (${newTicketsSince.length}):`);
      diffLines.push('');
      diffLines.push(txtTable(newTicketsSince.map(t => ({
        num: t.ticket_number || '', title: (t.title || '').slice(0, 38),
        client: (clientMap[t.client_id] || '-').slice(0, 22),
        status: (t.status || '').slice(0, 18), assigned: (t.assigned_to || '').slice(0, 18),
      })), [
        { key: 'num', label: 'Ticket #' }, { key: 'title', label: 'Title' },
        { key: 'client', label: 'Client' }, { key: 'status', label: 'Status' }, { key: 'assigned', label: 'Assigned' },
      ]));
    }
    if (resolvedSince.length > 0) {
      diffLines.push(`  Resolved/Closed (${resolvedSince.length}):`);
      diffLines.push('');
      diffLines.push(txtTable(resolvedSince.map(t => ({
        num: t.ticket_number || '', title: (t.title || '').slice(0, 38),
        client: (clientMap[t.client_id] || '-').slice(0, 22), status: t.status || '',
      })), [
        { key: 'num', label: 'Ticket #' }, { key: 'title', label: 'Title' },
        { key: 'client', label: 'Client' }, { key: 'status', label: 'Status' },
      ]));
    }
    if (statusChanged.length > 0) {
      diffLines.push(`  Status Changes (${statusChanged.length}):`);
      diffLines.push('');
      diffLines.push(txtTable(statusChanged.map(t => ({
        num: t.ticket_number || '', title: (t.title || '').slice(0, 32),
        client: (clientMap[t.client_id] || '-').slice(0, 20),
        was: (ticketSnapshotMap[t.id]?.status || '').slice(0, 18), now: (t.status || '').slice(0, 18),
      })), [
        { key: 'num', label: 'Ticket #' }, { key: 'title', label: 'Title' },
        { key: 'client', label: 'Client' }, { key: 'was', label: 'Was' }, { key: 'now', label: 'Now' },
      ]));
    }
    diffLines.push('  INVOICE CHANGES');
    diffLines.push(`  New Outstanding Since Mon : ${newInvoicesSince.length}`);
    diffLines.push(`  Paid / Cleared This Week : ${paidSince.length}`);
    diffLines.push(`  Outstanding Balance Δ    : ${invDelta >= 0 ? '+' : ''}${invDelta} invoices`);
    diffLines.push('');
    if (paidSince.length > 0) {
      diffLines.push(`  Paid/Cleared (${paidSince.length}):`);
      diffLines.push('');
      diffLines.push(txtTable(paidSince.map(i => ({
        num: i.invoice_number || '', client: (clientMap[i.client_id] || '-').slice(0, 28),
        total: `£${(i.total || 0).toFixed(2)}`, status: i.status || '',
      })), [
        { key: 'num', label: 'Invoice #' }, { key: 'client', label: 'Client' },
        { key: 'total', label: 'Total' }, { key: 'status', label: 'Status' },
      ]));
    }

    diffHtmlRows = `
<h3 style="color:#7c3aed;margin-top:20px">Changes Since Monday (${snapshot.date})</h3>
<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px">
  <tr><td style="padding:4px 12px;background:#f1f5f9;font-weight:bold">New Tickets</td><td style="padding:4px 12px">${newTicketsSince.length}</td></tr>
  <tr><td style="padding:4px 12px;background:#f1f5f9;font-weight:bold">Resolved/Closed</td><td style="padding:4px 12px;color:#16a34a">${resolvedSince.length}</td></tr>
  <tr><td style="padding:4px 12px;background:#f1f5f9;font-weight:bold">New Invoices</td><td style="padding:4px 12px">${newInvoicesSince.length}</td></tr>
  <tr><td style="padding:4px 12px;background:#f1f5f9;font-weight:bold">Invoices Paid/Cleared</td><td style="padding:4px 12px;color:#16a34a">${paidSince.length}</td></tr>
</table>`;
  }

  // Build plain-text report (readable in any text editor, browser, or printed)
  const lines = [
    '='.repeat(72),
    `  DAILY WORK LOG — ${dayName.toUpperCase()} ${displayDate}`,
    `  Generated: ${fmt(now.toISOString())} ${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`,
    '='.repeat(72),
    '',
    '  SUMMARY',
    '  -------',
    `  Tickets Created Today  : ${todayTickets.length}`,
    `  Tickets Updated Today  : ${todayUpdatedTickets.length}`,
    `  Invoices Raised Today  : ${todayInvoices.length}`,
    `  Payments Received      : ${todayPayments.length}`,
    `  Revenue Today          : £${totalRevenue.toFixed(2)}`,
    `  Outstanding Invoices   : ${outstandingInvoices.length}`,
    `  Overdue Invoices       : ${overdueInvoices.length}  (£${overdueTotal.toFixed(2)})`,
    `  Recurring Ran Today    : ${ranToday.length}`,
    `  Recurring Due This Week: ${dueThisWeek.length}`,
    '',
    '='.repeat(72),
    `  TICKETS CREATED TODAY (${todayTickets.length})`,
    '='.repeat(72),
    '',
    txtTable(todayTickets.map(t => ({
      num: t.ticket_number || '',
      title: (t.title || '').slice(0, 40),
      client: (clientMap[t.client_id] || '-').slice(0, 25),
      type: (t.ticket_type || '').slice(0, 20),
      priority: t.priority || '',
      status: (t.status || '').slice(0, 20),
      assigned: (t.assigned_to || '').slice(0, 20),
    })), [
      { key: 'num', label: 'Ticket #' },
      { key: 'title', label: 'Title' },
      { key: 'client', label: 'Client' },
      { key: 'type', label: 'Type' },
      { key: 'priority', label: 'Priority' },
      { key: 'status', label: 'Status' },
      { key: 'assigned', label: 'Assigned To' },
    ]),
    '='.repeat(72),
    `  TICKETS UPDATED TODAY (${todayUpdatedTickets.length})`,
    '='.repeat(72),
    '',
    txtTable(todayUpdatedTickets.map(t => ({
      num: t.ticket_number || '',
      title: (t.title || '').slice(0, 40),
      client: (clientMap[t.client_id] || '-').slice(0, 25),
      status: (t.status || '').slice(0, 20),
      assigned: (t.assigned_to || '').slice(0, 20),
    })), [
      { key: 'num', label: 'Ticket #' },
      { key: 'title', label: 'Title' },
      { key: 'client', label: 'Client' },
      { key: 'status', label: 'Status' },
      { key: 'assigned', label: 'Assigned To' },
    ]),
    '='.repeat(72),
    `  INVOICES RAISED TODAY (${todayInvoices.length})`,
    '='.repeat(72),
    '',
    txtTable(todayInvoices.map(i => ({
      invoice: i.invoice_number || '',
      client: (clientMap[i.client_id] || '-').slice(0, 30),
      total: `£${parseFloat(i.total || 0).toFixed(2)}`,
      status: i.status || '',
      due: fmt(i.due_date),
    })), [
      { key: 'invoice', label: 'Invoice #' },
      { key: 'client', label: 'Client' },
      { key: 'total', label: 'Total' },
      { key: 'status', label: 'Status' },
      { key: 'due', label: 'Due Date' },
    ]),
    '='.repeat(72),
    `  PAYMENTS RECEIVED TODAY (${todayPayments.length})`,
    '='.repeat(72),
    '',
    txtTable(todayPayments, [
      { key: 'invoice_number', label: 'Invoice #' },
      { key: 'client', label: 'Client' },
      { key: 'amount', label: 'Amount' },
      { key: 'method', label: 'Method' },
      { key: 'reference', label: 'Reference' },
    ]),
    '='.repeat(72),
    `  OVERDUE INVOICES (${overdueInvoices.length})  —  Total: £${overdueTotal.toFixed(2)}`,
    '='.repeat(72),
    '',
    txtTable(
      overdueInvoices
        .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
        .map(i => ({
          num: i.invoice_number || '',
          client: (clientMap[i.client_id] || '-').slice(0, 28),
          balance: `£${Math.max(0, (i.total || 0) - (i.amount_paid || 0)).toFixed(2)}`,
          due: fmt(i.due_date),
          days: (() => { const d = Math.floor((todayDate - new Date(i.due_date)) / 86400000); return `${d}d`; })(),
          status: i.status || '',
        })),
      [
        { key: 'num', label: 'Invoice #' },
        { key: 'client', label: 'Client' },
        { key: 'balance', label: 'Balance' },
        { key: 'due', label: 'Due Date' },
        { key: 'days', label: 'Overdue' },
        { key: 'status', label: 'Status' },
      ]
    ),
    '='.repeat(72),
    `  RECURRING SCHEDULES — RAN TODAY (${ranToday.length})  |  DUE THIS WEEK (${dueThisWeek.length})`,
    '='.repeat(72),
    '',
    ranToday.length > 0 ? '  Ran Today:\n' + txtTable(
      ranToday.map(r => ({
        name: (r.name || '').slice(0, 35),
        client: (clientMap[r.client_id] || '-').slice(0, 25),
        type: r.reference_entity_type || '',
        freq: `${r.interval > 1 ? r.interval + 'x ' : ''}${r.frequency || ''}`,
      })),
      [
        { key: 'name', label: 'Schedule' },
        { key: 'client', label: 'Client' },
        { key: 'type', label: 'Type' },
        { key: 'freq', label: 'Frequency' },
      ]
    ) : '  (none ran today)\n',
    dueThisWeek.length > 0 ? '  Due This Week:\n' + txtTable(
      dueThisWeek.map(r => ({
        name: (r.name || '').slice(0, 35),
        client: (clientMap[r.client_id] || '-').slice(0, 25),
        type: r.reference_entity_type || '',
        next: fmt(r.next_run_date),
      })),
      [
        { key: 'name', label: 'Schedule' },
        { key: 'client', label: 'Client' },
        { key: 'type', label: 'Type' },
        { key: 'next', label: 'Next Run' },
      ]
    ) : '  (none due this week)\n',
    ...diffLines,
    '',
    '='.repeat(72),
    '  END OF DAILY WORK LOG',
    '  This file can be printed or read offline in any text editor.',
    '='.repeat(72),
  ];

  const reportText = lines.join('\n');

  // Upload as plain .txt (readable everywhere, no special software needed)
  const txtFile = new File([reportText], `worklog-${todayStr}.txt`, { type: 'text/plain' });
  const uploadRes = await base44.asServiceRole.integrations.Core.UploadFile({ file: txtFile });
  const fileUrl = uploadRes.file_url;

  // Store in AppSetting
  await base44.asServiceRole.entities.AppSetting.create({
    key: `worklog_${todayStr}`,
    value: JSON.stringify({
      url: fileUrl,
      date: todayStr,
      summary: {
        tickets_created: todayTickets.length,
        tickets_updated: todayUpdatedTickets.length,
        invoices: todayInvoices.length,
        payments: todayPayments.length,
        revenue: totalRevenue.toFixed(2),
      },
    }),
    category: 'worklog',
  });

  // Keep last 30 worklogs
  try {
    const allLogs = await base44.asServiceRole.entities.AppSetting.filter({ category: 'worklog' });
    allLogs.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    for (const old of allLogs.slice(30)) {
      await base44.asServiceRole.entities.AppSetting.delete(old.id);
    }
  } catch (_) {}

  const emailSetting = await base44.asServiceRole.entities.AppSetting.filter({ key: 'daily_worklog_email' });
  const adminEmails = (emailSetting.length > 0 && emailSetting[0].value)
    ? [emailSetting[0].value]
    : (snapshotSettings.find(s => s.key === 'ops_register_email')?.value ? [snapshotSettings.find(s => s.key === 'ops_register_email').value] : []);

  const emailBody = `
<h2 style="color:#1e40af">Daily Work Log — ${dayName} ${displayDate}</h2>
<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold">Tickets Created</td><td style="padding:6px 12px">${todayTickets.length}</td></tr>
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold">Tickets Updated</td><td style="padding:6px 12px">${todayUpdatedTickets.length}</td></tr>
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold">Invoices Raised</td><td style="padding:6px 12px">${todayInvoices.length}</td></tr>
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold">Payments Received</td><td style="padding:6px 12px">${todayPayments.length}</td></tr>
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold;color:#16a34a">Revenue Today</td><td style="padding:6px 12px;color:#16a34a;font-weight:bold">£${totalRevenue.toFixed(2)}</td></tr>
  <tr><td style="padding:6px 12px;background:#fef2f2;font-weight:bold;color:#dc2626">Overdue Invoices</td><td style="padding:6px 12px;color:#dc2626;font-weight:bold">${overdueInvoices.length} (£${overdueTotal.toFixed(2)})</td></tr>
  <tr><td style="padding:6px 12px;background:#fefce8;font-weight:bold;color:#ca8a04">Recurring Due This Week</td><td style="padding:6px 12px;color:#ca8a04;font-weight:bold">${dueThisWeek.length}</td></tr>
</table>
${diffHtmlRows}
<p style="margin-top:16px">
  <a href="${fileUrl}" style="background:#1d4ed8;color:white;padding:8px 16px;border-radius:6px;text-decoration:none;font-family:Arial,sans-serif">Download Full Report (Plain Text)</a>
</p>
<p style="color:#64748b;font-size:12px;margin-top:12px">Generated ${dayName} 17:30 — ${(await companyFor(base44)).company_trading_name} Work Log System</p>
`.trim();

  for (const email of adminEmails) {
    try {
      await base44.asServiceRole.integrations.Core.SendEmail({
        to: email,
        from_name: `${(await companyFor(base44)).company_trading_name} Work Log`,
        subject: `Daily Work Log — ${dayName} ${displayDate}`,
        body: emailBody,
      });
    } catch (_) {}
  }

  return Response.json({
    success: true,
    date: todayStr,
    file_url: fileUrl,
    summary: {
      tickets_created: todayTickets.length,
      tickets_updated: todayUpdatedTickets.length,
      invoices: todayInvoices.length,
      payments: todayPayments.length,
      revenue: `£${totalRevenue.toFixed(2)}`,
    },
    emailed_to: adminEmails,
  });
});
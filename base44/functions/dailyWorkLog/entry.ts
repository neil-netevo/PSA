import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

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

  // Allow scheduler (no user) or admin
  try {
    const user = await base44.auth.me();
    if (user && user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
  } catch { /* scheduler */ }

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const displayDate = fmt(todayStr);
  const dayName = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][now.getDay()];

  // Fetch data in parallel
  const [allTickets, allInvoices, allClients, allUsers, snapshotSettings] = await Promise.all([
    base44.asServiceRole.entities.Ticket.list('-created_date', 2000),
    base44.asServiceRole.entities.Invoice.list('-invoice_date', 2000),
    base44.asServiceRole.entities.Client.list('company_name', 5000),
    base44.asServiceRole.entities.UserPermission.list('user_email', 100),
    base44.asServiceRole.entities.AppSetting.filter({ category: 'weekly_snapshot' }),
  ]);

  // Build client map
  const clientMap = {};
  for (const c of allClients) clientMap[c.id] = c.company_name || `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.id;

  // Get the most recent Monday snapshot
  snapshotSettings.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
  let snapshot = null;
  try { if (snapshotSettings[0]) snapshot = JSON.parse(snapshotSettings[0].value); } catch (_) {}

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

  // --- Diff vs Monday snapshot ---
  let diffLines = [];
  if (snapshot && snapshot.tickets) {
    const snapshotIds = new Set(snapshot.ticket_ids || snapshot.tickets.map(t => t.id));
    const snapshotMap = {};
    for (const t of (snapshot.tickets || [])) snapshotMap[t.id] = t;

    // New tickets since snapshot
    const newSinceMonday = allTickets.filter(t => !snapshotIds.has(t.id));
    // Closed/resolved since snapshot (were in snapshot, now closed)
    const CLOSED = ['Resolved', 'Closed', 'Cancelled', 'Complete', 'Completed', 'Done'];
    const resolvedSinceMonday = allTickets.filter(t =>
      snapshotIds.has(t.id) &&
      CLOSED.some(s => (t.status || '').toLowerCase() === s.toLowerCase()) &&
      !CLOSED.some(s => (snapshotMap[t.id]?.status || '').toLowerCase() === s.toLowerCase())
    );
    // Status changes since snapshot
    const statusChanged = allTickets.filter(t => {
      if (!snapshotIds.has(t.id)) return false;
      if (CLOSED.some(s => (t.status || '').toLowerCase() === s.toLowerCase())) return false; // will appear in resolved list
      return snapshotMap[t.id] && snapshotMap[t.id].status !== t.status;
    });

    diffLines.push('');
    diffLines.push('='.repeat(72));
    diffLines.push(`  CHANGES SINCE MONDAY SNAPSHOT (${snapshot.date})`);
    diffLines.push('='.repeat(72));
    diffLines.push('');
    diffLines.push(`  NEW TICKETS THIS WEEK (${newSinceMonday.length})`);
    diffLines.push('');
    diffLines.push(txtTable(newSinceMonday.map(t => ({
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
      { key: 'assigned', label: 'Assigned' },
    ]));
    diffLines.push(`  RESOLVED/CLOSED THIS WEEK (${resolvedSinceMonday.length})`);
    diffLines.push('');
    diffLines.push(txtTable(resolvedSinceMonday.map(t => ({
      num: t.ticket_number || '',
      title: (t.title || '').slice(0, 40),
      client: (clientMap[t.client_id] || '-').slice(0, 25),
      status: t.status || '',
    })), [
      { key: 'num', label: 'Ticket #' },
      { key: 'title', label: 'Title' },
      { key: 'client', label: 'Client' },
      { key: 'status', label: 'Status' },
    ]));
    diffLines.push(`  STATUS CHANGES THIS WEEK (${statusChanged.length})`);
    diffLines.push('');
    diffLines.push(txtTable(statusChanged.map(t => ({
      num: t.ticket_number || '',
      title: (t.title || '').slice(0, 35),
      client: (clientMap[t.client_id] || '-').slice(0, 22),
      was: (snapshotMap[t.id]?.status || '').slice(0, 20),
      now: (t.status || '').slice(0, 20),
      assigned: (t.assigned_to || '').slice(0, 18),
    })), [
      { key: 'num', label: 'Ticket #' },
      { key: 'title', label: 'Title' },
      { key: 'client', label: 'Client' },
      { key: 'was', label: 'Was' },
      { key: 'now', label: 'Now' },
      { key: 'assigned', label: 'Assigned' },
    ]));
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

  // Email all admin users
  const adminEmails = allUsers.filter(u => ['Admin', 'Super Admin'].includes(u.role)).map(u => u.user_email).filter(Boolean);

  // Build diff HTML for email
  let diffHtml = '';
  if (snapshot) {
    const snapshotIds = new Set(snapshot.ticket_ids || snapshot.tickets?.map(t => t.id) || []);
    const snapshotMap = {};
    for (const t of (snapshot.tickets || [])) snapshotMap[t.id] = t;
    const CLOSED = ['Resolved', 'Closed', 'Cancelled', 'Complete', 'Completed', 'Done'];
    const newSince = allTickets.filter(t => !snapshotIds.has(t.id));
    const resolvedSince = allTickets.filter(t =>
      snapshotIds.has(t.id) && CLOSED.some(s => (t.status || '').toLowerCase() === s.toLowerCase()) &&
      !CLOSED.some(s => (snapshotMap[t.id]?.status || '').toLowerCase() === s.toLowerCase())
    );
    diffHtml = `
<h3 style="color:#7c3aed;margin-top:20px">Changes Since Monday (${snapshot.date})</h3>
<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px">
  <tr><td style="padding:4px 12px;background:#f1f5f9;font-weight:bold">New Tickets This Week</td><td style="padding:4px 12px">${newSince.length}</td></tr>
  <tr><td style="padding:4px 12px;background:#f1f5f9;font-weight:bold">Resolved This Week</td><td style="padding:4px 12px;color:#16a34a">${resolvedSince.length}</td></tr>
</table>`;
  }

  const emailBody = `
<h2 style="color:#1e40af">Daily Work Log — ${dayName} ${displayDate}</h2>
<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold">Tickets Created</td><td style="padding:6px 12px">${todayTickets.length}</td></tr>
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold">Tickets Updated</td><td style="padding:6px 12px">${todayUpdatedTickets.length}</td></tr>
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold">Invoices Raised</td><td style="padding:6px 12px">${todayInvoices.length}</td></tr>
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold">Payments Received</td><td style="padding:6px 12px">${todayPayments.length}</td></tr>
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold;color:#16a34a">Revenue Today</td><td style="padding:6px 12px;color:#16a34a;font-weight:bold">£${totalRevenue.toFixed(2)}</td></tr>
</table>
${diffHtml}
<p style="margin-top:16px">
  <a href="${fileUrl}" style="background:#1d4ed8;color:white;padding:8px 16px;border-radius:6px;text-decoration:none;font-family:Arial,sans-serif">Download Full Report (Plain Text)</a>
</p>
<p style="color:#64748b;font-size:12px;margin-top:12px">Generated ${dayName} 17:30 — ClickIT Group Work Log System</p>
`.trim();

  for (const email of adminEmails) {
    try {
      await base44.asServiceRole.integrations.Core.SendEmail({
        to: email,
        from_name: 'ClickIT Work Log',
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
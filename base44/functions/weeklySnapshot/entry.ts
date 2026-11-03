import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { authorizeReportRequest } from '../../shared/schedulerAuth.ts';
import { companyFor, companyLine } from '../../shared/company.ts';

function fmt(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt)) return d;
  return `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()}`;
}

function fmtDateTime(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt)) return d;
  return `${fmt(d)} ${String(dt.getHours()).padStart(2,'0')}:${String(dt.getMinutes()).padStart(2,'0')}`;
}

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

  // Fetch everything in parallel
  const [allTickets, allInvoices, allRecurring, allClients, allUsers] = await Promise.all([
    base44.asServiceRole.entities.Ticket.list('-updated_date', 3000),
    base44.asServiceRole.entities.Invoice.list('-invoice_date', 3000),
    base44.asServiceRole.entities.RecurringSchedule.list('next_run_date', 1000),
    base44.asServiceRole.entities.Client.list('company_name', 5000),
    base44.asServiceRole.entities.UserPermission.list('user_email', 100),
  ]);

  const clientMap = {};
  for (const c of allClients) clientMap[c.id] = c.company_name || `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.id;

  // --- TICKETS ---
  const CLOSED = ['Resolved', 'Closed', 'Cancelled', 'Complete', 'Completed', 'Done', "Won't Fix"];
  const openTickets = allTickets.filter(t => !CLOSED.some(s => (t.status || '').toLowerCase() === s.toLowerCase()));

  // --- INVOICES: outstanding (not paid/cancelled/write-off) ---
  const outstandingInvoices = allInvoices.filter(i => !['Paid', 'Cancelled', 'Write-off'].includes(i.status));
  const outstandingTotal = outstandingInvoices.reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0);

  // Overdue invoices
  const todayDate = new Date(todayStr);
  const overdueInvoices = outstandingInvoices.filter(i => {
    if (!i.due_date) return false;
    return new Date(i.due_date) < todayDate;
  });
  const overdueTotal = overdueInvoices.reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0);

  // --- RECURRING SCHEDULES: active, due this week ---
  const weekEnd = new Date(todayStr);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const activeRecurring = allRecurring.filter(r => r.is_active);
  const dueThisWeek = activeRecurring.filter(r => {
    if (!r.next_run_date) return false;
    const d = new Date(r.next_run_date);
    return d >= todayDate && d <= weekEnd;
  });

  // Build report
  const lines = [
    '='.repeat(72),
    `  WEEKLY SNAPSHOT — Monday ${displayDate}`,
    `  Generated: ${fmtDateTime(now.toISOString())}`,
    '='.repeat(72),
    '',
    '  HEADLINES',
    '  ---------',
    `  Open Tickets           : ${openTickets.length}`,
    `  Outstanding Invoices   : ${outstandingInvoices.length}  (£${outstandingTotal.toFixed(2)})`,
    `  Overdue Invoices       : ${overdueInvoices.length}  (£${overdueTotal.toFixed(2)})`,
    `  Active Recurring       : ${activeRecurring.length}`,
    `  Recurring Due This Week: ${dueThisWeek.length}`,
    '',

    // ===== TICKETS =====
    '='.repeat(72),
    `  OPEN TICKETS BY TECHNICIAN (${openTickets.length})`,
    '='.repeat(72),
    '',
  ];

  const byTech = {};
  for (const t of openTickets) {
    const tech = t.assigned_to || 'Unassigned';
    if (!byTech[tech]) byTech[tech] = [];
    byTech[tech].push(t);
  }
  for (const [tech, tickets] of Object.entries(byTech).sort()) {
    lines.push(`  --- ${tech.toUpperCase()} (${tickets.length}) ---`);
    lines.push('');
    lines.push(txtTable(
      tickets.map(t => ({
        num: t.ticket_number || '',
        title: (t.title || '').slice(0, 38),
        client: (clientMap[t.client_id] || '-').slice(0, 22),
        type: (t.ticket_type || '').slice(0, 18),
        priority: t.priority || '',
        status: (t.status || '').slice(0, 18),
        updated: fmt(t.updated_date),
      })),
      [
        { key: 'num', label: 'Ticket #' },
        { key: 'title', label: 'Title' },
        { key: 'client', label: 'Client' },
        { key: 'type', label: 'Type' },
        { key: 'priority', label: 'Priority' },
        { key: 'status', label: 'Status' },
        { key: 'updated', label: 'Last Updated' },
      ]
    ));
    lines.push('');
  }

  const statusCounts = {};
  const typeCounts = {};
  for (const t of openTickets) {
    statusCounts[t.status || 'Unknown'] = (statusCounts[t.status || 'Unknown'] || 0) + 1;
    typeCounts[t.ticket_type || 'Unknown'] = (typeCounts[t.ticket_type || 'Unknown'] || 0) + 1;
  }
  lines.push('  Ticket Summary by Status:');
  for (const [s, n] of Object.entries(statusCounts).sort((a, b) => b[1] - a[1])) lines.push(`    ${pad(s, 28)} ${n}`);
  lines.push('');
  lines.push('  Ticket Summary by Type:');
  for (const [s, n] of Object.entries(typeCounts).sort((a, b) => b[1] - a[1])) lines.push(`    ${pad(s, 28)} ${n}`);
  lines.push('');

  // ===== INVOICES =====
  lines.push('='.repeat(72));
  lines.push(`  OUTSTANDING INVOICES (${outstandingInvoices.length})  —  Total Owed: £${outstandingTotal.toFixed(2)}`);
  lines.push('='.repeat(72));
  lines.push('');
  lines.push(txtTable(
    outstandingInvoices
      .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
      .map(i => ({
        num: i.invoice_number || '',
        client: (clientMap[i.client_id] || '-').slice(0, 28),
        total: `£${(i.total || 0).toFixed(2)}`,
        paid: `£${(i.amount_paid || 0).toFixed(2)}`,
        balance: `£${Math.max(0, (i.total || 0) - (i.amount_paid || 0)).toFixed(2)}`,
        status: i.status || '',
        due: fmt(i.due_date),
      })),
    [
      { key: 'num', label: 'Invoice #' },
      { key: 'client', label: 'Client' },
      { key: 'total', label: 'Total' },
      { key: 'paid', label: 'Paid' },
      { key: 'balance', label: 'Balance' },
      { key: 'status', label: 'Status' },
      { key: 'due', label: 'Due Date' },
    ]
  ));

  if (overdueInvoices.length > 0) {
    lines.push(`  *** OVERDUE (${overdueInvoices.length}) — Total: £${overdueTotal.toFixed(2)} ***`);
    lines.push('');
    lines.push(txtTable(
      overdueInvoices
        .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
        .map(i => ({
          num: i.invoice_number || '',
          client: (clientMap[i.client_id] || '-').slice(0, 28),
          balance: `£${Math.max(0, (i.total || 0) - (i.amount_paid || 0)).toFixed(2)}`,
          due: fmt(i.due_date),
          days: (() => { const d = Math.floor((todayDate - new Date(i.due_date)) / 86400000); return `${d}d overdue`; })(),
        })),
      [
        { key: 'num', label: 'Invoice #' },
        { key: 'client', label: 'Client' },
        { key: 'balance', label: 'Balance' },
        { key: 'due', label: 'Due Date' },
        { key: 'days', label: 'Overdue By' },
      ]
    ));
  }

  // ===== RECURRING SCHEDULES =====
  lines.push('='.repeat(72));
  lines.push(`  RECURRING SCHEDULES — ACTIVE (${activeRecurring.length})`);
  lines.push('='.repeat(72));
  lines.push('');

  if (dueThisWeek.length > 0) {
    lines.push(`  Due This Week (${dueThisWeek.length}):`);
    lines.push('');
    lines.push(txtTable(
      dueThisWeek.map(r => ({
        name: (r.name || '').slice(0, 35),
        client: (clientMap[r.client_id] || '-').slice(0, 25),
        freq: `${r.interval > 1 ? r.interval + 'x ' : ''}${r.frequency || ''}`,
        type: r.reference_entity_type || '',
        next: fmt(r.next_run_date),
      })),
      [
        { key: 'name', label: 'Schedule Name' },
        { key: 'client', label: 'Client' },
        { key: 'freq', label: 'Frequency' },
        { key: 'type', label: 'Type' },
        { key: 'next', label: 'Next Run' },
      ]
    ));
  }

  lines.push('  All Active Schedules:');
  lines.push('');
  lines.push(txtTable(
    activeRecurring
      .sort((a, b) => (a.next_run_date || '').localeCompare(b.next_run_date || ''))
      .map(r => ({
        name: (r.name || '').slice(0, 35),
        client: (clientMap[r.client_id] || '-').slice(0, 25),
        freq: `${r.interval > 1 ? r.interval + 'x ' : ''}${r.frequency || ''}`,
        type: r.reference_entity_type || '',
        last: fmt(r.last_run_date),
        next: fmt(r.next_run_date),
      })),
    [
      { key: 'name', label: 'Schedule Name' },
      { key: 'client', label: 'Client' },
      { key: 'freq', label: 'Frequency' },
      { key: 'type', label: 'Type' },
      { key: 'last', label: 'Last Run' },
      { key: 'next', label: 'Next Run' },
    ]
  ));

  lines.push('');
  lines.push('='.repeat(72));
  lines.push('  END OF SNAPSHOT — Readable offline in any text editor or browser.');
  lines.push('='.repeat(72));

  const reportText = lines.join('\n');

  const txtFile = new File([reportText], `weekly-snapshot-${todayStr}.txt`, { type: 'text/plain' });
  const uploadRes = await base44.asServiceRole.integrations.Core.UploadFile({ file: txtFile });
  const fileUrl = uploadRes.file_url;

  // Store snapshot data (tickets + invoice IDs for weekly diff)
  const snapshotData = {
    date: todayStr,
    url: fileUrl,
    ticket_ids: openTickets.map(t => t.id),
    tickets: openTickets.map(t => ({
      id: t.id, ticket_number: t.ticket_number || '',
      title: t.title || '', status: t.status || '',
      assigned_to: t.assigned_to || '', client_id: t.client_id || '',
      ticket_type: t.ticket_type || '', priority: t.priority || '',
    })),
    invoice_ids: outstandingInvoices.map(i => i.id),
    invoices: outstandingInvoices.map(i => ({
      id: i.id, invoice_number: i.invoice_number || '',
      client_id: i.client_id || '', total: i.total || 0,
      amount_paid: i.amount_paid || 0, status: i.status || '',
      due_date: i.due_date || '',
    })),
    open_count: openTickets.length,
    outstanding_invoices: outstandingInvoices.length,
    outstanding_total: outstandingTotal,
    overdue_invoices: overdueInvoices.length,
    overdue_total: overdueTotal,
    active_recurring: activeRecurring.length,
    summary: { by_status: statusCounts, by_type: typeCounts },
  };

  // Upload snapshot JSON as a private file (too large for AppSetting.value)
  const snapshotFile = new File([JSON.stringify(snapshotData)], `snapshot-${todayStr}.json`, { type: 'application/json' });
  const snapshotUpload = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file: snapshotFile });

  const existingSnapshots = await base44.asServiceRole.entities.AppSetting.filter({ category: 'weekly_snapshot' });
  existingSnapshots.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
  for (const old of existingSnapshots.slice(8)) {
    await base44.asServiceRole.entities.AppSetting.delete(old.id);
  }

  await base44.asServiceRole.entities.AppSetting.create({
    key: `snapshot_${todayStr}`,
    value: JSON.stringify({ date: todayStr, url: fileUrl, snapshot_uri: snapshotUpload.file_uri, open_count: snapshotData.open_count, outstanding_invoices: snapshotData.outstanding_invoices, overdue_invoices: snapshotData.overdue_invoices }),
    category: 'weekly_snapshot',
  });

  // Email admins
  // Admin users get the snapshot (was a fixed ClickIT address).
  const adminEmails = (await base44.asServiceRole.entities.User.filter({ role: 'admin' }).catch(() => [])).map((u) => u.email).filter(Boolean);
  if (!adminEmails.length) adminEmails.push((await companyFor(base44)).company_support_email);
  const emailBody = `
<h2 style="color:#1e40af">Weekly Snapshot — Monday ${displayDate}</h2>
<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px;margin-top:8px">
  <tr><td style="padding:5px 12px;background:#f1f5f9;font-weight:bold">Open Tickets</td><td style="padding:5px 12px">${openTickets.length}</td></tr>
  <tr><td style="padding:5px 12px;background:#f1f5f9;font-weight:bold">Outstanding Invoices</td><td style="padding:5px 12px">${outstandingInvoices.length} &nbsp;(£${outstandingTotal.toFixed(2)})</td></tr>
  <tr><td style="padding:5px 12px;background:#fef2f2;font-weight:bold;color:#dc2626">Overdue Invoices</td><td style="padding:5px 12px;color:#dc2626;font-weight:bold">${overdueInvoices.length} &nbsp;(£${overdueTotal.toFixed(2)})</td></tr>
  <tr><td style="padding:5px 12px;background:#f1f5f9;font-weight:bold">Active Recurring</td><td style="padding:5px 12px">${activeRecurring.length}</td></tr>
  <tr><td style="padding:5px 12px;background:#fefce8;font-weight:bold;color:#ca8a04">Recurring Due This Week</td><td style="padding:5px 12px;color:#ca8a04;font-weight:bold">${dueThisWeek.length}</td></tr>
</table>
<p style="margin-top:16px">
  <a href="${fileUrl}" style="background:#1d4ed8;color:white;padding:8px 16px;border-radius:6px;text-decoration:none;font-family:Arial,sans-serif">Download Full Snapshot (Plain Text)</a>
</p>
<p style="color:#64748b;font-size:12px;margin-top:12px">Generated Monday 07:00 — ${(await companyFor(base44)).company_trading_name} Work Log System</p>
`.trim();

  for (const email of adminEmails) {
    try {
      await base44.asServiceRole.integrations.Core.SendEmail({
        to: email, from_name: `${(await companyFor(base44)).company_trading_name} Work Log`,
        subject: `Weekly Snapshot — ${openTickets.length} Tickets · £${overdueTotal.toFixed(2)} Overdue — ${displayDate}`,
        body: emailBody,
      });
    } catch (_) {}
  }

  return Response.json({
    success: true, date: todayStr, file_url: fileUrl,
    open_tickets: openTickets.length,
    outstanding_invoices: outstandingInvoices.length,
    outstanding_total: outstandingTotal,
    overdue_invoices: overdueInvoices.length,
    overdue_total: overdueTotal,
    active_recurring: activeRecurring.length,
    recurring_due_this_week: dueThisWeek.length,
    emailed_to: adminEmails,
  });
});
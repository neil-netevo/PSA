import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Format a date string as DD/MM/YYYY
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

  // Fetch all open/active tickets + clients + users in parallel
  const [allTickets, allClients, allUsers] = await Promise.all([
    base44.asServiceRole.entities.Ticket.list('-updated_date', 3000),
    base44.asServiceRole.entities.Client.list('company_name', 5000),
    base44.asServiceRole.entities.UserPermission.list('user_email', 100),
  ]);

  // Build client map
  const clientMap = {};
  for (const c of allClients) clientMap[c.id] = c.company_name || `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.id;

  // Capture ALL non-resolved, non-cancelled tickets as the week's baseline
  const CLOSED_STATUSES = ['Resolved', 'Closed', 'Cancelled', 'Complete', 'Completed', 'Done', 'Won\'t Fix'];
  const openTickets = allTickets.filter(t => !CLOSED_STATUSES.some(s => (t.status || '').toLowerCase() === s.toLowerCase()));

  // Build a plain-text snapshot report (easy to read offline / print)
  const lines = [
    '='.repeat(72),
    `  WEEKLY TICKET SNAPSHOT — Monday ${displayDate}`,
    `  Generated: ${fmtDateTime(now.toISOString())}`,
    `  Open Tickets: ${openTickets.length}`,
    '='.repeat(72),
    '',
  ];

  // Group by assigned tech
  const byTech = {};
  for (const t of openTickets) {
    const tech = t.assigned_to || 'Unassigned';
    if (!byTech[tech]) byTech[tech] = [];
    byTech[tech].push(t);
  }

  for (const [tech, tickets] of Object.entries(byTech).sort()) {
    lines.push(`--- ${tech.toUpperCase()} (${tickets.length} open tickets) ---`);
    lines.push('');
    lines.push(txtTable(
      tickets.map(t => ({
        num: t.ticket_number || t.id?.slice(-6) || '',
        title: (t.title || '').slice(0, 40),
        client: (clientMap[t.client_id] || '-').slice(0, 25),
        type: (t.ticket_type || '').slice(0, 20),
        priority: t.priority || '',
        status: (t.status || '').slice(0, 20),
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

  // Summary by status
  const statusCounts = {};
  for (const t of openTickets) {
    statusCounts[t.status || 'Unknown'] = (statusCounts[t.status || 'Unknown'] || 0) + 1;
  }

  lines.push('--- SUMMARY BY STATUS ---');
  lines.push('');
  for (const [status, count] of Object.entries(statusCounts).sort((a, b) => b[1] - a[1])) {
    lines.push(`  ${pad(status, 30)} ${count}`);
  }
  lines.push('');
  lines.push('--- SUMMARY BY TYPE ---');
  lines.push('');
  const typeCounts = {};
  for (const t of openTickets) {
    typeCounts[t.ticket_type || 'Unknown'] = (typeCounts[t.ticket_type || 'Unknown'] || 0) + 1;
  }
  for (const [type, count] of Object.entries(typeCounts).sort((a, b) => b[1] - a[1])) {
    lines.push(`  ${pad(type, 30)} ${count}`);
  }
  lines.push('');
  lines.push('='.repeat(72));
  lines.push('  END OF SNAPSHOT — This file can be read offline as plain text.');
  lines.push('='.repeat(72));

  const reportText = lines.join('\n');

  // Upload as a plain .txt file (opens in any text editor / browser)
  const txtFile = new File([reportText], `weekly-snapshot-${todayStr}.txt`, { type: 'text/plain' });
  const uploadRes = await base44.asServiceRole.integrations.Core.UploadFile({ file: txtFile });
  const fileUrl = uploadRes.file_url;

  // Store snapshot data as JSON so daily work logs can diff against it
  const snapshotData = {
    date: todayStr,
    url: fileUrl,
    ticket_ids: openTickets.map(t => t.id),
    tickets: openTickets.map(t => ({
      id: t.id,
      ticket_number: t.ticket_number || '',
      title: t.title || '',
      status: t.status || '',
      assigned_to: t.assigned_to || '',
      client_id: t.client_id || '',
      ticket_type: t.ticket_type || '',
      priority: t.priority || '',
    })),
    open_count: openTickets.length,
    summary: { by_status: statusCounts, by_type: typeCounts },
  };

  // Overwrite this week's snapshot key (so daily diff always compares to latest Monday)
  const existingSnapshots = await base44.asServiceRole.entities.AppSetting.filter({ category: 'weekly_snapshot' });
  // Delete old ones (keep last 8 = 2 months)
  existingSnapshots.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
  for (const old of existingSnapshots.slice(8)) {
    await base44.asServiceRole.entities.AppSetting.delete(old.id);
  }

  await base44.asServiceRole.entities.AppSetting.create({
    key: `snapshot_${todayStr}`,
    value: JSON.stringify(snapshotData),
    category: 'weekly_snapshot',
  });

  // Email admins
  const adminEmails = allUsers.filter(u => ['Admin', 'Super Admin'].includes(u.role)).map(u => u.user_email).filter(Boolean);
  const emailBody = `
<h2 style="color:#1e40af">Weekly Ticket Snapshot — Monday ${displayDate}</h2>
<p style="font-family:Arial,sans-serif;font-size:14px">This snapshot captures all <strong>${openTickets.length} open tickets</strong> as of Monday morning. Daily work logs this week will show what has changed since this baseline.</p>
<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px;margin-top:12px">
  ${Object.entries(statusCounts).sort((a,b)=>b[1]-a[1]).map(([s,n]) => `<tr><td style="padding:4px 12px;background:#f1f5f9;font-weight:bold">${s}</td><td style="padding:4px 12px">${n}</td></tr>`).join('')}
  <tr style="border-top:2px solid #e2e8f0"><td style="padding:6px 12px;background:#dbeafe;font-weight:bold">TOTAL OPEN</td><td style="padding:6px 12px;font-weight:bold;color:#1d4ed8">${openTickets.length}</td></tr>
</table>
<p style="margin-top:16px">
  <a href="${fileUrl}" style="background:#1d4ed8;color:white;padding:8px 16px;border-radius:6px;text-decoration:none;font-family:Arial,sans-serif">Download Full Snapshot (Plain Text)</a>
</p>
<p style="color:#64748b;font-size:12px;margin-top:12px">Generated Monday 07:00 — ClickIT Group Work Log System</p>
`.trim();

  for (const email of adminEmails) {
    try {
      await base44.asServiceRole.integrations.Core.SendEmail({
        to: email,
        from_name: 'ClickIT Work Log',
        subject: `Weekly Snapshot — ${openTickets.length} Open Tickets — ${displayDate}`,
        body: emailBody,
      });
    } catch (_) {}
  }

  return Response.json({
    success: true,
    date: todayStr,
    open_tickets: openTickets.length,
    file_url: fileUrl,
    summary: { by_status: statusCounts, by_type: typeCounts },
    emailed_to: adminEmails,
  });
});
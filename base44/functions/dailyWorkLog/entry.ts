import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Build a CSV string from an array of objects
function toCsv(rows, columns) {
  const header = columns.map(c => `"${c.label}"`).join(',');
  const body = rows.map(row =>
    columns.map(c => {
      const val = row[c.key] ?? '';
      return `"${String(val).replace(/"/g, '""')}"`;
    }).join(',')
  );
  return [header, ...body].join('\n');
}

// Format a date string as DD/MM/YYYY
function fmt(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt)) return d;
  return `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()}`;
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
  // Today's date range (UTC midnight to midnight covers UK working day)
  const todayStr = now.toISOString().slice(0, 10); // YYYY-MM-DD
  const displayDate = fmt(todayStr);

  // Fetch today's data in parallel
  const [allTickets, allInvoices, allClients, allUsers] = await Promise.all([
    base44.asServiceRole.entities.Ticket.list('-created_date', 2000),
    base44.asServiceRole.entities.Invoice.list('-invoice_date', 2000),
    base44.asServiceRole.entities.Client.list('company_name', 5000),
    base44.asServiceRole.entities.UserPermission.list('user_email', 100),
  ]);

  // Build client map
  const clientMap = {};
  for (const c of allClients) clientMap[c.id] = c.company_name || `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.id;

  // Filter to today
  const todayTickets = allTickets.filter(t => (t.created_date || '').startsWith(todayStr));
  const todayUpdatedTickets = allTickets.filter(t =>
    (t.updated_date || '').startsWith(todayStr) &&
    !(t.created_date || '').startsWith(todayStr)
  );
  const todayInvoices = allInvoices.filter(i => (i.invoice_date || '').startsWith(todayStr));

  // Payments made today (check payments array on invoices)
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

  // Build CSVs
  const ticketsCreatedCsv = toCsv(todayTickets.map(t => ({
    ticket: t.ticket_number || t.id?.slice(-6),
    title: t.title,
    type: t.ticket_type,
    client: clientMap[t.client_id] || '-',
    priority: t.priority,
    status: t.status,
    assigned: t.assigned_to || '',
  })), [
    { key: 'ticket', label: 'Ticket #' },
    { key: 'title', label: 'Title' },
    { key: 'type', label: 'Type' },
    { key: 'client', label: 'Client' },
    { key: 'priority', label: 'Priority' },
    { key: 'status', label: 'Status' },
    { key: 'assigned', label: 'Assigned To' },
  ]);

  const ticketsUpdatedCsv = toCsv(todayUpdatedTickets.map(t => ({
    ticket: t.ticket_number || t.id?.slice(-6),
    title: t.title,
    client: clientMap[t.client_id] || '-',
    status: t.status,
    assigned: t.assigned_to || '',
  })), [
    { key: 'ticket', label: 'Ticket #' },
    { key: 'title', label: 'Title' },
    { key: 'client', label: 'Client' },
    { key: 'status', label: 'Status' },
    { key: 'assigned', label: 'Assigned To' },
  ]);

  const invoicesCsv = toCsv(todayInvoices.map(i => ({
    invoice: i.invoice_number || '',
    client: clientMap[i.client_id] || '-',
    total: `£${parseFloat(i.total || 0).toFixed(2)}`,
    status: i.status,
    due: fmt(i.due_date),
  })), [
    { key: 'invoice', label: 'Invoice #' },
    { key: 'client', label: 'Client' },
    { key: 'total', label: 'Total' },
    { key: 'status', label: 'Status' },
    { key: 'due', label: 'Due Date' },
  ]);

  const paymentsCsv = toCsv(todayPayments, [
    { key: 'invoice_number', label: 'Invoice #' },
    { key: 'client', label: 'Client' },
    { key: 'amount', label: 'Amount' },
    { key: 'method', label: 'Method' },
    { key: 'reference', label: 'Reference' },
  ]);

  // Revenue total
  const totalRevenue = todayPayments.reduce((s, p) => s + parseFloat(p.amount.replace('£','') || 0), 0);

  // Build combined CSV with sections
  const fullCsv = [
    `Daily Work Log - ${displayDate}`,
    '',
    `=== TICKETS CREATED TODAY (${todayTickets.length}) ===`,
    ticketsCreatedCsv || '(none)',
    '',
    `=== TICKETS UPDATED TODAY (${todayUpdatedTickets.length}) ===`,
    ticketsUpdatedCsv || '(none)',
    '',
    `=== INVOICES RAISED TODAY (${todayInvoices.length}) ===`,
    invoicesCsv || '(none)',
    '',
    `=== PAYMENTS RECEIVED TODAY (${todayPayments.length}) ===`,
    paymentsCsv || '(none)',
    '',
    `=== SUMMARY ===`,
    `"Date","Tickets Created","Tickets Updated","Invoices Raised","Payments Received","Revenue"`,
    `"${displayDate}","${todayTickets.length}","${todayUpdatedTickets.length}","${todayInvoices.length}","${todayPayments.length}","£${totalRevenue.toFixed(2)}"`,
  ].join('\n');

  // Upload CSV
  const csvFile = new File([fullCsv], `worklog-${todayStr}.csv`, { type: 'text/csv' });
  const uploadRes = await base44.asServiceRole.integrations.Core.UploadFile({ file: csvFile });
  const csvUrl = uploadRes.file_url;

  // Store in AppSetting for download from UI
  await base44.asServiceRole.entities.AppSetting.create({
    key: `worklog_${todayStr}`,
    value: JSON.stringify({ url: csvUrl, date: todayStr, summary: { tickets_created: todayTickets.length, tickets_updated: todayUpdatedTickets.length, invoices: todayInvoices.length, payments: todayPayments.length, revenue: totalRevenue.toFixed(2) } }),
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

  const emailBody = `
<h2 style="color:#1e40af">Daily Work Log — ${displayDate}</h2>
<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold">Tickets Created</td><td style="padding:6px 12px">${todayTickets.length}</td></tr>
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold">Tickets Updated</td><td style="padding:6px 12px">${todayUpdatedTickets.length}</td></tr>
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold">Invoices Raised</td><td style="padding:6px 12px">${todayInvoices.length}</td></tr>
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold">Payments Received</td><td style="padding:6px 12px">${todayPayments.length}</td></tr>
  <tr><td style="padding:6px 12px;background:#f1f5f9;font-weight:bold;color:#16a34a">Revenue Today</td><td style="padding:6px 12px;color:#16a34a;font-weight:bold">£${totalRevenue.toFixed(2)}</td></tr>
</table>
<p style="margin-top:16px">
  <a href="${csvUrl}" style="background:#1d4ed8;color:white;padding:8px 16px;border-radius:6px;text-decoration:none;font-family:Arial,sans-serif">Download Full Spreadsheet</a>
</p>
<p style="color:#64748b;font-size:12px;margin-top:12px">Generated at 17:30 — ClickIT Group Work Log System</p>
`.trim();

  const emailErrors = [];
  for (const email of adminEmails) {
    try {
      await base44.asServiceRole.integrations.Core.SendEmail({
        to: email,
        from_name: 'ClickIT Work Log',
        subject: `Daily Work Log — ${displayDate}`,
        body: emailBody,
      });
    } catch (e) {
      emailErrors.push(`${email}: ${e.message}`);
    }
  }

  return Response.json({
    success: true,
    date: todayStr,
    csv_url: csvUrl,
    summary: {
      tickets_created: todayTickets.length,
      tickets_updated: todayUpdatedTickets.length,
      invoices: todayInvoices.length,
      payments: todayPayments.length,
      revenue: `£${totalRevenue.toFixed(2)}`,
    },
    emailed_to: adminEmails,
    email_errors: emailErrors,
  });
});
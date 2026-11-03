import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor, companyLine } from '../../shared/company.ts';

// Lightweight hourly snapshot: only records changed/created since the last EOD snapshot.
// Stores a compact JSON (not CSV) to keep size small.

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  try {
    const user = await base44.auth.me();
    if (user && user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
  } catch { /* scheduler */ }

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);

  // Find last EOD snapshot for today (or yesterday) to use as baseline
  const snapSettings = await base44.asServiceRole.entities.AppSetting.filter({ category: 'eod_snapshot' });
  snapSettings.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));

  // Baseline = last EOD snapshot timestamp, or start of today if none
  let baselineISO = todayStr + 'T00:00:00.000Z';
  if (snapSettings.length > 0) {
    try {
      const meta = JSON.parse(snapSettings[0].value);
      if (meta.generated_at) baselineISO = meta.generated_at;
    } catch {}
  }

  const baselineDt = new Date(baselineISO);

  // Fetch only what changed since baseline — use small limits
  const [tickets, invoices, clients] = await Promise.all([
    base44.asServiceRole.entities.Ticket.list('-updated_date', 500),
    base44.asServiceRole.entities.Invoice.list('-updated_date', 300),
    base44.asServiceRole.entities.Client.list('-updated_date', 200),
  ]);

  const clientMap = {};
  for (const c of clients) clientMap[c.id] = c.company_name || `${c.first_name || ''} ${c.last_name || ''}`.trim();

  // Changed tickets
  const changedTickets = tickets
    .filter(t => new Date(t.updated_date || t.created_date || 0) > baselineDt)
    .map(t => ({
      id: t.id, num: t.ticket_number || '', title: t.title || '',
      status: t.status || '', type: t.ticket_type || '',
      assigned: t.assigned_to || '', client: clientMap[t.client_id] || '',
      updated: t.updated_date || t.created_date || '',
      is_new: new Date(t.created_date || 0) > baselineDt,
    }));

  // Changed invoices
  const changedInvoices = invoices
    .filter(i => new Date(i.updated_date || i.created_date || 0) > baselineDt)
    .map(i => ({
      id: i.id, num: i.invoice_number || '', client: clientMap[i.client_id] || '',
      status: i.status || '', total: i.total || 0, paid: i.amount_paid || 0,
      updated: i.updated_date || i.created_date || '',
      is_new: new Date(i.created_date || 0) > baselineDt,
    }));

  // New payments since baseline
  const newPayments = [];
  for (const inv of invoices) {
    for (const p of (inv.payments || [])) {
      if (new Date(p.payment_date || 0) > baselineDt) {
        newPayments.push({
          inv_num: inv.invoice_number || '', client: clientMap[inv.client_id] || '',
          amount: p.amount || 0, method: p.payment_type || '', date: p.payment_date || '',
        });
      }
    }
  }

  const snapshot = {
    type: 'hourly',
    generated_at: now.toISOString(),
    baseline_from: baselineISO,
    date: todayStr,
    counts: {
      changed_tickets: changedTickets.length,
      changed_invoices: changedInvoices.length,
      new_payments: newPayments.length,
    },
    tickets: changedTickets,
    invoices: changedInvoices,
    payments: newPayments,
  };

  // Upload as private JSON
  const file = new File([JSON.stringify(snapshot)], `hourly-${todayStr}-${now.getHours()}h.json`, { type: 'application/json' });
  const upload = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file });

  // Store metadata (keep last 24 hourly snapshots)
  await base44.asServiceRole.entities.AppSetting.create({
    key: `hourly_${todayStr}_${now.getHours()}`,
    value: JSON.stringify({
      file_uri: upload.file_uri,
      generated_at: now.toISOString(),
      date: todayStr,
      hour: now.getHours(),
      baseline_from: baselineISO,
      counts: snapshot.counts,
    }),
    category: 'hourly_snapshot',
  });

  // Email the snapshot summary
  try {
    const emailSettings = await base44.asServiceRole.entities.AppSetting.filter({ key: 'ops_register_email' });
    const toEmail = (emailSettings.length > 0 && emailSettings[0].value) ? emailSettings[0].value : '';
    const { counts } = snapshot;
    await base44.asServiceRole.integrations.Core.SendEmail({
      to: toEmail,
      from_name: `${(await companyFor(base44)).company_trading_name} Ops Register`,
      subject: `Hourly Snapshot ${String(now.getHours()).padStart(2,'0')}:00 — ${todayStr}`,
      body: `<h3 style="color:#1e40af">Hourly Change Snapshot — ${String(now.getHours()).padStart(2,'0')}:00</h3>
<p style="font-family:Arial,sans-serif;font-size:13px">Changes since last EOD (${new Date(baselineISO).toLocaleString('en-GB')}):</p>
<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px">
  <tr><td style="padding:4px 12px;background:#f1f5f9;font-weight:bold">Tickets changed</td><td style="padding:4px 12px">${counts.changed_tickets}</td></tr>
  <tr><td style="padding:4px 12px;background:#f1f5f9;font-weight:bold">Invoices changed</td><td style="padding:4px 12px">${counts.changed_invoices}</td></tr>
  <tr><td style="padding:4px 12px;background:#f1f5f9;font-weight:bold">New payments</td><td style="padding:4px 12px">${counts.new_payments}</td></tr>
</table>
<p style="color:#64748b;font-size:11px;margin-top:12px">Snapshot stored securely. Download the full merged register from Settings → Ops Register.</p>`,
    });
  } catch (_) {}

  // Prune — keep last 24
  try {
    const all = await base44.asServiceRole.entities.AppSetting.filter({ category: 'hourly_snapshot' });
    all.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    for (const old of all.slice(24)) {
      await base44.asServiceRole.entities.AppSetting.delete(old.id);
    }
  } catch (_) {}

  return Response.json({
    success: true,
    generated_at: now.toISOString(),
    baseline_from: baselineISO,
    counts: snapshot.counts,
    file_uri: upload.file_uri,
  });
});
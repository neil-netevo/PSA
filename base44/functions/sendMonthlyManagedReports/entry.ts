import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { getPilotClientIds } from '../../shared/securityReport.ts';

// Automation function: runs monthly, sends managed service reports to all active managed clients
Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  // Support both scheduled (no user) and manual (admin user) invocations
  let user = null;
  try { user = await base44.auth.me(); } catch {}
  if (user && user.role !== 'admin') {
    return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
  }

  // Get all active managed services clients
  const clients = await base44.asServiceRole.entities.Client.filter({ status: 'Active', client_type: 'Managed Services' });
  console.log(`[sendMonthlyManagedReports] Processing ${clients.length} managed clients`);

  // Pilot clients get the new Executive Security & Performance Report instead (reviewed and
  // sent by hand from Security Posture → Reports), so they don't receive two reports.
  const pilot = new Set(await getPilotClientIds(base44).catch(() => []));

  const results = [];
  for (const client of clients) {
    if (pilot.has(client.id)) {
      results.push({ client: client.company_name, status: 'skipped', reason: 'security report pilot' });
      continue;
    }
    if (!client.email) {
      results.push({ client: client.company_name, status: 'skipped', reason: 'no email' });
      continue;
    }
    try {
      const res = await base44.asServiceRole.functions.invoke('generateManagedReport', {
        client_id: client.id,
        send_email: true,
        is_automated: true,
      });
      results.push({ client: client.company_name, status: res?.success ? 'sent' : 'error' });
    } catch (e) {
      console.error(`[sendMonthlyManagedReports] Error for ${client.company_name}:`, e.message);
      results.push({ client: client.company_name, status: 'error', reason: e.message });
    }
  }

  const sent = results.filter(r => r.status === 'sent').length;
  console.log(`[sendMonthlyManagedReports] Done — ${sent}/${clients.length} sent`);
  return Response.json({ success: true, processed: results.length, sent, results });
});
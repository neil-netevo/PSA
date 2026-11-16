import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { loggedRun, upsertSnapshots, ukPeriod, previousPeriod } from '../../shared/securityJobs.ts';
import { computeScore, parseWeights, serviceMetrics, vulnValue, WEIGHTS_SETTING } from '../../shared/securityScore.ts';

// "Security Score Nightly" 02:30, after the ThreatDown (02:00) and NetLock (02:15) jobs.
// For every client with a ThreatDown or NetLock snapshot:
//   → SecuritySnapshot source 'psa'   (ticket and SLA figures, last 30 days)
//   → SecuritySnapshot source 'score' (0–100 score, rating, parts, last month's score)
// Reads the PSA only.

async function run(b: any) {
  const s = b.asServiceRole.entities;
  const [current, policies, weightRows] = await Promise.all([
    s.SecuritySnapshot.filter({ period: 'current' }, 'client_id', 5000),
    s.SLAPolicy.list('name', 100).catch(() => []),
    s.AppSetting.filter({ key: WEIGHTS_SETTING }),
  ]);
  const weights = parseWeights(weightRows[0]?.value);
  const bySource = (cid: string, src: string) => current.find((r: any) => r.client_id === cid && r.source === src)?.metrics ?? null;
  const clientIds = [...new Set(current.filter((r: any) => r.source === 'threatdown' || r.source === 'netlock').map((r: any) => r.client_id))] as string[];
  const prev = previousPeriod(ukPeriod());

  let snapshots = 0;
  const errors: string[] = [];
  for (const cid of clientIds) {
    try {
      const [tickets, vulns, lastMonth] = await Promise.all([
        s.Ticket.filter({ client_id: cid }, '-created_date', 5000),
        s.VulnFinding.filter({ client_id: cid }, 'cve', 5000),
        s.SecuritySnapshot.filter({ client_id: cid, source: 'score', period: prev }),
      ]);
      const psa = serviceMetrics(tickets, policies);
      await upsertSnapshots(b, cid, 'psa', psa);

      const td = bySource(cid, 'threatdown'), nl = bySource(cid, 'netlock');
      const open = vulns.filter((v: any) => v.status === 'open');
      const crit = open.filter((v: any) => v.severity === 'critical').length;
      const high = open.filter((v: any) => v.severity === 'high').length;
      // Measured only once a source has reported findings for this client; "0 found" from a
      // source that isn't scanning would otherwise score a perfect 100.
      const vulnsMeasured = vulns.length > 0;
      const patch = nl?.devices_total ? ((nl.devices_total - (nl.devices_missing_security || 0)) / nl.devices_total) * 100 : null;

      const result = computeScore({
        coverage: td?.coverage_pct ?? null,
        vulns: vulnsMeasured ? vulnValue(crit, high) : null,
        patch,
        sla: psa.sla_pct,
      }, weights);
      const lastScore = lastMonth[0]?.metrics?.score ?? null;
      await upsertSnapshots(b, cid, 'score', {
        ...result,
        weights,
        vulns_measured: vulnsMeasured,
        vulns_open_critical: crit,
        vulns_open_high: high,
        vulns_open_medium: open.filter((v: any) => v.severity === 'medium').length,
        last_month_score: lastScore,
        change: result.score != null && lastScore != null ? result.score - lastScore : null,
      });
      snapshots++;
    } catch (e) {
      errors.push(`${cid}: ${(e as Error).message}`);
    }
  }
  if (errors.length && !snapshots) throw new Error(errors.join('; '));
  return { clients: clientIds.length, snapshots, errors };
}

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const r = await loggedRun(b, 'security.score', body.trigger === 'schedule' ? 'schedule' : 'manual', true, () => run(b));
  return Response.json({ success: r.ok, ...r });
});

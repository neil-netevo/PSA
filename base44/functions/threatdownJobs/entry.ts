import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import {
  isConfigured, listSites, listSiteEndpoints, listDetections, matchEndpointsToAssets, type TdDetection,
} from '../../shared/threatdownApi.ts';
import { loggedRun, upsertSnapshots, foldedTicket, ukPeriod, previousPeriod } from '../../shared/securityJobs.ts';

// ThreatDown OneView jobs. READ-ONLY towards ThreatDown.
//   { action: 'nightly' }     "ThreatDown Nightly Sync" 02:00: endpoint + detection snapshot per mapped client
//   { action: 'detections' }  "ThreatDown Detections" every 15 min: new detections → SecurityAlert (+ folded ticket)
// Only clients mapped in Settings → Security Integrations are touched.

const STALE_DAYS = 7;
const REPEAT_COUNT = 3;          // this many detections on one device in 24 h opens a ticket
const CURSOR_KEY = 'threatdown_detections_cursor';

async function mappedClients(b: any) {
  const all = await b.asServiceRole.entities.Client.list('company_name', 5000);
  return all.filter((c: any) => c.threatdown_site_id);
}

async function siteIndex(b: any) {
  const [sites, clients] = await Promise.all([listSites(), mappedClients(b)]);
  const byId = new Map(sites.map((s) => [s.id, s]));
  const pairs = clients.map((c: any) => ({ client: c, site: byId.get(c.threatdown_site_id) })).filter((p: any) => p.site);
  const missing = clients.filter((c: any) => !byId.has(c.threatdown_site_id)).map((c: any) => c.company_name);
  return { pairs, missing };
}

// ---------------------------------------------------------------- nightly

async function nightly(b: any) {
  const { pairs, missing } = await siteIndex(b);
  const period = ukPeriod(), prev = previousPeriod(period);
  const detections = await listDetections(pairs.map((p: any) => p.site.nebula_account_id));
  const byAccount = new Map<string, TdDetection[]>();
  for (const d of detections) (byAccount.get(d.account_id) ?? byAccount.set(d.account_id, []).get(d.account_id))!.push(d);

  let snapshots = 0, endpointsTotal = 0;
  const errors: string[] = [];
  for (const { client, site } of pairs) {
    try {
      const [endpoints, assets] = await Promise.all([
        listSiteEndpoints(site.nebula_account_id),
        b.asServiceRole.entities.Asset.filter({ client_id: client.id }, 'name', 5000),
      ]);
      endpointsTotal += endpoints.length;
      const m = matchEndpointsToAssets(endpoints, assets);
      const staleCut = Date.now() - STALE_DAYS * 86400_000;
      const versions: Record<string, number> = {};
      for (const e of endpoints) versions[e.agent_version || 'unknown'] = (versions[e.agent_version || 'unknown'] || 0) + 1;

      const dets = byAccount.get(site.nebula_account_id) ?? [];
      const inPeriod = (d: TdDetection, p: string) => d.detected_at && ukPeriod(new Date(d.detected_at)) === p;
      const last30 = dets.filter((d) => d.detected_at && Date.parse(d.detected_at) > Date.now() - 30 * 86400_000);
      const thisMonth = dets.filter((d) => inPeriod(d, period));
      const byCat = (list: TdDetection[]) => list.reduce((a: any, d) => { const k = d.category || 'Other'; a[k] = (a[k] || 0) + 1; return a; }, {});
      const top = Object.entries(thisMonth.reduce((a: any, d) => { a[d.threat_name] = (a[d.threat_name] || 0) + 1; return a; }, {}))
        .sort((x: any, y: any) => y[1] - x[1]).slice(0, 10).map(([name, count]) => ({ name, count }));

      await upsertSnapshots(b, client.id, 'threatdown', {
        site_id: site.id, site_name: site.name,
        endpoints_total: endpoints.length,
        endpoints_online: endpoints.filter((e) => e.raw?.machine?.online ?? e.raw?.connected).length,
        endpoints_protected: endpoints.filter((e) => e.protected === true).length,
        endpoints_unprotected: endpoints.filter((e) => e.protected === false).map((e) => e.hostname),
        endpoints_stale: endpoints.filter((e) => !e.last_seen || Date.parse(e.last_seen) < staleCut).map((e) => e.hostname),
        agent_versions: versions,
        psa_computers: m.candidates.length,
        coverage_matched: m.matched.length,
        coverage_pct: m.candidates.length ? Math.round((m.matched.length / m.candidates.length) * 100) : null,
        coverage_gaps: m.unprotected.map((a: any) => a.name),
        coverage_protected: m.matched.map((x: any) => x.asset?.name).filter(Boolean),
        not_in_psa: m.threatdown_only.map((e: any) => e.hostname),
        detections_this_month: thisMonth.length,
        detections_this_month_by_category: byCat(thisMonth),
        detections_last_month: dets.filter((d) => inPeriod(d, prev)).length,
        detections_30d: last30.length,
        detections_active: dets.filter((d) => !d.handled).length,
        top_threats_this_month: top,
      });
      snapshots++;
    } catch (e) {
      errors.push(`${client.company_name}: ${(e as Error).message}`);
    }
  }
  if (errors.length && !snapshots) throw new Error(errors.join('; '));
  return { clients: pairs.length, snapshots, endpoints: endpointsTotal, detections: detections.length, missing_sites: missing, errors };
}

// ---------------------------------------------------------------- detections

function severityOf(d: TdDetection) {
  if (!d.handled) return 'critical';
  return /pup|pum|adware/i.test(d.category) ? 'low' : 'medium';
}

async function detectionsJob(b: any) {
  const s = b.asServiceRole.entities;
  const [cursorRow] = await s.AppSetting.filter({ key: CURSOR_KEY });
  const now = new Date().toISOString();
  // First run: start from now, so the history already in ThreatDown doesn't flood tickets.
  if (!cursorRow) {
    await s.AppSetting.create({ key: CURSOR_KEY, value: now, category: 'integrations' });
    return { baseline: now, new_detections: 0, note: 'First run: set the starting point; older detections are not imported' };
  }
  const since = Date.parse(cursorRow.value);

  const { pairs } = await siteIndex(b);
  if (!pairs.length) return { new_detections: 0, note: 'No clients mapped' };
  const clientByAccount = new Map<string, any>(pairs.map((p: any) => [p.site.nebula_account_id, p.client]));
  const all = await listDetections([...clientByAccount.keys()]);
  const fresh = all.filter((d) => d.reported_at && Date.parse(d.reported_at) > since)
    .sort((x, y) => Date.parse(x.reported_at) - Date.parse(y.reported_at));
  if (!fresh.length) return { new_detections: 0, checked: all.length };

  const known = await s.SecurityAlert.filter({ provider: 'ThreatDown' }, '-detected_at', 5000);
  const existing = new Set(known.map((a: any) => a.external_device_id));
  // Detections per device (stored + this batch), for the "same device keeps getting hit" rule.
  const hits: { key: string; at: number }[] = known.filter((a: any) => a.raw_data?.machine_id)
    .map((a: any) => ({ key: `${a.raw_data.account_id}|${a.raw_data.machine_id}`, at: Date.parse(a.detected_at) }));
  let created = 0, tickets = 0, notes = 0, newest = since;
  for (const d of fresh) {
    newest = Math.max(newest, Date.parse(d.reported_at));
    const extId = `det:${d.id}`;
    if (existing.has(extId)) continue;
    const client = clientByAccount.get(d.account_id);
    if (!client) continue;
    const [asset] = d.machine_id ? await s.Asset.filter({ client_id: client.id, threatdown_endpoint_id: d.machine_id }) : [];
    const device = d.machine_name || asset?.name || d.machine_id || 'Unknown device';
    await s.SecurityAlert.create({
      provider: 'ThreatDown', client_id: client.id, client_name: client.company_name, asset_id: asset?.id || null,
      device_name: device, external_device_id: extId,
      alert_type: d.handled ? 'threat_detected' : 'active_infection', severity: severityOf(d),
      status: d.handled ? 'resolved' : 'active',
      message: `${d.threat_name || 'Threat'} (${d.category || 'unknown'}) on ${device}: ${d.action_taken || d.status || 'no action'}`,
      detected_at: d.detected_at || d.reported_at, last_synced: now,
      raw_data: { detection_id: d.id, machine_id: d.machine_id, account_id: d.account_id, path: d.path, status: d.status, action_taken: d.action_taken, category: d.category, threat_name: d.threat_name },
    });
    existing.add(extId);
    if (d.machine_id) hits.push({ key: `${d.account_id}|${d.machine_id}`, at: Date.parse(d.detected_at || d.reported_at) });
    created++;

    // Ticket when the threat wasn't dealt with, or the same device keeps getting hit.
    let reason = '';
    if (!d.handled) reason = 'not quarantined or removed';
    else {
      const at = Date.parse(d.detected_at || d.reported_at), key = `${d.account_id}|${d.machine_id}`;
      const recent = d.machine_id ? hits.filter((h) => h.key === key && Math.abs(h.at - at) < 86400_000).length : 0;
      if (recent >= REPEAT_COUNT) reason = `${recent} detections on this device within 24 hours`;
    }
    if (!reason) continue;
    const line = `${d.reported_at}: ${d.threat_name || 'Threat'} (${d.category}) — ${d.action_taken || d.status}\nPath: ${d.path || '—'}`;
    const r = await foldedTicket(b, {
      key: `td:${client.id}:${d.machine_id || device}`, client_id: client.id, asset_id: asset?.id,
      priority: d.handled ? 'High' : 'Critical', tags: ['threatdown'],
      title: `ThreatDown: ${d.handled ? 'repeated detections' : 'active threat'} on ${device}`,
      description: `ThreatDown reported ${d.handled ? 'repeated detections' : 'a threat it did not quarantine or remove'} on ${device} (${client.company_name}).\nReason: ${reason}\n\n${line}\n\nCheck the device in OneView. Later detections on this device are added here as notes until the ticket is closed.`,
      note: `New detection (${reason}):\n${line}`,
    });
    r.created ? tickets++ : notes++;
  }
  await s.AppSetting.update(cursorRow.id, { value: new Date(newest).toISOString() });
  return { new_detections: created, tickets_created: tickets, notes_added: notes, cursor: new Date(newest).toISOString() };
}

// ---------------------------------------------------------------- entry

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  if (!isConfigured()) return Response.json({ success: false, skipped: true, error: 'ThreatDown is not configured' });
  const trigger = body.trigger === 'schedule' ? 'schedule' : 'manual';

  if (body.action === 'nightly') {
    const r = await loggedRun(b, 'threatdown.sync', trigger, true, () => nightly(b));
    return Response.json({ success: r.ok, ...r });
  }
  if (body.action === 'detections') {
    const r = await loggedRun(b, 'threatdown.detections', trigger, false, () => detectionsJob(b));
    return Response.json({ success: r.ok, ...r });
  }
  return Response.json({ success: false, error: 'Unknown action' }, { status: 400 });
});

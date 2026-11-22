// Client portal → Security tab: the last 30 days from the client's ThreatDown site.
// Same shape the portal has always shown (score, threat counts, active infection, advice).
import { getSite, isConfigured, listDetections, listSiteEndpoints } from './threatdownApi.ts';

const severity = (category: string, name: string): 'critical' | 'high' | 'medium' | 'low' => {
  const t = `${category} ${name}`.toLowerCase();
  if (/(ransom|trojan|rootkit|backdoor|exploit|rat\b|botnet)/.test(t)) return 'critical';
  if (/(malware|virus|worm|spyware|keylog|stealer|miner)/.test(t)) return 'high';
  if (/(pup|pum|adware|hijack|downloader|riskware)/.test(t)) return 'medium';
  return 'low';
};

const isPup = (d: any) => /^(pup|pum)/i.test(String(d.category || '')) || /^(pup|pum)\./i.test(String(d.threat_name || ''));
const devKey = (d: any) => String(d.machine_id || d.machine_name || '').toLowerCase();

/**
 * Detections still unresolved: found and not dealt with, and no later quarantine / removal of the
 * same threat on the same device (ThreatDown often reports "found", then "quarantined" later).
 * Split into real threats and unwanted programs (PUP / PUM), which matter much less.
 */
export function unresolved(detections: any[]) {
  const handledAt = new Map<string, number>();
  for (const d of detections) if (d.handled) {
    const k = `${devKey(d)}|${d.threat_name}`;
    handledAt.set(k, Math.max(handledAt.get(k) || 0, new Date(d.detected_at).getTime() || 0));
  }
  const open = detections.filter((d) => !d.handled && !((handledAt.get(`${devKey(d)}|${d.threat_name}`) || 0) >= (new Date(d.detected_at).getTime() || 0)));
  const threats = open.filter((d) => !isPup(d)), pups = open.filter(isPup);
  return { threats, pups, threatDevices: new Set(threats.map(devKey)), pupDevices: new Set(pups.map(devKey)) };
}

export async function portalSecurityReport(client: any, days = 30) {
  const to = new Date();
  const from = new Date(to.getTime() - days * 86400000);
  const base = {
    client_name: client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim(),
    report_date: to.toLocaleDateString('en-GB', { timeZone: 'Europe/London' }),
    period_label: `Last ${days} days`,
    date_from: from.toISOString().slice(0, 10),
    date_to: to.toISOString().slice(0, 10),
  };
  const site = client.threatdown_site_id && isConfigured() ? await getSite(String(client.threatdown_site_id)) : null;
  if (!site?.nebula_account_id) {
    return { ...base, no_site_found: true, security_score: null, total_threats: 0, critical: 0, high: 0, medium: 0, low: 0,
      recommendation: 'Your devices are not on ThreatDown protection with us yet.' };
  }
  const [endpoints, detections] = await Promise.all([
    listSiteEndpoints(site.nebula_account_id),
    listDetections([site.nebula_account_id], 10),
  ]);
  const recent = detections.filter((d) => d.detected_at && new Date(d.detected_at) >= from);
  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const d of recent) counts[severity(d.category, d.threat_name)]++;
  const open = unresolved(recent);
  const infected = open.threatDevices.size;
  const pupOnly = [...open.pupDevices].filter((k) => !open.threatDevices.has(k)).length;
  const unprotected = endpoints.filter((e) => e.protected === false).length;
  // Threats ThreatDown dealt with count for little; ones still active, or devices not protected, count a lot.
  const score = Math.max(0, Math.min(100, 100 - infected * 30 - unprotected * 10 - pupOnly * 5 - counts.critical * 4 - counts.high * 2 - counts.medium * 1));
  const recommendation = infected
    ? `ACTIVE THREAT: ${infected} device${infected > 1 ? 's have' : ' has'} a threat that has not been removed yet. Please contact our support team.`
    : unprotected ? `${unprotected} device${unprotected > 1 ? 's are' : ' is'} not fully protected. We'll be in touch, or contact our support team.`
    : pupOnly ? `ThreatDown found unwanted software (not a virus) on ${pupOnly} device${pupOnly > 1 ? 's' : ''} that hasn't been removed yet. We'll take a look, or contact us if you'd like it removed now.`
    : recent.length ? `ThreatDown blocked or removed ${recent.length} threat${recent.length > 1 ? 's' : ''} in the last ${days} days. Nothing needs doing.`
    : 'Good security: no threats found in this period.';
  return {
    ...base, threatdown_site_name: site.name, security_score: score, total_threats: recent.length, ...counts,
    infected_endpoints: infected, unwanted_software_endpoints: pupOnly, unprotected_endpoints: unprotected, total_endpoints: endpoints.length, active_infection: infected > 0, recommendation,
  };
}

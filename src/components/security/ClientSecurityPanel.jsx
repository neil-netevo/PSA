import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Loader2, RefreshCw, ShieldPlus } from "lucide-react";
import DeployAgentsModal from "./DeployAgentsModal";
import { RAG, PART_LABELS, ScoreBadge, Change, Pct, Tile, NameList, Sev, fmtWhen } from "./securityUi";

// Client page → Security section. Shows the latest nightly snapshots (ThreatDown, NetLock,
// PSA, score) plus recent ThreatDown alerts and open vulnerability findings.
// `snaps` = { threatdown, netlock, psa, score } current SecuritySnapshot rows (or undefined).

function Block({ title, right, children }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
        {right}
      </div>
      {children}
    </div>
  );
}

export default function ClientSecurityPanel({ client, snaps, isAdmin, onRefreshed }) {
  const [alerts, setAlerts] = useState([]);
  const [vulns, setVulns] = useState([]);
  const [refreshing, setRefreshing] = useState("");
  const [deploying, setDeploying] = useState(false);

  useEffect(() => {
    if (!client?.id) return;
    base44.entities.SecurityAlert.filter({ client_id: client.id, provider: "ThreatDown" }, "-detected_at", 10).then(setAlerts).catch(() => {});
    base44.entities.VulnFinding.filter({ client_id: client.id, status: "open" }, "-cvss", 200).then(setVulns).catch(() => {});
  }, [client?.id, snaps?.score?.taken_at]);

  const td = snaps?.threatdown?.metrics, nl = snaps?.netlock?.metrics, psa = snaps?.psa?.metrics, sc = snaps?.score?.metrics;
  const updated = [snaps?.threatdown, snaps?.netlock, snaps?.score].filter(Boolean).map((r) => r.taken_at).sort().pop();

  const refresh = async () => {
    // Fleet-wide jobs: the same ones that run overnight.
    const steps = [
      ["ThreatDown", "threatdownJobs", { action: "nightly" }],
      ["NetLock", "netlockSecurity", {}],
      ["score", "securityScore", {}],
    ];
    for (const [label, fn, args] of steps) {
      if (fn === "threatdownJobs" && !client.threatdown_site_id) continue;
      setRefreshing(label);
      try { await base44.functions.invoke(fn, { ...args, trigger: "manual" }); } catch { /* shown in Settings → Security Integrations */ }
    }
    setRefreshing("");
    onRefreshed?.();
  };

  const sevOrder = { critical: 0, high: 1, medium: 2, low: 3, unknown: 4 };
  const topVulns = [...vulns].sort((a, b) => (b.known_exploited - a.known_exploited) || (sevOrder[a.severity] - sevOrder[b.severity]) || ((b.cvss || 0) - (a.cvss || 0))).slice(0, 10);
  const r = RAG[sc?.rating];

  return (
    <div className="space-y-5">
      {/* Score */}
      <div className="flex flex-col sm:flex-row gap-4 sm:items-center">
        <div className="flex items-center gap-3">
          <ScoreBadge score={sc?.score ?? null} rating={sc?.rating} size="lg" />
          <div>
            <div className={`text-sm font-semibold ${r?.text || "text-muted-foreground"}`}>
              {r?.label || (sc?.not_enough_data ? "Not enough data" : "No score yet")}
            </div>
            {sc?.not_enough_data && (
              <div className="text-xs text-muted-foreground max-w-[14rem]">A score needs {sc.min_parts} of the 4 parts measured; {sc.parts_measured} so far.</div>
            )}
            <Change value={sc?.change} />
            <div className="text-xs text-muted-foreground mt-0.5">Updated {fmtWhen(updated)}</div>
          </div>
        </div>
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
          {Object.entries(PART_LABELS).map(([k, label]) => {
            const p = sc?.parts?.[k];
            return (
              <div key={k} className="flex items-center justify-between gap-2 text-sm">
                <span className="text-muted-foreground truncate">{label} <span className="text-xs">({p?.weight ?? "–"})</span></span>
                {p?.used ? <Pct value={p.value} /> : <span className="text-xs text-muted-foreground">not measured</span>}
              </div>
            );
          })}
        </div>
        <div className="flex gap-2 self-start">
          <Button size="sm" onClick={() => setDeploying(true)}>
            <ShieldPlus className="h-4 w-4 mr-1" /> Deploy agents
          </Button>
          {isAdmin && (
            <Button variant="outline" size="sm" onClick={refresh} disabled={!!refreshing}>
              {refreshing ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-1" />}
              {refreshing ? `Refreshing ${refreshing}…` : "Refresh now"}
            </Button>
          )}
        </div>
      </div>
      {deploying && <DeployAgentsModal client={client} onClose={() => setDeploying(false)} />}

      {/* Protection */}
      <Block title="Endpoint protection (ThreatDown)" right={td?.site_name && <span className="text-xs text-muted-foreground">Site: {td.site_name}</span>}>
        {!td ? (
          <p className="text-sm text-muted-foreground">{client.threatdown_site_id ? "Waiting for the first nightly sync." : "Not mapped to a ThreatDown site (Settings → Security Integrations)."}</p>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <Tile label="Coverage" hint={`${td.coverage_matched} of ${td.psa_computers} PSA computers`}><Pct value={td.coverage_pct} /></Tile>
              <Tile label="Protected endpoints" hint={`${td.endpoints_online} online now`}>{td.endpoints_protected} / {td.endpoints_total}</Tile>
              <Tile label="Detections (30 days)" hint={`${td.detections_this_month} this month · ${td.detections_last_month} last month`}>{td.detections_30d}</Tile>
              <Tile label="Still active">{td.detections_active ? <span className="text-red-600 dark:text-red-400">{td.detections_active}</span> : 0}</Tile>
            </div>
            <div className="grid md:grid-cols-2 gap-3 pt-1">
              <div><div className="text-xs text-muted-foreground mb-1">PSA computers without ThreatDown</div><NameList items={td.coverage_gaps} empty="None — every computer is covered" /></div>
              <div><div className="text-xs text-muted-foreground mb-1">Not seen for 7+ days</div><NameList items={td.endpoints_stale} /></div>
              {td.endpoints_unprotected?.length > 0 && <div><div className="text-xs text-muted-foreground mb-1">Agent installed but not protected</div><NameList items={td.endpoints_unprotected} /></div>}
              {td.not_in_psa?.length > 0 && <div><div className="text-xs text-muted-foreground mb-1">In ThreatDown but not in the PSA</div><NameList items={td.not_in_psa} /></div>}
            </div>
          </>
        )}
      </Block>

      {/* Threats */}
      {td && (
        <Block title="Recent ThreatDown alerts">
          {alerts.length === 0 ? <p className="text-sm text-muted-foreground">No detections recorded since the sync started.</p> : (
            <div className="border border-border rounded-lg divide-y divide-border">
              {alerts.map((a) => (
                <div key={a.id} className="px-3 py-2 text-sm flex items-start justify-between gap-3">
                  <div className="min-w-0"><Sev value={a.severity} /> <span className="ml-1">{a.message}</span></div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">{fmtWhen(a.detected_at)}</span>
                </div>
              ))}
            </div>
          )}
        </Block>
      )}

      {/* Patching */}
      <Block title="Patching and device health (NetLock)">
        {!nl ? (
          <p className="text-sm text-muted-foreground">No NetLock devices are linked to this client's assets.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <Tile label="Up to date on security updates" hint={`${nl.devices_total - nl.devices_missing_security} of ${nl.devices_total} devices`}>
                <Pct value={nl.devices_total ? Math.round(((nl.devices_total - nl.devices_missing_security) / nl.devices_total) * 100) : null} />
              </Tile>
              <Tile label="NetLock compliance" hint="updates in NetLock's compliance scope"><Pct value={nl.patch_compliance_pct} /></Tile>
              <Tile label="Reboot needed">{nl.reboot_required?.length || 0}</Tile>
              <Tile label="Online" hint={`${nl.devices_offline_7d?.length || 0} offline 7+ days`}>{nl.devices_online} / {nl.devices_total}</Tile>
            </div>
            <div className="grid md:grid-cols-2 gap-3 pt-1">
              <div><div className="text-xs text-muted-foreground mb-1">Missing security updates</div><NameList items={nl.devices_missing_security_list} /></div>
              <div><div className="text-xs text-muted-foreground mb-1">Reboot needed</div><NameList items={nl.reboot_required} /></div>
              {nl.unsupported_os?.length > 0 && <div><div className="text-xs text-muted-foreground mb-1">Unsupported operating system</div><NameList items={nl.unsupported_os} /></div>}
              {nl.devices_offline_7d?.length > 0 && <div><div className="text-xs text-muted-foreground mb-1">Offline 7+ days</div><NameList items={nl.devices_offline_7d} /></div>}
            </div>
          </>
        )}
      </Block>

      {/* Vulnerabilities */}
      <Block title="Vulnerabilities">
        {!sc?.vulns_measured && vulns.length === 0 ? (
          <p className="text-sm text-muted-foreground">No vulnerability source yet: NetLock isn't reporting CVEs and this site has no ThreatDown Vulnerability Assessment.</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2 max-w-md">
              <Tile label="Critical">{sc?.vulns_open_critical ?? 0}</Tile>
              <Tile label="High">{sc?.vulns_open_high ?? 0}</Tile>
              <Tile label="Medium">{sc?.vulns_open_medium ?? 0}</Tile>
            </div>
            {topVulns.length > 0 && (
              <div className="border border-border rounded-lg divide-y divide-border">
                {topVulns.map((v) => (
                  <div key={v.id} className="px-3 py-2 text-sm flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Sev value={v.severity} /> <span className="font-mono text-xs ml-1">{v.cve}</span>
                      {v.known_exploited && <span className="ml-2 text-xs text-red-600 dark:text-red-400 font-medium">known exploited</span>}
                      <div className="text-muted-foreground text-xs truncate">{v.title}</div>
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">{v.device_count} device{v.device_count === 1 ? "" : "s"}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Block>

      {/* Service */}
      {psa && (
        <Block title="Service (last 30 days)">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <Tile label="Tickets raised">{psa.tickets_raised}</Tile>
            <Tile label="Tickets resolved">{psa.tickets_resolved}</Tile>
            <Tile label="Resolved within SLA" hint={psa.sla_measured ? `${psa.sla_met} of ${psa.sla_measured}` : "no tickets with a target"}><Pct value={psa.sla_pct} /></Tile>
            <Tile label="Average resolution" hint="business hours">{psa.avg_resolution_hours != null ? `${psa.avg_resolution_hours} h` : "—"}</Tile>
          </div>
        </Block>
      )}
    </div>
  );
}

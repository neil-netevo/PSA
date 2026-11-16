import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { ChevronDown, ChevronUp, Loader2, Search, ShieldCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ScoreBadge, Pct, Sev, fmtWhen } from "@/components/security/securityUi";
import ReportsTab from "@/components/security/ReportsTab";

// Security Posture: every client with security data side by side, and open vulnerabilities
// across all clients. Read-only; figures come from the nightly SecuritySnapshot rows.

const SEV_RANK = { critical: 0, high: 1, medium: 2, low: 3, unknown: 4 };

function useSort(initial) {
  const [sort, setSort] = useState(initial);
  const toggle = (col) => setSort((s) => ({ col, dir: s.col === col && s.dir === "asc" ? "desc" : "asc" }));
  const apply = (rows) => [...rows].sort((a, b) => {
    const av = a[sort.col], bv = b[sort.col];
    if (av == null && bv == null) return 0;
    if (av == null) return 1; // blanks last either way
    if (bv == null) return -1;
    const c = typeof av === "number" ? av - bv : String(av).localeCompare(String(bv), undefined, { numeric: true });
    return sort.dir === "asc" ? c : -c;
  });
  return { sort, toggle, apply };
}

function Th({ col, sorter, children }) {
  const on = sorter.sort.col === col;
  return (
    <th className="px-3 py-2 font-medium text-left whitespace-nowrap cursor-pointer select-none" onClick={() => sorter.toggle(col)}>
      {children}
      {on ? (sorter.sort.dir === "asc" ? <ChevronUp className="h-3 w-3 inline ml-0.5" /> : <ChevronDown className="h-3 w-3 inline ml-0.5" />)
        : <ChevronUp className="h-3 w-3 inline ml-0.5 opacity-20" />}
    </th>
  );
}

const num = (v, warn) => (v == null ? <span className="text-muted-foreground">—</span>
  : <span className={`tabular-nums ${v > 0 && warn ? "text-red-600 dark:text-red-400 font-medium" : ""}`}>{v}</span>);

export default function SecurityPosture() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = ["clients", "vulns", "reports"].includes(params.get("tab")) ? params.get("tab") : "clients";
  const setTab = (t) => setParams(t === "clients" ? {} : { tab: t }, { replace: true });
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => { base44.auth.me().then((u) => setIsAdmin(u?.role === "admin")).catch(() => {}); }, []);
  const [loading, setLoading] = useState(true);
  const [snaps, setSnaps] = useState([]);
  const [clients, setClients] = useState([]);
  const [vulns, setVulns] = useState([]);
  const [search, setSearch] = useState("");
  const [vulnStatus, setVulnStatus] = useState("open");

  useEffect(() => {
    Promise.all([
      base44.entities.SecuritySnapshot.filter({ period: "current" }, "client_id", 5000),
      base44.entities.Client.list("company_name", 5000),
      base44.entities.VulnFinding.list("-last_seen", 5000),
    ]).then(([s, c, v]) => { setSnaps(s); setClients(c); setVulns(v); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const clientName = useMemo(() => Object.fromEntries(clients.map((c) => [c.id, c.company_name])), [clients]);
  const open = (cid) => navigate(`/clients/${cid}#security`);

  // ---- clients tab
  const rows = useMemo(() => {
    const by = {};
    for (const s of snaps) (by[s.client_id] ||= {})[s.source] = s;
    return Object.entries(by).map(([cid, src]) => {
      const td = src.threatdown?.metrics, nl = src.netlock?.metrics, sc = src.score?.metrics, psa = src.psa?.metrics;
      const synced = [src.threatdown, src.netlock].filter(Boolean).map((r) => r.taken_at).sort().pop();
      return {
        id: cid,
        name: clientName[cid] || "(unknown client)",
        score: sc?.score ?? null,
        notEnough: !!sc?.not_enough_data,
        measured: sc?.parts_measured ?? null,
        rating: sc?.rating,
        change: sc?.change ?? null,
        coverage: td?.coverage_pct ?? null,
        gaps: td ? (td.coverage_gaps?.length || 0) : null,
        detections: td ? td.detections_30d : null,
        active: td ? td.detections_active : null,
        patch: nl?.devices_total ? Math.round(((nl.devices_total - nl.devices_missing_security) / nl.devices_total) * 100) : null,
        missingSec: nl ? nl.devices_missing_security : null,
        reboot: nl ? (nl.reboot_required?.length || 0) : null,
        critHigh: sc?.vulns_measured ? (sc.vulns_open_critical || 0) + (sc.vulns_open_high || 0) : null,
        sla: psa?.sla_pct ?? null,
        synced,
        sources: [td && "ThreatDown", nl && "NetLock"].filter(Boolean).join(", "),
      };
    });
  }, [snaps, clientName]);
  const clientSort = useSort({ col: "score", dir: "asc" });
  const q = search.trim().toLowerCase();
  const shownRows = clientSort.apply(rows.filter((r) => !q || r.name.toLowerCase().includes(q)));

  // ---- vulnerabilities tab: one row per CVE across clients
  const cves = useMemo(() => {
    const by = {};
    for (const v of vulns) {
      if (vulnStatus !== "all" && v.status !== vulnStatus) continue;
      const r = (by[v.cve] ||= { cve: v.cve, title: v.title, severity: v.severity, sevRank: SEV_RANK[v.severity] ?? 4, cvss: v.cvss ?? null, kev: false, clients: [], devices: 0, first_seen: v.first_seen });
      r.kev ||= !!v.known_exploited;
      if ((SEV_RANK[v.severity] ?? 4) < r.sevRank) { r.severity = v.severity; r.sevRank = SEV_RANK[v.severity]; }
      if ((v.cvss ?? -1) > (r.cvss ?? -1)) r.cvss = v.cvss;
      r.clients.push({ id: v.client_id, name: clientName[v.client_id] || v.client_id, devices: v.device_count || 0 });
      r.devices += v.device_count || 0;
      if (v.first_seen && (!r.first_seen || v.first_seen < r.first_seen)) r.first_seen = v.first_seen;
      r.title ||= v.title;
    }
    return Object.values(by).map((r) => ({ ...r, kevRank: r.kev ? 0 : 1, clientCount: r.clients.length }));
  }, [vulns, vulnStatus, clientName]);
  const vulnSort = useSort({ col: "sevRank", dir: "asc" });
  const shownCves = vulnSort.apply(cves.filter((r) => !q || r.cve.toLowerCase().includes(q) || (r.title || "").toLowerCase().includes(q) || r.clients.some((c) => c.name.toLowerCase().includes(q))));

  const tabBtn = (key, label, count) => (
    <button onClick={() => setTab(key)}
      className={`px-3 py-1.5 text-sm rounded-md transition-colors ${tab === key ? "bg-card shadow-sm text-foreground font-medium" : "text-muted-foreground hover:text-foreground"}`}>
      {label} <span className="text-xs text-muted-foreground ml-1">{count}</span>
    </button>
  );

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-[1400px]">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" /> Security Posture</h1>
          <p className="text-sm text-muted-foreground">Nightly figures from ThreatDown, NetLock and the PSA. Click a client to open its Security section.</p>
        </div>
        {tab !== "reports" && (
          <div className="relative">
            <Search className="h-4 w-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tab === "clients" ? "Search clients" : "Search CVE, title or client"} className="pl-8 w-64 max-w-full" />
          </div>
        )}
      </div>

      <div className="inline-flex bg-muted rounded-lg p-1 gap-1">
        {tabBtn("clients", "Clients", rows.length)}
        {tabBtn("vulns", "Vulnerabilities", cves.length)}
        {isAdmin && tabBtn("reports", "Reports", "")}
      </div>

      {tab === "reports" ? (
        isAdmin ? <ReportsTab clientName={clientName} securityClientIds={rows.map((r) => r.id)} />
          : <p className="text-sm text-muted-foreground py-8 text-center">Only admins can see reports.</p>
      ) : loading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : tab === "clients" ? (
        rows.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">No security data yet. Map clients in Settings → Security Integrations; figures appear after the nightly sync.</p>
        ) : (
          <div className="bg-card border border-border rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted text-muted-foreground text-xs">
                <tr>
                  <Th col="score" sorter={clientSort}>Score</Th>
                  <Th col="name" sorter={clientSort}>Client</Th>
                  <Th col="coverage" sorter={clientSort}>Coverage</Th>
                  <Th col="gaps" sorter={clientSort}>Unprotected</Th>
                  <Th col="detections" sorter={clientSort}>Detections 30d</Th>
                  <Th col="active" sorter={clientSort}>Active</Th>
                  <Th col="patch" sorter={clientSort}>Patched</Th>
                  <Th col="missingSec" sorter={clientSort}>Missing security</Th>
                  <Th col="reboot" sorter={clientSort}>Reboot</Th>
                  <Th col="critHigh" sorter={clientSort}>Crit/high vulns</Th>
                  <Th col="sla" sorter={clientSort}>SLA</Th>
                  <Th col="synced" sorter={clientSort}>Last sync</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shownRows.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/50 cursor-pointer" onClick={() => open(r.id)}>
                    <td className="px-3 py-2" title={r.notEnough ? `Not enough data: ${r.measured} of 4 parts measured (needs 2)` : undefined}>
                      <ScoreBadge score={r.score} rating={r.rating} size="sm" />
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-foreground">{r.name}</div>
                      <div className="text-xs text-muted-foreground">{r.sources}{r.notEnough ? " · not enough data for a score" : ""}{r.change ? ` · ${r.change > 0 ? "▲" : "▼"} ${Math.abs(r.change)}` : ""}</div>
                    </td>
                    <td className="px-3 py-2"><Pct value={r.coverage} /></td>
                    <td className="px-3 py-2">{num(r.gaps, true)}</td>
                    <td className="px-3 py-2">{num(r.detections)}</td>
                    <td className="px-3 py-2">{num(r.active, true)}</td>
                    <td className="px-3 py-2"><Pct value={r.patch} /></td>
                    <td className="px-3 py-2">{num(r.missingSec, true)}</td>
                    <td className="px-3 py-2">{num(r.reboot)}</td>
                    <td className="px-3 py-2">{r.critHigh == null ? <span className="text-xs text-muted-foreground">not measured</span> : num(r.critHigh, true)}</td>
                    <td className="px-3 py-2"><Pct value={r.sla} /></td>
                    <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{fmtWhen(r.synced)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm flex-wrap">
            <span className="text-muted-foreground">Show</span>
            {["open", "remediated", "accepted", "all"].map((s) => (
              <button key={s} onClick={() => setVulnStatus(s)}
                className={`px-2.5 py-1 rounded-md capitalize border ${vulnStatus === s ? "border-primary text-primary bg-primary/5" : "border-border text-muted-foreground hover:text-foreground"}`}>{s}</button>
            ))}
          </div>
          {cves.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              {vulns.length === 0
                ? "No vulnerability findings from any source yet. NetLock isn't reporting CVEs and no client site has ThreatDown Vulnerability Assessment."
                : `No ${vulnStatus === "all" ? "" : vulnStatus + " "}findings.`}
            </p>
          ) : (
            <div className="bg-card border border-border rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted text-muted-foreground text-xs">
                  <tr>
                    <Th col="sevRank" sorter={vulnSort}>Severity</Th>
                    <Th col="cve" sorter={vulnSort}>CVE</Th>
                    <Th col="cvss" sorter={vulnSort}>CVSS</Th>
                    <Th col="kevRank" sorter={vulnSort}>Known exploited</Th>
                    <Th col="clientCount" sorter={vulnSort}>Clients</Th>
                    <Th col="devices" sorter={vulnSort}>Devices</Th>
                    <Th col="first_seen" sorter={vulnSort}>First seen</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {shownCves.map((r) => (
                    <tr key={r.cve} className="align-top">
                      <td className="px-3 py-2"><Sev value={r.severity} /></td>
                      <td className="px-3 py-2">
                        <div className="font-mono text-xs">{r.cve}</div>
                        <div className="text-xs text-muted-foreground max-w-md">{r.title}</div>
                      </td>
                      <td className="px-3 py-2 tabular-nums">{r.cvss ?? "—"}</td>
                      <td className="px-3 py-2">{r.kev ? <span className="text-xs text-red-600 dark:text-red-400 font-medium">Yes</span> : <span className="text-xs text-muted-foreground">No</span>}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          {r.clients.map((c) => (
                            <button key={c.id} onClick={() => open(c.id)} className="text-xs px-1.5 py-0.5 rounded bg-muted hover:bg-muted/70 text-foreground">
                              {c.name} ({c.devices})
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-2 tabular-nums">{r.devices}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{r.first_seen ? new Date(r.first_seen).toLocaleDateString("en-GB") : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

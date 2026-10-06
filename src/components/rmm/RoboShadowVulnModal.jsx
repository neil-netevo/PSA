import { useState, useMemo } from "react";
import { ShieldAlert, Bug, ChevronDown, ChevronRight, Search, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function cvssColor(cvss) {
  if (cvss >= 9) return "bg-red-600 text-white";
  if (cvss >= 7) return "bg-orange-500 text-white";
  if (cvss >= 4) return "bg-amber-400 text-black";
  return "bg-slate-300 text-slate-700";
}

function severityBadge(count, label, color) {
  return (
    <div className="flex flex-col items-center gap-0.5 p-3 rounded-lg bg-muted/50">
      <span className={`text-2xl font-bold ${color}`}>{count ?? 0}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

function CveRow({ cve }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="border-l-2 border-border pl-3 py-1.5">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="font-mono text-xs font-semibold text-foreground">{cve.cveId || cve.cveIdField || "—"}</span>
        <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${cvssColor(cve.cvss)}`}>
          {cve.cvss?.toFixed(1) ?? "—"}
        </span>
        <button
          className="text-xs text-blue-500 hover:underline ml-auto"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Hide" : "Details"}
        </button>
      </div>
      {expanded && (
        <div className="mt-1.5 space-y-1">
          <p className="text-xs text-muted-foreground leading-relaxed">{cve.description || "No description available."}</p>
          {cve.cpeUri && (
            <p className="text-xs text-muted-foreground/70 font-mono break-all">CPE: {cve.cpeUri}</p>
          )}
        </div>
      )}
      {!expanded && cve.description && (
        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{cve.description}</p>
      )}
    </div>
  );
}

function AppCard({ app }) {
  const [expanded, setExpanded] = useState(false);
  const cveCount = app.cves?.length || 0;
  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        className="w-full flex items-center gap-3 p-3 hover:bg-muted/40 text-left"
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-foreground truncate">{app.appName || "Unknown Application"}</p>
          <p className="text-xs text-muted-foreground">
            {app.appVendor || "—"} {app.appVersion ? `· v${app.appVersion}` : ""}
          </p>
        </div>
        <span className={`text-xs font-bold px-2 py-1 rounded ${cvssColor(app.cvss)}`}>
          {app.cvss?.toFixed(1) ?? "—"}
        </span>
        <span className="text-xs text-muted-foreground whitespace-nowrap">
          {cveCount} CVE{cveCount !== 1 ? "s" : ""}
        </span>
      </button>
      {expanded && (
        <div className="px-3 pb-3 space-y-1.5 bg-muted/20">
          {app.cves?.length > 0 ? (
            app.cves.map((cve, i) => <CveRow key={i} cve={cve} />)
          ) : (
            <p className="text-xs text-muted-foreground py-2">No CVE details available.</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function RoboShadowVulnModal({ device, vulnData, loading, onClose }) {
  const [search, setSearch] = useState("");

  const summary = vulnData?.summary || null;
  const applications = vulnData?.applications || [];

  const filteredApps = useMemo(() => {
    const sorted = [...applications].sort((a, b) => (b.cvss || 0) - (a.cvss || 0));
    if (!search.trim()) return sorted;
    const q = search.toLowerCase();
    return sorted.filter(a =>
      (a.appName || "").toLowerCase().includes(q) ||
      (a.appVendor || "").toLowerCase().includes(q) ||
      (a.cves || []).some(c => (c.cveId || "").toLowerCase().includes(q))
    );
  }, [applications, search]);

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border sticky top-0 bg-card z-10">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-foreground truncate">{device.device_name}</h3>
            <p className="text-xs text-muted-foreground">{device.os_name} {device.os_version}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <span className="text-xl">×</span>
          </Button>
        </div>

        <div className="p-4 space-y-4">
          {loading ? (
            <div className="space-y-2">{[1, 2, 3].map(i => <div key={i} className="h-16 bg-muted rounded animate-pulse" />)}</div>
          ) : vulnData?.error ? (
            <div className="text-sm text-red-600">{vulnData.error}</div>
          ) : summary ? (
            <>
              {/* Summary stats */}
              <div className="grid grid-cols-4 gap-3">
                {severityBadge(summary.critical, "Critical", "text-red-600")}
                {severityBadge(summary.high, "High", "text-orange-600")}
                {severityBadge(summary.medium, "Medium", "text-amber-600")}
                {severityBadge(summary.low, "Low", "text-slate-600")}
              </div>

              {/* Summary info */}
              <div className="grid grid-cols-2 gap-3 text-xs border border-border rounded-lg p-3 bg-muted/20">
                <div><span className="text-muted-foreground">Total CVEs: </span><span className="font-semibold text-foreground">{summary.cves ?? "—"}</span></div>
                <div><span className="text-muted-foreground">CVSS Score: </span><span className="font-semibold text-foreground">{summary.cvss?.toFixed(1) ?? "—"}</span></div>
                <div><span className="text-muted-foreground">OS: </span><span className="font-medium text-foreground">{summary.operatingSystem || "—"}</span></div>
                <div><span className="text-muted-foreground">Type: </span><span className="font-medium text-foreground">{summary.type || "—"}</span></div>
                <div><span className="text-muted-foreground">User: </span><span className="font-medium text-foreground">{summary.user || "—"}</span></div>
                <div><span className="text-muted-foreground">MAC: </span><span className="font-medium text-foreground">{summary.macAddress || "—"}</span></div>
              </div>

              {/* Applications */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-sm font-semibold flex items-center gap-1.5">
                    <Bug className="h-4 w-4 text-muted-foreground" />
                    Vulnerable Applications ({filteredApps.length})
                  </h4>
                </div>
                {applications.length > 0 && (
                  <div className="relative mb-2">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      placeholder="Search apps or CVEs..."
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                )}
                <div className="space-y-2 max-h-[40vh] overflow-y-auto pr-1">
                  {filteredApps.length > 0 ? (
                    filteredApps.map((app, i) => <AppCard key={app.appId || i} app={app} />)
                  ) : (
                    <div className="text-center py-6 text-sm text-muted-foreground">
                      {applications.length === 0 ? "No vulnerable applications detected." : "No results match your search."}
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No vulnerability data available.</p>
          )}

          {/* Device info */}
          <div className="border-t border-border pt-4">
            <h4 className="text-sm font-semibold mb-2">Device Info</h4>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <InfoRow label="IP Address" value={device.ip_address} />
              <InfoRow label="MAC Address" value={device.mac_address} />
              <InfoRow label="Machine Type" value={device.machine_type} />
              <InfoRow label="Logged On User" value={device.logged_on_user} />
              <InfoRow label="Agent Version" value={device.agent_version} />
              <InfoRow label="Net Score" value={device.net_score} />
              <InfoRow label="Last Scan" value={device.last_scan_time ? new Date(device.last_scan_time).toLocaleString("en-GB") : null} />
              <InfoRow label="Last Synced" value={device.last_synced ? new Date(device.last_synced).toLocaleString("en-GB") : null} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <p className="text-foreground font-medium">{value || "—"}</p>
    </div>
  );
}
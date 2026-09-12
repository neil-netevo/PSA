import { useState, useEffect, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { ShieldAlert, RefreshCw, Loader2, ChevronDown, ChevronUp, AlertTriangle, CheckCircle2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const PROVIDER_COLORS = {
  ThreatDown: { bg: "bg-blue-500/10", text: "text-blue-600", border: "border-blue-500/20" },
  RoboShadow: { bg: "bg-purple-500/10", text: "text-purple-600", border: "border-purple-500/20" },
  Webroot:    { bg: "bg-green-500/10", text: "text-green-600", border: "border-green-500/20" },
};

const SEVERITY_COLORS = {
  critical: "text-red-600 bg-red-500/10",
  high: "text-orange-600 bg-orange-500/10",
  medium: "text-yellow-600 bg-yellow-500/10",
  low: "text-blue-600 bg-blue-500/10",
  info: "text-muted-foreground bg-muted",
};

const ALERT_TYPE_LABELS = {
  threat_detected: "Threat Detected",
  active_infection: "Active Infection",
  device_offline: "Device Offline",
  agent_offline: "Agent Offline",
  os_end_of_life: "OS End of Life",
  vulnerability_critical: "Critical CVE",
  vulnerability_high: "High CVE",
  antivirus_disabled: "Antivirus Disabled",
  license_expired: "License Expired",
};

export default function UnifiedSecurityAlertsPanel() {
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [expanded, setExpanded] = useState(true);
  const [filter, setFilter] = useState({ provider: "all", severity: "all", status: "active" });

  const load = useCallback(async () => {
    try {
      const data = await base44.entities.SecurityAlert.list("-detected_at", 500);
      setAlerts(data);
    } catch (err) {
      console.error("Failed to load security alerts:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const syncNow = async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      const res = await base44.functions.invoke("syncSecurityAlerts", {});
      const data = res?.data || res;
      setSyncResult(data);
      await load();
    } catch (err) {
      setSyncResult({ error: err.message || "Sync failed" });
    } finally {
      setSyncing(false);
    }
  };

  const dismiss = async (id) => {
    try {
      await base44.entities.SecurityAlert.update(id, { status: "dismissed" });
      setAlerts(prev => prev.filter(a => a.id !== id));
    } catch {}
  };

  const filtered = alerts.filter(a => {
    if (filter.provider !== "all" && a.provider !== filter.provider) return false;
    if (filter.severity !== "all" && a.severity !== filter.severity) return false;
    if (filter.status !== "all" && a.status !== filter.status) return false;
    return true;
  });

  const stats = {
    total: alerts.filter(a => a.status === "active").length,
    critical: alerts.filter(a => a.status === "active" && a.severity === "critical").length,
    high: alerts.filter(a => a.status === "active" && a.severity === "high").length,
    medium: alerts.filter(a => a.status === "active" && a.severity === "medium").length,
    byProvider: {
      ThreatDown: alerts.filter(a => a.status === "active" && a.provider === "ThreatDown").length,
      RoboShadow: alerts.filter(a => a.status === "active" && a.provider === "RoboShadow").length,
      Webroot: alerts.filter(a => a.status === "active" && a.provider === "Webroot").length,
    },
  };

  return (
    <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold text-foreground">Unified Security Alerts</h2>
          {stats.total > 0 && (
            <span className="text-xs font-bold rounded-full px-2 py-0.5 bg-primary text-primary-foreground">{stats.total} active</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={syncNow} disabled={syncing} className="gap-1.5 h-8 text-xs">
            {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            {syncing ? "Syncing..." : "Sync Now"}
          </Button>
          <button onClick={() => setExpanded(e => !e)} className="text-muted-foreground hover:text-foreground">
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Sync result banner */}
      {syncResult && (
        <div className={`px-4 py-2 text-xs flex items-center justify-between ${syncResult.error ? "bg-red-500/10 text-red-600" : "bg-green-500/10 text-green-600"}`}>
          <span>
            {syncResult.error
              ? `Sync failed: ${syncResult.error}`
              : `Synced ${syncResult.total_alerts} alerts — Created: ${syncResult.created}, Updated: ${syncResult.updated}, Resolved: ${syncResult.resolved}`}
            {syncResult.summary && Object.entries(syncResult.summary).map(([p, s]) => s.success ? ` · ${p}: ${s.alerts_fetched}` : ` · ${p}: failed`).join("")}
          </span>
          <button onClick={() => setSyncResult(null)}><X className="h-3 w-3" /></button>
        </div>
      )}

      {expanded && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2 px-4 py-3 border-b border-border">
            <StatCard label="Active" value={stats.total} color="text-primary" />
            <StatCard label="Critical" value={stats.critical} color="text-red-600" />
            <StatCard label="High" value={stats.high} color="text-orange-600" />
            <StatCard label="Medium" value={stats.medium} color="text-yellow-600" />
            <StatCard label="Resolved" value={alerts.filter(a => a.status === "resolved").length} color="text-muted-foreground" />
          </div>

          {/* Provider badges */}
          <div className="flex items-center gap-2 px-4 py-2 border-b border-border">
            {Object.entries(stats.byProvider).map(([p, count]) => {
              const c = PROVIDER_COLORS[p] || {};
              return (
                <span key={p} className={`text-xs px-2 py-0.5 rounded-full ${c.bg || "bg-muted"} ${c.text || "text-muted-foreground"}`}>
                  {p}: {count}
                </span>
              );
            })}
          </div>

          {/* Filters */}
          <div className="flex items-center gap-2 px-4 py-2 border-b border-border flex-wrap">
            <select value={filter.provider} onChange={e => setFilter(f => ({ ...f, provider: e.target.value }))} className="text-xs rounded-md border border-input bg-background px-2 py-1">
              <option value="all">All Providers</option>
              <option value="ThreatDown">ThreatDown</option>
              <option value="RoboShadow">RoboShadow</option>
              <option value="Webroot">Webroot</option>
            </select>
            <select value={filter.severity} onChange={e => setFilter(f => ({ ...f, severity: e.target.value }))} className="text-xs rounded-md border border-input bg-background px-2 py-1">
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <select value={filter.status} onChange={e => setFilter(f => ({ ...f, status: e.target.value }))} className="text-xs rounded-md border border-input bg-background px-2 py-1">
              <option value="active">Active</option>
              <option value="resolved">Resolved</option>
              <option value="dismissed">Dismissed</option>
              <option value="all">All Statuses</option>
            </select>
          </div>

          {/* Alert list */}
          <div className="max-h-96 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex items-center gap-2 py-6 px-4 text-sm text-muted-foreground">
                <CheckCircle2 className="h-4 w-4 text-green-500" />
                No alerts matching the current filters.
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-muted/50 sticky top-0">
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Provider</th>
                    <th className="px-3 py-2 font-medium">Client</th>
                    <th className="px-3 py-2 font-medium">Device</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                    <th className="px-3 py-2 font-medium">Severity</th>
                    <th className="px-3 py-2 font-medium">Message</th>
                    <th className="px-3 py-2 font-medium">Detected</th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(a => {
                    const pc = PROVIDER_COLORS[a.provider] || {};
                    return (
                      <tr key={a.id} className="border-t border-border hover:bg-muted/30">
                        <td className="px-3 py-2">
                          <span className={`text-xs px-1.5 py-0.5 rounded ${pc.bg || "bg-muted"} ${pc.text || ""}`}>{a.provider}</span>
                        </td>
                        <td className="px-3 py-2 text-xs text-foreground truncate max-w-32">{a.client_name || "—"}</td>
                        <td className="px-3 py-2 text-xs text-foreground truncate max-w-32">{a.device_name || "—"}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{ALERT_TYPE_LABELS[a.alert_type] || a.alert_type}</td>
                        <td className="px-3 py-2">
                          <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${SEVERITY_COLORS[a.severity] || ""}`}>{a.severity}</span>
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground truncate max-w-48" title={a.message}>{a.message}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">
                          {a.detected_at ? new Date(a.detected_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : "—"}
                        </td>
                        <td className="px-3 py-2">
                          {a.status === "active" && (
                            <button onClick={() => dismiss(a.id)} className="text-muted-foreground hover:text-foreground" title="Dismiss">
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function StatCard({ label, value, color }) {
  return (
    <div className="flex flex-col items-center justify-center py-2 rounded-lg bg-muted/50">
      <span className={`text-xl font-bold ${color}`}>{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}
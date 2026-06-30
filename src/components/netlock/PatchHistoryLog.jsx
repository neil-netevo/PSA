import { useState, useEffect, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import {
  RefreshCw, AlertTriangle, CheckCircle2, Search, Loader2,
  ChevronDown, ChevronUp, XCircle, RotateCcw
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const statusIcon = (s) => {
  if (s === "Installed") return <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />;
  if (s === "Failed") return <XCircle className="h-3.5 w-3.5 text-red-500" />;
  if (s === "Available") return <RotateCcw className="h-3.5 w-3.5 text-yellow-500" />;
  return <div className="h-3.5 w-3.5 rounded-full bg-muted-foreground/30" />;
};

const statusColor = (s) => {
  if (s === "Installed") return "bg-green-100 text-green-700 border-green-200";
  if (s === "Failed") return "bg-red-100 text-red-700 border-red-200";
  if (s === "Available") return "bg-yellow-100 text-yellow-700 border-yellow-200";
  return "bg-muted text-muted-foreground border-border";
};

const severityColor = (s) => {
  const v = (s || "").toLowerCase();
  if (v === "critical") return "bg-red-100 text-red-700 border-red-200";
  if (v === "important" || v === "high") return "bg-orange-100 text-orange-700 border-orange-200";
  if (v === "moderate" || v === "medium") return "bg-yellow-100 text-yellow-700 border-yellow-200";
  return "bg-muted text-muted-foreground border-border";
};

function PatchRow({ patch }) {
  const [expanded, setExpanded] = useState(false);
  const failCount = patch.devices.filter(d => d.status === "Failed").length;
  const installedCount = patch.devices.filter(d => d.status === "Installed").length;
  const availableCount = patch.devices.filter(d => d.status === "Available").length;
  const isRepeating = failCount >= 2;

  return (
    <div className={`border rounded-lg bg-background transition-colors ${isRepeating ? "border-red-300" : "border-border"}`}>
      <div
        className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30"
        onClick={() => setExpanded(e => !e)}
      >
        {/* Repeat failure indicator */}
        {isRepeating && (
          <AlertTriangle className="h-4 w-4 text-red-500 flex-shrink-0" />
        )}

        {/* Patch name + KB */}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-foreground truncate">{patch.name || patch.update_id || "Unknown Patch"}</p>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
            {patch.update_id && <span className="text-xs text-muted-foreground font-mono">{patch.update_id}</span>}
            {patch.update_type && <span className="text-xs text-muted-foreground">{patch.update_type}</span>}
          </div>
        </div>

        {/* Severity */}
        <div className="hidden sm:block flex-shrink-0">
          {patch.severity && patch.severity !== "Unspecified" && (
            <Badge className={`text-xs border ${severityColor(patch.severity)}`}>{patch.severity}</Badge>
          )}
        </div>

        {/* Stats mini-bar */}
        <div className="flex items-center gap-2 text-xs flex-shrink-0">
          {failCount > 0 && (
            <span className="flex items-center gap-1 text-red-600 font-semibold">
              <XCircle className="h-3 w-3" /> {failCount} failed
            </span>
          )}
          {availableCount > 0 && (
            <span className="flex items-center gap-1 text-yellow-600">
              <RotateCcw className="h-3 w-3" /> {availableCount} pending
            </span>
          )}
          {installedCount > 0 && (
            <span className="flex items-center gap-1 text-green-600">
              <CheckCircle2 className="h-3 w-3" /> {installedCount} ok
            </span>
          )}
          <span className="text-muted-foreground">({patch.devices.length} device{patch.devices.length !== 1 ? "s" : ""})</span>
        </div>

        {expanded ? <ChevronUp className="h-4 w-4 text-muted-foreground flex-shrink-0" /> : <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
      </div>

      {expanded && (
        <div className="border-t border-border">
          {isRepeating && (
            <div className="mx-4 mt-3 flex items-start gap-2 p-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
              <span><strong>Repeating failure detected</strong> — this patch has failed on {failCount} device{failCount !== 1 ? "s" : ""}. Consider investigating or declining this patch.</span>
            </div>
          )}
          <div className="p-4 space-y-1.5">
            {patch.devices
              .slice()
              .sort((a, b) => {
                const order = { Failed: 0, Available: 1, Installing: 2, Installed: 3 };
                return (order[a.status] ?? 9) - (order[b.status] ?? 9);
              })
              .map((d, i) => (
                <div key={i} className="flex items-center gap-3 py-1.5 border-b border-border/50 last:border-0">
                  {statusIcon(d.status)}
                  <span className="text-sm text-foreground font-medium flex-1 truncate">{d.device_name}</span>
                  {d.tenant_name && <span className="text-xs text-muted-foreground hidden sm:inline">{d.tenant_name}</span>}
                  <Badge className={`text-xs border ${statusColor(d.status)}`}>{d.status}</Badge>
                  {d.installed_date && (
                    <span className="text-xs text-muted-foreground hidden md:inline">
                      {(() => { try { return new Date(d.installed_date).toLocaleDateString("en-GB"); } catch(_) { return d.installed_date; } })()}
                    </span>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function PatchHistoryLog() {
  const [devices, setDevices] = useState([]);
  const [allPatches, setAllPatches] = useState([]); // flat list of { device, patch }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [repeatOnly, setRepeatOnly] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      // 1. Get list of devices with patch info
      const devRes = await base44.functions.invoke("netlockPolicies", { action: "list_patch_status" });
      const devList = devRes.data?.devices || [];
      setDevices(devList);

      // 2. Load patches for each device that has any activity (limit to avoid hammering)
      const relevant = devList.filter(d => (d.pending_count > 0 || d.failed_count > 0 || d.installed_count > 0)).slice(0, 40);
      const patchResults = await Promise.all(
        relevant.map(d =>
          base44.functions.invoke("netlockPolicies", { action: "get_device_patches", deviceId: d.id })
            .then(r => ({ device: d, patches: r.data?.patches || [] }))
            .catch(() => ({ device: d, patches: [] }))
        )
      );

      // Flatten into records
      const flat = [];
      for (const { device, patches } of patchResults) {
        for (const p of patches) {
          flat.push({ device, patch: p });
        }
      }
      setAllPatches(flat);
    } catch (e) {
      setError(e.message);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  // Group by update_id (or name) to build per-patch history across devices
  const grouped = useMemo(() => {
    const map = new Map();
    for (const { device, patch } of allPatches) {
      const key = patch.update_id || patch.name || `unknown-${patch.id}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          name: patch.name,
          update_id: patch.update_id,
          severity: patch.severity,
          update_type: patch.update_type,
          devices: [],
        });
      }
      map.get(key).devices.push({
        device_name: device.device_name,
        tenant_name: device.tenant_name,
        status: patch.status,
        installed_date: patch.installed_date || patch.reported_date,
      });
    }
    return Array.from(map.values());
  }, [allPatches]);

  const SEVERITY_ORDER = { Critical: 0, Important: 1, High: 2, Moderate: 3, Low: 4, Unspecified: 5 };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return grouped
      .filter(p => {
        if (search && !((p.name || "").toLowerCase().includes(q) || (p.update_id || "").toLowerCase().includes(q))) return false;
        if (statusFilter !== "all" && !p.devices.some(d => d.status === statusFilter)) return false;
        if (severityFilter !== "all" && p.severity !== severityFilter) return false;
        if (repeatOnly && p.devices.filter(d => d.status === "Failed").length < 2) return false;
        return true;
      })
      .sort((a, b) => {
        // Sort: repeating failures first, then by severity
        const aFails = a.devices.filter(d => d.status === "Failed").length;
        const bFails = b.devices.filter(d => d.status === "Failed").length;
        if (aFails !== bFails) return bFails - aFails;
        return (SEVERITY_ORDER[a.severity] ?? 99) - (SEVERITY_ORDER[b.severity] ?? 99);
      });
  }, [grouped, search, statusFilter, severityFilter, repeatOnly]);

  const repeatCount = grouped.filter(p => p.devices.filter(d => d.status === "Failed").length >= 2).length;
  const totalFailed = grouped.reduce((sum, p) => sum + p.devices.filter(d => d.status === "Failed").length, 0);

  return (
    <div className="p-6 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <RotateCcw className="h-5 w-5 text-blue-500" /> Patch History Log
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Per-patch history across all devices — spot repeating failures and stuck updates
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border p-4 bg-card border-border flex items-center gap-3">
          <RotateCcw className="h-5 w-5 text-blue-500 flex-shrink-0" />
          <div><div className="text-2xl font-bold text-foreground">{grouped.length}</div><div className="text-xs text-muted-foreground">Unique Patches</div></div>
        </div>
        <div className="rounded-xl border p-4 bg-red-50 border-red-200 flex items-center gap-3">
          <XCircle className="h-5 w-5 text-red-600 flex-shrink-0" />
          <div><div className="text-2xl font-bold text-red-600">{totalFailed}</div><div className="text-xs text-muted-foreground">Total Failures</div></div>
        </div>
        <button
          className={`rounded-xl border p-4 flex items-center gap-3 text-left hover:shadow-md transition-all ${repeatOnly ? "bg-red-100 border-red-300" : "bg-orange-50 border-orange-200"}`}
          onClick={() => setRepeatOnly(r => !r)}
        >
          <AlertTriangle className="h-5 w-5 text-orange-600 flex-shrink-0" />
          <div>
            <div className="text-2xl font-bold text-orange-600">{repeatCount}</div>
            <div className="text-xs text-muted-foreground">{repeatOnly ? "Showing Repeat Failures" : "Repeating Failures"}</div>
          </div>
        </button>
        <div className="rounded-xl border p-4 bg-green-50 border-green-200 flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-green-600 flex-shrink-0" />
          <div>
            <div className="text-2xl font-bold text-green-600">
              {grouped.reduce((sum, p) => sum + p.devices.filter(d => d.status === "Installed").length, 0)}
            </div>
            <div className="text-xs text-muted-foreground">Successful Installs</div>
          </div>
        </div>
      </div>

      {repeatOnly && (
        <div className="flex items-center gap-2 p-3 bg-orange-50 border border-orange-200 text-orange-800 rounded-lg text-xs">
          <AlertTriangle className="h-4 w-4 flex-shrink-0" />
          <span>Showing only patches that have failed on 2+ devices — click the card again to clear the filter.</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <div><p className="font-medium">Error loading history</p><p className="opacity-70">{error}</p></div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-44">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search patch name or KB..." className="pl-8 h-8 text-sm" />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="border border-input bg-background text-sm rounded-md px-3 py-1.5 h-8">
          <option value="all">All Statuses</option>
          <option value="Failed">Failed</option>
          <option value="Available">Available (Pending)</option>
          <option value="Installed">Installed</option>
        </select>
        <select value={severityFilter} onChange={e => setSeverityFilter(e.target.value)} className="border border-input bg-background text-sm rounded-md px-3 py-1.5 h-8">
          <option value="all">All Severities</option>
          {["Critical", "Important", "High", "Moderate", "Low"].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {/* List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
          <p className="text-sm">Loading patch history across all devices…</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <CheckCircle2 className="h-12 w-12 mx-auto mb-3 opacity-20" />
          <p>No patch records found matching your filters</p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">{filtered.length} patch{filtered.length !== 1 ? "es" : ""} — sorted by failure frequency</p>
          {filtered.map(p => <PatchRow key={p.key} patch={p} />)}
        </div>
      )}
    </div>
  );
}
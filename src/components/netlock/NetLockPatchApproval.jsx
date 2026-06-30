import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import {
  Shield, RefreshCw, AlertTriangle, CheckCircle2, Search, Loader2,
  X, ChevronRight, Clock, Ban, Check, Play, ExternalLink, Moon,
  ChevronsUpDown, ChevronUp, ChevronDown
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import PatchScheduleSettings from "@/components/netlock/PatchScheduleSettings";

const SEVERITIES = ["Critical", "Important", "High", "Moderate", "Low", "Unspecified"];
const PLATFORMS = ["Windows", "Linux", "macOS", "Apple"];

const severityColor = (s) => {
  const v = (s || "").toLowerCase();
  if (v === "critical") return "bg-red-100 text-red-700 border-red-200";
  if (v === "important" || v === "high") return "bg-orange-100 text-orange-700 border-orange-200";
  if (v === "moderate" || v === "medium") return "bg-yellow-100 text-yellow-700 border-yellow-200";
  return "bg-muted text-muted-foreground border-border";
};

const approvalColor = (s) => {
  if (s === "Approved") return "bg-green-100 text-green-700 border-green-200";
  if (s === "Declined") return "bg-red-100 text-red-700 border-red-200";
  return "bg-muted text-muted-foreground border-border";
};

function PatchDetailPanel({ patch, onClose, onApprove }) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div className="w-full max-w-xl bg-card h-full flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <h3 className="font-semibold text-foreground flex items-center gap-2">
            <Shield className="h-4 w-4 text-blue-500" /> Patch Detail
          </h3>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div>
            <h4 className="font-semibold text-foreground text-base">{patch.name || "Unknown Patch"}</h4>
            {patch.update_id && <p className="text-xs text-muted-foreground font-mono mt-1">{patch.update_id}</p>}
          </div>

          <div className="flex flex-wrap gap-2">
            {patch.severity && <Badge className={`text-xs border ${severityColor(patch.severity)}`}>{patch.severity}</Badge>}
            {patch.approval_status && <Badge className={`text-xs border ${approvalColor(patch.approval_status)}`}>{patch.approval_status || "Pending"}</Badge>}
            {patch.update_type && <Badge className="text-xs border bg-muted text-muted-foreground border-border">{patch.update_type}</Badge>}
          </div>

          {(patch.severity === "Critical" || patch.severity === "Important") && (
            <div className="flex items-start gap-2 p-3 bg-orange-50 border border-orange-200 rounded-lg text-xs text-orange-800">
              <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">High Priority Patch</p>
                <p>This patch is rated <strong>{patch.severity}</strong> and should be reviewed and applied promptly to reduce security exposure.</p>
              </div>
            </div>
          )}

          {patch.cve_ids && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-xs font-semibold text-red-800 mb-1">CVE References</p>
              <p className="text-xs text-red-700 font-mono">{patch.cve_ids}</p>
            </div>
          )}

          {patch.description && (
            <div>
              <p className="text-xs font-semibold text-foreground mb-1">Description</p>
              <p className="text-xs text-muted-foreground">{patch.description}</p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 bg-muted/40 rounded-lg">
              <p className="text-muted-foreground mb-0.5">Pending Installs</p>
              <p className="font-bold text-foreground text-lg">{patch.pending_installs ?? 0}</p>
            </div>
            <div className="p-3 bg-muted/40 rounded-lg">
              <p className="text-muted-foreground mb-0.5">Installed</p>
              <p className="font-bold text-foreground text-lg">{patch.installed_count ?? 0}</p>
            </div>
            <div className="p-3 bg-muted/40 rounded-lg">
              <p className="text-muted-foreground mb-0.5">Failed</p>
              <p className={`font-bold text-lg ${patch.failed_count > 0 ? "text-red-600" : "text-foreground"}`}>{patch.failed_count ?? 0}</p>
            </div>
            <div className="p-3 bg-muted/40 rounded-lg">
              <p className="text-muted-foreground mb-0.5">Affected Devices</p>
              <p className="font-bold text-foreground text-lg">{patch.affected_devices ?? 0}</p>
            </div>
          </div>

          {patch.update_source && <div className="text-xs"><span className="text-muted-foreground">Source: </span><span>{patch.update_source}</span></div>}
          {patch.platform && <div className="text-xs"><span className="text-muted-foreground">Platform: </span><span>{patch.platform}</span></div>}
          {patch.date_created && <div className="text-xs"><span className="text-muted-foreground">Created: </span><span>{new Date(patch.date_created).toLocaleDateString("en-GB")}</span></div>}

          {patch.support_url && (
            <a href={patch.support_url} target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-xs text-blue-500 hover:underline">
              <ExternalLink className="h-3 w-3" /> Microsoft Support Article
            </a>
          )}
        </div>
        <div className="p-4 border-t border-border flex gap-2">
          <Button size="sm" className="flex-1 gap-1.5 bg-green-600 hover:bg-green-700 text-white"
            onClick={() => onApprove([patch.id], "Approved")}>
            <Check className="h-3.5 w-3.5" /> Approve
          </Button>
          <Button size="sm" variant="outline" className="flex-1 gap-1.5 text-red-600 border-red-200 hover:bg-red-50"
            onClick={() => onApprove([patch.id], "Declined")}>
            <Ban className="h-3.5 w-3.5" /> Decline
          </Button>
        </div>
      </div>
    </div>
  );
}

const SEVERITY_ORDER = { Critical: 0, Important: 1, High: 2, Moderate: 3, Low: 4, Unspecified: 5 };

function SortHeader({ label, col, sortCol, sortDir, onSort }) {
  const active = sortCol === col;
  return (
    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer select-none hover:text-foreground"
      onClick={() => onSort(col)}>
      <span className="flex items-center gap-1">
        {label}
        {active ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />) : <ChevronsUpDown className="h-3 w-3 opacity-40" />}
      </span>
    </th>
  );
}

export default function NetLockPatchApproval() {
  const [tab, setTab] = useState("patches"); // "patches" | "schedule"
  const [patches, setPatches] = useState([]);
  const [sortCol, setSortCol] = useState("severity");
  const [sortDir, setSortDir] = useState("asc");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [approvalFilter, setApprovalFilter] = useState("all");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [selected, setSelected] = useState([]);
  const [detailPatch, setDetailPatch] = useState(null);
  const [applying, setApplying] = useState(false);
  const [approving, setApproving] = useState(false);
  const [successMsg, setSuccessMsg] = useState(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await base44.functions.invoke("netlockPolicies", {
        action: "list_patches_catalog",
        severity: severityFilter !== "all" ? severityFilter : undefined,
        status: approvalFilter !== "all" ? approvalFilter : undefined,
        platform: platformFilter !== "all" ? platformFilter : undefined,
        search: search || undefined,
      });
      setPatches(res.data?.patches || []);
    } catch (e) {
      setError(e.message);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, [severityFilter, approvalFilter, platformFilter]);

  const handleSearch = (e) => {
    if (e.key === "Enter") load();
  };

  const handleApprove = async (ids, status) => {
    setApproving(true);
    try {
      await base44.functions.invoke("netlockPolicies", { action: "approve_patches", patchIds: ids, approvalStatus: status });
      setSuccessMsg(`${ids.length} patch${ids.length !== 1 ? "es" : ""} marked as ${status}`);
      setSelected([]);
      setDetailPatch(null);
      setTimeout(() => setSuccessMsg(null), 3000);
      load();
    } catch (e) {
      setError(e.message);
    }
    setApproving(false);
  };

  const handleApplyApproved = async () => {
    setApplying(true);
    try {
      const res = await base44.functions.invoke("netlockPolicies", {
        action: "apply_approved_patches",
        patchIds: selected.length ? selected : undefined,
      });
      const count = res.data?.triggered ?? 0;
      setSuccessMsg(count > 0 ? `Installation triggered on ${count} device${count !== 1 ? "s" : ""}` : "No devices with approved pending patches found");
      setSelected([]);
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (e) {
      setError(e.message);
    }
    setApplying(false);
  };

  const toggleSelect = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const toggleAll = () => setSelected(s => s.length === patches.length ? [] : patches.map(p => p.id));

  const handleSort = (col) => {
    if (sortCol === col) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortCol(col); setSortDir("asc"); }
  };

  const sortedPatches = [...patches].sort((a, b) => {
    let va, vb;
    if (sortCol === "severity") {
      va = SEVERITY_ORDER[a.severity] ?? 99;
      vb = SEVERITY_ORDER[b.severity] ?? 99;
    } else if (sortCol === "name") {
      va = (a.name || "").toLowerCase();
      vb = (b.name || "").toLowerCase();
      return sortDir === "asc" ? va.localeCompare(vb) : vb.localeCompare(va);
    } else if (sortCol === "approval") {
      va = (a.approval_status || "Pending").toLowerCase();
      vb = (b.approval_status || "Pending").toLowerCase();
      return sortDir === "asc" ? va.localeCompare(vb) : vb.localeCompare(va);
    } else {
      va = a[sortCol] ?? 0;
      vb = b[sortCol] ?? 0;
    }
    return sortDir === "asc" ? va - vb : vb - va;
  });

  const criticalCount = patches.filter(p => p.severity === "Critical").length;
  const importantCount = patches.filter(p => p.severity === "Important" || p.severity === "High").length;
  const pendingApprovalCount = patches.filter(p => !p.approval_status || p.approval_status === "Pending" || p.approval_status === "None").length;
  const approvedCount = patches.filter(p => p.approval_status === "Approved").length;

  const renderPatchesTab = () => (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <button onClick={() => setSeverityFilter("Critical")}
          className="rounded-xl border p-4 bg-red-50 border-red-200 flex items-center gap-3 text-left hover:shadow-md transition-all">
          <AlertTriangle className="h-5 w-5 text-red-600 flex-shrink-0" />
          <div><div className="text-2xl font-bold text-red-600">{criticalCount}</div><div className="text-xs text-muted-foreground">Critical Patches</div></div>
        </button>
        <button onClick={() => setSeverityFilter("Important")}
          className="rounded-xl border p-4 bg-orange-50 border-orange-200 flex items-center gap-3 text-left hover:shadow-md transition-all">
          <AlertTriangle className="h-5 w-5 text-orange-600 flex-shrink-0" />
          <div><div className="text-2xl font-bold text-orange-600">{importantCount}</div><div className="text-xs text-muted-foreground">Important/High</div></div>
        </button>
        <button onClick={() => setApprovalFilter("all")}
          className="rounded-xl border p-4 bg-yellow-50 border-yellow-200 flex items-center gap-3 text-left hover:shadow-md transition-all">
          <Clock className="h-5 w-5 text-yellow-600 flex-shrink-0" />
          <div><div className="text-2xl font-bold text-yellow-600">{pendingApprovalCount}</div><div className="text-xs text-muted-foreground">Awaiting Approval</div></div>
        </button>
        <button onClick={() => setApprovalFilter("Approved")}
          className="rounded-xl border p-4 bg-green-50 border-green-200 flex items-center gap-3 text-left hover:shadow-md transition-all">
          <CheckCircle2 className="h-5 w-5 text-green-600 flex-shrink-0" />
          <div><div className="text-2xl font-bold text-green-600">{approvedCount}</div><div className="text-xs text-muted-foreground">Approved</div></div>
        </button>
      </div>

      {criticalCount > 0 && (
        <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <span><strong>{criticalCount} Critical patch{criticalCount !== 1 ? "es" : ""}</strong> require immediate attention — approve and deploy to reduce security risk.</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 text-green-800 rounded-lg text-sm">
          <CheckCircle2 className="h-4 w-4" /> {successMsg}
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <div><p className="font-medium">Error</p><p className="opacity-70">{error}</p></div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-44">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} onKeyDown={handleSearch}
            placeholder="Search patches (press Enter)..." className="pl-8 h-8 text-sm" />
        </div>
        <select value={severityFilter} onChange={e => setSeverityFilter(e.target.value)}
          className="border border-input bg-background text-sm rounded-md px-3 py-1.5 h-8">
          <option value="all">All Severities</option>
          {SEVERITIES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={approvalFilter} onChange={e => setApprovalFilter(e.target.value)}
          className="border border-input bg-background text-sm rounded-md px-3 py-1.5 h-8">
          <option value="all">All Approval States</option>
          <option value="Approved">Approved</option>
          <option value="Declined">Declined</option>
          <option value="Pending">Pending</option>
        </select>
        <select value={platformFilter} onChange={e => setPlatformFilter(e.target.value)}
          className="border border-input bg-background text-sm rounded-md px-3 py-1.5 h-8">
          <option value="all">All Platforms</option>
          {PLATFORMS.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-blue-500" /></div>
      ) : patches.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Shield className="h-12 w-12 mx-auto mb-3 opacity-20" />
          <p>No patches found matching your filters</p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                 <th className="px-4 py-3 w-8">
                   <input type="checkbox" className="rounded" checked={selected.length === patches.length && patches.length > 0} onChange={toggleAll} />
                 </th>
                 <SortHeader label="Patch Name" col="name" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                 <SortHeader label="Severity" col="severity" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                 <SortHeader label="Approval" col="approval" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                 <SortHeader label="Pending" col="pending_installs" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                 <SortHeader label="Installed" col="installed_count" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                 <SortHeader label="Failed" col="failed_count" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                 <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Warnings</th>
                 <th className="px-4 py-3 w-8" />
               </tr>
            </thead>
            <tbody>
              {sortedPatches.map(p => {
                const isCritical = p.severity === "Critical";
                const isImportant = p.severity === "Important" || p.severity === "High";
                const hasCVE = !!p.cve_ids;
                const hasFailed = p.failed_count > 0;
                const isSel = selected.includes(p.id);
                const warnings = [];
                if (isCritical) warnings.push("Critical severity");
                if (hasCVE) warnings.push(`CVE: ${p.cve_ids}`);
                if (hasFailed) warnings.push(`${p.failed_count} install failure${p.failed_count !== 1 ? "s" : ""}`);
                return (
                  <tr key={p.id}
                    className={`border-b border-border last:border-0 hover:bg-muted/40 transition-colors cursor-pointer ${isSel ? "bg-blue-50/50 dark:bg-blue-900/10" : ""} ${isCritical ? "border-l-2 border-l-red-400" : isImportant ? "border-l-2 border-l-orange-400" : ""}`}
                    onClick={() => setDetailPatch(p)}>
                    <td className="px-4 py-3 w-8" onClick={e => e.stopPropagation()}>
                      <input type="checkbox" className="rounded" checked={isSel} onChange={() => toggleSelect(p.id)} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col">
                        <span className="font-medium text-foreground truncate max-w-[260px]">{p.name || "Unknown"}</span>
                        {p.update_id && <span className="text-xs text-muted-foreground font-mono">{p.update_id}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {p.severity && <Badge className={`text-xs border ${severityColor(p.severity)}`}>{p.severity}</Badge>}
                    </td>
                    <td className="px-4 py-3">
                      <Badge className={`text-xs border ${approvalColor(p.approval_status)}`}>
                        {p.approval_status || "Pending"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">
                      {p.pending_installs > 0 ? <span className="text-yellow-700">{p.pending_installs}</span> : <span className="text-muted-foreground">0</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{p.installed_count ?? 0}</td>
                    <td className="px-4 py-3 text-xs">
                      {p.failed_count > 0 ? <span className="text-red-600 font-medium">{p.failed_count}</span> : <span className="text-muted-foreground">0</span>}
                    </td>
                    <td className="px-4 py-3">
                      {warnings.length > 0 && (
                        <div className="flex items-center gap-1.5">
                          <AlertTriangle className={`h-3.5 w-3.5 flex-shrink-0 ${isCritical ? "text-red-500" : "text-orange-500"}`} />
                          <span className="text-xs text-muted-foreground truncate max-w-[140px]">{warnings.join(" · ")}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      <ChevronRight className="h-4 w-4" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {detailPatch && (
        <PatchDetailPanel
          patch={detailPatch}
          onClose={() => setDetailPatch(null)}
          onApprove={handleApprove}
        />
      )}
    </div>
  );

  return (
    <div className="p-6 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Shield className="h-5 w-5 text-blue-500" /> Patch Approval & Deployment
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">Review, approve, and deploy patches across all managed devices</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {selected.length > 0 && tab === "patches" && (
            <>
              <Button size="sm" className="gap-1.5 bg-green-600 hover:bg-green-700" onClick={() => handleApprove(selected, "Approved")} disabled={approving}>
                {approving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Approve ({selected.length})
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5 text-red-600 border-red-200 hover:bg-red-50" onClick={() => handleApprove(selected, "Declined")} disabled={approving}>
                <Ban className="h-3.5 w-3.5" /> Decline ({selected.length})
              </Button>
            </>
          )}
          <Button size="sm" className="gap-1.5 bg-blue-600 hover:bg-blue-700" onClick={handleApplyApproved} disabled={applying}>
            {applying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {selected.length ? `Deploy Selected (${selected.length})` : "Deploy All Approved"}
          </Button>
          <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border">
        {[{ id: "patches", label: "Patch Catalogue", icon: Shield }, { id: "schedule", label: "Out of Hours Schedule", icon: Moon }].map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px ${tab === id ? "border-blue-600 text-blue-600" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {tab === "schedule" && <PatchScheduleSettings />}
      {tab === "patches" && renderPatchesTab()}
    </div>
  );
}
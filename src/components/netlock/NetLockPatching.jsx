import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Shield, RefreshCw, AlertTriangle, CheckCircle2, Clock, Search, Loader2, Play, ChevronRight, X, Sparkles, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import ReactMarkdown from "react-markdown";
import PatchHistoryLog from "@/components/netlock/PatchHistoryLog";

const isOnline = (d) => d.last_access && (Date.now() - new Date(d.last_access).getTime()) < 24 * 60 * 60 * 1000;

const getSeverityColor = (severity) => {
  const s = (severity || "").toLowerCase();
  if (s.includes("critical")) return "bg-red-100 text-red-700 border-red-200";
  if (s.includes("important") || s.includes("high")) return "bg-orange-100 text-orange-700 border-orange-200";
  if (s.includes("moderate") || s.includes("medium")) return "bg-yellow-100 text-yellow-700 border-yellow-200";
  return "bg-muted text-muted-foreground border-border";
};

function DevicePatchDrawer({ device, onClose }) {
  const [patches, setPatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [source, setSource] = useState(null);
  const [knownIssues, setKnownIssues] = useState(null); // { [patchKey]: { hasIssue, summary } }
  const [checkingIssues, setCheckingIssues] = useState(false);
  const [expandedPatch, setExpandedPatch] = useState(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await base44.functions.invoke("netlockPolicies", { action: "get_device_patches", deviceId: device.id });
        setPatches(res.data?.patches || []);
        setSource(res.data?.source);
      } catch (e) {
        setError(e.message);
      }
      setLoading(false);
    };
    load();
  }, [device.id]);

  const checkKnownIssues = async () => {
    if (!patches.length) return;
    setCheckingIssues(true);
    try {
      // Build a concise list of patches for the AI to evaluate
      const patchList = patches.slice(0, 30).map((p, i) => {
        const title = p.name || `Patch ${i + 1}`;
        const version = p.version || "";
        const cves = p.cve_ids || "";
        return `${i + 1}. ${title}${version ? ` v${version}` : ""}${cves ? ` [${cves}]` : ""}`;
      }).join("\n");

      const response = await base44.integrations.Core.InvokeLLM({
        prompt: `You are a Windows patch management expert. Review the following list of installed Windows patches/updates on a ${device.operating_system || "Windows"} device and identify any that have known issues, bugs, or have caused problems for users (e.g. breaking printing, causing BSODs, breaking networking, etc.).

PATCHES TO REVIEW:
${patchList}

Respond with a JSON object where each key is the patch number (e.g. "1", "2") and the value is an object with:
- "hasIssue": boolean (true if there is a known issue with this patch)
- "severity": "low" | "medium" | "high" (only if hasIssue is true)  
- "summary": a brief 1-2 sentence description of the known issue (only if hasIssue is true)

Only include entries where hasIssue is true. If no patches have known issues, return an empty object {}.`,
        add_context_from_internet: true,
        model: "gemini_3_flash",
        response_json_schema: {
          type: "object",
          additionalProperties: {
            type: "object",
            properties: {
              hasIssue: { type: "boolean" },
              severity: { type: "string" },
              summary: { type: "string" }
            }
          }
        }
      });
      setKnownIssues(response || {});
    } catch (e) {
      setKnownIssues({});
    }
    setCheckingIssues(false);
  };

  const issueCount = knownIssues ? Object.values(knownIssues).filter(v => v.hasIssue).length : 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div className="w-full max-w-2xl bg-card h-full flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <div>
            <h3 className="font-semibold text-foreground flex items-center gap-2">
              <Shield className="h-4 w-4 text-blue-500" /> {device.device_name}
            </h3>
            <p className="text-xs text-muted-foreground">{device.tenant_name} · {device.operating_system || device.platform || "Windows"}</p>
          </div>
          <div className="flex items-center gap-2">
            {patches.length > 0 && !loading && (
              <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8" onClick={checkKnownIssues} disabled={checkingIssues}>
                {checkingIssues
                  ? <><Loader2 className="h-3 w-3 animate-spin" /> Checking...</>
                  : <><Sparkles className="h-3 w-3 text-purple-500" /> Check Known Issues</>}
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Status bar */}
        <div className="px-4 py-2 bg-muted/40 border-b border-border flex items-center gap-3 text-xs flex-shrink-0 flex-wrap">
          <span className={`px-2 py-0.5 rounded-full border font-medium ${device.failed_count > 0 ? "bg-red-100 text-red-700 border-red-200" : device.pending_count > 0 ? "bg-yellow-100 text-yellow-700 border-yellow-200" : "bg-green-100 text-green-700 border-green-200"}`}>
            {device.failed_count > 0 ? `${device.failed_count} Failed` : device.pending_count > 0 ? `${device.pending_count} Pending` : "Up to Date"}
          </span>
          {knownIssues !== null && issueCount > 0 && (
            <span className="flex items-center gap-1 text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full font-medium">
              <AlertTriangle className="h-3 w-3" /> {issueCount} patch{issueCount !== 1 ? "es" : ""} with known issues
            </span>
          )}
          {knownIssues !== null && issueCount === 0 && (
            <span className="flex items-center gap-1 text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full font-medium">
              <CheckCircle2 className="h-3 w-3" /> No known issues found
            </span>
          )}
          {source && <span className="text-muted-foreground ml-auto">Source: {source}</span>}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
            </div>
          ) : error ? (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs">
              <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <div><p className="font-medium">Could not load patches</p><p className="opacity-70">{error}</p></div>
            </div>
          ) : patches.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <CheckCircle2 className="h-12 w-12 mx-auto mb-3 text-green-400 opacity-60" />
              <p className="font-medium">No patch records found</p>
              <p className="text-xs mt-1">
                {device.update_pending == 1
                  ? "Updates are flagged pending but no detail records were found in the database."
                  : "This device appears to be up to date."}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs text-muted-foreground">{patches.length} patch record{patches.length !== 1 ? "s" : ""}</p>
                {!knownIssues && !checkingIssues && (
                  <p className="text-xs text-muted-foreground italic">Click "Check Known Issues" to flag patches with problems</p>
                )}
              </div>

              {patches.map((p, i) => {
                const title = p.name || `Patch ${i + 1}`;
                const kb = p.update_id || "";
                const severity = p.severity || "";
                const status = p.status || "";
                const description = p.description || "";
                const installedOn = p.installed_date || p.reported_date || "";
                const version = p.version || "";
                const cveIds = p.cve_ids ? (typeof p.cve_ids === "string" ? p.cve_ids : JSON.stringify(p.cve_ids)) : "";
                const supportUrl = p.support_url || "";
                const updateType = p.update_type || "";
                const approvalStatus = p.approval_status || "";
                const issueKey = String(i + 1);
                const issue = knownIssues?.[issueKey];
                const hasIssue = issue?.hasIssue;
                const isExp = expandedPatch === i;

                return (
                  <div key={i}
                    className={`border rounded-lg bg-background transition-colors ${hasIssue ? "border-amber-300 dark:border-amber-600" : "border-border"}`}>
                    {/* Patch header row — clickable to expand */}
                    <div className="flex items-start gap-3 p-3 cursor-pointer hover:bg-muted/30" onClick={() => setExpandedPatch(isExp ? null : i)}>
                      {hasIssue && (
                        <AlertTriangle className="h-4 w-4 text-amber-500 flex-shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground">{title}</p>
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                          {updateType && <span className="text-xs text-muted-foreground">{updateType}</span>}
                          {version && <span className="text-xs text-muted-foreground">v{version}</span>}
                          {installedOn && (
                            <span className="text-xs text-muted-foreground">
                              {(() => { try { return new Date(installedOn).toLocaleDateString("en-GB"); } catch(_) { return installedOn; } })()}
                            </span>
                          )}
                          {cveIds && <span className="text-xs text-red-600 font-mono">{cveIds}</span>}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 flex-shrink-0">
                        {hasIssue && (
                          <Badge className={`text-xs border ${issue.severity === "high" ? "bg-red-100 text-red-700 border-red-200" : issue.severity === "medium" ? "bg-amber-100 text-amber-700 border-amber-200" : "bg-yellow-100 text-yellow-700 border-yellow-200"}`}>
                            ⚠ Known Issue
                          </Badge>
                        )}
                        {severity && severity !== "Unspecified" && (
                          <Badge className={`text-xs border ${getSeverityColor(severity)}`}>{severity}</Badge>
                        )}
                        {status && (
                          <Badge className={`text-xs border ${status === "Installed" ? "bg-green-100 text-green-700 border-green-200" : status === "Available" ? "bg-blue-100 text-blue-700 border-blue-200" : status === "Failed" ? "bg-red-100 text-red-700 border-red-200" : "bg-muted text-muted-foreground border-border"}`}>
                            {status}
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Expanded detail */}
                    {isExp && (
                      <div className="px-3 pb-3 border-t border-border bg-muted/20 pt-2 space-y-2">
                        {hasIssue && (
                          <div className="flex items-start gap-2 p-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-lg text-xs">
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 flex-shrink-0 mt-0.5" />
                            <div>
                              <p className="font-semibold text-amber-800 dark:text-amber-300 mb-0.5">Known Issue</p>
                              <p className="text-amber-700 dark:text-amber-400">{issue.summary}</p>
                            </div>
                          </div>
                        )}
                        {description && (
                          <div className="text-xs">
                            <p className="font-medium text-foreground mb-0.5">Description</p>
                            <p className="text-muted-foreground">{description}</p>
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                          {kb && <div><span className="text-muted-foreground">Update ID: </span><span className="text-foreground font-mono">{kb}</span></div>}
                          {approvalStatus && <div><span className="text-muted-foreground">Approval: </span><span className="text-foreground font-medium">{approvalStatus}</span></div>}
                          {p.update_source && <div><span className="text-muted-foreground">Source: </span><span className="text-foreground">{p.update_source}</span></div>}
                          {p.platform && <div><span className="text-muted-foreground">Platform: </span><span className="text-foreground">{p.platform}</span></div>}
                          {installedOn && <div><span className="text-muted-foreground">Installed: </span><span className="text-foreground">{new Date(installedOn).toLocaleString("en-GB")}</span></div>}
                        </div>
                        {supportUrl && (
                          <a href={supportUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-500 hover:underline block">
                            📖 Microsoft Support Article →
                          </a>
                        )}
                        {cveIds && (
                          <div className="text-xs"><span className="text-muted-foreground">CVEs: </span><span className="text-red-600 font-mono">{cveIds}</span></div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function NetLockPatching() {
  const [activeTab, setActiveTab] = useState("devices");
  const [devices, setDevices] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [tenantFilter, setTenantFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState([]);
  const [triggering, setTriggering] = useState(false);
  const [successMsg, setSuccessMsg] = useState(null);
  const [drillDevice, setDrillDevice] = useState(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [devRes, sumRes] = await Promise.all([
        base44.functions.invoke("netlockPolicies", { action: "list_patch_status" }),
        base44.functions.invoke("netlockPolicies", { action: "get_patch_summary" }),
      ]);
      setDevices(devRes.data?.devices || []);
      setSummary(sumRes.data || null);
    } catch (e) {
      setError(e.message);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const tenants = [...new Set(devices.map(d => d.tenant_name).filter(Boolean))].sort();

  const filtered = devices.filter(d => {
    const q = search.toLowerCase();
    const matchSearch = !search || (d.device_name || "").toLowerCase().includes(q) || (d.tenant_name || "").toLowerCase().includes(q);
    const matchTenant = tenantFilter === "all" || d.tenant_name === tenantFilter;
    const matchStatus = statusFilter === "all" ||
      (statusFilter === "pending" && d.pending_count > 0) ||
      (statusFilter === "uptodate" && d.pending_count === 0 && d.failed_count === 0) ||
      (statusFilter === "offline" && !isOnline(d));
    return matchSearch && matchTenant && matchStatus;
  });

  const toggleSelect = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const toggleAll = () => setSelected(s => s.length === filtered.length ? [] : filtered.map(d => d.id));

  const triggerUpdates = async () => {
    if (!selected.length) return;
    setTriggering(true);
    try {
      await base44.functions.invoke("netlockPolicies", { action: "trigger_updates", deviceIds: selected });
      setSuccessMsg(`Update triggered for ${selected.length} device${selected.length !== 1 ? "s" : ""}`);
      setSelected([]);
      setTimeout(() => { setSuccessMsg(null); load(); }, 3000);
    } catch (e) {
      setError(e.message);
    }
    setTriggering(false);
  };

  const getPatchStatus = (d) => {
    if (d.failed_count > 0) return { label: `${d.failed_count} Failed`, color: "bg-red-100 text-red-700 border-red-200" };
    if (d.pending_count > 0) return { label: `${d.pending_count} Pending`, color: "bg-yellow-100 text-yellow-700 border-yellow-200" };
    return { label: "Up to date", color: "bg-green-100 text-green-700 border-green-200" };
  };

  if (activeTab === "history") return (
    <div>
      <div className="flex gap-1 border-b border-border px-6 pt-4">
        {[
          { id: "devices", label: "Device Status", icon: Shield },
          { id: "history", label: "Patch History Log", icon: RotateCcw },
        ].map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setActiveTab(id)}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px ${activeTab === id ? "border-blue-600 text-blue-600" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>
      <PatchHistoryLog />
    </div>
  );

  return (
    <div className="p-6 space-y-4">
      {/* Tab bar */}
      <div className="flex gap-1 border-b border-border -mx-6 px-6 mb-2">
        {[
          { id: "devices", label: "Device Status", icon: Shield },
          { id: "history", label: "Patch History Log", icon: RotateCcw },
        ].map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setActiveTab(id)}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px ${activeTab === id ? "border-blue-600 text-blue-600" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Shield className="h-5 w-5 text-blue-500" /> NetLock Patch Management
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">Patch status from NetLock MySQL — {devices.length} devices · Click a row to drill down</p>
        </div>
        <div className="flex gap-2">
          {selected.length > 0 && (
            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 gap-1.5" onClick={triggerUpdates} disabled={triggering}>
              {triggering ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Trigger Updates ({selected.length})
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Updates Available", value: summary?.available ?? "—", icon: Clock, color: "text-yellow-600", bg: "bg-yellow-50 border-yellow-200", pickDevice: () => devices.find(d => d.pending_count > 0) },
          { label: "Devices Up to Date", value: summary?.devices_up_to_date ?? "—", icon: CheckCircle2, color: "text-green-600", bg: "bg-green-50 border-green-200", pickDevice: () => devices.find(d => d.pending_count === 0 && d.failed_count === 0) },
          { label: "Important / Critical", value: summary?.important_pending ?? "—", icon: AlertTriangle, color: "text-orange-600", bg: "bg-orange-50 border-orange-200", warn: summary?.important_pending > 0, pickDevice: () => devices.find(d => d.urgent_count > 0) || devices.find(d => d.pending_count > 0) },
          { label: "Failed Updates", value: summary?.failed ?? "—", icon: AlertTriangle, color: "text-red-600", bg: "bg-red-50 border-red-200", warn: summary?.failed > 0, pickDevice: () => devices.find(d => d.failed_count > 0) },
        ].map(({ label, value, icon: Ic, color, bg, warn, pickDevice }) => (
          <button key={label} onClick={() => { const d = pickDevice(); if (d) setDrillDevice(d); }}
            className={`rounded-xl border p-4 ${bg} flex items-center gap-3 text-left transition-all hover:shadow-md ${warn ? "ring-1 ring-orange-300" : ""}`}>
            <Ic className={`h-5 w-5 ${color} flex-shrink-0`} />
            <div>
              <div className={`text-2xl font-bold ${color}`}>{value}</div>
              <div className="text-xs text-muted-foreground">{label}</div>
            </div>
          </button>
        ))}
      </div>

      {/* Warning banner */}
      {summary && (summary.important_pending > 0 || summary.failed > 0 || summary.devices_with_high_priority > 0) && (
        <div className="flex flex-wrap gap-3">
          {summary.important_pending > 0 && (
            <div className="flex items-center gap-2 px-3 py-2 bg-orange-50 border border-orange-200 rounded-lg text-xs text-orange-800">
              <AlertTriangle className="h-4 w-4 flex-shrink-0" />
              <span><strong>{summary.important_pending}</strong> Important/Critical update{summary.important_pending !== 1 ? "s" : ""} pending across <strong>{summary.devices_with_high_priority}</strong> device{summary.devices_with_high_priority !== 1 ? "s" : ""} — review and apply promptly</span>
            </div>
          )}
          {summary.failed > 0 && (
            <div className="flex items-center gap-2 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              <AlertTriangle className="h-4 w-4 flex-shrink-0" />
              <span><strong>{summary.failed}</strong> update{summary.failed !== 1 ? "s" : ""} failed to install on <strong>{summary.devices_with_failed}</strong> device{summary.devices_with_failed !== 1 ? "s" : ""} — investigate</span>
            </div>
          )}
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
          <div><p className="font-medium">Error loading patch data</p><p className="opacity-70">{error}</p></div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-44">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search devices..." className="pl-8 h-8 text-sm" />
        </div>
        <select value={tenantFilter} onChange={e => setTenantFilter(e.target.value)} className="border border-input bg-background text-sm rounded-md px-3 py-1.5 h-8">
          <option value="all">All Tenants</option>
          {tenants.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="border border-input bg-background text-sm rounded-md px-3 py-1.5 h-8">
          <option value="all">All Status</option>
          <option value="pending">Pending Updates</option>
          <option value="updating">Updating</option>
          <option value="uptodate">Up to Date</option>
          <option value="offline">Offline</option>
        </select>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-blue-500" /></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground"><Shield className="h-12 w-12 mx-auto mb-3 opacity-20" /><p>No devices match your filters</p></div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="px-4 py-3 w-8">
                  <input type="checkbox" className="rounded" checked={selected.length === filtered.length && filtered.length > 0} onChange={toggleAll} />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Device</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Tenant</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">OS</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Patch Status</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Online</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Last Access</th>
                <th className="px-4 py-3 w-8" />
              </tr>
            </thead>
            <tbody>
              {filtered.map(d => {
                const online = isOnline(d);
                const { label, color } = getPatchStatus(d);
                const isSel = selected.includes(d.id);
                return (
                  <tr
                    key={d.id}
                    className={`border-b border-border last:border-0 hover:bg-muted/40 transition-colors cursor-pointer ${isSel ? "bg-blue-50/50 dark:bg-blue-900/10" : ""}`}
                    onClick={() => setDrillDevice(d)}
                  >
                    <td className="px-4 py-3 w-8" onClick={e => e.stopPropagation()}>
                      <input type="checkbox" className="rounded" checked={isSel} onChange={() => toggleSelect(d.id)} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className={`h-2 w-2 rounded-full flex-shrink-0 ${online ? "bg-green-500" : "bg-slate-300"}`} />
                        <span className="font-medium text-foreground truncate max-w-[160px]">{d.device_name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{d.tenant_name || "—"}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground truncate max-w-[180px]">{d.operating_system || d.platform || "—"}</td>
                    <td className="px-4 py-3">
                      <Badge className={`text-xs border ${color}`}>{label}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge className={`text-xs ${online ? "bg-green-100 text-green-700 border-green-200" : "bg-muted text-muted-foreground border-border"}`}>
                        {online ? "Online" : "Offline"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {d.last_access ? new Date(d.last_access).toLocaleString("en-GB") : "—"}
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

      {drillDevice && (
        <DevicePatchDrawer device={drillDevice} onClose={() => setDrillDevice(null)} />
      )}
    </div>
  );
}
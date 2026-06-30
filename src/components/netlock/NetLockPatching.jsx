import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Shield, RefreshCw, AlertTriangle, CheckCircle2, Clock, Search, Loader2, Play, ChevronDown, ChevronRight, X, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const isOnline = (d) => d.last_access && (Date.now() - new Date(d.last_access).getTime()) < 24 * 60 * 60 * 1000;

function DevicePatchDrawer({ device, onClose }) {
  const [patches, setPatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [source, setSource] = useState(null);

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

  const getSeverityColor = (severity) => {
    const s = (severity || "").toLowerCase();
    if (s.includes("critical")) return "bg-red-100 text-red-700 border-red-200";
    if (s.includes("important") || s.includes("high")) return "bg-orange-100 text-orange-700 border-orange-200";
    if (s.includes("moderate") || s.includes("medium")) return "bg-yellow-100 text-yellow-700 border-yellow-200";
    return "bg-muted text-muted-foreground border-border";
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div className="w-full max-w-xl bg-card h-full flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <div>
            <h3 className="font-semibold text-foreground flex items-center gap-2">
              <Shield className="h-4 w-4 text-blue-500" /> {device.device_name}
            </h3>
            <p className="text-xs text-muted-foreground">{device.tenant_name} · Patch Details</p>
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Status banner */}
        <div className="px-4 py-2 bg-muted/40 border-b border-border flex items-center gap-3 text-xs flex-shrink-0">
          <span className={`px-2 py-0.5 rounded-full border font-medium ${device.update_started == 1 ? "bg-blue-100 text-blue-700 border-blue-200" : device.update_pending == 1 ? "bg-yellow-100 text-yellow-700 border-yellow-200" : "bg-green-100 text-green-700 border-green-200"}`}>
            {device.update_started == 1 ? "Updating" : device.update_pending == 1 ? "Updates Pending" : "Up to Date"}
          </span>
          <span className="text-muted-foreground">{device.operating_system || device.platform || ""}</span>
          {source && source !== "device_row" && <span className="text-muted-foreground ml-auto">Source: {source}</span>}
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
                  ? "This device has pending updates flagged but no detail records were found in the database."
                  : "This device appears to be up to date."}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground mb-3">{patches.length} patch record{patches.length !== 1 ? "s" : ""} found</p>
              {patches.map((p, i) => {
                const title = p.title || p.name || p.kb_article || p.kb || p.update_id || `Patch ${i + 1}`;
                const kb = p.kb_article || p.kb || p.kb_number || "";
                const severity = p.severity || p.classification || p.type || "";
                const status = p.status || p.state || "";
                const description = p.description || p.details || "";
                const installedOn = p.installed_on || p.install_date || p.date || p.updated_at || "";
                return (
                  <div key={i} className="border border-border rounded-lg p-3 bg-background hover:bg-muted/30 transition-colors">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{title}</p>
                        {kb && <p className="text-xs text-muted-foreground mt-0.5">KB: {kb}</p>}
                        {description && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{description}</p>}
                        {installedOn && (
                          <p className="text-xs text-muted-foreground mt-1">
                            {new Date(installedOn).toLocaleString("en-GB")}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1 flex-shrink-0">
                        {severity && (
                          <Badge className={`text-xs border ${getSeverityColor(severity)}`}>{severity}</Badge>
                        )}
                        {status && (
                          <Badge variant="outline" className="text-xs">{status}</Badge>
                        )}
                      </div>
                    </div>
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
  const [devices, setDevices] = useState([]);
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
      const res = await base44.functions.invoke("netlockPolicies", { action: "list_patch_status" });
      setDevices(res.data?.devices || []);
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
      (statusFilter === "pending" && d.update_pending == 1) ||
      (statusFilter === "updating" && d.update_started == 1) ||
      (statusFilter === "uptodate" && !d.update_pending && !d.update_started) ||
      (statusFilter === "offline" && !isOnline(d));
    return matchSearch && matchTenant && matchStatus;
  });

  const pendingCount = devices.filter(d => d.update_pending == 1).length;
  const updatingCount = devices.filter(d => d.update_started == 1).length;
  const upToDateCount = devices.filter(d => !d.update_pending && !d.update_started).length;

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
    if (d.update_started == 1) return { label: "Updating", color: "bg-blue-100 text-blue-700 border-blue-200" };
    if (d.update_pending == 1) return { label: "Pending", color: "bg-yellow-100 text-yellow-700 border-yellow-200" };
    return { label: "Up to date", color: "bg-green-100 text-green-700 border-green-200" };
  };

  return (
    <div className="p-6 space-y-4">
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
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Pending Updates", value: pendingCount, icon: Clock, color: "text-yellow-600", bg: "bg-yellow-50", filter: "pending" },
          { label: "Updating Now", value: updatingCount, icon: RefreshCw, color: "text-blue-600", bg: "bg-blue-50", filter: "updating" },
          { label: "Up to Date", value: upToDateCount, icon: CheckCircle2, color: "text-green-600", bg: "bg-green-50", filter: "uptodate" },
        ].map(({ label, value, icon: Icon, color, bg, filter }) => (
          <button key={label} onClick={() => setStatusFilter(statusFilter === filter ? "all" : filter)}
            className={`rounded-xl border p-4 ${bg} flex items-center gap-3 text-left transition-all ${statusFilter === filter ? "ring-2 ring-blue-400" : "border-border hover:shadow-sm"}`}>
            <Icon className={`h-5 w-5 ${color}`} />
            <div>
              <div className={`text-2xl font-bold ${color}`}>{value}</div>
              <div className="text-xs text-muted-foreground">{label}</div>
            </div>
          </button>
        ))}
      </div>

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
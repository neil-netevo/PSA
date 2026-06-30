import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Activity, RefreshCw, AlertTriangle, Loader2, Search, Cpu, HardDrive, Wifi, Monitor, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const isOnline = (d) => d.last_access && (Date.now() - new Date(d.last_access).getTime()) < 24 * 60 * 60 * 1000;

function MiniBar({ value, label, warn = 70, crit = 90 }) {
  const pct = Math.min(100, Math.max(0, value || 0));
  const color = pct >= crit ? "bg-red-500" : pct >= warn ? "bg-yellow-500" : "bg-green-500";
  const textColor = pct >= crit ? "text-red-600" : pct >= warn ? "text-yellow-600" : "text-green-600";
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-muted-foreground w-8 flex-shrink-0">{label}</span>
      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className={`w-8 text-right font-medium flex-shrink-0 ${textColor}`}>{pct}%</span>
    </div>
  );
}

export default function NetLockMonitoring() {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [tenantFilter, setTenantFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [expandedDevice, setExpandedDevice] = useState(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await base44.functions.invoke("netlockPolicies", { action: "list_device_monitoring" });
      setDevices(res.data?.devices || []);
    } catch (e) {
      setError(e.message);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const tenants = [...new Set(devices.map(d => d.tenant_name).filter(Boolean))].sort();

  const cpuAlert = devices.filter(d => (d.cpu_usage || 0) > 90).length;
  const ramAlert = devices.filter(d => (d.ram_usage || 0) > 90).length;
  const onlineCount = devices.filter(isOnline).length;

  const filtered = devices.filter(d => {
    const q = search.toLowerCase();
    const matchSearch = !search || (d.device_name || "").toLowerCase().includes(q) || (d.tenant_name || "").toLowerCase().includes(q);
    const matchTenant = tenantFilter === "all" || d.tenant_name === tenantFilter;
    const matchStatus = statusFilter === "all" ||
      (statusFilter === "online" && isOnline(d)) ||
      (statusFilter === "offline" && !isOnline(d)) ||
      (statusFilter === "alert" && ((d.cpu_usage || 0) > 90 || (d.ram_usage || 0) > 90));
    return matchSearch && matchTenant && matchStatus;
  });

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Activity className="h-5 w-5 text-teal-500" /> Device Monitoring
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">Live metrics from NetLock MySQL — {devices.length} devices</p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Online", value: onlineCount, icon: Wifi, color: "text-green-600", bg: "bg-green-50" },
          { label: "CPU > 90%", value: cpuAlert, icon: Cpu, color: "text-red-600", bg: "bg-red-50" },
          { label: "RAM > 90%", value: ramAlert, icon: Activity, color: "text-orange-600", bg: "bg-orange-50" },
        ].map(({ label, value, icon: Icon, color, bg }) => (
          <div key={label} className={`rounded-xl border border-border p-4 ${bg} flex items-center gap-3`}>
            <Icon className={`h-5 w-5 ${color}`} />
            <div>
              <div className={`text-2xl font-bold ${color}`}>{value}</div>
              <div className="text-xs text-muted-foreground">{label}</div>
            </div>
          </div>
        ))}
      </div>

      {error && (
        <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <div><p className="font-medium">Error loading monitoring data</p><p className="opacity-70">{error}</p></div>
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
          <option value="all">All Devices</option>
          <option value="online">Online Only</option>
          <option value="offline">Offline Only</option>
          <option value="alert">High Usage Alert</option>
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-teal-500" /></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground"><Monitor className="h-12 w-12 mx-auto mb-3 opacity-20" /><p>No devices match</p></div>
      ) : (
        <div className="space-y-2">
          {filtered.map(d => {
            const online = isOnline(d);
            const cpuHigh = (d.cpu_usage || 0) > 90;
            const ramHigh = (d.ram_usage || 0) > 90;
            const hasAlert = cpuHigh || ramHigh;
            const isExp = expandedDevice === d.id;
            const disks = Array.isArray(d.disks) ? d.disks : [];
            const adapters = Array.isArray(d.network_adapters) ? d.network_adapters : [];

            return (
              <div key={d.id} className={`border rounded-xl overflow-hidden bg-card ${hasAlert && online ? "border-red-300 dark:border-red-700" : "border-border"}`}>
                <div className="flex items-center gap-3 p-3 cursor-pointer hover:bg-muted/30" onClick={() => setExpandedDevice(isExp ? null : d.id)}>
                  {isExp ? <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
                  <div className={`h-2 w-2 rounded-full flex-shrink-0 ${online ? "bg-green-500" : "bg-slate-300"}`} />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">{d.device_name}</p>
                    <p className="text-xs text-muted-foreground">{d.tenant_name} · {d.operating_system || d.platform || "—"}</p>
                  </div>
                  {/* Inline mini metrics */}
                  <div className="hidden md:flex items-center gap-4 flex-shrink-0 w-64">
                    <div className="flex-1 space-y-1">
                      <MiniBar value={d.cpu_usage} label="CPU" crit={90} warn={70} />
                      <MiniBar value={d.ram_usage} label="RAM" crit={90} warn={80} />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {hasAlert && online && <Badge className="text-xs bg-red-100 text-red-700 border-red-200">Alert</Badge>}
                    <Badge className={`text-xs ${online ? "bg-green-100 text-green-700 border-green-200" : "bg-muted text-muted-foreground border-border"}`}>
                      {online ? "Online" : "Offline"}
                    </Badge>
                  </div>
                </div>

                {isExp && (
                  <div className="border-t border-border bg-muted/10 p-4 space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                      {[
                        ["IP (Internal)", d.ip_address_internal || "—"],
                        ["IP (External)", d.ip_address_external || "—"],
                        ["Last Boot", d.last_boot ? new Date(d.last_boot).toLocaleString("en-GB") : "—"],
                        ["Last User", d.last_active_user || "—"],
                        ["Antivirus", d.antivirus_solution || "—"],
                        ["Firewall", d.firewall_status || "—"],
                        ["RAM", d.ram || "—"],
                        ["CPU", d.cpu || "—"],
                      ].map(([k, v]) => (
                        <div key={k}>
                          <p className="text-muted-foreground mb-0.5">{k}</p>
                          <p className="font-medium text-foreground truncate" title={v}>{v}</p>
                        </div>
                      ))}
                    </div>

                    {/* Disk usage */}
                    {disks.length > 0 && (
                      <div>
                        <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1"><HardDrive className="h-3.5 w-3.5" /> Disks</p>
                        <div className="space-y-1.5">
                          {disks.map((disk, i) => {
                            const usedPct = disk.TotalSize > 0 ? Math.round(((disk.TotalSize - (disk.FreeSpace || disk.AvailableSpace || 0)) / disk.TotalSize) * 100) : 0;
                            return (
                              <div key={i} className="flex items-center gap-2 text-xs">
                                <span className="text-muted-foreground w-8 flex-shrink-0">{disk.Name || `Disk ${i+1}`}</span>
                                <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                                  <div className={`h-full rounded-full ${usedPct > 90 ? "bg-red-500" : usedPct > 75 ? "bg-yellow-500" : "bg-blue-500"}`} style={{ width: `${usedPct}%` }} />
                                </div>
                                <span className={`w-8 text-right flex-shrink-0 ${usedPct > 90 ? "text-red-600" : "text-muted-foreground"}`}>{usedPct}%</span>
                                <span className="text-muted-foreground">{disk.TotalSize ? `${Math.round(disk.TotalSize / 1073741824)}GB` : ""}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Network adapters */}
                    {adapters.length > 0 && (
                      <div>
                        <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1"><Wifi className="h-3.5 w-3.5" /> Network Adapters</p>
                        <div className="flex flex-wrap gap-2">
                          {adapters.slice(0, 5).map((a, i) => (
                            <div key={i} className="text-xs bg-muted rounded-md px-2 py-1">
                              <span className="font-medium">{a.Name || a.AdapterName || `Adapter ${i+1}`}</span>
                              {a.IpAddress && <span className="text-muted-foreground ml-1">({a.IpAddress})</span>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
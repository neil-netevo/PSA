import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Monitor, Search, ExternalLink, LayoutGrid, List, Filter, MoveRight, HardDrive } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import MoveDeviceModal from "@/components/netlock/MoveDeviceModal";

const NETLOCK_URL = "https://agent.clickitservice.co.uk";

export default function RMMDevicesView({ devices, tenants: allTenants, clients, contracts, loading, onSelectDevice }) {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [tenantFilter, setTenantFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewMode, setViewMode] = useState("table"); // table | grid
  const [knownTenants, setKnownTenants] = useState(allTenants || []);

  useEffect(() => {
    setKnownTenants(allTenants || []);
  }, [allTenants]);

  const clientMap = {};
  for (const c of clients) {
    if (c.netlock_tenant_id) clientMap[c.netlock_tenant_id] = c;
  }
  const contractMap = {};
  for (const c of contracts) {
    if (c.client_id) contractMap[c.client_id] = c;
  }

  // Use all known tenants from state if available, otherwise derive from devices
  const tenants = knownTenants && knownTenants.length > 0
    ? knownTenants.map(t => t.name_decoded || t.name).sort()
    : [...new Set(devices.map(d => d.tenant_name).filter(Boolean))].sort();

  const filtered = devices.filter(d => {
    const q = search.toLowerCase();
    const matchSearch = !search ||
      (d.device_name || "").toLowerCase().includes(q) ||
      (d.tenant_name || "").toLowerCase().includes(q) ||
      (d.info?.IpAddresses?.[0] || "").includes(q) ||
      (d.info?.OperatingSystem || "").toLowerCase().includes(q);
    const matchTenant = tenantFilter === "all" || d.tenant_name === tenantFilter;
    // NetLock convention: online=0 means online, online=1 means offline
    const matchStatus = statusFilter === "all" || (statusFilter === "online" ? d.online === 0 : d.online !== 0);
    return matchSearch && matchTenant && matchStatus;
  });

  return (
    <div className="p-6 space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search devices, tenant, IP, OS..." className="pl-9" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="border border-input bg-background text-sm rounded-md px-3 py-2" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="all">All Status</option>
          <option value="online">Online</option>
          <option value="offline">Offline</option>
        </select>
        <select className="border border-input bg-background text-sm rounded-md px-3 py-2" value={tenantFilter} onChange={e => setTenantFilter(e.target.value)}>
          <option value="all">All Tenants</option>
          {tenants.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <div className="flex border border-border rounded-md overflow-hidden">
          <button onClick={() => setViewMode("table")} className={`px-2.5 py-2 ${viewMode === "table" ? "bg-muted" : "hover:bg-muted/50"}`}><List className="h-4 w-4" /></button>
          <button onClick={() => setViewMode("grid")} className={`px-2.5 py-2 ${viewMode === "grid" ? "bg-muted" : "hover:bg-muted/50"}`}><LayoutGrid className="h-4 w-4" /></button>
        </div>
        <span className="text-sm text-muted-foreground">{filtered.length} device{filtered.length !== 1 ? "s" : ""}</span>
      </div>

      {loading ? (
        <div className="space-y-2">{[1,2,3,4,5].map(i => <div key={i} className="h-14 bg-muted rounded-lg animate-pulse" />)}</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Monitor className="h-12 w-12 mx-auto mb-3 opacity-20" />
          <p>No devices match your filters</p>
        </div>
      ) : viewMode === "table" ? (
        <TableView devices={filtered} clientMap={clientMap} contractMap={contractMap} tenants={knownTenants} onSelectDevice={onSelectDevice} />
      ) : (
        <GridView devices={filtered} clientMap={clientMap} onSelectDevice={onSelectDevice} />
      )}
    </div>
  );
}

function TableView({ devices, clientMap, contractMap, tenants, onSelectDevice }) {
   const navigate = useNavigate();
   const [moveDevice, setMoveDevice] = useState(null);

  return (
    <>
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Device</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground hidden sm:table-cell">Tenant</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground hidden md:table-cell">OS</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground hidden lg:table-cell">IP</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground hidden lg:table-cell">CPU / RAM</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
        <tbody>
          {devices.map(d => {
            const info = d.info || {};
            const client = clientMap[String(d.tenant_id)];
            const contract = client ? contractMap[client.id] : null;
            const isOnline = d.online === 0; // NetLock: 0=online, 1=offline
            const cpu = info.CpuUsage;
            const ram = info.RamUsage;
            return (
              <tr key={d.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <div className={`h-2 w-2 rounded-full flex-shrink-0 ${isOnline ? "bg-green-500" : "bg-slate-300"}`} />
                    <div>
                      <p className="font-medium truncate max-w-[160px]">{d.device_name || `Device ${d.id}`}</p>
                      {contract && <p className="text-xs text-blue-600 truncate">{contract.title}</p>}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-muted-foreground hidden sm:table-cell">
                  <span className="text-xs truncate max-w-[120px] block">{d.tenant_name || "—"}</span>
                  {d.location_name && d.location_name !== "-" && <span className="text-xs text-muted-foreground/60">{d.location_name}</span>}
                </td>
                <td className="px-4 py-3 hidden md:table-cell">
                  <span className="text-xs text-muted-foreground truncate max-w-[140px] block">{info.OperatingSystem || d.platform || "—"}</span>
                </td>
                <td className="px-4 py-3 hidden lg:table-cell">
                  <span className="text-xs font-mono text-muted-foreground">{info.IpAddresses?.[0] || "—"}</span>
                </td>
                <td className="px-4 py-3 hidden lg:table-cell">
                  <div className="flex gap-2 text-xs">
                    {cpu !== undefined ? (
                      <span className={`px-1.5 py-0.5 rounded ${cpu > 80 ? "bg-red-100 text-red-700" : cpu > 60 ? "bg-yellow-100 text-yellow-700" : "bg-muted text-muted-foreground"}`}>
                        CPU {cpu}%
                      </span>
                    ) : <span className="text-muted-foreground">—</span>}
                    {ram !== undefined ? (
                      <span className={`px-1.5 py-0.5 rounded ${ram > 85 ? "bg-red-100 text-red-700" : ram > 70 ? "bg-yellow-100 text-yellow-700" : "bg-muted text-muted-foreground"}`}>
                        RAM {ram}%
                      </span>
                    ) : null}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <Badge className={`text-xs ${isOnline ? "bg-green-100 text-green-700 border-green-200" : "bg-muted text-muted-foreground border-border"}`}>
                    {isOnline ? "Online" : "Offline"}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                   <div className="flex items-center gap-2.5">
                     <button className="text-muted-foreground hover:text-foreground" onClick={() => onSelectDevice(d)} title="View details">
                       <ExternalLink className="h-3.5 w-3.5" />
                     </button>
                     <button className="text-muted-foreground hover:text-foreground" onClick={() => {
                       console.log("NetLock device:", { id: d.id, node_id: d.node_id });
                       navigate(`/assets?rmm=${d.node_id}`);
                     }} title="Open associated asset">
                       <HardDrive className="h-3.5 w-3.5" />
                     </button>
                     {tenants && tenants.length > 0 && (
                       <button className="text-muted-foreground hover:text-foreground" onClick={() => setMoveDevice(d)} title="Move to another tenant">
                         <MoveRight className="h-3.5 w-3.5" />
                       </button>
                     )}
                   </div>
                 </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>

      {moveDevice && (
        <MoveDeviceModal
          device={moveDevice}
          tenants={tenants || []}
          onClose={() => setMoveDevice(null)}
          onMoved={() => onSelectDevice?.(moveDevice)}
        />
      )}
    </>
  );
}

function GridView({ devices, clientMap, onSelectDevice }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {devices.map(d => {
        const info = d.info || {};
        const isOnline = d.online === 0; // NetLock: 0=online, 1=offline
        const cpu = info.CpuUsage;
        const ram = info.RamUsage;
        return (
          <div key={d.id} onClick={() => onSelectDevice(d)}
            className="bg-card border border-border rounded-xl p-4 cursor-pointer hover:border-blue-300 hover:shadow-sm transition-all">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className={`h-2.5 w-2.5 rounded-full flex-shrink-0 ${isOnline ? "bg-green-500" : "bg-slate-300"}`} />
                <Monitor className="h-4 w-4 text-muted-foreground" />
              </div>
              <Badge className={`text-xs ${isOnline ? "bg-green-100 text-green-700 border-green-200" : "bg-muted text-muted-foreground"}`}>
                {isOnline ? "Online" : "Offline"}
              </Badge>
            </div>
            <p className="font-medium text-sm truncate mb-1">{d.device_name || `Device ${d.id}`}</p>
            <p className="text-xs text-muted-foreground truncate mb-3">{d.tenant_name || "—"}</p>
            {(cpu !== undefined || ram !== undefined) && (
              <div className="space-y-1.5">
                {cpu !== undefined && (
                  <div>
                    <div className="flex justify-between text-xs text-muted-foreground mb-0.5">
                      <span>CPU</span><span className={cpu > 80 ? "text-red-500" : ""}>{cpu}%</span>
                    </div>
                    <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${cpu > 80 ? "bg-red-500" : cpu > 60 ? "bg-yellow-500" : "bg-green-500"}`} style={{ width: `${cpu}%` }} />
                    </div>
                  </div>
                )}
                {ram !== undefined && (
                  <div>
                    <div className="flex justify-between text-xs text-muted-foreground mb-0.5">
                      <span>RAM</span><span className={ram > 85 ? "text-red-500" : ""}>{ram}%</span>
                    </div>
                    <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${ram > 85 ? "bg-red-500" : ram > 70 ? "bg-yellow-500" : "bg-blue-500"}`} style={{ width: `${ram}%` }} />
                    </div>
                  </div>
                )}
              </div>
            )}
            <p className="text-xs text-muted-foreground mt-2 truncate">{info.OperatingSystem || d.platform || ""}</p>
          </div>
        );
      })}
    </div>
  );
}
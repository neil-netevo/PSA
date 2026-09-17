import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Shield, RefreshCw, HardDrive, Cpu, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchAll } from "@/lib/fetchAll";

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(2)} TB`;
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(2)} MB`;
  return `${bytes} B`;
}

const STATUS_CONFIG = {
  ok: { label: "OK", color: "bg-green-100 text-green-700 border-green-200", icon: CheckCircle2 },
  warning: { label: "Warning", color: "bg-amber-100 text-amber-700 border-amber-200", icon: AlertTriangle },
  error: { label: "Error", color: "bg-red-100 text-red-700 border-red-200", icon: AlertTriangle },
  unknown: { label: "Unknown", color: "bg-slate-100 text-slate-500 border-slate-200", icon: Shield }
};

const PROVIDER_BADGE = {
  Acronis: "bg-blue-100 text-blue-700 border-blue-200",
  Webroot: "bg-green-100 text-green-700 border-green-200",
  None: "bg-slate-100 text-slate-400 border-slate-200"
};

export default function AcronisReport() {
  const navigate = useNavigate();
  const [records, setRecords] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState("");
  const [filterProvider, setFilterProvider] = useState("All");
  const [sortField, setSortField] = useState("company_name");
  const [sortDir, setSortDir] = useState("asc");
  const [expandedId, setExpandedId] = useState(null);

  const load = async () => {
    setLoading(true);
    const [recs, cls] = await Promise.all([
      fetchAll("AcronisClient"),
      fetchAll("Client", "-company_name")
    ]);
    setRecords(recs);
    setClients(cls);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const syncAll = async () => {
    setSyncing(true);
    const res = await base44.functions.invoke("acronisSync", { action: "syncAll" });
    setSyncing(false);
    if (res.data?.success) {
      await load();
      alert(`Synced ${res.data.updated} Acronis client(s).`);
    } else {
      alert("Sync failed: " + (res.data?.error || "Unknown error"));
    }
  };

  const getClient = (clientId) => clients.find(c => c.id === clientId);

  // Merge records with client data, include clients with no record (None)
  const allClientData = clients.map(client => {
    const rec = records.find(r => r.client_id === client.id);
    return {
      client,
      record: rec || null,
      provider: rec?.security_provider || "None"
    };
  });

  const filtered = allClientData
    .filter(d => {
      if (filterProvider !== "All" && d.provider !== filterProvider) return false;
      if (search) {
        const q = search.toLowerCase();
        return d.client.company_name?.toLowerCase().includes(q);
      }
      return true;
    })
    .sort((a, b) => {
      let av = "", bv = "";
      if (sortField === "company_name") { av = a.client.company_name || ""; bv = b.client.company_name || ""; }
      else if (sortField === "provider") { av = a.provider; bv = b.provider; }
      else if (sortField === "storage") { return sortDir === "asc" ? (a.record?.backup_storage_bytes || 0) - (b.record?.backup_storage_bytes || 0) : (b.record?.backup_storage_bytes || 0) - (a.record?.backup_storage_bytes || 0); }
      else if (sortField === "devices") { return sortDir === "asc" ? (a.record?.devices_protected || 0) - (b.record?.devices_protected || 0) : (b.record?.devices_protected || 0) - (a.record?.devices_protected || 0); }
      return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
    });

  const handleSort = (field) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  };

  const SortIcon = ({ field }) => sortField === field
    ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)
    : <ChevronUp className="h-3 w-3 opacity-20" />;

  // Summary stats
  const acronisCount = allClientData.filter(d => d.provider === "Acronis").length;
  const webrootCount = allClientData.filter(d => d.provider === "Webroot").length;
  const noneCount = allClientData.filter(d => d.provider === "None").length;
  const totalStorage = records.reduce((s, r) => s + (r.backup_storage_bytes || 0), 0);
  const totalDevices = records.reduce((s, r) => s + (r.devices_protected || 0), 0);

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-blue-500" /></div>;

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: "Acronis Clients", value: acronisCount, color: "text-blue-600", bg: "bg-blue-50 border-blue-200 dark:bg-blue-900/20 dark:border-blue-700/30" },
          { label: "Webroot Clients", value: webrootCount, color: "text-green-600", bg: "bg-green-50 border-green-200 dark:bg-green-900/20 dark:border-green-700/30" },
          { label: "No Provider", value: noneCount, color: "text-slate-500", bg: "bg-slate-50 border-slate-200 dark:bg-slate-800 dark:border-slate-700" },
          { label: "Backup Storage", value: formatBytes(totalStorage), color: "text-purple-600", bg: "bg-purple-50 border-purple-200 dark:bg-purple-900/20 dark:border-purple-700/30" },
          { label: "Devices Protected", value: totalDevices, color: "text-orange-600", bg: "bg-orange-50 border-orange-200 dark:bg-orange-900/20 dark:border-orange-700/30" },
        ].map(s => (
          <div key={s.label} className={`border rounded-xl p-3 ${s.bg}`}>
            <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{s.label}</p>
            <p className={`text-lg font-bold mt-0.5 ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="flex gap-2 flex-wrap items-center">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search clients..." className="pl-8 h-8 text-xs" />
        </div>
        <div className="flex gap-1">
          {["All", "Acronis", "Webroot", "None"].map(p => (
            <button key={p} onClick={() => setFilterProvider(p)}
              className={`px-3 py-1 text-xs rounded-lg border transition-colors ${filterProvider === p ? "bg-blue-600 text-white border-blue-600" : "bg-background border-border text-muted-foreground hover:text-foreground"}`}>
              {p}
            </button>
          ))}
        </div>
        <Button size="sm" variant="outline" onClick={syncAll} disabled={syncing} className="gap-1.5 text-xs h-8">
          {syncing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
          {syncing ? "Syncing..." : "Sync All Acronis"}
        </Button>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
              <th className="px-4 py-3 text-left cursor-pointer hover:text-foreground" onClick={() => handleSort("company_name")}>
                <span className="flex items-center gap-1">Client <SortIcon field="company_name" /></span>
              </th>
              <th className="px-4 py-3 text-left cursor-pointer hover:text-foreground" onClick={() => handleSort("provider")}>
                <span className="flex items-center gap-1">Provider <SortIcon field="provider" /></span>
              </th>
              <th className="px-4 py-3 text-left cursor-pointer hover:text-foreground" onClick={() => handleSort("storage")}>
                <span className="flex items-center gap-1">Backup Storage <SortIcon field="storage" /></span>
              </th>
              <th className="px-4 py-3 text-left cursor-pointer hover:text-foreground" onClick={() => handleSort("devices")}>
                <span className="flex items-center gap-1">Devices <SortIcon field="devices" /></span>
              </th>
              <th className="px-4 py-3 text-left">Status</th>
              <th className="px-4 py-3 text-left">Cyber</th>
              <th className="px-4 py-3 text-left">Last Synced</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={7} className="text-center py-12 text-muted-foreground text-sm">No clients found</td></tr>
            ) : filtered.map(({ client, record, provider }) => {
              const statusCfg = STATUS_CONFIG[record?.last_backup_status || "unknown"];
              const StatusIcon = statusCfg.icon;
              const isExpanded = expandedId === client.id;

              return (
                <>
                  <tr key={client.id}
                    className="border-b border-border hover:bg-muted/50 transition-colors cursor-pointer"
                    onClick={() => setExpandedId(isExpanded ? null : client.id)}
                    onDoubleClick={() => navigate(`/clients/${client.id}`)}>
                    <td className="px-4 py-2.5">
                      <p className="text-xs font-medium text-foreground">{client.company_name}</p>
                      <p className="text-[10px] text-muted-foreground">{client.client_type || ""}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-medium border ${PROVIDER_BADGE[provider]}`}>{provider}</span>
                    </td>
                    <td className="px-4 py-2.5 text-xs font-mono text-foreground">
                      {provider === "Acronis" ? formatBytes(record?.backup_storage_bytes) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-foreground">
                      {provider === "Acronis" ? (record?.devices_protected || 0) : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {provider === "Acronis" ? (
                        <span className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] border w-fit ${statusCfg.color}`}>
                          <StatusIcon className="h-3 w-3" /> {statusCfg.label}
                        </span>
                      ) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      {provider === "Acronis" ? (
                        record?.cyber_protection_enabled
                          ? <span className="text-green-600 flex items-center gap-1"><CheckCircle2 className="h-3 w-3" /> Yes</span>
                          : <span className="text-muted-foreground">No</span>
                      ) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-[10px] text-muted-foreground">
                      {record?.last_synced ? new Date(record.last_synced).toLocaleDateString("en-GB") : "Never"}
                    </td>
                  </tr>
                  {isExpanded && record?.raw_usages?.length > 0 && (
                    <tr key={`${client.id}-expanded`} className="border-b border-border bg-muted/30">
                      <td colSpan={7} className="px-6 py-3">
                        <p className="text-xs font-semibold text-foreground mb-2">Raw Usage Details</p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                          {record.raw_usages.map((u, i) => (
                            <div key={i} className="bg-card border border-border rounded-lg px-3 py-2">
                              <p className="text-[10px] font-mono text-muted-foreground">{u.usage_name || u.name}</p>
                              <p className="text-xs font-semibold text-foreground mt-0.5">
                                {u.measurement_unit === "bytes" ? formatBytes(u.value) : (u.value ?? "0")}
                                {u.measurement_unit && u.measurement_unit !== "bytes" && <span className="text-muted-foreground ml-1">{u.measurement_unit}</span>}
                              </p>
                              <p className="text-[10px] text-muted-foreground">{u.edition || ""}</p>
                            </div>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Click a row to expand raw Acronis usage data. Double-click to open the client detail page. Set provider per-client via the Client Detail page → Security tab.</p>
    </div>
  );
}
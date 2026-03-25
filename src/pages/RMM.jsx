import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Monitor, AlertTriangle, CheckCircle2, Wifi, WifiOff, Cpu, HardDrive, MemoryStick, Play, ExternalLink, Search, RefreshCw, Plus } from "lucide-react";
import AddNodeModal from "@/components/rmm/AddNodeModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "react-router-dom";

const MESH_URL = "https://agent.clickitservice.co.uk";

export default function RMM() {
  const [nodes, setNodes] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddNode, setShowAddNode] = useState(false);

  const load = async () => {
    setRefreshing(true);
    const [n, a, c] = await Promise.all([
      base44.entities.RMMNode.list("-updated_date"),
      base44.entities.RMMAlert.list("-created_date", 50),
      base44.entities.Client.list()
    ]);
    setNodes(n); setAlerts(a); setClients(c);
    setLoading(false); setRefreshing(false);
  };
  useEffect(() => { load(); }, []);

  const filtered = nodes
    .filter(n => n.name?.toLowerCase().includes(search.toLowerCase()) || n.ip_address?.includes(search))
    .filter(n => statusFilter === "All" || n.status === statusFilter);

  const nodeAlerts = selected ? alerts.filter(a => a.node_id === selected.id) : [];

  const statusIcon = (s) => s === "Online" ? <Wifi className="h-4 w-4 text-green-500" /> : s === "Warning" ? <AlertTriangle className="h-4 w-4 text-yellow-500" /> : s === "Critical" ? <AlertTriangle className="h-4 w-4 text-red-500" /> : <WifiOff className="h-4 w-4 text-muted-foreground" />;

  const ackAlert = async (alertId) => {
    await base44.entities.RMMAlert.update(alertId, { status: "Acknowledged" });
    load();
  };

  const openRemote = (node) => {
    if (node.meshcentral_id) {
      window.open(`${MESH_URL}/control.ashx?nodeid=${node.meshcentral_id}&viewmode=11`, "_blank");
    }
  };

  return (
    <div className="flex h-[calc(100vh-52px)] overflow-hidden">
      {/* Node List */}
      <div className="w-72 flex flex-col bg-card border-r border-border">
        <div className="p-3 border-b border-border space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-foreground flex items-center gap-2"><Monitor className="h-4 w-4 text-blue-500" /> RMM Nodes</span>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setShowAddNode(true)}><Plus className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={load}><RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} /></Button>
            </div>
          </div>
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search nodes..." className="pl-7 text-xs h-8" />
          </div>
          <div className="flex gap-1 flex-wrap">
            {["All", "Online", "Warning", "Critical", "Offline"].map(s => (
              <button key={s} onClick={() => setStatusFilter(s)}
                className={`px-2 py-0.5 rounded text-xs transition-colors ${statusFilter === s ? "bg-blue-600 text-white" : "bg-muted text-muted-foreground hover:bg-accent"}`}>{s}</button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {loading ? <p className="text-muted-foreground text-sm text-center py-8">Loading...</p>
            : filtered.length === 0 ? <p className="text-muted-foreground text-sm text-center py-8">No nodes found</p>
              : filtered.map(n => (
                <div key={n.id} onClick={() => setSelected(n)} onDoubleClick={() => openRemote(n)}
                  className={`p-3 border-b border-border/50 cursor-pointer transition-colors hover:bg-muted ${selected?.id === n.id ? "bg-muted border-l-2 border-l-blue-500" : ""}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {statusIcon(n.status)}
                      <span className="text-sm text-foreground truncate">{n.name}</span>
                    </div>
                    {(n.alerts_count || 0) > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-500 text-xs flex-shrink-0">{n.alerts_count}</span>
                    )}
                  </div>
                  <div className="flex gap-3 mt-1 text-xs text-muted-foreground">
                    <span>{n.os?.slice(0, 12)}</span>
                    <span>{n.ip_address}</span>
                  </div>
                  {n.status === "Online" && (
                    <div className="flex gap-2 mt-1.5">
                      {[["CPU", n.cpu_usage], ["RAM", n.ram_usage], ["Disk", n.disk_usage]].map(([l, v]) => (
                        <div key={l} className="flex-1">
                          <div className="flex justify-between text-xs text-muted-foreground mb-0.5"><span>{l}</span><span>{v || 0}%</span></div>
                          <div className="h-1 bg-muted rounded-full">
                            <div className={`h-1 rounded-full ${(v || 0) > 90 ? "bg-red-500" : (v || 0) > 70 ? "bg-yellow-500" : "bg-green-500"}`} style={{ width: `${v || 0}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
        </div>
      </div>

      {/* Detail Panel */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {!selected ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center text-muted-foreground">
              <Monitor className="h-16 w-16 mx-auto mb-3 opacity-30" />
              <p className="text-lg">Select a node to view details</p>
              <p className="text-sm mt-1">Double-click to open remote session</p>
            </div>
          </div>
        ) : (
          <>
            <div className="bg-card border-b border-border p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                {statusIcon(selected.status)}
                <div>
                  <h2 className="text-lg font-semibold text-foreground">{selected.name}</h2>
                  <p className="text-xs text-muted-foreground">{selected.ip_address} • {selected.os} • Last seen: {selected.last_seen ? new Date(selected.last_seen).toLocaleString("en-GB") : "Unknown"}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => openRemote(selected)} className="bg-blue-600 hover:bg-blue-700 text-white">
                  <ExternalLink className="h-4 w-4 mr-1" /> Remote Control
                </Button>
                <Link to={`/assets?rmm=${selected.id}`}>
                  <Button variant="outline" size="sm">View Asset</Button>
                </Link>
              </div>
            </div>

            <div className="border-b border-border px-4 flex gap-1 bg-card">
              {["overview", "alerts", "remote"].map(t => (
                <button key={t} onClick={() => setTab(t)}
                  className={`px-4 py-2 text-sm capitalize transition-colors border-b-2 ${tab === t ? "border-blue-500 text-blue-500" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{t}</button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 bg-background">
              {tab === "overview" && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[["CPU Usage", `${selected.cpu_usage || 0}%`, Cpu, selected.cpu_usage > 90 ? "red" : "green"],
                    ["RAM Usage", `${selected.ram_usage || 0}%`, MemoryStick, selected.ram_usage > 90 ? "red" : "green"],
                    ["Disk Usage", `${selected.disk_usage || 0}%`, HardDrive, selected.disk_usage > 90 ? "red" : "green"],
                    ["Active Alerts", selected.alerts_count || 0, AlertTriangle, (selected.alerts_count || 0) > 0 ? "red" : "green"]
                  ].map(([label, val, Icon, color]) => (
                    <div key={label} className="bg-card border border-border rounded-xl p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-muted-foreground">{label}</span>
                        <Icon className={`h-4 w-4 text-${color}-500`} />
                      </div>
                      <p className={`text-2xl font-bold text-${color}-500`}>{val}</p>
                    </div>
                  ))}
                  <div className="col-span-2 lg:col-span-4 bg-card border border-border rounded-xl p-4">
                    <h3 className="text-sm font-semibold text-foreground mb-3">MeshCentral Remote Access</h3>
                    {selected.meshcentral_id ? (
                      <iframe src={`${MESH_URL}/control.ashx?nodeid=${selected.meshcentral_id}&viewmode=1`}
                        className="w-full h-64 rounded-lg border border-border" title="Remote View" />
                    ) : (
                      <div className="h-32 flex items-center justify-center text-muted-foreground bg-muted rounded-lg">
                        <p>No MeshCentral ID set for this node</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === "alerts" && (
                <div className="space-y-2">
                  {nodeAlerts.length === 0 ? (
                    <div className="flex flex-col items-center py-12 text-muted-foreground">
                      <CheckCircle2 className="h-8 w-8 mb-2 text-green-500" />
                      <p>No alerts for this node</p>
                    </div>
                  ) : nodeAlerts.map(a => (
                    <div key={a.id} className={`flex items-center gap-4 p-3 rounded-xl bg-card border ${a.severity === "Critical" ? "border-red-500/50" : a.severity === "Warning" ? "border-yellow-500/50" : "border-border"}`}>
                      <AlertTriangle className={`h-5 w-5 flex-shrink-0 ${a.severity === "Critical" ? "text-red-500" : "text-yellow-500"}`} />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-foreground">{a.message}</p>
                        <p className="text-xs text-muted-foreground">{a.alert_type} • {new Date(a.created_date).toLocaleString("en-GB")}</p>
                      </div>
                      <div className="flex gap-2">
                        <span className={`px-2 py-0.5 rounded text-xs ${a.status === "Open" ? "bg-red-500/20 text-red-500" : "bg-muted text-muted-foreground"}`}>{a.status}</span>
                        {a.status === "Open" && (
                          <Button size="sm" variant="outline" className="text-xs h-7" onClick={() => ackAlert(a.id)}>Ack</Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {tab === "remote" && (
                <div className="space-y-4">
                  <div className="bg-card border border-border rounded-xl overflow-hidden">
                    <div className="p-3 border-b border-border">
                      <h3 className="text-sm font-semibold text-foreground">MeshCentral Remote Session</h3>
                    </div>
                    {selected.meshcentral_id ? (
                      <iframe src={`${MESH_URL}/control.ashx?nodeid=${selected.meshcentral_id}&viewmode=11`}
                        className="w-full h-[calc(100vh-300px)]" title="Remote Control" allow="fullscreen" />
                    ) : (
                      <div className="h-64 flex items-center justify-center text-muted-foreground">
                        No MeshCentral ID configured.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
      {showAddNode && <AddNodeModal clients={clients} onClose={() => setShowAddNode(false)} onSave={() => { load(); }} />}
    </div>
  );
}
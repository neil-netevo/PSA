import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Search, Monitor, Loader2, Wifi, WifiOff, Plus, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function AddNodeModal({ clients, onClose, onSave }) {
  const [tab, setTab] = useState("browse"); // browse | manual
  const [loading, setLoading] = useState(false);
  const [meshNodes, setMeshNodes] = useState([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(null); // node id being saved
  const [saved, setSaved] = useState(new Set());

  // Manual form
  const [form, setForm] = useState({ name: "", meshcentral_id: "", client_id: "", ip_address: "", os: "" });
  const [manualSaving, setManualSaving] = useState(false);

  const loadMeshNodes = async () => {
    setLoading(true); setError("");
    try {
      const res = await base44.functions.invoke("meshcentralNodes", { action: "getnodes" });
      setMeshNodes(res.data?.nodes || []);
    } catch (e) {
      setError(e.response?.data?.error || e.message || "Failed to connect to MeshCentral");
    }
    setLoading(false);
  };

  useEffect(() => { if (tab === "browse") loadMeshNodes(); }, [tab]);

  const importNode = async (node) => {
    setSaving(node.meshcentral_id);
    await base44.entities.RMMNode.create({
      name: node.name,
      meshcentral_id: node.meshcentral_id,
      ip_address: node.ip_address,
      os: node.os,
      status: node.status || "Offline",
    });
    setSaved(s => new Set([...s, node.meshcentral_id]));
    setSaving(null);
    onSave();
  };

  const saveManual = async () => {
    setManualSaving(true);
    await base44.entities.RMMNode.create({ ...form, status: "Offline" });
    setManualSaving(false);
    onSave();
    onClose();
  };

  const filtered = meshNodes.filter(n =>
    n.name?.toLowerCase().includes(search.toLowerCase()) ||
    n.ip_address?.includes(search)
  );

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Monitor className="h-5 w-5 text-blue-500" /> Add RMM Node
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="border-b border-border px-4 flex gap-1 flex-shrink-0">
          {[["browse", "Browse MeshCentral"], ["manual", "Add Manually"]].map(([v, l]) => (
            <button key={v} onClick={() => setTab(v)}
              className={`px-4 py-2 text-sm transition-colors border-b-2 ${tab === v ? "border-blue-500 text-blue-500" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {l}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {tab === "browse" && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Filter nodes..." className="pl-9" />
                </div>
                <Button variant="outline" size="sm" onClick={loadMeshNodes} disabled={loading}>
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Refresh"}
                </Button>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm">{error}</div>
              )}

              {loading ? (
                <div className="flex items-center justify-center py-16 text-muted-foreground gap-2">
                  <Loader2 className="h-5 w-5 animate-spin" /> Connecting to MeshCentral...
                </div>
              ) : filtered.length === 0 && !error ? (
                <div className="text-center py-12 text-muted-foreground text-sm">No nodes found</div>
              ) : (
                <div className="space-y-2">
                  {filtered.map(node => {
                    const isSaved = saved.has(node.meshcentral_id);
                    return (
                      <div key={node.meshcentral_id} className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg border border-border">
                        {node.status === "Online"
                          ? <Wifi className="h-4 w-4 text-green-500 flex-shrink-0" />
                          : <WifiOff className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground">{node.name}</p>
                          <p className="text-xs text-muted-foreground truncate">{node.ip_address} {node.os ? `• ${node.os}` : ""}</p>
                          <p className="text-xs text-muted-foreground font-mono truncate">{node.meshcentral_id}</p>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-xs flex-shrink-0 ${node.status === "Online" ? "bg-green-500/20 text-green-600" : "bg-muted text-muted-foreground"}`}>
                          {node.status}
                        </span>
                        <Button size="sm" variant={isSaved ? "outline" : "default"}
                          disabled={saving === node.meshcentral_id || isSaved}
                          onClick={() => importNode(node)}
                          className={isSaved ? "" : "bg-blue-600 hover:bg-blue-700 text-white"}>
                          {saving === node.meshcentral_id
                            ? <Loader2 className="h-3 w-3 animate-spin" />
                            : isSaved
                              ? <><CheckCircle2 className="h-3 w-3 mr-1 text-green-500" /> Added</>
                              : <><Plus className="h-3 w-3 mr-1" /> Add</>}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === "manual" && (
            <div className="space-y-4 max-w-md">
              <p className="text-sm text-muted-foreground">Manually add a node by entering its MeshCentral Node ID.</p>
              {[["name", "Node Name *"], ["meshcentral_id", "MeshCentral Node ID"], ["ip_address", "IP Address"], ["os", "Operating System"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-muted-foreground mb-1 block">{l}</label>
                  <Input value={form[k] || ""} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} />
                </div>
              ))}
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Client</label>
                <select value={form.client_id || ""} onChange={e => setForm(f => ({ ...f, client_id: e.target.value }))}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="">None</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={onClose}>Cancel</Button>
                <Button onClick={saveManual} disabled={!form.name || manualSaving} className="bg-blue-600 hover:bg-blue-700 text-white">
                  {manualSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Plus className="h-4 w-4 mr-1" /> Add Node</>}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
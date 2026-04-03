import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, CheckCircle, XCircle, Loader2, Server, Wifi } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DEFAULT_SERVER = { name: "", url: "", username: "", password: "", type: "NetLock" };

export default function RMMSettings() {
  const [servers, setServers] = useState([]);
  const [form, setForm] = useState(DEFAULT_SERVER);
  const [testing, setTesting] = useState({});
  const [results, setResults] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    base44.entities.AppSetting.filter({ category: "rmm_server" }).then(s => {
      setServers(s.map(r => ({ ...r, ...(r.value ? JSON.parse(r.value) : {}) })));
      setLoading(false);
    });
  }, []);

  const save = async () => {
    if (!form.name || !form.url) return;
    const record = await base44.entities.AppSetting.create({
      key: `rmm_server_${Date.now()}`,
      category: "rmm_server",
      value: JSON.stringify({ name: form.name, url: form.url, username: form.username, type: form.type })
    });
    setServers(prev => [...prev, { ...record, ...form }]);
    setForm(DEFAULT_SERVER);
  };

  const remove = async (id) => {
    await base44.entities.AppSetting.delete(id);
    setServers(prev => prev.filter(s => s.id !== id));
  };

  const testConnectivity = async (server) => {
    setTesting(t => ({ ...t, [server.id]: true }));
    setResults(r => ({ ...r, [server.id]: null }));
    const res = await base44.functions.invoke("testRMMConnectivity", { url: server.url });
    setResults(r => ({ ...r, [server.id]: res.data }));
    setTesting(t => ({ ...t, [server.id]: false }));
  };

  if (loading) return <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-blue-500" /></div>;

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-foreground">RMM Server Connections</h2>

      {/* Add Server Form */}
      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <p className="text-sm font-medium text-foreground">Add RMM Server</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Name</label>
            <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Main RMM Server" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Type</label>
            <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              <option>NetLock</option>
              <option>MeshCentral</option>
              <option>Other</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-muted-foreground mb-1 block">Server URL</label>
            <Input value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} placeholder="https://rmm.yourdomain.com" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Username (optional)</label>
            <Input value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} placeholder="admin" />
          </div>
        </div>
        <Button onClick={save} className="bg-blue-600 hover:bg-blue-700 text-white" size="sm">
          <Plus className="h-4 w-4 mr-1" /> Add Server
        </Button>
      </div>

      {/* Server List */}
      {servers.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground text-sm">No RMM servers configured yet.</div>
      ) : (
        <div className="space-y-3">
          {servers.map(server => {
            const result = results[server.id];
            const isTesting = testing[server.id];
            return (
              <div key={server.id} className="bg-card border border-border rounded-xl p-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                      <Server className="h-5 w-5 text-blue-500" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{server.name}</p>
                      <p className="text-xs text-muted-foreground font-mono truncate">{server.url}</p>
                    </div>
                    <span className="flex-shrink-0 px-2 py-0.5 rounded bg-muted text-xs text-muted-foreground">{server.type}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {result && (
                      <div className={`flex items-center gap-1 text-xs px-2 py-1 rounded-lg ${result.reachable ? "bg-green-500/10 text-green-600" : "bg-red-500/10 text-red-500"}`}>
                        {result.reachable
                          ? <><CheckCircle className="h-3.5 w-3.5" /> Online ({result.latency_ms}ms)</>
                          : <><XCircle className="h-3.5 w-3.5" /> Unreachable</>
                        }
                      </div>
                    )}
                    <Button variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={() => testConnectivity(server)} disabled={isTesting}>
                      {isTesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5" />}
                      {isTesting ? "Testing..." : "Test"}
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-red-500" onClick={() => remove(server.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
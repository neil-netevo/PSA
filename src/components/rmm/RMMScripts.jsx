import { useState, useEffect } from "react";
import { Terminal, Play, RefreshCw, Search, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { base44 } from "@/api/base44Client";

export default function RMMScripts({ devices }) {
  const [scripts, setScripts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedScript, setSelectedScript] = useState(null);
  const [selectedDevice, setSelectedDevice] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [runHistory, setRunHistory] = useState([]);

  const loadScripts = async () => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke("netlockPolicies", { action: "list_scripts" });
      setScripts(res.data?.scripts || []);
    } catch (_) { setScripts([]); }
    setLoading(false);
  };

  useEffect(() => { loadScripts(); }, []);

  const onlineDevices = devices.filter(d => d.online === 1);
  const filtered = scripts.filter(s => !search || (s.name || s.script_name || "").toLowerCase().includes(search.toLowerCase()));

  const runScript = async () => {
    if (!selectedScript || !selectedDevice) return;
    setRunning(true);
    setResult(null);
    const deviceId = parseInt(selectedDevice);
    const device = devices.find(d => d.id === deviceId);
    try {
      const res = await base44.functions.invoke("netlockRMM", { action: "run_script", nodeId: deviceId, scriptId: selectedScript.id }).catch(e => ({ data: { error: e.message } }));
      const r = res.data?.result || { message: "Script queued" };
      setResult(r);
      setRunHistory(h => [{ script: selectedScript, device, result: r, at: new Date() }, ...h.slice(0, 19)]);
    } catch (e) {
      setResult({ error: e.message || "Failed" });
    }
    setRunning(false);
  };

  return (
    <div className="p-6 space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Script Library */}
        <div className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Script Library</h3>
            <Button size="sm" variant="outline" className="gap-2 h-7 text-xs" onClick={loadScripts} disabled={loading}>
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} /> Refresh
            </Button>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search scripts..." className="pl-9" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          {loading ? (
            <div className="space-y-2">{[1,2,3].map(i => <div key={i} className="h-14 bg-muted rounded-lg animate-pulse" />)}</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <Terminal className="h-12 w-12 mx-auto mb-3 opacity-20" />
              <p>No scripts found in NetLock</p>
              <p className="text-xs mt-1">Create scripts in the NetLock console first</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map((s, i) => {
                const isSelected = selectedScript?.id === s.id;
                return (
                  <div key={i} onClick={() => setSelectedScript(isSelected ? null : s)}
                    className={`border rounded-xl p-3 cursor-pointer transition-colors flex items-start gap-3 ${isSelected ? "border-blue-400 bg-blue-50 dark:bg-blue-950/20" : "border-border hover:bg-muted/40"}`}>
                    <Terminal className={`h-4 w-4 mt-0.5 flex-shrink-0 ${isSelected ? "text-blue-600" : "text-muted-foreground"}`} />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm">{s.name || s.script_name || `Script ${s.id}`}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{s.description || s.type || "—"}</p>
                    </div>
                    {isSelected && <span className="text-xs text-blue-600 font-medium">Selected</span>}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Run Panel */}
        <div className="space-y-4">
          <div className="bg-card border border-border rounded-xl p-4 space-y-3">
            <h3 className="font-semibold text-sm">Run Script</h3>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Script</label>
              <div className="border border-input rounded-lg px-3 py-2 text-sm text-muted-foreground bg-muted/50 min-h-9">
                {selectedScript ? (selectedScript.name || selectedScript.script_name) : "Select a script from the library"}
              </div>
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Target Device</label>
              <select className="w-full border border-input bg-background text-sm rounded-md px-3 py-2" value={selectedDevice} onChange={e => setSelectedDevice(e.target.value)}>
                <option value="">Select device...</option>
                {onlineDevices.map(d => <option key={d.id} value={d.id}>{d.device_name} ({d.tenant_name})</option>)}
              </select>
            </div>
            <Button className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white" disabled={!selectedScript || !selectedDevice || running} onClick={runScript}>
              {running ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {running ? "Running..." : "Run Script"}
            </Button>

            {result && (
              <div className="bg-slate-900 rounded-lg p-3 text-xs font-mono overflow-auto max-h-40">
                <pre className={result.error ? "text-red-400" : "text-green-400"}>
                  {typeof result === "object" ? JSON.stringify(result, null, 2) : String(result)}
                </pre>
              </div>
            )}
          </div>

          {/* Run history */}
          {runHistory.length > 0 && (
            <div className="bg-card border border-border rounded-xl p-4 space-y-2">
              <h3 className="font-semibold text-sm">Run History</h3>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {runHistory.map((h, i) => (
                  <div key={i} className="text-xs border-b border-border pb-2 last:border-0 last:pb-0">
                    <p className="font-medium">{h.script?.name}</p>
                    <p className="text-muted-foreground">{h.device?.device_name} · {h.at.toLocaleTimeString("en-GB")}</p>
                    <p className={`mt-0.5 ${h.result?.error ? "text-red-500" : "text-green-600"}`}>
                      {h.result?.error ? "Failed" : "Success"}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
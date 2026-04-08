import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Monitor, X, Cpu, HardDrive, Network, Clock, ExternalLink, AlertTriangle, RefreshCw, Terminal, Shield, Activity, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const NETLOCK_URL = "https://agent.clickitservice.co.uk";
const TABS = ["System Info", "Monitoring", "Scripts", "Patches"];

export default function NetLockDeviceDetail({ device, onClose }) {
  const [tab, setTab] = useState("System Info");
  const [detail, setDetail] = useState(null);
  const [monitoring, setMonitoring] = useState(null);
  const [scripts, setScripts] = useState([]);
  const [patches, setPatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tabLoading, setTabLoading] = useState(false);
  const [runningScript, setRunningScript] = useState(null);
  const [installingPatches, setInstallingPatches] = useState(false);
  const [selectedPatches, setSelectedPatches] = useState([]);
  const [scriptResult, setScriptResult] = useState(null);

  useEffect(() => {
    if (!device) return;
    loadSystemInfo();
  }, [device?.id]);

  useEffect(() => {
    if (tab === "Monitoring" && !monitoring) loadMonitoring();
    if (tab === "Scripts" && scripts.length === 0) loadScripts();
    if (tab === "Patches" && patches.length === 0) loadPatches();
  }, [tab]);

  const loadSystemInfo = async () => {
    setLoading(true);
    const res = await base44.functions.invoke("netlockMySQL", { action: "get_device_detail", device_id: device.id });
    setDetail(res.data);
    setLoading(false);
  };

  const loadMonitoring = async () => {
    setTabLoading(true);
    try {
      const res = await base44.functions.invoke("netlockRMM", { action: "get_monitoring", nodeId: device.id });
      setMonitoring(res.data?.monitoring || {});
    } catch (_) { setMonitoring({}); }
    setTabLoading(false);
  };

  const loadScripts = async () => {
    setTabLoading(true);
    try {
      const res = await base44.functions.invoke("netlockRMM", { action: "get_scripts" });
      setScripts(res.data?.scripts || []);
    } catch (_) { setScripts([]); }
    setTabLoading(false);
  };

  const loadPatches = async () => {
    setTabLoading(true);
    try {
      const res = await base44.functions.invoke("netlockRMM", { action: "get_patches", nodeId: device.id });
      setPatches(res.data?.patches || []);
    } catch (_) { setPatches([]); }
    setTabLoading(false);
  };

  const runScript = async (scriptId) => {
    setRunningScript(scriptId);
    setScriptResult(null);
    try {
      const res = await base44.functions.invoke("netlockRMM", { action: "run_script", nodeId: device.id, scriptId });
      setScriptResult(res.data?.result || { message: "Script queued" });
    } catch (e) { setScriptResult({ error: e.message || "Script failed" }); }
    setRunningScript(null);
  };

  const installPatches = async () => {
    setInstallingPatches(true);
    await base44.functions.invoke("netlockRMM", { action: "install_patches", nodeId: device.id, patchIds: selectedPatches });
    setInstallingPatches(false);
    setSelectedPatches([]);
    loadPatches();
  };

  if (!device) return null;
  const isOnline = device.online === 1;
  const info = detail?.info || device.info || {};

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col shadow-xl"
        onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className={`h-3 w-3 rounded-full ${isOnline ? "bg-green-500" : "bg-slate-300"}`} />
            <Monitor className="h-5 w-5 text-muted-foreground" />
            <div>
              <h2 className="font-semibold">{device.device_name || `Device ${device.id}`}</h2>
              <p className="text-xs text-muted-foreground">{device.tenant_name} · {device.platform}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="gap-2" onClick={() => window.open(NETLOCK_URL, "_blank")}>
              <ExternalLink className="h-3 w-3" /> NetLock Console
            </Button>
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-5 w-5" /></button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-border px-4 flex-shrink-0">
          {TABS.map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={`px-3 py-2 text-sm font-medium transition-colors border-b-2 -mb-px flex items-center gap-1.5 ${
                tab === t ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
              }`}>
              {t === "System Info" && <Info className="h-3.5 w-3.5" />}
              {t === "Monitoring" && <Activity className="h-3.5 w-3.5" />}
              {t === "Scripts" && <Terminal className="h-3.5 w-3.5" />}
              {t === "Patches" && <Shield className="h-3.5 w-3.5" />}
              {t}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* ── SYSTEM INFO ── */}
          {tab === "System Info" && (
            loading ? <LoadingSpinner /> : (
              <div className="p-4 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {info.OperatingSystem && <InfoCard icon={<Monitor className="h-4 w-4 text-blue-500" />} label="OS" value={info.OperatingSystem} />}
                  {info.CpuUsage !== undefined && <InfoCard icon={<Cpu className="h-4 w-4 text-orange-500" />} label="CPU" value={`${info.CpuUsage}%`} badge={info.CpuUsage > 80 ? "high" : info.CpuUsage > 60 ? "medium" : "ok"} />}
                  {info.RamUsage !== undefined && <InfoCard icon={<Cpu className="h-4 w-4 text-purple-500" />} label="RAM" value={`${info.RamUsage}%`} badge={info.RamUsage > 85 ? "high" : info.RamUsage > 70 ? "medium" : "ok"} />}
                  {info.IpAddresses?.length > 0 && <InfoCard icon={<Network className="h-4 w-4 text-green-500" />} label="IP" value={info.IpAddresses[0]} />}
                  {device.agent_version && <InfoCard icon={<Clock className="h-4 w-4 text-muted-foreground" />} label="Agent" value={`v${device.agent_version}`} />}
                  {device.location_name && device.location_name !== "-" && <InfoCard icon={<Network className="h-4 w-4 text-muted-foreground" />} label="Location" value={device.location_name} />}
                </div>

                {info.Disks?.length > 0 && (
                  <div className="border border-border rounded-lg p-3">
                    <h3 className="text-sm font-semibold mb-2 flex items-center gap-2"><HardDrive className="h-4 w-4" /> Disks</h3>
                    <div className="space-y-2">
                      {info.Disks.map((disk, i) => (
                        <div key={i}>
                          <div className="flex justify-between text-xs text-muted-foreground mb-1">
                            <span>{disk.Drive || disk.name}</span>
                            <span>{disk.UsedPercent || 0}% used</span>
                          </div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${(disk.UsedPercent||0)>90?"bg-red-500":(disk.UsedPercent||0)>75?"bg-yellow-500":"bg-green-500"}`}
                              style={{ width: `${disk.UsedPercent || 0}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {detail?.events?.length > 0 && (
                  <div className="border border-border rounded-lg p-3">
                    <h3 className="text-sm font-semibold mb-2 flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500" /> Recent Events</h3>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {detail.events.slice(0, 20).map((ev, i) => (
                        <div key={i} className="flex items-start gap-2 text-xs p-2 bg-muted/50 rounded">
                          <span className="text-muted-foreground whitespace-nowrap">{ev.date ? new Date(ev.date).toLocaleString() : "—"}</span>
                          <span>{ev.message || ev.description || JSON.stringify(ev).slice(0, 80)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          )}

          {/* ── MONITORING ── */}
          {tab === "Monitoring" && (
            tabLoading ? <LoadingSpinner /> : (
              <div className="p-4 space-y-4">
                {!monitoring || Object.keys(monitoring).length === 0 ? (
                  <EmptyState icon={<Activity className="h-10 w-10 opacity-30" />} message="No monitoring data available from NetLock." />
                ) : (
                  <div className="space-y-3">
                    {monitoring.cpu !== undefined && (
                      <MetricBar label="CPU Usage" value={monitoring.cpu} unit="%" threshold={80} />
                    )}
                    {monitoring.ram !== undefined && (
                      <MetricBar label="RAM Usage" value={monitoring.ram} unit="%" threshold={85} />
                    )}
                    {monitoring.disks && monitoring.disks.map((d, i) => (
                      <MetricBar key={i} label={`Disk ${d.name || d.drive || i}`} value={d.used_percent || d.UsedPercent || 0} unit="%" threshold={90} />
                    ))}
                    {Object.entries(monitoring).filter(([k]) => !["cpu","ram","disks"].includes(k)).map(([k, v]) => (
                      <div key={k} className="border border-border rounded-lg p-3 flex justify-between text-sm">
                        <span className="text-muted-foreground capitalize">{k.replace(/_/g, " ")}</span>
                        <span className="font-medium">{typeof v === "object" ? JSON.stringify(v) : String(v)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <Button variant="outline" size="sm" className="gap-2" onClick={loadMonitoring}>
                  <RefreshCw className="h-3 w-3" /> Refresh
                </Button>
              </div>
            )
          )}

          {/* ── SCRIPTS ── */}
          {tab === "Scripts" && (
            tabLoading ? <LoadingSpinner /> : (
              <div className="p-4 space-y-3">
                {scriptResult && (
                  <div className="bg-slate-900 rounded-lg p-3 text-xs font-mono text-green-400 max-h-32 overflow-y-auto">
                    {typeof scriptResult === "object" ? JSON.stringify(scriptResult, null, 2) : String(scriptResult)}
                  </div>
                )}
                {scripts.length === 0 ? (
                  <EmptyState icon={<Terminal className="h-10 w-10 opacity-30" />} message="No scripts found in NetLock." sub="Create scripts in the NetLock console." />
                ) : (
                  <div className="space-y-2">
                    {scripts.map((s, i) => (
                      <div key={i} className="border border-border rounded-lg p-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium">{s.name || s.script_name || `Script ${s.id}`}</p>
                          <p className="text-xs text-muted-foreground">{s.description || s.type || "—"}</p>
                        </div>
                        <Button size="sm" variant="outline" className="gap-1.5 flex-shrink-0"
                          disabled={runningScript === (s.id || i)}
                          onClick={() => runScript(s.id || i)}>
                          {runningScript === (s.id || i) ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Terminal className="h-3 w-3" />}
                          Run
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          )}

          {/* ── PATCHES ── */}
          {tab === "Patches" && (
            tabLoading ? <LoadingSpinner /> : (
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">{patches.length} patch{patches.length !== 1 ? "es" : ""} available</p>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={loadPatches}>
                      <RefreshCw className="h-3 w-3" /> Refresh
                    </Button>
                    {selectedPatches.length > 0 && (
                      <Button size="sm" className="gap-1.5 bg-blue-600 hover:bg-blue-700 text-white"
                        disabled={installingPatches} onClick={installPatches}>
                        {installingPatches ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Shield className="h-3 w-3" />}
                        Install {selectedPatches.length} selected
                      </Button>
                    )}
                  </div>
                </div>

                {patches.length === 0 ? (
                  <EmptyState icon={<Shield className="h-10 w-10 opacity-30 text-green-500" />} message="No pending patches found." sub="This device appears to be up to date." />
                ) : (
                  <div className="space-y-2">
                    {patches.map((p, i) => {
                      const id = p.id || p.kb || i;
                      const selected = selectedPatches.includes(id);
                      return (
                        <div key={i} className={`border rounded-lg p-3 flex items-center gap-3 cursor-pointer transition-colors ${selected ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30" : "border-border hover:bg-muted/50"}`}
                          onClick={() => setSelectedPatches(s => selected ? s.filter(x => x !== id) : [...s, id])}>
                          <input type="checkbox" checked={selected} readOnly className="rounded" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{p.title || p.name || p.kb || `Patch ${i+1}`}</p>
                            <p className="text-xs text-muted-foreground">{[p.kb, p.severity, p.category].filter(Boolean).join(" · ")}</p>
                          </div>
                          {p.severity && (
                            <Badge className={`text-xs flex-shrink-0 ${
                              p.severity?.toLowerCase() === "critical" ? "bg-red-100 text-red-700" :
                              p.severity?.toLowerCase() === "important" ? "bg-orange-100 text-orange-700" :
                              "bg-muted text-muted-foreground"
                            }`}>{p.severity}</Badge>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center py-16">
      <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

function EmptyState({ icon, message, sub }) {
  return (
    <div className="text-center py-12 text-muted-foreground">
      <div className="flex justify-center mb-3">{icon}</div>
      <p className="text-sm">{message}</p>
      {sub && <p className="text-xs mt-1">{sub}</p>}
    </div>
  );
}

function InfoCard({ icon, label, value, badge }) {
  const badgeColors = { high: "bg-red-100 text-red-700", medium: "bg-yellow-100 text-yellow-700", ok: "bg-green-100 text-green-700" };
  return (
    <div className="border border-border rounded-lg p-3">
      <div className="flex items-center gap-1.5 mb-1">{icon}<span className="text-xs text-muted-foreground">{label}</span></div>
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium truncate">{value}</span>
        {badge && <span className={`text-xs px-1.5 py-0.5 rounded-full ${badgeColors[badge]}`}>{badge}</span>}
      </div>
    </div>
  );
}

function MetricBar({ label, value, unit, threshold }) {
  const pct = Math.min(Number(value) || 0, 100);
  return (
    <div className="border border-border rounded-lg p-3">
      <div className="flex justify-between text-sm mb-2">
        <span className="font-medium">{label}</span>
        <span className={pct >= threshold ? "text-red-600 font-semibold" : "text-muted-foreground"}>{pct}{unit}</span>
      </div>
      <div className="h-2 bg-muted rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all ${pct >= threshold ? "bg-red-500" : pct >= threshold * 0.8 ? "bg-yellow-500" : "bg-green-500"}`}
          style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
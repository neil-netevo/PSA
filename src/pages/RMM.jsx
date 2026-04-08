import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Monitor, Shield, Server, RefreshCw, ExternalLink, Users, Bell, Settings, Zap, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import NetLockSyncPanel from "@/components/netlock/NetLockSyncPanel";
import NetLockDeviceList from "@/components/netlock/NetLockDeviceList";
import NetLockDeviceDetail from "@/components/netlock/NetLockDeviceDetail";
import NetLockEvents from "@/components/netlock/NetLockEvents";

const NETLOCK_URL = "https://agent.clickitservice.co.uk";
const TABS = ["Devices", "Events", "Automations", "Sync"];

export default function RMM() {
  const [tab, setTab] = useState("Devices");
  const [devices, setDevices] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [clients, setClients] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [automations, setAutomations] = useState([]);
  const [selectedDevice, setSelectedDevice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [userPermission, setUserPermission] = useState(null);
  const [permLoading, setPermLoading] = useState(true);
  const [pollInterval, setPollInterval] = useState(0); // 0 = disabled, seconds
  const [savingInterval, setSavingInterval] = useState(false);

  useEffect(() => {
    checkPermissionsAndLoad();
    loadPollInterval();
  }, []);

  useEffect(() => {
    if (!pollInterval || pollInterval < 30) return;
    const timer = setInterval(() => loadData(), pollInterval * 1000);
    return () => clearInterval(timer);
  }, [pollInterval]);

  const loadPollInterval = async () => {
    try {
      const settings = await base44.entities.AppSetting.filter({ key: "rmm_poll_interval" });
      if (settings[0]) setPollInterval(parseInt(settings[0].value) || 0);
    } catch (_) {}
  };

  const savePollInterval = async (val) => {
    setSavingInterval(true);
    const v = parseInt(val) || 0;
    setPollInterval(v);
    try {
      const existing = await base44.entities.AppSetting.filter({ key: "rmm_poll_interval" });
      if (existing[0]) await base44.entities.AppSetting.update(existing[0].id, { value: String(v) });
      else await base44.entities.AppSetting.create({ key: "rmm_poll_interval", value: String(v), category: "rmm" });
    } catch (_) {}
    setSavingInterval(false);
  };

  const checkPermissionsAndLoad = async () => {
    try {
      const me = await base44.auth.me();
      const perms = await base44.entities.UserPermission.filter({ user_email: me.email });
      const perm = perms[0] || null;
      setUserPermission(perm);
    } catch (_) {
      // not authenticated or no permissions record
    }
    setPermLoading(false);
    loadData();
  };

  const loadData = async () => {
    setLoading(true);
    const [devRes, clientsRes, contractsRes] = await Promise.all([
      base44.functions.invoke("netlockMySQL", { action: "sync_all" }),
      base44.entities.Client.list(),
      base44.entities.Contract.list(),
    ]);
    setDevices(devRes.data?.devices || []);
    setTenants(devRes.data?.tenants || []);
    setClients(clientsRes || []);
    setContracts(contractsRes || []);
    setLoading(false);
  };

  const loadAutomations = async () => {
    const res = await base44.functions.invoke("netlockMySQL", { action: "get_automations" });
    setAutomations(res.data?.automations || []);
  };

  useEffect(() => {
    if (tab === "Automations") loadAutomations();
  }, [tab]);

  const onlineCount = devices.filter(d => d.online === 1).length;
  const offlineCount = devices.length - onlineCount;

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center">
            <Server className="h-5 w-5 text-blue-600" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">RMM</h1>
            <p className="text-xs text-muted-foreground">Remote Monitoring & Management</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <span className="hidden sm:inline">Auto-poll:</span>
            <select
              value={pollInterval}
              onChange={e => savePollInterval(e.target.value)}
              disabled={savingInterval}
              className="rounded border border-border bg-background text-foreground text-xs px-2 py-1"
            >
              <option value={0}>Off</option>
              <option value={30}>30s</option>
              <option value={60}>1m</option>
              <option value={120}>2m</option>
              <option value={300}>5m</option>
              <option value={600}>10m</option>
            </select>
          </div>
          <Button size="sm" variant="outline" className="gap-2" onClick={loadData} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" className="gap-2 bg-blue-600 hover:bg-blue-700 text-white"
            onClick={() => window.open(NETLOCK_URL, "_blank")}>
            <ExternalLink className="h-3.5 w-3.5" />
            Open Console
          </Button>
        </div>
      </div>

      {/* Permission status banner */}


      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="Total Devices" value={devices.length} icon={<Monitor className="h-4 w-4 text-blue-500" />} />
        <StatCard label="Online" value={onlineCount} icon={<div className="h-2 w-2 rounded-full bg-green-500" />} color="text-green-600" />
        <StatCard label="Offline" value={offlineCount} icon={<div className="h-2 w-2 rounded-full bg-slate-300" />} color="text-muted-foreground" />
        <StatCard label="Tenants" value={tenants.length} icon={<Users className="h-4 w-4 text-purple-500" />} />
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border">
        {TABS.map(t => (
          <button key={t}
            className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
              tab === t ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === "Devices" && (
        <NetLockDeviceList
          devices={devices}
          clients={clients}
          contracts={contracts}
          onSelectDevice={setSelectedDevice}
        />
      )}

      {tab === "Events" && <NetLockEvents />}

      {tab === "Automations" && (
        <AutomationsTab automations={automations} onRefresh={loadAutomations} />
      )}

      {tab === "Sync" && (
        <div className="space-y-4">
          <NetLockSyncPanel onSynced={loadData} />
          <div className="border border-border rounded-xl p-4 space-y-3">
            <h3 className="font-semibold text-sm">NetLock Tenants</h3>
            {tenants.length === 0 ? (
              <p className="text-sm text-muted-foreground">No tenants found.</p>
            ) : (
              <div className="divide-y divide-border">
                {tenants.map(t => {
                  const matchedClient = clients.find(c => c.netlock_tenant_id === String(t.id));
                  return (
                    <div key={t.id} className="py-2 flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium">{t.company || t.name}</p>
                        <p className="text-xs text-muted-foreground">{t.description || "—"}</p>
                      </div>
                      {matchedClient
                        ? <Badge className="bg-green-100 text-green-700 border-green-200 text-xs">Linked</Badge>
                        : <Badge variant="outline" className="text-xs text-amber-600 border-amber-300">Not synced</Badge>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Device Detail Modal */}
      {selectedDevice && (
        <NetLockDeviceDetail device={selectedDevice} onClose={() => setSelectedDevice(null)} />
      )}
    </div>
  );
}

function StatCard({ label, value, icon, color = "text-foreground" }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4 flex items-center gap-3">
      <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center">{icon}</div>
      <div>
        <p className={`text-xl font-bold ${color}`}>{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

function AutomationsTab({ automations, onRefresh }) {
  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center">
        <h3 className="text-sm font-semibold">NetLock Automations ({automations.length})</h3>
        <Button size="sm" variant="outline" className="gap-2" onClick={onRefresh}>
          <RefreshCw className="h-3 w-3" /> Refresh
        </Button>
      </div>
      {automations.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <Zap className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm">No automations found in NetLock.</p>
          <p className="text-xs mt-1">Create automations in the NetLock console.</p>
          <Button size="sm" className="mt-3 gap-2" variant="outline"
            onClick={() => window.open("https://agent.clickitservice.co.uk", "_blank")}>
            <ExternalLink className="h-3 w-3" /> Open NetLock Console
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          {automations.map((a, i) => (
            <div key={i} className="border border-border rounded-lg p-3 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">{a.name_decoded || a.name || `Automation ${a.id}`}</p>
                <p className="text-xs text-muted-foreground">{a.description || "—"}</p>
              </div>
              <Badge variant="outline" className="text-xs">{a.enabled ? "Enabled" : "Disabled"}</Badge>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import RMMSidebar from "@/components/rmm/RMMSidebar";
import RMMDashboard from "@/components/rmm/RMMDashboard";
import RMMDevicesView from "@/components/rmm/RMMDevicesView";
import RMMAlerts from "@/components/rmm/RMMAlerts";
import RMMPatching from "@/components/rmm/RMMPatching";
import RMMScripts from "@/components/rmm/RMMScripts";
import RMMReports from "@/components/rmm/RMMReports";
import RMMAIAssistant from "@/components/rmm/RMMAIAssistant";
import RMMPolicies from "@/components/rmm/RMMPolicies";
import RMMAutomations from "@/components/rmm/RMMAutomations";
import RMMJobs from "@/components/rmm/RMMJobs";
import RMMSensors from "@/components/rmm/RMMSensors";
import WbrootSecurityReport from "@/components/rmm/WbrootSecurityReport";
import ThreatdownSecurityReport from "@/components/rmm/ThreatdownSecurityReport";
import RoboShadowDashboard from "@/components/rmm/RoboShadowDashboard";
import NetLockSyncPanel from "@/components/netlock/NetLockSyncPanel";
import NetLockManagement from "@/components/netlock/NetLockManagement";
import NetLockDeviceDetail from "@/components/netlock/NetLockDeviceDetail";
import NetLockAlertRules from "@/components/netlock/NetLockAlertRules";
import NetLockPatching from "@/components/netlock/NetLockPatching";
import NetLockPatchApproval from "@/components/netlock/NetLockPatchApproval";
import NetLockMonitoring from "@/components/netlock/NetLockMonitoring";
import { RefreshCw, ExternalLink, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";


const DEFAULT_CONSOLE_URL = "https://console.clickitservice.co.uk";

export default function RMM() {
  const [view, setView] = useState("dashboard");
  const [devices, setDevices] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [locations, setLocations] = useState([]);
  const [clients, setClients] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDevice, setSelectedDevice] = useState(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [consoleUrl, setConsoleUrl] = useState(DEFAULT_CONSOLE_URL);

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "netlock_console_url" }).then(r => {
      if (r[0]?.value) setConsoleUrl(r[0].value);
    }).catch(() => {});
  }, []);


  const loadData = async () => {
    setLoading(true);
    try {
      const [devRes, clientsRes, contractsRes] = await Promise.all([
        base44.functions.invoke("netlockMySQL", { action: "sync_all" }),
        base44.entities.Client.list(),
        base44.entities.Contract.list(),
      ]);
      setDevices(devRes.data?.devices || []);
      setTenants(devRes.data?.tenants || []);
      setLocations(devRes.data?.locations || []);
      setClients(clientsRes || []);
      setContracts(contractsRes || []);
    } catch (_) {}
    setLoading(false);
  };

  useEffect(() => { loadData(); }, []);

  // Device is online if last_access was within the last 24 hours
  const isOnline = (d) => d.last_access && (Date.now() - new Date(d.last_access).getTime()) < 24 * 60 * 60 * 1000;
  const onlineCount = devices.filter(isOnline).length;
  const offlineCount = devices.length - onlineCount;

  const sharedProps = { devices, tenants, locations, clients, contracts, loading, onRefresh: loadData, onSelectDevice: setSelectedDevice, isOnline };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <RMMSidebar
        activeView={view}
        onNavigate={setView}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed(p => !p)}
        onlineCount={onlineCount}
        offlineCount={offlineCount}
        deviceCount={devices.length}
      />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top bar */}
        <div className="h-12 border-b border-border bg-card flex items-center justify-between px-4 flex-shrink-0">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">NetLock RMM</span>
            <span>/</span>
            <span className="capitalize">{view.replace(/-/g, " ")}</span>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" className="gap-1.5 h-7 text-xs" onClick={loadData} disabled={loading}>
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
              {loading ? "Loading..." : "Refresh"}
            </Button>
            <Button size="sm" variant="ghost" className="gap-1.5 h-7 text-xs" onClick={() => window.open(consoleUrl, "_blank")}>
              <ExternalLink className="h-3 w-3" /> Console
            </Button>
          </div>
        </div>

        {/* Main content */}
        <div className="flex-1 overflow-y-auto">
          {view === "dashboard" && <RMMDashboard {...sharedProps} onNavigate={setView} />}
          {view === "devices" && <RMMDevicesView {...sharedProps} />}
          {view === "alerts" && <RMMAlerts />}
          {view === "netlock-alerts" && <NetLockAlertRules tenants={tenants} />}
          {view === "nl-patching" && <NetLockPatching />}
          {view === "nl-patch-approval" && <NetLockPatchApproval />}
          {view === "nl-monitoring" && <NetLockMonitoring />}
          {view === "scripts" && <RMMScripts devices={devices} />}
          {view === "reports" && <RMMReports devices={devices} tenants={tenants} clients={clients} />}
          {view === "webroot" && <WbrootSecurityReport clients={clients} />}
          {view === "threatdown" && <ThreatdownSecurityReport clients={clients} />}
          {view === "roboshadow" && <RoboShadowDashboard clients={clients} />}
          {view === "ai" && <RMMAIAssistant devices={devices} tenants={tenants} />}
          {view === "policies" && <RMMPolicies devices={devices} />}
          {view === "automations" && <RMMAutomations devices={devices} />}
          {view === "jobs" && <RMMJobs devices={devices} />}
          {view === "sensors" && <RMMSensors devices={devices} />}
          {view === "sync" && (
            <div className="p-6 space-y-6 max-w-3xl">
              <NetLockSyncPanel onSynced={loadData} />
              <div className="border border-border rounded-xl p-4">
                <h3 className="font-semibold text-sm mb-3">NetLock Tenants ({tenants.length})</h3>
                <div className="divide-y divide-border">
                  {tenants.map(t => {
                    const linked = clients.find(c => c.netlock_tenant_id === String(t.id));
                    return (
                      <div key={t.id} className="py-2 flex items-center justify-between">
                        <p className="text-sm">{t.name_decoded || t.name}</p>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${linked ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"}`}>
                          {linked ? "Linked" : "Not synced"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          {view === "manage" && (
            <div className="p-6">
              <NetLockManagement tenants={tenants} locations={locations} devices={devices} clients={clients} onRefresh={loadData} />
            </div>
          )}
        </div>
      </div>

      {selectedDevice && (
        <NetLockDeviceDetail device={selectedDevice} onClose={() => setSelectedDevice(null)} />
      )}
    </div>
  );
}
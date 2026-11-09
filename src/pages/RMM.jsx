import { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { RefreshCw, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import RMMSidebar from "@/components/rmm/RMMSidebar";
import RMMDashboard from "@/components/rmm/RMMDashboard";
import RMMDevicesView from "@/components/rmm/RMMDevicesView";
import RMMAlerts from "@/components/rmm/RMMAlerts";
import RMMPatching from "@/components/rmm/RMMPatching";
import RMMScripts from "@/components/rmm/RMMScripts";
import RMMJobs from "@/components/rmm/RMMJobs";
import RMMSensors from "@/components/rmm/RMMSensors";
import RMMPolicies from "@/components/rmm/RMMPolicies";
import RMMAutomations from "@/components/rmm/RMMAutomations";
import RMMTenants from "@/components/rmm/RMMTenants";
import RMMReports from "@/components/rmm/RMMReports";
import RMMAIAssistant from "@/components/rmm/RMMAIAssistant";
import WbrootSecurityReport from "@/components/rmm/WbrootSecurityReport";
import ThreatdownSecurityReport from "@/components/rmm/ThreatdownSecurityReport";
import RoboShadowDashboard from "@/components/rmm/RoboShadowDashboard";
import NetLockAlertRules from "@/components/netlock/NetLockAlertRules";
import NetLockDeviceDetail from "@/components/netlock/NetLockDeviceDetail";
import { ErrorNote } from "@/components/rmm/rmmUi";
import { DEFAULT_CONSOLE_URL, nlAll, nlOverview, tenantName, toLegacyDevice } from "@/lib/netlock";

const TITLES = {
  dashboard: "Dashboard", devices: "Devices", alerts: "Alerts", "alert-rules": "Alert rules", patching: "Patching",
  scripts: "Scripts", jobs: "Jobs", sensors: "Sensors", policies: "Policies", automations: "Automations",
  tenants: "Tenants & sync", reports: "Reports", webroot: "Webroot", threatdown: "ThreatDown", roboshadow: "RoboShadow", ai: "AI assistant",
};

function initialView() {
  try { return sessionStorage.getItem("rmm_view") || "dashboard"; } catch { return "dashboard"; }
}

export default function RMM() {
  const [view, setViewState] = useState(initialView);
  const [overview, setOverview] = useState(null);
  const [tenants, setTenants] = useState([]);
  const [locations, setLocations] = useState([]);
  const [groups, setGroups] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedDevice, setSelectedDevice] = useState(null);
  const [collapsed, setCollapsed] = useState(false);
  const [consoleUrl, setConsoleUrl] = useState(DEFAULT_CONSOLE_URL);

  const setView = (v) => { setViewState(v); try { sessionStorage.setItem("rmm_view", v); } catch { /* ignore */ } };

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "netlock_console_url" }).then((r) => { if (r[0]?.value) setConsoleUrl(r[0].value); }).catch(() => {});
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [ov, t, l, g, c] = await Promise.all([
        nlOverview(), nlAll("/v1/tenants"), nlAll("/v1/locations"), nlAll("/v1/groups").catch(() => []),
        base44.entities.Client.list().catch(() => []),
      ]);
      setOverview(ov); setTenants(t); setLocations(l); setGroups(g); setClients(c || []);
    } catch (e) { setError(e); }
    setLoading(false);
  }, []);
  useEffect(() => { loadData(); }, [loadData]);

  const devices = overview?.devices || [];
  const counts = overview?.counts || {};
  const legacyDevices = devices.map(toLegacyDevice);
  const legacyTenants = tenants.map((t) => ({ ...t, name_decoded: tenantName(t) }));
  const shared = { devices, tenants, locations, groups, clients, loading, onRefresh: loadData, onSelectDevice: setSelectedDevice, consoleUrl };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <RMMSidebar activeView={view} onNavigate={setView} collapsed={collapsed} onToggle={() => setCollapsed((p) => !p)}
        onlineCount={counts.online || 0} offlineCount={(counts.total || 0) - (counts.online || 0)} deviceCount={counts.total || 0}
        unread={overview?.unread} />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <div className="h-12 border-b border-border bg-card flex items-center justify-between px-4 flex-shrink-0">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">RMM</span><span>/</span><span>{TITLES[view] || view}</span>
            {overview?.version?.productVersion && <span className="text-xs ml-2">NetLock {overview.version.productVersion}</span>}
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" className="gap-1.5 h-7 text-xs" onClick={loadData} disabled={loading}>
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} /> {loading ? "Loading…" : "Refresh"}
            </Button>
            <Button size="sm" variant="ghost" className="gap-1.5 h-7 text-xs" onClick={() => window.open(consoleUrl, "_blank")}>
              <ExternalLink className="h-3 w-3" /> NetLock console
            </Button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          <div className="p-5 max-w-[1600px]">
            {error && <div className="mb-4"><ErrorNote error={error} onRetry={loadData} /></div>}
            {view === "dashboard" && <RMMDashboard {...shared} overview={overview} onNavigate={setView} />}
            {view === "devices" && <RMMDevicesView {...shared} />}
            {view === "alerts" && <RMMAlerts {...shared} />}
            {view === "alert-rules" && <NetLockAlertRules tenants={legacyTenants} />}
            {view === "patching" && <RMMPatching {...shared} compliance={overview?.compliance} />}
            {view === "scripts" && <RMMScripts {...shared} />}
            {view === "jobs" && <RMMJobs {...shared} />}
            {view === "sensors" && <RMMSensors {...shared} />}
            {view === "policies" && <RMMPolicies {...shared} />}
            {view === "automations" && <RMMAutomations {...shared} />}
            {view === "tenants" && <RMMTenants {...shared} />}
            {view === "reports" && <RMMReports devices={legacyDevices} tenants={legacyTenants} clients={clients} />}
            {view === "webroot" && <WbrootSecurityReport clients={clients} />}
            {view === "threatdown" && <ThreatdownSecurityReport clients={clients} />}
            {view === "roboshadow" && <RoboShadowDashboard clients={clients} />}
            {view === "ai" && <RMMAIAssistant devices={legacyDevices} tenants={legacyTenants} />}
          </div>
        </div>
      </div>
      {selectedDevice && (
        <NetLockDeviceDetail device={selectedDevice} consoleUrl={consoleUrl} tenants={tenants} locations={locations}
          onClose={() => setSelectedDevice(null)} onChanged={loadData} />
      )}
    </div>
  );
}

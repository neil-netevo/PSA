import { Monitor, LayoutDashboard, Bell, Shield, Terminal, BarChart2, Sparkles, RefreshCw, Settings, ChevronLeft, ChevronRight, Wifi, WifiOff, ShieldCheck, Zap, Briefcase, Activity, Lock, ClipboardCheck, Bug } from "lucide-react";

const NAV = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "devices", label: "Devices", icon: Monitor },
  { id: "netlock-alerts", label: "Alert Rules", icon: Bell },
  { id: "nl-patching", label: "Patch Status", icon: Shield },
  { id: "nl-patch-approval", label: "Patch Approval", icon: ClipboardCheck },
  { id: "nl-monitoring", label: "Device Monitoring", icon: Activity },
  { id: "scripts", label: "Scripts", icon: Terminal },
  { id: "policies", label: "Policies", icon: ShieldCheck },
  { id: "automations", label: "Automations", icon: Zap },
  { id: "jobs", label: "Jobs", icon: Briefcase },
  { id: "sensors", label: "Sensors", icon: Activity },
  { id: "reports", label: "Reports", icon: BarChart2 },
  { id: "webroot", label: "Webroot Reports", icon: Lock },
  { id: "threatdown", label: "Threatdown", icon: Bug },
  { id: "roboshadow", label: "RoboShadow", icon: Shield },
  { id: "ai", label: "AI Assistant", icon: Sparkles },
  null,
  { id: "sync", label: "Sync", icon: RefreshCw },
  { id: "manage", label: "Manage Tenants", icon: Settings },
];

export default function RMMSidebar({ activeView, onNavigate, collapsed, onToggle, onlineCount, offlineCount, deviceCount }) {
  return (
    <div className={`flex flex-col border-r border-border bg-card transition-all duration-200 flex-shrink-0 ${collapsed ? "w-14" : "w-56"}`}>
      {/* Logo area */}
      <div className="flex items-center gap-3 px-3 h-12 border-b border-border flex-shrink-0">
        {!collapsed && (
          <>
            <div className="h-7 w-7 rounded-lg bg-blue-600 flex items-center justify-center flex-shrink-0">
              <Monitor className="h-4 w-4 text-white" />
            </div>
            <span className="font-bold text-sm truncate">NetLock RMM</span>
          </>
        )}
        <button onClick={onToggle} className={`text-muted-foreground hover:text-foreground flex-shrink-0 ${collapsed ? "mx-auto" : "ml-auto"}`}>
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      {/* Status pills */}
      {!collapsed && (
        <div className="px-3 py-2 flex gap-2 border-b border-border">
          <span className="flex items-center gap-1 text-xs text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
            <Wifi className="h-3 w-3" /> {onlineCount}
          </span>
          <span className="flex items-center gap-1 text-xs text-slate-500 bg-muted px-2 py-0.5 rounded-full">
            <WifiOff className="h-3 w-3" /> {offlineCount}
          </span>
        </div>
      )}

      {/* Nav items */}
      <nav className="flex-1 py-2 overflow-y-auto">
        {NAV.map((item, idx) => {
          if (item === null) return <div key={idx} className="my-1 mx-2 border-t border-border" />;
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm transition-colors rounded-lg mx-1 ${
                active
                  ? "bg-blue-50 text-blue-700 font-medium dark:bg-blue-900/30 dark:text-blue-400"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
              style={{ width: collapsed ? "calc(100% - 8px)" : "calc(100% - 8px)" }}
            >
              <Icon className="h-4 w-4 flex-shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
              {!collapsed && item.id === "devices" && deviceCount > 0 && (
                <span className="ml-auto text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full">{deviceCount}</span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
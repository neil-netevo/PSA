import {
  Monitor, LayoutDashboard, Bell, BellRing, Shield, Terminal, BarChart2, Sparkles, ChevronLeft, ChevronRight,
  Wifi, WifiOff, ShieldCheck, Zap, CalendarClock, Activity, Lock, Bug, Building2,
} from "lucide-react";

const NAV = [
  ["Monitor", [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "devices", label: "Devices", icon: Monitor, badge: "devices" },
    { id: "alerts", label: "Alerts", icon: BellRing, badge: "alerts" },
    { id: "alert-rules", label: "Alert rules", icon: Bell },
  ]],
  ["Manage", [
    { id: "patching", label: "Patching", icon: Shield },
    { id: "scripts", label: "Scripts", icon: Terminal },
    { id: "jobs", label: "Jobs", icon: CalendarClock },
    { id: "sensors", label: "Sensors", icon: Activity },
    { id: "policies", label: "Policies", icon: ShieldCheck },
    { id: "automations", label: "Automations", icon: Zap },
  ]],
  ["Reports & security", [
    { id: "reports", label: "Reports", icon: BarChart2 },
    { id: "webroot", label: "Webroot", icon: Lock },
    { id: "threatdown", label: "ThreatDown", icon: Bug },
    { id: "roboshadow", label: "RoboShadow", icon: Shield },
    { id: "ai", label: "AI assistant", icon: Sparkles },
  ]],
  ["Setup", [
    { id: "tenants", label: "Tenants & sync", icon: Building2 },
  ]],
];

export default function RMMSidebar({ activeView, onNavigate, collapsed, onToggle, onlineCount, offlineCount, deviceCount, unread }) {
  const alertCount = unread ? (unread.critical || 0) + (unread.high || 0) : 0;
  return (
    <div className={`flex flex-col border-r border-border bg-card transition-all duration-200 flex-shrink-0 ${collapsed ? "w-14" : "w-56"}`}>
      <div className="flex items-center gap-3 px-3 h-12 border-b border-border flex-shrink-0">
        {!collapsed && (
          <>
            <div className="h-7 w-7 rounded-lg bg-blue-600 flex items-center justify-center flex-shrink-0"><Monitor className="h-4 w-4 text-white" /></div>
            <span className="font-bold text-sm truncate">NetLock RMM</span>
          </>
        )}
        <button onClick={onToggle} className={`text-muted-foreground hover:text-foreground flex-shrink-0 ${collapsed ? "mx-auto" : "ml-auto"}`}>
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>
      {!collapsed && (
        <div className="px-3 py-2 flex gap-2 border-b border-border">
          <span className="flex items-center gap-1 text-xs text-emerald-700 bg-emerald-500/10 px-2 py-0.5 rounded-full" title="Online"><Wifi className="h-3 w-3" /> {onlineCount}</span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full" title="Offline"><WifiOff className="h-3 w-3" /> {offlineCount}</span>
        </div>
      )}
      <nav className="flex-1 py-2 overflow-y-auto">
        {NAV.map(([section, items]) => (
          <div key={section} className="mb-2">
            {!collapsed && <div className="px-4 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">{section}</div>}
            {items.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              const badge = item.badge === "devices" ? deviceCount : item.badge === "alerts" ? alertCount : 0;
              return (
                <button key={item.id} onClick={() => onNavigate(item.id)} title={collapsed ? item.label : undefined}
                  className={`flex items-center gap-3 px-3 py-1.5 text-sm transition-colors rounded-lg mx-1 ${active
                    ? "bg-blue-50 text-blue-700 font-medium dark:bg-blue-900/30 dark:text-blue-400"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
                  style={{ width: "calc(100% - 8px)" }}>
                  <Icon className="h-4 w-4 flex-shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                  {!collapsed && badge > 0 && (
                    <span className={`ml-auto text-xs px-1.5 py-0.5 rounded-full ${item.badge === "alerts" ? "bg-red-500/15 text-red-600" : "bg-muted text-muted-foreground"}`}>{badge}</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
    </div>
  );
}

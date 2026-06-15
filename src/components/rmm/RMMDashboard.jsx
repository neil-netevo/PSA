import { Monitor, Wifi, WifiOff, Bell, Shield, Users, TrendingUp, AlertTriangle, CheckCircle, ChevronRight } from "lucide-react";
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";

export default function RMMDashboard({ devices, tenants, clients, loading, onNavigate, onSelectDevice, isOnline: isOnlineProp }) {
  const [recentEvents, setRecentEvents] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(true);

  useEffect(() => {
    base44.functions.invoke("netlockMySQL", { action: "get_events" }).then(res => {
      setRecentEvents((res.data?.events || []).slice(0, 8));
      setEventsLoading(false);
    }).catch(() => setEventsLoading(false));
  }, []);

  // Device is online if last_access was within the last 24 hours
  const isOnline = isOnlineProp || ((d) => d.last_access && (Date.now() - new Date(d.last_access).getTime()) < 24 * 60 * 60 * 1000);
  const onlineCount = devices.filter(isOnline).length;
  const offlineCount = devices.length - onlineCount;

  const pieData = [
    { name: "Online", value: onlineCount, color: "#22c55e" },
    { name: "Offline", value: offlineCount, color: "#94a3b8" },
  ];

  // Group devices by tenant for bar chart
  const tenantStats = tenants.slice(0, 8).map(t => {
    const tDevices = devices.filter(d => d.tenant_id === t.id);
    const online = tDevices.filter(isOnline).length;
    return {
      name: (t.name_decoded || t.name || "").slice(0, 12),
      online,
      offline: tDevices.length - online,
    };
  }).filter(t => t.online + t.offline > 0);

  // Health summary
  const highCpu = devices.filter(d => d.info?.CpuUsage > 80).length;
  const highRam = devices.filter(d => d.info?.RamUsage > 85).length;

  return (
    <div className="p-6 space-y-6">
      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Devices" value={devices.length} icon={<Monitor className="h-5 w-5 text-blue-500" />} loading={loading} onClick={() => onNavigate("devices")} />
        <StatCard label="Online" value={onlineCount} icon={<Wifi className="h-5 w-5 text-green-500" />} color="text-green-600" loading={loading} onClick={() => onNavigate("devices")} />
        <StatCard label="Offline" value={offlineCount} icon={<WifiOff className="h-5 w-5 text-slate-400" />} color="text-muted-foreground" loading={loading} onClick={() => onNavigate("devices")} />
        <StatCard label="Tenants" value={tenants.length} icon={<Users className="h-5 w-5 text-purple-500" />} loading={loading} onClick={() => onNavigate("manage")} />
      </div>

      {/* Health alerts */}
      {(highCpu > 0 || highRam > 0) && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 dark:bg-amber-900/10 dark:border-amber-700">
          <AlertTriangle className="h-5 w-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-amber-800 dark:text-amber-400">Health Warnings</p>
            <p className="text-xs text-amber-700 dark:text-amber-500 mt-0.5">
              {highCpu > 0 && `${highCpu} device(s) with CPU > 80%`}
              {highCpu > 0 && highRam > 0 && " · "}
              {highRam > 0 && `${highRam} device(s) with RAM > 85%`}
            </p>
          </div>
          <button onClick={() => onNavigate("devices")} className="ml-auto text-amber-600 hover:text-amber-800">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Online/Offline pie */}
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="font-semibold text-sm mb-4">Device Status</h3>
          {devices.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">No devices</div>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={160}>
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={3} dataKey="value">
                    {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Pie>
                  <Tooltip formatter={(v, n) => [v, n]} />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex justify-center gap-4 mt-2">
                {pieData.map(d => (
                  <div key={d.name} className="flex items-center gap-1.5 text-xs">
                    <div className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
                    <span className="text-muted-foreground">{d.name}</span>
                    <span className="font-medium">{d.value}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Per-tenant bar chart */}
        <div className="bg-card border border-border rounded-xl p-4 lg:col-span-2">
          <h3 className="font-semibold text-sm mb-4">Devices by Tenant</h3>
          {tenantStats.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">No data</div>
          ) : (
            <ResponsiveContainer width="100%" height={160}>
              <BarChart data={tenantStats} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="online" fill="#22c55e" name="Online" radius={[2, 2, 0, 0]} />
                <Bar dataKey="offline" fill="#94a3b8" name="Offline" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent events */}
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-sm">Recent Events</h3>
            <button onClick={() => onNavigate("alerts")} className="text-xs text-blue-600 hover:underline">View all</button>
          </div>
          {eventsLoading ? (
            <div className="space-y-2">{[1,2,3].map(i => <div key={i} className="h-10 bg-muted rounded animate-pulse" />)}</div>
          ) : recentEvents.length === 0 ? (
            <div className="text-center py-6 text-muted-foreground text-sm flex flex-col items-center gap-2">
              <CheckCircle className="h-8 w-8 text-green-400" />
              No recent events
            </div>
          ) : (
            <div className="space-y-1.5">
              {recentEvents.map((ev, i) => {
                const isWarn = /warn|alert|critical|error/i.test(ev.severity || ev.type || "");
                return (
                  <div key={i} className="flex items-start gap-2 text-xs p-2 rounded-lg bg-muted/40">
                    <div className={`h-1.5 w-1.5 rounded-full mt-1.5 flex-shrink-0 ${isWarn ? "bg-amber-500" : "bg-blue-400"}`} />
                    <div className="flex-1 min-w-0">
                      <p className="truncate">{ev.message || ev.description || "Event"}</p>
                      <p className="text-muted-foreground">{ev.device_name || ev.tenant_name}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Device health overview */}
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-sm">Device Health</h3>
            <button onClick={() => onNavigate("devices")} className="text-xs text-blue-600 hover:underline">View all</button>
          </div>
          <div className="space-y-2">
            {devices.filter(d => d.info).slice(0, 6).map((d, i) => {
              const cpu = d.info?.CpuUsage || 0;
              const ram = d.info?.RamUsage || 0;
              return (
                <div key={i} className="flex items-center gap-3 text-xs cursor-pointer hover:bg-muted/40 rounded p-1" onClick={() => onSelectDevice(d)}>
                  <div className={`h-2 w-2 rounded-full flex-shrink-0 ${isOnline(d) ? "bg-green-500" : "bg-slate-300"}`} />
                  <span className="flex-1 truncate font-medium">{d.device_name}</span>
                  <div className="flex gap-2 text-muted-foreground flex-shrink-0">
                    <span className={cpu > 80 ? "text-red-500 font-medium" : ""}>CPU {cpu}%</span>
                    <span className={ram > 85 ? "text-red-500 font-medium" : ""}>RAM {ram}%</span>
                  </div>
                </div>
              );
            })}
            {devices.filter(d => d.info).length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">No health data available</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, icon, color = "text-foreground", loading, onClick }) {
  return (
    <div className={`bg-card border border-border rounded-xl p-4 flex items-center gap-3 ${onClick ? "cursor-pointer hover:border-primary/50 transition-colors" : ""}`} onClick={onClick}>
      <div className="h-10 w-10 rounded-xl bg-muted flex items-center justify-center flex-shrink-0">{icon}</div>
      <div>
        {loading ? (
          <div className="h-6 w-10 bg-muted rounded animate-pulse mb-1" />
        ) : (
          <p className={`text-2xl font-bold ${color}`}>{value}</p>
        )}
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}
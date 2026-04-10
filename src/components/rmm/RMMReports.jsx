import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, CartesianGrid, Legend } from "recharts";
import { BarChart2, Download } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function RMMReports({ devices, tenants, clients }) {
  const onlineCount = devices.filter(d => d.online === 1).length;
  const offlineCount = devices.length - onlineCount;

  // OS breakdown
  const osCounts = {};
  devices.forEach(d => {
    const os = (d.info?.OperatingSystem || d.platform || "Unknown").split(" ")[0];
    osCounts[os] = (osCounts[os] || 0) + 1;
  });
  const osData = Object.entries(osCounts).map(([name, value]) => ({ name, value })).sort((a,b) => b.value - a.value).slice(0, 8);

  // Per tenant
  const tenantData = tenants.slice(0, 10).map(t => {
    const tDevices = devices.filter(d => d.tenant_id === t.id);
    return {
      name: (t.name_decoded || t.name || "").slice(0, 14),
      total: tDevices.length,
      online: tDevices.filter(d => d.online === 1).length,
      offline: tDevices.filter(d => d.online !== 1).length,
    };
  }).filter(t => t.total > 0);

  // CPU health distribution
  const cpuBuckets = { "0-20": 0, "21-40": 0, "41-60": 0, "61-80": 0, "81+": 0 };
  devices.forEach(d => {
    const cpu = d.info?.CpuUsage;
    if (cpu === undefined) return;
    if (cpu <= 20) cpuBuckets["0-20"]++;
    else if (cpu <= 40) cpuBuckets["21-40"]++;
    else if (cpu <= 60) cpuBuckets["41-60"]++;
    else if (cpu <= 80) cpuBuckets["61-80"]++;
    else cpuBuckets["81+"]++;
  });
  const cpuData = Object.entries(cpuBuckets).map(([name, count]) => ({ name, count }));

  const COLORS = ["#3b82f6", "#22c55e", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#f97316", "#ec4899"];

  const exportReport = () => {
    const lines = [
      "NetLock RMM Report",
      `Generated: ${new Date().toLocaleString("en-GB")}`,
      "",
      `Total Devices: ${devices.length}`,
      `Online: ${onlineCount}`,
      `Offline: ${offlineCount}`,
      `Tenants: ${tenants.length}`,
      `Clients Linked: ${clients.length}`,
      "",
      "Devices per Tenant:",
      ...tenantData.map(t => `  ${t.name}: ${t.total} (${t.online} online, ${t.offline} offline)`),
      "",
      "OS Breakdown:",
      ...osData.map(o => `  ${o.name}: ${o.value}`),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `rmm-report-${new Date().toISOString().split("T")[0]}.txt`;
    a.click();
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold">Reports & Analytics</h2>
          <p className="text-sm text-muted-foreground">Overview of your managed environment</p>
        </div>
        <Button size="sm" variant="outline" className="gap-2" onClick={exportReport}>
          <Download className="h-4 w-4" /> Export Report
        </Button>
      </div>

      {/* KPI summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: "Total Devices", value: devices.length, color: "text-foreground" },
          { label: "Online Rate", value: devices.length ? `${Math.round((onlineCount / devices.length) * 100)}%` : "—", color: "text-green-600" },
          { label: "Tenants", value: tenants.length, color: "text-purple-600" },
          { label: "Clients Linked", value: clients.length, color: "text-blue-600" },
        ].map(kpi => (
          <div key={kpi.label} className="bg-card border border-border rounded-xl p-4">
            <p className={`text-2xl font-bold ${kpi.color}`}>{kpi.value}</p>
            <p className="text-xs text-muted-foreground">{kpi.label}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Devices by tenant */}
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="font-semibold text-sm mb-4">Devices by Tenant</h3>
          {tenantData.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">No data</div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={tenantData} layout="vertical" margin={{ left: 0, right: 16, top: 0, bottom: 0 }}>
                <XAxis type="number" tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={90} />
                <Tooltip />
                <Bar dataKey="online" fill="#22c55e" name="Online" stackId="a" radius={[0, 2, 2, 0]} />
                <Bar dataKey="offline" fill="#94a3b8" name="Offline" stackId="a" radius={[0, 2, 2, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* OS breakdown */}
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="font-semibold text-sm mb-4">Operating Systems</h3>
          {osData.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">No data</div>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={160}>
                <PieChart>
                  <Pie data={osData} cx="50%" cy="50%" outerRadius={70} dataKey="value" label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                    {osData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex flex-wrap gap-2 justify-center mt-2">
                {osData.map((o, i) => (
                  <span key={o.name} className="flex items-center gap-1 text-xs text-muted-foreground">
                    <span className="h-2 w-2 rounded-full inline-block" style={{ background: COLORS[i % COLORS.length] }} />
                    {o.name} ({o.value})
                  </span>
                ))}
              </div>
            </>
          )}
        </div>

        {/* CPU health */}
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="font-semibold text-sm mb-4">CPU Usage Distribution</h3>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={cpuData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
              <XAxis dataKey="name" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="count" name="Devices" radius={[3, 3, 0, 0]}>
                {cpuData.map((d, i) => (
                  <Cell key={i} fill={d.name === "81+" ? "#ef4444" : d.name === "61-80" ? "#f59e0b" : "#3b82f6"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Top offline devices */}
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="font-semibold text-sm mb-4">Offline Devices</h3>
          {offlineCount === 0 ? (
            <div className="text-center py-6 text-muted-foreground text-sm">
              <div className="text-4xl mb-2">✓</div>
              All devices online
            </div>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {devices.filter(d => d.online !== 1).map((d, i) => (
                <div key={i} className="flex items-center gap-2 text-sm p-2 rounded-lg bg-muted/30">
                  <div className="h-2 w-2 rounded-full bg-slate-300 flex-shrink-0" />
                  <span className="flex-1 truncate">{d.device_name}</span>
                  <span className="text-xs text-muted-foreground">{d.tenant_name}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
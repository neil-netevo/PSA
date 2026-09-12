import { useState, useEffect, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Shield, ShieldAlert, ShieldCheck, Monitor, Wifi, WifiOff, RefreshCw, Bug, AlertTriangle, CheckCircle, ChevronRight, ExternalLink } from "lucide-react";
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { Button } from "@/components/ui/button";

export default function RoboShadowDashboard({ clients }) {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [selectedDevice, setSelectedDevice] = useState(null);
  const [vulnLoading, setVulnLoading] = useState(false);
  const [vulnData, setVulnData] = useState(null);

  const loadDevices = useCallback(async () => {
    setLoading(true);
    try {
      const res = await base44.entities.RoboShadowDevice.list('-last_synced', 500);
      setDevices(res || []);
    } catch (e) {
      console.error('Failed to load RoboShadow devices:', e);
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadDevices(); }, [loadDevices]);

  const sync = async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      const res = await base44.functions.invoke('roboshadowSync', { action: 'sync' });
      setSyncResult(res.data);
      await loadDevices();
    } catch (e) {
      setSyncResult({ error: e.message });
    }
    setSyncing(false);
  };

  const fetchVulnerabilities = async (device) => {
    setSelectedDevice(device);
    setVulnData(null);
    setVulnLoading(true);
    try {
      const res = await base44.functions.invoke('roboshadowSync', {
        action: 'get_device_vulnerabilities',
        organisation_id: device.organisation_id,
        device_id: device.external_device_id,
      });
      setVulnData(res.data?.summary || null);
    } catch (e) {
      setVulnData({ error: e.message });
    }
    setVulnLoading(false);
  };

  const onlineCount = devices.filter(d => d.is_online).length;
  const offlineCount = devices.length - onlineCount;
  const totalCritical = devices.reduce((sum, d) => sum + (d.cves_critical || 0), 0);
  const totalHigh = devices.reduce((sum, d) => sum + (d.cves_high || 0), 0);
  const licensedCount = devices.filter(d => d.licensed).length;
  const eolCount = devices.filter(d => d.os_is_end_of_life).length;

  const pieData = [
    { name: "Online", value: onlineCount, color: "#22c55e" },
    { name: "Offline", value: offlineCount, color: "#94a3b8" },
  ];

  // Top vulnerable devices
  const topVulnDevices = [...devices]
    .sort((a, b) => (b.cves_critical + b.cves_high) - (a.cves_critical + a.cves_high))
    .slice(0, 8)
    .map(d => ({
      name: (d.device_name || "").slice(0, 15),
      critical: d.cves_critical || 0,
      high: d.cves_high || 0,
    }));

  const getClientName = (clientId) => {
    const c = clients?.find(c => c.id === clientId);
    return c?.company_name || "Unlinked";
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Shield className="h-5 w-5 text-blue-500" />
            RoboShadow Vulnerability Management
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">Vulnerability scanning and device security posture</p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" className="gap-1.5 h-8 text-xs" onClick={() => window.open("https://app.roboshadow.com", "_blank")}>
            <ExternalLink className="h-3.5 w-3.5" /> RoboShadow Console
          </Button>
          <Button size="sm" className="gap-1.5 h-8" onClick={sync} disabled={syncing}>
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing..." : "Sync Now"}
          </Button>
        </div>
      </div>

      {/* Sync result */}
      {syncResult && (
        <div className={`rounded-xl p-3 text-sm ${syncResult.error ? "bg-red-50 border border-red-200 text-red-700" : "bg-green-50 border border-green-200 text-green-700"}`}>
          {syncResult.error ? `Sync failed: ${syncResult.error}` : `Synced ${syncResult.devices_synced} devices across ${syncResult.organisations} organisation(s). ${syncResult.created} new, ${syncResult.updated} updated.`}
        </div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Devices" value={devices.length} icon={<Monitor className="h-5 w-5 text-blue-500" />} loading={loading} />
        <StatCard label="Licensed" value={licensedCount} icon={<ShieldCheck className="h-5 w-5 text-green-500" />} color="text-green-600" loading={loading} />
        <StatCard label="Critical CVEs" value={totalCritical} icon={<ShieldAlert className="h-5 w-5 text-red-500" />} color="text-red-600" loading={loading} />
        <StatCard label="High CVEs" value={totalHigh} icon={<AlertTriangle className="h-5 w-5 text-orange-500" />} color="text-orange-600" loading={loading} />
      </div>

      {/* EOL warning */}
      {eolCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 dark:bg-amber-900/10 dark:border-amber-700">
          <AlertTriangle className="h-5 w-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-amber-800 dark:text-amber-400">End-of-Life Operating Systems</p>
            <p className="text-xs text-amber-700 dark:text-amber-500 mt-0.5">{eolCount} device(s) running an OS that is no longer supported by the vendor.</p>
          </div>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Online/Offline pie */}
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="font-semibold text-sm mb-4">Device Status</h3>
          {devices.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">No devices synced</div>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={160}>
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={3} dataKey="value">
                    {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Pie>
                  <Tooltip />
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

        {/* Top vulnerable devices bar chart */}
        <div className="bg-card border border-border rounded-xl p-4 lg:col-span-2">
          <h3 className="font-semibold text-sm mb-4">Top Vulnerable Devices</h3>
          {topVulnDevices.length === 0 || topVulnDevices.every(d => d.critical + d.high === 0) ? (
            <div className="text-center py-8 text-muted-foreground text-sm flex flex-col items-center gap-2">
              <CheckCircle className="h-8 w-8 text-green-400" />
              No vulnerabilities detected
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={160}>
              <BarChart data={topVulnDevices} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="critical" fill="#ef4444" name="Critical" radius={[2, 2, 0, 0]} />
                <Bar dataKey="high" fill="#f97316" name="High" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Device table */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <h3 className="font-semibold text-sm">Devices ({devices.length})</h3>
        </div>
        {loading ? (
          <div className="p-4 space-y-2">{[1,2,3,4,5].map(i => <div key={i} className="h-12 bg-muted rounded animate-pulse" />)}</div>
        ) : devices.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground text-sm">
            <Bug className="h-10 w-10 mx-auto mb-3 text-muted-foreground/40" />
            No RoboShadow devices synced yet. Click "Sync Now" to fetch devices from RoboShadow.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="px-4 py-2.5 text-left text-xs text-muted-foreground font-medium">Device</th>
                  <th className="px-4 py-2.5 text-left text-xs text-muted-foreground font-medium">Client</th>
                  <th className="px-4 py-2.5 text-left text-xs text-muted-foreground font-medium">OS</th>
                  <th className="px-4 py-2.5 text-center text-xs text-muted-foreground font-medium">Status</th>
                  <th className="px-4 py-2.5 text-center text-xs text-muted-foreground font-medium">Critical</th>
                  <th className="px-4 py-2.5 text-center text-xs text-muted-foreground font-medium">High</th>
                  <th className="px-4 py-2.5 text-center text-xs text-muted-foreground font-medium">Score</th>
                  <th className="px-4 py-2.5 text-center text-xs text-muted-foreground font-medium">Licensed</th>
                  <th className="px-4 py-2.5"></th>
                </tr>
              </thead>
              <tbody>
                {devices.map((d, i) => (
                  <tr key={d.id || i} className="border-b border-border/50 hover:bg-muted/30 cursor-pointer" onClick={() => fetchVulnerabilities(d)}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-foreground truncate max-w-[180px]">{d.device_name}</p>
                      <p className="text-xs text-muted-foreground">{d.ip_address || "—"}</p>
                    </td>
                    <td className="px-4 py-2.5 text-xs">{getClientName(d.client_id)}</td>
                    <td className="px-4 py-2.5 text-xs">
                      <p className="truncate max-w-[140px]">{d.os_name || "—"}</p>
                      {d.os_is_end_of_life && <span className="text-red-500 font-medium">EOL</span>}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {d.is_online ? <Wifi className="h-4 w-4 text-green-500 inline" /> : <WifiOff className="h-4 w-4 text-slate-400 inline" />}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {d.cves_critical > 0 ? <span className="text-red-600 font-bold">{d.cves_critical}</span> : <span className="text-muted-foreground">0</span>}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {d.cves_high > 0 ? <span className="text-orange-600 font-bold">{d.cves_high}</span> : <span className="text-muted-foreground">0</span>}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {d.net_score != null ? (
                        <span className={`font-medium ${d.net_score < 50 ? 'text-red-600' : d.net_score < 80 ? 'text-amber-600' : 'text-green-600'}`}>{d.net_score}</span>
                      ) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {d.licensed ? <ShieldCheck className="h-4 w-4 text-green-500 inline" /> : <span className="text-muted-foreground text-xs">No</span>}
                    </td>
                    <td className="px-4 py-2.5">
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Vulnerability detail panel */}
      {selectedDevice && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => setSelectedDevice(null)}>
          <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-border">
              <div>
                <h3 className="text-lg font-semibold text-foreground">{selectedDevice.device_name}</h3>
                <p className="text-xs text-muted-foreground">{selectedDevice.os_name} {selectedDevice.os_version}</p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setSelectedDevice(null)}>
                <span className="text-xl">×</span>
              </Button>
            </div>
            <div className="p-4 space-y-4">
              {vulnLoading ? (
                <div className="space-y-2">{[1,2,3].map(i => <div key={i} className="h-16 bg-muted rounded animate-pulse" />)}</div>
              ) : vulnData?.error ? (
                <div className="text-sm text-red-600">{vulnData.error}</div>
              ) : vulnData ? (
                <div className="space-y-3">
                  {/* Render vulnerability summary fields dynamically */}
                  {Object.entries(vulnData).map(([key, val]) => (
                    <div key={key} className="flex items-center justify-between p-3 bg-muted/40 rounded-lg">
                      <span className="text-sm text-muted-foreground capitalize">{key.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ')}</span>
                      <span className="text-sm font-medium text-foreground">
                        {typeof val === 'object' ? JSON.stringify(val) : String(val)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No vulnerability data available.</p>
              )}

              {/* Device info */}
              <div className="border-t border-border pt-4">
                <h4 className="text-sm font-semibold mb-2">Device Info</h4>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <InfoRow label="IP Address" value={selectedDevice.ip_address} />
                  <InfoRow label="MAC Address" value={selectedDevice.mac_address} />
                  <InfoRow label="Machine Type" value={selectedDevice.machine_type} />
                  <InfoRow label="Logged On User" value={selectedDevice.logged_on_user} />
                  <InfoRow label="Agent Version" value={selectedDevice.agent_version} />
                  <InfoRow label="Last Scan" value={selectedDevice.last_scan_time ? new Date(selectedDevice.last_scan_time).toLocaleString() : null} />
                  <InfoRow label="Last Boot" value={selectedDevice.last_boot_time ? new Date(selectedDevice.last_boot_time).toLocaleString() : null} />
                  <InfoRow label="Last Synced" value={selectedDevice.last_synced ? new Date(selectedDevice.last_synced).toLocaleString() : null} />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, icon, color = "text-foreground", loading }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4 flex items-center gap-3">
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

function InfoRow({ label, value }) {
  return (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <p className="text-foreground font-medium">{value || "—"}</p>
    </div>
  );
}
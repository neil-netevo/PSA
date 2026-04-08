import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { RefreshCw, Thermometer, Cpu, HardDrive, Wifi, Clock, Activity } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from "recharts";

// Thresholds for traffic light
const THRESHOLDS = {
  cpu_percent:  { warn: 70, crit: 90 },
  ram_percent:  { warn: 75, crit: 90 },
  cpu_temp:     { warn: 75, crit: 90 },
  gpu_temp:     { warn: 80, crit: 95 },
  gpu_percent:  { warn: 70, crit: 90 },
  disk_percent: { warn: 80, crit: 95 },
};

function trafficLight(value, key) {
  if (value == null) return "grey";
  const t = THRESHOLDS[key];
  if (!t) return "green";
  if (value >= t.crit) return "red";
  if (value >= t.warn) return "amber";
  return "green";
}

const TL_COLORS = {
  red:   { dot: "bg-red-500 shadow-red-400", text: "text-red-600", bar: "bg-red-500", label: "Critical" },
  amber: { dot: "bg-amber-400 shadow-amber-300", text: "text-amber-500", bar: "bg-amber-400", label: "Warning" },
  green: { dot: "bg-green-500 shadow-green-400", text: "text-green-600", bar: "bg-green-500", label: "OK" },
  grey:  { dot: "bg-slate-300", text: "text-muted-foreground", bar: "bg-slate-300", label: "N/A" },
};

function MetricGauge({ label, value, unit = "%", metricKey, icon }) {
  const status = trafficLight(value, metricKey);
  const c = TL_COLORS[status];
  const pct = unit === "%" ? Math.min(value ?? 0, 100) : null;

  return (
    <div className="border border-border rounded-xl p-4 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium">
          {icon}
          <span>{label}</span>
        </div>
        <div className={`h-3 w-3 rounded-full shadow-[0_0_6px_2px] ${c.dot}`} title={c.label} />
      </div>
      <div className="flex items-end gap-1">
        <span className={`text-3xl font-bold ${c.text}`}>{value != null ? value : "—"}</span>
        <span className="text-sm text-muted-foreground mb-1">{unit}</span>
      </div>
      {pct !== null && (
        <div className="h-2 bg-muted rounded-full overflow-hidden">
          <div className={`h-full rounded-full transition-all ${c.bar}`} style={{ width: `${pct}%` }} />
        </div>
      )}
      <p className={`text-xs font-medium ${c.text}`}>{c.label}</p>
    </div>
  );
}

const LINE_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899"];

export default function DevicePerformanceView({ device }) {
  const [metrics, setMetrics] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [historyRange, setHistoryRange] = useState(24); // hours

  useEffect(() => {
    if (device) { loadMetrics(); loadHistory(); }
  }, [device?.id]);

  const loadHistory = async (hours = historyRange) => {
    try {
      const since = new Date(Date.now() - hours * 3600 * 1000).toISOString();
      const records = await base44.entities.DeviceMetricHistory.filter(
        { device_id: String(device.id) }, "recorded_at", 200
      );
      const filtered = records
        .filter(r => r.recorded_at >= since)
        .map(r => ({
          time: new Date(r.recorded_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
          cpu: r.cpu_percent,
          ram: r.ram_percent,
          cpu_temp: r.cpu_temp,
          gpu_temp: r.gpu_temp,
          gpu: r.gpu_percent,
        }));
      setHistory(filtered);
    } catch (_) {}
  };

  const loadMetrics = async () => {
    setLoading(true);
    try {
      // Pull from device info first (always available), then try RMM API
      const info = device.info || {};
      let m = {
        cpu_percent: info.CpuUsage ?? null,
        ram_percent: info.RamUsage ?? null,
        cpu_temp:    info.CpuTemp ?? info.cpu_temp ?? null,
        gpu_temp:    info.GpuTemp ?? info.gpu_temp ?? null,
        gpu_percent: info.GpuUsage ?? info.gpu_percent ?? null,
        disk_usages: info.Disks || [],
        network_in_kbps:  info.NetworkIn ?? null,
        network_out_kbps: info.NetworkOut ?? null,
        uptime_hours: info.UptimeHours ?? (info.Uptime ? Math.round(info.Uptime / 3600) : null),
        raw: info,
      };

      // Try to enrich from RMM monitoring endpoint
      try {
        const res = await base44.functions.invoke("netlockRMM", { action: "get_monitoring", nodeId: device.id });
        const mon = res.data?.monitoring || {};
        m = {
          ...m,
          cpu_percent: mon.cpu ?? mon.CpuUsage ?? m.cpu_percent,
          ram_percent: mon.ram ?? mon.RamUsage ?? m.ram_percent,
          cpu_temp:    mon.cpu_temp ?? mon.CpuTemp ?? m.cpu_temp,
          gpu_temp:    mon.gpu_temp ?? mon.GpuTemp ?? m.gpu_temp,
          gpu_percent: mon.gpu ?? mon.GpuUsage ?? m.gpu_percent,
          disk_usages: mon.disks ?? m.disk_usages,
          network_in_kbps:  mon.network_in ?? m.network_in_kbps,
          network_out_kbps: mon.network_out ?? m.network_out_kbps,
          raw: mon,
        };
      } catch (_) {}

      setMetrics(m);
      await saveSnapshot(m);
    } catch (_) {}
    setLoading(false);
  };

  const saveSnapshot = async (m) => {
    setSaving(true);
    try {
      await base44.entities.DeviceMetricHistory.create({
        device_id: String(device.id),
        device_name: device.device_name || `Device ${device.id}`,
        recorded_at: new Date().toISOString(),
        cpu_percent: m.cpu_percent,
        ram_percent: m.ram_percent,
        cpu_temp: m.cpu_temp,
        gpu_temp: m.gpu_temp,
        gpu_percent: m.gpu_percent,
        disk_usages: m.disk_usages,
        network_in_kbps: m.network_in_kbps,
        network_out_kbps: m.network_out_kbps,
        uptime_hours: m.uptime_hours,
        raw_data: m.raw,
      });
      await loadHistory();
    } catch (_) {}
    setSaving(false);
  };

  const handleRefresh = () => { loadMetrics(); };

  const changeRange = (h) => { setHistoryRange(h); loadHistory(h); };

  // Overall health: worst traffic light across key metrics
  const statuses = ["cpu_percent","ram_percent","cpu_temp","gpu_temp"].map(k => trafficLight(metrics?.[k], k));
  const overallStatus = statuses.includes("red") ? "red" : statuses.includes("amber") ? "amber" : statuses.every(s => s === "grey") ? "grey" : "green";
  const oc = TL_COLORS[overallStatus];

  const hasHistory = history.length > 1;
  const chartKeys = [
    { key: "cpu", label: "CPU %", color: LINE_COLORS[0] },
    { key: "ram", label: "RAM %", color: LINE_COLORS[1] },
    { key: "cpu_temp", label: "CPU Temp", color: LINE_COLORS[2] },
    { key: "gpu_temp", label: "GPU Temp", color: LINE_COLORS[3] },
  ].filter(k => history.some(h => h[k.key] != null));

  return (
    <div className="p-4 space-y-4">
      {/* Overall Health Banner */}
      <div className={`rounded-xl px-4 py-3 flex items-center gap-3 border ${
        overallStatus === "red" ? "bg-red-50 border-red-200 dark:bg-red-950/30 dark:border-red-800" :
        overallStatus === "amber" ? "bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800" :
        overallStatus === "green" ? "bg-green-50 border-green-200 dark:bg-green-950/30 dark:border-green-800" :
        "bg-muted border-border"
      }`}>
        <div className={`h-4 w-4 rounded-full shadow-[0_0_8px_3px] flex-shrink-0 ${oc.dot}`} />
        <div className="flex-1">
          <p className={`font-semibold text-sm ${oc.text}`}>
            {overallStatus === "red" ? "Critical Performance Issues Detected" :
             overallStatus === "amber" ? "Performance Warning" :
             overallStatus === "green" ? "All Systems Normal" : "Monitoring Data Unavailable"}
          </p>
          <p className="text-xs text-muted-foreground">{device.device_name} · {device.tenant_name}</p>
        </div>
        <Button size="sm" variant="outline" className="gap-2 flex-shrink-0" onClick={handleRefresh} disabled={loading}>
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
          {saving ? "Saving..." : "Refresh"}
        </Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          {/* Metric Gauges */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {metrics?.cpu_percent != null && (
              <MetricGauge label="CPU Usage" value={metrics.cpu_percent} metricKey="cpu_percent"
                icon={<Cpu className="h-4 w-4 text-blue-500" />} />
            )}
            {metrics?.ram_percent != null && (
              <MetricGauge label="Memory" value={metrics.ram_percent} metricKey="ram_percent"
                icon={<Activity className="h-4 w-4 text-purple-500" />} />
            )}
            {metrics?.cpu_temp != null && (
              <MetricGauge label="CPU Temp" value={metrics.cpu_temp} unit="°C" metricKey="cpu_temp"
                icon={<Thermometer className="h-4 w-4 text-orange-500" />} />
            )}
            {metrics?.gpu_temp != null && (
              <MetricGauge label="GPU Temp" value={metrics.gpu_temp} unit="°C" metricKey="gpu_temp"
                icon={<Thermometer className="h-4 w-4 text-red-500" />} />
            )}
            {metrics?.gpu_percent != null && (
              <MetricGauge label="GPU Usage" value={metrics.gpu_percent} metricKey="gpu_percent"
                icon={<Cpu className="h-4 w-4 text-pink-500" />} />
            )}
            {metrics?.uptime_hours != null && (
              <MetricGauge label="Uptime" value={metrics.uptime_hours} unit="hrs" metricKey="uptime"
                icon={<Clock className="h-4 w-4 text-green-500" />} />
            )}
            {metrics?.network_in_kbps != null && (
              <MetricGauge label="Net In" value={metrics.network_in_kbps} unit="Kbps" metricKey="network"
                icon={<Wifi className="h-4 w-4 text-cyan-500" />} />
            )}
            {metrics?.network_out_kbps != null && (
              <MetricGauge label="Net Out" value={metrics.network_out_kbps} unit="Kbps" metricKey="network"
                icon={<Wifi className="h-4 w-4 text-teal-500" />} />
            )}
          </div>

          {/* Disk Usage */}
          {metrics?.disk_usages?.length > 0 && (
            <div className="border border-border rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-muted-foreground" /> Disk Usage
              </h3>
              {metrics.disk_usages.map((disk, i) => {
                const pct = disk.UsedPercent ?? disk.used_percent ?? 0;
                const status = trafficLight(pct, "disk_percent");
                const c = TL_COLORS[status];
                return (
                  <div key={i}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium">{disk.Drive || disk.drive || disk.name || `Disk ${i+1}`}</span>
                      <span className={c.text}>{pct}% · {c.label}</span>
                    </div>
                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${c.bar}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* History Chart */}
          <div className="border border-border rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Activity className="h-4 w-4 text-muted-foreground" /> Performance History
              </h3>
              <div className="flex gap-1">
                {[1, 6, 24, 72].map(h => (
                  <button key={h} onClick={() => changeRange(h)}
                    className={`px-2 py-1 text-xs rounded-md transition-colors ${historyRange === h ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"}`}>
                    {h < 24 ? `${h}h` : `${h/24}d`}
                  </button>
                ))}
              </div>
            </div>
            {!hasHistory ? (
              <p className="text-sm text-muted-foreground text-center py-6">No history recorded yet. Data will be logged each time you refresh.</p>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={history}>
                  <XAxis dataKey="time" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 10 }} domain={[0, 100]} />
                  <Tooltip contentStyle={{ fontSize: 11, borderRadius: 8 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {chartKeys.map((k, i) => (
                    <Line key={k.key} type="monotone" dataKey={k.key} name={k.label}
                      stroke={k.color} dot={false} strokeWidth={2} />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            )}
            <p className="text-xs text-muted-foreground">{history.length} data point{history.length !== 1 ? "s" : ""} in last {historyRange < 24 ? `${historyRange}h` : `${historyRange/24}d`}</p>
          </div>
        </>
      )}
    </div>
  );
}
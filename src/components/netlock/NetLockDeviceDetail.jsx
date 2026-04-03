import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Monitor, X, Cpu, HardDrive, Network, Clock, ExternalLink, AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const NETLOCK_URL = "https://agent.clickitservice.co.uk";

export default function NetLockDeviceDetail({ device, onClose }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!device) return;
    loadDetail();
  }, [device?.id]);

  const loadDetail = async () => {
    setLoading(true);
    const res = await base44.functions.invoke("netlockMySQL", { action: "get_device_detail", device_id: device.id });
    setDetail(res.data);
    setLoading(false);
  };

  if (!device) return null;
  const isOnline = device.online === 1;
  const info = detail?.info || device.info || {};

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl"
        onClick={e => e.stopPropagation()}>
        
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border sticky top-0 bg-card">
          <div className="flex items-center gap-3">
            <div className={`h-3 w-3 rounded-full ${isOnline ? "bg-green-500" : "bg-slate-300"}`} />
            <Monitor className="h-5 w-5 text-muted-foreground" />
            <div>
              <h2 className="font-semibold">{device.device_name || `Device ${device.id}`}</h2>
              <p className="text-xs text-muted-foreground">{device.tenant_name} · {device.platform}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="gap-2"
              onClick={() => window.open(NETLOCK_URL, "_blank")}>
              <ExternalLink className="h-3 w-3" /> Open in NetLock
            </Button>
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="p-4 space-y-4">
            {/* System Info */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {info.OperatingSystem && (
                <InfoCard icon={<Monitor className="h-4 w-4 text-blue-500" />} label="OS" value={info.OperatingSystem} />
              )}
              {info.CpuUsage !== undefined && (
                <InfoCard icon={<Cpu className="h-4 w-4 text-orange-500" />} label="CPU Usage" value={`${info.CpuUsage}%`} 
                  badge={info.CpuUsage > 80 ? "high" : info.CpuUsage > 60 ? "medium" : "ok"} />
              )}
              {info.RamUsage !== undefined && (
                <InfoCard icon={<Cpu className="h-4 w-4 text-purple-500" />} label="RAM Usage" value={`${info.RamUsage}%`}
                  badge={info.RamUsage > 85 ? "high" : info.RamUsage > 70 ? "medium" : "ok"} />
              )}
              {info.IpAddresses?.length > 0 && (
                <InfoCard icon={<Network className="h-4 w-4 text-green-500" />} label="IP" value={info.IpAddresses[0]} />
              )}
              {device.agent_version && (
                <InfoCard icon={<Clock className="h-4 w-4 text-muted-foreground" />} label="Agent" value={`v${device.agent_version}`} />
              )}
              {device.location_name && device.location_name !== "-" && (
                <InfoCard icon={<Network className="h-4 w-4 text-muted-foreground" />} label="Location" value={device.location_name} />
              )}
            </div>

            {/* Disk Usage */}
            {info.Disks?.length > 0 && (
              <div className="border border-border rounded-lg p-3">
                <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
                  <HardDrive className="h-4 w-4 text-muted-foreground" /> Disks
                </h3>
                <div className="space-y-2">
                  {info.Disks.map((disk, i) => (
                    <div key={i}>
                      <div className="flex justify-between text-xs text-muted-foreground mb-1">
                        <span>{disk.Drive || disk.name}</span>
                        <span>{disk.UsedPercent || disk.usage || 0}% used</span>
                      </div>
                      <div className="h-2 bg-muted rounded-full overflow-hidden">
                        <div className={`h-full rounded-full transition-all ${
                          (disk.UsedPercent || 0) > 90 ? "bg-red-500" :
                          (disk.UsedPercent || 0) > 75 ? "bg-yellow-500" : "bg-green-500"
                        }`} style={{ width: `${disk.UsedPercent || 0}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Events */}
            {detail?.events?.length > 0 && (
              <div className="border border-border rounded-lg p-3">
                <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-500" /> Recent Events
                </h3>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {detail.events.slice(0, 20).map((ev, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs p-2 bg-muted/50 rounded">
                      <span className="text-muted-foreground whitespace-nowrap">
                        {ev.date ? new Date(ev.date).toLocaleString() : "—"}
                      </span>
                      <span className="text-foreground">{ev.message || ev.description || JSON.stringify(ev).slice(0, 80)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Remote Access */}
            <div className="border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/30 rounded-lg p-3">
              <h3 className="text-sm font-semibold mb-2 flex items-center gap-2 text-blue-700 dark:text-blue-400">
                <Monitor className="h-4 w-4" /> Remote Access
              </h3>
              <p className="text-xs text-muted-foreground mb-2">
                Open NetLock console to connect to this device via remote desktop or remote shell.
              </p>
              <Button className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"
                onClick={() => window.open(NETLOCK_URL, "_blank")}>
                <ExternalLink className="h-4 w-4" />
                Connect via NetLock Console
              </Button>
            </div>
          </div>
        )}
      </div>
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
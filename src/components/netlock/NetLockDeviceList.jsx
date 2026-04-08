import { useState, useEffect, useRef } from "react";
import { Monitor, Search, ExternalLink, Clock } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const NETLOCK_URL = (import.meta.env.VITE_NETLOCK_URL || "https://agent.clickitservice.co.uk").replace(/\/$/, "");

export default function NetLockDeviceList({ devices, clients, contracts, onSelectDevice, onPollDevice }) {
  const [search, setSearch] = useState("");
  const [filterTenant, setFilterTenant] = useState("all");
  const [devicePolls, setDevicePolls] = useState({}); // { deviceId: intervalSeconds }
  const timersRef = useRef({});

  // Load saved poll intervals
  useEffect(() => {
    base44.entities.AppSetting.filter({ category: "rmm_device_poll" }).then(settings => {
      const map = {};
      settings.forEach(s => { map[s.key] = parseInt(s.value) || 0; });
      setDevicePolls(map);
    }).catch(() => {});
  }, []);

  // Set up/tear down individual device timers
  useEffect(() => {
    // Clear all timers first
    Object.values(timersRef.current).forEach(clearInterval);
    timersRef.current = {};
    // Set new timers for each device with a non-zero interval
    Object.entries(devicePolls).forEach(([deviceKey, seconds]) => {
      if (seconds >= 30) {
        timersRef.current[deviceKey] = setInterval(() => onPollDevice && onPollDevice(deviceKey), seconds * 1000);
      }
    });
    return () => Object.values(timersRef.current).forEach(clearInterval);
  }, [devicePolls]);

  const savePollForDevice = async (deviceId, seconds) => {
    const key = `device_poll_${deviceId}`;
    const v = parseInt(seconds) || 0;
    setDevicePolls(prev => ({ ...prev, [key]: v }));
    try {
      const existing = await base44.entities.AppSetting.filter({ key });
      if (existing[0]) await base44.entities.AppSetting.update(existing[0].id, { value: String(v) });
      else await base44.entities.AppSetting.create({ key, value: String(v), category: "rmm_device_poll" });
    } catch (_) {}
  };

  // Build client map from netlock_tenant_id
  const clientMap = {};
  for (const c of clients) {
    if (c.netlock_tenant_id) clientMap[c.netlock_tenant_id] = c;
  }

  // Build contract map from client_id
  const contractMap = {};
  for (const c of contracts) {
    if (c.client_id) contractMap[c.client_id] = c;
  }

  const tenants = [...new Set(devices.map(d => d.tenant_name).filter(Boolean))];

  const filtered = devices.filter(d => {
    const matchSearch = !search || 
      (d.device_name || "").toLowerCase().includes(search.toLowerCase()) ||
      (d.tenant_name || "").toLowerCase().includes(search.toLowerCase()) ||
      (d.group_name || "").toLowerCase().includes(search.toLowerCase());
    const matchTenant = filterTenant === "all" || d.tenant_name === filterTenant;
    return matchSearch && matchTenant;
  });

  return (
    <div className="space-y-3">
      <div className="flex gap-2 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search devices..." className="pl-8" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="border border-input bg-background text-sm rounded-md px-3 py-2"
          value={filterTenant} onChange={e => setFilterTenant(e.target.value)}>
          <option value="all">All Tenants</option>
          {tenants.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <Monitor className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm">No devices found. Devices will appear here once agents connect to NetLock.</p>
        </div>
      ) : (
        <div className="space-y-1">
          {filtered.map(device => {
            const client = clientMap[String(device.tenant_id)];
            const contract = client ? contractMap[client.id] : null;
            const info = device.info || {};
            const isOnline = device.online === 1;

            return (
              <div key={device.id}
                className="flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-muted/50 cursor-pointer transition-colors"
                onClick={() => onSelectDevice(device)}>
                <div className={`h-2 w-2 rounded-full flex-shrink-0 ${isOnline ? "bg-green-500" : "bg-slate-300"}`} />
                <Monitor className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm truncate">{device.device_name || `Device ${device.id}`}</span>
                    {device.platform && <Badge variant="outline" className="text-xs">{device.platform}</Badge>}
                    {isOnline ? (
                      <Badge className="text-xs bg-green-100 text-green-700 border-green-200">Online</Badge>
                    ) : (
                      <Badge variant="outline" className="text-xs text-muted-foreground">Offline</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-0.5 text-xs text-muted-foreground">
                    <span>{device.tenant_name || "—"}</span>
                    {device.group_name && device.group_name !== "-" && <span>· {device.group_name}</span>}
                    {device.location_name && device.location_name !== "-" && <span>· {device.location_name}</span>}
                    {contract && <span className="text-blue-600">· {contract.title}</span>}
                  </div>
                </div>
                <div className="text-xs text-muted-foreground text-right hidden sm:block">
                  {info.CpuUsage !== undefined && <div>CPU: {info.CpuUsage}%</div>}
                  {info.RamUsage !== undefined && <div>RAM: {info.RamUsage}%</div>}
                </div>
                <div className="flex items-center gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                  <Clock className="h-3 w-3 text-muted-foreground" />
                  <select
                    value={devicePolls[`device_poll_${device.id}`] || 0}
                    onChange={e => savePollForDevice(device.id, e.target.value)}
                    className="text-xs border border-input bg-background rounded px-1 py-0.5 text-muted-foreground"
                    title="Auto-poll interval for this device"
                  >
                    <option value={0}>Off</option>
                    <option value={30}>30s</option>
                    <option value={60}>1m</option>
                    <option value={120}>2m</option>
                    <option value={300}>5m</option>
                    <option value={600}>10m</option>
                  </select>
                </div>
                <button className="text-muted-foreground hover:text-foreground flex-shrink-0"
                  onClick={e => { e.stopPropagation(); window.open(NETLOCK_URL, "_blank"); }}>
                  <ExternalLink className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Server, Search, Link, Unlink, CheckCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

// Tries to auto-match a device to an asset based on name, serial, IP
function findBestMatch(devices, asset) {
  if (!asset) return null;
  const name = (asset.name || "").toLowerCase();
  const serial = (asset.serial_number || "").toLowerCase();
  const ip = (asset.ip_address || "").toLowerCase();

  return devices.find(d => {
    const dName = (d.device_name || "").toLowerCase();
    const dIp = (d.info?.IpAddresses?.[0] || "").toLowerCase();
    const dSerial = (d.hwid || "").toLowerCase();
    if (serial && dSerial && serial === dSerial) return true;
    if (ip && dIp && ip === dIp) return true;
    if (name && dName && (name === dName || dName.includes(name) || name.includes(dName))) return true;
    return false;
  });
}

export default function RMMDevicePicker({ value, onChange, asset, clientNetlockTenantId }) {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [autoSuggestion, setAutoSuggestion] = useState(null);

  useEffect(() => {
    base44.functions.invoke("netlockMySQL", { action: "get_devices" }).then(res => {
      const devs = res.data?.devices || [];
      setDevices(devs);
      setLoading(false);
      // Auto-suggest if no value set
      if (!value && asset) {
        const match = findBestMatch(devs, asset);
        if (match) setAutoSuggestion(match);
      }
    });
  }, []);

  const selectedDevice = devices.find(d => `nl_${d.id}` === value);

  const filteredDevices = devices.filter(d => {
    const q = search.toLowerCase();
    const matchSearch = !q || (d.device_name || "").toLowerCase().includes(q) || (d.tenant_name || "").toLowerCase().includes(q);
    const matchTenant = !clientNetlockTenantId || String(d.tenant_id) === String(clientNetlockTenantId);
    return matchSearch && matchTenant;
  });

  const applyDevice = (device) => {
    onChange(`nl_${device.id}`);
    setExpanded(false);
    setAutoSuggestion(null);
    setSearch("");
  };

  const unlink = () => { onChange(""); setAutoSuggestion(null); };

  if (loading) return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="h-3 w-3 animate-spin" /> Loading RMM devices...
    </div>
  );

  return (
    <div className="space-y-2">
      {/* Auto suggestion banner */}
      {autoSuggestion && !value && (
        <div className="flex items-center justify-between gap-2 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg px-3 py-2 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle className="h-3.5 w-3.5 text-blue-500 flex-shrink-0" />
            <span className="text-blue-700 dark:text-blue-300">
              Auto-match: <strong>{autoSuggestion.device_name}</strong> ({autoSuggestion.tenant_name})
            </span>
          </div>
          <div className="flex gap-1">
            <Button size="sm" className="h-6 text-xs px-2 bg-blue-600 hover:bg-blue-700 text-white"
              onClick={() => applyDevice(autoSuggestion)}>
              Link
            </Button>
            <Button size="sm" variant="ghost" className="h-6 text-xs px-2"
              onClick={() => setAutoSuggestion(null)}>
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {/* Current linked device */}
      {selectedDevice ? (
        <div className="flex items-center justify-between gap-2 border border-border rounded-lg px-3 py-2">
          <div className="flex items-center gap-2">
            <div className={`h-2 w-2 rounded-full ${selectedDevice.online === 1 ? "bg-green-500" : "bg-slate-300"}`} />
            <Server className="h-3.5 w-3.5 text-muted-foreground" />
            <div>
              <p className="text-sm font-medium">{selectedDevice.device_name}</p>
              <p className="text-xs text-muted-foreground">{selectedDevice.tenant_name} · {selectedDevice.platform}</p>
            </div>
          </div>
          <div className="flex gap-1">
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setExpanded(!expanded)}>
              <Link className="h-3 w-3" /> Change
            </Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs gap-1 text-red-500 hover:text-red-600" onClick={unlink}>
              <Unlink className="h-3 w-3" />
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="gap-2 text-xs" onClick={() => setExpanded(!expanded)}>
            <Server className="h-3 w-3" /> {expanded ? "Close" : "Link RMM Device"}
          </Button>
        </div>
      )}

      {/* Picker dropdown */}
      {expanded && (
        <div className="border border-border rounded-lg bg-card shadow-sm overflow-hidden">
          <div className="p-2 border-b border-border">
            <div className="relative">
              <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
              <input
                autoFocus
                placeholder="Search devices..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-7 pr-3 py-1.5 text-xs bg-muted rounded border-0 outline-none"
              />
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto">
            {filteredDevices.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4">No devices found</p>
            ) : (
              filteredDevices.map(d => (
                <button key={d.id}
                  className="w-full flex items-center gap-2 px-3 py-2 hover:bg-muted/50 text-left transition-colors"
                  onClick={() => applyDevice(d)}>
                  <div className={`h-2 w-2 rounded-full flex-shrink-0 ${d.online === 1 ? "bg-green-500" : "bg-slate-300"}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium truncate">{d.device_name}</p>
                    <p className="text-xs text-muted-foreground truncate">{d.tenant_name} · {d.platform}</p>
                  </div>
                  {`nl_${d.id}` === value && <CheckCircle className="h-3.5 w-3.5 text-blue-500 flex-shrink-0" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
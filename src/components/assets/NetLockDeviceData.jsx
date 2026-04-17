import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import {
  Cpu, HardDrive, Shield, Package, Activity, RefreshCw, Loader2,
  Wifi, Server, CheckCircle2, XCircle, AlertTriangle, Clock, User,
  Monitor, Thermometer, ChevronDown, ChevronRight
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function InfoRow({ label, value, mono }) {
  if (!value && value !== 0) return null;
  return (
    <div className="flex justify-between items-start gap-3 py-1.5 border-b border-slate-700 last:border-0">
      <span className="text-xs text-slate-300 font-medium flex-shrink-0">{label}</span>
      <span className={`text-xs text-slate-100 text-right font-semibold ${mono ? "font-mono" : ""}`}>{String(value)}</span>
    </div>
  );
}

function UsageBar({ label, value, warn = 70, danger = 90 }) {
  const pct = Math.min(100, Math.max(0, Number(value) || 0));
  const color = pct >= danger ? "bg-red-600" : pct >= warn ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="mb-3">
      <div className="flex justify-between text-xs mb-1">
        <span className="text-slate-300 font-medium">{label}</span>
        <span className={`font-bold ${pct >= danger ? "text-red-400" : pct >= warn ? "text-amber-400" : "text-emerald-300"}`}>{pct}%</span>
      </div>
      <div className="h-2.5 bg-slate-600 rounded-full overflow-hidden border border-slate-500">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function CollapsibleList({ title, items, renderItem, emptyText }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const filtered = search ? items.filter(i => JSON.stringify(i).toLowerCase().includes(search.toLowerCase())) : items;
  return (
    <div className="border border-slate-600 rounded-lg overflow-hidden mb-3">
      <button onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-3 py-2.5 bg-slate-700 hover:bg-slate-600 text-sm font-semibold text-slate-50">
        <span>{title} <span className="text-slate-300 font-normal text-xs">({items.length})</span></span>
        {open ? <ChevronDown className="h-4 w-4 text-slate-300" /> : <ChevronRight className="h-4 w-4 text-slate-300" />}
      </button>
      {open && (
        <div className="bg-slate-800/50">
          {items.length > 5 && (
            <div className="px-3 py-2 border-b border-slate-600">
              <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Filter..." className="h-7 text-xs bg-slate-900 border-slate-500 text-slate-100" />
            </div>
          )}
          <div className="max-h-64 overflow-y-auto">
            {filtered.length === 0 ? (
              <p className="text-xs text-slate-400 p-3">{emptyText || "None"}</p>
            ) : (
              filtered.map((item, i) => <div key={i} className="px-3 py-2.5 border-b border-slate-700 last:border-0 hover:bg-slate-700/50 transition-colors">{renderItem(item)}</div>)
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function NetLockDeviceData({ nodeId, initialTab = "hardware", hideSubTabs = false }) {
  const [device, setDevice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => { setActiveTab(initialTab); }, [initialTab]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await base44.functions.invoke("netlockPolicies", { action: "get_device_detail", nodeId });
      setDevice(res.data?.device || null);
      if (!res.data?.device) setError("Device not found");
    } catch (e) {
      setError(e.message);
    }
    setLoading(false);
  };

  useEffect(() => { if (nodeId) load(); }, [nodeId]);

  if (!nodeId) return <div className="p-4 text-center text-slate-500 text-sm">No RMM device linked. Link a device on the RMM & Services tab.</div>;

  if (loading) return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="h-6 w-6 animate-spin text-blue-400" />
    </div>
  );

  if (error) return (
    <div className="p-4 flex items-center gap-2 text-amber-400 text-sm">
      <AlertTriangle className="h-4 w-4" />
      {error}
    </div>
  );

  const d = device;
  const TABS = [
    { key: "hardware", label: "Hardware", icon: Cpu },
    { key: "storage", label: "Storage", icon: HardDrive },
    { key: "security", label: "Security", icon: Shield },
    { key: "software", label: "Software", icon: Package },
    { key: "status", label: "Status", icon: Activity },
  ];

  // Parse disk array
  const disks = Array.isArray(d.disks) ? d.disks : (d.disks ? Object.values(d.disks) : []);
  // Parse apps
  const apps = Array.isArray(d.applications_installed) ? d.applications_installed
    : (d.applications_installed ? Object.values(d.applications_installed) : []);
  // Parse services
  const services = Array.isArray(d.applications_services) ? d.applications_services
    : (d.applications_services ? Object.values(d.applications_services) : []);
  // Parse AV products
  const avProducts = Array.isArray(d.antivirus_products) ? d.antivirus_products
    : (d.antivirus_products ? Object.values(d.antivirus_products) : []);
  // Parse network adapters
  const adapters = Array.isArray(d.network_adapters) ? d.network_adapters
    : (d.network_adapters ? Object.values(d.network_adapters) : []);
  // Parse processes
  const processes = Array.isArray(d.processes) ? d.processes
    : (d.processes ? Object.values(d.processes) : []);

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 pt-3 pb-0">
         <p className="text-xs text-slate-300 font-medium">
           {d.device_name} · {d.operating_system || d.platform} · Last seen: {d.last_access ? new Date(d.last_access).toLocaleString("en-GB") : "—"}
         </p>
         <Button size="sm" variant="ghost" className="h-6 text-xs gap-1 text-slate-300 hover:text-slate-100" onClick={load}>
           <RefreshCw className="h-3 w-3" /> Refresh
         </Button>
       </div>

      {/* Sub tabs — hidden when parent controls tab selection */}
      <div className={`flex gap-0 px-2 border-b border-slate-600 mt-2 flex-shrink-0 overflow-x-auto ${hideSubTabs ? "hidden" : ""}`}>
         {TABS.map(({ key, label, icon: Icon }) => (
           <button key={key} onClick={() => setActiveTab(key)}
             className={`flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap border-b-2 font-medium transition-colors ${activeTab === key ? "border-cyan-500 text-cyan-300" : "border-transparent text-slate-300 hover:text-slate-100"}`}>
             <Icon className="h-3.5 w-3.5" />{label}
           </button>
         ))}
       </div>

      <div className="flex-1 overflow-y-auto p-4">

        {/* HARDWARE */}
        {activeTab === "hardware" && (
          <div className="space-y-4">
            <UsageBar label="CPU Usage" value={d.cpu_usage} />
            <UsageBar label="RAM Usage" value={d.ram_usage} />

            <div className="bg-slate-700 border border-slate-600 rounded-lg p-3">
              <p className="text-xs font-bold text-blue-300 mb-3 uppercase tracking-wider">Processor</p>
              <InfoRow label="CPU" value={d.cpu} />
              <InfoRow label="Architecture" value={d.architecture} />
              <InfoRow label="Mainboard" value={d.mainboard} />
            </div>

            <div className="bg-slate-700 border border-slate-600 rounded-lg p-3">
              <p className="text-xs font-bold text-purple-300 mb-3 uppercase tracking-wider">Memory & GPU</p>
              <InfoRow label="RAM" value={d.ram} />
              <InfoRow label="GPU" value={d.gpu} />
              <InfoRow label="TPM" value={d.tpm} />
            </div>

            <div className="bg-slate-700 border border-slate-600 rounded-lg p-3">
              <p className="text-xs font-bold text-cyan-300 mb-3 uppercase tracking-wider">Network</p>
              <InfoRow label="Internal IP" value={d.ip_address_internal} mono />
              <InfoRow label="External IP" value={d.ip_address_external} mono />
              <InfoRow label="Domain" value={d.domain} />
              <InfoRow label="Timezone" value={d.timezone} />
            </div>

            {adapters.length > 0 && (
              <CollapsibleList title="Network Adapters" items={adapters}
                renderItem={a => (
                  <div>
                    <p className="text-xs text-white font-medium">{a.Name || a.name || "Adapter"}</p>
                    <p className="text-xs text-slate-400">{a.IPAddress || a.ip_address || ""} {a.MACAddress || a.mac || ""}</p>
                  </div>
                )} />
            )}
          </div>
        )}

        {/* STORAGE */}
        {activeTab === "storage" && (
          <div className="space-y-3">
            {disks.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-8">No disk data available</p>
            ) : disks.map((disk, i) => {
              const total = disk.Size || disk.size || disk.Total || 0;
              const free = disk.FreeSpace || disk.free_space || disk.Free || 0;
              const used = total - free;
              const pct = total > 0 ? Math.round((used / total) * 100) : 0;
              const toGB = b => b > 0 ? (b / 1073741824).toFixed(1) + " GB" : "—";
              return (
                <div key={i} className="bg-slate-700 border border-slate-600 rounded-lg p-3">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <HardDrive className="h-4 w-4 text-cyan-400" />
                        <span className="text-sm font-semibold text-slate-100">{disk.Caption || disk.caption || disk.Drive || disk.drive || `Disk ${i + 1}`}</span>
                      </div>
                      <span className="text-xs text-slate-300 font-medium">{disk.FileSystem || disk.file_system || ""}</span>
                    </div>
                    <UsageBar label={`${toGB(used)} used of ${toGB(total)}`} value={pct} />
                    <InfoRow label="Model" value={disk.Model || disk.model} />
                    <InfoRow label="Serial" value={disk.SerialNumber || disk.serial_number} mono />
                    <InfoRow label="Type" value={disk.DriveType || disk.MediaType || disk.drive_type} />
                  </div>
              );
            })}
          </div>
        )}

        {/* SECURITY */}
        {activeTab === "security" && (
          <div className="space-y-4">
            <div className="bg-slate-700 border border-slate-600 rounded-lg p-3">
              <p className="text-xs font-bold text-emerald-300 mb-3 uppercase tracking-wider">Protection Status</p>
              <div className="flex items-center gap-2 py-1.5 border-b border-slate-600">
                <span className="text-xs text-slate-300 flex-1 font-medium">Antivirus</span>
                <span className="text-xs text-slate-100 font-semibold">{d.antivirus_solution || "Unknown"}</span>
                {d.antivirus_solution
                  ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  : <XCircle className="h-3.5 w-3.5 text-red-400" />}
              </div>
              <div className="flex items-center gap-2 py-1.5">
                <span className="text-xs text-slate-300 flex-1 font-medium">Firewall</span>
                <span className="text-xs text-slate-100 font-semibold">{d.firewall_status || "Unknown"}</span>
                {(d.firewall_status || "").toLowerCase().includes("enabled") || (d.firewall_status || "").toLowerCase() === "on"
                  ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  : <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />}
              </div>
            </div>

            {avProducts.length > 0 && (
              <CollapsibleList title="AV Products" items={avProducts}
                renderItem={av => (
                  <div>
                    <p className="text-xs text-white font-medium">{av.displayName || av.name || JSON.stringify(av)}</p>
                    <p className="text-xs text-slate-400">{av.productState || av.state || ""}</p>
                  </div>
                )} />
            )}

            <div className="bg-slate-700 border border-slate-600 rounded-lg p-3">
              <p className="text-xs font-bold text-amber-300 mb-3 uppercase tracking-wider">Patch Status</p>
              <div className="flex items-center gap-2 py-1.5 border-b border-slate-600">
                <span className="text-xs text-slate-300 flex-1 font-medium">Updates Pending</span>
                {d.update_pending
                  ? <span className="flex items-center gap-1 text-xs text-amber-400 font-semibold"><AlertTriangle className="h-3.5 w-3.5" /> Yes</span>
                  : <span className="flex items-center gap-1 text-xs text-emerald-400 font-semibold"><CheckCircle2 className="h-3.5 w-3.5" /> Up to date</span>}
              </div>
              <InfoRow label="Last Update Started" value={d.update_started ? new Date(d.update_started).toLocaleString("en-GB") : null} />
              <InfoRow label="Agent Version" value={d.agent_version} mono />
            </div>

            <div className="bg-slate-700 border border-slate-600 rounded-lg p-3">
              <p className="text-xs font-bold text-indigo-300 mb-3 uppercase tracking-wider">Device Trust</p>
              <InfoRow label="Authorized" value={d.authorized ? "Yes" : "No"} />
              <InfoRow label="Blacklisted" value={d.blacklisted ? "Yes" : "No"} />
              <InfoRow label="Synced" value={d.synced ? "Yes" : "No"} />
            </div>
          </div>
        )}

        {/* SOFTWARE */}
        {activeTab === "software" && (
          <div className="space-y-3">
            <CollapsibleList title="Installed Applications" items={apps}
              renderItem={app => (
                <div>
                  <p className="text-xs text-white font-medium">{app.Name || app.name || app.DisplayName || "Unknown"}</p>
                  <p className="text-xs text-slate-400">{app.Version || app.version || ""} {app.Publisher || app.publisher ? `· ${app.Publisher || app.publisher}` : ""}</p>
                </div>
              )} emptyText="No installed applications data" />

            <CollapsibleList title="Running Services" items={services}
              renderItem={svc => {
                const running = (svc.Status || svc.status || svc.State || svc.state || "").toLowerCase();
                const isRunning = running === "running" || running === "active";
                return (
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs text-white font-medium">{svc.Name || svc.name || svc.DisplayName || "Unknown"}</p>
                      <p className="text-xs text-slate-400">{svc.DisplayName || svc.display_name || ""}</p>
                    </div>
                    <span className={`text-xs px-1.5 py-0.5 rounded flex-shrink-0 ${isRunning ? "bg-green-900/40 text-green-400" : "bg-slate-700 text-slate-400"}`}>
                      {svc.Status || svc.status || svc.State || svc.state || "—"}
                    </span>
                  </div>
                );
              }} emptyText="No services data" />

            <CollapsibleList title="Running Processes" items={processes}
              renderItem={proc => (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-white">{proc.Name || proc.name || proc.ProcessName || "Unknown"}</p>
                  <span className="text-xs text-slate-400">{proc.CPU || proc.cpu ? `CPU: ${proc.CPU || proc.cpu}%` : ""} {proc.Memory || proc.memory ? `RAM: ${((proc.Memory || proc.memory) / 1048576).toFixed(0)} MB` : ""}</span>
                </div>
              )} emptyText="No process data" />

            <CollapsibleList title="Startup Items" items={Array.isArray(d.applications_logon) ? d.applications_logon : (d.applications_logon ? Object.values(d.applications_logon) : [])}
              renderItem={item => (
                <div>
                  <p className="text-xs text-white">{item.Name || item.name || item.Command || JSON.stringify(item)}</p>
                </div>
              )} emptyText="No startup data" />

            <CollapsibleList title="Scheduled Tasks" items={Array.isArray(d.applications_scheduled_tasks) ? d.applications_scheduled_tasks : (d.applications_scheduled_tasks ? Object.values(d.applications_scheduled_tasks) : [])}
              renderItem={task => (
                <div>
                  <p className="text-xs text-white">{task.TaskName || task.name || task.Name || JSON.stringify(task)}</p>
                  <p className="text-xs text-slate-400">{task.Status || task.state || ""}</p>
                </div>
              )} emptyText="No scheduled tasks" />
          </div>
        )}

        {/* STATUS */}
        {activeTab === "status" && (
          <div className="space-y-4">
            <div className="bg-slate-700 border border-slate-600 rounded-lg p-3">
              <p className="text-xs font-bold text-blue-300 mb-3 uppercase tracking-wider">Device Info</p>
              <InfoRow label="Device Name" value={d.device_name} />
              <InfoRow label="Platform" value={d.platform} />
              <InfoRow label="OS" value={d.operating_system} />
              <InfoRow label="Architecture" value={d.architecture} />
              <InfoRow label="Domain" value={d.domain} />
              <InfoRow label="Timezone" value={d.timezone} />
              <InfoRow label="Tenant" value={d.tenant_name} />
              <InfoRow label="Location" value={d.location_name} />
              <InfoRow label="Group" value={d.group_name} />
            </div>

            <div className="bg-slate-700 border border-slate-600 rounded-lg p-3">
              <p className="text-xs font-bold text-violet-300 mb-3 uppercase tracking-wider">Activity</p>
              <InfoRow label="Last Seen" value={d.last_access ? new Date(d.last_access).toLocaleString("en-GB") : "—"} />
              <InfoRow label="Last Boot" value={d.last_boot} />
              <InfoRow label="Active User" value={d.last_active_user} />
              <InfoRow label="Uptime Monitoring" value={d.uptime_monitoring_enabled ? "Enabled" : "Disabled"} />
              <InfoRow label="Agent Version" value={d.agent_version} mono />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className={`p-3 rounded-lg border font-semibold text-center ${d.authorized ? "bg-emerald-900/30 border-emerald-600" : "bg-red-900/30 border-red-600"}`}>
                {d.authorized ? <CheckCircle2 className="h-5 w-5 mx-auto mb-1 text-emerald-400" /> : <XCircle className="h-5 w-5 mx-auto mb-1 text-red-400" />}
                <p className="text-xs text-slate-100">Authorized</p>
              </div>
              <div className={`p-3 rounded-lg border font-semibold text-center ${!d.blacklisted ? "bg-emerald-900/30 border-emerald-600" : "bg-red-900/30 border-red-600"}`}>
                {!d.blacklisted ? <CheckCircle2 className="h-5 w-5 mx-auto mb-1 text-emerald-400" /> : <XCircle className="h-5 w-5 mx-auto mb-1 text-red-400" />}
                <p className="text-xs text-slate-100">Not Blacklisted</p>
              </div>
              <div className={`p-3 rounded-lg border font-semibold text-center ${!d.update_pending ? "bg-emerald-900/30 border-emerald-600" : "bg-amber-900/30 border-amber-600"}`}>
                {!d.update_pending ? <CheckCircle2 className="h-5 w-5 mx-auto mb-1 text-emerald-400" /> : <AlertTriangle className="h-5 w-5 mx-auto mb-1 text-amber-400" />}
                <p className="text-xs text-slate-100">Patches</p>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
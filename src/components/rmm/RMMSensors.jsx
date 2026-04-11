import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Activity, Plus, Pencil, Trash2, RefreshCw, Search, X, Save, Loader2,
  AlertTriangle, CheckCircle2, XCircle, Cpu, HardDrive, Thermometer,
  Wifi, Battery, ToggleRight, ToggleLeft, Bell, Eye
} from "lucide-react";

const SENSOR_TYPES = [
  { value: "cpu", label: "CPU Usage", icon: Cpu, unit: "%" },
  { value: "ram", label: "RAM Usage", icon: Activity, unit: "%" },
  { value: "disk", label: "Disk Usage", icon: HardDrive, unit: "%" },
  { value: "disk_io", label: "Disk I/O", icon: HardDrive, unit: "MB/s" },
  { value: "network_in", label: "Network In", icon: Wifi, unit: "Mbps" },
  { value: "network_out", label: "Network Out", icon: Wifi, unit: "Mbps" },
  { value: "temperature", label: "Temperature", icon: Thermometer, unit: "°C" },
  { value: "ping", label: "Ping Latency", icon: Wifi, unit: "ms" },
  { value: "service", label: "Service Monitor", icon: Activity, unit: "" },
  { value: "process", label: "Process Monitor", icon: Cpu, unit: "" },
  { value: "event_log", label: "Event Log", icon: Eye, unit: "" },
  { value: "battery", label: "Battery Level", icon: Battery, unit: "%" },
  { value: "custom_snmp", label: "Custom SNMP", icon: Activity, unit: "" },
];

const ALERT_ACTIONS = ["Log Only", "Email Alert", "Create Ticket", "Run Script", "Restart Service", "Restart Device"];

const DEFAULT_SENSOR = {
  name: "",
  sensor_type: "cpu",
  enabled: true,
  description: "",
  // Thresholds
  warning_threshold: 80,
  critical_threshold: 95,
  threshold_duration: 5,
  // Service/Process specific
  service_name: "",
  process_name: "",
  event_source: "",
  event_id: "",
  // SNMP
  snmp_oid: "",
  snmp_community: "public",
  // Alert config
  alert_on_warning: true,
  alert_on_critical: true,
  alert_action: "Log Only",
  alert_script_id: "",
  alert_email: "",
  // Targets
  target_type: "all",
  target_nodes: [],
  target_groups: [],
  // Polling
  poll_interval: 60,
};

function SensorModal({ sensor, devices, groups, scripts, onSave, onClose }) {
  const [form, setForm] = useState(sensor || DEFAULT_SENSOR);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("general");
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    const action = form.id ? "update_sensor" : "create_sensor";
    await base44.functions.invoke("netlockJobs", { action, sensorId: form.id, data: form });
    setSaving(false);
    onSave();
  };

  const selectedType = SENSOR_TYPES.find(t => t.value === form.sensor_type);
  const TABS = [["general", "General"], ["thresholds", "Thresholds"], ["alerts", "Alerts"], ["targets", "Targets"]];

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="font-semibold flex items-center gap-2">
            <Activity className="h-4 w-4 text-green-500" />
            {form.id ? "Edit Sensor" : "New Sensor"}
          </h2>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex border-b border-border px-2 flex-shrink-0">
          {TABS.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${tab === k ? "border-green-500 text-green-500" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {l}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === "general" && (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Sensor Name *</label>
                <Input value={form.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Server CPU Monitor" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-2 block">Sensor Type</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {SENSOR_TYPES.map(t => {
                    const Icon = t.icon;
                    return (
                      <button key={t.value} onClick={() => set("sensor_type", t.value)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs text-left transition-colors ${form.sensor_type === t.value ? "border-green-500 bg-green-500/10 text-green-600 dark:text-green-400" : "border-border hover:bg-muted"}`}>
                        <Icon className="h-3.5 w-3.5 flex-shrink-0" /> {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {form.sensor_type === "service" && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Service Name</label>
                  <Input value={form.service_name} onChange={e => set("service_name", e.target.value)} placeholder="e.g. wuauserv, spooler" />
                </div>
              )}
              {form.sensor_type === "process" && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Process Name</label>
                  <Input value={form.process_name} onChange={e => set("process_name", e.target.value)} placeholder="e.g. notepad.exe" />
                </div>
              )}
              {form.sensor_type === "event_log" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Event Source</label>
                    <Input value={form.event_source} onChange={e => set("event_source", e.target.value)} placeholder="Application, System" />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Event ID</label>
                    <Input value={form.event_id} onChange={e => set("event_id", e.target.value)} placeholder="e.g. 1001" />
                  </div>
                </div>
              )}
              {form.sensor_type === "custom_snmp" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">SNMP OID</label>
                    <Input value={form.snmp_oid} onChange={e => set("snmp_oid", e.target.value)} placeholder="1.3.6.1.2.1.1.1.0" />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Community</label>
                    <Input value={form.snmp_community} onChange={e => set("snmp_community", e.target.value)} />
                  </div>
                </div>
              )}
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Description</label>
                <textarea value={form.description} onChange={e => set("description", e.target.value)}
                  rows={2} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Poll Interval (seconds)</label>
                  <Input type="number" min={10} value={form.poll_interval} onChange={e => set("poll_interval", Number(e.target.value))} />
                </div>
                <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                  <input type="checkbox" id="sensor-enabled" checked={form.enabled} onChange={e => set("enabled", e.target.checked)} />
                  <label htmlFor="sensor-enabled" className="text-sm">Enabled</label>
                </div>
              </div>
            </>
          )}

          {tab === "thresholds" && (
            <div className="space-y-4">
              {["service", "process", "event_log"].includes(form.sensor_type) ? (
                <p className="text-xs text-muted-foreground p-3 bg-muted rounded-lg">This sensor type monitors presence/absence rather than numeric thresholds. Alerts will fire when the service/process is not found, or the event is detected.</p>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground">
                    Values above these thresholds for longer than the duration will trigger alerts.
                    {selectedType?.unit && ` (Unit: ${selectedType.unit})`}
                  </p>
                  {[
                    ["warning_threshold", "Warning Threshold", "text-yellow-500"],
                    ["critical_threshold", "Critical Threshold", "text-red-500"],
                  ].map(([key, label, color]) => (
                    <div key={key}>
                      <div className="flex items-center justify-between mb-1">
                        <label className={`text-xs font-medium ${color}`}>{label}</label>
                        <span className="text-xs text-foreground font-mono">{form[key]}{selectedType?.unit}</span>
                      </div>
                      <input type="range" min={0} max={form.sensor_type === "ping" ? 5000 : 100}
                        value={form[key]} onChange={e => set(key, Number(e.target.value))} className="w-full" />
                    </div>
                  ))}
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Alert after threshold exceeded for (minutes)</label>
                    <Input type="number" min={1} value={form.threshold_duration} onChange={e => set("threshold_duration", Number(e.target.value))} />
                  </div>
                </>
              )}
            </div>
          )}

          {tab === "alerts" && (
            <div className="space-y-3">
              {[
                ["alert_on_warning", "Alert on Warning"],
                ["alert_on_critical", "Alert on Critical"],
              ].map(([key, label]) => (
                <div key={key} className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                  <input type="checkbox" id={key} checked={form[key]} onChange={e => set(key, e.target.checked)} />
                  <label htmlFor={key} className="text-sm">{label}</label>
                </div>
              ))}
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Alert Action</label>
                <select value={form.alert_action} onChange={e => set("alert_action", e.target.value)}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {ALERT_ACTIONS.map(a => <option key={a}>{a}</option>)}
                </select>
              </div>
              {form.alert_action === "Run Script" && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Script to Run</label>
                  <select value={form.alert_script_id} onChange={e => set("alert_script_id", e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                    <option value="">-- Select Script --</option>
                    {scripts.map(s => <option key={s.id || s._id} value={s.id || s._id}>{s.name}</option>)}
                  </select>
                </div>
              )}
              {form.alert_action === "Email Alert" && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Email Recipients</label>
                  <Input value={form.alert_email} onChange={e => set("alert_email", e.target.value)} placeholder="admin@company.com" />
                </div>
              )}
            </div>
          )}

          {tab === "targets" && (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Monitor</label>
                <select value={form.target_type} onChange={e => set("target_type", e.target.value)}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="all">All Devices</option>
                  <option value="groups">Specific Groups</option>
                  <option value="nodes">Specific Devices</option>
                </select>
              </div>
              {form.target_type === "groups" && groups.length > 0 && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Groups</label>
                  <div className="space-y-1 max-h-40 overflow-y-auto border border-border rounded-lg p-2">
                    {groups.map(g => (
                      <label key={g.id || g._id} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input type="checkbox"
                          checked={(form.target_groups || []).includes(g.id || g._id)}
                          onChange={e => {
                            const id = g.id || g._id;
                            set("target_groups", e.target.checked ? [...(form.target_groups || []), id] : (form.target_groups || []).filter(x => x !== id));
                          }} />
                        {g.name || g.meshname}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {form.target_type === "nodes" && devices.length > 0 && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Devices</label>
                  <div className="space-y-1 max-h-48 overflow-y-auto border border-border rounded-lg p-2">
                    {devices.map(d => (
                      <label key={d.nodeid || d.id} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input type="checkbox"
                          checked={(form.target_nodes || []).includes(d.nodeid || d.id)}
                          onChange={e => {
                            const id = d.nodeid || d.id;
                            set("target_nodes", e.target.checked ? [...(form.target_nodes || []), id] : (form.target_nodes || []).filter(x => x !== id));
                          }} />
                        {d.name || d.hostname}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-border flex-shrink-0">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !form.name} className="bg-green-600 hover:bg-green-700 gap-1.5">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving..." : "Save Sensor"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function RMMSensors({ devices = [] }) {
  const [sensors, setSensors] = useState([]);
  const [scripts, setScripts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editSensor, setEditSensor] = useState(null);
  const [apiError, setApiError] = useState(null);

  const load = async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [sRes, scrRes, gRes] = await Promise.all([
        base44.functions.invoke("netlockJobs", { action: "list_sensors" }),
        base44.functions.invoke("netlockJobs", { action: "list_scripts" }),
        base44.functions.invoke("netlockJobs", { action: "list_groups" }),
      ]);
      setSensors(sRes.data?.sensors || []);
      setScripts(scrRes.data?.scripts || []);
      setGroups(gRes.data?.groups || []);
    } catch (e) {
      setApiError(e.message);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const toggleSensor = async (s) => {
    await base44.functions.invoke("netlockJobs", {
      action: "toggle_sensor",
      sensorId: s.id || s._id,
      enabled: !s.enabled
    });
    load();
  };

  const deleteSensor = async (id) => {
    await base44.functions.invoke("netlockJobs", { action: "delete_sensor", sensorId: id });
    load();
  };

  const filtered = sensors.filter(s =>
    (s.name || "").toLowerCase().includes(search.toLowerCase()) ||
    (s.sensor_type || "").toLowerCase().includes(search.toLowerCase())
  );

  const sensorCounts = {
    total: sensors.length,
    enabled: sensors.filter(s => s.enabled !== false).length,
    alerting: sensors.filter(s => s.status === "alerting" || s.status === "critical").length,
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Activity className="h-5 w-5 text-green-500" /> Sensors
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">Monitor device metrics, services and events from the NetLock server</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
          <Button size="sm" onClick={() => { setEditSensor(null); setShowModal(true); }} className="bg-green-600 hover:bg-green-700 gap-1.5">
            <Plus className="h-4 w-4" /> New Sensor
          </Button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-4">
        {[
          ["Total Sensors", sensorCounts.total, "text-foreground"],
          ["Enabled", sensorCounts.enabled, "text-green-500"],
          ["Alerting", sensorCounts.alerting, "text-red-500"],
        ].map(([label, val, color]) => (
          <div key={label} className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className={`text-2xl font-bold mt-1 ${color}`}>{val}</p>
          </div>
        ))}
      </div>

      {apiError && (
        <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-xs dark:bg-amber-900/20 dark:border-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Could not load sensors from NetLock server</p>
            <p className="opacity-70 mt-0.5">{apiError}</p>
          </div>
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search sensors..." className="pl-9" />
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-green-500" /></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <Activity className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No sensors configured</p>
          <p className="text-sm mt-1">Add sensors to monitor CPU, RAM, disk, services and more</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map(s => {
            const typeInfo = SENSOR_TYPES.find(t => t.value === s.sensor_type) || SENSOR_TYPES[0];
            const Icon = typeInfo.icon;
            const isAlerting = s.status === "alerting" || s.status === "critical";
            const isWarning = s.status === "warning";
            return (
              <div key={s.id || s._id} className={`bg-card border rounded-xl p-4 space-y-3 transition-colors ${isAlerting ? "border-red-500/40" : isWarning ? "border-yellow-500/40" : "border-border hover:border-green-500/30"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className={`h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0 ${isAlerting ? "bg-red-500/10" : "bg-green-500/10"}`}>
                      <Icon className={`h-4 w-4 ${isAlerting ? "text-red-500" : "text-green-500"}`} />
                    </div>
                    <div>
                      <p className="font-medium text-sm text-foreground">{s.name}</p>
                      <p className="text-xs text-muted-foreground">{typeInfo.label}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {isAlerting && (
                      <span className="flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-full bg-red-500/10 text-red-500">
                        <Bell className="h-3 w-3" /> Alerting
                      </span>
                    )}
                    {!isAlerting && s.enabled !== false && (
                      <span className="text-xs px-1.5 py-0.5 rounded-full bg-green-500/10 text-green-500">Active</span>
                    )}
                    {s.enabled === false && (
                      <span className="text-xs px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">Disabled</span>
                    )}
                  </div>
                </div>

                {s.description && <p className="text-xs text-muted-foreground">{s.description}</p>}

                {/* Current value if available */}
                {s.current_value !== undefined && (
                  <div className="bg-muted rounded-lg px-3 py-2 flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">Current</span>
                    <span className={`text-sm font-mono font-bold ${isAlerting ? "text-red-500" : isWarning ? "text-yellow-500" : "text-foreground"}`}>
                      {s.current_value}{typeInfo.unit}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 text-xs">
                  {s.warning_threshold && <span className="px-1.5 py-0.5 rounded bg-yellow-500/10 text-yellow-600">Warn: {s.warning_threshold}{typeInfo.unit}</span>}
                  {s.critical_threshold && <span className="px-1.5 py-0.5 rounded bg-red-500/10 text-red-600">Crit: {s.critical_threshold}{typeInfo.unit}</span>}
                  {s.poll_interval && <span className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground">Every {s.poll_interval}s</span>}
                </div>

                <div className="flex gap-2 pt-1 border-t border-border">
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0 flex-shrink-0" title={s.enabled !== false ? "Disable" : "Enable"}
                    onClick={() => toggleSensor(s)}>
                    {s.enabled !== false
                      ? <ToggleRight className="h-4 w-4 text-green-500" />
                      : <ToggleLeft className="h-4 w-4 text-muted-foreground" />}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs gap-1 flex-1"
                    onClick={() => { setEditSensor(s); setShowModal(true); }}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                    onClick={() => deleteSensor(s.id || s._id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <SensorModal sensor={editSensor} devices={devices} groups={groups} scripts={scripts}
          onSave={() => { setShowModal(false); load(); }}
          onClose={() => setShowModal(false)} />
      )}
    </div>
  );
}
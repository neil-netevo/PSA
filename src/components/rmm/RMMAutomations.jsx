import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Zap, Plus, Pencil, Trash2, RefreshCw, Search, X, Save, Loader2,
  AlertTriangle, Play, Pause, CheckCircle2, Clock, Monitor, Terminal,
  ShieldCheck, Bell, Calendar, ChevronRight, ToggleLeft, ToggleRight
} from "lucide-react";

const TRIGGER_TYPES = [
  { value: "schedule", label: "Scheduled", icon: Calendar },
  { value: "alert", label: "On Alert", icon: Bell },
  { value: "patch", label: "On Patch Event", icon: ShieldCheck },
  { value: "device_offline", label: "Device Goes Offline", icon: Monitor },
  { value: "device_online", label: "Device Comes Online", icon: Monitor },
  { value: "cpu_threshold", label: "CPU Threshold Exceeded", icon: Monitor },
  { value: "disk_threshold", label: "Disk Threshold Exceeded", icon: Monitor },
  { value: "ram_threshold", label: "RAM Threshold Exceeded", icon: Monitor },
  { value: "manual", label: "Manual Trigger", icon: Play },
];

const ACTION_TYPES = [
  { value: "run_script", label: "Run Script" },
  { value: "apply_policy", label: "Apply Policy" },
  { value: "send_alert", label: "Send Alert / Notification" },
  { value: "restart_device", label: "Restart Device" },
  { value: "install_patches", label: "Install Patches" },
  { value: "run_scan", label: "Run Security Scan" },
  { value: "send_email", label: "Send Email" },
  { value: "run_backup", label: "Trigger Backup" },
];

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const DEFAULT_AUTO = {
  name: "",
  description: "",
  enabled: true,
  trigger_type: "schedule",
  // Schedule
  schedule_type: "daily",
  schedule_time: "03:00",
  schedule_day: "sunday",
  schedule_cron: "",
  // Alert trigger
  alert_severity: "critical",
  alert_type: "",
  // Thresholds
  threshold_value: 90,
  threshold_duration: 5,
  // Action
  action_type: "run_script",
  script_id: "",
  policy_id: "",
  notification_message: "",
  email_recipients: "",
  // Targets
  target_type: "all",
  target_groups: [],
  target_nodes: [],
  // Conditions
  conditions: [],
  max_runs_per_day: 0,
  cooldown_minutes: 60,
};

function AutomationModal({ automation, policies, scripts, devices, groups, devicesLoading, onSave, onClose }) {
  // Merge defaults with all stored fields (backend spreads json blob at top level)
  const initialForm = automation
    ? { ...DEFAULT_AUTO, ...automation }
    : { ...DEFAULT_AUTO };
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("general");

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    const action = form.id ? "update_automation" : "create_automation";
    await base44.functions.invoke("netlockPolicies", {
      action,
      automationId: form.id,
      data: form
    });
    setSaving(false);
    onSave();
  };

  const TABS = [["general", "General"], ["trigger", "Trigger"], ["action", "Action"], ["targets", "Targets"], ["conditions", "Conditions"]];

  const TriggerIcon = TRIGGER_TYPES.find(t => t.value === form.trigger_type)?.icon || Zap;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="font-semibold text-foreground flex items-center gap-2">
            <Zap className="h-4 w-4 text-yellow-500" />
            {form.id ? "Edit Automation" : "New Automation"}
          </h2>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex border-b border-border px-2 flex-shrink-0 overflow-x-auto">
          {TABS.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-3 py-2 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${tab === k ? "border-yellow-500 text-yellow-500" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {l}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === "general" && (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Automation Name *</label>
                <Input value={form.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Nightly Patch Install" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Description</label>
                <textarea value={form.description} onChange={e => set("description", e.target.value)}
                  rows={3} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
              </div>
              <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                <input type="checkbox" id="auto-enabled" checked={form.enabled} onChange={e => set("enabled", e.target.checked)} className="rounded" />
                <label htmlFor="auto-enabled" className="text-sm text-foreground">Automation Enabled</label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Max Runs Per Day (0 = unlimited)</label>
                  <Input type="number" min={0} value={form.max_runs_per_day} onChange={e => set("max_runs_per_day", Number(e.target.value))} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Cooldown (minutes)</label>
                  <Input type="number" min={0} value={form.cooldown_minutes} onChange={e => set("cooldown_minutes", Number(e.target.value))} />
                </div>
              </div>
            </>
          )}

          {tab === "trigger" && (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-2 block">Trigger Type</label>
                <div className="grid grid-cols-2 gap-2">
                  {TRIGGER_TYPES.map(t => {
                    const Icon = t.icon;
                    return (
                      <button key={t.value} onClick={() => set("trigger_type", t.value)}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm text-left transition-colors ${form.trigger_type === t.value ? "border-yellow-500 bg-yellow-500/10 text-yellow-600 dark:text-yellow-400" : "border-border hover:bg-muted"}`}>
                        <Icon className="h-4 w-4 flex-shrink-0" />
                        <span className="text-xs">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {form.trigger_type === "schedule" && (
                <div className="space-y-3 p-3 bg-muted rounded-lg">
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Schedule Type</label>
                    <select value={form.schedule_type} onChange={e => set("schedule_type", e.target.value)}
                      className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                      <option value="once">One Time</option>
                      <option value="hourly">Hourly</option>
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                      <option value="cron">Custom (Cron)</option>
                    </select>
                  </div>
                  {form.schedule_type === "cron" ? (
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Cron Expression</label>
                      <Input value={form.schedule_cron} onChange={e => set("schedule_cron", e.target.value)} placeholder="0 3 * * *" />
                      <p className="text-xs text-muted-foreground mt-1">Format: minute hour day month weekday</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3">
                      {form.schedule_type === "weekly" && (
                        <div>
                          <label className="text-xs text-muted-foreground mb-1 block">Day of Week</label>
                          <select value={form.schedule_day} onChange={e => set("schedule_day", e.target.value)}
                            className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                            {DAYS.map(d => <option key={d} value={d.toLowerCase()}>{d}</option>)}
                          </select>
                        </div>
                      )}
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">Time</label>
                        <Input type="time" value={form.schedule_time} onChange={e => set("schedule_time", e.target.value)} />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {form.trigger_type === "alert" && (
                <div className="space-y-3 p-3 bg-muted rounded-lg">
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Alert Severity</label>
                    <select value={form.alert_severity} onChange={e => set("alert_severity", e.target.value)}
                      className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                      <option value="info">Info</option>
                      <option value="warning">Warning</option>
                      <option value="critical">Critical</option>
                      <option value="any">Any</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Alert Type (optional)</label>
                    <Input value={form.alert_type} onChange={e => set("alert_type", e.target.value)} placeholder="e.g. disk, cpu, service" />
                  </div>
                </div>
              )}

              {["cpu_threshold", "disk_threshold", "ram_threshold"].includes(form.trigger_type) && (
                <div className="space-y-3 p-3 bg-muted rounded-lg">
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Threshold Value (%)</label>
                    <Input type="number" min={1} max={100} value={form.threshold_value} onChange={e => set("threshold_value", Number(e.target.value))} />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Duration (minutes before triggering)</label>
                    <Input type="number" min={1} value={form.threshold_duration} onChange={e => set("threshold_duration", Number(e.target.value))} />
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "action" && (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-2 block">Action Type</label>
                <div className="grid grid-cols-2 gap-2">
                  {ACTION_TYPES.map(a => (
                    <button key={a.value} onClick={() => set("action_type", a.value)}
                      className={`px-3 py-2 rounded-lg border text-xs text-left transition-colors ${form.action_type === a.value ? "border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400" : "border-border hover:bg-muted"}`}>
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>

              {form.action_type === "run_script" && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Script</label>
                  <select value={form.script_id} onChange={e => set("script_id", e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                    <option value="">-- Select Script --</option>
                    {scripts.map(s => <option key={s.id || s._id} value={s.id || s._id}>{s.name}</option>)}
                  </select>
                </div>
              )}

              {form.action_type === "apply_policy" && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Policy</label>
                  <select value={form.policy_id} onChange={e => set("policy_id", e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                    <option value="">-- Select Policy --</option>
                    {policies.map(p => <option key={p.id || p._id} value={p.id || p._id}>{p.name}</option>)}
                  </select>
                </div>
              )}

              {(form.action_type === "send_alert" || form.action_type === "send_email") && (
                <>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Message</label>
                    <textarea value={form.notification_message} onChange={e => set("notification_message", e.target.value)}
                      rows={3} placeholder="Alert message..."
                      className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
                  </div>
                  {form.action_type === "send_email" && (
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Recipients (comma-separated emails)</label>
                      <Input value={form.email_recipients} onChange={e => set("email_recipients", e.target.value)} placeholder="admin@company.com, tech@company.com" />
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {tab === "targets" && (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Apply To</label>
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
                      <label key={g.id || g._id} className="flex items-center gap-2 text-xs">
                        <input type="checkbox"
                          checked={form.target_groups?.includes(g.id || g._id)}
                          onChange={e => {
                            const id = g.id || g._id;
                            set("target_groups", e.target.checked
                              ? [...(form.target_groups || []), id]
                              : (form.target_groups || []).filter(x => x !== id));
                          }} />
                        {g.name || g.meshname || g.id}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {form.target_type === "nodes" && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Devices ({devices.length})</label>
                  {devicesLoading || devices.length === 0 ? (
                    <div className="flex items-center justify-center py-6 border border-border rounded-lg text-xs text-muted-foreground gap-2">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> {devicesLoading ? "Loading devices..." : "No devices found"}
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-48 overflow-y-auto border border-border rounded-lg p-2">
                      {devices.map(d => (
                        <label key={d.id} className="flex items-center gap-2 text-xs cursor-pointer hover:bg-muted px-1 py-0.5 rounded">
                          <input type="checkbox"
                            checked={(form.target_nodes || []).includes(d.id)}
                            onChange={e => {
                              set("target_nodes", e.target.checked
                                ? [...(form.target_nodes || []), d.id]
                                : (form.target_nodes || []).filter(x => x !== d.id));
                            }} />
                          <span className="font-medium">{d.device_name || d.name}</span>
                          {d.tenant_name && <span className="text-muted-foreground">· {d.tenant_name}</span>}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {tab === "conditions" && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">Optional: Add extra conditions that must be met before the automation runs.</p>
              {(form.conditions || []).map((cond, idx) => (
                <div key={idx} className="flex items-center gap-2 p-2 bg-muted rounded-lg">
                  <select value={cond.field} onChange={e => {
                    const conditions = [...form.conditions];
                    conditions[idx] = { ...cond, field: e.target.value };
                    set("conditions", conditions);
                  }} className="rounded bg-background border border-input text-xs px-2 py-1">
                    <option value="time_of_day">Time of Day</option>
                    <option value="device_uptime">Device Uptime (hrs)</option>
                    <option value="last_patch_days">Days Since Last Patch</option>
                  </select>
                  <select value={cond.operator} onChange={e => {
                    const conditions = [...form.conditions];
                    conditions[idx] = { ...cond, operator: e.target.value };
                    set("conditions", conditions);
                  }} className="rounded bg-background border border-input text-xs px-2 py-1">
                    <option value="gt">Greater than</option>
                    <option value="lt">Less than</option>
                    <option value="eq">Equal to</option>
                  </select>
                  <Input value={cond.value} onChange={e => {
                    const conditions = [...form.conditions];
                    conditions[idx] = { ...cond, value: e.target.value };
                    set("conditions", conditions);
                  }} className="h-7 text-xs flex-1" placeholder="Value" />
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 flex-shrink-0"
                    onClick={() => set("conditions", form.conditions.filter((_, i) => i !== idx))}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1"
                onClick={() => set("conditions", [...(form.conditions || []), { field: "time_of_day", operator: "gt", value: "" }])}>
                <Plus className="h-3.5 w-3.5" /> Add Condition
              </Button>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-border flex-shrink-0">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !form.name} className="bg-yellow-600 hover:bg-yellow-700 gap-1.5">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving..." : "Save Automation"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function RMMAutomations({ devices = [] }) {
  const [automations, setAutomations] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [scripts, setScripts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [netlockDevices, setNetlockDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editAuto, setEditAuto] = useState(null);
  const [runningId, setRunningId] = useState(null);
  const [apiError, setApiError] = useState(null);

  const load = async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [aRes, pRes, sRes, gRes, dRes] = await Promise.all([
        base44.functions.invoke("netlockPolicies", { action: "list_automations" }),
        base44.functions.invoke("netlockPolicies", { action: "list_policies" }),
        base44.functions.invoke("netlockPolicies", { action: "list_scripts" }),
        base44.functions.invoke("netlockPolicies", { action: "list_groups" }),
        base44.functions.invoke("netlockPolicies", { action: "list_devices_with_policies" }),
      ]);
      setAutomations(aRes.data?.automations || []);
      setPolicies(pRes.data?.policies || []);
      setScripts(sRes.data?.scripts || []);
      setGroups(gRes.data?.groups || []);
      setNetlockDevices(dRes.data?.devices || []);
    } catch (e) {
      setApiError(e.message);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const deleteAuto = async (id) => {
    await base44.functions.invoke("netlockPolicies", { action: "delete_automation", automationId: id });
    load();
  };

  const toggleAuto = async (auto) => {
    await base44.functions.invoke("netlockPolicies", {
      action: "toggle_automation",
      automationId: auto.id || auto._id,
      enabled: !auto.enabled
    });
    load();
  };

  const runNow = async (id) => {
    setRunningId(id);
    await base44.functions.invoke("netlockPolicies", { action: "run_automation", automationId: id });
    setRunningId(null);
  };

  const filtered = automations.filter(a =>
    (a.name || "").toLowerCase().includes(search.toLowerCase())
  );

  const getTriggerLabel = (a) => {
    if (a.trigger) return a.trigger;
    return TRIGGER_TYPES.find(t => t.value === a.trigger_type)?.label || a.trigger_type || "Default";
  };
  const getActionLabel = (a) => {
    if (a.expected_result) return a.expected_result;
    return ACTION_TYPES.find(x => x.value === a.action_type)?.label || a.action_type || "—";
  };

  const getScheduleText = (a) => {
    if (a.trigger_type !== "schedule") return null;
    const parts = [];
    if (a.schedule_type) parts.push(a.schedule_type);
    if (a.schedule_day) parts.push(`(${a.schedule_day})`);
    if (a.schedule_time) parts.push(`at ${a.schedule_time}`);
    return parts.join(" ");
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Zap className="h-5 w-5 text-yellow-500" /> RMM Automations
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">Automate tasks, scripts, alerts and policies on the NetLock RMM server</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />Refresh
          </Button>
          <Button size="sm" onClick={() => { setEditAuto(null); setShowModal(true); }} className="bg-yellow-600 hover:bg-yellow-700 gap-1.5">
            <Plus className="h-4 w-4" /> New Automation
          </Button>
        </div>
      </div>

      {apiError && (
        <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-xs dark:bg-amber-900/20 dark:border-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Could not load automations from NetLock server</p>
            <p className="text-xs mt-0.5 opacity-70">{apiError}</p>
          </div>
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search automations..." className="pl-9" />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-yellow-500" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <Zap className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No automations found</p>
          <p className="text-sm mt-1">Create an automation to run scripts, policies and alerts automatically</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(a => {
            const TIcon = TRIGGER_TYPES.find(t => t.value === a.trigger_type)?.icon || Clock;
            const schedText = getScheduleText(a);
            return (
              <div key={a.id || a._id} className={`bg-card border rounded-xl p-4 transition-colors ${a.enabled !== false ? "border-border hover:border-yellow-500/40" : "border-border opacity-60"}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`h-9 w-9 rounded-lg flex items-center justify-center flex-shrink-0 ${a.enabled !== false ? "bg-yellow-500/10" : "bg-muted"}`}>
                      <TIcon className={`h-4 w-4 ${a.enabled !== false ? "text-yellow-500" : "text-muted-foreground"}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-medium text-sm text-foreground">{a.name}</p>
                        <span className={`text-xs px-1.5 py-0.5 rounded-full ${a.enabled !== false ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-muted text-muted-foreground"}`}>
                          {a.enabled !== false ? "Enabled" : "Disabled"}
                        </span>
                      </div>
                      {a.description && <p className="text-xs text-muted-foreground mt-0.5 truncate">{a.description}</p>}
                      <div className="flex items-center gap-3 mt-2 flex-wrap">
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <ChevronRight className="h-3 w-3" />
                          <span className="text-foreground font-medium">{getTriggerLabel(a)}</span>
                          {schedText && <span className="text-muted-foreground">· {schedText}</span>}
                        </span>
                        <span className="text-xs text-muted-foreground">→</span>
                        <span className="text-xs font-medium text-blue-500">{getActionLabel(a)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0" title={a.enabled !== false ? "Disable" : "Enable"}
                      onClick={() => toggleAuto(a)}>
                      {a.enabled !== false
                        ? <ToggleRight className="h-4 w-4 text-green-500" />
                        : <ToggleLeft className="h-4 w-4 text-muted-foreground" />}
                    </Button>
                    {a.trigger_type !== "manual" ? null : null}
                    <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" title="Run now"
                      disabled={runningId === (a.id || a._id)}
                      onClick={() => runNow(a.id || a._id)}>
                      {runningId === (a.id || a._id) ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0"
                      onClick={() => { setEditAuto(a); setShowModal(true); }}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                      onClick={() => deleteAuto(a.id || a._id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <AutomationModal
          automation={editAuto}
          policies={policies}
          scripts={scripts}
          devices={netlockDevices}
          devicesLoading={loading}
          groups={groups}
          onSave={() => { setShowModal(false); load(); }}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  );
}
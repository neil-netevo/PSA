import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Zap, Plus, Pencil, Trash2, RefreshCw, Search, X, Save, Loader2,
  AlertTriangle, Play, Clock, ChevronRight, ToggleLeft, ToggleRight
} from "lucide-react";

// NetLock category codes (category field)
const CATEGORIES = [
  { value: 0, label: "General" },
  { value: 1, label: "Security" },
  { value: 2, label: "Maintenance" },
  { value: 3, label: "Monitoring" },
  { value: 4, label: "Patching" },
  { value: 5, label: "Scripting" },
];

// NetLock sub-category codes
const SUB_CATEGORIES = [
  { value: 0, label: "None" },
  { value: 1, label: "Antivirus" },
  { value: 2, label: "Firewall" },
  { value: 3, label: "Windows Update" },
  { value: 4, label: "Backup" },
  { value: 5, label: "Custom Script" },
];

// NetLock condition codes (condition field = int)
const CONDITIONS = [
  { value: 0, label: "Always run" },
  { value: 1, label: "Run if condition met" },
  { value: 2, label: "Run once" },
  { value: 3, label: "Run on change" },
];

const DEFAULT_AUTO = {
  name: "",
  description: "",
  category: 0,
  sub_category: 0,
  condition: 0,
  trigger: "",
  expected_result: "",
};

function AutomationModal({ automation, onSave, onClose }) {
  const initialForm = automation
    ? { ...DEFAULT_AUTO, ...automation }
    : { ...DEFAULT_AUTO };
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    const action = form.id ? "update_automation" : "create_automation";
    await base44.functions.invoke("netlockPolicies", {
      action,
      automationId: form.id,
      data: form,
    });
    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="font-semibold text-foreground flex items-center gap-2">
            <Zap className="h-4 w-4 text-yellow-500" />
            {form.id ? "Edit Automation" : "New Automation"}
          </h2>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="p-4 space-y-4">
          {/* Name */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Name *</label>
            <Input value={form.name} onChange={e => set("name", e.target.value)} placeholder="Automation name" />
          </div>

          {/* Description */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Description</label>
            <textarea value={form.description} onChange={e => set("description", e.target.value)}
              rows={2} placeholder="Optional description"
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
          </div>

          {/* Category & Sub-category */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Category</label>
              <select value={form.category} onChange={e => set("category", Number(e.target.value))}
                className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Sub-category</label>
              <select value={form.sub_category} onChange={e => set("sub_category", Number(e.target.value))}
                className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                {SUB_CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
          </div>

          {/* Trigger */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Trigger</label>
            <Input value={form.trigger} onChange={e => set("trigger", e.target.value)}
              placeholder="e.g. Remote(Auth) + Monitoring, Schedule, On Alert" />
            <p className="text-xs text-muted-foreground mt-1">Describes what triggers this automation on the NetLock server.</p>
          </div>

          {/* Condition */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Condition</label>
            <select value={form.condition} onChange={e => set("condition", Number(e.target.value))}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              {CONDITIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>

          {/* Expected Result */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Expected Result / Target</label>
            <Input value={form.expected_result} onChange={e => set("expected_result", e.target.value)}
              placeholder="e.g. device name, policy name, outcome description" />
            <p className="text-xs text-muted-foreground mt-1">What this automation should do or which device/policy it targets.</p>
          </div>
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-border">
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
      const aRes = await base44.functions.invoke("netlockPolicies", { action: "list_automations" });
      setAutomations(aRes.data?.automations || []);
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
          onSave={() => { setShowModal(false); load(); }}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  );
}
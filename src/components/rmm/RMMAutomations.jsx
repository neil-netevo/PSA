import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Zap, Plus, Pencil, Trash2, RefreshCw, Search, X, Save, Loader2,
  AlertTriangle, Building2, Monitor
} from "lucide-react";

// Real NetLock category codes
const CATEGORIES = [
  { value: 0, label: "General" },
  { value: 1, label: "Security" },
  { value: 2, label: "Maintenance" },
  { value: 3, label: "Monitoring" },
  { value: 4, label: "Patching" },
  { value: 5, label: "Scripting" },
];

// Real NetLock sub-category codes
const SUB_CATEGORIES = [
  { value: 0, label: "None" },
  { value: 1, label: "Antivirus" },
  { value: 2, label: "Firewall" },
  { value: 3, label: "Windows Update" },
  { value: 4, label: "Backup" },
  { value: 5, label: "Custom Script" },
];

// Real NetLock condition codes
const CONDITIONS = [
  { value: 0, label: "Always run" },
  { value: 1, label: "Run if condition met" },
  { value: 2, label: "Run once" },
  { value: 3, label: "Run on change" },
];

// Real trigger strings used by NetLock
const TRIGGER_OPTIONS = [
  "Remote(Auth) + Monitoring",
  "Remote(Auth) + No Monitoring",
  "Remote(NoAuth) + Monitoring",
  "Remote(NoAuth) + No Monitoring",
  "Schedule",
  "On Alert",
  "On Login",
  "On Startup",
  "Manual",
];

const DEFAULT_AUTO = {
  name: "",
  description: "",
  category: 0,
  sub_category: 0,
  condition: 1,
  trigger: "Remote(Auth) + Monitoring",
  expected_result: "",
  device_id: null,
  tenant_id: null,
  group_id: null,
};

function AutomationModal({ automation, tenants, devices, onSave, onClose }) {
  const [form, setForm] = useState(automation ? { ...DEFAULT_AUTO, ...automation } : { ...DEFAULT_AUTO });
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Filter devices by selected tenant
  const filteredDevices = form.tenant_id
    ? devices.filter(d => d.tenant_id === Number(form.tenant_id))
    : devices;

  const save = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    const action = form.id ? "update_automation" : "create_automation";
    await base44.functions.invoke("netlockPolicies", {
      action,
      automationId: form.id,
      data: {
        ...form,
        device_id: form.device_id ? Number(form.device_id) : null,
        tenant_id: form.tenant_id ? Number(form.tenant_id) : null,
        group_id: form.group_id ? Number(form.group_id) : null,
        category: Number(form.category),
        sub_category: Number(form.sub_category),
        condition: Number(form.condition),
      },
    });
    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg flex flex-col max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-4 border-b border-border sticky top-0 bg-card z-10">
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
            <textarea value={form.description || ""} onChange={e => set("description", e.target.value)}
              rows={2} placeholder="Optional description"
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
          </div>

          {/* Tenant */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block flex items-center gap-1">
              <Building2 className="h-3 w-3" /> Tenant (Client)
            </label>
            <select value={form.tenant_id || ""} onChange={e => { set("tenant_id", e.target.value || null); set("device_id", null); }}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              <option value="">— All Tenants —</option>
              {tenants.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>

          {/* Device */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block flex items-center gap-1">
              <Monitor className="h-3 w-3" /> Target Device
            </label>
            <select value={form.device_id || ""} onChange={e => set("device_id", e.target.value || null)}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              <option value="">— All Devices (for tenant) —</option>
              {filteredDevices.map(d => <option key={d.id} value={d.id}>{d.device_name}</option>)}
            </select>
          </div>

          {/* Trigger */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Trigger</label>
            <select value={form.trigger || ""} onChange={e => set("trigger", e.target.value)}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              {TRIGGER_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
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
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Expected Result</label>
            <Input value={form.expected_result || ""} onChange={e => set("expected_result", e.target.value)}
              placeholder="e.g. device name, policy name, outcome description" />
          </div>
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-border sticky bottom-0 bg-card">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !form.name.trim()} className="bg-yellow-600 hover:bg-yellow-700 gap-1.5">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving..." : "Save Automation"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function RMMAutomations({ devices: propDevices = [] }) {
  const [automations, setAutomations] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editAuto, setEditAuto] = useState(null);
  const [apiError, setApiError] = useState(null);

  const load = async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [aRes, tRes, dRes] = await Promise.all([
        base44.functions.invoke("netlockPolicies", { action: "list_automations" }),
        base44.functions.invoke("netlockPolicies", { action: "list_tenants" }),
        base44.functions.invoke("netlockPolicies", { action: "list_devices_simple" }),
      ]);
      setAutomations(aRes.data?.automations || []);
      setTenants(tRes.data?.tenants || []);
      setDevices(dRes.data?.devices || []);
    } catch (e) {
      setApiError(e.message);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const deleteAuto = async (id) => {
    if (!window.confirm("Delete this automation from NetLock?")) return;
    await base44.functions.invoke("netlockPolicies", { action: "delete_automation", automationId: id });
    load();
  };

  const filtered = automations.filter(a =>
    (a.name || "").toLowerCase().includes(search.toLowerCase()) ||
    (a.description || "").toLowerCase().includes(search.toLowerCase())
  );

  const tenantMap = Object.fromEntries(tenants.map(t => [t.id, t.name]));
  const deviceMap = Object.fromEntries(devices.map(d => [d.id, d.device_name]));

  const getCategoryLabel = (val) => CATEGORIES.find(c => c.value === val)?.label || "General";
  const getConditionLabel = (val) => CONDITIONS.find(c => c.value === val)?.label || "—";

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Zap className="h-5 w-5 text-yellow-500" /> RMM Automations
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">NetLock automation rules — per tenant, device, trigger and condition</p>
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
          {filtered.map(a => (
            <div key={a.id} className="bg-card border border-border rounded-xl p-4 hover:border-yellow-500/40 transition-colors">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-lg flex items-center justify-center flex-shrink-0 bg-yellow-500/10">
                    <Zap className="h-4 w-4 text-yellow-500" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <p className="font-medium text-sm text-foreground">{a.name}</p>
                      <span className="text-xs px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">{getCategoryLabel(a.category)}</span>
                    </div>
                    {a.description && <p className="text-xs text-muted-foreground mb-2">{a.description}</p>}
                    <div className="flex flex-wrap gap-3 text-xs">
                      {a.tenant_id && (
                        <span className="flex items-center gap-1 text-blue-600 dark:text-blue-400">
                          <Building2 className="h-3 w-3" />{tenantMap[a.tenant_id] || `Tenant #${a.tenant_id}`}
                        </span>
                      )}
                      {a.device_id && (
                        <span className="flex items-center gap-1 text-purple-600 dark:text-purple-400">
                          <Monitor className="h-3 w-3" />{deviceMap[a.device_id] || `Device #${a.device_id}`}
                        </span>
                      )}
                      {a.trigger && (
                        <span className="text-muted-foreground">
                          Trigger: <span className="text-foreground font-medium">{a.trigger}</span>
                        </span>
                      )}
                      <span className="text-muted-foreground">
                        Condition: <span className="text-foreground">{getConditionLabel(a.condition)}</span>
                      </span>
                      {a.expected_result && (
                        <span className="text-muted-foreground">
                          Result: <span className="text-foreground">{a.expected_result}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0"
                    onClick={() => { setEditAuto(a); setShowModal(true); }}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                    onClick={() => deleteAuto(a.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <AutomationModal
          automation={editAuto}
          tenants={tenants}
          devices={devices}
          onSave={() => { setShowModal(false); load(); }}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  );
}
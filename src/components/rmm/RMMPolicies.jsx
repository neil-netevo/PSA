import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ShieldCheck, Plus, Pencil, Trash2, RefreshCw, Search, X,
  ChevronDown, ChevronUp, Check, AlertTriangle, Save, Loader2,
  Monitor, Wifi, Database, Settings2, Lock, Globe
} from "lucide-react";

const POLICY_TYPES = ["Windows Update", "Security", "Monitoring", "Scripting", "Backup", "Network", "Custom"];

const DEFAULT_POLICY = {
  name: "",
  description: "",
  type: "Windows Update",
  enabled: true,
  // Windows Update settings
  update_mode: "automatic",
  update_schedule: "weekly",
  update_day: "sunday",
  update_time: "02:00",
  exclude_patches: "",
  reboot_after_update: true,
  reboot_time: "03:00",
  // Monitoring thresholds
  cpu_threshold: 90,
  ram_threshold: 90,
  disk_threshold: 90,
  ping_threshold: 500,
  // Security
  enforce_firewall: true,
  enforce_antivirus: true,
  enforce_encryption: false,
  // Scripting
  script_id: "",
  script_schedule: "daily",
  // Backup
  backup_path: "",
  backup_schedule: "daily",
  backup_retention_days: 30,
  // Targets
  apply_to: "all",
  target_groups: [],
  target_nodes: [],
};

function PolicyModal({ policy, devices, groups, onSave, onClose }) {
  const [form, setForm] = useState(policy || DEFAULT_POLICY);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("general");

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    const action = form.id ? "update_policy" : "create_policy";
    await base44.functions.invoke("netlockPolicies", {
      action,
      policyId: form.id,
      data: form
    });
    setSaving(false);
    onSave();
  };

  const TABS = [["general", "General"], ["windows_update", "Win Updates"], ["monitoring", "Monitoring"], ["security", "Security"], ["targets", "Targets"]];

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="font-semibold text-foreground">{form.id ? "Edit Policy" : "New Policy"}</h2>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-border px-2 flex-shrink-0">
          {TABS.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${tab === k ? "border-blue-500 text-blue-500" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {l}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === "general" && (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Policy Name *</label>
                <Input value={form.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Default Windows Update Policy" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Type</label>
                <select value={form.type} onChange={e => set("type", e.target.value)}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {POLICY_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Description</label>
                <textarea value={form.description} onChange={e => set("description", e.target.value)}
                  rows={3} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="enabled" checked={form.enabled} onChange={e => set("enabled", e.target.checked)} className="rounded" />
                <label htmlFor="enabled" className="text-sm text-foreground">Policy Enabled</label>
              </div>
            </>
          )}

          {tab === "windows_update" && (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Update Mode</label>
                <select value={form.update_mode} onChange={e => set("update_mode", e.target.value)}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="automatic">Automatic</option>
                  <option value="download_only">Download Only</option>
                  <option value="notify">Notify Only</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Schedule</label>
                  <select value={form.update_schedule} onChange={e => set("update_schedule", e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>
                {form.update_schedule === "weekly" && (
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Day</label>
                    <select value={form.update_day} onChange={e => set("update_day", e.target.value)}
                      className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                      {["sunday","monday","tuesday","wednesday","thursday","friday","saturday"].map(d => (
                        <option key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Update Time</label>
                <Input type="time" value={form.update_time} onChange={e => set("update_time", e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Exclude Patches (comma-separated KB numbers)</label>
                <Input value={form.exclude_patches} onChange={e => set("exclude_patches", e.target.value)} placeholder="KB5001716, KB4056892" />
              </div>
              <div className="flex items-center gap-3 p-3 bg-muted rounded-lg">
                <input type="checkbox" id="reboot" checked={form.reboot_after_update} onChange={e => set("reboot_after_update", e.target.checked)} className="rounded" />
                <label htmlFor="reboot" className="text-sm text-foreground">Auto-reboot after updates</label>
                {form.reboot_after_update && (
                  <div className="ml-auto flex items-center gap-2">
                    <label className="text-xs text-muted-foreground">at</label>
                    <Input type="time" value={form.reboot_time} onChange={e => set("reboot_time", e.target.value)} className="w-28 h-7 text-xs" />
                  </div>
                )}
              </div>
            </>
          )}

          {tab === "monitoring" && (
            <>
              <p className="text-xs text-muted-foreground">Set alert thresholds. Alerts fire when values exceed these limits.</p>
              {[
                ["cpu_threshold", "CPU Usage Threshold %", 0, 100],
                ["ram_threshold", "RAM Usage Threshold %", 0, 100],
                ["disk_threshold", "Disk Usage Threshold %", 0, 100],
                ["ping_threshold", "Ping Latency Threshold (ms)", 0, 5000],
              ].map(([key, label, min, max]) => (
                <div key={key}>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-muted-foreground">{label}</label>
                    <span className="text-xs font-medium text-foreground">{form[key]}{key.includes("ping") ? "ms" : "%"}</span>
                  </div>
                  <input type="range" min={min} max={max} value={form[key]}
                    onChange={e => set(key, Number(e.target.value))}
                    className="w-full" />
                </div>
              ))}
            </>
          )}

          {tab === "security" && (
            <>
              <div className="space-y-3">
                {[
                  ["enforce_firewall", "Enforce Firewall Enabled", "Alert if Windows Firewall is disabled"],
                  ["enforce_antivirus", "Enforce Antivirus", "Alert if no active antivirus detected"],
                  ["enforce_encryption", "Enforce Disk Encryption", "Alert if BitLocker / FileVault not enabled"],
                ].map(([key, label, desc]) => (
                  <div key={key} className="flex items-start gap-3 p-3 bg-muted rounded-lg">
                    <input type="checkbox" id={key} checked={form[key]} onChange={e => set(key, e.target.checked)} className="rounded mt-0.5" />
                    <div>
                      <label htmlFor={key} className="text-sm font-medium text-foreground">{label}</label>
                      <p className="text-xs text-muted-foreground">{desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === "targets" && (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Apply To</label>
                <select value={form.apply_to} onChange={e => set("apply_to", e.target.value)}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="all">All Devices</option>
                  <option value="groups">Specific Groups</option>
                  <option value="nodes">Specific Devices</option>
                </select>
              </div>
              {form.apply_to === "groups" && groups.length > 0 && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Select Groups</label>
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
              {form.apply_to === "nodes" && devices.length > 0 && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Select Devices</label>
                  <div className="space-y-1 max-h-48 overflow-y-auto border border-border rounded-lg p-2">
                    {devices.map(d => (
                      <label key={d.nodeid || d.id} className="flex items-center gap-2 text-xs">
                        <input type="checkbox"
                          checked={form.target_nodes?.includes(d.nodeid || d.id)}
                          onChange={e => {
                            const id = d.nodeid || d.id;
                            set("target_nodes", e.target.checked
                              ? [...(form.target_nodes || []), id]
                              : (form.target_nodes || []).filter(x => x !== id));
                          }} />
                        {d.name || d.hostname} <span className="text-muted-foreground">({d.ip || ""})</span>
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
          <Button onClick={save} disabled={saving || !form.name} className="bg-blue-600 hover:bg-blue-700 gap-1.5">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving..." : "Save Policy"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function RMMPolicies({ devices = [] }) {
  const [policies, setPolicies] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editPolicy, setEditPolicy] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [apiError, setApiError] = useState(null);

  const load = async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [pRes, gRes] = await Promise.all([
        base44.functions.invoke("netlockPolicies", { action: "list_policies" }),
        base44.functions.invoke("netlockPolicies", { action: "list_groups" }),
      ]);
      setPolicies(pRes.data?.policies || []);
      setGroups(gRes.data?.groups || []);
    } catch (e) {
      setApiError(e.message);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const deletePolicy = async (id) => {
    setDeleting(id);
    await base44.functions.invoke("netlockPolicies", { action: "delete_policy", policyId: id });
    setDeleting(null);
    load();
  };

  const filtered = policies.filter(p =>
    (p.name || "").toLowerCase().includes(search.toLowerCase()) ||
    (p.type || "").toLowerCase().includes(search.toLowerCase())
  );

  const TYPE_ICONS = {
    "Windows Update": ShieldCheck,
    "Security": Lock,
    "Monitoring": Wifi,
    "Backup": Database,
    "Scripting": Settings2,
    "Network": Globe,
    "Custom": Monitor,
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-blue-500" /> RMM Policies
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">Create and manage device configuration policies on the NetLock server</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />Refresh
          </Button>
          <Button size="sm" onClick={() => { setEditPolicy(null); setShowModal(true); }} className="bg-blue-600 hover:bg-blue-700 gap-1.5">
            <Plus className="h-4 w-4" /> New Policy
          </Button>
        </div>
      </div>

      {apiError && (
        <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-xs dark:bg-amber-900/20 dark:border-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Could not load policies from NetLock server</p>
            <p className="text-xs mt-0.5 opacity-70">{apiError}</p>
            <p className="text-xs mt-1">Policies are stored locally until the NetLock API endpoint is confirmed.</p>
          </div>
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search policies..." className="pl-9" />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <ShieldCheck className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No policies found</p>
          <p className="text-sm mt-1">Create your first policy to get started</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map(p => {
            const Icon = TYPE_ICONS[p.type] || Monitor;
            return (
              <div key={p.id || p._id} className="bg-card border border-border rounded-xl p-4 space-y-3 hover:border-blue-500/40 transition-colors">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-lg bg-blue-500/10 flex items-center justify-center flex-shrink-0">
                      <Icon className="h-4 w-4 text-blue-500" />
                    </div>
                    <div>
                      <p className="font-medium text-sm text-foreground">{p.name}</p>
                      <p className="text-xs text-muted-foreground">{p.type || "Policy"}</p>
                    </div>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full flex-shrink-0 ${p.enabled !== false ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-muted text-muted-foreground"}`}>
                    {p.enabled !== false ? "Active" : "Disabled"}
                  </span>
                </div>
                {p.description && <p className="text-xs text-muted-foreground line-clamp-2">{p.description}</p>}
                <div className="flex flex-wrap gap-1.5">
                  {p.apply_to === "all" && <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground">All Devices</span>}
                  {p.update_mode && <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground capitalize">{p.update_mode}</span>}
                  {p.update_schedule && <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground capitalize">{p.update_schedule}</span>}
                </div>
                <div className="flex gap-2 pt-1 border-t border-border">
                  <Button size="sm" variant="ghost" className="h-7 text-xs gap-1 flex-1"
                    onClick={() => { setEditPolicy(p); setShowModal(true); }}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs gap-1 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                    disabled={deleting === (p.id || p._id)}
                    onClick={() => deletePolicy(p.id || p._id)}>
                    {deleting === (p.id || p._id) ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                    Delete
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <PolicyModal
          policy={editPolicy}
          devices={devices}
          groups={groups}
          onSave={() => { setShowModal(false); load(); }}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  );
}
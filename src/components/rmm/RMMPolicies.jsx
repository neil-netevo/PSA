import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ShieldCheck, Plus, Pencil, Trash2, RefreshCw, Search, X,
  Save, Loader2, Monitor, Settings2, Lock, Globe, ChevronRight,
  Users, AlertTriangle, CheckCircle2, Eye, Shield, Cpu, Wifi,
  FileText, Layers, ToggleLeft, ToggleRight, Copy
} from "lucide-react";
import PolicyDetailPanel from "./PolicyDetailPanel";

export default function RMMPolicies({ devices = [] }) {
  const [policies, setPolicies] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedPolicy, setSelectedPolicy] = useState(null);
  const [showDetail, setShowDetail] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editPolicy, setEditPolicy] = useState(null);
  const [apiError, setApiError] = useState(null);
  const [syncing, setSyncing] = useState(false);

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
    if (!confirm("Delete this policy from the NetLock server?")) return;
    await base44.functions.invoke("netlockPolicies", { action: "delete_policy", policyId: id });
    setPolicies(p => p.filter(x => x.id !== id));
  };

  const openDetail = (policy) => {
    setSelectedPolicy(policy);
    setShowDetail(true);
    setShowForm(false);
  };

  const openEdit = (policy) => {
    setEditPolicy(policy);
    setShowForm(true);
    setShowDetail(false);
  };

  const filtered = policies.filter(p =>
    (p.name || "").toLowerCase().includes(search.toLowerCase()) ||
    (p.description || "").toLowerCase().includes(search.toLowerCase())
  );

  const getAntivirusStatus = (policy) => {
    const av = policy.antivirus_settings;
    if (!av) return null;
    return av.enabled;
  };

  const getPatchStatus = (policy) => {
    const pm = policy.patch_management_settings;
    if (!pm) return null;
    return pm.enabled !== false;
  };

  const getSensorCount = (policy) => {
    if (!policy.sensors) return 0;
    return Array.isArray(policy.sensors) ? policy.sensors.length : 0;
  };

  const getJobCount = (policy) => {
    if (!policy.jobs) return 0;
    return Array.isArray(policy.jobs) ? policy.jobs.length : 0;
  };

  return (
    <div className="flex h-full">
      {/* Main list */}
      <div className={`flex flex-col ${showDetail || showForm ? "w-1/2 border-r border-border" : "w-full"} transition-all`}>
        <div className="p-4 border-b border-border space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-blue-500" /> RMM Policies
              </h2>
              <p className="text-xs text-muted-foreground">
                {policies.length} policies from NetLock RMM server
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5">
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Sync
              </Button>
              <Button size="sm" onClick={() => { setEditPolicy(null); setShowForm(true); setShowDetail(false); }} className="bg-blue-600 hover:bg-blue-700 gap-1.5">
                <Plus className="h-4 w-4" /> New
              </Button>
            </div>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search policies..." className="pl-9 h-8 text-sm" />
          </div>
        </div>

        {apiError && (
          <div className="mx-4 mt-3 flex items-start gap-2 p-3 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs dark:bg-red-900/20 dark:border-red-700 dark:text-red-300">
            <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">Cannot connect to NetLock server</p>
              <p className="opacity-70 mt-0.5">{apiError}</p>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-20 text-muted-foreground">
              <ShieldCheck className="h-10 w-10 mx-auto mb-3 opacity-30" />
              <p className="font-medium">No policies found</p>
              <p className="text-sm mt-1">Click "New" to create your first policy</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map(p => {
                const avEnabled = getAntivirusStatus(p);
                const patchEnabled = getPatchStatus(p);
                const sensorCount = getSensorCount(p);
                const jobCount = getJobCount(p);
                const isSelected = selectedPolicy?.id === p.id;

                return (
                  <div
                    key={p.id}
                    className={`p-4 cursor-pointer hover:bg-muted/50 transition-colors ${isSelected ? "bg-blue-50/50 dark:bg-blue-900/10 border-l-2 border-l-blue-500" : ""}`}
                    onClick={() => openDetail(p)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <p className="font-medium text-sm text-foreground truncate">{p.name}</p>
                          {p._device_count > 0 && (
                            <span className="text-xs px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 flex-shrink-0">
                              {p._device_count} devices
                            </span>
                          )}
                        </div>
                        {p.description && p.description.length < 100 && (
                          <p className="text-xs text-muted-foreground truncate mb-2">{p.description}</p>
                        )}
                        <div className="flex flex-wrap gap-1.5">
                          {avEnabled !== null && (
                            <span className={`inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded ${avEnabled ? "bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400" : "bg-slate-100 text-slate-500"}`}>
                              <Shield className="h-3 w-3" />
                              AV {avEnabled ? "On" : "Off"}
                            </span>
                          )}
                          {patchEnabled !== null && (
                            <span className={`inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded ${patchEnabled ? "bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400" : "bg-slate-100 text-slate-500"}`}>
                              <Settings2 className="h-3 w-3" />
                              Patching {patchEnabled ? "On" : "Off"}
                            </span>
                          )}
                          {sensorCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:bg-purple-900/20 dark:text-purple-400">
                              <Cpu className="h-3 w-3" /> {sensorCount} sensors
                            </span>
                          )}
                          {jobCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400">
                              <FileText className="h-3 w-3" /> {jobCount} jobs
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-blue-600"
                          onClick={e => { e.stopPropagation(); openEdit(p); }}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-red-600"
                          onClick={e => { e.stopPropagation(); deletePolicy(p.id); }}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1.5">
                      By {p.author || "—"} · {p.date ? new Date(p.date).toLocaleDateString("en-GB") : ""}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Detail panel */}
      {showDetail && selectedPolicy && (
        <div className="flex-1 overflow-hidden flex flex-col">
          <PolicyDetailPanel
            policy={selectedPolicy}
            groups={groups}
            onClose={() => setShowDetail(false)}
            onEdit={() => openEdit(selectedPolicy)}
            onDeleted={() => { setShowDetail(false); load(); }}
          />
        </div>
      )}

      {/* Create/Edit form */}
      {showForm && (
        <div className="flex-1 overflow-hidden flex flex-col">
          <PolicyFormPanel
            policy={editPolicy}
            onClose={() => setShowForm(false)}
            onSaved={() => { setShowForm(false); load(); }}
            onClone={() => {
              const { id, ...rest } = editPolicy;
              setEditPolicy({ ...rest, name: `${rest.name} (Copy)` });
            }}
          />
        </div>
      )}
    </div>
  );
}

// ── Inline Form Panel ────────────────────────────────────────────────────────
function PolicyFormPanel({ policy, onClose, onSaved, onClone }) {
  const [form, setForm] = useState(policy ? { ...policy } : {
    name: "",
    description: "",
    antivirus_settings: { enabled: true },
    patch_management_settings: { enabled: true, auto_install: true },
    sensors: [],
    jobs: [],
    agent_settings: {},
    windows_firewall_settings: {},
  });
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("general");

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const setNested = (key, subkey, v) => setForm(f => ({ ...f, [key]: { ...(f[key] || {}), [subkey]: v } }));

  const save = async () => {
    setSaving(true);
    const action = form.id ? "update_policy" : "create_policy";
    await base44.functions.invoke("netlockPolicies", { action, policyId: form.id, data: form });
    setSaving(false);
    onSaved();
  };

  const TABS = [
    ["general", "General"],
    ["antivirus", "Antivirus"],
    ["patching", "Patching"],
    ["firewall", "Firewall"],
    ["agent", "Agent"],
  ];

  return (
    <div className="flex flex-col h-full bg-background">
      <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
        <h3 className="font-semibold text-foreground">{form.id ? "Edit Policy" : "New Policy"}</h3>
        <div className="flex gap-2">
          {form.id && (
            <Button variant="outline" size="sm" onClick={onClone} className="gap-1.5 text-amber-600 border-amber-300 hover:bg-amber-50">
              <Copy className="h-3.5 w-3.5" /> Clone
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" onClick={save} disabled={saving || !form.name} className="bg-blue-600 hover:bg-blue-700 gap-1.5">
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {saving ? "Saving..." : "Save to Server"}
          </Button>
        </div>
      </div>

      <div className="flex border-b border-border px-4 flex-shrink-0 overflow-x-auto">
        {TABS.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-3 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${tab === k ? "border-blue-500 text-blue-600" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {l}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {tab === "general" && (
          <>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Policy Name *</label>
              <Input value={form.name || ""} onChange={e => set("name", e.target.value)} placeholder="e.g. Workstation Standard Policy" />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Description</label>
              <textarea value={form.description || ""} onChange={e => set("description", e.target.value)}
                rows={3} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
            </div>
          </>
        )}

        {tab === "antivirus" && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Configure NetLock antivirus engine settings for this policy.</p>
            {[
              ["enabled", "Antivirus Enabled", "Enable the antivirus engine on assigned devices"],
              ["security_center", "Security Centre Integration", "Register with Windows Security Centre"],
              ["check_hourly_signatures", "Hourly Signature Updates", "Check for new signatures every hour"],
              ["scan_archives", "Scan Archives", "Scan compressed archive files (ZIP, RAR, etc.)"],
              ["scan_mails", "Scan Emails", "Scan email messages and attachments"],
              ["block_at_first_seen", "Block At First Seen", "Block unknown files until they are analysed"],
              ["net_filter_incoming_connections", "Filter Incoming Connections", "Monitor and filter incoming network connections"],
              ["parser_http", "HTTP Traffic Inspection", "Parse and inspect HTTP traffic"],
              ["parser_dns", "DNS Inspection", "Inspect DNS queries for threats"],
              ["parser_tls", "TLS Inspection", "Inspect encrypted TLS connections"],
              ["parser_rdp", "RDP Inspection", "Monitor Remote Desktop Protocol sessions"],
              ["controlled_folder_access_enabled", "Controlled Folder Access", "Protect folders from ransomware modifications"],
            ].map(([key, label, desc]) => (
              <div key={key} className="flex items-start gap-3 p-3 bg-muted/50 rounded-lg">
                <button onClick={() => setNested("antivirus_settings", key, !(form.antivirus_settings?.[key]))}
                  className="flex-shrink-0 mt-0.5 text-blue-500 hover:text-blue-600">
                  {form.antivirus_settings?.[key]
                    ? <ToggleRight className="h-5 w-5" />
                    : <ToggleLeft className="h-5 w-5 text-muted-foreground" />}
                </button>
                <div>
                  <p className="text-sm font-medium text-foreground">{label}</p>
                  <p className="text-xs text-muted-foreground">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "patching" && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Windows patch management settings for assigned devices.</p>
            {[
              ["enabled", "Patch Management Enabled", "Enable automated patch management"],
              ["auto_install", "Auto Install Updates", "Automatically install approved patches"],
              ["auto_reboot", "Auto Reboot After Patching", "Reboot devices after patch installation"],
              ["include_drivers", "Include Driver Updates", "Also manage driver updates"],
              ["include_optional", "Include Optional Updates", "Include optional Windows updates"],
            ].map(([key, label, desc]) => (
              <div key={key} className="flex items-start gap-3 p-3 bg-muted/50 rounded-lg">
                <button onClick={() => setNested("patch_management_settings", key, !(form.patch_management_settings?.[key]))}
                  className="flex-shrink-0 mt-0.5 text-blue-500 hover:text-blue-600">
                  {form.patch_management_settings?.[key]
                    ? <ToggleRight className="h-5 w-5" />
                    : <ToggleLeft className="h-5 w-5 text-muted-foreground" />}
                </button>
                <div>
                  <p className="text-sm font-medium text-foreground">{label}</p>
                  <p className="text-xs text-muted-foreground">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "firewall" && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Windows Firewall settings enforced by this policy.</p>
            {[
              ["enabled", "Firewall Enforcement Enabled", "Manage Windows Firewall via this policy"],
              ["block_all_inbound", "Block All Inbound", "Block all inbound connections by default"],
              ["notify_on_block", "Notify on Block", "Show notifications when connections are blocked"],
            ].map(([key, label, desc]) => (
              <div key={key} className="flex items-start gap-3 p-3 bg-muted/50 rounded-lg">
                <button onClick={() => setNested("windows_firewall_settings", key, !(form.windows_firewall_settings?.[key]))}
                  className="flex-shrink-0 mt-0.5 text-blue-500 hover:text-blue-600">
                  {form.windows_firewall_settings?.[key]
                    ? <ToggleRight className="h-5 w-5" />
                    : <ToggleLeft className="h-5 w-5 text-muted-foreground" />}
                </button>
                <div>
                  <p className="text-sm font-medium text-foreground">{label}</p>
                  <p className="text-xs text-muted-foreground">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "agent" && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Agent behaviour settings applied to devices using this policy.</p>
            {[
              ["show_tray_icon", "Show Tray Icon", "Display the NetLock agent icon in the system tray"],
              ["allow_user_disable", "Allow User to Disable", "Permit end users to temporarily disable the agent"],
              ["silent_mode", "Silent Mode", "Run agent without user notifications"],
              ["auto_update_agent", "Auto Update Agent", "Automatically update the agent when new versions are available"],
            ].map(([key, label, desc]) => (
              <div key={key} className="flex items-start gap-3 p-3 bg-muted/50 rounded-lg">
                <button onClick={() => setNested("agent_settings", key, !(form.agent_settings?.[key]))}
                  className="flex-shrink-0 mt-0.5 text-blue-500 hover:text-blue-600">
                  {form.agent_settings?.[key]
                    ? <ToggleRight className="h-5 w-5" />
                    : <ToggleLeft className="h-5 w-5 text-muted-foreground" />}
                </button>
                <div>
                  <p className="text-sm font-medium text-foreground">{label}</p>
                  <p className="text-xs text-muted-foreground">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
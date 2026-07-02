import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Pencil, Trash2, Save, X, Zap, Server, Shield, Mail, ClipboardList, Webhook, Hand } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const TASK_TYPES = [
  { value: "netlock_create_tenant", label: "NetLock — Create Tenant", icon: Server, color: "text-blue-600 bg-blue-50", description: "Auto-create a tenant on the NetLock RMM server using client details. Assigns a default policy." },
  { value: "webroot_create_site", label: "Webroot — Create Site", icon: Shield, color: "text-green-600 bg-green-50", description: "Create a new Webroot GSM site for the client in your reseller console." },
  { value: "send_welcome_email", label: "Send Welcome Email", icon: Mail, color: "text-purple-600 bg-purple-50", description: "Send a customisable welcome email to the client. Supports {company_name}, {first_name}, {email} placeholders." },
  { value: "create_crm_task", label: "Create CRM Task", icon: ClipboardList, color: "text-orange-600 bg-orange-50", description: "Auto-create a CRM follow-up task for the assigned staff member." },
  { value: "custom_webhook", label: "Custom Webhook", icon: Webhook, color: "text-cyan-600 bg-cyan-50", description: "POST client/product data to any external URL (Zapier, Make, your own API)." },
  { value: "manual", label: "Manual Step", icon: Hand, color: "text-slate-600 bg-slate-50", description: "A checklist item that staff must complete manually. Shows instructions in the provisioning panel." },
];

const CONFIG_FIELDS = {
  netlock_create_tenant: [
    { key: "tenant_name_override", label: "Tenant Name Override", placeholder: "Leave blank to use client company name", type: "text" },
    { key: "policy_name", label: "Default Policy Name", placeholder: "Remote(NoAuth) + Monitoring", type: "text" },
  ],
  webroot_create_site: [
    { key: "site_name_override", label: "Site Name Override", placeholder: "Leave blank to use client company name", type: "text" },
    { key: "seats", label: "Default Seats", placeholder: "5", type: "number" },
  ],
  send_welcome_email: [
    { key: "subject", label: "Email Subject", placeholder: "Welcome to your new service!", type: "text" },
    { key: "body", label: "Email Body", placeholder: "Dear {company_name},\n\nYour service is now active...", type: "textarea" },
  ],
  create_crm_task: [
    { key: "title", label: "Task Title", placeholder: "Service provisioned — follow up", type: "text" },
    { key: "task_type", label: "Task Type", placeholder: "Onboarding", type: "text" },
    { key: "priority", label: "Priority", placeholder: "High", type: "text" },
    { key: "due_days", label: "Due in (days)", placeholder: "1", type: "number" },
    { key: "notes", label: "Notes", placeholder: "Auto-created after provisioning...", type: "textarea" },
  ],
  custom_webhook: [
    { key: "url", label: "Webhook URL", placeholder: "https://hooks.zapier.com/...", type: "text" },
    { key: "method", label: "HTTP Method", placeholder: "POST", type: "text" },
  ],
  manual: [
    { key: "instructions", label: "Instructions for Staff", placeholder: "Log into the portal and create the account...", type: "textarea" },
  ],
};

const defaultTask = { name: "", description: "", task_type: "netlock_create_tenant", config: {}, is_active: true, category: "" };

export default function ServiceProvisioningManager() {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // null | task object
  const [saving, setSaving] = useState(false);

  useEffect(() => { load(); }, []);

  const load = async () => {
    setLoading(true);
    const t = await base44.entities.ProvisioningTask.list().catch(() => []);
    setTasks(t);
    setLoading(false);
  };

  const save = async () => {
    if (!editing?.name || !editing?.task_type) return;
    setSaving(true);
    if (editing.id) {
      await base44.entities.ProvisioningTask.update(editing.id, editing);
    } else {
      await base44.entities.ProvisioningTask.create(editing);
    }
    setSaving(false);
    setEditing(null);
    load();
  };

  const remove = async (id) => {
    if (!confirm("Delete this provisioning task?")) return;
    await base44.entities.ProvisioningTask.delete(id);
    load();
  };

  const setConfig = (key, value) => {
    setEditing(e => ({ ...e, config: { ...(e.config || {}), [key]: value } }));
  };

  const typeInfo = (v) => TASK_TYPES.find(t => t.value === v);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Service Provisioning Tasks</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Build a library of automation tasks that run when a Subscription or Trial product is sold/invoiced.</p>
        </div>
        <Button size="sm" onClick={() => setEditing({ ...defaultTask })}>
          <Plus className="h-4 w-4 mr-1" /> New Task
        </Button>
      </div>

      {/* Task type reference */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {TASK_TYPES.map(t => {
          const Icon = t.icon;
          return (
            <div key={t.value} className="flex items-start gap-3 p-3 rounded-xl border border-border bg-card">
              <div className={`h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0 ${t.color}`}>
                <Icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-semibold text-foreground">{t.label}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{t.description}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Task list */}
      {loading ? (
        <div className="text-center py-8 text-muted-foreground">Loading...</div>
      ) : tasks.length === 0 ? (
        <div className="text-center py-10 text-muted-foreground border border-dashed border-border rounded-xl">
          <Zap className="h-8 w-8 mx-auto mb-2 opacity-30" />
          <p className="text-sm">No provisioning tasks yet. Create your first one above.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {tasks.map(task => {
            const info = typeInfo(task.task_type);
            const Icon = info?.icon || Zap;
            return (
              <div key={task.id} className={`flex items-center gap-4 p-4 rounded-xl border border-border bg-card ${!task.is_active ? "opacity-50" : ""}`}>
                <div className={`h-9 w-9 rounded-lg flex items-center justify-center flex-shrink-0 ${info?.color || "bg-muted text-muted-foreground"}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground">{task.name}</p>
                  <p className="text-xs text-muted-foreground">{info?.label}{task.description ? ` — ${task.description}` : ""}</p>
                </div>
                {task.category && <span className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">{task.category}</span>}
                <span className={`text-xs px-2 py-0.5 rounded-full ${task.is_active ? "bg-green-100 text-green-700" : "bg-muted text-muted-foreground"}`}>
                  {task.is_active ? "Active" : "Inactive"}
                </span>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditing({ ...task })}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-600 hover:bg-red-50" onClick={() => remove(task.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <h3 className="text-base font-semibold text-foreground">{editing.id ? "Edit" : "New"} Provisioning Task</h3>
              <button onClick={() => setEditing(null)} className="text-muted-foreground hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="px-6 py-4 space-y-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Task Name *</label>
                <Input value={editing.name} onChange={e => setEditing(ed => ({ ...ed, name: e.target.value }))} placeholder="e.g. Create NetLock Tenant" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Task Type *</label>
                <select value={editing.task_type} onChange={e => setEditing(ed => ({ ...ed, task_type: e.target.value, config: {} }))}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {TASK_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <p className="text-xs text-muted-foreground mt-1">{typeInfo(editing.task_type)?.description}</p>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Description</label>
                <Input value={editing.description || ""} onChange={e => setEditing(ed => ({ ...ed, description: e.target.value }))} placeholder="What does this task do?" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Category <span className="text-muted-foreground/60">(optional grouping)</span></label>
                <Input value={editing.category || ""} onChange={e => setEditing(ed => ({ ...ed, category: e.target.value }))} placeholder="e.g. Security, RMM, Onboarding" />
              </div>

              {/* Config fields */}
              {(CONFIG_FIELDS[editing.task_type] || []).length > 0 && (
                <div className="space-y-3 pt-2 border-t border-border">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Configuration</p>
                  {(CONFIG_FIELDS[editing.task_type] || []).map(field => (
                    <div key={field.key}>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">{field.label}</label>
                      {field.type === "textarea" ? (
                        <textarea
                          value={editing.config?.[field.key] || ""}
                          onChange={e => setConfig(field.key, e.target.value)}
                          placeholder={field.placeholder}
                          rows={3}
                          className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none"
                        />
                      ) : (
                        <Input
                          type={field.type}
                          value={editing.config?.[field.key] || ""}
                          onChange={e => setConfig(field.key, field.type === "number" ? parseFloat(e.target.value) || "" : e.target.value)}
                          placeholder={field.placeholder}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <input type="checkbox" id="task_active" checked={editing.is_active} onChange={e => setEditing(ed => ({ ...ed, is_active: e.target.checked }))} className="rounded" />
                <label htmlFor="task_active" className="text-sm text-foreground">Active (visible in product provisioning library)</label>
              </div>
            </div>
            <div className="flex gap-2 justify-end px-6 py-4 border-t border-border">
              <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              <Button onClick={save} disabled={saving || !editing.name}>
                <Save className="h-4 w-4 mr-1" /> {saving ? "Saving..." : "Save Task"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
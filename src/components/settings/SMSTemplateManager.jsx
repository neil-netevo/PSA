import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Edit2, MessageSquare, CheckCircle2, XCircle, ChevronRight, Eye, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const TEMPLATE_TYPES = [
  { value: "general", label: "General", description: "Free-form SMS templates for manual use" },
  { value: "ticket_status", label: "Ticket Workflow Status", description: "Auto-sent when a ticket moves to a specific workflow step" },
  { value: "invoice", label: "Invoice", description: "SMS templates for invoice reminders and notifications" },
];

const ALL_VARIABLES = [
  { var: "{{client_name}}", desc: "Client company name" },
  { var: "{{client_first_name}}", desc: "Client first name" },
  { var: "{{client_last_name}}", desc: "Client last name" },
  { var: "{{client_phone}}", desc: "Client phone number" },
  { var: "{{client_email}}", desc: "Client email" },
  { var: "{{contact_name}}", desc: "Contact name" },
  { var: "{{company_name}}", desc: "Your company name" },
  { var: "{{ticket_number}}", desc: "Ticket number" },
  { var: "{{ticket_ref}}", desc: "Ticket reference / title" },
  { var: "{{ticket_title}}", desc: "Ticket subject" },
  { var: "{{ticket_status}}", desc: "Current status" },
  { var: "{{ticket_priority}}", desc: "Ticket priority" },
  { var: "{{ticket_description}}", desc: "Ticket description / issue" },
  { var: "{{due_date}}", desc: "Due date" },
  { var: "{{asset_name}}", desc: "Device / asset name" },
  { var: "{{asset_type}}", desc: "Asset type (e.g. Laptop, Phone)" },
  { var: "{{asset_make}}", desc: "Asset manufacturer / make" },
  { var: "{{asset_model}}", desc: "Asset model number" },
  { var: "{{asset_model_no}}", desc: "Asset model number (alias)" },
  { var: "{{asset_serial}}", desc: "Asset serial number" },
  { var: "{{items_left}}", desc: "Items/parts left to complete (from ticket parts list)" },
  { var: "{{assigned_to}}", desc: "Assigned technician" },
  { var: "{{ticket_url}}", desc: "Link to ticket" },
  { var: "{{invoice_number}}", desc: "Invoice number" },
  { var: "{{invoice_total}}", desc: "Total amount" },
  { var: "{{invoice_due_date}}", desc: "Invoice payment due date" },
  { var: "{{amount_outstanding}}", desc: "Amount still owed" },
];

function getVariables() {
  return ALL_VARIABLES;
}

const MAX_SMS_LENGTH = 160;
const BLANK = { name: "", template_type: "general", trigger_status: "", body: "", is_active: true };

export default function SMSTemplateManager({ statuses = [] }) {
  const invoiceStatuses = statuses.filter(s => s.category === "Invoice");
  const [workflowSteps, setWorkflowSteps] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [previewing, setPreviewing] = useState(null);
  const [activeType, setActiveType] = useState("general");
  const [saving, setSaving] = useState(false);

  useEffect(() => { load(); }, []);

  const load = () => {
    base44.entities.SMSTemplate.list().then(t => { setTemplates(t); setLoading(false); });
    base44.entities.WorkflowTemplate.list().then(workflows => {
      const steps = workflows
        .filter(w => w.is_active)
        .flatMap(w => (w.steps || []).map(s => ({ name: s.name, workflow: w.name })));
      // Deduplicate by name
      const unique = [...new Map(steps.map(s => [s.name, s])).values()];
      setWorkflowSteps(unique);
    }).catch(() => {});
  };

  const startNew = () => setEditing({ ...BLANK, template_type: activeType });

  const save = async () => {
    setSaving(true);
    if (editing.id) {
      await base44.entities.SMSTemplate.update(editing.id, editing);
    } else {
      await base44.entities.SMSTemplate.create(editing);
    }
    setSaving(false);
    setEditing(null);
    load();
  };

  const remove = async (id) => {
    if (!confirm("Delete this template?")) return;
    await base44.entities.SMSTemplate.delete(id);
    load();
  };

  const toggleActive = async (t) => {
    await base44.entities.SMSTemplate.update(t.id, { is_active: !t.is_active });
    load();
  };

  const insertVariable = (v) => {
    setEditing(prev => ({ ...prev, body: (prev.body || "") + v }));
  };

  const filtered = templates.filter(t => t.template_type === activeType);

  if (editing) {
    const variables = getVariables();
    const charCount = (editing.body || "").length;
    const smsCount = Math.ceil(charCount / MAX_SMS_LENGTH) || 1;

    return (
      <div className="max-w-2xl space-y-5">
        <div className="flex items-center gap-2">
          <button onClick={() => setEditing(null)} className="text-muted-foreground hover:text-foreground text-sm">← Back</button>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-foreground font-medium">{editing.id ? "Edit SMS Template" : "New SMS Template"}</span>
        </div>

        <div className="bg-card border border-border rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Template Name</label>
              <Input value={editing.name} onChange={e => setEditing(v => ({ ...v, name: e.target.value }))} placeholder="e.g. New Ticket Notification" />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Type</label>
              <select value={editing.template_type} onChange={e => setEditing(v => ({ ...v, template_type: e.target.value, trigger_status: "" }))}
                className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
                {TEMPLATE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
          </div>

          {(editing.template_type === "ticket_status" || editing.template_type === "invoice") && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Trigger Status</label>
              <select value={editing.trigger_status} onChange={e => setEditing(v => ({ ...v, trigger_status: e.target.value }))}
                className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
                <option value="">— Select a workflow step —</option>
                {(editing.template_type === "invoice" ? invoiceStatuses.map(s => ({ name: s.name, workflow: "" })) : workflowSteps).map((s, i) => (
                  <option key={i} value={s.name}>{s.name}{s.workflow ? ` (${s.workflow})` : ""}</option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground mt-1">This SMS will be sent automatically when the status changes to this value.</p>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-muted-foreground">Message Body</label>
              <span className={`text-xs font-mono ${charCount > MAX_SMS_LENGTH ? "text-orange-500" : "text-muted-foreground"}`}>
                {charCount} chars · {smsCount} SMS
              </span>
            </div>
            <textarea
              value={editing.body}
              onChange={e => setEditing(v => ({ ...v, body: e.target.value }))}
              placeholder="Type your SMS message here. Keep it concise — 160 chars = 1 SMS credit."
              rows={5}
              className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          {/* Variables */}
          <div className="bg-muted/50 border border-border rounded-lg p-3">
            <p className="text-xs font-semibold text-muted-foreground mb-2">Available Variables (click to insert)</p>
            <div className="flex flex-wrap gap-2">
              {variables.map(v => (
                <button key={v.var} title={v.desc} onClick={() => insertVariable(v.var)}
                  className="px-2 py-1 bg-card border border-border rounded text-xs font-mono text-primary hover:bg-primary/10 transition-colors">
                  {v.var}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
            <input type="checkbox" checked={editing.is_active} onChange={e => setEditing(v => ({ ...v, is_active: e.target.checked }))} className="rounded" />
            Active
          </label>
        </div>

        <div className="flex gap-2">
          <Button onClick={save} disabled={saving || !editing.name || !editing.body} className="bg-primary hover:bg-primary/90">
            {saving ? "Saving..." : "Save Template"}
          </Button>
          <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-5">
      {/* Preview Modal */}
      {previewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setPreviewing(null)}>
          <div className="bg-card border border-border rounded-xl shadow-xl max-w-sm w-full mx-4 p-5" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-green-500" /> {previewing.name}
              </h3>
              <button onClick={() => setPreviewing(null)} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
            </div>
            {previewing.trigger_status && (
              <div className="mb-3 px-2 py-1 rounded-full bg-green-500/10 text-green-600 text-xs font-medium inline-flex">
                Triggers on: {previewing.trigger_status}
              </div>
            )}
            {/* SMS bubble preview */}
            <div className="bg-muted/50 rounded-xl p-4">
              <div className="bg-green-500 text-white text-sm rounded-2xl rounded-bl-sm px-4 py-3 max-w-[85%] ml-auto whitespace-pre-wrap leading-relaxed shadow-sm">
                {previewing.body || <span className="italic opacity-70">No message body</span>}
              </div>
              <p className="text-xs text-muted-foreground text-right mt-2">{(previewing.body || "").length} chars · {Math.ceil((previewing.body || "").length / 160) || 1} SMS</p>
            </div>
            <p className="text-xs text-muted-foreground mt-3">Variables shown as-is; they will be replaced with real data when sent.</p>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-green-500" /> SMS Templates
        </h2>
        <Button size="sm" onClick={startNew} className="bg-primary hover:bg-primary/90">
          <Plus className="h-4 w-4 mr-1" /> New Template
        </Button>
      </div>

      {/* Type tabs */}
      <div className="flex gap-1 border-b border-border">
        {TEMPLATE_TYPES.map(t => (
          <button key={t.value} onClick={() => setActiveType(t.value)}
            className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${activeType === t.value ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {t.label}
          </button>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">{TEMPLATE_TYPES.find(t => t.value === activeType)?.description}</p>

      {loading ? (
        <div className="text-muted-foreground text-sm text-center py-8">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="bg-card border border-dashed border-border rounded-xl p-8 text-center">
          <MessageSquare className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">No templates yet. Click <strong>New Template</strong> to create one.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(t => (
            <div key={t.id} className="bg-card border border-border rounded-xl px-4 py-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-foreground truncate">{t.name}</p>
                  {t.template_type === "ticket_status" && t.trigger_status && (
                    <span className="px-2 py-0.5 rounded-full bg-green-500/10 text-green-600 text-xs font-medium flex-shrink-0">→ {t.trigger_status}</span>
                  )}
                  {!t.is_active && <span className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-xs">Inactive</span>}
                </div>
                <p className="text-xs text-muted-foreground truncate mt-0.5">{t.body}</p>
              </div>
              <button onClick={() => toggleActive(t)} title={t.is_active ? "Disable" : "Enable"} className="text-muted-foreground hover:text-foreground flex-shrink-0">
                {t.is_active ? <CheckCircle2 className="h-4 w-4 text-green-500" /> : <XCircle className="h-4 w-4 text-muted-foreground" />}
              </button>
              <button onClick={() => setPreviewing(t)} title="Preview" className="text-muted-foreground hover:text-green-600 flex-shrink-0"><Eye className="h-4 w-4" /></button>
              <button onClick={() => setEditing(t)} className="text-muted-foreground hover:text-primary flex-shrink-0"><Edit2 className="h-4 w-4" /></button>
              <button onClick={() => remove(t.id)} className="text-muted-foreground hover:text-red-500 flex-shrink-0"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
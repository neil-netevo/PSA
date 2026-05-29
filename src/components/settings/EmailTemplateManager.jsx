import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Edit2, Mail, CheckCircle2, XCircle, ChevronRight, Paperclip, Eye, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ReactQuill from "react-quill";

const TEMPLATE_TYPES = [
  { value: "general", label: "General", description: "Free-form templates for manual use (e.g. late payment, welcome)" },
  { value: "ticket_status", label: "Ticket Workflow Status", description: "Auto-sent when a ticket moves to a specific workflow step" },
  { value: "invoice", label: "Invoice", description: "Templates for invoice-related emails (e.g. overdue reminder)" },
  { value: "invoice_reminder", label: "Invoice Reminder", description: "Automatically sent to clients with unpaid overdue invoices after a set number of days past due date. Runs daily." },
];

const ALL_VARIABLES = [
  { var: "{{client_name}}", desc: "Client company name" },
  { var: "{{invoice_list_html}}", desc: "HTML table of all qualifying overdue invoices (invoice_reminder only)" },
  { var: "{{days_overdue}}", desc: "Number of days the invoice is overdue" },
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

const BLANK = { name: "", template_type: "general", trigger_status: "", subject: "", body: "", is_active: true, attach_invoice_pdf: false, reminder_days_after_due: 30, reminder_repeat_every_days: 0 };

export default function EmailTemplateManager({ statuses = [] }) {
  const invoiceStatuses = statuses.filter(s => s.category === "Invoice");
  const [workflowSteps, setWorkflowSteps] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // null = list view, object = edit view
  const [previewing, setPreviewing] = useState(null);
  const [activeType, setActiveType] = useState("general");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    load();
  }, []);

  const load = () => {
    base44.entities.EmailTemplate.list().then(t => { setTemplates(t); setLoading(false); });
    base44.entities.WorkflowTemplate.list().then(workflows => {
      const steps = workflows
        .filter(w => w.is_active)
        .flatMap(w => (w.steps || []).map(s => ({ name: s.name, workflow: w.name })));
      const unique = [...new Map(steps.map(s => [s.name, s])).values()];
      setWorkflowSteps(unique);
    }).catch(() => {});
  };

  const startNew = () => {
    setEditing({ ...BLANK, template_type: activeType });
  };

  const save = async () => {
    setSaving(true);
    if (editing.id) {
      await base44.entities.EmailTemplate.update(editing.id, editing);
    } else {
      await base44.entities.EmailTemplate.create(editing);
    }
    setSaving(false);
    setEditing(null);
    load();
  };

  const remove = async (id) => {
    if (!confirm("Delete this template?")) return;
    await base44.entities.EmailTemplate.delete(id);
    load();
  };

  const toggleActive = async (t) => {
    await base44.entities.EmailTemplate.update(t.id, { is_active: !t.is_active });
    load();
  };

  const filtered = templates.filter(t => t.template_type === activeType);

  if (editing) {
    const variables = getVariables();
    return (
      <div className="max-w-3xl space-y-5">
        <div className="flex items-center gap-2">
          <button onClick={() => setEditing(null)} className="text-muted-foreground hover:text-foreground text-sm">← Back</button>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-foreground font-medium">{editing.id ? "Edit Template" : "New Template"}</span>
        </div>

        <div className="bg-card border border-border rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Template Name</label>
              <Input value={editing.name} onChange={e => setEditing(v => ({ ...v, name: e.target.value }))} placeholder="e.g. Late Payment Reminder" />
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
              <p className="text-xs text-muted-foreground mt-1">This email will be sent automatically when the status changes to this value.</p>
            </div>
          )}

          {editing.template_type === "invoice_reminder" && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 space-y-4">
              <p className="text-xs font-semibold text-blue-800">Reminder Schedule — runs automatically every day at 8am</p>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Send reminder <strong>N days after due date</strong></label>
                  <Input
                    type="number"
                    min="1"
                    value={editing.reminder_days_after_due ?? 30}
                    onChange={e => setEditing(v => ({ ...v, reminder_days_after_due: parseInt(e.target.value) || 30 }))}
                    className="bg-white"
                  />
                  <p className="text-xs text-muted-foreground mt-1">e.g. 30 = send when invoice is 30 days overdue</p>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Then repeat every <strong>N days</strong> (0 = no repeat)</label>
                  <Input
                    type="number"
                    min="0"
                    value={editing.reminder_repeat_every_days ?? 0}
                    onChange={e => setEditing(v => ({ ...v, reminder_repeat_every_days: parseInt(e.target.value) || 0 }))}
                    className="bg-white"
                  />
                  <p className="text-xs text-muted-foreground mt-1">e.g. 14 = re-send every 14 days while still unpaid</p>
                </div>
              </div>
              <p className="text-xs text-blue-700">
                <strong>How it works:</strong> Every morning, the system checks all unpaid/overdue invoices. Clients with matching outstanding invoices receive one email listing all qualifying invoices. Use <code>{"{{invoice_list_html}}"}</code> in the body for a formatted table.
              </p>
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Subject</label>
            <Input value={editing.subject} onChange={e => setEditing(v => ({ ...v, subject: e.target.value }))} placeholder="e.g. Your ticket {{ticket_number}} has been updated" />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Body</label>
            <div className="border border-border rounded-lg overflow-hidden">
              <ReactQuill
                value={editing.body}
                onChange={val => setEditing(v => ({ ...v, body: val }))}
                theme="snow"
                style={{ minHeight: 200 }}
              />
            </div>
          </div>

          {/* Variables reference */}
          <div className="bg-muted/50 border border-border rounded-lg p-3">
            <p className="text-xs font-semibold text-muted-foreground mb-2">Available Variables</p>
            <div className="flex flex-wrap gap-2">
              {variables.map(v => (
                <div key={v.var} className="flex items-center gap-0.5">
                  <button title={`Insert into subject: ${v.desc}`}
                    onClick={() => setEditing(prev => ({ ...prev, subject: (prev.subject || "") + v.var }))}
                    className="px-2 py-1 bg-card border border-border rounded-l text-xs font-mono text-blue-600 hover:bg-blue-50 transition-colors border-r-0">
                    S
                  </button>
                  <button title={`Insert into body: ${v.desc}`}
                    onClick={() => setEditing(prev => ({ ...prev, body: (prev.body || "") + v.var }))}
                    className="px-2 py-1 bg-card border border-border rounded-r text-xs font-mono text-primary hover:bg-primary/10 transition-colors">
                    {v.var}
                  </button>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-2">Click <strong>S</strong> to insert into subject, or the variable name to insert into body.</p>
          </div>

          <div className="flex items-center gap-4 flex-wrap">
            <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
              <input type="checkbox" checked={editing.is_active} onChange={e => setEditing(v => ({ ...v, is_active: e.target.checked }))} className="rounded" />
              Active
            </label>
            {(editing.template_type === "invoice" || editing.template_type === "invoice_reminder") && (
              <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
                <input type="checkbox" checked={!!editing.attach_invoice_pdf} onChange={e => setEditing(v => ({ ...v, attach_invoice_pdf: e.target.checked }))} className="rounded" />
                Attach Invoice PDF(s) to this email
              </label>
            )}
          </div>
        </div>

        <div className="flex gap-2">
          <Button onClick={save} disabled={saving || !editing.name || !editing.subject || !editing.body} className="bg-primary hover:bg-primary/90">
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
          <div className="bg-card border border-border rounded-xl shadow-xl max-w-2xl w-full mx-4 flex flex-col max-h-[80vh]" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-border flex-shrink-0">
              <div>
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Mail className="h-4 w-4 text-primary" /> {previewing.name}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">Subject: {previewing.subject}</p>
              </div>
              <button onClick={() => setPreviewing(null)} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
            </div>
            {previewing.trigger_status && (
              <div className="px-5 pt-3 flex-shrink-0">
                <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-medium">Triggers on: {previewing.trigger_status}</span>
              </div>
            )}
            <div className="overflow-y-auto flex-1 px-5 py-4">
              {/* Email preview */}
              <div className="bg-white border border-border rounded-lg p-5 text-sm text-gray-800 leading-relaxed">
                <div className="border-b border-gray-200 pb-3 mb-4">
                  <p className="text-xs text-gray-500 mb-1">Subject</p>
                  <p className="font-semibold text-gray-900">{previewing.subject}</p>
                </div>
                <div
                  className="prose prose-sm max-w-none"
                  dangerouslySetInnerHTML={{ __html: previewing.body || "<em>No body content</em>" }}
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-border flex-shrink-0">
              <p className="text-xs text-muted-foreground">Variables shown as-is; they will be replaced with real data when sent.</p>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
          <Mail className="h-5 w-5 text-primary" /> Email Templates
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

      {/* Description */}
      <p className="text-xs text-muted-foreground">{TEMPLATE_TYPES.find(t => t.value === activeType)?.description}</p>

      {loading ? (
        <div className="text-muted-foreground text-sm text-center py-8">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="bg-card border border-dashed border-border rounded-xl p-8 text-center">
          <Mail className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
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
                    <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-medium flex-shrink-0">→ {t.trigger_status}</span>
                  )}
                  {t.template_type === "invoice_reminder" && (
                    <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 text-xs font-medium flex-shrink-0">
                      {t.reminder_days_after_due ?? 30}d overdue{t.reminder_repeat_every_days > 0 ? ` · every ${t.reminder_repeat_every_days}d` : ""}
                    </span>
                  )}
                  {t.attach_invoice_pdf && <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 text-xs flex items-center gap-1 flex-shrink-0"><Paperclip className="h-3 w-3" />PDF</span>}
                  {!t.is_active && <span className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-xs">Inactive</span>}
                </div>
                <p className="text-xs text-muted-foreground truncate mt-0.5">Subject: {t.subject}</p>
              </div>
              <button onClick={() => toggleActive(t)} title={t.is_active ? "Disable" : "Enable"} className="text-muted-foreground hover:text-foreground flex-shrink-0">
                {t.is_active ? <CheckCircle2 className="h-4 w-4 text-green-500" /> : <XCircle className="h-4 w-4 text-muted-foreground" />}
              </button>
              <button onClick={() => setPreviewing(t)} title="Preview" className="text-muted-foreground hover:text-blue-600 flex-shrink-0"><Eye className="h-4 w-4" /></button>
              <button onClick={() => setEditing(t)} className="text-muted-foreground hover:text-primary flex-shrink-0"><Edit2 className="h-4 w-4" /></button>
              <button onClick={() => remove(t.id)} className="text-muted-foreground hover:text-red-500 flex-shrink-0"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import { isProspect, LOST_REASONS } from "@/lib/prospects";

export default function CRMTaskFormModal({ task, clients: initialClients, onClose, onSave }) {
  const [clients] = useState(initialClients || []);
  const [users, setUsers] = useState([]);
  const [selectedClient, setSelectedClient] = useState(
    task?.client_id ? (initialClients || []).find(c => c.id === task.client_id) || null : null
  );
  const [form, setForm] = useState(task || {
    client_id: "", title: "", task_type: "Follow-up", contact_method: "Phone Call",
    status: "Pending", priority: "Medium", due_date: "", notes: "", outcome: "",
    assigned_to: "", related_entity_type: "None", completed_date: ""
  });
  const TASK_TYPES = ["Contract Renewal", "Trial End", "Onboarding", "Review", "Follow-up", "Milestone", "Not Won", "Custom"];
  const [customType, setCustomType] = useState(!TASK_TYPES.includes(task?.task_type) && task?.task_type ? task.task_type : "");
  const [saving, setSaving] = useState(false);
  const [lostReason, setLostReason] = useState(selectedClient?.lost_reason || "");
  const [saveError, setSaveError] = useState("");
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  // "Not Won" on a prospect's task also marks the prospect Lost, with a reason.
  const losingProspect = form.task_type === "Not Won" && isProspect(selectedClient) && task?.task_type !== "Not Won";

  useEffect(() => {
    base44.functions.invoke("getUsers", {}).then(res => setUsers(res.data?.users || [])).catch(() => {});
  }, []);

  const save = async () => {
    if (losingProspect && !lostReason) { setSaveError("Choose why the prospect was lost."); return; }
    setSaving(true);
    setSaveError("");
    const data = { ...form };
    if (data.status === "Completed" && !data.completed_date) {
      data.completed_date = new Date().toISOString().split("T")[0];
    }
    try {
      if (task?.id) await base44.entities.CRMTask.update(task.id, data);
      else await base44.entities.CRMTask.create(data);
      if (losingProspect) {
        await base44.functions.invoke("prospects", { action: "set_stage", client_id: selectedClient.id, stage: "Lost", lost_reason: lostReason });
      }
    } catch (e) {
      setSaving(false);
      setSaveError(e?.response?.data?.error || e.message);
      return;
    }
    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <h2 className="text-lg font-semibold text-foreground">{task ? "Edit CRM Task" : "New CRM Task"}</h2>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={saving || !form.title || !form.client_id || !form.due_date || (losingProspect && !lostReason)} className="bg-blue-600 hover:bg-blue-700">
              {saving ? "Saving..." : "Save Task"}
            </Button>
            <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Client</label>
            <ClientSearchPicker
              selectedClient={selectedClient}
              onSelect={c => { setSelectedClient(c); set("client_id", c?.id || ""); }}
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Task Type</label>
            <select value={TASK_TYPES.includes(form.task_type) ? form.task_type : "__custom__"}
              onChange={e => {
                if (e.target.value === "__custom__") { set("task_type", customType || ""); }
                else {
                  set("task_type", e.target.value);
                  setCustomType("");
                  if (e.target.value === "Not Won") {
                    setForm(f => ({ ...f, task_type: "Not Won", status: "Cancelled", completed_date: f.completed_date || new Date().toISOString().split("T")[0] }));
                  }
                }
              }}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              {TASK_TYPES.map(t => <option key={t}>{t}</option>)}
              <option value="__custom__">Custom Type...</option>
            </select>
            {(!TASK_TYPES.includes(form.task_type) || form.task_type === "") && (
              <input value={customType} onChange={e => { setCustomType(e.target.value); set("task_type", e.target.value); }}
                placeholder="Enter custom type..."
                className="mt-1 w-full rounded-md bg-background border border-input text-foreground text-xs px-3 py-1.5" />
            )}
          </div>
          {losingProspect && (
            <div className="md:col-span-2 rounded-lg border border-red-200 bg-red-50 p-3">
              <label className="text-xs font-medium text-red-700 mb-1 block">This is a prospect: saving marks them Lost. Why was it lost? *</label>
              <select value={lostReason} onChange={e => setLostReason(e.target.value)}
                className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                <option value="">Choose a reason…</option>
                {LOST_REASONS.map(r => <option key={r}>{r}</option>)}
              </select>
            </div>
          )}
          {saveError && <p className="md:col-span-2 text-sm text-red-600">{saveError}</p>}
          <div className="md:col-span-2">
            <label className="text-xs text-muted-foreground mb-1 block">Title</label>
            <Input value={form.title} onChange={e => set("title", e.target.value)} className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Contact Method</label>
            <select value={form.contact_method} onChange={e => set("contact_method", e.target.value)}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              {["Email", "Phone Call", "SMS", "Meeting", "Video Call"].map(m => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Priority</label>
            <select value={form.priority} onChange={e => set("priority", e.target.value)}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              {["High", "Medium", "Low"].map(p => <option key={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Due Date</label>
            <Input type="date" value={form.due_date} onChange={e => set("due_date", e.target.value)} className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Status</label>
            <select value={form.status} onChange={e => set("status", e.target.value)}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              {["Pending", "In Progress", "Completed", "Snoozed", "Cancelled"].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Assigned To</label>
            <select value={form.assigned_to || ""} onChange={e => set("assigned_to", e.target.value)}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              <option value="">-- Unassigned --</option>
              {users.map(u => (
                <option key={u.id} value={u.full_name || u.email}>{u.full_name || u.email}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Related To</label>
            <select value={form.related_entity_type || "None"} onChange={e => set("related_entity_type", e.target.value)}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              {["Contract", "Ticket", "Invoice", "Quote", "None"].map(r => <option key={r}>{r}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-muted-foreground mb-1 block">Notes / Agenda</label>
            <textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={3}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
          </div>
          {form.status === "Completed" && (
            <div className="md:col-span-2">
              <label className="text-xs text-muted-foreground mb-1 block">Outcome / Call Notes</label>
              <textarea value={form.outcome || ""} onChange={e => set("outcome", e.target.value)} rows={3}
                placeholder="What was discussed, agreed, or actioned..."
                className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
            </div>
          )}
          {form.status === "Snoozed" && (
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Snooze Until</label>
              <Input type="date" value={form.snooze_until || ""} onChange={e => set("snooze_until", e.target.value)} className="text-sm" />
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
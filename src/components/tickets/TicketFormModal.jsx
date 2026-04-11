import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X } from "lucide-react";
import AITicketAssistant from "@/components/tickets/AITicketAssistant";
import TicketComms from "@/components/tickets/TicketComms";
import TicketWorkflow from "@/components/tickets/TicketWorkflow";
import ClientContractPanel from "@/components/tickets/ClientContractPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const WORKSHOP_STATUSES = ["Awaiting Device", "In Diagnosis", "Awaiting Parts", "Repair in Progress", "QC Testing", "Ready for Collection"];
const RMM_STATUSES = ["New", "Assigned", "Waiting on Client", "Escalated", "Resolved"];

const TICKET_TYPES = ["Managed Services", "Break/Fix Onsite", "Workshop Repair", "Internal IT", "Projects", "Onboarding"];

export default function TicketFormModal({ ticket, clients, onClose, onSave }) {
  const [tab, setTab] = useState("details");
  const [selectedClient, setSelectedClient] = useState(null);
  const [form, setForm] = useState(ticket || {
    title: "", description: "", ticket_type: "Break/Fix Onsite", status: "New",
    priority: "Medium", client_id: "", assigned_to: "", workflow_step: ""
  });
  const [saving, setSaving] = useState(false);

  const set = (k, v) => {
    setForm(f => ({ ...f, [k]: v }));
    if (k === "client_id") {
      const c = clients.find(cl => cl.id === v);
      setSelectedClient(c || null);
    }
  };

  useEffect(() => {
    if (ticket?.client_id) {
      const c = clients.find(cl => cl.id === ticket.client_id);
      setSelectedClient(c || null);
    }
  }, []);

  const statuses = form.ticket_type === "Workshop Repair" ? WORKSHOP_STATUSES : RMM_STATUSES;

  useEffect(() => {
    if (!statuses.includes(form.status)) set("status", statuses[0]);
  }, [form.ticket_type]);

  const save = async () => {
    setSaving(true);
    const data = { ...form };
    if (!data.ticket_number) data.ticket_number = `TK${Date.now().toString().slice(-6)}`;
    if (ticket?.id) await base44.entities.Ticket.update(ticket.id, data);
    else await base44.entities.Ticket.create(data);
    setSaving(false);
    onSave();
  };

  const MODAL_TABS = [["details", "Details"], ["workflow", "Workflow"], ["comms", "Communications"]];

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-5xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-800 flex-shrink-0">
          <h2 className="text-lg font-semibold text-white">{ticket ? "Edit Ticket" : "New Ticket"}</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        {/* Tabs */}
        <div className="flex gap-0 px-2 border-b border-slate-800 flex-shrink-0">
          {MODAL_TABS.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-4 py-2.5 text-sm whitespace-nowrap border-b-2 transition-colors ${tab === k ? "border-blue-500 text-blue-400" : "border-transparent text-slate-400 hover:text-white"}`}>
              {l}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {tab === "details" && (
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="text-xs text-slate-400 mb-1 block">Title *</label>
                <Input value={form.title} onChange={e => set("title", e.target.value)} className="bg-slate-800 border-slate-700 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Ticket Type</label>
                <select value={form.ticket_type} onChange={e => set("ticket_type", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                  {TICKET_TYPES.map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Status</label>
                <select value={form.status} onChange={e => set("status", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                  {statuses.map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Priority</label>
                <select value={form.priority} onChange={e => set("priority", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                  {["Critical", "High", "Medium", "Low"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Client</label>
                <select value={form.client_id} onChange={e => set("client_id", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                  <option value="">-- Select Client --</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                </select>
              </div>
              <ClientContractPanel
                clientId={form.client_id}
                ticketPriority={form.priority}
                timeSpentMinutes={form.time_spent_minutes || 0}
                onSLALoaded={(policy, contract) => {
                  if (policy && contract && !ticket?.sla_policy_id) {
                    set("sla_policy_id", contract.sla_policy_id);
                  }
                }}
              />
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Assigned To</label>
                <Input value={form.assigned_to || ""} onChange={e => set("assigned_to", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Due Date</label>
                <Input type="datetime-local" value={form.due_date || ""} onChange={e => set("due_date", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-slate-400 mb-1 block">Description</label>
                <textarea value={form.description || ""} onChange={e => set("description", e.target.value)} rows={4} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2 resize-none" />
              </div>
              <AITicketAssistant
                ticket={form}
                onApplyResolution={(note) => set("description", (form.description ? form.description + "\n\n--- AI Resolution ---\n" : "") + note)}
              />
            </div>
          )}

          {tab === "workflow" && (
            <div className="p-4">
              <TicketWorkflow
                ticketType={form.ticket_type}
                currentStep={form.workflow_step}
                onStepChange={step => { set("workflow_step", step); set("status", step); }}
              />
            </div>
          )}

          {tab === "comms" && (
            <div className="p-4">
              <TicketComms ticketId={ticket?.id} ticket={form} client={selectedClient} />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 p-4 border-t border-slate-800 flex-shrink-0">
          <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
          <Button onClick={save} disabled={saving || !form.title} className="bg-blue-600 hover:bg-blue-700">
            {saving ? "Saving..." : "Save Ticket"}
          </Button>
        </div>
      </div>
    </div>
  );
}
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Plus, RefreshCw, Trash2, ToggleLeft, ToggleRight, Calendar, FileText, ChevronUp, ChevronDown, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import RecurringScheduleFormModal from "@/components/recurring/RecurringScheduleFormModal";
import InvoiceFormModal from "@/components/invoices/InvoiceFormModal";

const FREQ_COLORS = {
  Daily: "bg-purple-100 text-purple-700",
  Weekly: "bg-blue-100 text-blue-700",
  Monthly: "bg-green-100 text-green-700",
  Annually: "bg-orange-100 text-orange-700",
};

export default function RecurringSchedules() {
  const navigate = useNavigate();
  const [schedules, setSchedules] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editSchedule, setEditSchedule] = useState(null);
  const [generatingInvoice, setGeneratingInvoice] = useState(null); // schedule being used to generate invoice
  const [newInvoice, setNewInvoice] = useState(null); // newly created invoice to edit
  const [editingTemplate, setEditingTemplate] = useState(null); // template invoice being edited
  const [sortField, setSortField] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const [deleteConfirm, setDeleteConfirm] = useState(null); // schedule pending deletion confirmation
  const [deletingScheduleId, setDeletingScheduleId] = useState(null); // schedule being deleted

  const load = async () => {
    setLoading(true);
    try {
      const data = await base44.entities.RecurringSchedule.list("-created_date");
      setSchedules(data);
      const clientIds = [...new Set(data.map(s => s.client_id).filter(Boolean))];
      const cl = clientIds.length > 0 ? await base44.entities.Client.list() : [];
      setClients(cl);
    } finally {
      setLoading(false);
    }
  };

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "—";

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  const sortedSchedules = [...schedules].sort((a, b) => {
    let aVal = a[sortField];
    let bVal = b[sortField];
    if (!aVal) aVal = "";
    if (!bVal) bVal = "";
    if (typeof aVal === "string") aVal = aVal.toLowerCase();
    if (typeof bVal === "string") bVal = bVal.toLowerCase();
    const cmp = aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
    return sortDir === "asc" ? cmp : -cmp;
  });

  const SortHeader = ({ field, label }) => (
    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:bg-muted/70 transition-colors" onClick={() => handleSort(field)}>
      <div className="flex items-center gap-1.5">
        {label}
        {sortField === field && (sortDir === "asc" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />)}
      </div>
    </th>
  );

  useEffect(() => { load(); }, []);

  const toggleActive = async (s) => {
    await base44.entities.RecurringSchedule.update(s.id, { is_active: !s.is_active });
    load();
  };

  const deleteSchedule = async (schedule) => {
    // Check if schedule items contain subscriptions
    const hasSubscription = (schedule.line_items || []).some(item => {
      const text = `${item.description || ""} ${item.short_description || ""}`.toLowerCase();
      return ["subscription", "recurring", "licence", "license", "hosted", "hosting", "support contract", "maintenance", "retainer", "saas", "managed"].some(kw => text.includes(kw));
    });

    if (hasSubscription) {
      setDeleteConfirm(schedule);
    } else {
      if (!confirm("Delete this recurring schedule?")) return;
      await base44.entities.RecurringSchedule.delete(schedule.id);
      load();
    }
  };

  const confirmDelete = async (schedule) => {
    setDeletingScheduleId(schedule.id);
    try {
      // Call backend to remove subscription from integrated app
      await base44.functions.invoke("deleteSubscriptionFromIntegration", {
        schedule_id: schedule.id,
        line_items: schedule.line_items || [],
      });
      // Delete the schedule
      await base44.entities.RecurringSchedule.delete(schedule.id);
      setDeleteConfirm(null);
      load();
    } catch (err) {
      alert(`Error deleting subscription: ${err.message}`);
      setDeletingScheduleId(null);
    }
  };

  const editTemplateInvoice = async (s) => {
    if (s.reference_entity_type !== "Invoice") return;
    if (!s.reference_entity_id) {
      alert("This schedule has no template invoice. Please edit the schedule and select a source invoice first.");
      return;
    }
    const templates = await base44.entities.Invoice.filter({ id: s.reference_entity_id });
    const original = templates[0];
    if (!original) { alert("Template invoice not found. It may have been deleted."); return; }

    // If the original has been paid or has payments, create a clean copy to use as the template
    const needsCopy = original.status === "Paid" || original.status === "Partial" ||
      (original.payments && original.payments.length > 0) || (original.amount_paid && original.amount_paid > 0);

    if (needsCopy) {
      const res = await base44.functions.invoke("getNextInvoiceNumber", {});
      const invoiceNumber = res.data?.invoice_number || `TMPL-${Date.now().toString().slice(-6)}`;
      const copy = await base44.entities.Invoice.create({
        ...original,
        id: undefined,
        invoice_number: "",
        invoice_date: "",
        due_date: "",
        status: "Draft",
        amount_paid: 0,
        payments: [],
        payment_audit_log: [],
        is_recurring: true,
        recurring_schedule_id: s.id,
        source_type: "Recurring",
      });
      // Update the schedule to point to the new clean template
      await base44.entities.RecurringSchedule.update(s.id, { reference_entity_id: copy.id });
      await load();
      setEditingTemplate(copy);
    } else {
      setEditingTemplate({ ...original, invoice_number: "", invoice_date: "", due_date: "" });
    }
  };

  const generateInvoiceFromSchedule = async (s) => {
    if (s.reference_entity_type !== "Invoice") {
      alert("Only Invoice-type schedules can generate invoices here.");
      return;
    }
    if (!s.reference_entity_id) {
      alert("This schedule has no template invoice. Please edit the schedule and select a source invoice first.");
      return;
    }
    setGeneratingInvoice(s.id);
    try {
      // Load the template invoice
      const templates = await base44.entities.Invoice.filter({ id: s.reference_entity_id });
      const template = templates[0];
      if (!template) { alert("Template invoice not found. It may have been deleted."); setGeneratingInvoice(null); return; }
      // Get next invoice number
      const res = await base44.functions.invoke("getNextInvoiceNumber", {});
      const invoiceNumber = res.data?.invoice_number || `INV-${Date.now().toString().slice(-6)}`;
      const today = new Date().toISOString().split("T")[0];
      // Build new invoice from template (strip id, dates, status)
       const created = await base44.entities.Invoice.create({
         client_id: template.client_id,
         invoice_number: invoiceNumber,
         invoice_date: today,
         due_date: template.due_date || "",
         status: "Draft",
         items: template.items || [],
         subtotal: template.subtotal || 0,
         vat_amount: template.vat_amount || 0,
         total: template.total || 0,
         payment_terms: template.payment_terms || "",
         notes: template.notes || "",
         client_po_ref: template.client_po_ref || "",
         amount_paid: 0,
         payments: [],
         payment_audit_log: [],
         source_type: "Recurring",
         recurring_schedule_id: s.id,
         is_recurring: true,
       });
      setNewInvoice(created);
    } finally {
      setGeneratingInvoice(null);
    }
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <RefreshCw className="h-6 w-6 text-primary" /> Recurring Schedules
        </h1>
        <Button size="sm" className="bg-primary hover:bg-primary/90"
          onClick={() => { setEditSchedule(null); setShowModal(true); }}>
          <Plus className="h-4 w-4 mr-1" /> New Schedule
        </Button>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              <SortHeader field="name" label="Name" />
              <SortHeader field="client_id" label="Client" />
              <SortHeader field="reference_entity_type" label="Type" />
              <SortHeader field="frequency" label="Frequency" />
              <SortHeader field="start_date" label="Start Date" />
              <SortHeader field="next_run_date" label="Next Run" />
              <SortHeader field="last_run_date" label="Last Run" />
              <SortHeader field="is_active" label="Status" />
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} className="text-center py-12 text-muted-foreground">Loading...</td></tr>
            ) : schedules.length === 0 ? (
              <tr>
                <td colSpan={9} className="text-center py-16">
                  <Calendar className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                  <p className="text-muted-foreground">No recurring schedules yet</p>
                  <Button size="sm" className="mt-3 bg-primary hover:bg-primary/90"
                    onClick={() => { setEditSchedule(null); setShowModal(true); }}>
                    <Plus className="h-4 w-4 mr-1" /> Create First Schedule
                  </Button>
                </td>
              </tr>
            ) : sortedSchedules.map(s => (
              <tr key={s.id} className="border-b border-border hover:bg-muted/50 cursor-pointer"
                onDoubleClick={() => { setEditSchedule(s); setShowModal(true); }}>
                <td className="px-4 py-3 font-medium text-foreground">{s.name}</td>
                <td className="px-4 py-3 text-muted-foreground text-sm cursor-pointer hover:text-primary hover:underline" onClick={() => navigate(`/clients/${s.client_id}`)}>{getClientName(s.client_id)}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${s.reference_entity_type === 'Invoice' ? 'bg-green-100 text-green-700' : 'bg-primary/10 text-primary'}`}>
                    {s.reference_entity_type}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${FREQ_COLORS[s.frequency] || 'bg-muted text-muted-foreground'}`}>
                    {s.interval > 1 ? `Every ${s.interval} ` : ''}{s.frequency}
                  </span>
                </td>
                <td className="px-4 py-3 text-muted-foreground">{s.start_date}</td>
                <td className="px-4 py-3 text-foreground font-medium">{s.next_run_date}</td>
                <td className="px-4 py-3 text-muted-foreground">{s.last_run_date || '—'}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${s.is_active ? 'bg-green-100 text-green-700' : 'bg-muted text-muted-foreground'}`}>
                    {s.is_active ? 'Active' : 'Paused'}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" className="h-7 text-xs"
                      onClick={() => { setEditSchedule(s); setShowModal(true); }}>Edit</Button>
                    {s.reference_entity_type === "Invoice" && (
                      <>
                        <Button variant="ghost" size="sm" className="h-7 text-xs text-primary hover:text-primary"
                          onClick={() => editTemplateInvoice(s)}
                          title="Edit the template invoice items">
                          <FileText className="h-3.5 w-3.5 mr-1" />
                          Template
                        </Button>
                        <Button variant="ghost" size="sm" className="h-7 text-xs text-green-600 hover:text-green-700"
                          disabled={generatingInvoice === s.id}
                          onClick={() => generateInvoiceFromSchedule(s)}
                          title="Generate invoice from this template">
                          <FileText className="h-3.5 w-3.5 mr-1" />
                          {generatingInvoice === s.id ? "..." : "Invoice"}
                        </Button>
                      </>
                    )}
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => toggleActive(s)}>
                      {s.is_active
                        ? <ToggleRight className="h-4 w-4 text-green-500" />
                        : <ToggleLeft className="h-4 w-4 text-muted-foreground" />}
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-600"
                      onClick={() => deleteSchedule(s)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <RecurringScheduleFormModal
          schedule={editSchedule}
          onClose={() => setShowModal(false)}
          onSave={() => { setShowModal(false); load(); }}
        />
      )}
      {newInvoice && (
        <InvoiceFormModal
          invoice={newInvoice}
          clients={clients}
          onClose={() => setNewInvoice(null)}
          onSave={() => { setNewInvoice(null); load(); }}
        />
      )}
      {editingTemplate && (
        <InvoiceFormModal
          invoice={editingTemplate}
          clients={clients}
          isTemplate={true}
          onClose={() => setEditingTemplate(null)}
          onSave={() => { setEditingTemplate(null); load(); }}
        />
      )}

      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                <AlertCircle className="h-5 w-5 text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">Delete Subscription Schedule?</h3>
                <p className="text-sm text-slate-600 mt-1">
                  This recurring schedule contains subscription items. Deleting it will:
                </p>
                <ul className="mt-2 space-y-1 text-sm text-slate-600 ml-4">
                  <li>• Remove the subscription from the integrated application</li>
                  <li>• Delete the recurring schedule and all associated records</li>
                </ul>
                <p className="text-sm text-slate-700 mt-3 font-medium">Schedule: <span className="text-slate-900">{deleteConfirm.name}</span></p>
              </div>
            </div>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => confirmDelete(deleteConfirm)}
                disabled={deletingScheduleId === deleteConfirm.id}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {deletingScheduleId === deleteConfirm.id ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
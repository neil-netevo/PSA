import { useState, useEffect } from "react";
import { useDraggable } from "@/hooks/useDraggable";
import { base44 } from "@/api/base44Client";
import { X, RefreshCw, Plus, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import { InvoiceTemplateBuilder, TicketTemplateBuilder } from "@/components/recurring/RecurringTemplateBuilder";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function calcNextRunDate(startDate, frequency, interval, dayOfMonth) {
  const d = new Date(startDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Advance until it's in the future
  while (d <= today) {
    switch (frequency) {
      case 'Daily': d.setDate(d.getDate() + (interval || 1)); break;
      case 'Weekly': d.setDate(d.getDate() + 7 * (interval || 1)); break;
      case 'Monthly':
        d.setMonth(d.getMonth() + (interval || 1));
        if (dayOfMonth) d.setDate(dayOfMonth);
        break;
      case 'Annually': d.setFullYear(d.getFullYear() + (interval || 1)); break;
      default: d.setMonth(d.getMonth() + 1);
    }
  }
  return d.toISOString().split('T')[0];
}

export default function RecurringScheduleFormModal({ schedule, onClose, onSave }) {
  const { dragHandleProps, modalStyle } = useDraggable();
  const [invoices, setInvoices] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [clients, setClients] = useState([]);
  const [form, setForm] = useState({
    name: schedule?.name || "",
    client_id: schedule?.client_id || "",
    reference_entity_type: schedule?.reference_entity_type || "Invoice",
    reference_entity_id: schedule?.reference_entity_id || "",
    frequency: schedule?.frequency || "Monthly",
    interval: schedule?.interval || 1,
    start_date: schedule?.start_date || new Date().toISOString().split('T')[0],
    end_date: schedule?.end_date || "",
    day_of_month: schedule?.day_of_month || "",
    day_of_week: schedule?.day_of_week || [],
    is_active: schedule?.is_active !== false,
    send_notification: schedule?.send_notification || false,
    notify_email: schedule?.notify_email || "",
  });
  const [saving, setSaving] = useState(false);
  const [selectedClient, setSelectedClient] = useState(null);
  const [showTemplateBuilder, setShowTemplateBuilder] = useState(false);

  useEffect(() => {
    Promise.all([
      base44.entities.Invoice.list("-invoice_date", 200),
      base44.entities.Ticket.list("-created_date", 200),
      base44.entities.Client.list("company_name", 5000),
    ]).then(([inv, tix, cl]) => {
      setInvoices(inv);
      setTickets(tix);
      setClients(cl);
      if (schedule?.client_id) {
        const found = cl.find(c => c.id === schedule.client_id) || null;
        setSelectedClient(found);
        // Pre-fill email from client if not already set
        if (!schedule.notify_email && found?.email) {
          setForm(f => ({ ...f, notify_email: found.email }));
        }
      }
    });
  }, []);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const toggleDow = (d) => set('day_of_week', form.day_of_week.includes(d)
    ? form.day_of_week.filter(x => x !== d)
    : [...form.day_of_week, d]);

  const save = async () => {
    setSaving(true);
    const next_run_date = calcNextRunDate(form.start_date, form.frequency, form.interval, form.day_of_month);
    const data = {
      ...form,
      interval: Number(form.interval) || 1,
      day_of_month: form.day_of_month ? Number(form.day_of_month) : undefined,
      end_date: form.end_date || undefined,
      next_run_date,
    };
    if (schedule?.id) {
      await base44.entities.RecurringSchedule.update(schedule.id, data);
    } else {
      await base44.entities.RecurringSchedule.create(data);
    }
    setSaving(false);
    onSave();
  };

  // Reset template builder when type or client changes
  const handleTypeChange = (val) => {
    set('reference_entity_type', val);
    set('reference_entity_id', '');
    setShowTemplateBuilder(false);
  };

  const handleTemplateCreated = async (entity) => {
    // Refresh the relevant list and auto-select the new template
    if (form.reference_entity_type === 'Invoice') {
      const inv = await base44.entities.Invoice.list("-invoice_date", 200);
      setInvoices(inv);
    } else {
      const tix = await base44.entities.Ticket.list("-created_date", 200);
      setTickets(tix);
    }
    set('reference_entity_id', entity.id);
    setShowTemplateBuilder(false);
  };

  // Filter templates by selected client
  const allEntities = form.reference_entity_type === 'Invoice' ? invoices : tickets;
  const entityOptions = form.client_id
    ? allEntities.filter(e => e.client_id === form.client_id)
    : allEntities;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div data-draggable-modal className="bg-card border border-border rounded-xl w-full max-w-lg shadow-xl flex flex-col max-h-[90vh]" style={modalStyle}>
        <div className="flex items-center justify-between p-4 border-b border-border" {...dragHandleProps}>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2 select-none">
            <RefreshCw className="h-5 w-5 text-blue-500" />
            {schedule ? "Edit Schedule" : "New Recurring Schedule"}
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Schedule Name</label>
            <Input value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Monthly Hosting Invoice" />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Client</label>
            <ClientSearchPicker
              selectedClient={selectedClient}
              onSelect={c => {
                setSelectedClient(c);
                set('client_id', c?.id || '');
                set('reference_entity_id', '');
                // Auto-fill email from client
                if (c?.email && !form.notify_email) set('notify_email', c.email);
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Entity Type</label>
              <select value={form.reference_entity_type} onChange={e => handleTypeChange(e.target.value)}
                className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
                <option value="Invoice">Invoice</option>
                <option value="Ticket">Ticket</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Template {form.reference_entity_type}</label>
              <select value={form.reference_entity_id} onChange={e => set('reference_entity_id', e.target.value)}
                className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
                <option value="">— Select existing —</option>
                {entityOptions.map(e => (
                  <option key={e.id} value={e.id}>
                    {form.reference_entity_type === 'Invoice'
                      ? `${e.invoice_number || e.id.slice(-6)} — £${(e.total || 0).toFixed(2)}`
                      : e.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Create new template inline */}
          {!showTemplateBuilder ? (
            <Button variant="outline" size="sm" className="gap-1.5 text-xs w-full border-dashed"
              onClick={() => setShowTemplateBuilder(true)}>
              <Plus className="h-3.5 w-3.5" />
              Create New {form.reference_entity_type} Template
            </Button>
          ) : (
            <>
              {form.reference_entity_type === 'Invoice' ? (
                <InvoiceTemplateBuilder clientId={form.client_id} onCreated={handleTemplateCreated} />
              ) : (
                <TicketTemplateBuilder clientId={form.client_id} onCreated={handleTemplateCreated} />
              )}
              <button className="text-xs text-muted-foreground hover:underline text-center w-full"
                onClick={() => setShowTemplateBuilder(false)}>
                Cancel — use existing template instead
              </button>
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Frequency</label>
              <select value={form.frequency} onChange={e => set('frequency', e.target.value)}
                className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
                {["Daily", "Weekly", "Monthly", "Annually"].map(f => <option key={f}>{f}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Every</label>
              <Input type="number" min={1} value={form.interval} onChange={e => set('interval', e.target.value)} />
            </div>
          </div>

          {form.frequency === 'Weekly' && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Day(s) of Week</label>
              <div className="flex gap-1 flex-wrap">
                {DAYS.map((d, i) => (
                  <button key={i} onClick={() => toggleDow(i)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${form.day_of_week.includes(i) ? 'bg-blue-600 text-white' : 'bg-muted text-muted-foreground hover:bg-accent'}`}>
                    {d}
                  </button>
                ))}
              </div>
            </div>
          )}

          {form.frequency === 'Monthly' && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Day of Month</label>
              <Input type="number" min={1} max={31} value={form.day_of_month} onChange={e => set('day_of_month', e.target.value)} placeholder="e.g. 1" />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Start Date</label>
              <Input type="date" value={form.start_date} onChange={e => set('start_date', e.target.value)} />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">End Date (optional)</label>
              <Input type="date" value={form.end_date} onChange={e => set('end_date', e.target.value)} />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input type="checkbox" id="is_active" checked={form.is_active} onChange={e => set('is_active', e.target.checked)} className="rounded" />
            <label htmlFor="is_active" className="text-sm text-foreground">Active</label>
          </div>

          {/* Email Notification */}
          <div className="border border-border rounded-lg p-3 space-y-2 bg-muted/30">
            <div className="flex items-center gap-2">
              <input type="checkbox" id="send_notification" checked={form.send_notification} onChange={e => set('send_notification', e.target.checked)} className="rounded" />
              <label htmlFor="send_notification" className="text-sm font-medium text-foreground flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-blue-500" /> Send email notification to client when triggered
              </label>
            </div>
            {form.send_notification && (
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Notification Email</label>
                <Input
                  type="email"
                  value={form.notify_email}
                  onChange={e => set('notify_email', e.target.value)}
                  placeholder="client@example.com"
                />
                <p className="text-xs text-muted-foreground mt-1">An email will be sent each time this schedule creates a new {form.reference_entity_type.toLowerCase()}.</p>
              </div>
            )}
          </div>
        </div>

        <div className="p-4 border-t border-border flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button className="bg-blue-600 hover:bg-blue-700 text-white" onClick={save} disabled={saving || !form.name || !form.reference_entity_id || showTemplateBuilder}>
            {saving ? "Saving..." : "Save Schedule"}
          </Button>
        </div>
      </div>
    </div>
  );
}
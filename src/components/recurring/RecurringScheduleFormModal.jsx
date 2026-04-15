import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { X, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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
  });
  const [saving, setSaving] = useState(false);
  const [clientSearch, setClientSearch] = useState("");
  const [showClientDropdown, setShowClientDropdown] = useState(false);
  const clientRef = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (clientRef.current && !clientRef.current.contains(e.target)) setShowClientDropdown(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    Promise.all([
      base44.entities.Invoice.list("-invoice_date", 200),
      base44.entities.Ticket.list("-created_date", 200),
      base44.entities.Client.list(),
    ]).then(([inv, tix, cl]) => { setInvoices(inv); setTickets(tix); setClients(cl); });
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

  // Filter templates by selected client
  const allEntities = form.reference_entity_type === 'Invoice' ? invoices : tickets;
  const entityOptions = form.client_id
    ? allEntities.filter(e => e.client_id === form.client_id)
    : allEntities;

  const filteredClients = clients.filter(c =>
    c.company_name?.toLowerCase().includes(clientSearch.toLowerCase())
  );
  const selectedClientName = clients.find(c => c.id === form.client_id)?.company_name || "";

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg shadow-xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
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

          <div ref={clientRef} className="relative">
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Client</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <input
                className="w-full bg-background border border-input text-foreground text-sm rounded-lg pl-8 pr-8 py-2 focus:outline-none focus:ring-1 focus:ring-ring"
                placeholder="Search client..."
                value={showClientDropdown ? clientSearch : selectedClientName}
                onChange={e => { setClientSearch(e.target.value); setShowClientDropdown(true); }}
                onFocus={() => { setClientSearch(""); setShowClientDropdown(true); }}
              />
              {form.client_id && (
                <button className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  onClick={() => { set('client_id', ''); set('reference_entity_id', ''); setClientSearch(""); }}>
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {showClientDropdown && (
              <div className="absolute z-50 mt-1 w-full bg-card border border-border rounded-lg shadow-lg max-h-48 overflow-y-auto">
                <div className="px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted cursor-pointer"
                  onMouseDown={() => { set('client_id', ''); set('reference_entity_id', ''); setShowClientDropdown(false); setClientSearch(""); }}>
                  — Any Client —
                </div>
                {filteredClients.map(c => (
                  <div key={c.id}
                    className={`px-3 py-2 text-sm cursor-pointer hover:bg-muted ${form.client_id === c.id ? 'bg-blue-50 text-blue-700 font-medium' : 'text-foreground'}`}
                    onMouseDown={() => { set('client_id', c.id); set('reference_entity_id', ''); setShowClientDropdown(false); setClientSearch(""); }}>
                    {c.company_name}
                  </div>
                ))}
                {filteredClients.length === 0 && (
                  <div className="px-3 py-2 text-sm text-muted-foreground">No clients found</div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Entity Type</label>
              <select value={form.reference_entity_type} onChange={e => { set('reference_entity_type', e.target.value); set('reference_entity_id', ''); }}
                className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
                <option value="Invoice">Invoice</option>
                <option value="Ticket">Ticket</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Template {form.reference_entity_type}</label>
              <select value={form.reference_entity_id} onChange={e => set('reference_entity_id', e.target.value)}
                className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
                <option value="">— Select —</option>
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
        </div>

        <div className="p-4 border-t border-border flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button className="bg-blue-600 hover:bg-blue-700 text-white" onClick={save} disabled={saving || !form.name || !form.reference_entity_id}>
            {saving ? "Saving..." : "Save Schedule"}
          </Button>
        </div>
      </div>
    </div>
  );
}
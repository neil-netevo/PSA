import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Play, CheckCircle2, XCircle, Clock, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";

const REPORT_TYPES = [
  { value: "managed_client", label: "Managed Client Executive Report" },
  { value: "aged_debtors", label: "Aged Debtors Report" },
  { value: "security_backup", label: "Security & Backup Report" },
  { value: "sales_weekly", label: "Sales weekly (pipeline, targets, conversion)" },
];

const FREQUENCIES = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

const DAYS_OF_WEEK = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

const REPORT_PERIODS = [
  { value: "1d",       label: "1 Day" },
  { value: "lastweek", label: "Last Week" },
  { value: "1w",       label: "1 Week" },
  { value: "lastmonth",label: "Last Month" },
  { value: "1m",       label: "1 Month" },
  { value: "thismonth",label: "This Month" },
  { value: "quarter",  label: "This Quarter" },
  { value: "6m",       label: "6 Months" },
  { value: "1y",       label: "1 Year" },
  { value: "lastyear", label: "Last Year" },
  { value: "this_financial_year", label: "This Financial Year" },
  { value: "last_financial_year", label: "Last Financial Year" },
];

function calcNextRun(schedule) {
  const today = new Date();
  const d = new Date(today);
  if (schedule.frequency === "daily") {
    d.setDate(d.getDate() + 1);
  } else if (schedule.frequency === "weekly") {
    const target = schedule.day_of_week ?? 1;
    const diff = ((target - d.getDay()) + 7) % 7 || 7;
    d.setDate(d.getDate() + diff);
  } else if (schedule.frequency === "monthly") {
    d.setMonth(d.getMonth() + 1);
    d.setDate(schedule.day_of_month ?? 1);
  }
  return d.toISOString().split("T")[0];
}

const EMPTY_FORM = {
  name: "",
  report_type: "managed_client",
  client_id: "",
  frequency: "monthly",
  day_of_week: 1,
  day_of_month: 1,
  send_time: "08:00",
  report_period: "lastmonth",
  send_to_emails: [],
  notify_in_app: true,
  create_crm_task: false,
  is_active: true,
};

export default function ScheduledReportsTab() {
  const [schedules, setSchedules] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedClient, setSelectedClient] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [emailInput, setEmailInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [runningId, setRunningId] = useState(null);

  useEffect(() => {
    Promise.all([
      base44.entities.ReportSchedule.list("-created_date"),
      base44.entities.Client.list(),
    ]).then(([s, c]) => {
      setSchedules(s);
      setClients(c);
      setLoading(false);
    });
  }, []);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setSelectedClient(null);
    setEmailInput("");
    setShowModal(true);
  };

  const openEdit = (s) => {
    setEditing(s);
    setForm({ ...EMPTY_FORM, ...s, send_to_emails: s.send_to_emails || [] });
    setSelectedClient(s.client_id ? (clients.find(c => c.id === s.client_id) || null) : null);
    setEmailInput("");
    setShowModal(true);
  };

  const addEmail = () => {
    const e = emailInput.trim().toLowerCase();
    if (e && !form.send_to_emails.includes(e)) {
      setForm(f => ({ ...f, send_to_emails: [...f.send_to_emails, e] }));
    }
    setEmailInput("");
  };

  const removeEmail = (email) => setForm(f => ({ ...f, send_to_emails: f.send_to_emails.filter(e => e !== email) }));

  const save = async () => {
    setSaving(true);
    const data = { ...form, next_run_date: calcNextRun(form) };
    if (editing) {
      const updated = await base44.entities.ReportSchedule.update(editing.id, data);
      setSchedules(prev => prev.map(s => s.id === editing.id ? { ...s, ...data } : s));
    } else {
      const created = await base44.entities.ReportSchedule.create(data);
      setSchedules(prev => [created, ...prev]);
    }
    setSaving(false);
    setShowModal(false);
  };

  const deleteSchedule = async (id) => {
    if (!confirm("Delete this schedule?")) return;
    await base44.entities.ReportSchedule.delete(id);
    setSchedules(prev => prev.filter(s => s.id !== id));
  };

  const toggleActive = async (s) => {
    await base44.entities.ReportSchedule.update(s.id, { is_active: !s.is_active });
    setSchedules(prev => prev.map(x => x.id === s.id ? { ...x, is_active: !x.is_active } : x));
  };

  const runNow = async (s) => {
    setRunningId(s.id);
    try {
      await base44.functions.invoke("processScheduledReports", { force_id: s.id });
      // Refresh
      const updated = await base44.entities.ReportSchedule.list("-created_date");
      setSchedules(updated);
    } catch {}
    setRunningId(null);
  };

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "";
  const getReportLabel = (type) => REPORT_TYPES.find(r => r.value === type)?.label || type;

  const statusIcon = (s) => {
    if (!s.last_run_status) return <Clock className="h-3.5 w-3.5 text-muted-foreground" />;
    if (s.last_run_status === "success") return <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />;
    if (s.last_run_status === "failed") return <XCircle className="h-3.5 w-3.5 text-red-500" />;
    return <Clock className="h-3.5 w-3.5 text-muted-foreground" />;
  };

  if (loading) return <div className="flex items-center justify-center h-32"><div className="animate-spin h-6 w-6 border-b-2 border-primary rounded-full" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Scheduled Reports</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Reports sent automatically via email + in-app notification on your chosen schedule.</p>
        </div>
        <Button size="sm" onClick={openNew}><Plus className="h-4 w-4 mr-1" /> New Schedule</Button>
      </div>

      {schedules.length === 0 ? (
        <div className="bg-card border border-border rounded-xl p-10 text-center">
          <Clock className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No scheduled reports yet.</p>
          <Button size="sm" className="mt-4" onClick={openNew}><Plus className="h-4 w-4 mr-1" /> Create First Schedule</Button>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted border-b border-border">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Name</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Report</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Client</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Frequency</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Next Run</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Last Run</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Recipients</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Active</th>
                <th className="px-4 py-3 text-xs font-medium text-muted-foreground"></th>
              </tr>
            </thead>
            <tbody>
              {schedules.map(s => (
                <tr key={s.id} className="border-b border-border hover:bg-muted/40 transition-colors cursor-pointer" onClick={() => openEdit(s)}>
                  <td className="px-4 py-3 font-medium text-foreground">{s.name}</td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">{getReportLabel(s.report_type)}</td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">{s.client_id ? getClientName(s.client_id) : "—"}</td>
                  <td className="px-4 py-3 text-xs capitalize">
                    {s.frequency === "weekly" ? `Weekly (${DAYS_OF_WEEK[s.day_of_week ?? 1]})` :
                     s.frequency === "monthly" ? `Monthly (day ${s.day_of_month ?? 1})` :
                     "Daily"}{` ${s.send_time || "08:00"}`}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{s.next_run_date || "—"}</td>
                  <td className="px-4 py-3 text-xs">
                    <div className="flex items-center gap-1.5">
                      {statusIcon(s)}
                      <span className="text-muted-foreground">{s.last_run_date || "Never"}</span>
                      {s.last_run_error && <span className="text-red-500 truncate max-w-24" title={s.last_run_error}>!</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <Mail className="h-3 w-3 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">{(s.send_to_emails || []).length}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <button onClick={e => { e.stopPropagation(); toggleActive(s); }}
                      className={`w-9 h-5 rounded-full transition-colors ${s.is_active ? "bg-green-500" : "bg-muted"}`}>
                      <div className={`w-3.5 h-3.5 rounded-full bg-white shadow mx-0.5 transition-transform ${s.is_active ? "translate-x-4" : "translate-x-0"}`} />
                    </button>
                  </td>
                  <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                    <div className="flex items-center gap-1">
                      <button onClick={() => runNow(s)} disabled={runningId === s.id}
                        title="Run now" className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-primary transition-colors">
                        {runningId === s.id ? <div className="h-3.5 w-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                      </button>
                      <button onClick={() => deleteSchedule(s.id)}
                        className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-destructive transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create/Edit Modal */}
      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Schedule" : "New Report Schedule"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Schedule Name</label>
              <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Monthly Executive Report — Acme" />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Report Type</label>
              <select value={form.report_type} onChange={e => setForm(f => ({ ...f, report_type: e.target.value, client_id: "",
                  // A new Sales weekly schedule starts as the spec'd Monday 07:30 email; staff can change it.
                  ...(e.target.value === "sales_weekly" && !editing ? { name: f.name || "Sales weekly", frequency: "weekly", day_of_week: 1, send_time: "07:30", report_period: "lastweek" } : {}) }))}
                className="w-full rounded-lg bg-muted border border-border text-foreground text-sm px-3 py-2">
                {REPORT_TYPES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
            {form.report_type === "managed_client" && (
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Client</label>
                <ClientSearchPicker
                  selectedClient={selectedClient}
                  onSelect={client => {
                    setSelectedClient(client);
                    setForm(f => ({ ...f, client_id: client?.id || "" }));
                  }}
                  placeholder="Search for a client..."
                />
              </div>
            )}
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Report Period</label>
              <select value={form.report_period} onChange={e => setForm(f => ({ ...f, report_period: e.target.value }))}
                className="w-full rounded-lg bg-muted border border-border text-foreground text-sm px-3 py-2">
                {REPORT_PERIODS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
              <p className="text-xs text-muted-foreground mt-1">The date range of data included in the report</p>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Frequency</label>
              <select value={form.frequency} onChange={e => setForm(f => ({ ...f, frequency: e.target.value }))}
                className="w-full rounded-lg bg-muted border border-border text-foreground text-sm px-3 py-2">
                {FREQUENCIES.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
              </select>
            </div>
            {form.frequency === "weekly" && (
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Day of Week</label>
                <select value={form.day_of_week} onChange={e => setForm(f => ({ ...f, day_of_week: Number(e.target.value) }))}
                  className="w-full rounded-lg bg-muted border border-border text-foreground text-sm px-3 py-2">
                  {DAYS_OF_WEEK.map((d, i) => <option key={i} value={i}>{d}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Send time (UK)</label>
              <Input type="time" value={form.send_time || "08:00"} onChange={e => setForm(f => ({ ...f, send_time: e.target.value }))} />
            </div>
            {form.frequency === "monthly" && (
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Day of Month</label>
                <select value={form.day_of_month} onChange={e => setForm(f => ({ ...f, day_of_month: Number(e.target.value) }))}
                  className="w-full rounded-lg bg-muted border border-border text-foreground text-sm px-3 py-2">
                  {Array.from({ length: 28 }, (_, i) => i + 1).map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Send to Emails</label>
              <div className="flex gap-2">
                <Input value={emailInput} onChange={e => setEmailInput(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && addEmail()}
                  placeholder="email@example.com" className="flex-1" />
                <Button size="sm" variant="outline" onClick={addEmail}>Add</Button>
              </div>
              {form.send_to_emails.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {form.send_to_emails.map(e => (
                    <span key={e} className="flex items-center gap-1 bg-muted text-xs px-2 py-1 rounded-full">
                      {e}
                      <button onClick={() => removeEmail(e)} className="text-muted-foreground hover:text-destructive ml-0.5">×</button>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input type="checkbox" id="notif" checked={form.notify_in_app} onChange={e => setForm(f => ({ ...f, notify_in_app: e.target.checked }))} />
              <label htmlFor="notif" className="text-sm text-foreground cursor-pointer">Send in-app notification when report is due</label>
            </div>
            <div className="flex items-center gap-2">
              <input type="checkbox" id="crm_task" checked={form.create_crm_task} onChange={e => setForm(f => ({ ...f, create_crm_task: e.target.checked }))} />
              <label htmlFor="crm_task" className="text-sm text-foreground cursor-pointer">Create CRM follow-up task to call the client</label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
              <Button onClick={save} disabled={saving || !form.name || !form.report_type}>
                {saving ? "Saving..." : editing ? "Save Changes" : "Create Schedule"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
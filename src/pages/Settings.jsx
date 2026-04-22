import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Save, Clock, Tag, Shield, Calendar, Server, Printer, Lock, Sliders, Bookmark, RefreshCw } from "lucide-react";
import { useRowHeight, saveRowHeight, ROW_HEIGHT_OPTIONS } from "@/hooks/useRowHeight";

import UserAdmin from "@/components/settings/UserAdmin";
import WorkflowManager from "@/components/settings/WorkflowManager";
import RMMSettings from "@/components/settings/RMMSettings";
import CategoryManager from "@/components/settings/CategoryManager";
import PrintSettings from "@/components/settings/PrintSettings";
import SecuritySettings from "@/components/settings/SecuritySettings";
import PaymentMethodsSettings from "@/components/settings/PaymentMethodsSettings";
import AuditLogManager from "@/components/settings/AuditLogManager";
import SyncroSyncPanel from "@/components/settings/SyncroSyncPanel.jsx";
import SyncroAssetSyncPanel from "@/components/settings/SyncroAssetSyncPanel.jsx";
import SyncroInvoiceSyncPanel from "@/components/settings/SyncroInvoiceSyncPanel.jsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const STATUS_CATEGORIES = ["Workshop", "RMM/Service", "Invoice", "Quote", "Contract", "Asset"];

export default function Settings() {
  const [tab, setTab] = useState("statuses");
  const { rowHeight } = useRowHeight();
  const [statuses, setStatuses] = useState([]);
  const [workingHours, setWorkingHours] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [slaPolices, setSLAPolicies] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newStatus, setNewStatus] = useState({ name: "", category: "RMM/Service", color: "#3b82f6", pauses_sla: false, is_closed: false });
  const [newHoliday, setNewHoliday] = useState({ name: "", date: "" });

  useEffect(() => {
    Promise.all([
      base44.entities.StatusConfig.list(),
      base44.entities.WorkingHours.list(),
      base44.entities.Holiday.list(),
      base44.entities.SLAPolicy.list(),
      base44.entities.ProductCategory.list(),
    ]).then(([s, wh, h, sla, cat]) => {
      setStatuses(s);
      setWorkingHours(wh.length ? wh : DAYS.map((_, i) => ({ day_of_week: i, is_working_day: i >= 1 && i <= 5, start_time: "09:00", end_time: "17:30", out_of_hours_rate: 1.5 })));
      setHolidays(h);
      setSLAPolicies(sla);
      setCategories(cat);
      setLoading(false);
    });
  }, []);

  const [users, setUsers] = useState([]);
  const [permissions, setPermissions] = useState([]);
  useEffect(() => {
    if (tab !== "permissions") return;
    Promise.all([
      base44.entities.User.list(),
      base44.entities.UserPermission.list()
    ]).then(([u, p]) => { setUsers(u); setPermissions(p); }).catch(() => {});
  }, [tab]);

  const saveWorkingHours = async () => {
    setSaving(true);
    for (const wh of workingHours) {
      if (wh.id) await base44.entities.WorkingHours.update(wh.id, wh);
      else await base44.entities.WorkingHours.create(wh);
    }
    setSaving(false);
    alert("Working hours saved!");
  };

  const addStatus = async () => {
    if (!newStatus.name) return;
    const s = await base44.entities.StatusConfig.create(newStatus);
    setStatuses(prev => [...prev, s]);
    setNewStatus({ name: "", category: "RMM/Service", color: "#3b82f6", pauses_sla: false, is_closed: false });
  };

  const deleteStatus = async (id) => {
    await base44.entities.StatusConfig.delete(id);
    setStatuses(prev => prev.filter(s => s.id !== id));
  };

  const addHoliday = async () => {
    if (!newHoliday.name || !newHoliday.date) return;
    const h = await base44.entities.Holiday.create(newHoliday);
    setHolidays(prev => [...prev, h]);
    setNewHoliday({ name: "", date: "" });
  };

  const tabs = [
    { key: "syncro", label: "Syncro Sync", icon: RefreshCw },
    { key: "appearance", label: "Appearance", icon: Sliders },
    { key: "statuses", label: "Statuses", icon: Tag },
    { key: "workflows", label: "Workflows", icon: Tag },
    { key: "payment_methods", label: "Payment Methods", icon: Tag },
    { key: "working_hours", label: "Working Hours", icon: Clock },
    { key: "sla", label: "SLA Policies", icon: Clock },
    { key: "categories", label: "Categories", icon: Tag },
    { key: "permissions", label: "Permissions", icon: Shield },
    { key: "security", label: "Security", icon: Lock },
    { key: "printing", label: "Printing", icon: Printer },
    { key: "holidays", label: "Holidays", icon: Calendar },
    { key: "rmm_servers", label: "RMM Servers", icon: Server },
    { key: "audit_logs", label: "Audit Logs", icon: Bookmark },
  ];

  if (loading) return <div className="flex items-center justify-center h-full"><div className="animate-spin h-8 w-8 border-b-2 border-blue-500 rounded-full" /></div>;

  return (
    <div className="flex h-[calc(100vh-52px)]">
      <div className="w-48 bg-card border-r border-border p-3 space-y-1">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2 mb-3">Settings</p>
        {tabs.map(({ key, label, icon: Icon }) => (
          <button key={key} onClick={() => setTab(key)}
            className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${tab === key ? "bg-blue-600 text-white" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}>
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-background">
        {tab === "appearance" && (
          <div className="max-w-lg">
            <h2 className="text-lg font-semibold text-foreground mb-4">Appearance</h2>
            <div className="bg-card border border-border rounded-xl p-4">
              <p className="text-sm font-medium text-foreground mb-1">Table Row Height</p>
              <p className="text-xs text-muted-foreground mb-3">Controls the vertical padding of rows across all list views.</p>
              <div className="flex gap-3">
                {ROW_HEIGHT_OPTIONS.map(opt => (
                  <button key={opt.value} onClick={() => saveRowHeight(opt.value)}
                    className={`flex-1 flex flex-col items-center gap-2 px-4 py-3 rounded-xl border-2 transition-colors ${rowHeight === opt.value ? "border-blue-600 bg-blue-50" : "border-border bg-background hover:bg-muted"}`}>
                    <div className="w-full space-y-1">
                      {[1, 2, 3].map(i => (
                        <div key={i} className={`bg-muted-foreground/20 rounded w-full ${opt.value === "compact" ? "h-1" : opt.value === "normal" ? "h-1.5" : "h-2.5"}`} />
                      ))}
                    </div>
                    <span className={`text-xs font-medium ${rowHeight === opt.value ? "text-blue-600" : "text-muted-foreground"}`}>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === "statuses" && (
          <div>
            <h2 className="text-lg font-semibold text-foreground mb-4">Ticket & System Statuses</h2>
            <div className="bg-card border border-border rounded-xl p-4 mb-4">
              <p className="text-sm font-medium text-foreground mb-3">Add New Status</p>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Name</label>
                  <Input value={newStatus.name} onChange={e => setNewStatus(s => ({ ...s, name: e.target.value }))} className="text-sm" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Category</label>
                  <select value={newStatus.category} onChange={e => setNewStatus(s => ({ ...s, category: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                    {STATUS_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Color</label>
                  <input type="color" value={newStatus.color} onChange={e => setNewStatus(s => ({ ...s, color: e.target.value }))} className="h-9 w-full rounded-md border border-input cursor-pointer" />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="flex items-center gap-1 text-xs text-foreground cursor-pointer"><input type="checkbox" checked={newStatus.pauses_sla} onChange={e => setNewStatus(s => ({ ...s, pauses_sla: e.target.checked }))} /> Pauses SLA</label>
                  <label className="flex items-center gap-1 text-xs text-foreground cursor-pointer"><input type="checkbox" checked={newStatus.is_closed} onChange={e => setNewStatus(s => ({ ...s, is_closed: e.target.checked }))} /> Closed</label>
                </div>
                <Button onClick={addStatus} size="sm" className="bg-blue-600 hover:bg-blue-700 text-white"><Plus className="h-4 w-4 mr-1" /> Add</Button>
              </div>
            </div>
            {STATUS_CATEGORIES.map(cat => {
              const catStatuses = statuses.filter(s => s.category === cat);
              if (catStatuses.length === 0) return null;
              return (
                <div key={cat} className="mb-4">
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{cat}</h3>
                  <div className="space-y-2">
                    {catStatuses.map(s => (
                      <div key={s.id} className="flex items-center gap-3 p-3 bg-card border border-border rounded-xl">
                        <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
                        <span className="text-sm text-foreground flex-1">{s.name}</span>
                        {s.pauses_sla && <span className="px-2 py-0.5 rounded text-xs bg-yellow-500/20 text-yellow-600">Pauses SLA</span>}
                        {s.is_closed && <span className="px-2 py-0.5 rounded text-xs bg-muted text-muted-foreground">Closed</span>}
                        <button onClick={() => deleteStatus(s.id)} className="text-muted-foreground hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === "working_hours" && (
          <div>
            <h2 className="text-lg font-semibold text-foreground mb-4">Working Hours & Out-of-Hours</h2>
            <div className="bg-card border border-border rounded-xl overflow-hidden mb-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="px-4 py-3 text-left text-xs text-muted-foreground">Day</th>
                    <th className="px-4 py-3 text-left text-xs text-muted-foreground">Working Day</th>
                    <th className="px-4 py-3 text-left text-xs text-muted-foreground">Start</th>
                    <th className="px-4 py-3 text-left text-xs text-muted-foreground">End</th>
                    <th className="px-4 py-3 text-left text-xs text-muted-foreground">OOH Rate x</th>
                  </tr>
                </thead>
                <tbody>
                  {workingHours.sort((a, b) => a.day_of_week - b.day_of_week).map((wh, idx) => (
                    <tr key={idx} className="border-b border-border/50">
                      <td className="px-4 py-2 text-foreground font-medium">{DAYS[wh.day_of_week]}</td>
                      <td className="px-4 py-2">
                        <input type="checkbox" checked={wh.is_working_day || false} onChange={e => setWorkingHours(prev => prev.map((d, i) => i === idx ? { ...d, is_working_day: e.target.checked } : d))} />
                      </td>
                      <td className="px-4 py-2">
                        <Input type="time" value={wh.start_time || "09:00"} onChange={e => setWorkingHours(prev => prev.map((d, i) => i === idx ? { ...d, start_time: e.target.value } : d))} className="text-xs h-7 w-24" disabled={!wh.is_working_day} />
                      </td>
                      <td className="px-4 py-2">
                        <Input type="time" value={wh.end_time || "17:30"} onChange={e => setWorkingHours(prev => prev.map((d, i) => i === idx ? { ...d, end_time: e.target.value } : d))} className="text-xs h-7 w-24" disabled={!wh.is_working_day} />
                      </td>
                      <td className="px-4 py-2">
                        <Input type="number" step="0.1" value={wh.out_of_hours_rate || 1.5} onChange={e => setWorkingHours(prev => prev.map((d, i) => i === idx ? { ...d, out_of_hours_rate: parseFloat(e.target.value) } : d))} className="text-xs h-7 w-16" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button onClick={saveWorkingHours} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white">
              <Save className="h-4 w-4 mr-1" /> {saving ? "Saving..." : "Save Working Hours"}
            </Button>
          </div>
        )}

        {tab === "sla" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-foreground">SLA Policies</h2>
              <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={async () => {
                const name = prompt("Policy name?");
                if (!name) return;
                const p = await base44.entities.SLAPolicy.create({ name, response_time_critical: 1, response_time_high: 4, response_time_medium: 8, response_time_low: 24, business_hours_only: true });
                setSLAPolicies(prev => [...prev, p]);
              }}><Plus className="h-4 w-4 mr-1" /> Add Policy</Button>
            </div>
            {slaPolices.map(policy => (
              <div key={policy.id} className="bg-card border border-border rounded-xl p-4 mb-3">
                <h3 className="font-medium text-foreground mb-3">{policy.name}</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                  {["critical", "high", "medium", "low"].map(p => (
                    <div key={p} className="bg-muted rounded-lg p-2">
                      <p className="text-xs text-muted-foreground capitalize mb-1">{p} Response</p>
                      <p className="text-foreground font-medium">{policy[`response_time_${p}`] || "-"}h</p>
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded text-xs ${policy.business_hours_only ? "bg-blue-500/20 text-blue-600" : "bg-muted text-muted-foreground"}`}>
                    {policy.business_hours_only ? "Business Hours Only" : "24/7"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "workflows" && (
          <WorkflowManager />
        )}

        {tab === "categories" && (
          <CategoryManager categories={categories} setCategories={setCategories} />
        )}

        {tab === "permissions" && (
          <UserAdmin />
        )}

        {tab === "rmm_servers" && (
          <RMMSettings />
        )}

        {tab === "security" && (
          <SecuritySettings />
        )}

        {tab === "payment_methods" && (
          <PaymentMethodsSettings />
        )}

        {tab === "printing" && (
          <PrintSettings />
        )}

        {tab === "holidays" && (
           <div>
             <h2 className="text-lg font-semibold text-foreground mb-4">Public Holidays</h2>
             <div className="flex gap-2 mb-4">
               <Input value={newHoliday.name} onChange={e => setNewHoliday(h => ({ ...h, name: e.target.value }))} placeholder="Holiday name" className="flex-1" />
               <Input type="date" value={newHoliday.date} onChange={e => setNewHoliday(h => ({ ...h, date: e.target.value }))} />
               <Button onClick={addHoliday} size="sm" className="bg-blue-600 hover:bg-blue-700 text-white flex-shrink-0"><Plus className="h-4 w-4 mr-1" /> Add</Button>
             </div>
             <div className="space-y-2">
               {holidays.sort((a, b) => a.date?.localeCompare(b.date)).map(h => (
                 <div key={h.id} className="flex items-center justify-between p-3 bg-card border border-border rounded-xl">
                   <div>
                     <p className="text-sm font-medium text-foreground">{h.name}</p>
                     <p className="text-xs text-muted-foreground">{h.date}</p>
                   </div>
                   <button onClick={async () => { await base44.entities.Holiday.delete(h.id); setHolidays(prev => prev.filter(x => x.id !== h.id)); }} className="text-muted-foreground hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
                 </div>
               ))}
             </div>
           </div>
         )}

        {tab === "audit_logs" && (
          <AuditLogManager />
        )}

        {tab === "syncro" && (
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold text-foreground mb-4">Syncro Integration</h2>
            <div className="space-y-4">
              <SyncroSyncPanel />
              <SyncroAssetSyncPanel />
              <SyncroInvoiceSyncPanel />
            </div>
          </div>
        )}

        </div>
    </div>
  );
}
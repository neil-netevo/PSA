import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Settings as SettingsIcon, Plus, Trash2, Save, Users, Clock, Tag, Shield, Calendar, Server } from "lucide-react";
import MeshCentralSettings from "@/components/settings/MeshCentralSettings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const STATUS_CATEGORIES = ["Workshop", "RMM/Service", "Invoice", "Quote", "Contract", "Asset"];

export default function Settings() {
  const [tab, setTab] = useState("statuses");
  const [statuses, setStatuses] = useState([]);
  const [workingHours, setWorkingHours] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [slaPolices, setSLAPolicies] = useState([]);
  const [categories, setCategories] = useState([]);
  const [users, setUsers] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newStatus, setNewStatus] = useState({ name: "", category: "RMM/Service", color: "#3b82f6", pauses_sla: false, is_closed: false });
  const [newHoliday, setNewHoliday] = useState({ name: "", date: "" });
  const [newCategory, setNewCategory] = useState({ name: "" });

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

  useEffect(() => {
    if (tab !== "permissions") return;
    Promise.all([
      base44.entities.User.list(),
      base44.entities.UserPermission.list()
    ]).then(([u, p]) => {
      setUsers(u);
      setPermissions(p);
    }).catch(() => {
      // Not an admin — permissions tab will show empty
    });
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

  const addCategory = async () => {
    if (!newCategory.name) return;
    const c = await base44.entities.ProductCategory.create(newCategory);
    setCategories(prev => [...prev, c]);
    setNewCategory({ name: "" });
  };

  const tabs = [
    { key: "statuses", label: "Statuses", icon: Tag },
    { key: "working_hours", label: "Working Hours", icon: Clock },
    { key: "sla", label: "SLA Policies", icon: Clock },
    { key: "categories", label: "Categories", icon: Tag },
    { key: "permissions", label: "Permissions", icon: Shield },
    { key: "holidays", label: "Holidays", icon: Calendar },
    { key: "meshcentral", label: "MeshCentral", icon: Server },
  ];

  if (loading) return <div className="flex items-center justify-center h-full"><div className="animate-spin h-8 w-8 border-b-2 border-blue-500 rounded-full" /></div>;

  return (
    <div className="flex h-[calc(100vh-52px)]">
      <div className="w-48 bg-slate-900 border-r border-slate-800 p-3 space-y-1">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-2 mb-3">Settings</p>
        {tabs.map(({ key, label, icon: Icon }) => (
          <button key={key} onClick={() => setTab(key)}
            className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${tab === key ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white hover:bg-slate-800"}`}>
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {tab === "statuses" && (
          <div>
            <h2 className="text-lg font-semibold text-white mb-4">Ticket & System Statuses</h2>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 mb-4">
              <p className="text-sm font-medium text-slate-300 mb-3">Add New Status</p>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Name</label>
                  <Input value={newStatus.name} onChange={e => setNewStatus(s => ({ ...s, name: e.target.value }))} className="bg-slate-800 border-slate-700 text-white text-sm" />
                </div>
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Category</label>
                  <select value={newStatus.category} onChange={e => setNewStatus(s => ({ ...s, category: e.target.value }))} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                    {STATUS_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Color</label>
                  <input type="color" value={newStatus.color} onChange={e => setNewStatus(s => ({ ...s, color: e.target.value }))} className="h-9 w-full rounded-md bg-slate-800 border border-slate-700 cursor-pointer" />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="flex items-center gap-1 text-xs text-slate-300 cursor-pointer"><input type="checkbox" checked={newStatus.pauses_sla} onChange={e => setNewStatus(s => ({ ...s, pauses_sla: e.target.checked }))} /> Pauses SLA</label>
                  <label className="flex items-center gap-1 text-xs text-slate-300 cursor-pointer"><input type="checkbox" checked={newStatus.is_closed} onChange={e => setNewStatus(s => ({ ...s, is_closed: e.target.checked }))} /> Closed</label>
                </div>
                <Button onClick={addStatus} size="sm" className="bg-blue-600 hover:bg-blue-700"><Plus className="h-4 w-4 mr-1" /> Add</Button>
              </div>
            </div>
            {STATUS_CATEGORIES.map(cat => {
              const catStatuses = statuses.filter(s => s.category === cat);
              if (catStatuses.length === 0) return null;
              return (
                <div key={cat} className="mb-4">
                  <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">{cat}</h3>
                  <div className="space-y-2">
                    {catStatuses.map(s => (
                      <div key={s.id} className="flex items-center gap-3 p-3 bg-slate-900 border border-slate-800 rounded-xl">
                        <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
                        <span className="text-sm text-white flex-1">{s.name}</span>
                        {s.pauses_sla && <span className="px-2 py-0.5 rounded text-xs bg-yellow-500/20 text-yellow-400">Pauses SLA</span>}
                        {s.is_closed && <span className="px-2 py-0.5 rounded text-xs bg-slate-500/20 text-slate-400">Closed</span>}
                        <button onClick={() => deleteStatus(s.id)} className="text-slate-500 hover:text-red-400"><Trash2 className="h-4 w-4" /></button>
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
            <h2 className="text-lg font-semibold text-white mb-4">Working Hours & Out-of-Hours</h2>
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden mb-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-800">
                    <th className="px-4 py-3 text-left text-xs text-slate-400">Day</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">Working Day</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">Start</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">End</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">OOH Rate x</th>
                  </tr>
                </thead>
                <tbody>
                  {workingHours.sort((a, b) => a.day_of_week - b.day_of_week).map((wh, idx) => (
                    <tr key={idx} className="border-b border-slate-800/50">
                      <td className="px-4 py-2 text-slate-300 font-medium">{DAYS[wh.day_of_week]}</td>
                      <td className="px-4 py-2">
                        <input type="checkbox" checked={wh.is_working_day || false} onChange={e => setWorkingHours(prev => prev.map((d, i) => i === idx ? { ...d, is_working_day: e.target.checked } : d))} />
                      </td>
                      <td className="px-4 py-2">
                        <Input type="time" value={wh.start_time || "09:00"} onChange={e => setWorkingHours(prev => prev.map((d, i) => i === idx ? { ...d, start_time: e.target.value } : d))} className="bg-slate-800 border-slate-700 text-white text-xs h-7 w-24" disabled={!wh.is_working_day} />
                      </td>
                      <td className="px-4 py-2">
                        <Input type="time" value={wh.end_time || "17:30"} onChange={e => setWorkingHours(prev => prev.map((d, i) => i === idx ? { ...d, end_time: e.target.value } : d))} className="bg-slate-800 border-slate-700 text-white text-xs h-7 w-24" disabled={!wh.is_working_day} />
                      </td>
                      <td className="px-4 py-2">
                        <Input type="number" step="0.1" value={wh.out_of_hours_rate || 1.5} onChange={e => setWorkingHours(prev => prev.map((d, i) => i === idx ? { ...d, out_of_hours_rate: parseFloat(e.target.value) } : d))} className="bg-slate-800 border-slate-700 text-white text-xs h-7 w-16" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button onClick={saveWorkingHours} disabled={saving} className="bg-blue-600 hover:bg-blue-700">
              <Save className="h-4 w-4 mr-1" /> {saving ? "Saving..." : "Save Working Hours"}
            </Button>
          </div>
        )}

        {tab === "sla" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-white">SLA Policies</h2>
              <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={async () => {
                const name = prompt("Policy name?");
                if (!name) return;
                const p = await base44.entities.SLAPolicy.create({ name, response_time_critical: 1, response_time_high: 4, response_time_medium: 8, response_time_low: 24, business_hours_only: true });
                setSLAPolicies(prev => [...prev, p]);
              }}><Plus className="h-4 w-4 mr-1" /> Add Policy</Button>
            </div>
            {slaPolices.map(policy => (
              <div key={policy.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 mb-3">
                <h3 className="font-medium text-white mb-3">{policy.name}</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                  {["critical", "high", "medium", "low"].map(p => (
                    <div key={p} className="bg-slate-800 rounded-lg p-2">
                      <p className="text-xs text-slate-400 capitalize mb-1">{p} Response</p>
                      <p className="text-white font-medium">{policy[`response_time_${p}`] || "-"}h</p>
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded text-xs ${policy.business_hours_only ? "bg-blue-500/20 text-blue-400" : "bg-slate-700 text-slate-400"}`}>
                    {policy.business_hours_only ? "Business Hours Only" : "24/7"}
                  </span>
                  {(policy.pause_statuses || []).length > 0 && (
                    <span className="text-xs text-slate-400">Paused by: {policy.pause_statuses.join(", ")}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "categories" && (
          <div>
            <h2 className="text-lg font-semibold text-white mb-4">Product Categories</h2>
            <div className="flex gap-2 mb-4">
              <Input value={newCategory.name} onChange={e => setNewCategory({ name: e.target.value })} placeholder="Category name" className="bg-slate-900 border-slate-700 text-white" onKeyDown={e => e.key === "Enter" && addCategory()} />
              <Button onClick={addCategory} size="sm" className="bg-blue-600 hover:bg-blue-700 flex-shrink-0"><Plus className="h-4 w-4 mr-1" /> Add</Button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {categories.map(c => (
                <div key={c.id} className="flex items-center justify-between p-3 bg-slate-900 border border-slate-800 rounded-xl">
                  <span className="text-sm text-white">{c.name}</span>
                  <button onClick={async () => { await base44.entities.ProductCategory.delete(c.id); setCategories(prev => prev.filter(x => x.id !== c.id)); }} className="text-slate-500 hover:text-red-400"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "permissions" && (
          <div>
            <h2 className="text-lg font-semibold text-white mb-4">User Permissions</h2>
            <div className="space-y-3">
              {users.map(user => {
                const perm = permissions.find(p => p.user_email === user.email);
                return (
                  <div key={user.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-medium text-white">{user.full_name}</p>
                      <p className="text-sm text-slate-400">{user.email}</p>
                    </div>
                    <select value={perm?.role || user.role || "Technician"}
                      onChange={async (e) => {
                        if (perm?.id) await base44.entities.UserPermission.update(perm.id, { role: e.target.value });
                        else await base44.entities.UserPermission.create({ user_email: user.email, role: e.target.value });
                        const perms = await base44.entities.UserPermission.list();
                        setPermissions(perms);
                      }}
                      className="bg-slate-800 border border-slate-700 text-white text-sm rounded-lg px-3 py-2">
                      {["Admin", "Technician", "Manager", "Billing", "ReadOnly", "EPOS"].map(r => <option key={r}>{r}</option>)}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === "holidays" && (
          <div>
            <h2 className="text-lg font-semibold text-white mb-4">Public Holidays</h2>
            <div className="flex gap-2 mb-4">
              <Input value={newHoliday.name} onChange={e => setNewHoliday(h => ({ ...h, name: e.target.value }))} placeholder="Holiday name" className="bg-slate-900 border-slate-700 text-white flex-1" />
              <Input type="date" value={newHoliday.date} onChange={e => setNewHoliday(h => ({ ...h, date: e.target.value }))} className="bg-slate-900 border-slate-700 text-white" />
              <Button onClick={addHoliday} size="sm" className="bg-blue-600 hover:bg-blue-700 flex-shrink-0"><Plus className="h-4 w-4 mr-1" /> Add</Button>
            </div>
            <div className="space-y-2">
              {holidays.sort((a, b) => a.date?.localeCompare(b.date)).map(h => (
                <div key={h.id} className="flex items-center justify-between p-3 bg-slate-900 border border-slate-800 rounded-xl">
                  <div>
                    <p className="text-sm font-medium text-white">{h.name}</p>
                    <p className="text-xs text-slate-400">{h.date}</p>
                  </div>
                  <button onClick={async () => { await base44.entities.Holiday.delete(h.id); setHolidays(prev => prev.filter(x => x.id !== h.id)); }} className="text-slate-500 hover:text-red-400"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "meshcentral" && (
          <MeshCentralSettings />
        )}
      </div>
    </div>
  );
}
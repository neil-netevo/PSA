import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useTheme } from "@/lib/ThemeContext";
import { Plus, Trash2, Save, Clock, Tag, Shield, Calendar, Server, Printer, Lock, Bookmark, RefreshCw, UserCircle, Phone, Mail, MessageSquare, ShoppingCart, Palette } from "lucide-react";

import UserAdmin from "@/components/settings/UserAdmin";
import WorkflowManager from "@/components/settings/WorkflowManager";
import RMMSettings from "@/components/settings/RMMSettings";
import CategoryManager from "@/components/settings/CategoryManager";
import PrintSettings from "@/components/settings/PrintSettings";
import SecuritySettings from "@/components/settings/SecuritySettings";
import PaymentMethodsSettings from "@/components/settings/PaymentMethodsSettings";
import StatusManager from "@/components/settings/StatusManager";
import AuditLogManager from "@/components/settings/AuditLogManager";
import UserProfileSettings from "@/components/settings/UserProfileSettings";
import DeviceDatabaseSettings from "@/components/settings/DeviceDatabaseSettings";
import SyncroSyncPanel from "@/components/settings/SyncroSyncPanel.jsx";
import SyncroAssetSyncPanel from "@/components/settings/SyncroAssetSyncPanel.jsx";
import SyncroInvoiceSyncPanel from "@/components/settings/SyncroInvoiceSyncPanel.jsx";
import SyncroClientSyncPanel from "@/components/settings/SyncroClientSyncPanel.jsx";
import CLISettings from "@/components/settings/CLISettings";
import EmailTemplateManager from "@/components/settings/EmailTemplateManager";
import SMSTemplateManager from "@/components/settings/SMSTemplateManager";
import TillModeSettings from "@/components/settings/TillModeSettings";
import EPOSCategorySettings from "@/components/settings/EPOSCategorySettings";
import EmailDomainSettings from "@/components/settings/EmailDomainSettings";
import ManufacturerSettings from "@/components/settings/ManufacturerSettings";
import TicketTypeManager from "@/components/settings/TicketTypeManager";
import SLAPolicyManager from "@/components/settings/SLAPolicyManager";
import ProductTypeManager from "@/components/settings/ProductTypeManager";
import PaymentTermsSettings from "@/components/settings/PaymentTermsSettings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function Settings() {
  const { theme, changeTheme, color, changeColor } = useTheme();
  const [tab, setTab] = useState("profile");
  const [statuses, setStatuses] = useState([]);
  const [workingHours, setWorkingHours] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [slaPolices, setSLAPolicies] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newHoliday, setNewHoliday] = useState({ name: "", date: "" });

  useEffect(() => {
    const loadData = async () => {
      try {
        const s = await base44.entities.StatusConfig.list();
        setStatuses(s);
        await new Promise(r => setTimeout(r, 300));
        
        const wh = await base44.entities.WorkingHours.list();
        setWorkingHours(wh.length ? wh : DAYS.map((_, i) => ({ day_of_week: i, is_working_day: i >= 1 && i <= 5, start_time: "09:00", end_time: "17:30", out_of_hours_rate: 1.5 })));
        await new Promise(r => setTimeout(r, 300));
        
        const h = await base44.entities.Holiday.list();
        setHolidays(h);
        await new Promise(r => setTimeout(r, 300));
        
        const sla = await base44.entities.SLAPolicy.list();
        setSLAPolicies(sla);
        await new Promise(r => setTimeout(r, 300));
        
        const cat = await base44.entities.ProductCategory.list();
        setCategories(cat);
        setLoading(false);
      } catch (err) {
        console.error('Failed to load settings:', err);
        setLoading(false);
      }
    };
    loadData();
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

  const addHoliday = async () => {
    if (!newHoliday.name || !newHoliday.date) return;
    const h = await base44.entities.Holiday.create(newHoliday);
    setHolidays(prev => [...prev, h]);
    setNewHoliday({ name: "", date: "" });
  };

  const tabs = [
    { key: "profile", label: "My Profile", icon: UserCircle },
    { key: "theme", label: "Theme", icon: Palette },
    { key: "syncro", label: "Syncro Sync", icon: RefreshCw },
    { key: "statuses", label: "Statuses", icon: Tag },
    { key: "workflows", label: "Workflows", icon: Tag },
    { key: "payment_methods", label: "Payment Methods", icon: Tag },
    { key: "payment_terms", label: "Payment Terms", icon: Tag },
    { key: "working_hours", label: "Working Hours", icon: Clock },
    { key: "sla", label: "SLA Policies", icon: Clock },
    { key: "categories", label: "Categories", icon: Tag },
    { key: "permissions", label: "Permissions", icon: Shield },
    { key: "security", label: "Security", icon: Lock },
    { key: "till_mode", label: "Till Mode", icon: Printer },
    { key: "epos_categories", label: "EPOS Categories", icon: ShoppingCart },
    { key: "printing", label: "Printing", icon: Printer },
    { key: "holidays", label: "Holidays", icon: Calendar },
    { key: "device_db", label: "Device Database", icon: Server },
    { key: "rmm_servers", label: "RMM Servers", icon: Server },
    { key: "audit_logs", label: "Audit Logs", icon: Bookmark },
    { key: "cli", label: "CLI / Caller ID", icon: Phone },
    { key: "email_templates", label: "Email Templates", icon: Mail },
    { key: "sms_templates", label: "SMS Templates", icon: MessageSquare },
    { key: "email_domains", label: "Email Domains", icon: Mail },
    { key: "manufacturers", label: "Manufacturers", icon: Tag },
    { key: "ticket_types", label: "Ticket Types", icon: Tag },
    { key: "product_types", label: "Product Types", icon: Tag },
  ];

  if (loading) return <div className="flex items-center justify-center h-full"><div className="animate-spin h-8 w-8 border-b-2 border-blue-500 rounded-full" /></div>;

  return (
    <div className="flex h-[calc(100vh-52px)] pb-[38px] overflow-hidden">
      <div className="w-48 bg-card border-r border-border p-3 space-y-1 flex-shrink-0 overflow-y-auto">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2 mb-3">Settings</p>
        {tabs.map(({ key, label, icon: Icon }) => (
          <button key={key} onClick={() => setTab(key)}
            className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${tab === key ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}>
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>

      <div className="flex-1 bg-background overflow-y-auto">
        <div className="p-6 space-y-6 max-w-6xl">
        {tab === "profile" && (
          <UserProfileSettings />
        )}

        {tab === "theme" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-foreground mb-4">Light / Dark Mode</h2>
              <div className="bg-card border border-border rounded-lg p-6 max-w-md">
                <div className="space-y-2">
                  <button
                    onClick={() => changeTheme('light')}
                    className={`w-full px-4 py-3 rounded-lg border-2 transition-colors text-left font-medium ${
                      theme === 'light'
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border hover:bg-muted'
                    }`}
                  >
                    ☀️ Light Mode
                  </button>
                  <button
                    onClick={() => changeTheme('dark')}
                    className={`w-full px-4 py-3 rounded-lg border-2 transition-colors text-left font-medium ${
                      theme === 'dark'
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border hover:bg-muted'
                    }`}
                  >
                    🌙 Dark Mode
                  </button>
                </div>
              </div>
            </div>

            <div>
              <h2 className="text-lg font-semibold text-foreground mb-4">Primary Color</h2>
              <div className="bg-card border border-border rounded-lg p-6 max-w-2xl">
                <p className="text-sm text-muted-foreground mb-4">Choose your accent color for buttons, links, and highlights</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {['blue', 'purple', 'green', 'red', 'orange', 'pink', 'cyan'].map(colorName => (
                    <button
                      key={colorName}
                      onClick={() => changeColor(colorName)}
                      className={`px-4 py-3 rounded-lg border-2 transition-all font-medium capitalize text-sm ${
                        color === colorName
                          ? `border-${colorName}-600 ring-2 ring-${colorName}-400 ring-offset-2`
                          : 'border-border hover:bg-muted'
                      }`}
                      style={
                        color === colorName
                          ? {
                              borderColor: `hsl(${theme === 'dark' 
                                ? ['259 89%', '142 76%', '0 84%', '29 89%', '330 81%', '188 94%'][['purple', 'green', 'red', 'orange', 'pink', 'cyan'].indexOf(colorName)]
                                : ['217 91%', '259 89%', '142 76%', '0 84%', '29 89%', '330 81%', '188 94%'][['blue', 'purple', 'green', 'red', 'orange', 'pink', 'cyan'].indexOf(colorName)]
                              } 50%)`,
                              backgroundColor: `hsl(${theme === 'dark' 
                                ? ['259 89%', '142 76%', '0 84%', '29 89%', '330 81%', '188 94%'][['purple', 'green', 'red', 'orange', 'pink', 'cyan'].indexOf(colorName)]
                                : ['217 91%', '259 89%', '142 76%', '0 84%', '29 89%', '330 81%', '188 94%'][['blue', 'purple', 'green', 'red', 'orange', 'pink', 'cyan'].indexOf(colorName)]
                              } 15%)`,
                              color: `hsl(${theme === 'dark' 
                                ? ['259 89%', '142 76%', '0 84%', '29 89%', '330 81%', '188 94%'][['purple', 'green', 'red', 'orange', 'pink', 'cyan'].indexOf(colorName)]
                                : ['217 91%', '259 89%', '142 76%', '0 84%', '29 89%', '330 81%', '188 94%'][['blue', 'purple', 'green', 'red', 'orange', 'pink', 'cyan'].indexOf(colorName)]
                              } 50%)`
                            }
                          : {}
                      }
                    >
                      {colorName}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "statuses" && (
          <StatusManager statuses={statuses} setStatuses={setStatuses} />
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
          <SLAPolicyManager policies={slaPolices} setPolicies={setSLAPolicies} />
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

        {tab === "payment_terms" && (
          <PaymentTermsSettings />
        )}

        {tab === "till_mode" && (
          <TillModeSettings />
        )}

        {tab === "epos_categories" && (
          <EPOSCategorySettings />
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

        {tab === "device_db" && (
          <DeviceDatabaseSettings />
        )}

        {tab === "audit_logs" && (
          <AuditLogManager />
        )}

        {tab === "cli" && (
          <CLISettings />
        )}

        {tab === "email_templates" && (
          <EmailTemplateManager statuses={statuses} />
        )}

        {tab === "sms_templates" && (
          <SMSTemplateManager statuses={statuses} />
        )}

        {tab === "email_domains" && (
          <div className="max-w-xl">
            <h2 className="text-lg font-semibold text-foreground mb-4">Email Domains</h2>
            <EmailDomainSettings />
          </div>
        )}

        {tab === "manufacturers" && (
          <div className="max-w-xl">
            <h2 className="text-lg font-semibold text-foreground mb-4">Manufacturers</h2>
            <ManufacturerSettings />
          </div>
        )}

        {tab === "ticket_types" && (
          <TicketTypeManager />
        )}

        {tab === "product_types" && (
          <ProductTypeManager />
        )}

        {tab === "syncro" && (
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold text-foreground mb-4">Syncro Integration</h2>
            <div className="space-y-4">
              <SyncroClientSyncPanel />
              <SyncroSyncPanel />
              <SyncroAssetSyncPanel />
              <SyncroInvoiceSyncPanel />
            </div>
          </div>
        )}
        </div>
        </div>
        </div>
        );
        }
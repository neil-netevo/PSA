import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useTheme } from "@/lib/ThemeContext";
import { Plus, Trash2, Save, Clock, Tag, Shield, Calendar, Server, Printer, Lock, Bookmark, RefreshCw, UserCircle, Phone, Mail, MessageSquare, ShoppingCart, Palette, Hash, Database, Building2, FileSpreadsheet, Moon, Zap, Download } from "lucide-react";

import UserAdmin from "@/components/settings/UserAdmin";
import UnifiedWorkflowStatusManager from "@/components/settings/UnifiedWorkflowStatusManager";
import RMMSettings from "@/components/settings/RMMSettings";
import CategoryManager from "@/components/settings/CategoryManager";
import PrintSettings from "@/components/settings/PrintSettings";
import SecuritySettings from "@/components/settings/SecuritySettings";
import PaymentMethodsSettings from "@/components/settings/PaymentMethodsSettings";
import AuditLogManager from "@/components/settings/AuditLogManager";
import UserProfileSettings from "@/components/settings/UserProfileSettings";
import DeviceDatabaseSettings from "@/components/settings/DeviceDatabaseSettings";
import PhoneGatewaySettings from "@/components/settings/PhoneGatewaySettings";
import EmailTemplateManager from "@/components/settings/EmailTemplateManager";
import SMSTemplateManager from "@/components/settings/SMSTemplateManager";
import RMMTemplateManager from "@/components/rmm/RMMTemplateManager";
import TillModeSettings from "@/components/settings/TillModeSettings";
import EPOSCategorySettings from "@/components/settings/EPOSCategorySettings";
import EmailDomainSettings from "@/components/settings/EmailDomainSettings";
import ManufacturerSettings from "@/components/settings/ManufacturerSettings";
import TicketTypeManager from "@/components/settings/TicketTypeManager";
import SLAPolicyManager from "@/components/settings/SLAPolicyManager";
import ProductTypeManager from "@/components/settings/ProductTypeManager";
import PaymentTermsSettings from "@/components/settings/PaymentTermsSettings";
import InternalCalendar from "@/components/settings/InternalCalendar";
import ReferenceNumberSettings from "@/components/settings/ReferenceNumberSettings";
import DeduplicateManager from "@/components/settings/DeduplicateManager";
import BackupManager from "@/components/settings/BackupManager";
import CompanySettings from "@/components/settings/CompanySettings";
import OpsRegisterSettings from "@/components/settings/OpsRegisterSettings";
import BookingInSettings from "@/components/settings/BookingInSettings";
import QuietHoursSettings from "@/components/settings/QuietHoursSettings";
import ServiceProvisioningManager from "@/components/settings/ServiceProvisioningManager";
import SettingsExport from "@/components/settings/SettingsExport";
import ModuleSettings from "@/components/settings/ModuleSettings";
import { MODULES, useModules } from "@/lib/modules";
import { Power } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function Settings() {
  const { theme, changeTheme, color, changeColor } = useTheme();
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get("tab") || "profile");
  const [statuses, setStatuses] = useState([]);
  const [workingHours, setWorkingHours] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [slaPolices, setSLAPolicies] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasSettingsAccess, setHasSettingsAccess] = useState(true);


  useEffect(() => {
    base44.auth.me().then(async (u) => {
      if (u?.email) {
        try {
          const perms = await base44.entities.UserPermission.filter({ user_email: u.email });
          if (perms.length > 0 && perms[0].permissions) {
            setHasSettingsAccess(perms[0].permissions.settings !== false);
          }
        } catch {}
      }
    }).catch(() => {});
  }, []);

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

  const tabs = [
    { key: "company", label: "Company Details", icon: Building2 },
    { key: "modules", label: "Modules", icon: Power },
    { key: "profile", label: "My Profile", icon: UserCircle },
    { key: "workflows", label: "Workflows & Statuses", icon: Tag },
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
    { key: "calendar", label: "Internal Calendar", icon: Calendar },
    { key: "device_db", label: "Device Database", icon: Server },
    { key: "rmm_servers", label: "RMM Servers", icon: Server },
    { key: "audit_logs", label: "Audit Logs", icon: Bookmark },
    { key: "cli", label: "Phone, SMS & Caller ID", icon: Phone },
    { key: "email_templates", label: "Email Templates", icon: Mail },
    { key: "sms_templates", label: "SMS Templates", icon: MessageSquare },
    { key: "rmm_templates", label: "RMM Templates", icon: Server },
    { key: "email_domains", label: "Email Domains", icon: Mail },
    { key: "manufacturers", label: "Manufacturers", icon: Tag },
    { key: "ticket_types", label: "Ticket Types", icon: Tag },
    { key: "product_types", label: "Product Types", icon: Tag },
    { key: "ref_numbers", label: "Reference Numbers", icon: Hash },
    { key: "deduplicate", label: "Deduplication", icon: Shield },
    { key: "backups", label: "Backups", icon: Database },
    { key: "export_settings", label: "Export Settings", icon: Download },
    { key: "ops_register", label: "Ops Register", icon: FileSpreadsheet },
    { key: "booking_in", label: "Booking-In", icon: Bookmark },
    { key: "quiet_hours", label: "Quiet Hours", icon: Moon },
    { key: "provisioning", label: "Service Provisioning", icon: Zap },
  ];

  const modOff = useModules().off;
  const hiddenTabs = new Set(MODULES.filter(m => modOff.has(m.key)).flatMap(m => m.settingsTabs));
  const visibleTabs = (hasSettingsAccess ? tabs : tabs.filter(t => t.key === "profile")).filter(t => !hiddenTabs.has(t.key));
  useEffect(() => { if (!visibleTabs.some(t => t.key === tab)) setTab("profile"); }, [hasSettingsAccess, modOff]);

  if (loading) return <div className="flex items-center justify-center h-full"><div className="animate-spin h-8 w-8 border-b-2 border-primary rounded-full" /></div>;

  return (
    <div className="flex h-[calc(100vh-52px)] pb-[38px] overflow-hidden">
      <div className="w-48 bg-card border-r border-border p-3 space-y-1 flex-shrink-0 overflow-y-auto">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2 mb-3">Settings</p>
        {visibleTabs.map(({ key, label, icon: Icon }) => (
          <button key={key} onClick={() => setTab(key)}
            className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${tab === key ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}>
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>

      <div className="flex-1 bg-background overflow-y-auto">
        <div className="p-6 space-y-6 max-w-6xl">
        {tab === "company" && (
          <CompanySettings />
        )}

        {tab === "profile" && (
          <UserProfileSettings />
        )}

        {tab === "workflows" && (
          <UnifiedWorkflowStatusManager />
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
            <Button onClick={saveWorkingHours} disabled={saving} className="bg-primary hover:bg-primary/90">
              <Save className="h-4 w-4 mr-1" /> {saving ? "Saving..." : "Save Working Hours"}
            </Button>
          </div>
        )}

        {tab === "sla" && (
          <SLAPolicyManager policies={slaPolices} setPolicies={setSLAPolicies} />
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

        {tab === "modules" && (
          <ModuleSettings />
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

        {tab === "calendar" && (
          <InternalCalendar />
        )}

        {tab === "device_db" && (
          <DeviceDatabaseSettings />
        )}

        {tab === "audit_logs" && (
          <AuditLogManager />
        )}

        {tab === "cli" && (
          <PhoneGatewaySettings />
        )}

        {tab === "email_templates" && (
          <EmailTemplateManager statuses={statuses} />
        )}

        {tab === "sms_templates" && (
          <SMSTemplateManager statuses={statuses} />
        )}

        {tab === "rmm_templates" && (
          <RMMTemplateManager />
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

        {tab === "ref_numbers" && (
          <ReferenceNumberSettings />
        )}

        {tab === "deduplicate" && (
          <DeduplicateManager />
        )}

        {tab === "backups" && (
          <BackupManager />
        )}

        {tab === "export_settings" && (
          <SettingsExport />
        )}

        {tab === "ops_register" && (
          <OpsRegisterSettings />
        )}

        {tab === "booking_in" && (
          <BookingInSettings />
        )}

        {tab === "quiet_hours" && (
          <QuietHoursSettings />
        )}

        {tab === "provisioning" && (
          <ServiceProvisioningManager />
        )}

        </div>
        </div>
        </div>
        );
        }
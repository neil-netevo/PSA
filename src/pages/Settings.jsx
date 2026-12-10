import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useTheme } from "@/lib/ThemeContext";
import { Save, Clock, Shield, Calendar, Server, Printer, Lock, UserCircle, Phone, Mail, MessageSquare, ShoppingCart, Hash, Database, Building2, Moon, Download } from "lucide-react";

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
import PushSettings from "@/components/settings/PushSettings";
import TravelSettings from "@/components/settings/TravelSettings";
import SalesTargetsSettings from "@/components/settings/SalesTargetsSettings";
import LeadFinderSettings from "@/components/settings/LeadFinderSettings";
import SalesAssistantSettings from "@/components/settings/SalesAssistantSettings";
import EmailTemplateManager from "@/components/settings/EmailTemplateManager";
import SMSTemplateManager from "@/components/settings/SMSTemplateManager";
import CannedReplyManager from "@/components/settings/CannedReplyManager";
import RMMTemplateManager from "@/components/rmm/RMMTemplateManager";
import TillModeSettings from "@/components/settings/TillModeSettings";
import EPOSCategorySettings from "@/components/settings/EPOSCategorySettings";
import EmailDomainSettings from "@/components/settings/EmailDomainSettings";
import EmailLimitsSettings from "@/components/settings/EmailLimitsSettings";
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
import BookingInSettings from "@/components/settings/BookingInSettings";
import QuietHoursSettings from "@/components/settings/QuietHoursSettings";
import SettingsExport from "@/components/settings/SettingsExport";
import ModuleSettings from "@/components/settings/ModuleSettings";
import IntegrationsSettings from "@/components/settings/IntegrationsSettings";
import { MODULES, useModules } from "@/lib/modules";
import { Sparkles, Puzzle, Workflow, Ticket as TicketIcon, FolderTree, CalendarClock, ClipboardCheck, CreditCard, Package, AtSign, Gauge, Factory, HardDrive, Copy, ScrollText, Search, BellRing, Car, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function Settings() {
  const { theme, changeTheme, color, changeColor } = useTheme();
  const [navFilter, setNavFilter] = useState("");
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
        
        const wh = await base44.entities.WorkingHours.list();
        setWorkingHours(wh.length ? wh : DAYS.map((_, i) => ({ day_of_week: i, is_working_day: i >= 1 && i <= 5, start_time: "09:00", end_time: "17:30", out_of_hours_rate: 1.5 })));
        
        const h = await base44.entities.Holiday.list();
        setHolidays(h);
        
        const sla = await base44.entities.SLAPolicy.list();
        setSLAPolicies(sla);
        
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

  // Grouped under headings in the side menu; order here is the order shown.
  const tabs = [
    { group: "Account", key: "profile", label: "My Profile", icon: UserCircle },
    { group: "Account", key: "push", label: "Phone Notifications", icon: BellRing },

    { group: "Organisation", key: "company", label: "Company Details", icon: Building2 },
    { group: "Organisation", key: "modules", label: "Modules", icon: Puzzle },
    { group: "Organisation", key: "working_hours", label: "Working Hours", icon: Clock },
    { group: "Organisation", key: "travel", label: "Travel & Traffic", icon: Car },
    { group: "Organisation", key: "quiet_hours", label: "Quiet Hours", icon: Moon },
    { group: "Organisation", key: "calendar", label: "Internal Calendar", icon: Calendar },
    { group: "Organisation", key: "ref_numbers", label: "Reference Numbers", icon: Hash },

    { group: "Users & Security", key: "permissions", label: "Permissions", icon: Shield },
    { group: "Users & Security", key: "security", label: "Security", icon: Lock },
    { group: "Users & Security", key: "audit_logs", label: "Audit Logs", icon: ScrollText },

    { group: "Service Desk", key: "workflows", label: "Workflows & Statuses", icon: Workflow },
    { group: "Service Desk", key: "ticket_types", label: "Ticket Types", icon: TicketIcon },
    { group: "Service Desk", key: "categories", label: "Categories", icon: FolderTree },
    { group: "Service Desk", key: "sla", label: "SLA Policies", icon: CalendarClock },
    { group: "Service Desk", key: "booking_in", label: "Booking-In", icon: ClipboardCheck },

    { group: "Sales & Billing", key: "sales_targets", label: "Sales Targets", icon: Target },
    { group: "Sales & Billing", key: "lead_finder", label: "Lead Finder", icon: Search },
    { group: "Sales & Billing", key: "sales_assistant", label: "Sales Assistant", icon: Sparkles },
    { group: "Sales & Billing", key: "payment_methods", label: "Payment Methods", icon: CreditCard },
    { group: "Sales & Billing", key: "payment_terms", label: "Payment Terms", icon: CalendarClock },
    { group: "Sales & Billing", key: "product_types", label: "Product Types", icon: Package },
    { group: "Sales & Billing", key: "printing", label: "Printing", icon: Printer },
    { group: "Sales & Billing", key: "till_mode", label: "Till Mode", icon: Printer },
    { group: "Sales & Billing", key: "epos_categories", label: "EPOS Categories", icon: ShoppingCart },

    { group: "Communication", key: "cli", label: "Phone, SMS & Caller ID", icon: Phone },
    { group: "Communication", key: "email_domains", label: "Email Domains", icon: AtSign },
    { group: "Communication", key: "email_limits", label: "Email Limits", icon: Gauge },

    { group: "Templates", key: "email_templates", label: "Email", icon: Mail },
    { group: "Templates", key: "sms_templates", label: "SMS", icon: MessageSquare },
    { group: "Templates", key: "chat_replies", label: "Chat Replies", icon: MessageSquare },
    { group: "Templates", key: "rmm_templates", label: "RMM", icon: Server },

    { group: "Devices & RMM", key: "rmm_servers", label: "RMM Servers", icon: Server },
    { group: "Devices & RMM", key: "integrations", label: "Security Integrations", icon: Shield },
    { group: "Devices & RMM", key: "device_db", label: "Device Database", icon: Database },
    { group: "Devices & RMM", key: "manufacturers", label: "Manufacturers", icon: Factory },

    { group: "Data", key: "backups", label: "Backups", icon: HardDrive },
    { group: "Data", key: "export_settings", label: "Export Settings", icon: Download },
    { group: "Data", key: "deduplicate", label: "Deduplication", icon: Copy },
  ];

  const modOff = useModules().off;
  const hiddenTabs = new Set(MODULES.filter(m => modOff.has(m.key)).flatMap(m => m.settingsTabs));
  const visibleTabs = (hasSettingsAccess ? tabs : tabs.filter(t => t.key === "profile" || t.key === "push")).filter(t => !hiddenTabs.has(t.key));
  useEffect(() => { if (!visibleTabs.some(t => t.key === tab)) setTab("profile"); }, [hasSettingsAccess, modOff]);
  const q = navFilter.trim().toLowerCase();
  const groups = Object.entries(visibleTabs
    .filter(t => !q || t.label.toLowerCase().includes(q) || t.group.toLowerCase().includes(q))
    .reduce((acc, t) => { (acc[t.group] ||= []).push(t); return acc; }, {}));

  if (loading) return <div className="flex items-center justify-center h-full"><div className="animate-spin h-8 w-8 border-b-2 border-primary rounded-full" /></div>;

  return (
    <div className="flex h-[calc(100vh-52px)] pb-[38px] overflow-hidden">
      <nav className="w-60 bg-card border-r border-border flex-shrink-0 overflow-y-auto">
        <div className="p-3 pb-2 sticky top-0 bg-card z-10 border-b border-border">
          <p className="text-sm font-semibold text-foreground px-1 mb-2">Settings</p>
          <div className="relative">
            <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input value={navFilter} onChange={e => setNavFilter(e.target.value)} placeholder="Find a setting…"
              className="w-full pl-8 pr-2 py-1.5 text-sm rounded-md bg-background border border-input focus:outline-none focus:ring-1 focus:ring-ring" />
          </div>
        </div>
        <div className="p-2 pb-6">
          {groups.map(([group, items]) => (
            <div key={group} className="mt-3 first:mt-1">
              <p className="px-2 mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">{group}</p>
              {items.map(({ key, label, icon: Icon }) => (
                <button key={key} onClick={() => setTab(key)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-sm text-left transition-colors ${tab === key ? "bg-primary/10 text-primary font-medium" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}>
                  <Icon className="h-4 w-4 flex-shrink-0" /><span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          ))}
          {groups.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">No setting matches “{navFilter}”.</p>}
        </div>
      </nav>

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

        {tab === "sales_targets" && (
          <SalesTargetsSettings />
        )}

        {tab === "lead_finder" && (
          <LeadFinderSettings />
        )}

        {tab === "sales_assistant" && (
          <SalesAssistantSettings />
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

        {tab === "travel" && (
          <TravelSettings />
        )}

        {tab === "push" && (
          <PushSettings />
        )}

        {tab === "email_templates" && (
          <EmailTemplateManager statuses={statuses} />
        )}

        {tab === "sms_templates" && (
          <SMSTemplateManager statuses={statuses} />
        )}

        {tab === "chat_replies" && (
          <CannedReplyManager />
        )}

        {tab === "rmm_templates" && (
          <RMMTemplateManager />
        )}

        {tab === "email_limits" && (
          <div className="max-w-3xl">
            <h2 className="text-lg font-semibold text-foreground mb-1">Email Limits</h2>
            <p className="text-sm text-muted-foreground mb-4">Your Resend plan, what's been used this month, and how much of it campaigns may use.</p>
            <EmailLimitsSettings />
          </div>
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

        {tab === "booking_in" && (
          <BookingInSettings />
        )}

        {tab === "quiet_hours" && (
          <QuietHoursSettings />
        )}

        {tab === "integrations" && (
          <IntegrationsSettings />
        )}

        </div>
        </div>
        </div>
        );
        }
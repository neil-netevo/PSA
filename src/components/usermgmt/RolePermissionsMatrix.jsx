import { Check, X } from "lucide-react";

const MODULES = [
  { key: "dashboard", label: "Dashboard" },
  { key: "clients", label: "Clients" },
  { key: "tickets", label: "Tickets" },
  { key: "assets", label: "Assets" },
  {
    key: "rmm", label: "RMM",
    subModules: [
      { key: "rmm_dashboard", label: "Dashboard" },
      { key: "rmm_devices", label: "Devices" },
      { key: "rmm_alerts", label: "Alerts" },
      { key: "rmm_scripts", label: "Scripts" },
      { key: "rmm_policies", label: "Policies" },
      { key: "rmm_patching", label: "Patching" },
      { key: "rmm_automations", label: "Automations" },
      { key: "rmm_reports", label: "Reports" },
    ]
  },
  { key: "products", label: "Products" },
  { key: "epos", label: "EPOS" },
  { key: "quotes", label: "Quotes" },
  { key: "invoices", label: "Invoices" },
  { key: "contracts", label: "Contracts" },
  { key: "recurring", label: "Recurring Schedules" },
  { key: "reports", label: "Reports" },
  { key: "security", label: "Security" },
  {
    key: "settings", label: "Settings",
    subModules: [
      { key: "settings_general", label: "General" },
      { key: "settings_statuses", label: "Statuses & Workflows" },
      { key: "settings_email_templates", label: "Email Templates" },
      { key: "settings_sms_templates", label: "SMS Templates" },
      { key: "settings_sla", label: "SLA Policies" },
      { key: "settings_holidays", label: "Holidays" },
      { key: "settings_categories", label: "Categories" },
      { key: "settings_print", label: "Print Settings" },
      { key: "settings_payment_methods", label: "Payment Methods" },
      { key: "settings_payment_terms", label: "Payment Terms" },
      { key: "settings_rmm", label: "RMM Settings" },
      { key: "settings_audit", label: "Audit Log" },
      { key: "settings_security", label: "Security Settings" },
    ]
  },
  { key: "users", label: "User Management" },
  { key: "crm", label: "CRM" },
  { key: "vendors", label: "Vendors" },
  { key: "parts_orders", label: "Parts Orders" },
  { key: "calendar", label: "Calendar" },
  { key: "missed_calls", label: "Missed Calls" },
  { key: "campaigns", label: "Campaigns" },
  { key: "notifications", label: "Notifications" },
  { key: "ai_analyst", label: "AI Analyst" },
  { key: "security_posture", label: "Security Posture" },
  { key: "stock_control", label: "Stock Control" },
  { key: "booking_in", label: "Booking In" },
  { key: "aged_debtors_bulk_amend", label: "Aged Debtors – Bulk Amend Status" },
];

const ROLES = ["Super Admin", "Admin", "Manager", "Technician", "Billing", "ReadOnly", "EPOS"];

const ROLE_DEFAULTS = {
  "Super Admin": { dashboard:true, clients:true, tickets:true, assets:true, rmm:true, products:true, epos:true, quotes:true, invoices:true, contracts:true, recurring:true, reports:true, security:true, settings:true, users:true, crm:true, vendors:true, parts_orders:true, calendar:true, missed_calls:true, campaigns:true, notifications:true, ai_analyst:true, stock_control:true, booking_in:true, aged_debtors_bulk_amend:true, security_posture:true },
  Admin:         { dashboard:true, clients:true, tickets:true, assets:true, rmm:true, products:true, epos:true, quotes:true, invoices:true, contracts:true, recurring:true, reports:true, security:true, settings:true, users:true, crm:true, vendors:true, parts_orders:true, calendar:true, missed_calls:true, campaigns:true, notifications:true, ai_analyst:true, stock_control:true, booking_in:true, aged_debtors_bulk_amend:true, security_posture:true },
  Manager:       { dashboard:true, clients:true, tickets:true, assets:true, rmm:true, products:true, epos:false, quotes:true, invoices:true, contracts:true, recurring:true, reports:true, security:false, settings:false, users:false, crm:true, vendors:true, parts_orders:true, calendar:true, missed_calls:true, campaigns:true, notifications:true, ai_analyst:true, stock_control:true, booking_in:true, aged_debtors_bulk_amend:true, security_posture:true },
  Technician:    { dashboard:true, clients:true, tickets:true, assets:true, rmm:true, products:false, epos:false, quotes:false, invoices:false, contracts:false, recurring:false, reports:false, security:true, settings:false, users:false, crm:false, vendors:false, parts_orders:true, calendar:true, missed_calls:false, campaigns:false, notifications:true, ai_analyst:false, stock_control:true, booking_in:true, aged_debtors_bulk_amend:false, security_posture:true },
  Billing:       { dashboard:true, clients:true, tickets:false, assets:false, rmm:false, products:true, epos:true, quotes:true, invoices:true, contracts:true, recurring:true, reports:true, security:false, settings:false, users:false, crm:false, vendors:false, parts_orders:false, calendar:false, missed_calls:false, campaigns:false, notifications:false, ai_analyst:true, stock_control:false, booking_in:false, aged_debtors_bulk_amend:false, security_posture:false },
  ReadOnly:      { dashboard:true, clients:true, tickets:true, assets:true, rmm:false, products:true, epos:false, quotes:true, invoices:true, contracts:true, recurring:false, reports:true, security:false, settings:false, users:false, crm:true, vendors:false, parts_orders:false, calendar:true, missed_calls:false, campaigns:false, notifications:false, ai_analyst:false, stock_control:true, booking_in:false, aged_debtors_bulk_amend:false, security_posture:false },
  EPOS:          { dashboard:false, clients:false, tickets:false, assets:false, rmm:false, products:false, epos:true, quotes:false, invoices:false, contracts:false, recurring:false, reports:false, security:false, settings:false, users:false, crm:false, vendors:false, parts_orders:false, calendar:false, missed_calls:false, campaigns:false, notifications:false, ai_analyst:false, stock_control:false, booking_in:false, aged_debtors_bulk_amend:false, security_posture:false },
};

export { MODULES, ROLES, ROLE_DEFAULTS };

export default function RolePermissionsMatrix() {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr>
            <th className="text-left py-2 px-3 text-muted-foreground font-medium bg-muted/50 rounded-tl-lg sticky left-0 z-10">Module</th>
            {ROLES.map(role => (
              <th key={role} className="py-2 px-3 text-center text-muted-foreground font-medium bg-muted/50 whitespace-nowrap">{role}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MODULES.map((mod, i) => (
            <tr key={mod.key} className={i % 2 === 0 ? "bg-background" : "bg-muted/20"}>
              <td className="py-2 px-3 font-medium text-foreground sticky left-0 bg-inherit">{mod.label}</td>
              {ROLES.map(role => {
                const allowed = ROLE_DEFAULTS[role]?.[mod.key] ?? false;
                return (
                  <td key={role} className="py-2 px-3 text-center">
                    {allowed
                      ? <Check className="h-3.5 w-3.5 text-green-500 mx-auto" />
                      : <X className="h-3.5 w-3.5 text-slate-300 mx-auto" />}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
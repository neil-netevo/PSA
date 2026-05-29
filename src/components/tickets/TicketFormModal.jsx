import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { ticketWindowStore } from "@/lib/ticketWindowStore";
import { base44 } from "@/api/base44Client";
import { Link } from "react-router-dom";
import {
  X, Save, Loader2, User, Phone, Mail, MapPin,
  Wifi, ShieldCheck, Database, Wrench, Settings2, Globe,
  ClipboardList, Zap, MessageSquare, CheckCircle, ChevronRight, Circle,
  Info, AlertCircle, Clock, Send, Trash2, Lock, Mail as MailIcon,
  CheckCircle2, AlertTriangle, Package, FileText, Briefcase,
  Eye, EyeOff, Plus, Copy, KeyRound, ChevronDown, CalendarDays
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import TicketPrintMenu from "@/components/tickets/TicketPrintMenu";
import PartsSection from "@/components/tickets/PartsSection";
import AssignToField from "@/components/tickets/AssignToField";
import TicketComms from "@/components/tickets/TicketComms";
import ClientFormModal from "@/components/clients/ClientFormModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import { logOutboundCall } from "@/lib/logOutboundCall";
import AssetPickerField from "@/components/tickets/AssetPickerField";
import AccessoriesField from "@/components/tickets/AccessoriesField";
import AssetFormModal from "@/components/assets/AssetFormModal";
import InvoiceFormModal from "@/components/invoices/InvoiceFormModal";
import AppointmentModal from "@/components/appointments/AppointmentModal";
import ThirdPartyRepairSection from "@/components/tickets/ThirdPartyRepairSection";
import { useTicketTypes } from "@/hooks/useTicketTypes";
import TagInput from "@/components/shared/TagInput";
import QuoteLinkPanel from "@/components/tickets/QuoteLinkPanel";

const WORKSHOP_STATUSES = ["New", "Awaiting Device", "In Diagnosis", "Awaiting Parts", "Repair in Progress", "QC Testing", "Ready for Collection", "Resolved"];
const RMM_STATUSES = ["New", "Assigned", "Waiting on Client", "Escalated", "Resolved"];

// Map ticket type to StatusConfig category
const TICKET_TYPE_TO_STATUS_CATEGORY = {
  "Workshop Repair": "Workshop",
  "Managed Services": "RMM/Service",
  "Break/Fix Onsite": "RMM/Service",
  "Internal IT": "RMM/Service",
  "Projects": "RMM/Service",
  "Onboarding": "RMM/Service",
  "Quote": "Quote",
};

const SERVICE_ICONS = [
  { key: "is_monitored",     label: "RMM",      icon: Wifi,        color: "text-blue-400" },
  { key: "managed_security", label: "Security",  icon: ShieldCheck, color: "text-red-400" },
  { key: "managed_backup",   label: "Backup",    icon: Database,    color: "text-green-400" },
  { key: "auto_patching",    label: "Patching",  icon: Wrench,      color: "text-orange-400" },
  { key: "managed_scripts",  label: "Scripts",   icon: Settings2,   color: "text-purple-400" },
  { key: "managed_policies", label: "Policies",  icon: Globe,       color: "text-cyan-400" },
];

const TYPE_CONFIG = {
  private: { label: "Private Note", icon: Lock,          color: "text-slate-400", bg: "bg-slate-50 border-slate-200 dark:bg-slate-800/60 dark:border-slate-700", badge: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300" },
  public:  { label: "Public Note",  icon: Globe,         color: "text-blue-500",  bg: "bg-blue-50 border-blue-200 dark:bg-blue-900/20 dark:border-blue-700/30",   badge: "bg-blue-100 text-blue-700 dark:bg-blue-600/30 dark:text-blue-300" },
  sms:     { label: "SMS",          icon: MessageSquare, color: "text-amber-500", bg: "bg-amber-50 border-amber-200 dark:bg-amber-900/20 dark:border-amber-700/30", badge: "bg-amber-100 text-amber-700 dark:bg-amber-600/30 dark:text-amber-300" },
  email:   { label: "Email",        icon: MailIcon,      color: "text-purple-500",bg: "bg-purple-50 border-purple-200 dark:bg-purple-900/20 dark:border-purple-700/30", badge: "bg-purple-100 text-purple-700 dark:bg-purple-600/30 dark:text-purple-300" },
};

function ContactPickerField({ clientId, value, onChange, onMakePrimary, originalClientContact }) {
  const [contacts, setContacts] = useState([]);
  const [open, setOpen] = useState(false);
  const [promoting, setPromoting] = useState(false);
  useEffect(() => {
    if (!clientId) { setContacts([]); return; }
    base44.entities.ClientContact.filter({ client_id: clientId }).then(setContacts).catch(() => {});
  }, [clientId]);
  const selectedContact = contacts.find(c => c.id === value);
  if (!clientId || contacts.length === 0) return (
    <div className="h-8 flex items-center text-xs text-muted-foreground">{clientId ? "No contacts" : "Select a client first"}</div>
  );

  const handleMakePrimary = async () => {
    if (!selectedContact || !onMakePrimary) return;
    setPromoting(true);
    await onMakePrimary(selectedContact);
    setPromoting(false);
  };

  const handleRevert = async () => {
    if (!originalClientContact || !onMakePrimary) return;
    setPromoting(true);
    await onMakePrimary(originalClientContact, true);
    setPromoting(false);
  };

  return (
    <div className="space-y-1">
      <div className="relative">
        <button onClick={() => setOpen(!open)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring h-8 text-left flex items-center justify-between">
          {selectedContact ? `${[selectedContact.first_name, selectedContact.last_name].filter(Boolean).join(" ")}` : "— Select contact —"}
          <span className="text-xs text-muted-foreground">▼</span>
        </button>
        {open && (
          <div className="absolute top-full left-0 right-0 mt-1 bg-background border border-input rounded-md shadow-md z-50 max-h-64 overflow-y-auto">
            <div onClick={() => { onChange(null); setOpen(false); }} className="px-3 py-2 text-xs text-muted-foreground hover:bg-accent cursor-pointer border-b">— None —</div>
            {contacts.map(c => (
              <div key={c.id} onClick={() => { onChange(c.id); setOpen(false); }} 
                className={`px-3 py-2 cursor-pointer border-b hover:bg-accent ${value === c.id ? "bg-secondary" : ""}`}>
                <div className="font-medium text-sm text-foreground">{[c.first_name, c.last_name].filter(Boolean).join(" ")}</div>
                {(c.job_title || c.email || c.phone) && (
                  <div className="text-xs text-muted-foreground mt-0.5 space-y-0.5">
                    {c.job_title && <div>{c.job_title}</div>}
                    {c.email && <div>{c.email}</div>}
                    {c.phone && <div>{c.phone}</div>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {selectedContact && onMakePrimary && (
        <div className="flex flex-wrap gap-2">
          <button onClick={handleMakePrimary} disabled={promoting}
            className="text-[10px] text-blue-600 hover:text-blue-800 hover:underline disabled:opacity-50">
            {promoting ? "Updating..." : "↑ Make primary contact"}
          </button>
          {originalClientContact && (
            <button onClick={handleRevert} disabled={promoting}
              className="text-[10px] text-muted-foreground hover:text-foreground hover:underline disabled:opacity-50">
              ↩ Revert to original
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SectionHeading({ icon: Icon, title, color = "text-foreground", isExpanded, onToggle, badge, badgeGreen, hasContent }) {
  return (
    <button
      onClick={onToggle}
      className="w-full flex items-center gap-2 border-b border-border hover:bg-muted/30 py-2"
    >
      <Icon className={`h-4 w-4 ${color}`} />
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <span className="flex-1" />
      {badge && (
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${badgeGreen ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300' : 'bg-muted text-muted-foreground'}`}>
          {badge}
        </span>
      )}
      {!badge && hasContent && (
        <span className="h-2 w-2 rounded-full bg-blue-500 flex-shrink-0" title="Has content" />
      )}
      <ChevronDown className={`h-4 w-4 transition-transform flex-shrink-0 ${isExpanded ? '' : '-rotate-90'}`} />
    </button>
  );
}

function ClientSidebar({ client, contracts, assets, slaPolicy, ticketPriority, onNavigateToClient, onOpenInvoice, onOpenAsset, ticketId }) {
  const priorityKey = { Critical: "resolution_time_critical", High: "resolution_time_high", Medium: "resolution_time_medium", Low: "resolution_time_low" };
  const responseKey = { Critical: "response_time_critical", High: "response_time_high", Medium: "response_time_medium", Low: "response_time_low" };
  const resolutionHrs = slaPolicy?.[priorityKey[ticketPriority]];
  const responseHrs = slaPolicy?.[responseKey[ticketPriority]];
  const [recentTickets, setRecentTickets] = useState([]);
  const [availableCredit, setAvailableCredit] = useState(0);
  const [outstandingBalance, setOutstandingBalance] = useState(0);
  const [outstandingInvoices, setOutstandingInvoices] = useState([]);

  useEffect(() => {
    if (!client?.id) { setRecentTickets([]); return; }
    base44.entities.Ticket.filter({ client_id: client.id }, "-updated_date", 10)
      .then(tickets => setRecentTickets(tickets.filter(t => t.id !== ticketId).slice(0, 6)))
      .catch(() => {});
  }, [client?.id, ticketId]);

  useEffect(() => {
    if (!client?.id) { setAvailableCredit(0); setOutstandingBalance(0); setOutstandingInvoices([]); return; }
    Promise.all([
      base44.entities.ClientCredit.filter({ client_id: client.id, status: "Available" }),
      base44.entities.ClientCredit.filter({ client_id: client.id, status: "Partially Used" }),
      base44.entities.Invoice.filter({ client_id: client.id }),
    ]).then(([av, pa, invs]) => {
      const total = [...av, ...pa].reduce((sum, c) => sum + ((c.amount || 0) - (c.amount_used || 0)), 0);
      setAvailableCredit(total);
      const unpaid = invs.filter(i => i.status !== "Paid" && i.status !== "Cancelled");
      setOutstandingInvoices(unpaid);
      const outstanding = unpaid.reduce((sum, i) => sum + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0);
      setOutstandingBalance(outstanding);
    }).catch(() => {});
  }, [client?.id]);

  if (!client) return (
    <div className="p-4">
      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Customer</p>
      <p className="text-xs text-muted-foreground">Select a client to see details.</p>
    </div>
  );

  return (
    <div className="space-y-0 divide-y divide-border">
      <div className="p-4">
        <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Customer</p>
        <div className="space-y-1.5">
          <button
            onClick={() => onNavigateToClient(client.id)}
            className="text-sm font-semibold text-foreground hover:text-blue-500 hover:underline cursor-pointer text-left"
          >{client.company_name}</button>
          {(client.first_name || client.last_name) && (
            <div className="flex items-center gap-1.5 text-xs text-foreground">
              <User className="h-3 w-3 text-muted-foreground" />{client.first_name} {client.last_name}
            </div>
          )}
          {client.phone && (
            <a href={`tel:${client.phone}`} className="flex items-center gap-1.5 text-xs text-foreground hover:text-blue-500"
              onClick={() => logOutboundCall(client.id, client.phone, client.company_name, ticketId)}>
              <Phone className="h-3 w-3 text-muted-foreground" />{client.phone}
            </a>
          )}
          {client.mobile && (
            <a href={`tel:${client.mobile}`} className="flex items-center gap-1.5 text-xs text-foreground hover:text-blue-500"
              onClick={() => logOutboundCall(client.id, client.mobile, client.company_name, ticketId)}>
              <Phone className="h-3 w-3 text-muted-foreground" />{client.mobile} <span className="text-muted-foreground">(mob)</span>
            </a>
          )}
          {client.email && (
            <a href={`mailto:${client.email}`} className="flex items-center gap-1.5 text-xs text-blue-500 hover:underline">
              <Mail className="h-3 w-3" />{client.email}
            </a>
          )}
          {(client.address_line1 || client.city) && (
            <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <MapPin className="h-3 w-3 mt-0.5 flex-shrink-0" />
              <span>{[client.address_line1, client.city, client.postcode].filter(Boolean).join(", ")}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 flex-wrap mt-1">
            {client.client_type && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{client.client_type}</span>
            )}
            {client.status === "On Hold" && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 font-medium">On Hold</span>
            )}
          </div>
          {client.notes && <p className="text-xs text-muted-foreground pt-1 border-t border-border mt-1">{client.notes}</p>}
        </div>
      </div>

      {recentTickets.length > 0 && (
        <div className="p-4">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Recent Tickets</p>
          <div className="space-y-1.5">
            {recentTickets.map(t => (
              <button
                key={t.id}
                onClick={() => { ticketWindowStore.getWindows().forEach(w => { if (!w.minimised) ticketWindowStore.minimize(w.id); }); window.location.href = `/tickets/${t.id}`; }}
                className="w-full text-left rounded-lg border border-border bg-muted px-2.5 py-2 hover:bg-accent transition-colors"
              >
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <span className="text-[10px] font-mono text-muted-foreground">#{t.ticket_number || t.id.slice(0,6)}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                    t.status === "Resolved" || t.status === "Closed" ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" :
                    t.status === "New" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" :
                    t.priority === "Critical" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" :
                    "bg-muted text-muted-foreground"
                  }`}>{t.status}</span>
                </div>
                <p className="text-xs text-foreground leading-tight truncate">{t.title}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {contracts.length > 0 && (
        <div className="p-4">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Contracts</p>
          <div className="space-y-2">
            {contracts.map(c => (
              <div key={c.id} className="rounded-lg bg-muted px-3 py-2">
                <div className="flex items-start justify-between gap-1">
                  <p className="text-xs font-medium text-foreground leading-tight">{c.title}</p>
                  <span className="text-xs px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 flex-shrink-0">Active</span>
                </div>
                {c.billing_cycle && <span className="text-xs text-muted-foreground">{c.billing_cycle}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {slaPolicy && (
        <div className="p-4">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">SLA Policy</p>
          <p className="text-xs font-medium text-foreground mb-2">{slaPolicy.name}</p>
          <div className="grid grid-cols-2 gap-1.5">
            <div className="bg-muted rounded px-2 py-1.5 text-center">
              <p className="text-[10px] text-muted-foreground">Response</p>
              <p className="text-xs font-bold text-foreground">{responseHrs ? `${responseHrs}h` : "—"}</p>
            </div>
            <div className="bg-muted rounded px-2 py-1.5 text-center">
              <p className="text-[10px] text-muted-foreground">Resolution</p>
              <p className="text-xs font-bold text-foreground">{resolutionHrs ? `${resolutionHrs}h` : "—"}</p>
            </div>
          </div>
        </div>
      )}

      {(availableCredit > 0 || outstandingBalance > 0) && (
        <div className="p-4">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Financial</p>
          <div className="space-y-1.5">
            {outstandingInvoices.length > 0 && (
              <div>
                <p className="text-[10px] text-orange-700 dark:text-orange-400 font-medium mb-1">Outstanding — £{outstandingBalance.toFixed(2)}</p>
                <div className="space-y-1">
                  {outstandingInvoices.map(inv => (
                    <button key={inv.id} onClick={() => onOpenInvoice && onOpenInvoice(inv)}
                      className="w-full text-left bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-500/30 rounded-lg px-3 py-1.5 hover:opacity-80 transition-opacity">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-mono text-orange-700 dark:text-orange-300">{inv.invoice_number || "—"}</span>
                        <span className="text-xs font-bold text-orange-700 dark:text-orange-300">£{Math.max(0, (inv.total || 0) - (inv.amount_paid || 0)).toFixed(2)}</span>
                      </div>
                      <span className={`text-[10px] ${inv.status === "Overdue" ? "text-red-600" : "text-orange-600"}`}>{inv.status}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {availableCredit > 0 && (
              <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-500/30 rounded-lg px-3 py-2">
                <p className="text-[10px] text-green-700 dark:text-green-400 font-medium">Available Credit</p>
                <p className="text-sm font-bold text-green-700 dark:text-green-300">£{availableCredit.toFixed(2)}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {assets.length > 0 && (
        <div className="p-4">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Devices ({assets.length})</p>
          <div className="space-y-1.5">
            {assets.map(a => (
              <div key={a.id} onClick={() => onOpenAsset && onOpenAsset(a)}
                className={`rounded-lg border px-2.5 py-2 cursor-pointer hover:opacity-80 transition-opacity ${a.is_monitored ? "bg-blue-50 border-blue-200 dark:bg-blue-500/10 dark:border-blue-500/20" : "bg-muted border-border"}`}>
                <div className="flex items-center justify-between gap-1">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground truncate">{a.name}</p>
                    <p className="text-[10px] text-muted-foreground">{a.asset_type}</p>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {SERVICE_ICONS.filter(s => a[s.key]).map(s => (
                      <span key={s.key} title={s.label} className={s.color}><s.icon className="h-3 w-3" /></span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function WorkflowSection({ ticketType, currentStep, onStepChange }) {
  const [workflow, setWorkflow] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!ticketType) { setLoading(false); return; }
    base44.entities.WorkflowTemplate.filter({ ticket_type: ticketType, is_active: true })
      .then(ws => { setWorkflow(ws[0] || null); setLoading(false); });
  }, [ticketType]);

  if (loading) return <p className="text-xs text-muted-foreground">Loading workflow...</p>;
  if (!workflow?.steps?.length) return (
    <p className="text-xs text-muted-foreground bg-muted rounded-lg p-3">No workflow configured for this ticket type.</p>
  );

  const steps = workflow.steps;
  const currentIdx = steps.findIndex(s => s.name === currentStep);

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground mb-3">Workflow: <span className="font-medium text-foreground">{workflow.name}</span></p>
      {steps.map((step, idx) => {
        const isDone = idx < currentIdx;
        const isCurrent = idx === currentIdx;
        const hasDetails = step.description || step.required_actions?.length || step.notes;
        return (
          <div key={idx} className={`rounded-lg border transition-colors ${isCurrent ? "bg-blue-50 border-blue-200 dark:bg-blue-600/15 dark:border-blue-500/40" : isDone ? "bg-green-50 border-green-200 dark:bg-green-600/10 dark:border-green-500/20" : "bg-card border-border"}`}>
            <button onClick={() => onStepChange(step.name)} className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left">
              {isDone ? <CheckCircle className="h-4 w-4 text-green-500 flex-shrink-0" /> :
               isCurrent ? <ChevronRight className="h-4 w-4 text-blue-500 flex-shrink-0" /> :
               <Circle className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
              <span className={`flex-1 text-sm font-medium ${isCurrent ? "text-blue-600 dark:text-blue-300" : isDone ? "text-green-600 dark:text-green-400" : "text-muted-foreground"}`}>{step.name}</span>
              <span className="text-xs text-muted-foreground">Step {idx + 1}</span>
            </button>
            {(isCurrent || isDone) && hasDetails && (
              <div className="px-3 pb-3 pt-0.5 border-t border-inherit space-y-1.5">
                {step.description && <p className="text-xs text-foreground flex items-start gap-1.5 mt-2"><Info className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0 mt-0.5" />{step.description}</p>}
                {step.required_actions?.length > 0 && (
                  <div className="mt-1">
                    <p className="text-xs font-semibold text-muted-foreground mb-1 flex items-center gap-1"><ClipboardList className="h-3.5 w-3.5" />Required Actions</p>
                    <ul className="ml-4 space-y-0.5">{step.required_actions.map((a, i) => <li key={i} className="text-xs text-foreground list-disc">{a}</li>)}</ul>
                  </div>
                )}
                {step.notes && <p className="text-xs text-amber-600 bg-amber-50 dark:bg-amber-500/10 dark:text-amber-400 rounded px-2 py-1 flex items-start gap-1.5 mt-1"><AlertCircle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />{step.notes}</p>}
              </div>
            )}
          </div>
        );
      })}
      <div className="flex gap-2 pt-1">
        {currentIdx > 0 && (
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onStepChange(steps[currentIdx - 1].name)}>← Previous</Button>
        )}
        {currentIdx >= 0 && currentIdx < steps.length - 1 && (
          <Button size="sm" className="h-7 text-xs bg-blue-600 hover:bg-blue-700" onClick={() => onStepChange(steps[currentIdx + 1].name)}>Next Step →</Button>
        )}
      </div>
    </div>
  );
}

function AISection({ ticket }) {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const analyse = async () => {
    setLoading(true);
    const res = await base44.integrations.Core.InvokeLLM({
      prompt: `You are an expert IT support technician. Analyse this support ticket and provide a concise diagnosis and resolution steps.
Ticket Type: ${ticket.ticket_type}
Priority: ${ticket.priority}
Title: ${ticket.title}
Description: ${ticket.description || "No description provided"}`,
      response_json_schema: {
        type: "object",
        properties: {
          diagnosis: { type: "string" },
          recommended_steps: { type: "array", items: { type: "string" } },
          estimated_time: { type: "string" },
          escalate: { type: "boolean" },
          escalation_reason: { type: "string" }
        }
      }
    });
    setResult(res);
    setLoading(false);
  };

  if (!result && !loading) return (
    <Button size="sm" onClick={analyse} className="bg-purple-600 hover:bg-purple-700 gap-1.5 text-xs">
      <Zap className="h-3.5 w-3.5" /> Analyse with AI
    </Button>
  );

  if (loading) return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground py-3">
      <Loader2 className="h-4 w-4 animate-spin text-purple-500" /> Analysing ticket...
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-500/30 rounded-lg p-3">
        <p className="text-xs font-semibold text-purple-600 dark:text-purple-300 mb-1 flex items-center gap-1.5"><Zap className="h-3.5 w-3.5" />Diagnosis</p>
        <p className="text-sm text-foreground">{result.diagnosis}</p>
      </div>
      {result.recommended_steps?.length > 0 && (
        <div className="border border-border rounded-lg p-3">
          <p className="text-xs font-semibold text-foreground mb-2 flex items-center gap-1.5"><ClipboardList className="h-3.5 w-3.5 text-blue-500" />Recommended Steps</p>
          <ol className="space-y-1.5 ml-4">
            {result.recommended_steps.map((s, i) => <li key={i} className="text-sm text-foreground list-decimal">{s}</li>)}
          </ol>
        </div>
      )}
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        {result.estimated_time && <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Est. {result.estimated_time}</span>}
        {result.escalate && (
          <span className="flex items-center gap-1 text-red-500 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 rounded px-2 py-1">
            <AlertTriangle className="h-3.5 w-3.5" /> Escalate: {result.escalation_reason}
          </span>
        )}
      </div>
      <Button size="sm" variant="outline" onClick={analyse} className="h-7 text-xs">Re-analyse</Button>
    </div>
  );
}


function CommsSection({ ticketId, ticket, client }) {
  const [notes, setNotes] = useState([]);
  const [content, setContent] = useState("");
  const [noteType, setNoteType] = useState("public");
  const [recipient, setRecipient] = useState({ name: "", address: "" });
  const [emailSubject, setEmailSubject] = useState("");
  const [contacts, setContacts] = useState([]);
  const [saving, setSaving] = useState(false);
  const [user, setUser] = useState(null);

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
    if (ticketId) base44.entities.TicketNote.filter({ ticket_id: ticketId }, "-created_date").then(setNotes);
  }, [ticketId]);

  useEffect(() => {
    if (client?.id) base44.entities.ClientContact.filter({ client_id: client.id }).then(setContacts).catch(() => {});
    if (noteType === "sms" && client) setRecipient({ name: client.company_name, address: client.mobile || client.phone || "" });
    else if (noteType === "email" && client) {
      setRecipient({ name: client.company_name, address: client.email || "" });
      setEmailSubject(`Re: Ticket ${ticket?.ticket_number || ""} - ${ticket?.title || ""}`);
    }
  }, [noteType, client]);

  const allOptions = [
    ...(client?.mobile ? [{ label: `${client.company_name} (${client.mobile})`, address: client.mobile, type: "sms" }] : []),
    ...(client?.phone ? [{ label: `${client.company_name} (${client.phone})`, address: client.phone, type: "sms" }] : []),
    ...(client?.email ? [{ label: `${client.company_name} (${client.email})`, address: client.email, type: "email" }] : []),
    ...contacts.flatMap(c => [
      c.mobile ? { label: `${c.first_name} ${c.last_name} (${c.mobile})`, address: c.mobile, type: "sms" } : null,
      c.email ? { label: `${c.first_name} ${c.last_name} (${c.email})`, address: c.email, type: "email" } : null,
    ]).filter(Boolean),
  ];
  const recipientOptions = allOptions.filter(o => o.type === noteType);

  const send = async () => {
    if (!content.trim() || !ticketId) return;
    setSaving(true);
    const noteData = {
      ticket_id: ticketId, content: content.trim(), note_type: noteType,
      is_public: noteType !== "private",
      author_name: user?.full_name || user?.email || "Unknown",
      recipient_name: (noteType === "sms" || noteType === "email") ? recipient.name : "",
      recipient_address: (noteType === "sms" || noteType === "email") ? recipient.address : "",
      send_status: "pending",
    };
    const note = await base44.entities.TicketNote.create(noteData);
    if (noteType === "sms" && recipient.address) {
      const r = await base44.functions.invoke("sendTicketSMS", { to: recipient.address, message: content.trim(), ticket_id: ticketId });
      await base44.entities.TicketNote.update(note.id, { send_status: r.data?.error ? "failed" : "sent", send_error: r.data?.error });
      note.send_status = r.data?.error ? "failed" : "sent";
    } else if (noteType === "email" && recipient.address) {
      const r = await base44.functions.invoke("sendTicketEmail", { to: recipient.address, subject: emailSubject, body: content.trim(), ticket_id: ticketId });
      await base44.entities.TicketNote.update(note.id, { send_status: r.data?.error ? "failed" : "sent", send_error: r.data?.error });
      note.send_status = r.data?.error ? "failed" : "sent";
    } else { note.send_status = "sent"; }
     setNotes(prev => [note, ...prev]);
     setContent("");
     setEmailSubject("");
     setSaving(false);
  };

  const cfg = TYPE_CONFIG[noteType];

  return (
    <div className="space-y-4">
      {!ticketId && (
        <p className="text-xs text-muted-foreground bg-muted rounded-lg p-3">Save the ticket first to add communications.</p>
      )}
      {ticketId && (
        <>
          <div className="border border-border rounded-lg overflow-hidden bg-card">
            <div className="flex border-b border-border bg-muted/50">
              {Object.entries(TYPE_CONFIG).map(([k, v]) => {
                const Icon = v.icon;
                return (
                  <button key={k} onClick={() => setNoteType(k)}
                    className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors ${noteType === k ? `border-current ${v.color}` : "border-transparent text-muted-foreground hover:text-foreground"}`}>
                    <Icon className="h-3.5 w-3.5" /> {v.label}
                  </button>
                );
              })}
            </div>
            <div className="p-3 space-y-2">
              {noteType === "email" && (
                <input value={emailSubject} onChange={e => setEmailSubject(e.target.value)} placeholder="Subject..."
                  className="w-full bg-background border border-input text-foreground text-xs rounded-md px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring" />
              )}
              {(noteType === "sms" || noteType === "email") && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground whitespace-nowrap">To:</span>
                  {recipientOptions.length > 0 ? (
                    <select value={recipient.address}
                      onChange={e => { const o = recipientOptions.find(o => o.address === e.target.value); if (o) setRecipient({ name: o.label.split(" (")[0], address: o.address }); }}
                      className="flex-1 bg-background border border-input text-foreground text-xs rounded-md px-2 py-1.5">
                      <option value="">-- Select recipient --</option>
                      {recipientOptions.map((o, i) => <option key={i} value={o.address}>{o.label}</option>)}
                    </select>
                  ) : (
                    <input value={recipient.address} onChange={e => setRecipient(r => ({ ...r, address: e.target.value }))}
                      placeholder={noteType === "sms" ? "Phone number..." : "Email address..."}
                      className="flex-1 bg-background border border-input text-foreground text-xs rounded-md px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring" />
                  )}
                </div>
              )}
              <textarea value={content} onChange={e => setContent(e.target.value)}
                placeholder={noteType === "sms" ? "SMS message..." : noteType === "email" ? "Email body..." : "Add a note..."}
                rows={4}
                className="w-full bg-background border border-input text-foreground text-sm rounded-md px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
              <div className="flex justify-end">
                <Button size="sm" onClick={send}
                  disabled={saving || !content.trim() || ((noteType === "sms" || noteType === "email") && !recipient.address)}
                  className={`gap-1.5 text-xs ${noteType === "sms" ? "bg-amber-600 hover:bg-amber-700" : noteType === "email" ? "bg-purple-600 hover:bg-purple-700" : noteType === "public" ? "bg-blue-600 hover:bg-blue-700" : "bg-slate-600 hover:bg-slate-500"}`}>
                  <Send className="h-3.5 w-3.5" />
                  {saving ? "Sending..." : noteType === "sms" ? "Send SMS" : noteType === "email" ? "Send Email" : noteType === "public" ? "Post Public Note" : "Add Note"}
                </Button>
              </div>
            </div>
          </div>

          {notes.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-6">No notes yet.</p>
          ) : (
            <div className="space-y-2">
              {notes.map(note => {
                const t = note.note_type || (note.is_public ? "public" : "private");
                const c = TYPE_CONFIG[t] || TYPE_CONFIG.private;
                const Icon = c.icon;
                return (
                  <div key={note.id} className={`rounded-lg border p-3 space-y-2 ${c.bg}`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${c.badge}`}>
                          <Icon className="h-3 w-3" /> {c.label}
                        </span>
                        {note.recipient_name && <span className="text-xs text-muted-foreground">→ {note.recipient_name}</span>}
                        <span className="text-xs font-medium text-foreground">{note.author_name}</span>
                        <span className="text-xs text-muted-foreground">{new Date(note.created_date).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                        {note.send_status === "sent" && <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />}
                        {note.send_status === "failed" && <span className="text-xs text-red-500 flex items-center gap-1"><AlertCircle className="h-3 w-3" />{note.send_error || "Failed"}</span>}
                      </div>
                      <button onClick={async () => { await base44.entities.TicketNote.delete(note.id); setNotes(prev => prev.filter(n => n.id !== note.id)); }}
                        className="text-muted-foreground hover:text-red-500 transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="prose prose-sm max-w-none [&>*]:my-0 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
                      <ReactMarkdown
                        components={{
                          a: ({node, ...props}) => <a {...props} className="text-blue-600 hover:underline" />,
                          p: ({children}) => <p className="text-sm text-foreground">{children}</p>,
                          ul: ({children}) => <ul className="text-sm text-foreground list-disc ml-4">{children}</ul>,
                          ol: ({children}) => <ol className="text-sm text-foreground list-decimal ml-4">{children}</ol>,
                          li: ({children}) => <li className="text-sm text-foreground">{children}</li>,
                          blockquote: ({children}) => <blockquote className="text-sm text-muted-foreground border-l-4 border-muted pl-3">{children}</blockquote>,
                          code: ({children}) => <code className="text-sm bg-muted px-1.5 py-0.5 rounded font-mono text-foreground">{children}</code>,
                          pre: ({children}) => <pre className="text-sm bg-muted p-2 rounded overflow-auto">{children}</pre>,
                        }}
                      >
                        {note.content}
                      </ReactMarkdown>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const ASSET_CRED_TYPES = ["Windows Login", "BIOS/PIN", "Bitlocker Key", "Login", "SSH Key", "Other"];

function DevicePasswordsSection({ assetId, clientId, newAssetData, onAssetCreated }) {
  const [credentials, setCredentials] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ name: "", credential_type: "Windows Login", username: "", encrypted_password: "", notes: "" });
  const [editCred, setEditCred] = useState(null);
  const [showPassIds, setShowPassIds] = useState({});
  const [saving, setSaving] = useState(false);
  const [creatingAsset, setCreatingAsset] = useState(false);

  const load = () => {
    if (!assetId) return;
    base44.entities.SecureCredential.filter({ asset_id: assetId }).then(setCredentials);
  };

  useEffect(() => { load(); }, [assetId]);

  // If no assetId yet, offer to save asset first then open password modal
  const handleAddPassword = async () => {
    if (assetId) {
      // Asset already exists, open modal directly
      setForm({ name: "", credential_type: "Windows Login", username: "", encrypted_password: "", notes: "" });
      setEditCred(null);
      setShowModal(true);
      return;
    }
    // Need to create asset first
    setCreatingAsset(true);
    let name = newAssetData?.name?.trim();
    const assetPayload = name
      ? { ...newAssetData, client_id: clientId, status: "Active" }
      : { name: "TBC", asset_type: "Other", client_id: clientId, status: "Active" };
    const created = await base44.entities.Asset.create(assetPayload);
    setCreatingAsset(false);
    onAssetCreated(created);
    setForm({ name: "", credential_type: "Windows Login", username: "", encrypted_password: "", notes: "" });
    setEditCred(null);
    setShowModal(true);
  };

  const openEdit = (c) => { setForm({ name: c.name, credential_type: c.credential_type, username: c.username || "", encrypted_password: c.encrypted_password || "", notes: c.notes || "" }); setEditCred(c); setShowModal(true); };

  const save = async () => {
    setSaving(true);
    const data = { ...form, asset_id: assetId, client_id: clientId };
    if (editCred?.id) await base44.entities.SecureCredential.update(editCred.id, data);
    else await base44.entities.SecureCredential.create(data);
    setSaving(false);
    setShowModal(false);
    load();
  };

  const deleteCred = async (id) => {
    if (!confirm("Delete this credential?")) return;
    await base44.entities.SecureCredential.delete(id);
    load();
  };

  if (!assetId && !clientId) return (
    <p className="text-xs text-muted-foreground bg-muted rounded-lg p-3">Select a client first to manage device passwords.</p>
  );

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={handleAddPassword} disabled={creatingAsset} className="gap-1.5 text-xs h-7">
          {creatingAsset ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
          {creatingAsset ? "Saving asset..." : "Add Password"}
        </Button>
      </div>

      {!assetId && (
        <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/30 rounded-lg p-2.5 mb-2">
          Clicking "Add Password" will save the asset details entered above (or create one called "Enter Later" if none entered).
        </p>
      )}
      {credentials.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-4">No passwords stored for this device.</p>
      ) : (
        <div className="space-y-2">
          {credentials.map(c => (
            <div key={c.id} className="bg-muted border border-border rounded-lg px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-medium text-foreground">{c.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-background text-muted-foreground text-[10px] border border-border">{c.credential_type}</span>
                  </div>
                  {c.username && <p className="text-[10px] text-muted-foreground mt-0.5 font-mono">User: {c.username}</p>}
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="font-mono text-xs text-foreground">{showPassIds[c.id] ? c.encrypted_password : "••••••••"}</span>
                    <button onClick={() => setShowPassIds(p => ({ ...p, [c.id]: !p[c.id] }))} className="text-muted-foreground hover:text-foreground">
                      {showPassIds[c.id] ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    </button>
                    <button onClick={() => navigator.clipboard.writeText(c.encrypted_password)} className="text-muted-foreground hover:text-foreground">
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <button onClick={() => openEdit(c)} className="h-6 w-6 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-background">
                    <Wrench className="h-3 w-3" />
                  </button>
                  <button onClick={() => deleteCred(c.id)} className="h-6 w-6 flex items-center justify-center rounded text-red-400 hover:text-red-600">
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
          <div className="bg-card border border-border rounded-xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
                <Lock className="h-4 w-4 text-blue-500" />
                {editCred ? "Edit Password" : "Add Device Password"}
              </h2>
              <button onClick={() => setShowModal(false)} className="text-muted-foreground hover:text-foreground">✕</button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Name *</label>
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Windows Admin" className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Type</label>
                <select value={form.credential_type} onChange={e => setForm(f => ({ ...f, credential_type: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {ASSET_CRED_TYPES.map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Username</label>
                <input value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} placeholder="e.g. Administrator" className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Password / Key</label>
                <input value={form.encrypted_password} onChange={e => setForm(f => ({ ...f, encrypted_password: e.target.value }))} placeholder="Password or recovery key" className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
                <input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Optional" className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring" />
              </div>
            </div>
            <div className="flex justify-end gap-2 p-4 border-t border-border">
              <Button variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
              <Button onClick={save} disabled={saving || !form.name} className="bg-blue-600 hover:bg-blue-700">
                {saving ? "Saving..." : "Save"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function useScrollOverflow(ref) {
  const [hasMore, setHasMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setHasMore(el.scrollHeight - el.scrollTop - el.clientHeight > 40);
    check();
    el.addEventListener("scroll", check);
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => { el.removeEventListener("scroll", check); ro.disconnect(); };
  }, [ref]);
  return hasMore;
}

export default function TicketFormModal({ ticket, clients, onClose, onSave, stackIndex = 0, onNewTicket, embedded = false, onAutoSave, onDirtyChange, closeRef }) {
  const navigate = useNavigate();
  const { ticketTypes } = useTicketTypes();
  const getDefault3WorkingDays = () => {
    const d = new Date();
    let added = 0;
    while (added < 3) {
      d.setDate(d.getDate() + 1);
      const day = d.getDay();
      if (day !== 0 && day !== 6) added++;
    }
    d.setHours(17, 0, 0, 0);
    return d.toISOString().slice(0, 16);
  };

  const formRef = useRef(null); // always tracks latest form to avoid stale closure in autoSave
  const [form, setForm] = useState(() => {
    const initial = ticket
      ? { ...ticket, notify_client_on_status_change: ticket.notify_client_on_status_change ?? false }
      : { title: "", description: "", ticket_type: "Workshop Repair", status: "New", priority: "Normal", client_id: "", assigned_to: "-", workflow_step: "", due_date: getDefault3WorkingDays(), notify_client_on_status_change: false };
    formRef.current = initial;
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const savedTicketIdRef = useRef(ticket?.id || null); // tracks the DB id after auto-create
  const autoSaveInFlightRef = useRef(false); // prevents concurrent creates

  // Auto-save: create/update ticket silently when title + client are present
  const autoSave = useCallback(async (currentForm) => {
    if (!currentForm.title?.trim()) return;
    // If a create is in flight, skip to prevent duplicate ticket creation
    if (!savedTicketIdRef.current && autoSaveInFlightRef.current) return;
    autoSaveInFlightRef.current = true;
    setAutoSaving(true);
    const data = {
      ticket_type: "Workshop Repair",
      status: "New",
      priority: "Normal",
      ...currentForm,
    };
    if (!data.ticket_number) {
      const res = await base44.functions.invoke("getNextTicketNumber", {});
      data.ticket_number = res.data?.ticket_number || "24001";
    }
    let saved;
    if (savedTicketIdRef.current) {
      saved = await base44.entities.Ticket.update(savedTicketIdRef.current, data);
    } else {
      saved = await base44.entities.Ticket.create(data);
      savedTicketIdRef.current = saved.id;
    }
    autoSaveInFlightRef.current = false;
    setForm(f => ({ ...f, ticket_number: data.ticket_number, id: saved?.id || savedTicketIdRef.current }));
    if (onAutoSave) onAutoSave({ ...data, id: savedTicketIdRef.current });
    setAutoSaving(false);
  }, [onAutoSave]);

  // Dragging
  const scrollRef = useRef(null);
  const hasMoreContent = useScrollOverflow(scrollRef);
  const dragRef = useRef(null);
  const posRef = useRef(null);
  const [pos, setPos] = useState(null); // null = centered (default)

  const onMouseDown = useCallback((e) => {
    if (e.target.closest("button, input, select, textarea, a")) return;
    const rect = dragRef.current?.getBoundingClientRect();
    if (!rect) return;
    posRef.current = { startX: e.clientX, startY: e.clientY, origX: rect.left, origY: rect.top };
    const onMove = (ev) => {
      const dx = ev.clientX - posRef.current.startX;
      const dy = ev.clientY - posRef.current.startY;
      setPos({ x: posRef.current.origX + dx, y: posRef.current.origY + dy });
    };
    const onUp = () => { document.removeEventListener("mousemove", onMove); document.removeEventListener("mouseup", onUp); };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, []);

  // Auto-assign to current user on new ticket
  useEffect(() => {
    if (!ticket) {
      base44.auth.me().then(me => {
        const name = me?.full_name || me?.email || "";
        if (name && form.assigned_to === "-") setForm(f => ({ ...f, assigned_to: name }));
      }).catch(() => {});
    }
  }, []);
  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [newlyCreatedInvoice, setNewlyCreatedInvoice] = useState(null);
  const [client, setClient] = useState(() => (clients || []).find(c => c.id === ticket?.client_id) || null);
  const [originalClientContact, setOriginalClientContact] = useState(null); // snapshot before making primary
  const [contracts, setContracts] = useState([]);
  const [assets, setAssets] = useState([]);
  const [slaPolicy, setSlaPolicy] = useState(null);
  const [newAssetData, setNewAssetData] = useState(null); // pending new asset to create on save
  const [expandedSections, setExpandedSections] = useState(ticket ? { comms: true, passwords: false, accessories: false } : {}); // new ticket: all collapsed; existing: comms open
  const [sidebarEditAsset, setSidebarEditAsset] = useState(null);
  const [sidebarEditInvoice, setSidebarEditInvoice] = useState(null);
  const [commsNoteCount, setCommsNoteCount] = useState(0);
  const [pendingComms, setPendingComms] = useState(null); // { content, sendAsSMS, sendAsEmail, recipient }
  const [pendingCommsDialog, setPendingCommsDialog] = useState(null); // { action: "save"|"close" }
  const pendingCommsRef = useRef(null);
  const [appointments, setAppointments] = useState([]);
  const [showAppointmentModal, setShowAppointmentModal] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState(null);
  const [showNewClientModal, setShowNewClientModal] = useState(false);
  const [hasInvoice, setHasInvoice] = useState(false);
  const [showNoInvoiceWarning, setShowNoInvoiceWarning] = useState(false);
  const [clientTickets, setClientTickets] = useState([]);

  // Load client tickets when client is selected (for rework ticket picker)
  useEffect(() => {
    if (!form.client_id) {
      setClientTickets([]);
      return;
    }
    base44.entities.Ticket.filter({ client_id: form.client_id }, "-updated_date", 50)
      .then(tickets => setClientTickets(tickets.filter(t => t.id !== ticket?.id)))
      .catch(() => {});
  }, [form.client_id, ticket?.id]);

  // Load note count for comms badge
  useEffect(() => {
    const id = ticket?.id || savedTicketIdRef.current;
    if (id) {
      base44.entities.TicketNote.filter({ ticket_id: id }).then(n => setCommsNoteCount(n.length)).catch(() => {});
      base44.entities.Appointment.filter({ ticket_id: id }).then(setAppointments).catch(() => {});
      base44.entities.Invoice.filter({ ticket_id: id }).then(invs => setHasInvoice(invs.length > 0)).catch(() => {});
    }
  }, [ticket?.id]);

  const handleAssetChange = (assetId, newAsset) => {
    set("asset_id", assetId || "");
    setNewAssetData(newAsset || null);
  };

  const set = (k, v) => {
    setForm(f => {
      const next = { ...f, [k]: v };
      formRef.current = next;
      return next;
    });
    if (onDirtyChange) onDirtyChange(true);
  };

  const handleSelectClient = (c) => {
    setClient(c || null);
    setForm(f => {
      const next = { ...f, client_id: c?.id || "" };
      formRef.current = next;
      // Auto-save when client is selected (if title exists)
      if (next.title?.trim()) autoSave(next);
      return next;
    });
  };

  // Load client data when client_id changes
  useEffect(() => {
    const clientId = form.client_id;
    if (!clientId) { setClient(null); setContracts([]); setAssets([]); setSlaPolicy(null); return; }

    const resolveClient = async () => {
      // Try to find in passed clients list first, then fetch directly by ID
      let c = (clients || []).find(cl => cl.id === clientId);
      if (!c) {
        c = await base44.entities.Client.get(clientId).catch(() => null);
      }
      setClient(c || null);
      if (c) {
        try {
          const conts = await base44.entities.Contract.filter({ client_id: c.id });
          await new Promise(r => setTimeout(r, 100)); // Small delay to avoid rate limit
          const ass = await base44.entities.Asset.filter({ client_id: c.id });
          
          const active = conts.filter(x => x.status === "Active");
          setContracts(active);
          setAssets(ass);
          const withSLA = active.find(x => x.sla_policy_id);
          if (withSLA) {
            const policies = await base44.entities.SLAPolicy.filter({ id: withSLA.sla_policy_id });
            if (policies[0]) setSlaPolicy(policies[0]);
          }
        } catch (err) {
          console.error("Error loading client data:", err);
        }
      }
    };

    resolveClient();
  }, [form.client_id]);

  // Dynamically load statuses from workflow based on ticket type, falling back to StatusConfig
  const [workflowStatuses, setWorkflowStatuses] = useState([]);
  useEffect(() => {
    if (!form.ticket_type) { setWorkflowStatuses([]); return; }

    const loadFallbackStatuses = async () => {
      const category = TICKET_TYPE_TO_STATUS_CATEGORY[form.ticket_type];
      if (category) {
        const configs = await base44.entities.StatusConfig.filter({ category }).catch(() => []);
        if (configs.length > 0) {
          const sorted = [...configs].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
          return sorted.map(s => s.name);
        }
      }
      // Final fallback to hardcoded lists
      return form.ticket_type === "Workshop Repair" ? WORKSHOP_STATUSES : RMM_STATUSES;
    };

    const findWorkflow = async () => {
      // First try exact ticket_type match
      let ws = await base44.entities.WorkflowTemplate.filter({ ticket_type: form.ticket_type, is_active: true }).catch(() => []);
      // If no match, try finding a workflow whose name matches the ticket type (e.g. "Quote" workflow tagged as another type)
      if (!ws[0]?.steps?.length) {
        const all = await base44.entities.WorkflowTemplate.filter({ is_active: true }).catch(() => []);
        const nameMatch = all.find(w => w.name?.toLowerCase().includes(form.ticket_type.toLowerCase()) && w.steps?.length);
        if (nameMatch) ws = [nameMatch];
      }
      return ws;
    };

    findWorkflow().then(async ws => {
      if (ws[0]?.steps?.length) {
        const stepNames = ws[0].steps.map(s => s.name);
        if (!stepNames.includes("Resolved")) stepNames.push("Resolved");
        setWorkflowStatuses(stepNames);
      } else {
        const fallback = await loadFallbackStatuses();
        setWorkflowStatuses(fallback);
      }
    }).catch(async () => {
      const fallback = await loadFallbackStatuses();
      setWorkflowStatuses(fallback);
    });
  }, [form.ticket_type]);

  // Sync status when ticket type changes (new tickets stay "New", existing tickets reset only if invalid)
  useEffect(() => {
    const statuses = workflowStatuses.length > 0 ? workflowStatuses : (form.ticket_type === "Workshop Repair" ? WORKSHOP_STATUSES : RMM_STATUSES);
    if (!ticket && !statuses.includes(form.status)) {
      set("status", "New");
    } else if (ticket && !statuses.includes(form.status)) {
      set("status", statuses[0]);
    }
  }, [form.ticket_type, workflowStatuses]);

  const getNextTicketNumber = async () => {
    const res = await base44.functions.invoke("getNextTicketNumber", {});
    return res.data?.ticket_number || "24001";
  };

  const save = async (andClose = false) => {
     setSaving(true);
     const data = { ...form };
     if (!data.ticket_number) data.ticket_number = await getNextTicketNumber();
     // Set resolved_date when status changes to Resolved
     if (data.status === "Resolved" && !data.resolved_date) {
       data.resolved_date = new Date().toISOString();
     }

     // Check if status changed and SMS notification is enabled
     const statusChanged = ticket && ticket.status !== data.status;
     const shouldSendSMS = statusChanged && data.notify_client_on_status_change && client?.mobile;

     // Calculate stock adjustments
     const oldParts = ticket?.parts || [];
     const newParts = form.parts || [];

     // Build qty maps by product_id
     const oldQtyMap = {};
     oldParts.forEach(p => { if (p.product_id) oldQtyMap[p.product_id] = (oldQtyMap[p.product_id] || 0) + (parseFloat(p.qty) || 0); });
     const newQtyMap = {};
     newParts.forEach(p => { if (p.product_id) newQtyMap[p.product_id] = (newQtyMap[p.product_id] || 0) + (parseFloat(p.qty) || 0); });

     // Collect all affected product IDs
     const allProductIds = new Set([...Object.keys(oldQtyMap), ...Object.keys(newQtyMap)]);

     // Create new asset if provided
     if (newAssetData?.name && data.client_id) {
       const createdAsset = await base44.entities.Asset.create({
         ...newAssetData,
         client_id: data.client_id,
         status: "Active",
       });
       data.asset_id = createdAsset.id;
       setNewAssetData(null);
     }

     const existingId = ticket?.id || savedTicketIdRef.current;
     const isNewTicket = !existingId;
     let savedTicketId = existingId;
     if (existingId) {
       await base44.entities.Ticket.update(existingId, data);
     } else {
       const created = await base44.entities.Ticket.create(data);
       savedTicketIdRef.current = created.id;
       savedTicketId = created.id;
     }

     // Send welcome SMS for new tickets if client has a mobile number
     if (isNewTicket && client?.mobile) {
       try {
         // Fetch contact details from AppSettings
         const settings = await base44.entities.AppSetting.filter({ category: "company" });
         const getSetting = (key) => settings.find(s => s.key === key)?.value || "";
         const companyPhone = getSetting("company_phone") || getSetting("phone") || "";
         const companyEmail = getSetting("company_email") || getSetting("email") || "";
         const companyName = getSetting("company_name") || getSetting("name") || "clickIT";
         const companyWebsite = getSetting("company_website") || getSetting("website") || "";

         // Build accessories summary
         const accessoriesInfo = data.custom_fields?.accessories_info || {};
         const accList = [
           ...(accessoriesInfo.bags || []),
           ...(accessoriesInfo.accessories || []),
         ];
         const accText = accList.length > 0 ? `\nItems left with us: ${accList.join(", ")}` : "";
         if (accessoriesInfo.notes) {
           // already appended via accList or add notes
         }
         const accNotes = accessoriesInfo.notes ? `\nNotes: ${accessoriesInfo.notes}` : "";

         // Build parts summary
         const parts = data.parts || [];
         const partsText = parts.length > 0
           ? `\nServices/Parts: ${parts.map(p => `${p.name}${p.qty && p.qty !== 1 ? ` x${p.qty}` : ""}`).join(", ")}`
           : "";

         const contactLine = [
           companyPhone ? `📞 ${companyPhone}` : "",
           companyEmail ? `✉ ${companyEmail}` : "",
           companyWebsite ? `🌐 ${companyWebsite}` : "",
         ].filter(Boolean).join("  ");

         const firstName = client.first_name || client.company_name || "there";
         const message = `Hi ${firstName}, thanks for bringing your device to ${companyName}! 🛠️\n\nTicket: #${data.ticket_number}\nDevice: ${data.title}${partsText}${accText}${accNotes}\n\nWe'll keep you updated on progress. Any questions, get in touch:\n${contactLine}\n\nThanks, ${companyName}`;

         await base44.functions.invoke("sendTicketSMS", {
           to: client.mobile,
           message,
           ticket_id: savedTicketId,
           client_id: client.id,
         });
       } catch (err) {
         console.warn("Welcome SMS failed:", err.message);
       }
     }

     // Send SMS notification if status changed
     if (shouldSendSMS) {
       // Try to find a matching ticket_status SMS template, otherwise use default
       const allSmsTemplates = await base44.entities.SMSTemplate.filter({ template_type: "ticket_status", is_active: true }).catch(() => []);
       const matchedTemplate = allSmsTemplates.find(t => t.trigger_status === data.status);
       let assetName = "";
       if (data.asset_id) {
         const assets = await base44.entities.Asset.filter({ id: data.asset_id }).catch(() => []);
         assetName = assets[0]?.name || "";
       }
       const substituteVars = (text) => (text || "")
         .replace(/\{\{ticket_number\}\}/g, data.ticket_number || "")
         .replace(/\{\{ticket_ref\}\}/g, data.ticket_number ? `#${data.ticket_number} - ${data.title || ""}` : data.title || "")
         .replace(/\{\{ticket_title\}\}/g, data.title || "")
         .replace(/\{\{ticket_status\}\}/g, data.status || "")
         .replace(/\{\{ticket_priority\}\}/g, data.priority || "")
         .replace(/\{\{due_date\}\}/g, data.due_date ? new Date(data.due_date).toLocaleDateString("en-GB") : "")
         .replace(/\{\{asset_name\}\}/g, assetName)
         .replace(/\{\{client_name\}\}/g, client?.company_name || "")
         .replace(/\{\{contact_name\}\}/g, client?.first_name ? `${client.first_name} ${client.last_name || ""}`.trim() : client?.company_name || "")
         .replace(/\{\{assigned_to\}\}/g, data.assigned_to || "");
       const message = matchedTemplate
         ? substituteVars(matchedTemplate.body)
         : `Hi ${client?.first_name || client?.company_name}, your ticket #${data.ticket_number} status is now: ${data.status}`;
       base44.functions.invoke("sendTicketSMS", { to: client.mobile, message, ticket_id: existingId || data.id }).catch(() => {});
     }

     // Adjust stock for each affected product
     for (const productId of allProductIds) {
       const oldQty = oldQtyMap[productId] || 0;
       const newQty = newQtyMap[productId] || 0;
       const diff = newQty - oldQty; // positive = more used, negative = returned
       if (diff !== 0) {
         const products = await base44.entities.Product.filter({ id: productId });
         if (products[0] && products[0].maintain_stock !== false) {
           const currentStock = parseFloat(products[0].stock_quantity) || 0;
           await base44.entities.Product.update(productId, { stock_quantity: Math.max(0, currentStock - diff) });
         }
       }
     }

     setSaving(false);
     if (onDirtyChange) onDirtyChange(false);
     onSave({ noClose: !andClose });
   };

  const createInvoice = async () => {
    if (!form.client_id) { alert("Please select a client first."); return; }
    const parts = form.parts || [];
    if (parts.length === 0) { alert("Add at least one part or service before creating an invoice."); return; }
    setCreatingInvoice(true);
    // Save ticket first to get an id
    let ticketId = ticket?.id;
    if (!ticketId) {
      const data = { ...form };
      if (!data.ticket_number) data.ticket_number = await getNextTicketNumber();
      const created = await base44.entities.Ticket.create(data);
      ticketId = created.id;
      savedTicketIdRef.current = created.id;
    } else {
      await base44.entities.Ticket.update(ticketId, { ...form });
    }
    const subtotal = parts.reduce((s, r) => s + (parseFloat(r.qty)||0) * (parseFloat(r.unit_price)||0), 0);
    const vatAmount = parts.reduce((s, r) => s + (parseFloat(r.qty)||0) * (parseFloat(r.unit_price)||0) * ((parseFloat(r.vat_rate)||0)/100), 0);
    const items = parts.map(r => ({
      description: r.name,
      quantity: parseFloat(r.qty) || 1,
      unit_price: parseFloat(r.unit_price) || 0,
      vat_rate: parseFloat(r.vat_rate) || 0,
      total: (parseFloat(r.qty)||0) * (parseFloat(r.unit_price)||0),
    }));
    const inv = await base44.entities.Invoice.create({
      invoice_number: `INV${Date.now().toString().slice(-6)}`,
      client_id: form.client_id,
      status: "Draft",
      invoice_date: new Date().toISOString().split("T")[0],
      items,
      subtotal,
      vat_amount: vatAmount,
      total: subtotal + vatAmount,
      source_type: "Ticket",
      source_id: ticketId,
      ticket_id: ticketId,
    });
    setCreatingInvoice(false);
    setHasInvoice(true);
    setNewlyCreatedInvoice(inv);
  };

  const handlePendingChange = (hasPending, content, sendAsSMS, sendAsEmail, recipient) => {
    const data = hasPending ? { content, sendAsSMS, sendAsEmail, recipient } : null;
    pendingCommsRef.current = data;
    setPendingComms(data);
  };

  const handleSave = (andClose = false) => {
    if (pendingCommsRef.current?.content) {
      setPendingCommsDialog({ action: "save" });
      return;
    }
    const isResolving = form.status === "Resolved";
    const hasParts = (form.parts || []).length > 0;
    if (isResolving && hasParts && !hasInvoice) {
      setShowNoInvoiceWarning(true);
      return;
    }
    save(andClose);
  };

  const handleClose = useCallback(() => {
    if (pendingCommsRef.current?.content) {
      setPendingCommsDialog({ action: "close" });
    } else {
      onClose();
    }
  }, [onClose]);

  // Expose handleClose to parent (e.g. TicketWindowManager chrome)
  useEffect(() => {
    if (closeRef) closeRef.current = handleClose;
  }, [closeRef, handleClose]);

  const offset = stackIndex * 28;
  const modalStyle = pos
    ? { position: "fixed", left: pos.x, top: pos.y, transform: "none", zIndex: 50 + stackIndex }
    : { position: "fixed", left: `calc(50% + ${offset}px)`, top: `calc(50% + ${offset}px)`, transform: "translate(-50%, -50%)", zIndex: 50 + stackIndex };

  // Action bar — shared between embedded and standalone modes
  const actionBar = (
    <div className="flex items-center gap-2 flex-wrap">
      {autoSaving && <span className="text-xs text-muted-foreground flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />Auto-saving…</span>}
      {!embedded && onNewTicket && (
        <Button onClick={onNewTicket} size="sm" variant="outline" className="gap-1.5">
          <Plus className="h-3.5 w-3.5" /> New Ticket
        </Button>
      )}
      <Button onClick={createInvoice} disabled={creatingInvoice || saving} size="sm" variant="outline" className="gap-1.5 border-green-500 text-green-600 hover:bg-green-50">
        {creatingInvoice ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
        {creatingInvoice ? "Creating..." : "Create Invoice"}
      </Button>
      <TicketPrintMenu ticket={form} clients={client ? [client] : []} />
      <Button onClick={handleSave} disabled={saving || !form.title} size="sm" variant="outline" className="gap-1.5 border-blue-500 text-blue-600 hover:bg-blue-50">
        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
        {saving ? "Saving..." : "Save"}
      </Button>
      <Button onClick={() => handleSave(true)} disabled={saving || !form.title} size="sm" className="bg-blue-600 hover:bg-blue-700 gap-1.5">
        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
        Save & Close
      </Button>
      <Button variant="ghost" size="icon" onClick={handleClose} title="Close"><X className="h-4 w-4" /></Button>
    </div>
  );

  const mainContent = (
    <div className="flex flex-1 overflow-hidden relative">
      {/* Left sidebar */}
      <div className="w-56 flex-shrink-0 border-r border-border bg-card overflow-y-auto">
        <ClientSidebar
          client={client} contracts={contracts} assets={assets} slaPolicy={slaPolicy} ticketPriority={form.priority}
          ticketId={ticket?.id || savedTicketIdRef.current}
          onNavigateToClient={(clientId) => {
            ticketWindowStore.getWindows().forEach(w => { if (!w.minimised) ticketWindowStore.minimize(w.id); });
            navigate(`/clients/${clientId}`);
          }}
          onOpenAsset={(asset) => setSidebarEditAsset(asset)}
          onOpenInvoice={(inv) => setSidebarEditInvoice(inv)}
        />
      </div>

      {/* Main scrollable content */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto pb-32">

            {/* Details */}
            <div className="border-b border-border bg-card px-5 py-4">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-4">
                <div className="col-span-2 md:col-span-3">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Title *</label>
                  <Input value={form.title} onChange={e => set("title", e.target.value)} onBlur={e => { if (e.target.value.trim()) autoSave({ ...(formRef.current || form), title: e.target.value.trim() }); }} placeholder="Brief description of the issue" className="bg-background" />
                </div>
                <div>
                   <div className="flex items-center justify-between gap-2 mb-1">
                     <label className="text-xs font-medium text-muted-foreground">Client</label>
                     <Button size="sm" variant="outline" onClick={() => setShowNewClientModal(true)} className="h-5 px-2 text-[10px]">+ New</Button>
                   </div>
                   <ClientSearchPicker selectedClient={client} onSelect={handleSelectClient} />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Asset / Device</label>
                  <AssetPickerField clientId={form.client_id} assetId={form.asset_id} onAssetChange={handleAssetChange} />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Contact</label>
                  <ContactPickerField
                    clientId={form.client_id}
                    value={form.contact_id || ""}
                    onChange={v => set("contact_id", v)}
                    originalClientContact={originalClientContact}
                    onMakePrimary={async (contact, isRevert = false) => {
                      if (!isRevert && !originalClientContact && client) {
                        // Snapshot current client contact details before overwriting
                        setOriginalClientContact({ phone: client.phone, mobile: client.mobile, email: client.email });
                      }
                      if (isRevert) setOriginalClientContact(null);
                      const updates = {};
                      if (contact.phone !== undefined) updates.phone = contact.phone || "";
                      if (contact.mobile !== undefined) updates.mobile = contact.mobile || "";
                      if (contact.email !== undefined) updates.email = contact.email || "";
                      if (Object.keys(updates).length > 0) {
                        await base44.entities.Client.update(form.client_id, updates);
                        setClient(c => ({ ...c, ...updates }));
                      }
                    }}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Ticket Type</label>
                  <select value={form.ticket_type} onChange={e => set("ticket_type", e.target.value)}
                   className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                    {ticketTypes.map(v => <option key={v}>{v}</option>)}
                  </select>
                </div>
                {form.ticket_type === "Workshop Repair" && (
                  <div>
                    <label className="text-xs font-medium text-muted-foreground mb-1 block">Rework Type</label>
                    <select 
                      value={form.custom_fields?.rework_type || "none"} 
                      onChange={e => set("custom_fields", { ...(form.custom_fields || {}), rework_type: e.target.value })}
                      className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                      <option value="none">Not a rework</option>
                      <option value="rework">REWORK - Link to old ticket</option>
                    </select>
                  </div>
                )}
                {form.ticket_type === "Workshop Repair" && form.custom_fields?.rework_type === "rework" && (
                  <div>
                    <label className="text-xs font-medium text-muted-foreground mb-1 block">Link to Previous Ticket *</label>
                    <select 
                      value={form.custom_fields?.rework_ticket_id || ""} 
                      onChange={e => set("custom_fields", { ...(form.custom_fields || {}), rework_ticket_id: e.target.value })}
                      className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                      <option value="">-- Select previous ticket --</option>
                      {clientTickets.length === 0 && form.client_id && (
                        <option disabled>No previous tickets found</option>
                      )}
                      {clientTickets.map(t => (
                        <option key={t.id} value={t.id}>
                          #{t.ticket_number} - {t.title} ({t.status})
                        </option>
                      ))}
                    </select>
                    {!form.client_id && (
                      <p className="text-xs text-amber-600 mt-1">Select a client first to see their tickets</p>
                    )}
                  </div>
                )}
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Status</label>
                  <select value={form.status} onChange={e => set("status", e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                    {(workflowStatuses.length > 0 ? workflowStatuses : (form.ticket_type === "Workshop Repair" ? WORKSHOP_STATUSES : RMM_STATUSES)).map(v => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Priority</label>
                  <select value={form.priority} onChange={e => set("priority", e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                    {["Critical", "High", "Normal", "Medium", "Low"].map(v => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Assigned To</label>
                  <AssignToField value={form.assigned_to} onChange={v => set("assigned_to", v)} />
                </div>
                <div>
                     <label className="text-xs font-medium text-muted-foreground mb-1 block">Due Date</label>
                     <Input type="datetime-local" value={form.due_date || ""} onChange={e => set("due_date", e.target.value)} className="bg-background h-8 text-sm" />
                   </div>
                   <div className="col-span-2 md:col-span-3">
                     <label className="text-xs font-medium text-muted-foreground mb-1 block">Tags</label>
                     <TagInput entityType="ticket" value={form.tags || []} onChange={v => set("tags", v)} placeholder="Add tags..." />
                   </div>
                 </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Description / Issue Details</label>
                <textarea value={form.description || ""} onChange={e => set("description", e.target.value)}
                  rows={4} placeholder="Describe the issue..."
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring mb-2" />
                <AISection ticket={form} />
              </div>
              </div>

              {/* Device Passwords (Workshop Repair & Managed Services) */}
             {(form.ticket_type === "Workshop Repair" || form.ticket_type === "Managed Services") && (
              <div className="border-b border-border px-5 bg-background">
                <SectionHeading icon={KeyRound} title="Device Passwords" color="text-blue-500"
                 isExpanded={expandedSections.passwords}
                 hasContent={!!form.asset_id}
                 onToggle={() => setExpandedSections(s => ({ ...s, passwords: !s.passwords }))} />
                {expandedSections.passwords && (
                  <div className="pb-3">
                    <DevicePasswordsSection
                      assetId={form.asset_id}
                      clientId={form.client_id}
                      newAssetData={newAssetData}
                      onAssetCreated={(createdAsset) => {
                        set("asset_id", createdAsset.id);
                        setNewAssetData(null);
                        setAssets(prev => [...prev, createdAsset]);
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Accessories (Workshop only) */}
            {form.ticket_type === "Workshop Repair" && (
              <div className="border-b border-border px-5 bg-background">
                <SectionHeading icon={Briefcase} title="Items Left with Device" color="text-amber-500"
                  isExpanded={expandedSections.accessories}
                  hasContent={!!(form.custom_fields?.accessories_info?.bags?.length || form.custom_fields?.accessories_info?.accessories?.length || form.custom_fields?.accessories_info?.notes)}
                  onToggle={() => setExpandedSections(s => ({ ...s, accessories: !s.accessories }))} />
                {expandedSections.accessories && (
                  <div className="pb-3">
                    <AccessoriesField
                      value={form.custom_fields?.accessories_info || {}}
                      onChange={v => set("custom_fields", { ...(form.custom_fields || {}), accessories_info: v })}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Comms */}
            <div className="border-b border-border px-5 bg-background">
              <SectionHeading icon={MessageSquare} title="Communications & Notes" color="text-green-500"
                isExpanded={expandedSections.comms}
                badge={commsNoteCount > 0 ? `${commsNoteCount} note${commsNoteCount !== 1 ? "s" : ""}` : undefined}
                badgeGreen={commsNoteCount > 0}
                onToggle={() => setExpandedSections(s => ({ ...s, comms: !s.comms }))} />
              {expandedSections.comms && (
                <div className="pb-3">
                  <TicketComms ticketId={ticket?.id || savedTicketIdRef.current} ticket={form} client={client} onPendingChange={handlePendingChange} />
                </div>
              )}
            </div>

            {/* Appointments */}
            <div className="border-b border-border px-5 bg-background">
              {(() => {
                const badge = appointments.length > 0 ? `${appointments.length} appointment${appointments.length !== 1 ? "s" : ""}` : undefined;
                return (
                  <SectionHeading icon={CalendarDays} title="Appointments" color="text-blue-500"
                    isExpanded={expandedSections.appointments}
                    onToggle={() => setExpandedSections(s => ({ ...s, appointments: !s.appointments }))}
                    badge={badge} badgeGreen={appointments.length > 0}
                  />
                );
              })()}
              {expandedSections.appointments && (
                <div className="pb-3 space-y-2">
                  {appointments.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-2">No appointments linked to this ticket.</p>
                  ) : (
                    appointments.map(a => {
                      const start = new Date(a.start_time);
                      const end = new Date(a.end_time);
                      const statusColors = { Scheduled: "bg-blue-100 text-blue-700", Confirmed: "bg-green-100 text-green-700", "In Progress": "bg-orange-100 text-orange-700", Completed: "bg-slate-100 text-slate-600", Cancelled: "bg-red-100 text-red-600" };
                      return (
                        <div key={a.id} className="flex items-start gap-3 bg-muted border border-border rounded-lg px-3 py-2.5">
                          <CalendarDays className="h-4 w-4 text-blue-400 mt-0.5 flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium text-foreground">{a.title}</p>
                            <p className="text-[10px] text-muted-foreground mt-0.5">
                              {start.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })} · {start.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} – {end.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                              {a.appointment_type && <span className="ml-1">· {a.appointment_type}</span>}
                              {a.assigned_to && <span className="ml-1">· {a.assigned_to}</span>}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${statusColors[a.status] || "bg-muted text-muted-foreground"}`}>{a.status}</span>
                            <button onClick={() => { setEditingAppointment(a); setShowAppointmentModal(true); }}
                              className="text-muted-foreground hover:text-foreground transition-colors">
                              <Wrench className="h-3.5 w-3.5" />
                            </button>
                            <button onClick={async () => { await base44.entities.Appointment.delete(a.id); setAppointments(prev => prev.filter(x => x.id !== a.id)); }}
                              className="text-muted-foreground hover:text-red-500 transition-colors">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <Button size="sm" variant="outline" className="gap-1.5 text-xs h-7 mt-1"
                    onClick={() => { setEditingAppointment(null); setShowAppointmentModal(true); }}>
                    <Plus className="h-3 w-3" /> Add Appointment
                  </Button>
                </div>
              )}
            </div>

            {/* Quotes Panel (Quote ticket type) */}
            {form.ticket_type === "Quote" && (
              <div className="border-b border-border px-5 bg-background">
                <SectionHeading icon={FileText} title="Quotes" color="text-blue-500"
                  isExpanded={expandedSections.quotes !== false}
                  onToggle={() => setExpandedSections(s => ({ ...s, quotes: s.quotes === false ? true : false }))}
                  badge={(form.custom_fields?.linked_quote_ids || []).length > 0 ? `${(form.custom_fields?.linked_quote_ids || []).length} quote(s)` : "No quotes linked"}
                  badgeGreen={(form.custom_fields?.linked_quote_ids || []).length > 0}
                />
                {expandedSections.quotes !== false && (
                  <div className="pb-3">
                    {(ticket?.id || savedTicketIdRef.current) ? (
                      <QuoteLinkPanel
                        ticket={{ ...form, id: ticket?.id || savedTicketIdRef.current }}
                        client={client}
                        onTicketUpdate={(updates) => setForm(f => ({ ...f, ...updates }))}
                      />
                    ) : (
                      <p className="text-xs text-muted-foreground bg-muted rounded-lg p-3">Save the ticket first to link quotes.</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Parts & Services */}
             <div className="border-b border-border px-5 bg-background">
               {(() => {
                 const parts = form.parts || [];
                 const hasParts = parts.length > 0;
                 const totalCost = parts.reduce((sum, p) => sum + ((parseFloat(p.unit_price) || 0) * (parseFloat(p.qty) || 1)), 0);
                 const badgeText = hasParts ? `${parts.length} part${parts.length !== 1 ? "s" : ""} · £${totalCost.toFixed(2)}` : "No items";
                 return (
                   <SectionHeading icon={Package} title="Parts & Services" color="text-orange-500"
                     isExpanded={expandedSections.parts}
                     onToggle={() => setExpandedSections(s => ({ ...s, parts: !s.parts }))}
                     badge={badgeText}
                     badgeGreen={hasParts}
                   />
                 );
               })()}
              {expandedSections.parts && (
                <div className="pb-3 space-y-4">
                  <PartsSection
                    parts={form.parts || []}
                    onChange={parts => set("parts", parts)}
                    ticketId={ticket?.id || savedTicketIdRef.current}
                    ticket={form}
                    onAutoSave={async (newParts) => {
                      const data = { ...form, parts: newParts };
                      const existingId = ticket?.id || savedTicketIdRef.current;
                      if (existingId) await base44.entities.Ticket.update(existingId, data);
                    }}
                    onSaveTicket={() => save()}
                  />
                  {(ticket?.id || savedTicketIdRef.current) && (
                    <>
                      <div className="border-t border-border pt-4">
                        <h4 className="text-xs font-semibold text-foreground mb-3">Third-Party Repairs</h4>
                        <ThirdPartyRepairSection ticket={form} />
                      </div>
                    </>
                  )}
                </div>
              )}
              </div>

      </div>
      {/* Scroll overflow indicator */}
      {hasMoreContent && (
        <div className="absolute bottom-0 left-0 right-0 pointer-events-none z-10 flex flex-col items-center justify-end"
          style={{ height: 48 }}>
          <div className="w-full h-full bg-gradient-to-t from-background/80 to-transparent" />
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1 px-3 py-1 rounded-full bg-muted/90 border border-border shadow text-xs text-muted-foreground font-medium pointer-events-none select-none">
            <svg className="h-3 w-3 animate-bounce" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
            more below
          </div>
        </div>
      )}
    </div>
  );

  const appointmentModalEl = showAppointmentModal && (
    <AppointmentModal
      appointment={editingAppointment ? {
        ...editingAppointment,
      } : {
        title: form.title || "",
        appointment_type: form.ticket_type === "Break/Fix Onsite" ? "Business" : form.ticket_type === "Workshop Repair" ? "Residential" : "Remote",
        client_id: form.client_id || "",
        ticket_id: ticket?.id || savedTicketIdRef.current || "",
        assigned_to: form.assigned_to || "",
        address: client ? [client.address_line1, client.city, client.postcode].filter(Boolean).join(", ") : "",
        status: "Scheduled",
      }}
      onClose={() => { setShowAppointmentModal(false); setEditingAppointment(null); }}
      onSave={() => {
        setShowAppointmentModal(false);
        setEditingAppointment(null);
        const id = ticket?.id || savedTicketIdRef.current;
        if (id) base44.entities.Appointment.filter({ ticket_id: id }).then(setAppointments).catch(() => {});
      }}
    />
  );

  const sidebarModals = (
    <>
      {showNewClientModal && (
        <ClientFormModal
          onClose={() => setShowNewClientModal(false)}
          onSave={(newClient) => {
            setShowNewClientModal(false);
            handleSelectClient(newClient);
          }}
        />
      )}
      {sidebarEditAsset && (
        <AssetFormModal
          asset={sidebarEditAsset}
          clients={clients}
          onClose={() => setSidebarEditAsset(null)}
          onSave={() => { setSidebarEditAsset(null); setAssets(prev => prev.map(a => a.id === sidebarEditAsset.id ? { ...a, ...sidebarEditAsset } : a)); }}
        />
      )}
      {sidebarEditInvoice && (
        <InvoiceFormModal
          invoice={sidebarEditInvoice}
          client_id={sidebarEditInvoice.client_id}
          clients={clients}
          onClose={() => setSidebarEditInvoice(null)}
          onSave={() => setSidebarEditInvoice(null)}
        />
      )}
      {newlyCreatedInvoice && (
        <InvoiceFormModal
          invoice={newlyCreatedInvoice}
          client_id={newlyCreatedInvoice.client_id}
          clients={client ? [client] : []}
          onClose={() => setNewlyCreatedInvoice(null)}
          onSave={() => setNewlyCreatedInvoice(null)}
        />
      )}
    </>
  );

  const noInvoiceWarningEl = showNoInvoiceWarning && (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[200] p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-md shadow-2xl">
        <div className="p-5 border-b border-border">
          <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" /> No Invoice Created
          </h3>
        </div>
        <div className="p-5 space-y-3">
          <p className="text-sm text-foreground">
            This ticket has parts/services but <strong>no invoice has been created</strong>. Are you sure you want to resolve it without invoicing the customer?
          </p>
        </div>
        <div className="flex justify-end gap-2 p-4 border-t border-border">
          <Button variant="outline" onClick={() => setShowNoInvoiceWarning(false)}>
            Go Back &amp; Create Invoice
          </Button>
          <Button variant="destructive" onClick={() => { setShowNoInvoiceWarning(false); save(); }}>
            Resolve Without Invoice
          </Button>
        </div>
      </div>
    </div>
  );

  const pendingCommsDialogEl = pendingCommsDialog && (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[200] p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-md shadow-2xl">
        <div className="p-5 border-b border-border">
          <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-amber-500" /> Unsent Message
          </h3>
        </div>
        <div className="p-5 space-y-3">
          <p className="text-sm text-foreground">
            You have a message typed that hasn't been sent yet:
          </p>
          <div className="bg-muted rounded-lg p-3 text-sm text-foreground border border-border max-h-32 overflow-y-auto">
            {pendingCommsRef.current?.content}
          </div>
          {(pendingCommsRef.current?.sendAsSMS || pendingCommsRef.current?.sendAsEmail) && (
            <p className="text-xs text-muted-foreground">
              To: {pendingCommsRef.current?.recipient?.address || "recipient not set"} ({pendingCommsRef.current?.sendAsSMS ? "SMS" : "Email"})
            </p>
          )}
          <p className="text-sm text-muted-foreground">Do you want to discard it or go back and send it?</p>
        </div>
        <div className="flex justify-end gap-2 p-4 border-t border-border">
          <Button variant="outline" onClick={() => setPendingCommsDialog(null)}>
            Go Back &amp; Send
          </Button>
          <Button variant="destructive" onClick={() => {
            setPendingCommsDialog(null);
            setPendingComms(null);
            pendingCommsRef.current = null;
            if (pendingCommsDialog.action === "save") save();
            else onClose();
          }}>
            Discard &amp; {pendingCommsDialog.action === "save" ? "Save" : "Close"}
          </Button>
        </div>
      </div>
    </div>
  );

  // Embedded mode: just the content (window chrome provided by TicketWindowManager)
  if (embedded) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-2 border-b border-border bg-card flex-shrink-0">
          <span className="text-xs text-muted-foreground">{ticket ? `Ticket #${form.ticket_number || "…"}` : "New Ticket"}</span>
          {actionBar}
        </div>
        {mainContent}
        {sidebarModals}
        {appointmentModalEl}
        {noInvoiceWarningEl}
        {pendingCommsDialogEl}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-40" style={{ zIndex: 49 + stackIndex }}>
      <div
        ref={dragRef}
        style={modalStyle}
        className="bg-background border border-border rounded-xl w-[96vw] max-w-6xl h-[92vh] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div
          onMouseDown={onMouseDown}
          className="flex items-center justify-between px-5 py-3 border-b border-border bg-card flex-shrink-0 cursor-grab active:cursor-grabbing select-none"
        >
          <h2 className="text-base font-semibold text-foreground">{ticket ? "Edit Ticket" : "New Ticket"}</h2>
          {actionBar}
        </div>
        {mainContent}
      </div>
      {sidebarModals}
      {appointmentModalEl}
      {noInvoiceWarningEl}
      {pendingCommsDialogEl}
    </div>
  );
}
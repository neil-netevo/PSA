import { assigneeName } from "@/lib/assignee";
import EssentialsInstallCard from "@/components/tickets/EssentialsInstallCard";
import PaygTicketCard from "@/components/tickets/PaygTicketCard";
import { useState, useEffect, useRef, useCallback } from "react";
import { vatFor, lineRate } from "@/lib/vat";
import { useParams, useNavigate, Link } from "react-router-dom";
import ClickitRecordBadge from "@/components/clickit/ClickitRecordBadge";
import { companyKey } from "@/lib/company";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { recordWindowStore } from "@/lib/recordWindowStore";
import {
  ArrowLeft, User, Phone, Mail, MapPin, FileText, Minus,
  CheckCircle2, Wifi, ShieldCheck, Database, Wrench, Settings2, Globe,
  AlertTriangle, Clock, Save, Loader2, Zap, ChevronRight, ChevronDown,
  CheckCircle, Circle, Info, ClipboardList, AlertCircle,
  Lock, MessageSquare, Mail as MailIcon, Send, Trash2, Pencil,
  Hash, ExternalLink, Monitor, Plus, RefreshCw, PauseCircle, Paperclip, X, PackageCheck, ChevronLeft, LayoutGrid, ShoppingCart
} from "lucide-react";
import TicketPrintMenu from "@/components/tickets/TicketPrintMenu";
import AssetPickerField from "@/components/tickets/AssetPickerField";
import PartsSection from "@/components/tickets/PartsSection";
import AssignToField from "@/components/tickets/AssignToField";
import AssetFormModal from "@/components/assets/AssetFormModal";
import IntakeFormViewer from "@/components/tickets/IntakeFormViewer";
import IntakeFormModal from "@/components/tickets/IntakeFormModal";
import ThirdPartyRepairSection from "@/components/tickets/ThirdPartyRepairSection";
import { Link2, MoreHorizontal, Building2 as ClientIcon } from "lucide-react";
import { useCompactScreen } from "@/hooks/useCompactScreen";
import VaultPanel from "@/components/vault/VaultPanel";
import TicketAttachments from "@/components/tickets/TicketAttachments";
import DraggableCollapsibleSection from "@/components/shared/DraggableCollapsibleSection";
import AccessoriesField from "@/components/tickets/AccessoriesField";
import { logOutboundCall } from "@/lib/logOutboundCall";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import QuoteLinkPanel from "@/components/tickets/QuoteLinkPanel";
import SupplierPartsOrderPanel from "@/components/tickets/SupplierPartsOrderPanel";
import BuildTestPanel from "@/components/tickets/BuildTestPanel";
import PurchaseFromCustomerSection from "@/components/tickets/PurchaseFromCustomerSection";
import TicketReminders from "@/components/tickets/TicketReminders";
import TicketTimer from "@/components/tickets/TicketTimer";
import { useWorkflowStatuses } from "@/hooks/useWorkflowStatuses";
import { useTicketTypes } from "@/hooks/useTicketTypes";
import TicketSectionConfigModal from "@/components/tickets/TicketSectionConfigModal";
import PhotoLightbox from "@/components/shared/PhotoLightbox";
import EmailAttachments from "@/components/shared/EmailAttachments";
import NoteAttachments from "@/components/tickets/NoteAttachments";
import AIPlanSection from "@/components/tickets/AIPlanSection";
import DiskRecoveryLogButton from "@/components/tickets/DiskRecoveryLogButton";
import { moveToSent } from "@/lib/diskRecoveryLocal";
import { ALL_SECTION_IDS as ALL_SECTIONS, SECTION_CONFIG_MAP, DEFAULT_SECTION_ORDER } from "@/lib/ticketSections";
import NIS2ReportingSection from "@/components/tickets/NIS2ReportingSection";
import LinkedTicketsSection from "@/components/tickets/LinkedTicketsSection";
import TicketAppointments from "@/components/tickets/TicketAppointments";
import TicketSectionNav from "@/components/tickets/TicketSectionNav";
import { fetchAllClients } from "@/lib/fetchAllClients";
import MultiRecipientPicker from "@/components/shared/MultiRecipientPicker";
import { AddVoicemailButton, VoicemailPlayer, VoicemailListenButton } from "@/components/voicemail/Voicemail";
import { Voicemail as VoicemailIcon } from "lucide-react";
import What3WordsLink from "@/components/shared/What3WordsLink";
import ClientFormModal from "@/components/clients/ClientFormModal";

// Statuses are loaded dynamically from StatusConfig in Settings

const PRIORITY_COLORS = {
  Critical: "bg-red-500/15 text-red-500 border-red-500/30",
  High: "bg-orange-500/15 text-orange-500 border-orange-500/30",
  Normal: "bg-yellow-500/15 text-yellow-600 border-yellow-500/30",
  Low: "bg-blue-500/15 text-blue-500 border-blue-500/30",
};

const STATUS_COLORS = {
  New: "bg-blue-500/15 text-blue-500",
  Assigned: "bg-purple-500/15 text-purple-500",
  "Waiting on Client": "bg-yellow-500/15 text-yellow-600",
  Escalated: "bg-red-500/15 text-red-500",
  Resolved: "bg-green-500/15 text-green-600",
  "In Diagnosis": "bg-orange-500/15 text-orange-500",
  "Repair in Progress": "bg-purple-500/15 text-purple-500",
  "Ready for Collection": "bg-green-500/15 text-green-600",
};

const SERVICE_ICONS = [
  { key: "is_monitored",     label: "RMM",     icon: Wifi,        color: "text-blue-400" },
  { key: "managed_security", label: "Security", icon: ShieldCheck, color: "text-red-400" },
  { key: "managed_backup",   label: "Backup",   icon: Database,    color: "text-green-400" },
  { key: "auto_patching",    label: "Patching", icon: Wrench,      color: "text-orange-400" },
  { key: "managed_scripts",  label: "Scripts",  icon: Settings2,   color: "text-purple-400" },
  { key: "managed_policies", label: "Policies", icon: Globe,       color: "text-cyan-400" },
];

const TYPE_CONFIG = {
  private:   { label: "Private Note", icon: Lock,          color: "text-slate-400",  bg: "bg-slate-50 border-slate-200 dark:bg-slate-800/60 dark:border-slate-700",       badge: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300" },
  public:    { label: "Public Note",  icon: Globe,         color: "text-blue-500",   bg: "bg-blue-50 border-blue-200 dark:bg-blue-900/20 dark:border-blue-700/30",         badge: "bg-blue-100 text-blue-700 dark:bg-blue-600/30 dark:text-blue-300" },
  sms:       { label: "SMS",          icon: MessageSquare, color: "text-amber-500",  bg: "bg-amber-50 border-amber-200 dark:bg-amber-900/20 dark:border-amber-700/30",     badge: "bg-amber-100 text-amber-700 dark:bg-amber-600/30 dark:text-amber-300" },
  sms_reply: { label: "SMS Reply",    icon: MessageSquare, color: "text-green-500",  bg: "bg-green-50 border-green-200 dark:bg-green-900/20 dark:border-green-700/30",     badge: "bg-green-100 text-green-700 dark:bg-green-600/30 dark:text-green-300" },
  email:     { label: "Email",        icon: MailIcon,      color: "text-purple-500", bg: "bg-purple-50 border-purple-200 dark:bg-purple-900/20 dark:border-purple-700/30", badge: "bg-purple-100 text-purple-700 dark:bg-purple-600/30 dark:text-purple-300" },
  workflow:  { label: "Workflow",     icon: CheckCircle,   color: "text-teal-500",   bg: "bg-teal-50 border-teal-200 dark:bg-teal-900/20 dark:border-teal-700/30",         badge: "bg-teal-100 text-teal-700 dark:bg-teal-600/30 dark:text-teal-300" },
  voicemail: { label: "Voicemail",    icon: VoicemailIcon, color: "text-rose-500",   bg: "bg-rose-50 border-rose-200 dark:bg-rose-900/20 dark:border-rose-700/30",         badge: "bg-rose-100 text-rose-700 dark:bg-rose-600/30 dark:text-rose-300" },
  parts_approval: { label: "Parts Approval", icon: ShoppingCart, color: "text-orange-500", bg: "bg-orange-50 border-orange-200 dark:bg-orange-900/20 dark:border-orange-700/30", badge: "bg-orange-100 text-orange-700 dark:bg-orange-600/30 dark:text-orange-300" },
};

// Tabs shown in the composer (sms_reply is only for display in the log)
const COMPOSER_TABS = ["private", "public", "sms", "email", "workflow", "parts_approval"];

/* ── Contact Picker Field ── */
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
    <div className="h-8 flex items-center text-xs text-muted-foreground">{clientId ? "No contacts for this client" : "Link a client first"}</div>
  );

  const handleMakePrimary = async () => {
    if (!selectedContact || !onMakePrimary) return;
    setPromoting(true);
    await onMakePrimary(selectedContact, false);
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
                <div className="text-xs text-muted-foreground mt-0.5 space-y-0.5">
                  {c.job_title && <div>{c.job_title}</div>}
                  {(c.phone || c.mobile) && <div className="flex items-center gap-1"><Phone className="h-2.5 w-2.5" />{c.phone || c.mobile}{c.phone && c.mobile ? ` / ${c.mobile}` : ""}</div>}
                  {c.email && <div className="flex items-center gap-1"><Mail className="h-2.5 w-2.5" />{c.email}</div>}
                </div>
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

/* ── Client Picker ── */
function ClientPicker({ onSelect, allClients = [] }) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");

  const results = (search.trim() || typeFilter)
    ? allClients.filter(c => {
        const q = search.toLowerCase();
        const matchesSearch = !search.trim() || (
          c.company_name?.toLowerCase().includes(q) ||
          c.first_name?.toLowerCase().includes(q) ||
          c.last_name?.toLowerCase().includes(q) ||
          c.email?.toLowerCase().includes(q)
        );
        const matchesType = !typeFilter || c.client_type === typeFilter;
        return matchesSearch && matchesType;
      }).slice(0, 10)
    : [];

  return (
    <div className="space-y-2">
      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Assign Client</p>
      <input
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="Search clients..."
        autoFocus
        className="w-full bg-background border border-input text-foreground text-xs rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
      />
      <select
        value={typeFilter}
        onChange={e => setTypeFilter(e.target.value)}
        className="w-full bg-background border border-input text-foreground text-xs rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
      >
        <option value="">All Types</option>
        {["Managed Services", "Break/Fix", "Retail", "Internal", "Prospect"].map(t => (
          <option key={t} value={t}>{t}</option>
        ))}
      </select>
      {results.length > 0 && (
        <div className="w-full bg-card border border-border rounded-md shadow-lg max-h-48 overflow-y-auto">
          {results.map(c => (
            <button key={c.id} onClick={() => { onSelect(c); setSearch(""); setTypeFilter(""); }}
              className="w-full text-left px-3 py-2 hover:bg-muted transition-colors border-b border-border last:border-0">
              <p className="text-xs font-medium text-foreground">{c.company_name}</p>
              {(c.first_name || c.last_name) && <p className="text-[10px] text-muted-foreground">{c.first_name} {c.last_name}</p>}
              {c.client_type && <p className="text-[10px] text-muted-foreground">{c.client_type}</p>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── New client from a ticket: details from the email / text that started it ── */
const FREE_MAIL = /@(gmail|googlemail|hotmail|outlook|live|msn|icloud|me|mac|yahoo|ymail|aol|btinternet|btopenworld|sky|virginmedia|talktalk|tiscali|ntlworld|blueyonder|protonmail|proton|gmx)\./i;
const isUnknownClientName = (n) => /^unknown( client)?$/i.test(String(n || "").trim());

async function newClientDefaults(ticketId) {
  const notes = await base44.entities.TicketNote.filter({ ticket_id: ticketId }, "created_date", 10).catch(() => []);
  const first = notes.find(n => n.note_type === "inbound_email") || notes.find(n => n.note_type === "sms");
  if (!first) return { client_category: "Residential" };
  if (first.note_type === "sms") {
    const phone = String(first.recipient_address || "").trim();
    return { client_category: "Residential", ...(/^(\+?44|0)7/.test(phone.replace(/\s/g, "")) ? { mobile: phone } : { phone }) };
  }
  // "📧 Inbound Email from Jane Smith <jane@x.com>" (or just the address)
  const fromLine = (String(first.content || "").match(/Inbound Email from ([^\n]+)/) || [])[1] || "";
  const email = (fromLine.match(/[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}/i) || [first.author || ""])[0].toLowerCase();
  let name = fromLine.replace(/<[^>]*>/g, "").replace(/[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, "").replace(/["']/g, "").trim();
  if (name.includes(",")) name = name.split(",").map(x => x.trim()).reverse().join(" ");   // "Smith, Jane"
  const parts = name.split(/\s+/).filter(Boolean);
  // Forwarded web enquiries come from our own address: that's not the customer.
  const ownDomain = window.location.hostname.split(".").slice(-3).join(".");
  if (email && email.endsWith("@" + ownDomain)) return { client_category: "Residential" };
  const business = email && !FREE_MAIL.test(email);
  return {
    email,
    first_name: parts.length > 1 ? parts.slice(0, -1).join(" ") : (parts[0] || ""),
    last_name: parts.length > 1 ? parts[parts.length - 1] : "",
    company_name: business ? "" : name,
    client_category: business ? "Business" : "Residential",
  };
}

/* ── Left sidebar ── */
function ClientSidebar({ client, contracts, assets, slaPolicy, ticketPriority, onAssignClient, onOpenAsset, linkedInvoices, onOpenInvoice, ticketId, allClients, contactId, onContactChange, onMakePrimary, originalClientContact, selectedContact, ticket, onTicketChange }) {
  const [changing, setChanging] = useState(false);
  const [recentTickets, setRecentTickets] = useState([]);
  const navigate = useNavigate();
  const [newClient, setNewClient] = useState(null);   // defaults for the new-client form while it's open
  const [newClientBusy, setNewClientBusy] = useState(false);
  const unknownClient = !client || isUnknownClientName(client.company_name);

  const openNewClient = async () => {
    setNewClientBusy(true);
    const d = unknownClient && ticketId ? await newClientDefaults(ticketId).catch(() => ({})) : {};
    setNewClientBusy(false);
    setNewClient(d);
  };
  const newClientCreated = async (created) => {
    setNewClient(null);
    if (!created?.id) return;
    if (ticketId) await base44.entities.Ticket.update(ticketId, { client_id: created.id }).catch(() => {});
    onAssignClient(created);
  };

  // Use contact details if a contact is selected and has data, otherwise fall back to client
  const displayPhone = selectedContact?.phone || client?.phone;
  const displayMobile = selectedContact?.mobile || client?.mobile;
  const displayEmail = selectedContact?.email || client?.email;
  const displayName = selectedContact ? `${selectedContact.first_name || ""} ${selectedContact.last_name || ""}`.trim() : null;

  useEffect(() => {
    if (!client?.id) return;
    base44.entities.Ticket.filter({ client_id: client.id }, "-created_date", 10)
      .then(tickets => setRecentTickets(tickets.filter(t => t.id !== ticketId).slice(0, 6)))
      .catch(() => {});
  }, [client?.id, ticketId]);
  const priorityKey = { Critical: "resolution_time_critical", High: "resolution_time_high", Medium: "resolution_time_medium", Low: "resolution_time_low" };
  const responseKey = { Critical: "response_time_critical", High: "response_time_high", Medium: "response_time_medium", Low: "response_time_low" };
  const resolutionHrs = slaPolicy?.[priorityKey[ticketPriority] || "resolution_time_medium"];
  const responseHrs = slaPolicy?.[responseKey[ticketPriority] || "response_time_medium"];

  return (
    <div className="space-y-0 divide-y divide-border">

      {/* Customer */}
      <div className="p-4">
        <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Customer</p>
        {client && unknownClient && (
          <div className="mb-2 rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-600/40 p-2 text-[11px] text-amber-800 dark:text-amber-300">
            This sender isn't a client yet. Add them as a new client, or use Change client to pick an existing one.
            <Button size="sm" className="mt-1.5 h-7 w-full text-xs gap-1" onClick={openNewClient} disabled={newClientBusy}>
              <Plus className="h-3 w-3" />{newClientBusy ? "Opening…" : "New client from this ticket"}
            </Button>
          </div>
        )}
        {client && (
          <div className="flex items-center gap-3 mb-1">
            <button onClick={() => setChanging(v => !v)} className="text-[10px] text-blue-500 hover:underline">{changing ? "Cancel" : "Change client"}</button>
            {!unknownClient && <button onClick={openNewClient} disabled={newClientBusy} className="text-[10px] text-blue-500 hover:underline">+ New client</button>}
          </div>
        )}
        {newClient && (
          <ClientFormModal defaults={newClient} allClients={allClients} onClose={() => setNewClient(null)} onSave={(created) => newClientCreated(created)} />
        )}
        {changing && (
          <div className="mb-2">
            <ClientPicker allClients={allClients} onSelect={c => { onAssignClient(c); setChanging(false); }} />
          </div>
        )}
        {client ? (
          <div className="space-y-1.5">
            <Link to={`/clients/${client.id}`} className="text-sm font-semibold text-blue-600 hover:underline block">{client.company_name}</Link>
            {/* Show contact name if selected, otherwise client name */}
            {displayName ? (
              <div className="flex items-center gap-1.5 text-xs text-foreground font-medium">
                <User className="h-3 w-3 text-muted-foreground" />{displayName}
                <span className="text-[10px] text-muted-foreground">(contact)</span>
              </div>
            ) : (client.first_name || client.last_name) && (
              <div className="flex items-center gap-1.5 text-xs text-foreground">
                <User className="h-3 w-3 text-muted-foreground" />{client.first_name} {client.last_name}
              </div>
            )}
            {displayPhone && (
              <a href={`tel:${displayPhone}`} className="flex items-center gap-1.5 text-xs text-foreground hover:text-blue-500" onClick={() => { window.location.href = `tel:${displayPhone}`; logOutboundCall(client.id, displayPhone, client.company_name, ticketId); }}>
                <Phone className="h-3 w-3 text-muted-foreground" />{displayPhone}
              </a>
            )}
            {displayMobile && (
              <a href={`tel:${displayMobile}`} className="flex items-center gap-1.5 text-xs text-foreground hover:text-blue-500" onClick={() => { window.location.href = `tel:${displayMobile}`; logOutboundCall(client.id, displayMobile, client.company_name, ticketId); }}>
                <Phone className="h-3 w-3 text-muted-foreground" />{displayMobile} <span className="text-muted-foreground">(mob)</span>
              </a>
            )}
            {displayEmail && (
              <a href={`mailto:${displayEmail}`} className="flex items-center gap-1.5 text-xs text-blue-500 hover:underline">
                <Mail className="h-3 w-3" />{displayEmail}
              </a>
            )}
            {(client.address_line1 || client.city || client.postcode) && (
              <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <MapPin className="h-3 w-3 mt-0.5 flex-shrink-0" />
                <span>
                  {[client.address_line1, client.city].filter(Boolean).join(", ")}
                  {client.postcode && (
                    <>
                      {(client.address_line1 || client.city) && ", "}
                      <span
                        className="cursor-pointer underline decoration-dotted hover:text-blue-500"
                        title="Double-click to open in Google Maps"
                        onDoubleClick={() => window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(client.postcode)}`, "_blank")}
                      >{client.postcode}</span>
                    </>
                  )}
                </span>
              </div>
            )}
            {client.what3words && (
              <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <MapPin className="h-3 w-3 mt-0.5 flex-shrink-0 text-red-600" />
                <What3WordsLink client={client} />
              </div>
            )}
            <div className="pt-1">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">Contact</p>
              <ContactPickerField
                clientId={client.id}
                value={contactId || ""}
                onChange={onContactChange}
                originalClientContact={originalClientContact}
                onMakePrimary={onMakePrimary}
              />
            </div>
            {client.client_type && (
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{client.client_type}</span>
                {client.status === "On Hold" && (
                  <span title="Client On Hold" className="flex items-center gap-1 text-xs text-red-600 bg-red-50 dark:bg-red-900/20 border border-red-300 dark:border-red-600/40 px-1.5 py-0.5 rounded-full">
                    <PauseCircle className="h-3 w-3" /> On Hold
                  </span>
                )}
              </div>
            )}
            {client.notes && <p className="text-xs text-muted-foreground pt-1 border-t border-border mt-1">{client.notes}</p>}
          </div>
        ) : (
          <>
            <ClientPicker allClients={allClients} onSelect={c => { onAssignClient(c); }} />
            <Button size="sm" variant="outline" className="mt-2 h-7 w-full text-xs gap-1" onClick={openNewClient} disabled={newClientBusy}>
              <Plus className="h-3 w-3" />{newClientBusy ? "Opening…" : "New client from this ticket"}
            </Button>
          </>
        )}
      </div>

      {/* Recent Tickets */}
      {recentTickets.length > 0 && (
        <div className="p-4">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Recent Tickets</p>
          <div className="space-y-1.5">
            {recentTickets.map(t => (
              <button
                key={t.id}
                onClick={() => navigate(`/tickets/${t.id}`)}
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

      {/* Active Contracts */}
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
                <div className="flex items-center gap-2 mt-1">
                  {c.billing_cycle && <span className="text-xs text-muted-foreground">{c.billing_cycle}</span>}
                  {c.end_date && <span className={`text-xs ${new Date(c.end_date) < new Date() ? "text-red-500" : "text-muted-foreground"}`}>Exp {new Date(c.end_date).toLocaleDateString("en-GB")}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SLA */}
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

      {/* Linked Invoices */}
      {linkedInvoices?.length > 0 && (
        <div className="p-4">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Invoices ({linkedInvoices.length})</p>
          <div className="space-y-1.5">
            {linkedInvoices.map(inv => (
              <button
                key={inv.id}
                onClick={() => onOpenInvoice && onOpenInvoice(inv)}
                className="w-full text-left rounded-lg border border-border bg-muted px-2.5 py-2 hover:bg-accent transition-colors"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-mono font-medium text-foreground">{inv.invoice_number || inv.id.slice(0, 6)}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                    inv.status === "Paid" ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" :
                    inv.status === "Overdue" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" :
                    inv.status === "Sent" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" :
                    "bg-muted text-muted-foreground"
                  }`}>{inv.status}</span>
                </div>
                <div className="flex items-center justify-between gap-1 mt-0.5">
                  <p className="text-[10px] text-muted-foreground">£{(inv.total || 0).toFixed(2)}</p>
                  {inv.emailed && <span className="inline-flex items-center gap-0.5 text-[9px] font-medium text-blue-600 dark:text-blue-400" title={inv.emailed_at ? `Emailed ${new Date(inv.emailed_at).toLocaleString("en-GB")}` : "Emailed"}><Mail className="h-2.5 w-2.5" />Emailed</span>}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Netevo Essentials install for this device */}
      {/* Pay-as-you-go: cost of this ticket and the client's credit */}
      {ticket?.id && client && <PaygTicketCard ticket={ticket} onTicketChange={onTicketChange} />}

      {ticket && client && <EssentialsInstallCard ticket={ticket} onTicketChange={onTicketChange} />}

      {/* Managed Devices */}
      {assets.length > 0 && (
        <div className="p-4">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Devices ({assets.length})</p>
          <div className="space-y-1.5">
            {assets.map(a => (
              <button
                key={a.id}
                onClick={() => onOpenAsset && onOpenAsset(a)}
                className={`w-full text-left block rounded-lg border px-2.5 py-2 hover:opacity-80 transition-opacity cursor-pointer ${a.is_monitored ? "bg-blue-50 border-blue-200 dark:bg-blue-500/10 dark:border-blue-500/20" : "bg-muted border-border"}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground truncate">{a.name}</p>
                    <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                      {a.is_monitored ? <Wifi className="h-2.5 w-2.5 text-blue-400" /> : null}
                      {a.asset_type}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {SERVICE_ICONS.filter(s => a[s.key]).map(s => (
                      <span key={s.key} title={s.label} className={s.color}>
                        <s.icon className="h-3 w-3" />
                      </span>
                    ))}
                    {a.security_software && a.security_software !== "None" && (
                      <span title={`Security: ${a.security_software}`} className="text-[9px] px-1 py-0.5 rounded bg-red-500/10 text-red-600 border border-red-500/20 whitespace-nowrap">
                        {a.security_software === "Threatdown EP" ? "TD-EP" :
                         a.security_software === "Threatdown EDR" ? "TD-EDR" :
                         a.security_software === "Threatdown MDR" ? "TD-MDR" :
                         a.security_software === "Huntress" ? "Hunt" :
                         a.security_software === "Webroot" ? "WR" : a.security_software}
                      </span>
                    )}
                  </div>
                </div>
              </button>
              ))}
              </div>
              </div>
              )}
              </div>
              );
              }

/* ── Workflow section ── */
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
    <p className="text-xs text-muted-foreground bg-muted rounded-lg p-3">No workflow configured for this ticket type. Add one in Settings → Workflows.</p>
  );

  const steps = workflow.steps;
  const currentIdx = steps.findIndex(s => s.name === currentStep);

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground mb-3">Workflow: <span className="font-medium text-foreground">{workflow.name}</span></p>
      {steps.map((step, idx) => {
        const isDone = idx < currentIdx;
        const isCurrent = idx === currentIdx;
        const hasDetails = step.description || step.required_actions?.length || step.notes || step.template_message;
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
                {step.template_message && (
                  <div className="mt-1">
                    <p className="text-xs font-semibold text-teal-600 mb-1 flex items-center gap-1"><MessageSquare className="h-3.5 w-3.5" />Template Message</p>
                    <p className="text-xs text-foreground bg-teal-50 dark:bg-teal-900/20 border border-teal-200 dark:border-teal-700 rounded px-2 py-1.5 whitespace-pre-wrap">{step.template_message}</p>
                  </div>
                )}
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
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onStepChange(steps[currentIdx - 1].name)}>← Previous Step</Button>
        )}
        {currentIdx >= 0 && currentIdx < steps.length - 1 && (
          <Button size="sm" className="h-7 text-xs bg-blue-600 hover:bg-blue-700" onClick={() => onStepChange(steps[currentIdx + 1].name)}>Next Step →</Button>
        )}
      </div>
    </div>
  );
}

/* ── AI section ── */
/* ── Note body renderer (supports inline images via ![](url) markdown) ── */
function NoteBody({ content, isRichText }) {
  const [lightboxIdx, setLightboxIdx] = useState(null);
  if (!content) return <p className="text-sm text-muted-foreground italic">No content.</p>;
  // For rich-text notes, extract <img src="..."> tags as markdown before stripping HTML
  let text = content;
  if (isRichText) {
    text = text.replace(/<img[^>]*src=["']([^"']+)["'][^>]*\/?>/g, '\n![]($1)\n');
    // Keep the email's line breaks: paragraphs, divs, rows and <br> become new lines.
    text = text.replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h[1-6]|table)>/gi, "\n")
      .replace(/\n{3,}/g, "\n\n");
    text = text.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').trim();
  }
  // Split by image markdown pattern: ![](url)
  const parts = text.split(/(!\[\]\([^)]+\))/g);
  const imageUrls = [...text.matchAll(/!\[\]\(([^)]+)\)/g)].map(m => m[1]);
  return (
    <>
      <div className="text-sm text-foreground whitespace-pre-wrap">
        {parts.map((part, i) => {
          const imgMatch = part.match(/^!\[\]\(([^)]+)\)$/);
          if (imgMatch) {
            const idx = imageUrls.indexOf(imgMatch[1]);
            return <img key={i} src={imgMatch[1]} alt="attachment" onClick={() => setLightboxIdx(idx)}
              className="max-w-full max-h-60 rounded-lg border border-border my-2 cursor-zoom-in object-cover" />;
          }
          return <span key={i}>{part}</span>;
        })}
      </div>
      {lightboxIdx !== null && imageUrls.length > 0 && (
        <PhotoLightbox photos={imageUrls} initialIndex={lightboxIdx} onClose={() => setLightboxIdx(null)} />
      )}
    </>
  );
}

/* ── Comms & Logs section ── */
function CommsSection({ ticketId, ticket, client, linkedInvoices, onStatusChange, onNotesCountChange, availableStatuses = [] }) {
  const [notes, setNotes] = useState([]);
  const [content, setContent] = useState("");
  const [noteType, setNoteType] = useState("private");
  const [recipients, setRecipients] = useState([]);
  const [emailSubject, setEmailSubject] = useState("");
  const [contacts, setContacts] = useState([]);
  const [saving, setSaving] = useState(false);
  const [user, setUser] = useState(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [attachedImages, setAttachedImages] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [lightboxImages, setLightboxImages] = useState(null);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const textareaRef = useRef(null);
  const imageInputRef = useRef(null);
  // Workflow state
  const [workflowSteps, setWorkflowSteps] = useState([]);
  const [selectedWorkflowStep, setSelectedWorkflowStep] = useState("");
  const [workflowTemplate, setWorkflowTemplate] = useState(null);
  const [workflowCommMethod, setWorkflowCommMethod] = useState(""); // "sms" or "email"
  const [noteFilter, setNoteFilter] = useState("all");
  const [approvalChannel, setApprovalChannel] = useState("sms");
  // Disk Recovery USB session logs to attach (stage DiskRecovery on a Public or Private note)
  const [drSessions, setDrSessions] = useState([]);

  const handleImageUpload = async (file) => {
    if (!file) return;
    setUploadingImage(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setAttachedImages(prev => [...prev, file_url]);
    } catch (err) {
      console.error("Image upload failed:", err);
    } finally {
      setUploadingImage(false);
      if (imageInputRef.current) imageInputRef.current.value = "";
    }
  };

  // Merge: availableStatuses for the dropdown, workflow steps for template lookups
  const stageOptions = availableStatuses.length > 0 ? availableStatuses : workflowSteps.map(s => s.name);

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
    if (ticketId) base44.entities.TicketNote.filter({ ticket_id: ticketId }, "-created_date").then(n => {
      setNotes(n);
      if (onNotesCountChange) onNotesCountChange(n.length);
    });

    // Real-time: auto-add inbound SMS replies as they arrive
    const unsubscribe = base44.entities.TicketNote.subscribe((event) => {
      if (event.type === "create" && event.data?.ticket_id === ticketId) {
        setNotes(prev => {
          if (prev.find(n => n.id === event.id)) return prev;
          const updated = [event.data, ...prev];
          if (onNotesCountChange) onNotesCountChange(updated.length);
          return updated;
        });
      }
    });
    return () => unsubscribe();
  }, [ticketId]);

  const ensureTicketRefPrefix = (text) => {
    const prefix = ticket?.ticket_number ? `Ticket Ref #${ticket.ticket_number}: ` : "";
    if (!prefix) return text;
    if (!text) return prefix;
    if (text.startsWith("Ticket Ref #")) return text;
    return prefix + text;
  };

  // Load workflow template lazily on first stage selection (avoid duplicate requests with parent hook)
  // Returns the steps array (either cached or freshly loaded)
  const loadWorkflowStepsIfNeeded = async () => {
    if (workflowSteps.length > 0) return workflowSteps;
    if (!ticket?.ticket_type) return [];
    const ws = await base44.entities.WorkflowTemplate.filter({ ticket_type: ticket.ticket_type, is_active: true }).catch(() => []);
    // Pick the one with the most steps — consistent with useWorkflowStatuses and activeWorkflow
    const wt = ws.length > 0 ? ws.reduce((a, b) => (b.steps?.length || 0) > (a.steps?.length || 0) ? b : a) : null;
    const steps = wt?.steps || [];
    setWorkflowTemplate(wt);
    setWorkflowSteps(steps);
    return steps;
  };

  useEffect(() => {
    if (client?.id) base44.entities.ClientContact.filter({ client_id: client.id }).then(setContacts).catch(() => {});
    if (noteType === "sms" && client) {
      setRecipients([client.mobile || client.phone].filter(Boolean));
      setContent(prev => ensureTicketRefPrefix(prev));
    } else if (noteType === "email" && client) {
      setRecipients([client.email].filter(Boolean));
      setEmailSubject(`Ticket Ref #${ticket?.ticket_number || ""}: ${ticket?.title || ""}`);
      setContent(prev => ensureTicketRefPrefix(prev));
    } else if (noteType === "parts_approval" && client) {
      setRecipients([approvalChannel === "email" ? client.email : (client.mobile || client.phone)].filter(Boolean));
      // Pre-fill parts approval message from ticket parts
      const parts = ticket?.parts || [];
      const total = parts.reduce((s, p) => s + (parseFloat(p.qty) || 1) * (parseFloat(p.unit_price) || 0), 0);
      const clientName = client.first_name || client.company_name;
      const ticketNum = ticket?.ticket_number || "";
      if (approvalChannel === "sms") {
        // Compact format for SMS — fewer lines, shorter text
        const partsList = parts.length > 0
          ? parts.map(p => `${p.name || 'Part'} £${((parseFloat(p.qty) || 1) * (parseFloat(p.unit_price) || 0)).toFixed(2)}`).join(", ")
          : "No parts added yet.";
        setContent(`Hi ${clientName}, approval needed for ticket #${ticketNum} parts: ${partsList}. Total: £${total.toFixed(2)}. Reply APPROVED to proceed.`);
      } else {
        // Fuller format for Email
        const partsList = parts.length > 0
          ? parts.map(p => `• ${p.name || 'Part'} — £${((parseFloat(p.qty) || 1) * (parseFloat(p.unit_price) || 0)).toFixed(2)}`).join("\n")
          : "No parts added yet.";
        setEmailSubject(`Approval Needed: Parts for Ticket #${ticketNum}`);
        setContent(`Hi ${clientName},\n\nWe need your approval to proceed with the following parts for ticket #${ticketNum}:\n\n${partsList}\n\nTotal: £${total.toFixed(2)}\n\nPlease reply APPROVED to proceed or contact us if you have questions.`);
      }
    }
  }, [noteType, client, approvalChannel]);

  // Helper function to replace variables in template
  // overrides: values that are not on the ticket yet (e.g. the stage just picked)
  const replaceTemplateVariables = async (template, overrides = {}) => {
    if (!template || !ticket) return template;

    const clientName = client?.company_name || (client ? `${client.first_name || ''} ${client.last_name || ''}`.trim() : '') || '';
    const titleCase = (str) => String(str || '').trim().split(/\s+/).map(w => w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : '').join(' ');
    const myName = titleCase(user?.full_name || (user?.email || '').split('@')[0]);

    // Assignee: new tickets store the display name; older ones may hold an email or a
    // legacy numeric id. Fall back to the person sending the message.
    let assigneeName = String(ticket.assigned_to || '').trim();
    if (assigneeName.includes('@')) {
      try {
        const res = await base44.functions.invoke('getUsers', {});
        const u = (res.data?.users || []).find(x => (x.email || '').toLowerCase() === assigneeName.toLowerCase());
        assigneeName = u?.full_name ? titleCase(u.full_name) : titleCase(assigneeName.split('@')[0]);
      } catch (e) { assigneeName = titleCase(assigneeName.split('@')[0]); }
    }
    if (!assigneeName || /^\d+$/.test(assigneeName)) assigneeName = myName;

    const vars = {
      // Client variables
      client_name: clientName,
      client_first_name: client?.first_name || clientName,
      client_last_name: client?.last_name || '',
      client_phone: client?.phone || client?.mobile || '',
      client_email: client?.email || '',
      company_name: clientName,
      contact_name: client?.first_name || clientName,

      // Ticket variables
      ticket_number: ticket.ticket_number || ticket.id?.slice(0, 6) || '',
      ticket_ref: ticket.ticket_number ? `#${ticket.ticket_number} - ${ticket.title || ''}` : ticket.title || '',
      ticket_title: ticket.title || '',
      ticket_status: overrides.ticket_status || ticket.status || '',
      ticket_priority: ticket.priority || '',
      ticket_description: ticket.description || '',
      due_date: ticket.due_date ? new Date(ticket.due_date).toLocaleDateString('en-GB') : '',
      assigned_to: assigneeName,
      assignee: assigneeName,
      ticket_url: `${window.location.origin}/tickets/${ticket.id}`,
      items_left: (ticket.parts || []).map(p => `• ${p.product_name || p.description || p.name || ''}`).join('\n'),

      // Asset variables (populated below if linked)
      asset_name: '',
      asset_type: '',
      asset_make: '',
      asset_model: '',
      asset_model_no: '',
      asset_serial: '',

      // Invoice variables (populated below if linked)
      invoice_number: '',
      invoice_total: '',
      invoice_due_date: '',
      amount_outstanding: '',
    };

    // Fetch contact data if linked
    if (ticket.contact_id) {
      try {
        const contact = await base44.entities.ClientContact.get(ticket.contact_id);
        if (contact) {
          vars.contact_name = `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || vars.contact_name;
        }
      } catch (e) {}
    }

    // Fetch asset data if linked
    if (ticket.asset_id) {
      try {
        const asset = await base44.entities.Asset.get(ticket.asset_id);
        if (asset) {
          vars.asset_name = asset.name || '';
          vars.asset_type = asset.asset_type || '';
          vars.asset_make = asset.manufacturer || asset.make || '';
          vars.asset_model = asset.model || '';
          vars.asset_model_no = asset.model || '';
          vars.asset_serial = asset.serial_number || '';
        }
      } catch (e) {}
    }

    // Fetch most recent linked invoice — try prop first, then query DB
    let invoices = linkedInvoices && linkedInvoices.length > 0 ? linkedInvoices : [];
    if (invoices.length === 0 && ticket.id) {
      try {
        invoices = await base44.entities.Invoice.filter({ ticket_id: ticket.id }, '-created_date', 1);
      } catch (e) {}
    }
    if (invoices.length > 0) {
      const inv = invoices[0];
      vars.invoice_number = inv.invoice_number || inv.id?.slice(0, 6) || '';
      vars.invoice_total = inv.total != null ? `£${Number(inv.total).toFixed(2)}` : '';
      vars.invoice_due_date = inv.due_date ? new Date(inv.due_date).toLocaleDateString('en-GB') : '';
      vars.amount_outstanding = inv.total != null && inv.amount_paid != null
        ? `£${(inv.total - inv.amount_paid).toFixed(2)}` : vars.invoice_total;
    }

    // Replace all variables — leave unpopulated ones blank (don't show raw placeholder)
    // Known variables are filled (blank when empty); unknown ones are left as typed so
    // a typo in a template shows up instead of silently disappearing.
    return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, key) =>
      Object.prototype.hasOwnProperty.call(vars, key) ? (vars[key] || '') : m);
  };

  // When a workflow step is selected, pre-fill the message with template
  const handleWorkflowStepSelect = async (stepName) => {
    setSelectedWorkflowStep(stepName);
    if (!stepName) { setContent(""); return; }
    const steps = await loadWorkflowStepsIfNeeded();
    const step = steps.find(s => s.name === stepName);
    if (!step) { setContent(""); return; }

    // Try to fetch SMS/Email template that matches the workflow step name
    let templateMessage = step.template_message;
    if (!templateMessage) {
      // Fetch SMS templates and find one matching the step name (trigger_status matches workflow step)
      const smsTemplates = await base44.entities.SMSTemplate.filter({ template_type: "ticket_status", is_active: true }).catch(() => []);
      const matchingSMSTemplate = smsTemplates.find(t => t.trigger_status === stepName);
      if (matchingSMSTemplate) {
        templateMessage = matchingSMSTemplate.body;
      }
    }
    
    // If still no template, try Email templates
    if (!templateMessage && noteType === "email") {
      const emailTemplates = await base44.entities.EmailTemplate.filter({ template_type: "ticket_status", is_active: true }).catch(() => []);
      const matchingEmailTemplate = emailTemplates.find(t => t.trigger_status === stepName);
      if (matchingEmailTemplate) {
        templateMessage = matchingEmailTemplate.body;
        // Also set subject if email template found
        setEmailSubject(await replaceTemplateVariables(matchingEmailTemplate.subject || '', { ticket_status: stepName }));
      }
    }
    
    const shouldPrefix = noteType === "sms" || noteType === "email";
    // Use template_message if available, otherwise build from description/actions
    if (templateMessage) {
      // Replace variables in template
      const populatedMessage = await replaceTemplateVariables(templateMessage, { ticket_status: stepName });
      setContent(shouldPrefix ? ensureTicketRefPrefix(populatedMessage) : populatedMessage);
    } else {
      let msg = `📋 Workflow Update: ${step.name}`;
      if (step.description) msg += `\n\n${step.description}`;
      if (step.required_actions?.length) msg += `\n\nNext Steps:\n${step.required_actions.map(a => `• ${a}`).join("\n")}`;
      if (step.notes) msg += `\n\nNote: ${step.notes}`;
      setContent(shouldPrefix ? ensureTicketRefPrefix(msg) : msg);
    }
    
    // Auto-change ticket status to match the step name
    if (onStatusChange) onStatusChange(stepName);
  };

  const allRecipientOptions = [
    ...(client?.mobile ? [{ label: `${client.company_name} (${client.mobile})`, address: client.mobile, type: "sms" }] : []),
    ...(client?.phone ? [{ label: `${client.company_name} (${client.phone})`, address: client.phone, type: "sms" }] : []),
    ...(client?.email ? [{ label: `${client.company_name} (${client.email})`, address: client.email, type: "email" }] : []),
    ...contacts.flatMap(c => [
      c.mobile ? { label: `${c.first_name} ${c.last_name} (${c.mobile})`, address: c.mobile, type: "sms" } : null,
      c.email ? { label: `${c.first_name} ${c.last_name} (${c.email})`, address: c.email, type: "email" } : null,
    ]).filter(Boolean),
  ];
  const isRecipientNote = noteType === "sms" || noteType === "email" || noteType === "parts_approval";
  const recipientChannel = (noteType === "sms" || (noteType === "parts_approval" && approvalChannel === "sms")) ? "sms" : "email";
  // "Acme Ltd, Jane Smith, 07700 900123" — a name where we know one, else the address
  const recipientNames = recipients
    .map(a => allRecipientOptions.find(o => o.address === a)?.label.split(" (")[0] || a)
    .join(", ");
  const recipientList = recipients.join(", ");

  const isDiskRecoveryStage = /^disk\s*recovery$/i.test(String(selectedWorkflowStep || "").trim());
  const showDiskRecovery = isDiskRecoveryStage && (noteType === "public" || noteType === "private");
  const drToAttach = showDiskRecovery ? drSessions : [];
  const hasContent = content.trim().length > 0 || attachedImages.length > 0 || drToAttach.length > 0;

  const send = async () => {
     if (!hasContent) return;
     setSaving(true);
     
     // Save ticket with new status if a workflow stage is selected (works in SMS, Email, or Workflow tabs)
     if (selectedWorkflowStep) {
       await base44.entities.Ticket.update(ticketId, { ...ticket, status: selectedWorkflowStep });
     }
     
     // Check if any third-party repairs exist to add header to content
     const repairs = await base44.entities.ThirdPartyRepair.filter({ ticket_id: ticketId }).catch(() => []);
     let finalContent = content;
     if (repairs.length > 0 && noteType !== "sms" && noteType !== "email" && noteType !== "parts_approval") {
       const repairSummary = repairs.map(r => `• ${r.vendor_name}: £${(r.cost || 0).toFixed(2)} (${r.status})`).join("\n");
       finalContent = `Equipment Sent to Third Party:\n${repairSummary}\n\n${content}`;
     }
     // Append attached images as markdown
     if (attachedImages.length > 0) {
       finalContent = finalContent + "\n" + attachedImages.map(url => `![](${url})`).join("\n");
     }
     const savedContent = finalContent.trim();
     const storedNoteType = noteType === "workflow" ? "private" : (noteType === "parts_approval" ? approvalChannel : noteType);
     const noteData = {
       ticket_id: ticketId, content: savedContent,
       note_type: storedNoteType,
       is_public: storedNoteType !== "private",
       is_rich_text: false,
       author_name: user?.full_name || user?.email || "Unknown",
       recipient_name: isRecipientNote ? recipientNames : "",
       recipient_address: isRecipientNote ? recipientList : "",
       send_status: "pending",
       workflow_status: selectedWorkflowStep || undefined,
     };
     if (drToAttach.length) {
       noteData.attachments = drToAttach.map(s => ({ name: s.log_file_name, file_uri: s.log_file_uri, size: s.log_size, kind: "disk_recovery_log" }));
       if (!noteData.content) noteData.content = `Disk Recovery log attached: ${drToAttach.map(s => s.log_file_name).join(", ")}`;
     }
     const note = await base44.entities.TicketNote.create(noteData);
     if (drToAttach.length) {
       // Record the sessions (Disk Recovery Logs page, and so the USB script won't send them again),
       // then move the files on the stick to its Sent folder.
       try {
         await base44.functions.invoke("diskRecoveryLogs", { action: "register", ticket_id: ticketId, note_id: note.id,
           sessions: drToAttach.map(({ entries, warnings, picked, ...rest }) => rest) });
       } catch (e) { console.error("Disk Recovery register failed:", e); }
       const failed = await moveToSent(drToAttach.flatMap(s => s.entries || [])).catch(e => [String(e?.message || e)]);
       if (failed.length) alert(`The log is on the ticket, but these files couldn't be moved to Sent on the USB stick:\n${failed.join("\n")}`);
       note.attachments = noteData.attachments;
     }
     
     if ((noteType === "sms" || (noteType === "parts_approval" && approvalChannel === "sms")) && recipients.length) {
       const r = await base44.functions.invoke("sendTicketSMS", { to: recipients, message: savedContent, ticket_id: ticketId, note_id: note.id })
         .catch((e) => ({ data: { error: e?.response?.data?.error || e?.message || "Send failed" } }));
       const smsSt = r.data?.error ? "failed" : r.data?.queued ? "queued" : r.data?.waiting_on_phone ? "waiting" : "sent";
       await base44.entities.TicketNote.update(note.id, { send_status: smsSt, send_error: r.data?.error || (r.data?.queued ? `Quiet hours: will send ${new Date(r.data.send_after).toLocaleString("en-GB")}` : undefined) });
       note.send_status = smsSt;
       if (r.data?.error) alert(`Text to ${recipientList} failed: ${r.data.error}`);
       if (noteType === "parts_approval" && !r.data?.error) {
         await base44.entities.Ticket.update(ticketId, { parts_approval_requested: true, parts_approval_requested_date: new Date().toISOString() });
       }
     } else if ((noteType === "email" || (noteType === "parts_approval" && approvalChannel === "email")) && recipients.length) {
       const r = await base44.functions.invoke("sendTicketEmail", { to: recipients, subject: emailSubject, body: savedContent, ticket_id: ticketId, attachment_urls: attachments.map(a => a.url) })
         .catch((e) => ({ data: { error: e?.response?.data?.error || e?.message || "Send failed" } }));
       // Quiet hours: the email is held and sent when they end, not now.
       const st = r.data?.error ? "failed" : r.data?.queued ? "queued" : "sent";
       await base44.entities.TicketNote.update(note.id, { send_status: st, send_error: r.data?.error || (r.data?.queued ? `Quiet hours: will send ${new Date(r.data.send_after).toLocaleString("en-GB")}` : undefined) });
       note.send_status = st;
       if (r.data?.error) alert(`Email to ${recipientList} failed: ${r.data.error}`);
       else if (r.data?.queued) alert(`Quiet hours are on, so this email to ${recipientList} will be sent at ${new Date(r.data.send_after).toLocaleString("en-GB")}.`);
       if (noteType === "parts_approval" && !r.data?.error) {
         await base44.entities.Ticket.update(ticketId, { parts_approval_requested: true, parts_approval_requested_date: new Date().toISOString() });
       }
     } else { note.send_status = "sent"; }
     setContent("");
     setAttachedImages([]);
     setAttachments([]);
     setDrSessions([]);
     if (noteType === "workflow") {
     setSelectedWorkflowStep("");
     }
     setSaving(false);
     };

  return (
    <div className="space-y-4">
      {/* Composer */}
      <div className="border border-border rounded-lg overflow-hidden bg-card">
        <div className="flex flex-wrap border-b border-border bg-muted/50">
          {COMPOSER_TABS.map(k => {
            const v = TYPE_CONFIG[k];
            const Icon = v.icon;
            return (
              <button key={k} onClick={() => setNoteType(k)}
                className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors ${noteType === k ? `border-current ${v.color}` : "border-transparent text-muted-foreground hover:text-foreground"}`}>
                <Icon className="h-3.5 w-3.5" /> {v.label}
              </button>
            );
          })}
          <div className="ml-auto flex items-center pr-2">
            <AddVoicemailButton ticketId={ticketId} clientId={ticket?.client_id} client={client} className="h-7 text-xs"
              onAdded={() => base44.entities.TicketNote.filter({ ticket_id: ticketId }, "-created_date").then(n => { setNotes(n); if (onNotesCountChange) onNotesCountChange(n.length); })} />
          </div>
        </div>
        <div className="p-3 space-y-2">
          {/* Workflow stage selector - available on all tabs */}
          {(noteType === "sms" || noteType === "email" || noteType === "workflow" || noteType === "private" || noteType === "public") && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground whitespace-nowrap">Stage:</span>
              <select
                value={selectedWorkflowStep}
                onChange={e => handleWorkflowStepSelect(e.target.value)}
                className="w-56 max-w-xs bg-background border border-input text-foreground text-xs rounded-md px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="">— Select status / stage —</option>
                {stageOptions.map((s, i) => (
                  <option key={i} value={typeof s === 'string' ? s : s.name}>{typeof s === 'string' ? s : s.name}</option>
                ))}
              </select>
              {selectedWorkflowStep && (
                <span className="text-xs text-teal-600 bg-teal-50 dark:bg-teal-900/20 border border-teal-200 dark:border-teal-700 rounded px-2 py-0.5 whitespace-nowrap">
                  Status → {selectedWorkflowStep}
                </span>
              )}
            </div>
          )}
          {noteType === "parts_approval" && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground whitespace-nowrap">Send via:</span>
              <div className="flex rounded border border-input overflow-hidden text-xs">
                <button onClick={() => setApprovalChannel("sms")} className={`px-3 py-1 transition-colors ${approvalChannel === "sms" ? "bg-amber-600 text-white" : "bg-background text-muted-foreground hover:text-foreground"}`}>SMS</button>
                <button onClick={() => setApprovalChannel("email")} className={`px-3 py-1 transition-colors border-l border-input ${approvalChannel === "email" ? "bg-purple-600 text-white" : "bg-background text-muted-foreground hover:text-foreground"}`}>Email</button>
              </div>
            </div>
          )}
          {(noteType === "email" || (noteType === "parts_approval" && approvalChannel === "email")) && (
            <input value={emailSubject} onChange={e => setEmailSubject(e.target.value)} placeholder="Subject..."
              className="w-full bg-background border border-input text-foreground text-xs rounded-md px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring" />
          )}
          {isRecipientNote && (
            <div className="flex items-start gap-2">
              <span className="text-xs text-muted-foreground whitespace-nowrap pt-2.5">To:</span>
              <MultiRecipientPicker
                key={recipientChannel}
                channel={recipientChannel}
                value={recipients}
                onChange={setRecipients}
                client={client}
                contacts={contacts}
                compact
              />
            </div>
          )}
          <textarea ref={textareaRef} value={content} onChange={e => setContent(e.target.value)}
            placeholder={
              noteType === "public" ? "Write a public note..." :
              noteType === "private" ? "Add a private note..." :
              noteType === "sms" ? "SMS message..." :
              noteType === "email" ? "Email body..." :
              noteType === "workflow" ? "Workflow update message (auto-filled from stage)..." :
              noteType === "parts_approval" ? "Parts approval message — edit before sending..." :
              "Add note..."
            }
            rows={4}
            className="w-full bg-background border border-input text-foreground text-sm rounded-md px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
          {/* File attachments for email sends */}
          {(noteType === "email" || (noteType === "parts_approval" && approvalChannel === "email")) && (
            <EmailAttachments value={attachments} onChange={setAttachments} compact />
          )}
          {/* Image previews */}
          {(noteType === "public" || noteType === "private" || noteType === "workflow") && attachedImages.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachedImages.map((url, i) => (
                <div key={i} className="relative group">
                  <img src={url} alt="preview" onClick={() => { setLightboxImages(attachedImages); setLightboxIndex(i); }}
                    className="h-20 w-20 object-cover rounded-md border border-border cursor-zoom-in hover:opacity-80 transition-opacity" />
                  <button onClick={() => setAttachedImages(prev => prev.filter((_, idx) => idx !== i))}
                    className="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity" title="Remove image">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {showDiskRecovery && (
            <DiskRecoveryLogButton ticket={ticket} isPublic={noteType === "public"}
              sessions={drSessions} onSessionsChange={setDrSessions}
              content={content} onContentChange={setContent} />
          )}
          {(noteType === "public" || noteType === "private" || noteType === "workflow") && (
            <div className="flex items-center gap-2">
              <input ref={imageInputRef} type="file" accept="image/*" className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) handleImageUpload(f); }} />
              <Button size="sm" variant="ghost" onClick={() => imageInputRef.current?.click()} disabled={uploadingImage}
                className="gap-1.5 text-xs h-7 text-muted-foreground hover:text-foreground" title="Attach image">
                {uploadingImage ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />}
                Image
              </Button>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={async () => {
              if (selectedWorkflowStep) {
                const steps = await loadWorkflowStepsIfNeeded();
                const step = steps.find(s => s.name === selectedWorkflowStep);
                if (step && step.template_message !== undefined) {
                  let templateMessage = step.template_message;
                  if (!templateMessage) {
                    const smsTemplates = await base44.entities.SMSTemplate.filter({ template_type: "ticket_status", is_active: true }).catch(() => []);
                    const matchingSMSTemplate = smsTemplates.find(t => t.trigger_status === selectedWorkflowStep);
                    if (matchingSMSTemplate) templateMessage = matchingSMSTemplate.body;
                  }
                  if (!templateMessage && noteType === "email") {
                    const emailTemplates = await base44.entities.EmailTemplate.filter({ template_type: "ticket_status", is_active: true }).catch(() => []);
                    const matchingEmailTemplate = emailTemplates.find(t => t.trigger_status === selectedWorkflowStep);
                    if (matchingEmailTemplate) {
                      templateMessage = matchingEmailTemplate.body;
                      setEmailSubject(await replaceTemplateVariables(matchingEmailTemplate.subject || '', { ticket_status: selectedWorkflowStep }));
                    }
                  }
                  if (templateMessage) {
                    const refreshed = await replaceTemplateVariables(templateMessage, { ticket_status: selectedWorkflowStep });
                    // Only update unpopulated variables (still showing **{{var}}**), preserve user edits
                    setContent(refreshed);
                  }
                }
              }
            }} className="gap-1.5 text-xs" title="Refresh variable data">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
            <Button size="sm" onClick={send}
              disabled={saving || !hasContent || ((noteType === "sms" || noteType === "email" || noteType === "parts_approval") && recipients.length === 0)}
              className={`gap-1.5 text-xs ${noteType === "sms" ? "bg-amber-600 hover:bg-amber-700" : noteType === "email" ? "bg-purple-600 hover:bg-purple-700" : noteType === "public" ? "bg-blue-600 hover:bg-blue-700" : noteType === "workflow" ? "bg-teal-600 hover:bg-teal-700" : noteType === "parts_approval" ? "bg-orange-600 hover:bg-orange-700" : "bg-slate-600 hover:bg-slate-500"}`}>
              <Send className="h-3.5 w-3.5" />
              {saving ? "Saving..." : noteType === "sms" ? "Send SMS" : noteType === "email" ? "Send Email" : noteType === "public" ? "Post Public Note" : noteType === "workflow" ? "Log Workflow" : noteType === "parts_approval" ? (approvalChannel === "email" ? "Send Approval Email" : "Send Approval SMS") : "Add Note"}
            </Button>
          </div>
        </div>
      </div>

      {/* Filter pills + Notes log */}
      {(() => {
        const getDisplayType = (n) => {
          const inbound = n.note_type === "sms" && n.send_status === "received";
          const ty = inbound ? "sms_reply" : (n.note_type || (n.is_public ? "public" : "private"));
          return n.workflow_status ? "workflow" : ty;
        };
        const FILTERS = [
          { key: "all", label: "All" },
          { key: "private", label: "Private" },
          { key: "public", label: "Public" },
          { key: "sms", label: "SMS" },
          { key: "sms_reply", label: "SMS Reply" },
          { key: "email", label: "Email" },
          { key: "call", label: "Call" },
          { key: "voicemail", label: "Voicemail" },
          { key: "workflow", label: "Workflow" },
        ];
        const counts = notes.reduce((acc, n) => { const dt = getDisplayType(n); acc[dt] = (acc[dt] || 0) + 1; return acc; }, {});
        const filteredNotes = noteFilter === "all" ? notes : notes.filter(n => getDisplayType(n) === noteFilter);
        const activeFilter = FILTERS.find(f => f.key === noteFilter);

        if (notes.length === 0) {
          return <p className="text-center text-sm text-muted-foreground py-6">No notes or communications yet.</p>;
        }
        return (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5 items-center">
              {FILTERS.map(f => {
                const count = f.key === "all" ? notes.length : (counts[f.key] || 0);
                if (f.key !== "all" && count === 0) return null;
                const active = noteFilter === f.key;
                return (
                  <button key={f.key} onClick={() => setNoteFilter(active ? "all" : f.key)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition-colors ${active ? "border-blue-500 bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-500/50" : "border-transparent bg-muted text-muted-foreground hover:opacity-80"}`}>
                    {f.label} <span className="opacity-60">{count}</span>
                  </button>
                );
              })}
            </div>
            {filteredNotes.length === 0 ? (
              <p className="text-center text-sm text-muted-foreground py-4">No {activeFilter?.label.toLowerCase()} notes for this filter.</p>
            ) : (
              <div className="space-y-2">
                {filteredNotes.map(note => {
                  const isInboundSMS = note.note_type === "sms" && note.send_status === "received";
                  const t = isInboundSMS ? "sms_reply" : (note.note_type || (note.is_public ? "public" : "private"));
                  const c = TYPE_CONFIG[t] || TYPE_CONFIG.private;
                  const Icon = c.icon;
                  return (
                    <div key={note.id} className={`rounded-lg border p-3 space-y-2 ${c.bg}`}>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${c.badge}`}>
                            <Icon className="h-3 w-3" /> {c.label}
                          </span>
                          {note.workflow_status && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300">
                              → {note.workflow_status}
                            </span>
                          )}
                          {note.recipient_name && <span className="text-xs text-muted-foreground">→ {note.recipient_name}</span>}
                          <span className="text-xs font-medium text-foreground">{note.author_name}</span>
                          <span className="text-xs text-muted-foreground">{new Date(note.created_date).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                          {note.send_status === "sent" && <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />}
                          {note.send_status === "delivered" && <span className="text-xs text-green-600 flex items-center gap-1" title="Delivered to the customer's phone"><CheckCircle2 className="h-3.5 w-3.5" /><CheckCircle2 className="h-3.5 w-3.5 -ml-2" /></span>}
                          {note.send_status === "failed" && <span className="text-xs text-red-500 flex items-center gap-1"><AlertCircle className="h-3 w-3" />{note.send_error || "Failed"}</span>}
                          {note.send_status === "queued" && <span className="text-xs text-amber-600 flex items-center gap-1"><AlertCircle className="h-3 w-3" />{note.send_error || "Held for quiet hours"}</span>}
                          {note.send_status === "waiting" && <span className="text-xs text-amber-600 flex items-center gap-1" title="Handed to the business mobile; it shows as sent once the phone sends it"><AlertCircle className="h-3 w-3" />Waiting for the phone</span>}
                        </div>
                        <button onClick={async () => { await base44.entities.TicketNote.delete(note.id); setNotes(prev => { const updated = prev.filter(n => n.id !== note.id); if (onNotesCountChange) onNotesCountChange(updated.length); return updated; }); }}
                          className="text-muted-foreground hover:text-red-500 transition-colors">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <NoteBody content={note.content} isRichText={note.is_rich_text} />
                      <NoteAttachments attachments={note.attachments} />
                      {note.note_type === "voicemail" && !note.comms_log_id && (
                        <VoicemailListenButton text={note.content} noteId={note.id} clearedAt={note.voicemail_cleared_at} clearedBy={note.voicemail_cleared_by}
                          onChange={(patch) => setNotes(prev => prev.map(n => n.id === note.id ? { ...n, ...patch } : n))} />
                      )}
                      {note.note_type === "voicemail" && note.comms_log_id && (
                        <VoicemailPlayer noteId={note.id}
                          transcriptStatus={/\((Transcript not available|Transcribing)/.test(note.content || "") ? "failed" : "done"}
                          onTranscribed={() => base44.entities.TicketNote.get(note.id).then(fresh => setNotes(prev => prev.map(n => n.id === note.id ? fresh : n))).catch(() => {})} />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}
      {lightboxImages && (
        <PhotoLightbox photos={lightboxImages} initialIndex={lightboxIndex} onClose={() => setLightboxImages(null)} />
      )}
    </div>
  );
}

/* Auto titles are at most 50 characters, cut on a word boundary. */
const TITLE_MAX = 50;
function clampTitle(text) {
  const t = String(text || "").replace(/\s+/g, " ").trim().replace(/^["'“‘]+|["'”’]+$/g, "").replace(/[.\s]+$/, "");
  if (t.length <= TITLE_MAX) return t;
  const cut = t.slice(0, TITLE_MAX);
  const sp = cut.lastIndexOf(" ");
  return (sp > 25 ? cut.slice(0, sp) : cut).replace(/[\s,;:\-–]+$/, "");
}

/* Instant stand-in title (first non-blank line of the description) shown until the AI one arrives. */
function deriveTitleFromDescription(desc) {
  return clampTitle(String(desc || "").split(/\r?\n/).map(l => l.trim()).find(Boolean) || "");
}

/* AI ticket title from the description: concise, ≤50 chars. Returns "" if AI is unavailable. */
async function aiTitleFromDescription(desc) {
  const d = String(desc || "").trim();
  if (d.length < 12) return "";
  try {
    const res = await base44.integrations.Core.InvokeLLM({
      prompt: `Write a short IT support ticket title for the issue described below.
Rules: no more than ${TITLE_MAX} characters; concise and specific (device/system + problem); plain text; no ticket numbers, customer names, quotes or trailing full stop; UK English.

Description:
${d.slice(0, 4000)}`,
      response_json_schema: { type: "object", properties: { title: { type: "string", description: `Ticket title, max ${TITLE_MAX} characters` } }, required: ["title"] },
    });
    return clampTitle(typeof res === "string" ? res : res?.title);
  } catch (e) {
    console.warn("AI title failed", e);
    return "";
  }
}

/* ── Description — editable when New/Booked In, locked otherwise ── */
function DescriptionFromComms({ fallback, status, onChange }) {
  const isLocked = !["New", "Booked In"].includes(status);

  return (
    <div className="mt-2">
      <div className="flex items-center gap-1.5 mb-1">
        <label className="text-xs font-medium text-muted-foreground">Description / Issue Details</label>
        {isLocked && (
          <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-600 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-600/30 px-1.5 py-0.5 rounded-full font-medium">
            <Lock className="h-2.5 w-2.5" /> Locked
          </span>
        )}
      </div>
      {isLocked ? (
        <div className="w-full rounded-md bg-muted/50 border border-input text-foreground text-sm px-3 py-2 min-h-[60px] whitespace-pre-wrap select-text cursor-default">
          {fallback || <span className="text-muted-foreground italic">No description recorded.</span>}
        </div>
      ) : (
        <textarea
          value={fallback || ""}
          onChange={e => onChange && onChange(e.target.value)}
          rows={4}
          placeholder="Describe the issue..."
          className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
        />
      )}
    </div>
  );
}

/* ── Main Page ── */
export default function TicketDetail() {
  // Phones: client sidebar as a slide-over, section icons hidden, action buttons behind "…".
  const compact = useCompactScreen();
  const [showClientPanel, setShowClientPanel] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const { id } = useParams();
  const navigate = useNavigate();
  const isNew = !id || id === "new";
  const [ticket, setTicket] = useState(null);
  const [client, setClient] = useState(null);
  const [contracts, setContracts] = useState([]);
  const [assets, setAssets] = useState([]);
  const [slaPolicy, setSlaPolicy] = useState(null);
  const [loading, setLoading] = useState(true);
  const [ticketList, setTicketList] = useState([]);
  const [saving, setSaving] = useState(false);
  const [newAssetData, setNewAssetData] = useState(null);

  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [showAssetModal, setShowAssetModal] = useState(false);
  const [sidebarAsset, setSidebarAsset] = useState(null);
  const [linkedInvoices, setLinkedInvoices] = useState([]);
  const [originalClientContact, setOriginalClientContact] = useState(null);
  const [selectedContact, setSelectedContact] = useState(null);
  const [showMoreBtn, setShowMoreBtn] = useState(false);
  const [showIntakeModal, setShowIntakeModal] = useState(false);
  const [intakeFormKey, setIntakeFormKey] = useState(0);

  const [allClients, setAllClients] = useState([]);
  const [showLinkInvoice, setShowLinkInvoice] = useState(false);
  const [linkableInvoices, setLinkableInvoices] = useState([]);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleValue, setTitleValue] = useState("");
  // Title follows the description (AI-generated) until someone sets it by hand with the pencil.
  const titleAutoRef = useRef(true);
  const aiTitleTimer = useRef(null);
  const aiTitleSeq = useRef(0);
  const aiTitleFor = useRef(null); // description the current AI title was made from
  const [aiTitleBusy, setAiTitleBusy] = useState(false);
  const [notesCount, setNotesCount] = useState(0);
  const [intakeFormExists, setIntakeFormExists] = useState(false);
  const scrollBodyRef = useRef(null);
  const [user, setUser] = useState(null);
  const { prefs: sectionPrefs, setPrefs: savePrefs } = useUserPreferences("ticket_detail_sections", user?.email, {});
  const [draggedSection, setDraggedSection] = useState(null);
  const [activeWorkflow, setActiveWorkflow] = useState(null);
  const [showSectionConfig, setShowSectionConfig] = useState(false);
  const [sectionOrder, setSectionOrder] = useState(() => {
    if (sectionPrefs?.order) return sectionPrefs.order;
    return [...DEFAULT_SECTION_ORDER];
  });

  // ALL_SECTIONS is now imported from @/lib/ticketSections (single source of truth)

  useEffect(() => {
    if (sectionPrefs?.order) {
      // New sections (not in saved prefs) go to the front so they're always visible
      const newSections = ALL_SECTIONS.filter(s => !sectionPrefs.order.includes(s));
      // Remove any stale sections no longer in ALL_SECTIONS
      const validSaved = sectionPrefs.order.filter(s => ALL_SECTIONS.includes(s));
      const merged = [...newSections, ...validSaved];
      if (JSON.stringify(merged) !== JSON.stringify(sectionOrder)) {
        setSectionOrder(merged);
      }
    }
  }, [sectionPrefs?.order]);

  // Load active workflow for this ticket type (provides visible_sections config)
  // Pick the same workflow as useWorkflowStatuses: the one with the most steps,
  // so sections and statuses always come from the same workflow.
  useEffect(() => {
    if (!ticket?.ticket_type) { setActiveWorkflow(null); return; }
    base44.entities.WorkflowTemplate.filter({ ticket_type: ticket.ticket_type, is_active: true })
      .then(wfs => {
        if (wfs.length === 0) { setActiveWorkflow(null); return; }
        const best = wfs.reduce((a, b) => (b.steps?.length || 0) > (a.steps?.length || 0) ? b : a);
        setActiveWorkflow(best);
      })
      .catch(() => setActiveWorkflow(null));
  }, [ticket?.ticket_type]);

  const handleDragStart = (e, sectionId) => {
    setDraggedSection(sectionId);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e, sectionId) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = async (e, targetSectionId) => {
    e.preventDefault();
    if (!draggedSection || draggedSection === targetSectionId) return;
    
    const newOrder = [...sectionOrder];
    const draggedIdx = newOrder.indexOf(draggedSection);
    const targetIdx = newOrder.indexOf(targetSectionId);
    newOrder.splice(draggedIdx, 1);
    newOrder.splice(targetIdx, 0, draggedSection);
    
    setSectionOrder(newOrder);
    setDraggedSection(null);
    
    if (user?.email) {
      await savePrefs({ order: newOrder });
    }
  };

  // Use shared hook to load workflow-based statuses
  const { statusOptions: workflowStatuses, loading: statusLoading } = useWorkflowStatuses(ticket?.ticket_type, ticket?.status);
  const { ticketTypes } = useTicketTypes();

  // Load intake form status
  useEffect(() => {
    if (!ticket?.id) return;
    base44.entities.IntakeForm.filter({ ticket_id: ticket.id }, "-created_date", 1)
      .then(forms => setIntakeFormExists(forms.length > 0))
      .catch(() => setIntakeFormExists(false));
  }, [ticket?.id, intakeFormKey]);

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
    base44.entities.Ticket.list('-created_date', 200).then(setTicketList).catch(() => {});
    
    // New ticket mode — start with empty template
    if (isNew) {
      const urlParams = new URLSearchParams(window.location.search);
      const presetClientId = urlParams.get("client_id");
      const presetTicketType = urlParams.get("ticket_type");
      Promise.all([fetchAllClients(), base44.auth.me().catch(() => null)]).then(async ([clients, me]) => {
        setAllClients(clients);
        // New tickets are assigned to whoever is making them (same name format as "Assign to Me").
        const myName = assigneeName(me);
        const newTicket = {
          title: "",
          assigned_to: myName,
          description: "",
          ticket_type: presetTicketType || "Managed Services",
          status: "New",
          priority: presetTicketType === "Incident" ? "High" : "Normal",
          client_id: presetClientId || "",
          custom_fields: presetTicketType === "Incident" ? { nis2: { detected_at: new Date().toISOString(), competent_authority: "NCSC" } } : {},
          tags: [],
          parts: [],
          file_attachments: [],
        };
        setTicket(newTicket);
        setTitleValue("");
        titleAutoRef.current = true;
        if (presetClientId) {
          const c = clients.find(cl => cl.id === presetClientId) || await base44.entities.Client.get(presetClientId).catch(() => null);
          if (c) {
            setClient(c);
            const [conts, ass] = await Promise.all([
              base44.entities.Contract.filter({ client_id: c.id }),
              base44.entities.Asset.filter({ client_id: c.id }),
            ]);
            setContracts(conts.filter(x => x.status === "Active"));
            setAssets(ass);
          }
        }
        setLoading(false);
      }).catch(() => setLoading(false));
      return;
    }
    
    Promise.all([
      base44.entities.Ticket.get(id).catch(() => null),
      fetchAllClients().catch(() => [])
    ]).then(async ([t, clients]) => {
      if (!t) { setLoading(false); return; }
      setAllClients(clients);
      setTicket(t);
      setTitleValue(t?.title || "");
      titleAutoRef.current = !t?.title?.trim() || t.title.trim() === deriveTitleFromDescription(t.description);
      aiTitleFor.current = null;
      if (t?.client_id) {
        const c = clients.find(cl => cl.id === t.client_id) || await base44.entities.Client.get(t.client_id).catch(() => null);
        setClient(c || null);
        if (c) {
          const [conts, ass] = await Promise.all([
            base44.entities.Contract.filter({ client_id: c.id }),
            base44.entities.Asset.filter({ client_id: c.id }),
          ]);
          const active = conts.filter(x => x.status === "Active");
          setContracts(active);
          setAssets(ass);
          const withSLA = active.find(x => x.sla_policy_id);
          if (withSLA) {
            const policies = await base44.entities.SLAPolicy.filter({ id: withSLA.sla_policy_id });
            if (policies[0]) setSlaPolicy(policies[0]);
          }
        }
      }
      // Load contact if already set
      if (t?.contact_id) {
        base44.entities.ClientContact.filter({ id: t.contact_id }).then(cs => setSelectedContact(cs[0] || null)).catch(() => {});
      }
      // Load all linked invoices — check by ticket_id first, then by syncro linked_invoice_id on ticket
      base44.entities.Invoice.filter({ ticket_id: id }).then(async invs => {
        const all = [...invs];
        if (all.length === 0 && t?.custom_fields?.linked_invoice_id) {
          // Fallback: Syncro-synced link stored on the ticket
          const invs2 = await base44.entities.Invoice.filter({ id: t.custom_fields.linked_invoice_id });
          if (invs2.length > 0) all.push(...invs2);
        }
        setLinkedInvoices(all);
      }).catch(() => {});
      setLoading(false);
    }).catch(() => { setLoading(false); });
  }, [id]);

  // Load linkable invoices (same client, not cancelled/resolved, not already linked)
  useEffect(() => {
    if (!client?.id || !ticket?.id) return;
    base44.entities.Invoice.filter({ client_id: client.id }).then(allInvs => {
      const filtered = allInvs.filter(inv => 
        inv.id !== ticket.id &&
        !linkedInvoices.some(li => li.id === inv.id) &&
        !["Cancelled", "Write-off", "Resolved"].includes(inv.status)
      );
      setLinkableInvoices(filtered);
    }).catch(() => {});
  }, [client?.id, ticket?.id, linkedInvoices]);

  const save = async () => {
    if (!ticket) return;
    if (!ticket.title?.trim() && !ticket.description?.trim()) { alert("Enter a title or a description"); return; }
    if (!ticket.ticket_type) { alert("Ticket type is required"); return; }
    setSaving(true);
    let effectiveTitle = ticket.title?.trim() || deriveTitleFromDescription(ticket.description);
    if (titleAutoRef.current && ticket.description?.trim() && aiTitleFor.current !== ticket.description) {
      clearTimeout(aiTitleTimer.current);
      effectiveTitle = (await runAiTitle(ticket.description)) || effectiveTitle;
    }
    let dataToSave = { ...ticket, title: effectiveTitle };

    // Create new asset if one was entered in the asset picker
    if (newAssetData?.name && dataToSave.client_id) {
      const createdAsset = await base44.entities.Asset.create({
        ...newAssetData,
        client_id: dataToSave.client_id,
        status: "Active",
      });
      dataToSave.asset_id = createdAsset.id;
      setTicket(t => ({ ...t, asset_id: createdAsset.id }));
      setAssets(prev => [...prev, createdAsset]);
      setNewAssetData(null);
    }

    if (isNew) {
      // Generate ticket number and create
      const numRes = await base44.functions.invoke('getNextTicketNumber', {}).catch(() => ({ data: {} }));
      dataToSave.ticket_number = numRes.data?.ticket_number || `TK${Date.now().toString().slice(-6)}`;
      const created = await base44.entities.Ticket.create(dataToSave);
      setSaving(false);
      navigate(`/tickets/${created.id}`, { replace: true });
      return;
    }

    await base44.entities.Ticket.update(ticket.id, dataToSave);
    setTicket(t => ({ ...t, title: effectiveTitle }));
    setTitleValue(effectiveTitle);
    setSaving(false);
  };

  const saveTitle = async () => {
    if (!ticket) return;
    if (!titleValue.trim()) {
      // Cleared: go back to an AI title from the description.
      titleAutoRef.current = true;
      setEditingTitle(false);
      if (ticket.description?.trim()) {
        setTicket(t => ({ ...t, title: deriveTitleFromDescription(t.description) }));
        const title = await runAiTitle(ticket.description);
        if (title && !isNew) await base44.entities.Ticket.update(ticket.id, { title });
      }
      return;
    }
    titleAutoRef.current = titleValue.trim() === ticket.title?.trim() ? titleAutoRef.current : false;
    if (isNew) {
      // New ticket not yet persisted — just update local state; saved on "Create Ticket"
      setTicket(t => ({ ...t, title: titleValue.trim() }));
      setEditingTitle(false);
      return;
    }
    setSaving(true);
    await base44.entities.Ticket.update(ticket.id, { ...ticket, title: titleValue.trim() });
    setTicket(t => ({ ...t, title: titleValue.trim() }));
    setSaving(false);
    setEditingTitle(false);
  };

  const cancelTitleEdit = () => {
    setTitleValue(ticket?.title || "");
    setEditingTitle(false);
  };

  const createInvoice = async () => {
    if (!ticket?.client_id) { alert("No client linked to this ticket."); return; }
    const parts = ticket.parts || [];
    if (parts.length === 0) { alert("Add at least one part or service before creating an invoice."); return; }
    setCreatingInvoice(true);
    await base44.entities.Ticket.update(ticket.id, ticket);
    const vat = vatFor(); // a new invoice, dated today
    const subtotal = parts.reduce((s, r) => s + (parseFloat(r.qty)||0) * (parseFloat(r.unit_price)||0), 0);
    const vatAmount = Math.round(parts.reduce((s, r) => s + (parseFloat(r.qty)||0) * (parseFloat(r.unit_price)||0) * (lineRate(r.vat_rate, vat)/100), 0) * 100) / 100;
    const items = parts.map(r => ({
      description: r.name,
      quantity: parseFloat(r.qty) || 1,
      unit_price: parseFloat(r.unit_price) || 0,
      cost_price: parseFloat(r.cost_price) || 0,
      product_id: r.product_id || "",
      vat_rate: lineRate(r.vat_rate, vat),
      total: (parseFloat(r.qty)||0) * (parseFloat(r.unit_price)||0),
    }));
    const invNumRes = await base44.functions.invoke('getNextInvoiceNumber', {}).catch(() => ({ data: {} }));
    const inv = await base44.entities.Invoice.create({
      invoice_number: invNumRes.data?.invoice_number || `INV${Date.now().toString().slice(-6)}`,
      client_id: ticket.client_id,
      status: "Draft",
      invoice_date: new Date().toISOString().split("T")[0],
      items,
      subtotal,
      vat_amount: vatAmount,
      total: subtotal + vatAmount,
      source_type: "Ticket",
      source_id: ticket.id,
      ticket_id: ticket.id,
    });
    setLinkedInvoices(prev => [...prev, inv]);
    setCreatingInvoice(false);
    navigate(`/invoices/${inv.id}`);
  };

  const linkExistingInvoice = async (invoiceId) => {
    await base44.entities.Invoice.update(invoiceId, { ticket_id: ticket.id, source_type: "Ticket", source_id: ticket.id });
    const linked = await base44.entities.Invoice.filter({ ticket_id: ticket.id });
    setLinkedInvoices(linked);
    setShowLinkInvoice(false);
  };

  const set = (k, v) => setTicket(t => ({ ...t, [k]: v }));
  // Description edits keep the title in step while the title is blank or still the auto-derived one.
  // Once the title is edited to something else it is left alone.
  const runAiTitle = async (desc) => {
    const seq = ++aiTitleSeq.current;
    setAiTitleBusy(true);
    const title = await aiTitleFromDescription(desc);
    if (seq !== aiTitleSeq.current) return null; // a newer request superseded this one
    setAiTitleBusy(false);
    if (!title || !titleAutoRef.current) return null;
    aiTitleFor.current = desc;
    setTicket(t => ({ ...t, title }));
    setTitleValue(title);
    return title;
  };
  const setDescription = (v) => {
    setTicket(t => titleAutoRef.current ? { ...t, description: v, title: deriveTitleFromDescription(v) } : { ...t, description: v });
    if (!titleAutoRef.current) return;
    clearTimeout(aiTitleTimer.current);
    aiTitleSeq.current++; setAiTitleBusy(false);
    if (String(v || "").trim().length >= 12) aiTitleTimer.current = setTimeout(() => runAiTitle(v), 1200);
  };
  useEffect(() => () => clearTimeout(aiTitleTimer.current), []);

  const checkScroll = useCallback(() => {
    const el = scrollBodyRef.current;
    if (!el) return;
    const hasMore = el.scrollTop + el.clientHeight < el.scrollHeight - 10;
    setShowMoreBtn(hasMore);
  }, []);

  useEffect(() => {
    const el = scrollBodyRef.current;
    if (!el) return;
    checkScroll();
    el.addEventListener("scroll", checkScroll);
    window.addEventListener("resize", checkScroll);
    return () => { el.removeEventListener("scroll", checkScroll); window.removeEventListener("resize", checkScroll); };
  }, [checkScroll, loading]);

  if (loading) return <div className="flex items-center justify-center h-full"><Loader2 className="h-6 w-6 animate-spin text-blue-500" /></div>;
  if (!ticket) return <div className="p-8 text-muted-foreground">Ticket not found.</div>;

  // statusOptions: use hook result; while loading just show the current status so the select isn't blank
  const statusOptions = workflowStatuses.length > 0 ? workflowStatuses : (ticket.status ? [ticket.status] : []);

  // Sections that already contain data — never hide these even if the workflow excludes them
  const sectionsWithData = [
    (ticket.custom_fields?.timer_sessions?.length > 0) && "ticket_timer",
    (ticket.linked_ticket_ids?.length > 0) && "ticket_linked",
    (ticket.custom_fields?.reminders?.length > 0) && "ticket_reminders",
    (ticket.custom_fields?.linked_quote_ids?.length > 0) && "ticket_quote",
    (ticket.parts?.length > 0) && "ticket_parts",
    (linkedInvoices.length > 0) && "ticket_supplier_orders",
    !!ticket.custom_fields?.build_phases && "ticket_build_test",
    (ticket.custom_fields?.accessories?.accessories?.length > 0) && "ticket_accessories",
    intakeFormExists && "ticket_intake",
    (notesCount > 0) && "ticket_comms",
    (ticket.file_attachments?.length > 0) && "ticket_attachments",
  ].filter(Boolean);

  // Sections that only make sense with existing data — never shown by default on empty tickets
  const DATA_ONLY_SECTIONS = new Set(["ticket_supplier_orders"]);
  const workflowSections = (activeWorkflow?.visible_sections?.length ? activeWorkflow.visible_sections : ALL_SECTIONS)
    .filter(s => !DATA_ONLY_SECTIONS.has(s));
  const enabledSections = [...new Set([...workflowSections, ...sectionsWithData])];
  const priorityClass = PRIORITY_COLORS[ticket.priority] || "bg-muted text-muted-foreground border-border";
  const statusClass = STATUS_COLORS[ticket.status] || "bg-muted text-muted-foreground";
  const isSLABreached = ticket.sla_due_date && new Date(ticket.sla_due_date) < new Date() && !["Resolved", "Closed", "Ready for Collection"].includes(ticket.status);

  return (
    <div className="flex h-full overflow-hidden bg-background">

      {/* ── Left Sidebar (a slide-over on phones) ── */}
      {compact && showClientPanel && <div className="fixed inset-0 z-[55] bg-black/40" onClick={() => setShowClientPanel(false)} />}
      <div className={compact
        ? (showClientPanel ? "fixed left-0 top-0 bottom-0 z-[56] w-[85vw] max-w-xs border-r border-border bg-card overflow-y-auto shadow-2xl" : "hidden")
        : "w-60 flex-shrink-0 border-r border-border bg-card overflow-y-auto"}>
        {compact && (
          <div className="flex justify-end p-1 sticky top-0 bg-card z-10">
            <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => setShowClientPanel(false)} title="Close"><X className="h-4 w-4" /></Button>
          </div>
        )}
        <ClientSidebar client={client} contracts={contracts} assets={assets} slaPolicy={slaPolicy} ticketPriority={ticket.priority}
          ticketId={id}
          ticket={ticket}
          onTicketChange={(patch) => setTicket((t) => ({ ...t, ...patch }))}
          allClients={allClients}
          linkedInvoices={linkedInvoices}
          contactId={ticket.contact_id}
          selectedContact={selectedContact}
          onContactChange={v => {
            set("contact_id", v);
            if (!v) {
              setSelectedContact(null);
            } else {
              base44.entities.ClientContact.filter({ id: v }).then(cs => setSelectedContact(cs[0] || null)).catch(() => {});
            }
          }}
          originalClientContact={originalClientContact}
          onMakePrimary={async (contact, isRevert = false) => {
            if (!isRevert && !originalClientContact && client) {
              setOriginalClientContact({ phone: client.phone, mobile: client.mobile, email: client.email });
            }
            if (isRevert) setOriginalClientContact(null);
            const updates = {};
            if (contact.phone !== undefined) updates.phone = contact.phone || "";
            if (contact.mobile !== undefined) updates.mobile = contact.mobile || "";
            if (contact.email !== undefined) updates.email = contact.email || "";
            if (Object.keys(updates).length > 0) {
              await base44.entities.Client.update(ticket.client_id, updates);
              setClient(c => ({ ...c, ...updates }));
            }
          }}
          onOpenInvoice={(inv) => navigate(`/invoices/${inv.id}`)}
          onOpenAsset={(a) => { setSidebarAsset(a); setShowAssetModal(true); }}
          onAssignClient={async (c) => {
            setClient(c);
            set("client_id", c.id);
            const [conts, ass] = await Promise.all([
              base44.entities.Contract.filter({ client_id: c.id }),
              base44.entities.Asset.filter({ client_id: c.id }),
            ]);
            const active = conts.filter(x => x.status === "Active");
            setContracts(active);
            setAssets(ass);
          }}
        />
      </div>

      {/* ── Section navigation icons ── */}
      {!compact && <TicketSectionNav
        enabledSections={enabledSections}
        sectionOrder={sectionOrder}
        scrollContainerRef={scrollBodyRef}
      />}

      {/* ── Main content ── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">

        {/* Top header bar */}
        <div className={`border-b border-border bg-card flex-shrink-0 ${compact ? "px-2 py-1.5 space-y-1" : "px-5 py-3 space-y-2"}`}>
          {/* Row 1: Back, Minimize buttons + Badges */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-shrink-0">
              <Button variant="ghost" size="sm" onClick={() => navigate("/tickets")} className="h-8 w-8 p-0">
                <ArrowLeft className="h-4 w-4" />
              </Button>
              {compact && (
                <Button variant="outline" size="sm" onClick={() => setShowClientPanel(true)} className="h-8 px-2 gap-1 text-xs" title="Client details">
                  <ClientIcon className="h-3.5 w-3.5" /> Client
                </Button>
              )}
              {!isNew && (
                <Button
                  variant="ghost"
                  size="sm"
                  title="Minimise to taskbar"
                  className="h-8 w-8 p-0"
                  onClick={() => { const winId = recordWindowStore.open("Ticket", ticket); recordWindowStore.minimize(winId); navigate("/tickets"); }}
                >
                  <Minus className="h-4 w-4" />
                </Button>
              )}
            </div>
            {isNew ? (
              <span className="text-xs font-bold text-blue-600 bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 rounded flex items-center gap-1 flex-shrink-0"><Plus className="h-3 w-3" />New Ticket</span>
            ) : (
              <span className="text-2xl leading-tight font-mono font-bold text-foreground bg-muted px-3 py-0.5 rounded flex items-center gap-1 flex-shrink-0"><Hash className="h-6 w-6" />{ticket.ticket_number || ticket.id?.slice(0, 6)}</span>
            )}
            <span className={`text-xs px-2 py-0.5 rounded-full border font-medium flex-shrink-0 ${priorityClass}`}>{ticket.priority}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${statusClass}`}>{ticket.status}</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground flex-shrink-0">{ticket.ticket_type}</span>
            {!isNew && ticket.created_date && companyKey({ created_date: ticket.created_date }) === "clickit" && (
              <ClickitRecordBadge className="flex-shrink-0" label="ClickIT ticket"
                locked={/^(resolved|closed|completed|collected|cancelled)$/i.test(ticket.status || "")} />
            )}
            {isSLABreached && (
              <span className="flex items-center gap-1 text-xs text-red-500 bg-red-50 dark:bg-red-500/10 px-2 py-0.5 rounded-full flex-shrink-0">
                <AlertTriangle className="h-3 w-3" /> SLA Breached
              </span>
            )}
          </div>

          {/* Row 2: Title (full width) */}
          {editingTitle ? (
            <div className="flex items-center gap-2">
              <input
                value={titleValue}
                onChange={e => setTitleValue(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") saveTitle();
                  if (e.key === "Escape") cancelTitleEdit();
                }}
                autoFocus
                className="flex-1 text-sm font-semibold text-foreground bg-background border border-input rounded px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-ring"
              />
              <Button size="sm" variant="ghost" onClick={saveTitle} className="h-7 w-7 p-0 flex-shrink-0">
                <CheckCircle className="h-3.5 w-3.5 text-green-500" />
              </Button>
              <Button size="sm" variant="ghost" onClick={cancelTitleEdit} className="h-7 w-7 p-0 flex-shrink-0">
                <Trash2 className="h-3.5 w-3.5 text-red-500" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold text-foreground leading-tight flex-1">{ticket.title || <span className="font-normal italic text-muted-foreground">Title will be written by AI from the description</span>}</h1>
              {aiTitleBusy && <span className="flex items-center gap-1 text-[10px] text-muted-foreground flex-shrink-0" title="Writing a title from the description"><Loader2 className="h-3 w-3 animate-spin" />AI title</span>}
              <button onClick={() => { setTitleValue(ticket.title || ""); setEditingTitle(true); }} className="text-muted-foreground hover:text-foreground transition-colors flex-shrink-0">
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Row 3: Action buttons — right-aligned (behind "…" on phones) */}
          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            {compact && !isNew && (
              <Button size="sm" variant={moreOpen ? "default" : "outline"} className="h-7 w-7 p-0 flex-shrink-0 mr-auto" onClick={() => setMoreOpen(o => !o)} title="More actions">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            )}
            {!isNew && (!compact || moreOpen) && <>
              {linkedInvoices.map(inv => (
                <button
                  key={inv.id}
                  onClick={() => navigate(`/invoices/${inv.id}`)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-green-500 text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 text-xs font-medium transition-colors flex-shrink-0"
                  title={`View Invoice #${inv.invoice_number}${inv.emailed ? (inv.emailed_at ? ` · Emailed ${new Date(inv.emailed_at).toLocaleString("en-GB")}` : " · Emailed") : ""}`}
                >
                  <FileText className="h-3 w-3" />
                  {inv.invoice_number || inv.id.slice(0, 6)}
                  {inv.emailed && <Mail className="h-3 w-3 text-blue-500" />}
                  <span className={`ml-1 px-1 py-0 rounded text-[10px] font-semibold ${
                    inv.status === "Paid" ? "bg-green-100 text-green-700" :
                    inv.status === "Overdue" ? "bg-red-100 text-red-700" :
                    inv.status === "Sent" ? "bg-blue-100 text-blue-700" :
                    "bg-gray-100 text-gray-600"
                  }`}>{inv.status}</span>
                </button>
              ))}
              <Button onClick={createInvoice} disabled={creatingInvoice || saving} size="sm" variant="outline" className="gap-1.5 border-green-500 text-green-600 hover:bg-green-50 h-7 text-xs">
                {creatingInvoice ? <Loader2 className="h-3 w-3 animate-spin" /> : <FileText className="h-3 w-3" />}
                {creatingInvoice ? "Creating..." : linkedInvoices.length > 0 ? "New" : "Create"}
              </Button>
              <Button onClick={() => setShowLinkInvoice(true)} disabled={!client} size="sm" variant="outline" className="gap-1.5 border-blue-500 text-blue-600 hover:bg-blue-50 h-7 text-xs">
                <Link2 className="h-3 w-3" /> Link
              </Button>
              <TicketPrintMenu ticket={ticket} clients={client} asset={assets.find(a => a.id === ticket.asset_id) || null} linkedInvoices={linkedInvoices} />
              <Button onClick={() => setShowSectionConfig(true)} disabled={!activeWorkflow} size="sm" variant="outline" className={`gap-1.5 h-7 text-xs ${activeWorkflow?.visible_sections?.length && activeWorkflow.visible_sections.length < ALL_SECTIONS.length ? "border-blue-500 text-blue-600 bg-blue-50" : ""}`} title={activeWorkflow ? `Configure sections for ${activeWorkflow.name}` : "No active workflow for this ticket type"}>
                <LayoutGrid className="h-3 w-3" /> Sections{activeWorkflow?.visible_sections?.length ? ` ${activeWorkflow.visible_sections.length}/${ALL_SECTIONS.length}` : ""}
              </Button>
              {ticket.status === 'Ready for Collection' && (
                <Button
                  onClick={() => navigate(`/booking-out?ticket_id=${ticket.id}`)}
                  size="sm"
                  className="bg-green-600 hover:bg-green-700 gap-1.5 h-7 text-xs flex-shrink-0"
                >
                  <PackageCheck className="h-3 w-3" /> Book Out
                </Button>
              )}
            </>}

            {!isNew && ticketList.length > 0 && (!compact || moreOpen) && (() => {
              const currentIdx = ticketList.findIndex(t => t.id === id);
              const prevTicket = currentIdx > 0 ? ticketList[currentIdx - 1] : null;
              const nextTicket = currentIdx < ticketList.length - 1 ? ticketList[currentIdx + 1] : null;
              return (
                <div className="flex items-center border border-border rounded-md overflow-hidden flex-shrink-0">
                  <Button size="sm" variant="ghost" disabled={!prevTicket} onClick={() => navigate(`/tickets/${prevTicket.id}`)} className="h-7 px-1.5 rounded-none border-r border-border" title={prevTicket ? `#${prevTicket.ticket_number} — ${prevTicket.title}` : ""}>
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <span className="text-xs text-muted-foreground px-2">{currentIdx + 1}/{ticketList.length}</span>
                  <Button size="sm" variant="ghost" disabled={!nextTicket} onClick={() => navigate(`/tickets/${nextTicket.id}`)} className="h-7 px-1.5 rounded-none border-l border-border" title={nextTicket ? `#${nextTicket.ticket_number} — ${nextTicket.title}` : ""}>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              );
            })()}
            <Button onClick={save} disabled={saving} size="sm" className="bg-blue-600 hover:bg-blue-700 gap-1.5 h-7 text-xs flex-shrink-0">
              {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
              {saving ? "Saving..." : isNew ? "Create Ticket" : "Save"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => navigate("/tickets")} className="h-7 w-7 p-0 flex-shrink-0 text-muted-foreground hover:text-foreground" title="Close">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Scrollable body */}
         <div ref={scrollBodyRef} className="flex-1 overflow-y-auto relative pb-[150vh]">

          {/* ── Ticket Details ── */}
          <div className="border-b border-border bg-card px-5 py-2">
            <div className={`grid lg:grid-cols-4 mb-2 ${compact ? "grid-cols-2 gap-2" : "grid-cols-1 sm:grid-cols-2 gap-3"}`}>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Status</label>
                <select value={ticket.status} onChange={async e => {
                  const newStatus = e.target.value;
                  set("status", newStatus);
                  await base44.entities.Ticket.update(ticket.id, { ...ticket, status: newStatus });
                }}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                  {statusOptions.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Priority</label>
                <select value={ticket.priority} onChange={e => set("priority", e.target.value)}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                  {["Critical", "High", "Normal", "Low"].map(p => <option key={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <AssignToField value={ticket.assigned_to} onChange={v => set("assigned_to", v)} />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Due Date</label>
                <Input type="datetime-local" value={ticket.due_date || ""} onChange={e => set("due_date", e.target.value)} className="h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Ticket Type</label>
                <select value={ticket.ticket_type || ""} onChange={e => set("ticket_type", e.target.value)}
                className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                {ticketTypes.map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Time Spent (mins)</label>
                <Input type="number" value={ticket.time_spent_minutes || ""} onChange={e => set("time_spent_minutes", Number(e.target.value))} className="h-8 text-sm" placeholder="0" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Created Date</label>
                <Input
                  type="datetime-local"
                  value={(() => {
                    const d = ticket.custom_fields?.created_date_override || ticket.custom_fields?.syncro_created_at || ticket.created_date;
                    if (!d) return "";
                    return new Date(d).toISOString().slice(0, 16);
                  })()}
                  onChange={e => set("custom_fields", { ...(ticket.custom_fields || {}), created_date_override: e.target.value ? new Date(e.target.value).toISOString() : undefined })}
                  className="h-8 text-sm"
                />
              </div>
              {ticket.sla_due_date && (
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">SLA Due</label>
                  <div className={`flex items-center gap-1.5 h-8 px-2.5 rounded-md border text-sm ${isSLABreached ? "border-red-300 bg-red-50 text-red-600 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-400" : "border-input bg-background text-foreground"}`}>
                    <Clock className="h-3.5 w-3.5 flex-shrink-0" />
                    {new Date(ticket.sla_due_date).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </div>
                </div>
              )}
            </div>
            {/* Asset row */}
            <div className="mt-1">
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Asset</label>
              <div className="flex items-center gap-1.5">
                <div className="w-56 flex-shrink-0">
                  <AssetPickerField
                    clientId={ticket.client_id}
                    assetId={ticket.asset_id || ""}
                    onAssetChange={(assetId, newAsset) => {
                      set("asset_id", assetId || "");
                      setNewAssetData(newAsset || null);
                    }}
                  />
                </div>
                {ticket.asset_id && !newAssetData && (
                  <button
                    onClick={() => setShowAssetModal(true)}
                    className="flex-shrink-0 h-8 w-8 flex items-center justify-center rounded-md border border-input bg-background hover:bg-muted transition-colors"
                    title="View asset"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-blue-500" />
                  </button>
                )}
              </div>
              {ticket.asset_id && !newAssetData && (() => {
                const asset = assets.find(a => a.id === ticket.asset_id);
                return asset ? (
                  <div className="mt-1.5 flex items-center gap-3 px-3 py-1.5 bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 rounded-md">
                    <Monitor className="h-3.5 w-3.5 text-blue-500 flex-shrink-0" />
                    <span className="text-xs font-semibold text-foreground">{asset.name}</span>
                    {asset.asset_type && <span className="text-xs text-muted-foreground">{asset.asset_type}</span>}
                    {asset.model && <span className="text-xs text-muted-foreground">{asset.model}</span>}
                    {asset.serial_number && <span className="text-xs text-muted-foreground font-mono">S/N: {asset.serial_number}</span>}
                  </div>
                ) : null;
              })()}
            </div>
            <DescriptionFromComms fallback={ticket.description} status={ticket.status} onChange={setDescription} />
          </div>



          {/* ── Sections in user-defined order ── */}
          {sectionOrder.filter(sectionId => enabledSections.includes(sectionId)).map(sectionId => {
            
            const config = SECTION_CONFIG_MAP[sectionId];
            if (!config) return null;
            const { icon, title, color, defaultOpen } = config;

            const accessoriesList = ticket.custom_fields?.accessories?.accessories || [];
            const linkedQuoteIds = ticket.custom_fields?.linked_quote_ids || [];
            const ticketReminders = ticket.custom_fields?.reminders || [];
            const pendingRemindersCount = ticketReminders.filter(r => !r.done).length;
            const overdueRemindersCount = ticketReminders.filter(r => !r.done && r.due && new Date(r.due) < new Date()).length;

            const timerSessions = ticket.custom_fields?.timer_sessions || [];
            const timerTotalSecs = timerSessions.reduce((s, sess) => s + sess.duration_seconds, 0);
            const timerTotalMins = Math.ceil(timerTotalSecs / 60);

            const badge = sectionId === "ticket_timer" ? (
              timerSessions.length === 0 ? "No sessions" :
              `${timerSessions.length} session${timerSessions.length !== 1 ? "s" : ""} · ${timerTotalMins} min${timerTotalMins !== 1 ? "s" : ""}`
            ) : sectionId === "ticket_linked" ? (
              (ticket.linked_ticket_ids || []).length > 0 ? `${(ticket.linked_ticket_ids || []).length} linked` : "None"
            ) : sectionId === "ticket_reminders" ? (
              ticketReminders.length === 0 ? "None" :
              overdueRemindersCount > 0 ? `${overdueRemindersCount} overdue` :
              pendingRemindersCount > 0 ? `${pendingRemindersCount} pending` :
              "All done"
            ) : sectionId === "ticket_purchase" ? (() => {
              const p = ticket.custom_fields?.purchase || {};
              if (!p.item_description && !p.purchase_price) return "No purchase recorded";
              const status = p.resale_status || "Not Set";
              return `${status}${p.resale_price ? ` · £${parseFloat(p.resale_price).toFixed(2)}` : ""}`;
            })() : sectionId === "ticket_quote" ? (linkedQuoteIds.length > 0 ? `${linkedQuoteIds.length} quote${linkedQuoteIds.length !== 1 ? "s" : ""}` : "No quotes linked") :
              sectionId === "ticket_parts" ? 
              `${(ticket.parts || []).length} part${(ticket.parts || []).length !== 1 ? "s" : ""} · £${(ticket.parts || []).reduce((sum, p) => sum + ((parseFloat(p.unit_price) || 0) * (parseFloat(p.qty) || 1)), 0).toFixed(2)}` :
              sectionId === "ticket_supplier_orders" ? (linkedInvoices.length > 0 ? "Manage orders per supplier" : "No invoice yet") :
              sectionId === "ticket_build_test" ? (ticket.custom_fields?.build_phases ? "In progress" : "Not started") :
              sectionId === "ticket_accessories" ? (accessoriesList.length > 0 ? `${accessoriesList.length} item${accessoriesList.length !== 1 ? "s" : ""}` : "None") :
              sectionId === "ticket_intake" ? (intakeFormExists ? "Signed" : "Signature required") :
              sectionId === "ticket_comms" ? `${notesCount} note${notesCount !== 1 ? "s" : ""}` :
              sectionId === "ticket_ai" ? "Click to expand" :
              sectionId === "ticket_attachments" && ticket.file_attachments?.length > 0 ?
                `${ticket.file_attachments.length} file${ticket.file_attachments.length !== 1 ? "s" : ""}` :
              sectionId === "ticket_nis2" ? (() => {
               const n = ticket.custom_fields?.nis2 || {};
               if (!n.nis2_reportable) return "Not reportable";
               const isOverdue = (d, s) => d && !s && new Date(d) < new Date();
               const od = isOverdue(n.early_warning_due_at, n.early_warning_sent_at) || isOverdue(n.notification_due_at, n.notification_sent_at) || isOverdue(n.final_report_due_at, n.final_report_sent_at);
               if (od) return "Report overdue";
               const sent = [n.early_warning_sent_at, n.notification_sent_at, n.final_report_sent_at].filter(Boolean).length;
               return `${sent}/3 reports sent`;
              })() :
              sectionId === "ticket_appointments" ? "Click to expand" : undefined;
            
            const badgeGreen = (sectionId === "ticket_timer" && timerSessions.length > 0) ||
              (sectionId === "ticket_linked" && (ticket.linked_ticket_ids || []).length > 0) ||
              (sectionId === "ticket_reminders" && pendingRemindersCount > 0 && overdueRemindersCount === 0) ||
              (sectionId === "ticket_purchase" && ticket.custom_fields?.purchase?.resale_status === "Sold") ||
              (sectionId === "ticket_quote" && linkedQuoteIds.length > 0) ||
              (sectionId === "ticket_parts" && (ticket.parts || []).length > 0) ||
              (sectionId === "ticket_supplier_orders" && linkedInvoices.some(i => i.status === "Paid")) ||
              (sectionId === "ticket_build_test" && !!ticket.custom_fields?.build_phases) ||
              (sectionId === "ticket_accessories" && accessoriesList.length > 0) ||
              (sectionId === "ticket_intake" && intakeFormExists) ||
              (sectionId === "ticket_comms" && notesCount > 0) ||
              (sectionId === "ticket_attachments" && ticket.file_attachments?.length > 0) ||
              (sectionId === "ticket_nis2" && ticket.custom_fields?.nis2?.nis2_reportable);

            return (
              <DraggableCollapsibleSection
                key={sectionId}
                sectionId={sectionId}
                preferenceKey="ticket_detail_sections"
                userId={user?.email}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDrop={handleDrop}
                isDragging={draggedSection === sectionId}
                icon={icon}
                title={title}
                color={color}
                defaultOpen={defaultOpen}
                badge={badge}
                badgeGreen={badgeGreen}
              >
                {sectionId === "ticket_timer" && (
                  <TicketTimer
                    ticket={ticket}
                    onPartsChange={parts => {
                      setTicket(t => ({ ...t, parts }));
                    }}
                  />
                )}
                {sectionId === "ticket_linked" && (
                  <LinkedTicketsSection
                    ticket={ticket}
                    ticketPool={ticketList}
                    onTicketUpdate={(updates) => setTicket(t => ({ ...t, ...updates }))}
                  />
                )}
                {sectionId === "ticket_reminders" && (
                  <TicketReminders
                    ticket={ticket}
                    onChange={updated => set("custom_fields", { ...(ticket.custom_fields || {}), reminders: updated })}
                  />
                )}
                {sectionId === "ticket_purchase" && (
                  <PurchaseFromCustomerSection
                    ticket={ticket}
                    onTicketUpdate={async (updates) => {
                      const merged = { ...ticket, ...updates };
                      setTicket(merged);
                      if (!isNew) await base44.entities.Ticket.update(ticket.id, updates);
                    }}
                  />
                )}
                {sectionId === "ticket_quote" && (
                  <QuoteLinkPanel
                    ticket={ticket}
                    client={client}
                    onTicketUpdate={(updates) => setTicket(t => ({ ...t, ...updates }))}
                  />
                )}
                {sectionId === "ticket_supplier_orders" && (
                  <SupplierPartsOrderPanel
                    ticket={ticket}
                    linkedInvoices={linkedInvoices}
                    onInvoiceCreate={createInvoice}
                  />
                )}
                {sectionId === "ticket_build_test" && (
                  <BuildTestPanel
                    ticket={ticket}
                    onTicketUpdate={(updates) => setTicket(t => ({ ...t, ...updates }))}
                  />
                )}
                {sectionId === "ticket_parts" && (
                  <div className="space-y-4">
                    <PartsSection parts={ticket.parts || []} onChange={parts => set("parts", parts)} ticket={ticket} ticketId={ticket.id} onSaveTicket={() => save()} />
                    <div className="border-t border-border pt-4">
                      <h4 className="text-xs font-semibold text-foreground mb-3">Third-Party Repairs</h4>
                      <ThirdPartyRepairSection ticket={ticket} onTicketStatusChange={v => set("status", v)} />
                    </div>
                  </div>
                )}
                {sectionId === "ticket_accessories" && (
                  <AccessoriesField
                    value={ticket.custom_fields?.accessories || {}}
                    onChange={val => set("custom_fields", { ...(ticket.custom_fields || {}), accessories: val })}
                  />
                )}
                {sectionId === "ticket_intake" && (
                  <IntakeFormViewer
                    key={intakeFormKey}
                    ticketId={ticket.id}
                    ticket={ticket}
                    client={client}
                    asset={assets.find(a => a.id === ticket.asset_id) || null}
                    onRequestSign={() => setShowIntakeModal(true)}
                  />
                )}
                {sectionId === "ticket_comms" && (
                  <CommsSection ticketId={ticket.id} ticket={ticket} client={client} linkedInvoices={linkedInvoices} onStatusChange={v => set("status", v)} onNotesCountChange={setNotesCount} availableStatuses={statusOptions} />
                )}
                {sectionId === "ticket_ai" && <AIPlanSection ticket={ticket} />}
                {sectionId === "ticket_attachments" && (
                  <TicketAttachments ticket={ticket} onChange={files => set("file_attachments", files)} />
                )}
                {sectionId === "ticket_vault" && <VaultPanel clientId={ticket.client_id} ticketId={ticket.id} embedded />}
                {sectionId === "ticket_nis2" && ticket.ticket_type === "Incident" && (
                  <NIS2ReportingSection ticket={ticket} onTicketUpdate={(updates) => setTicket(t => ({ ...t, ...updates }))} />
                )}
                {sectionId === "ticket_nis2" && ticket.ticket_type !== "Incident" && (
                  <p className="text-sm text-muted-foreground text-center py-4">NIS2 reporting is available for Incident tickets only.</p>
                )}
                {sectionId === "ticket_appointments" && (
                  <TicketAppointments ticket={ticket} client={client} />
                )}
              </DraggableCollapsibleSection>
            );
          })}

          </div>

        {/* More button — positioned over scrollable body */}
        {showMoreBtn && (
          <button
            onClick={() => scrollBodyRef.current?.scrollBy({ top: 300, behavior: "smooth" })}
            className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-800/85 text-white text-xs font-medium shadow-lg hover:bg-slate-700 transition-colors backdrop-blur-sm"
          >
            More <ChevronDown className="h-3.5 w-3.5" />
          </button>
        )}

      </div>

      {showIntakeModal && ticket && (
        <IntakeFormModal
          ticket={ticket}
          client={client}
          asset={assets.find(a => a.id === ticket.asset_id) || null}
          onClose={() => setShowIntakeModal(false)}
          onSaved={() => {
            setShowIntakeModal(false);
            setIntakeFormKey(k => k + 1);
          }}
        />
      )}

      {showAssetModal && (
        <AssetFormModal
          asset={sidebarAsset || (ticket.asset_id ? assets.find(a => a.id === ticket.asset_id) : null)}
          clients={client ? [client] : []}
          products={[]}
          onClose={() => { setShowAssetModal(false); setSidebarAsset(null); }}
          onSave={() => {
            base44.entities.Asset.filter({ client_id: client?.id }).then(setAssets);
            setShowAssetModal(false);
            setSidebarAsset(null);
          }}
        />
      )}

      {showSectionConfig && activeWorkflow && (
        <TicketSectionConfigModal
          workflow={activeWorkflow}
          onClose={() => setShowSectionConfig(false)}
          onSaved={(updated) => setActiveWorkflow(updated)}
        />
      )}

      {showLinkInvoice && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b">
              <h2 className="text-lg font-semibold">Link Existing Invoice</h2>
              <button onClick={() => setShowLinkInvoice(false)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {linkableInvoices.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">
                  {client ? "No available invoices to link for this client." : "Select a client first."}
                </p>
              ) : (
                <div className="space-y-2">
                  {linkableInvoices.map(inv => (
                    <button
                      key={inv.id}
                      onClick={() => linkExistingInvoice(inv.id)}
                      className="w-full text-left p-3 rounded-lg border border-border hover:bg-muted transition-colors"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium text-foreground">{inv.invoice_number || `INV-${inv.id.slice(0,6)}`}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {new Date(inv.invoice_date).toLocaleDateString("en-GB")} · £{(inv.total || 0).toFixed(2)}
                          </p>
                        </div>
                        <span className={`text-xs px-2 py-1 rounded-full font-semibold ${
                          inv.status === "Paid" ? "bg-green-100 text-green-700" :
                          inv.status === "Overdue" ? "bg-red-100 text-red-700" :
                          inv.status === "Sent" ? "bg-blue-100 text-blue-700" :
                          "bg-gray-100 text-gray-600"
                        }`}>{inv.status}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
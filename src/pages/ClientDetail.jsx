import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { ArrowLeft, User, Mail, Phone, MapPin, Building, CreditCard, MessageSquare, Plus, Pencil, X, Minus, ExternalLink, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, ToggleLeft, ToggleRight, Download, MoreHorizontal } from "lucide-react";
import { useCompactScreen } from "@/hooks/useCompactScreen";
import StatementActionModal from "@/components/clients/StatementActionModal";
import TakePaymentModal from "@/components/clients/TakePaymentModal";
import RecurringScheduleFormModal from "@/components/recurring/RecurringScheduleFormModal";
import { formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/shared/StatusBadge";
import InvoiceRowActions from "@/components/invoices/InvoiceRowActions";
import { useSystemStatuses } from "@/hooks/useSystemStatuses";
import EmailDomainInput from "@/components/shared/EmailDomainInput";
import DraggableCollapsibleSection from "@/components/shared/DraggableCollapsibleSection";
import ClientFormModal from "@/components/clients/ClientFormModal";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import { recordWindowStore } from "@/lib/recordWindowStore";
import ClientCommsLogTab from "@/components/clients/ClientCommsLog";
import AppointmentModal from "@/components/appointments/AppointmentModal";
import AssetFormModal from "@/components/assets/AssetFormModal";
import AccountsContactCard from "@/components/clients/AccountsContactCard";
import ClientBankingCard from "@/components/clients/ClientBankingCard";
import ConsignmentPayoutsCard from "@/components/clients/ConsignmentPayoutsCard";
import ClientContactFormModal from "@/components/clients/ClientContactFormModal";
import ClientReminders from "@/components/clients/ClientReminders";
import ClientSectionNav from "@/components/clients/ClientSectionNav";
import { CLIENT_SECTION_CONFIG_MAP } from "@/lib/clientSections";
import ManagedServicesPanel from "@/components/clients/ManagedServicesPanel";
import ClientSecurityPanel from "@/components/security/ClientSecurityPanel";
import ClientStatusEmailCard from "@/components/clients/ClientStatusEmailCard";
import DetailCardGrid, { DetailCard } from "@/components/clients/DetailCardGrid";
import ClientMarketingPanel from "@/components/marketing/ClientMarketingPanel";
import ProspectSalesPanel from "@/components/clients/ProspectSalesPanel";
import { hasSalesInfo, isProspect } from "@/lib/prospects";
import ClientDocumentsPanel from "@/components/clients/ClientDocumentsPanel";
import ClientVaultPanel from "@/components/vault/ClientVaultPanel";
import What3WordsLink from "@/components/shared/What3WordsLink";
import { customerFor, customerSinceDate } from "@/lib/customerSince";

// Lists read top to bottom from the earliest appointment.
const byEarliest = (list) => [...(list || [])].sort((a, b) => new Date(a.start_time || 0) - new Date(b.start_time || 0));

export default function ClientDetail() {
  // Phones: section icons hidden, less-used actions behind "…".
  const compact = useCompactScreen();
  const [moreOpen, setMoreOpen] = useState(false);
  const { id } = useParams();
  const navigate = useNavigate();
  const [client, setClient] = useState(null);
  const [clientList, setClientList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [contacts, setContacts] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const { statuses: invoiceStatuses } = useSystemStatuses("Invoice");
  const reloadInvoices = () => base44.entities.Invoice.filter({ client_id: id }, "-invoice_date", 50).then(setInvoices).catch(() => {});
  const patchInvoice = (invId, fields) => setInvoices(prev => prev.map(i => i.id === invId ? { ...i, ...fields } : i));
  const [assets, setAssets] = useState([]);
  const [editForm, setEditForm] = useState(null);
  const [user, setUser] = useState(null);
  const { prefs: sectionPrefs, setPrefs: savePrefs } = useUserPreferences("client_detail_sections", user?.email, {});
  // Each person's own order and rolled-up state for the cards in Client Details.
  const { prefs: cardLayout, setPrefs: saveCardLayout } = useUserPreferences("client_detail_cards", user?.email, { order: [], collapsed: [] });
  const [draggedSection, setDraggedSection] = useState(null);
  const [selectedTicketIds, setSelectedTicketIds] = useState([]);
  const [ticketSort, setTicketSort] = useState({ col: "created_date", dir: "desc" });
  const [invoiceSort, setInvoiceSort] = useState({ col: "invoice_date", dir: "desc" });
  const [assetSort, setAssetSort] = useState({ col: "created_date", dir: "desc" });
  const [showTakePayment, setShowTakePayment] = useState(false);
  const [showStatementModal, setShowStatementModal] = useState(false);
  const [clientFinancials, setClientFinancials] = useState({ credit: 0, outstanding: 0 });
  const [recurringSchedules, setRecurringSchedules] = useState([]);
  const [showRecurringModal, setShowRecurringModal] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [contracts, setContracts] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [showAppointmentModal, setShowAppointmentModal] = useState(false);
  const [editingAppointment, setEditingAppointment] = useState(null);
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [showAssetModal, setShowAssetModal] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);
  const [editingContact, setEditingContact] = useState(null);
  const scrollBodyRef = useRef(null);
  const [securitySnaps, setSecuritySnaps] = useState({});

  const DATE_SORT_COLS = ["created_date", "invoice_date", "due_date"];
  const makeSort = (setSort) => (col) => setSort(s => ({
    col,
    dir: s.col === col && s.dir === "asc" ? "desc" : (s.col === col ? "asc" : (DATE_SORT_COLS.includes(col) ? "desc" : "asc"))
  }));
  const sortTickets = makeSort(setTicketSort);
  const sortInvoices = makeSort(setInvoiceSort);
  const sortAssets = makeSort(setAssetSort);

  const SortIcon = ({ col, state }) => {
    if (state.col !== col) return <ChevronUp className="h-3 w-3 opacity-20 inline ml-0.5" />;
    return state.dir === "asc" ? <ChevronUp className="h-3 w-3 inline ml-0.5" /> : <ChevronDown className="h-3 w-3 inline ml-0.5" />;
  };

  const sortedData = (data, { col, dir }, getter) => [...data].sort((a, b) => {
    const av = getter(a, col) ?? "";
    const bv = getter(b, col) ?? "";
    const cmp = typeof av === "number" && typeof bv === "number"
      ? av - bv
      : String(av).localeCompare(String(bv), undefined, { numeric: true });
    return dir === "asc" ? cmp : -cmp;
  });

  const sortedTickets = sortedData(tickets, ticketSort, (t, col) => ({
    ticket_number: t.ticket_number || "",
    title: t.title || "",
    status: t.status || "",
    priority: { Critical: 4, High: 3, Normal: 2, Low: 1 }[t.priority] ?? 0,
    created_date: t.created_date || "",
  }[col]));

  const sortedInvoices = sortedData(invoices, invoiceSort, (inv, col) => ({
    invoice_number: inv.invoice_number || "",
    invoice_date: inv.invoice_date || "",
    status: inv.status || "",
    total: inv.total || 0,
    amount_paid: inv.amount_paid || 0,
    due_date: inv.due_date || "",
  }[col]));

  const sortedAssets = sortedData(assets, assetSort, (a, col) => ({
    name: a.name || "",
    asset_type: a.asset_type || "",
    manufacturer: [a.manufacturer, a.model].filter(Boolean).join(" "),
    serial_number: a.serial_number || "",
    status: a.status || "",
    warranty_expiry: a.warranty_expiry || "",
    os: a.os || "",
    created_date: a.created_date || "",
  }[col]));
  const [clientServices, setClientServices] = useState(null);
  const [sectionOrder, setSectionOrder] = useState(() => {
    const all = ["client_sales", "client_reminders", "client_contacts", "client_comms", "client_appointments", "client_tickets", "client_invoices", "client_quotes", "client_services", "client_security", "client_assets", "client_vault", "client_recurring", "client_contracts", "client_marketing", "client_documents", "client_details"];
    if (sectionPrefs?.order) {
      const missing = all.filter(s => !sectionPrefs.order.includes(s));
      const merged = [...sectionPrefs.order, ...missing].filter(s => s !== "client_details");
      return ["client_details", ...merged];
    }
    return ["client_details", ...all.filter(s => s !== "client_details")];
  });

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
    // Delay client list fetch so it doesn't compete with critical data loads
    const t = setTimeout(() => {
      base44.entities.Client.list('company_name', 5000).then(setClientList).catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, []);

  const ALL_SECTIONS = ["client_sales", "client_reminders", "client_contacts", "client_comms", "client_appointments", "client_tickets", "client_invoices", "client_quotes", "client_services", "client_security", "client_assets", "client_vault", "client_recurring", "client_contracts", "client_marketing", "client_documents", "client_details"];

  useEffect(() => {
    if (sectionPrefs?.order) {
      const newSections = ALL_SECTIONS.filter(s => !sectionPrefs.order.includes(s) && s !== "client_details");
      const validSaved = sectionPrefs.order.filter(s => ALL_SECTIONS.includes(s) && s !== "client_details");
      const merged = ["client_details", ...newSections, ...validSaved];
      if (JSON.stringify(merged) !== JSON.stringify(sectionOrder)) {
        setSectionOrder(merged);
      }
    }
  }, [sectionPrefs?.order]);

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
      savePrefs({ order: newOrder });
    }
  };

  useEffect(() => {
    if (id) {
      base44.entities.Client.get(id).then(c => {
        setClient(c);
        setEditForm({ ...c });
        setLoading(false);
      }).catch(() => {
        setLoading(false);
      });
    }
  }, [id]);

  useEffect(() => {
    if (!client?.id) return;
    const cid = client.id;
    const delay = (ms) => new Promise(r => setTimeout(r, ms));

    const loadData = async () => {
      // Sequential calls with retry on rate limit — 600ms gap + exponential backoff
      const fetchSeq = async (fn, attempt = 1) => {
        await delay(600);
        try {
          return await fn();
        } catch (err) {
          if (String(err?.message || err).includes("Rate limit") && attempt < 4) {
            await delay(1000 * attempt);
            return fetchSeq(fn, attempt + 1);
          }
          throw err;
        }
      };

      const contactsData = await fetchSeq(() => base44.entities.ClientContact.filter({ client_id: cid }, "-created_date"));
      setContacts(contactsData);

      const ticketsData = await fetchSeq(() => base44.entities.Ticket.filter({ client_id: cid }, "-created_date", 50));
      setTickets(ticketsData);

      const invs = await fetchSeq(() => base44.entities.Invoice.filter({ client_id: cid }, "-invoice_date", 50));
      setInvoices(invs);
      const OPEN = ["New", "Sent", "Overdue", "Partial", "Draft"];
      const outstanding = invs.filter(i => OPEN.includes(i.status) && i.status !== "Cancelled")
        .reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0);
      setClientFinancials(f => ({ ...f, outstanding: Math.round(outstanding * 100) / 100 }));

      const assetsData = await fetchSeq(() => base44.entities.Asset.filter({ client_id: cid }, "-created_date", 200));
      setAssets(assetsData);

      const schedulesData = await fetchSeq(() => base44.entities.RecurringSchedule.filter({ client_id: cid }, "-created_date"));
      setRecurringSchedules(schedulesData);

      const contractsData = await fetchSeq(() => base44.entities.Contract.filter({ client_id: cid }, "-created_date"));
      setContracts(contractsData);

      const quotesData = await fetchSeq(() => base44.entities.Quote.filter({ client_id: cid }, "-quote_date", 50));
      setQuotes(quotesData);

      const creditsData = await fetchSeq(() => base44.entities.ClientCredit.filter({ client_id: cid, status: { $in: ["Available", "Partially Used"] } }));
      const credit = creditsData.reduce((s, c) => s + (c.amount - (c.amount_used || 0)), 0);
      setClientFinancials(f => ({ ...f, credit: Math.round(credit * 100) / 100 }));

      // Appointments last — non-critical, fire and forget
      base44.entities.Appointment.filter({ client_id: cid }, "-start_time", 50).then(r => setAppointments(byEarliest(r))).catch(() => {});
    };

    loadData();
  }, [client?.id]);

  const loadSecurity = () => {
    if (!client?.id) return;
    base44.entities.SecuritySnapshot.filter({ client_id: client.id, period: "current" })
      .then(rows => setSecuritySnaps(Object.fromEntries(rows.map(r => [r.source, r]))))
      .catch(() => {});
  };
  useEffect(loadSecurity, [client?.id]);
  // Always shown: "Deploy agents" (first installs, and moving PCs from ClickIT's NetLock) lives here,
  // and is most needed by clients that have no ThreatDown site or security data yet.
  const hasSecurity = !!client;
  // Vault: same roles that can read SecureCredential (asset passwords) — see SecureCredential.jsonc rls.
  const canSeeVault = ["admin", "manager", "technician"].includes(user?.role);
  const [vaultCount, setVaultCount] = useState(null);
  const visibleSections = ALL_SECTIONS.filter(s => (s !== "client_security" || hasSecurity) && (s !== "client_vault" || canSeeVault) && (s !== "client_sales" || hasSalesInfo(client)));

  // Opened from Security Posture: /clients/:id#security scrolls to the Security section.
  useEffect(() => {
    if (!hasSecurity || window.location.hash !== "#security") return;
    const t = setTimeout(() => {
      window.dispatchEvent(new CustomEvent("openSection", { detail: { sectionId: "client_security" } }));
      document.getElementById("section-client_security")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 300);
    return () => clearTimeout(t);
  }, [hasSecurity]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Derive engagement status from most recent ticket or invoice date
  const getEngagementStatus = () => {
    const dates = [
      ...tickets.map(t => t.custom_fields?.created_date_override || t.custom_fields?.syncro_created_at || t.created_date),
      ...invoices.map(i => i.invoice_date || i.created_date),
    ].filter(Boolean).map(d => new Date(d));

    if (dates.length === 0) return null;
    const latest = new Date(Math.max(...dates));
    const now = new Date();
    const diffDays = (now - latest) / (1000 * 60 * 60 * 24);

    if (diffDays > 730) return { label: "Dormant", color: "bg-gray-100 text-gray-600 border border-gray-300", title: `Last contact: ${latest.toLocaleDateString('en-GB')} (${Math.round(diffDays / 365 * 10) / 10} years ago)` };
    if (diffDays > 180) return { label: "Alive", color: "bg-yellow-100 text-yellow-700 border border-yellow-300", title: `Last contact: ${latest.toLocaleDateString('en-GB')} (${Math.round(diffDays)} days ago)` };
    return { label: "Active", color: "bg-green-100 text-green-700 border border-green-300", title: `Last contact: ${latest.toLocaleDateString('en-GB')} (${Math.round(diffDays)} days ago)` };
  };

  if (!client) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-center">
          <p className="text-lg font-medium text-foreground">Client not found</p>
          <Button variant="outline" className="mt-4" onClick={() => navigate("/clients")}>Back to Clients</Button>
        </div>
      </div>
    );
  }

  const handleSave = (updated, opts) => {
    if (updated) setClient(prev => ({ ...prev, ...updated }));
    else base44.entities.Client.get(id).then(setClient);
    if (opts?.andClose !== false) setEditing(false);
  };

  const handleCancel = () => {
    setEditing(false);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden bg-background">
      {/* Header */}
      <div className={`flex-shrink-0 border-b border-border bg-card ${compact ? "px-2 py-1.5 space-y-1" : "px-5 py-3 space-y-2"}`}>
        {/* Row 1: Back, Minimize buttons + Status badges */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-shrink-0">
            <Button variant="ghost" size="sm" onClick={() => navigate("/clients")} className="h-8 w-8 p-0">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              title="Minimise to taskbar"
              className="h-8 w-8 p-0"
              onClick={() => { const winId = recordWindowStore.open("Client", client); recordWindowStore.minimize(winId); navigate("/clients"); }}
            >
              <Minus className="h-4 w-4" />
            </Button>
          </div>
          <StatusBadge status={client.status} />
          {(() => { const eng = getEngagementStatus(); return eng ? (
            <span className={`text-xs px-2 py-0.5 rounded-full flex-shrink-0 ${eng.color}`} title={eng.title}>{eng.label}</span>
          ) : null; })()}
          {client.archived && (
            <span className="text-xs px-2 py-0.5 rounded bg-orange-100 text-orange-700 flex-shrink-0">Archived</span>
          )}
          <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground flex-shrink-0">{client.client_type}</span>
          {!isProspect(client) && customerSinceDate(client) && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 flex-shrink-0"
              title={`Customer since ${customerSinceDate(client).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}${client.customer_since_source && client.customer_since_source !== "entered" ? ` (${client.customer_since_source === "date added to the PSA" ? "the date they were added" : client.customer_since_source === "won from prospect" ? "the day they were won" : `worked out from their ${client.customer_since_source}`}; change it under Edit)` : ""}`}>
              Customer {customerFor(client)}
            </span>
          )}
          {clientFinancials.credit > 0 && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-700 border border-green-200 flex-shrink-0">
              £{clientFinancials.credit.toFixed(2)} credit
            </span>
          )}
          {clientFinancials.outstanding > 0 && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200 flex-shrink-0">
              £{clientFinancials.outstanding.toFixed(2)} outstanding
            </span>
          )}
        </div>

        {/* Row 2: Company name (full width) */}
        <h1 className={`${compact ? "text-base" : "text-lg"} font-bold text-foreground`}>{client.company_name}</h1>

        {/* Row 3: Action buttons */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {compact && (
            <Button size="sm" variant={moreOpen ? "default" : "outline"} className="h-7 w-7 p-0 flex-shrink-0" onClick={() => setMoreOpen(o => !o)} title="More actions">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          )}
          {(!compact || moreOpen) && <Button variant="outline" onClick={() => setShowStatementModal(true)} className="h-7 text-xs">
            <Download className="h-3 w-3 mr-1" /> Statement
          </Button>}
          <Button variant="outline" onClick={() => setShowTakePayment(true)} className="border-green-600 text-green-700 hover:bg-green-50 h-7 text-xs">
            <CreditCard className="h-3 w-3 mr-1" /> Payment
          </Button>
          <Button variant="outline" onClick={() => setEditing(true)} className="h-7 text-xs"><Pencil className="h-3 w-3 mr-1" /> Edit</Button>
          <Button variant="ghost" size="sm" onClick={() => navigate("/clients")} className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground" title="Close">
            <X className="h-4 w-4" />
          </Button>
          {clientList.length > 0 && (!compact || moreOpen) && (() => {
            const currentIdx = clientList.findIndex(c => c.id === id);
            const prevClient = currentIdx > 0 ? clientList[currentIdx - 1] : null;
            const nextClient = currentIdx < clientList.length - 1 ? clientList[currentIdx + 1] : null;
            return (
              <div className="flex items-center border border-border rounded-md overflow-hidden ml-auto">
                <Button size="sm" variant="ghost" disabled={!prevClient} onClick={() => navigate(`/clients/${prevClient.id}`)} className="h-7 px-1.5 rounded-none border-r border-border" title={prevClient?.company_name}>
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span className="text-xs text-muted-foreground px-2">{currentIdx + 1}/{clientList.length}</span>
                <Button size="sm" variant="ghost" disabled={!nextClient} onClick={() => navigate(`/clients/${nextClient.id}`)} className="h-7 px-1.5 rounded-none border-l border-border" title={nextClient?.company_name}>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Statement Modal */}
      {showStatementModal && (
        <StatementActionModal client={client} onClose={() => setShowStatementModal(false)} />
      )}

      {/* Take Payment Modal */}
      {showTakePayment && (
        <TakePaymentModal
          client={client}
          onClose={() => setShowTakePayment(false)}
          onSave={() => {
            setShowTakePayment(false);
            base44.entities.Invoice.filter({ client_id: client.id }, "-invoice_date", 50).then(invs => {
              setInvoices(invs);
              const OPEN = ["New", "Sent", "Overdue", "Partial", "Draft"];
              const outstanding = invs.filter(i => OPEN.includes(i.status) && i.status !== "Cancelled")
                .reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0);
              setClientFinancials(f => ({ ...f, outstanding: Math.round(outstanding * 100) / 100 }));
            });
            Promise.all([
              base44.entities.ClientCredit.filter({ client_id: client.id, status: "Available" }),
              base44.entities.ClientCredit.filter({ client_id: client.id, status: "Partially Used" }),
            ]).then(([av, pa]) => {
              const credit = [...av, ...pa].reduce((s, c) => s + (c.amount - (c.amount_used || 0)), 0);
              setClientFinancials(f => ({ ...f, credit: Math.round(credit * 100) / 100 }));
            });
          }}
        />
      )}

      {/* Contact Modal */}
      {showContactModal && (
        <ClientContactFormModal
          contact={editingContact}
          clientId={client.id}
          onClose={() => { setShowContactModal(false); setEditingContact(null); }}
          onSave={() => {
            setShowContactModal(false);
            setEditingContact(null);
            base44.entities.ClientContact.filter({ client_id: client.id }, "-created_date").then(setContacts);
          }}
        />
      )}

      {/* Asset Modal */}
      {showAssetModal && selectedAsset && (
        <AssetFormModal
          asset={selectedAsset}
          clients={[client]}
          products={[]}
          onClose={() => { setShowAssetModal(false); setSelectedAsset(null); }}
          onSave={() => {
            base44.entities.Asset.filter({ client_id: client.id }, "-created_date", 200).then(setAssets);
            setShowAssetModal(false);
            setSelectedAsset(null);
          }}
        />
      )}

      {/* Edit Modal */}
      {editing && (
        <ClientFormModal
          client={client}
          allClients={[]}
          initialContacts={contacts}
          onClose={handleCancel}
          onSave={handleSave}
        />
      )}

      {/* Content - Nav + Sections */}
      <div ref={scrollBodyRef} className="flex-1 overflow-y-auto flex">
        <div className={`sticky top-0 flex-shrink-0 ${compact ? "hidden" : ""}`}>
          <ClientSectionNav enabledSections={visibleSections} sectionOrder={sectionOrder} scrollContainerRef={scrollBodyRef} />
        </div>
        <div className="flex-1 min-w-0">
        {sectionOrder.map(sectionId => {
          const config = CLIENT_SECTION_CONFIG_MAP[sectionId];
          if (!config) return null;
          if (sectionId === "client_security" && !hasSecurity) return null;
          if (sectionId === "client_vault" && !canSeeVault) return null;
          if (sectionId === "client_sales" && !hasSalesInfo(client)) return null;
          const { icon: Icon, title, color, defaultOpen } = config;

          const clientReminders = client.custom_fields?.reminders || [];
          const pendingClientReminders = clientReminders.filter(r => !r.done);
          const overdueClientReminders = clientReminders.filter(r => !r.done && r.due && new Date(r.due) < new Date());

          const badge = sectionId === "client_reminders" ? (
            clientReminders.length === 0 ? "None" :
            overdueClientReminders.length > 0 ? `${overdueClientReminders.length} overdue` :
            pendingClientReminders.length > 0 ? `${pendingClientReminders.length} pending` :
            "All done"
          ) : sectionId === "client_appointments" ? `${appointments.length} appointment${appointments.length !== 1 ? "s" : ""}` :
            sectionId === "client_contacts" ? `${contacts.length} contact${contacts.length !== 1 ? "s" : ""}` :
            sectionId === "client_tickets" ? `${tickets.length} ticket${tickets.length !== 1 ? "s" : ""}` :
            sectionId === "client_invoices" ? (() => {
              const thisYear = new Date().getFullYear();
              const lastYear = thisYear - 1;
              const paidInvoices = invoices.filter(i => i.status !== 'Cancelled');
              const totalSpend = paidInvoices.reduce((s, i) => s + (i.total || 0), 0);
              const thisYearSpend = paidInvoices.filter(i => i.invoice_date?.startsWith(thisYear)).reduce((s, i) => s + (i.total || 0), 0);
              const lastYearSpend = paidInvoices.filter(i => i.invoice_date?.startsWith(lastYear)).reduce((s, i) => s + (i.total || 0), 0);
              return `${invoices.length} invoice${invoices.length !== 1 ? "s" : ""} · Total £${totalSpend.toFixed(2)} · ${thisYear} £${thisYearSpend.toFixed(2)} · ${lastYear} £${lastYearSpend.toFixed(2)}`;
            })() :
            sectionId === "client_services" ? (!clientServices ? "" : clientServices.length ? clientServices.map(s => s.plan_name).slice(0, 2).join(", ") + (clientServices.length > 2 ? ` +${clientServices.length - 2}` : "") : "None") :
            sectionId === "client_assets" ? `${assets.length} asset${assets.length !== 1 ? "s" : ""}` :
            sectionId === "client_vault" ? (vaultCount == null ? "" : `${vaultCount} password${vaultCount !== 1 ? "s" : ""}`) :
            sectionId === "client_recurring" ? `${recurringSchedules.length} schedule${recurringSchedules.length !== 1 ? "s" : ""}` :
            sectionId === "client_quotes" ? `${quotes.length} quote${quotes.length !== 1 ? "s" : ""}` :
            sectionId === "client_contracts" ? `${contracts.length} contract${contracts.length !== 1 ? "s" : ""}` :
            sectionId === "client_comms" ? "Communications log" :
            sectionId === "client_sales" ? [client.sales_stage || (isProspect(client) ? "Targeted" : ""), client.lead_score != null && client.lead_score !== "" ? `score ${client.lead_score}` : ""].filter(Boolean).join(" · ") :
            sectionId === "client_documents" ? "Reports and saved documents" :
            sectionId === "client_marketing" ? (client.marketing_email_opt_out ? "Unsubscribed" : (client.email_opt_in || client.newsletter_opt_in) ? "Opted in" : "") :
            sectionId === "client_security" ? (() => {
              const sc = securitySnaps.score?.metrics;
              if (!sc || sc.score == null) return sc?.not_enough_data ? "Not enough data" : "No score yet";
              return `Score ${sc.score} · ${sc.rating === "green" ? "Good" : sc.rating === "amber" ? "Needs attention" : "At risk"}`;
            })() :
            client.status;
          
          const badgeGreen = (sectionId === "client_reminders" && pendingClientReminders.length > 0 && overdueClientReminders.length === 0) ||
            (sectionId === "client_appointments" && appointments.some(a => a.status !== "Cancelled" && a.status !== "Completed")) ||
            (sectionId === "client_contacts" && contacts.length > 0) ||
            (sectionId === "client_tickets" && tickets.filter(t => !["Resolved", "Closed"].includes(t.status)).length > 0) ||
            (sectionId === "client_invoices" && invoices.filter(i => i.status === "Overdue" || (i.status !== "Paid" && i.status !== "Cancelled")).length > 0) ||
            (sectionId === "client_services" && clientServices?.length > 0 && clientServices.every(s => s.status === "active")) ||
            (sectionId === "client_assets" && assets.length > 0) ||
            (sectionId === "client_quotes" && quotes.some(q => q.status === "draft" || q.status === "sent" || q.status === "viewed")) ||
            (sectionId === "client_contracts" && contracts.some(c => c.status === "Active")) ||
            (sectionId === "client_security" && securitySnaps.score?.metrics?.rating === "green") ||
            (sectionId === "client_details" && client.status === "Active");

          return (
            <DraggableCollapsibleSection
              key={sectionId}
              sectionId={sectionId}
              preferenceKey="client_detail_sections"
              userId={user?.email}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              isDragging={draggedSection === sectionId}
              icon={Icon}
              title={title}
              color={color}
              defaultOpen={defaultOpen}
              badge={badge}
              badgeGreen={badgeGreen}
            >
              {sectionId === "client_services" && (
                <ManagedServicesPanel client={client} onServicesChange={setClientServices} />
              )}
              {sectionId === "client_security" && (
                <ClientSecurityPanel client={client} snaps={securitySnaps} isAdmin={user?.role === "admin"} onRefreshed={loadSecurity} />
              )}
              {sectionId === "client_reminders" && (
                <ClientReminders
                  client={client}
                  onClientUpdated={(updates) => setClient(prev => ({ ...prev, ...updates }))}
                />
              )}
              {sectionId === "client_appointments" && (
                <>
                  <div className="flex justify-end mb-3">
                    <Button variant="outline" size="sm" onClick={() => { setEditingAppointment(null); setShowAppointmentModal(true); }}>
                      <Plus className="h-4 w-4 mr-1" /> New Appointment
                    </Button>
                  </div>
                  {appointments.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">No appointments for this client.</p>
                  ) : (
                    <div className="bg-card border border-border rounded-xl overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-muted">
                          <tr className="border-b border-border">
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Title</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Type</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Date & Time</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Engineer</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Status</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {appointments.map(appt => {
                            const start = new Date(appt.start_time);
                            const end = new Date(appt.end_time);
                            const isPast = end < new Date();
                            const typeColors = {
                              "Residential Site": "bg-green-100 text-green-700",
                              "Business Site": "bg-blue-100 text-blue-700",
                              "Shop": "bg-orange-100 text-orange-700",
                              "Remote": "bg-purple-100 text-purple-700",
                              "Private": "bg-slate-200 text-slate-700",
                            };
                            const statusColors = {
                              "Scheduled": "bg-blue-100 text-blue-700",
                              "Confirmed": "bg-green-100 text-green-700",
                              "In Progress": "bg-orange-100 text-orange-700",
                              "Completed": "bg-slate-100 text-slate-600",
                              "Cancelled": "bg-red-100 text-red-700",
                            };
                            return (
                              <tr key={appt.id}
                                onDoubleClick={() => { if (appt.ticket_id) navigate(`/tickets/${appt.ticket_id}`); else { setEditingAppointment(appt); setShowAppointmentModal(true); } }}
                                title={appt.ticket_id ? "Double-click to open the ticket" : "Double-click to edit"}
                                className={`border-b border-border hover:bg-muted/50 cursor-pointer select-none ${isPast && appt.status !== "Completed" && appt.status !== "Cancelled" ? "opacity-60" : ""}`}>
                                <td className="px-4 py-3 font-medium text-foreground">{appt.title}</td>
                                <td className="px-4 py-3">
                                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${typeColors[appt.appointment_type] || "bg-muted text-muted-foreground"}`}>
                                    {appt.appointment_type}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-xs text-muted-foreground">
                                  <div>{start.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</div>
                                  <div className="text-muted-foreground/70">{start.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} – {end.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
                                </td>
                                <td className="px-4 py-3 text-xs text-muted-foreground">{appt.assigned_to || "—"}</td>
                                <td className="px-4 py-3">
                                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${statusColors[appt.status] || "bg-muted text-muted-foreground"}`}>
                                    {appt.status}
                                  </span>
                                </td>
                                <td className="px-4 py-3">
                                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => { setEditingAppointment(appt); setShowAppointmentModal(true); }}>
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {showAppointmentModal && (
                    <AppointmentModal
                      appointment={editingAppointment || { client_id: client.id }}
                      onClose={() => { setShowAppointmentModal(false); setEditingAppointment(null); }}
                      onSave={() => {
                        setShowAppointmentModal(false);
                        setEditingAppointment(null);
                        base44.entities.Appointment.filter({ client_id: client.id }, "-start_time", 50).then(r => setAppointments(byEarliest(r)));
                      }}
                    />
                  )}
                </>
              )}
              {sectionId === "client_sales" && (
                <ProspectSalesPanel client={client} onChanged={() => base44.entities.Client.filter({ id: client.id }).then(r => r[0] && setClient(r[0])).catch(() => {})} />
              )}
              {sectionId === "client_marketing" && (
                <ClientMarketingPanel client={client} onChanged={() => base44.entities.Client.filter({ id: client.id }).then(r => r[0] && setClient(r[0])).catch(() => {})} />
              )}
              {sectionId === "client_documents" && (
                <ClientDocumentsPanel clientId={client.id} />
              )}
              {sectionId === "client_comms" && (
                <ClientCommsLogTab clientId={client.id} client={client} />
              )}
              {sectionId === "client_contacts" && (
                <>
                  <div className="flex justify-end mb-3">
                    <Button variant="outline" size="sm" onClick={() => { setEditingContact(null); setShowContactModal(true); }}>
                      <Plus className="h-4 w-4 mr-1" /> Add Contact
                    </Button>
                  </div>
                  {contacts.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">No contacts added yet.</p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {contacts.map(contact => (
                        <div key={contact.id} className="bg-card border border-border rounded-xl p-4">
                          <div className="flex items-start justify-between mb-2">
                            <div className="w-10 h-10 rounded-full bg-blue-600/20 flex items-center justify-center">
                              <User className="h-5 w-5 text-blue-600" />
                            </div>
                            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setEditingContact(contact); setShowContactModal(true); }}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                          <h4 className="text-sm font-semibold text-foreground">{[contact.first_name, contact.last_name].filter(Boolean).join(" ")}</h4>
                          {contact.job_title && <p className="text-xs text-muted-foreground mt-0.5">{contact.job_title}</p>}
                          <div className="space-y-1 mt-2 text-sm">
                            {contact.email && (
                              <a href={`mailto:${contact.email}`} className="text-blue-600 hover:underline flex items-center gap-1">
                                <Mail className="h-3 w-3" />{contact.email}
                              </a>
                            )}
                            {contact.phone && (
                              <a href={`tel:${contact.phone}`} className="text-green-600 hover:underline flex items-center gap-1">
                                <Phone className="h-3 w-3" />{contact.phone}
                              </a>
                            )}
                            {contact.mobile && (
                              <a href={`tel:${contact.mobile}`} className="text-green-600 hover:underline flex items-center gap-1">
                                <Phone className="h-3 w-3" />{contact.mobile}
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
              {sectionId === "client_tickets" && (
                <>
                  <div className="flex justify-between items-center mb-3 gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      {selectedTicketIds.length > 0 && (
                        <>
                          <span className="text-xs text-muted-foreground">{selectedTicketIds.length} selected</span>
                          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => {
                            const sel = tickets.filter(t => selectedTicketIds.includes(t.id));
                            sel.forEach(t => { const wId = recordWindowStore.open("Ticket", t); recordWindowStore.minimize(wId); });
                            setSelectedTicketIds([]);
                          }}>
                            <ExternalLink className="h-3.5 w-3.5" /> Open in Taskbar
                          </Button>
                          <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setSelectedTicketIds([])}>Clear</button>
                        </>
                      )}
                    </div>
                    <Button variant="outline" size="sm" onClick={() => navigate(`/tickets/new?client_id=${id}`)}>
                      <Plus className="h-4 w-4 mr-1" /> New Ticket
                    </Button>
                  </div>
                  {tickets.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">No tickets found.</p>
                  ) : (
                    <div className="bg-card border border-border rounded-xl overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-muted">
                          <tr className="border-b border-border">
                            <th className="px-4 py-3 w-8">
                              <input type="checkbox" className="rounded"
                                checked={tickets.length > 0 && selectedTicketIds.length === tickets.length}
                                onChange={() => setSelectedTicketIds(s => s.length === tickets.length ? [] : tickets.map(t => t.id))} />
                            </th>
                            {[["ticket_number","Ticket #"],["title","Title"],["status","Status"],["priority","Priority"],["created_date","Created"]].map(([col,label]) => (
                              <th key={col} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => sortTickets(col)}>
                                {label}<SortIcon col={col} state={ticketSort} />
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {sortedTickets.map(ticket => (
                            <tr key={ticket.id} className="border-b border-border hover:bg-muted/50 cursor-pointer" onClick={() => navigate(`/tickets/${ticket.id}`)}>
                              <td className="px-4 py-3 w-8" onClick={e => { e.stopPropagation(); setSelectedTicketIds(s => s.includes(ticket.id) ? s.filter(x => x !== ticket.id) : [...s, ticket.id]); }}>
                                <input type="checkbox" className="rounded" checked={selectedTicketIds.includes(ticket.id)} onChange={() => {}} />
                              </td>
                              <td className="px-4 py-3 font-mono text-xs text-muted-foreground">#{ticket.ticket_number || ticket.id.slice(0, 6)}</td>
                              <td className="px-4 py-3 text-foreground">{ticket.title}</td>
                              <td className="px-4 py-3"><StatusBadge status={ticket.status} /></td>
                              <td className="px-4 py-3">
                                <span className={`text-xs px-2 py-0.5 rounded ${
                                  ticket.priority === "Critical" ? "bg-red-100 text-red-700" :
                                  ticket.priority === "High" ? "bg-orange-100 text-orange-700" :
                                  ticket.priority === "Low" ? "bg-slate-100 text-slate-700" :
                                  "bg-blue-100 text-blue-700"
                                }`}>{ticket.priority}</span>
                              </td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(ticket.custom_fields?.created_date_override || ticket.custom_fields?.syncro_created_at || ticket.created_date)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
              {sectionId === "client_invoices" && (
                <>
                  <div className="flex justify-end mb-3">
                    <Button variant="outline" size="sm" onClick={() => navigate(`/invoices/new?client_id=${id}`)}>
                      <Plus className="h-4 w-4 mr-1" /> New Invoice
                    </Button>
                  </div>
                  {invoices.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">No invoices found.</p>
                  ) : (
                    <div className="bg-card border border-border rounded-xl overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-muted">
                          <tr className="border-b border-border">
                            {[["invoice_number","Invoice #"],["invoice_date","Date"],["status","Status"],["total","Total"],["amount_paid","Paid"],["due_date","Due"]].map(([col,label]) => (
                              <th key={col} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => sortInvoices(col)}>
                                {label}<SortIcon col={col} state={invoiceSort} />
                              </th>
                            ))}
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Emailed</th>
                            <th className="px-2 py-3" />
                          </tr>
                          </thead>
                          <tbody>
                           {sortedInvoices.map(invoice => (
                            <tr key={invoice.id} className="border-b border-border hover:bg-muted/50 cursor-pointer" onClick={() => navigate(`/invoices/${invoice.id}`)}>
                              <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{invoice.invoice_number || "—"}</td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(invoice.invoice_date)}</td>
                              <td className="px-4 py-3"><StatusBadge status={invoice.status} /></td>
                              <td className="px-4 py-3 text-foreground">£{(invoice.total || 0).toFixed(2)}</td>
                              <td className="px-4 py-3 text-green-600">£{(invoice.amount_paid || 0).toFixed(2)}</td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(invoice.due_date)}</td>
                              <td className="px-4 py-3">
                                {invoice.emailed ? (
                                  <span className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 font-medium" title={invoice.emailed_at ? `Emailed on ${new Date(invoice.emailed_at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}` : "Emailed"}>
                                    <Mail className="h-3 w-3" /> Yes
                                  </span>
                                ) : (
                                  <span className="text-xs text-muted-foreground">—</span>
                                )}
                              </td>
                              <td className="px-2 py-1.5" onClick={e => e.stopPropagation()}>
                                <InvoiceRowActions inv={invoice} client={client} clients={client ? [client] : []}
                                  statuses={invoiceStatuses.map(s => s.name)}
                                  onPatch={patchInvoice} onReload={reloadInvoices} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
              {sectionId === "client_quotes" && (
                <>
                  <div className="flex justify-end mb-3">
                    <Button variant="outline" size="sm" onClick={() => navigate(`/new-quote?client_id=${id}`)}>
                      <Plus className="h-4 w-4 mr-1" /> New Quote
                    </Button>
                  </div>
                  {quotes.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">No quotes found for this client.</p>
                  ) : (
                    <div className="bg-card border border-border rounded-xl overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-muted">
                          <tr className="border-b border-border">
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Quote #</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Title</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Status</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Date</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Valid Until</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {quotes.map(q => (
                            <tr key={q.id} className="border-b border-border hover:bg-muted/50 cursor-pointer" onClick={() => navigate(`/quote/${q.id}`)}>
                              <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{q.quote_number || "—"}</td>
                              <td className="px-4 py-3 text-foreground">{q.title || "—"}</td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                                  q.status === "approved" ? "bg-green-100 text-green-700" :
                                  q.status === "sent" ? "bg-blue-100 text-blue-700" :
                                  q.status === "viewed" ? "bg-purple-100 text-purple-700" :
                                  q.status === "rejected" || q.status === "expired" ? "bg-red-100 text-red-700" :
                                  q.status === "fulfilled" ? "bg-teal-100 text-teal-700" :
                                  "bg-muted text-muted-foreground"
                                }`}>{q.status}</span>
                              </td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(q.quote_date)}</td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(q.valid_until)}</td>
                              <td className="px-4 py-3 text-foreground">£{(q.total || 0).toFixed(2)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
              {sectionId === "client_vault" && canSeeVault && (
                <ClientVaultPanel clientId={client.id} contacts={contacts} assets={assets} user={user} onCountChange={setVaultCount} />
              )}
              {sectionId === "client_assets" && (
                <>
                  <div className="flex justify-end gap-2 mb-3">
                    <Button variant="outline" size="sm" onClick={() => navigate(`/assets?client_id=${id}`)}>
                      <ExternalLink className="h-4 w-4 mr-1" /> View All Assets
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => { setSelectedAsset({ client_id: client.id, name: "", asset_type: "Desktop", status: "Active" }); setShowAssetModal(true); }}>
                      <Plus className="h-4 w-4 mr-1" /> Add Asset
                    </Button>
                  </div>
                  {assets.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">No assets found for this client.</p>
                  ) : (
                    <div className="bg-card border border-border rounded-xl overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-muted">
                          <tr className="border-b border-border">
                            {[["name","Name"],["asset_type","Type"],["manufacturer","Manufacturer / Model"],["serial_number","Serial #"],["status","Status"],["warranty_expiry","Warranty Expiry"],["os","OS"]].map(([col,label]) => (
                              <th key={col} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => sortAssets(col)}>
                                {label}<SortIcon col={col} state={assetSort} />
                              </th>
                            ))}
                          </tr>
                          </thead>
                          <tbody>
                           {sortedAssets.map(asset => (
                            <tr key={asset.id} className="border-b border-border hover:bg-muted/50 cursor-pointer" onClick={() => { setSelectedAsset(asset); setShowAssetModal(true); }}>
                              <td className="px-4 py-3 font-medium text-foreground">{asset.name}</td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">{asset.asset_type || "—"}</td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">
                                {[asset.manufacturer, asset.model].filter(Boolean).join(" / ") || "—"}
                              </td>
                              <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{asset.serial_number || "—"}</td>
                              <td className="px-4 py-3"><StatusBadge status={asset.status} /></td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(asset.warranty_expiry)}</td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">{asset.os || "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
              {sectionId === "client_recurring" && (
                <>
                  <div className="flex justify-end mb-3">
                    <Button variant="outline" size="sm" onClick={() => { setEditingSchedule(null); setShowRecurringModal(true); }}>
                      <Plus className="h-4 w-4 mr-1" /> New Schedule
                    </Button>
                  </div>
                  {recurringSchedules.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">No recurring schedules for this client.</p>
                  ) : (
                    <div className="bg-card border border-border rounded-xl overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-muted">
                          <tr className="border-b border-border">
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Name</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Type</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Frequency</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Next Run</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Status</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {recurringSchedules.map(s => (
                            <tr key={s.id} className="border-b border-border hover:bg-muted/50">
                              <td className="px-4 py-3 font-medium text-foreground">{s.name}</td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-0.5 rounded text-xs font-medium ${s.reference_entity_type === 'Invoice' ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'}`}>
                                  {s.reference_entity_type || "Invoice"}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-muted-foreground text-xs">
                                {s.interval > 1 ? `Every ${s.interval} ` : ""}{s.frequency}
                              </td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">{s.next_run_date || "—"}</td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-0.5 rounded text-xs font-medium ${s.is_active ? 'bg-green-100 text-green-700' : 'bg-muted text-muted-foreground'}`}>
                                  {s.is_active ? "Active" : "Paused"}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-1">
                                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => { setEditingSchedule(s); setShowRecurringModal(true); }}>Edit</Button>
                                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={async () => {
                                    await base44.entities.RecurringSchedule.update(s.id, { is_active: !s.is_active });
                                    base44.entities.RecurringSchedule.filter({ client_id: client.id }, "-created_date").then(setRecurringSchedules);
                                  }}>
                                    {s.is_active ? <ToggleRight className="h-4 w-4 text-green-500" /> : <ToggleLeft className="h-4 w-4 text-muted-foreground" />}
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {showRecurringModal && (
                    <RecurringScheduleFormModal
                      schedule={editingSchedule ? editingSchedule : { client_id: client.id }}
                      onClose={() => setShowRecurringModal(false)}
                      onSave={() => {
                        setShowRecurringModal(false);
                        base44.entities.RecurringSchedule.filter({ client_id: client.id }, "-created_date").then(setRecurringSchedules);
                      }}
                    />
                  )}
                </>
              )}
              {sectionId === "client_contracts" && (
                <>
                  <div className="flex justify-end mb-3">
                    <Button variant="outline" size="sm" onClick={() => navigate(`/contracts`)}>
                      <ExternalLink className="h-4 w-4 mr-1" /> Manage Contracts
                    </Button>
                  </div>
                  {contracts.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">No contracts found for this client.</p>
                  ) : (
                    <div className="bg-card border border-border rounded-xl overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-muted">
                          <tr className="border-b border-border">
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Contract #</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Title</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Status</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Billing</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Value</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Start</th>
                            <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">End</th>
                          </tr>
                        </thead>
                        <tbody>
                          {contracts.map(c => (
                            <tr key={c.id} className="border-b border-border hover:bg-muted/50">
                              <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{c.contract_number || "—"}</td>
                              <td className="px-4 py-3 font-medium text-foreground">{c.title}</td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                                  c.status === "Active" ? "bg-green-100 text-green-700" :
                                  c.status === "Expired" || c.status === "Cancelled" ? "bg-red-100 text-red-700" :
                                  c.status === "Pending Renewal" ? "bg-amber-100 text-amber-700" :
                                  "bg-muted text-muted-foreground"
                                }`}>{c.status}</span>
                              </td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">{c.billing_period || "—"}</td>
                              <td className="px-4 py-3 text-foreground">£{(c.value || 0).toFixed(2)}</td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(c.start_date)}</td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(c.end_date)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
              {sectionId === "client_details" && (
                <DetailCardGrid
                  className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
                  layout={cardLayout}
                  onLayout={saveCardLayout}
                  forceOpen={editing}
                  cards={[
                    { id: "business", render: (p) => (
                      <DetailCard icon={Building} title="Business Information" {...p}>
              <div className="space-y-2 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Business Name</p>
                  {editing ? (
                    <Input value={editForm.company_name || ""} onChange={e => setEditForm(f => ({ ...f, company_name: e.target.value }))} className="h-8" />
                  ) : (
                    <p className="text-foreground">{client.company_name || "—"}</p>
                  )}
                </div>
                {client.first_name || client.last_name ? (
                  <div>
                    <p className="text-xs text-muted-foreground">Contact Name</p>
                    <p className="text-foreground">{[client.first_name, client.last_name].filter(Boolean).join(" ")}</p>
                  </div>
                ) : null}
                {contacts.length > 0 && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Primary Contact</p>
                    {(() => {
                      const primary = contacts.find(c => c.is_primary) || contacts[0];
                      return (
                        <div className="flex items-center gap-1.5 text-sm text-foreground">
                          <User className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                          <span>{[primary.first_name, primary.last_name].filter(Boolean).join(" ")}</span>
                          {primary.job_title && <span className="text-xs text-muted-foreground">· {primary.job_title}</span>}
                        </div>
                      );
                    })()}
                  </div>
                )}
                <div>
                  <p className="text-xs text-muted-foreground">Client Type</p>
                  {editing ? (
                    <>
                    <select value={editForm.client_type} onChange={e => setEditForm(f => ({ ...f, client_type: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2 py-1.5 h-8">
                      {["Managed Services", "Break/Fix", "Retail", "Internal", "Prospect"].map(v => <option key={v}>{v}</option>)}
                    </select>
                    {editForm.client_type === "Managed Services" && client.client_type !== "Managed Services" && <p className="text-xs text-muted-foreground mt-1">Turns on the daily service status email (included).</p>}
                    </>
                  ) : (
                    <p className="text-foreground">{client.client_type}</p>
                  )}
                </div>
              </div>
                      </DetailCard>
                    ) },
                    { id: "balance", render: (p) => (
                      <DetailCard icon={CreditCard} title="Account Balance" {...p}>
              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">Outstanding</p>
                  <p className={`font-semibold ${clientFinancials.outstanding > 0 ? "text-red-600" : "text-green-600"}`}>
                    £{clientFinancials.outstanding.toFixed(2)}
                  </p>
                </div>
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">Account Credit</p>
                  <p className={`font-semibold ${clientFinancials.credit > 0 ? "text-green-600" : "text-muted-foreground"}`}>
                    £{clientFinancials.credit.toFixed(2)}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-border">
                  <p className="text-xs text-muted-foreground">Net Balance</p>
                  <p className={`font-bold ${clientFinancials.outstanding - clientFinancials.credit > 0 ? "text-red-600" : "text-green-600"}`}>
                    £{(clientFinancials.outstanding - clientFinancials.credit).toFixed(2)}
                  </p>
                </div>
              </div>
                      </DetailCard>
                    ) },
                    { id: "contact", render: (p) => (
                      <DetailCard icon={Mail} title="Contact Details" {...p}>
              <div className="space-y-2 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Email</p>
                  {editing ? (
                    <EmailDomainInput value={editForm.email || ""} onChange={v => setEditForm(f => ({ ...f, email: v }))} />
                  ) : (
                    client.email ? <a href={`mailto:${client.email}`} className="text-blue-600 hover:underline">{client.email}</a> : "—"
                  )}
                  {!editing && client.email_bounced && (!client.email_bounced_address || client.email_bounced_address === String(client.email || "").trim().toLowerCase()) && (
                    <p className="text-xs text-red-600 mt-1">
                      Bounced{client.email_bounced_at ? ` ${formatDate(client.email_bounced_at)}` : ""}{client.email_bounce_reason ? `: ${client.email_bounce_reason}` : ""}. Emails to this address are skipped. Change the address, or{" "}
                      <button className="underline" onClick={async () => { await base44.functions.invoke("emailSuppression", { action: "clear", client_id: client.id }); setClient(c => ({ ...c, email_bounced: false })); }}>clear the bounce</button>.
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Business Phone</p>
                  {editing ? (
                    <Input value={editForm.phone || ""} onChange={e => setEditForm(f => ({ ...f, phone: e.target.value }))} className="h-8" />
                  ) : (
                    client.phone ? <a href={`tel:${client.phone}`} className="text-green-600 hover:underline">{client.phone}</a> : "—"
                  )}
                </div>
                <div>
                   <p className="text-xs text-muted-foreground">Mobile</p>
                   {client.mobile
                     ? <a href={`tel:${client.mobile}`} className="text-green-600 hover:underline">{client.mobile}</a>
                     : <span className="text-muted-foreground">—</span>
                   }
                 </div>
                {client.website && (
                  <div>
                    <p className="text-xs text-muted-foreground">Website</p>
                    {editing ? (
                      <Input value={editForm.website || ""} onChange={e => setEditForm(f => ({ ...f, website: e.target.value }))} className="h-8" />
                    ) : (
                      <a href={client.website} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">{client.website}</a>
                    )}
                  </div>
                )}
              </div>
                      </DetailCard>
                    ) },
                    { id: "address", render: (p) => (
                      <DetailCard icon={MapPin} title="Address" {...p}>
              <div className="space-y-2 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Address Line 1</p>
                  {editing ? (
                    <Input value={editForm.address_line1 || ""} onChange={e => setEditForm(f => ({ ...f, address_line1: e.target.value }))} className="h-8" />
                  ) : (
                    <p className="text-foreground">{client.address_line1 || "—"}</p>
                  )}
                </div>
                {client.address_line2 && (
                  <div>
                    <p className="text-xs text-muted-foreground">Address Line 2</p>
                    {editing ? (
                      <Input value={editForm.address_line2 || ""} onChange={e => setEditForm(f => ({ ...f, address_line2: e.target.value }))} className="h-8" />
                    ) : (
                      <p className="text-foreground">{client.address_line2}</p>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-xs text-muted-foreground">City</p>
                    {editing ? (
                      <Input value={editForm.city || ""} onChange={e => setEditForm(f => ({ ...f, city: e.target.value }))} className="h-8" />
                    ) : (
                      <p className="text-foreground">{client.city || "—"}</p>
                    )}
                  </div>
                  <div>
                   <p className="text-xs text-muted-foreground">Postcode</p>
                   {editing ? (
                     <Input value={editForm.postcode || ""} onChange={e => setEditForm(f => ({ ...f, postcode: e.target.value }))} className="h-8" />
                   ) : client.postcode ? (
                     <p
                       className="text-foreground cursor-pointer underline decoration-dotted hover:text-blue-500"
                       title="Double-click to open in Google Maps"
                       onDoubleClick={() => window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(client.postcode)}`, "_blank")}
                     >{client.postcode}</p>
                   ) : (
                     <p className="text-foreground">—</p>
                   )}
                  </div>
                </div>
                {!editing && client.what3words && (
                  <div>
                    <p className="text-xs text-muted-foreground">what3words</p>
                    <p className="text-foreground"><What3WordsLink client={client} /></p>
                  </div>
                )}
                {client.county && (
                  <div>
                    <p className="text-xs text-muted-foreground">County</p>
                    {editing ? (
                      <Input value={editForm.county || ""} onChange={e => setEditForm(f => ({ ...f, county: e.target.value }))} className="h-8" />
                    ) : (
                      <p className="text-foreground">{client.county}</p>
                    )}
                  </div>
                )}
              </div>
                      </DetailCard>
                    ) },
                    { id: "financial", render: (p) => (
                      <DetailCard icon={CreditCard} title="Financial Information" {...p}>
              <div className="space-y-2 text-sm">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-xs text-muted-foreground">VAT Number</p>
                    {editing ? (
                      <Input value={editForm.vat_number || ""} onChange={e => setEditForm(f => ({ ...f, vat_number: e.target.value }))} className="h-8" />
                    ) : (
                      <p className="text-foreground">{client.vat_number || "—"}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Company Number</p>
                    {editing ? (
                      <Input value={editForm.company_number || ""} onChange={e => setEditForm(f => ({ ...f, company_number: e.target.value }))} className="h-8" />
                    ) : (
                      <p className="text-foreground">{client.company_number || "—"}</p>
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Account Number</p>
                  {editing ? (
                    <Input value={editForm.account_number || ""} onChange={e => setEditForm(f => ({ ...f, account_number: e.target.value }))} className="h-8" />
                  ) : (
                    <p className="text-foreground font-mono">{client.account_number || "—"}</p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Payment Terms</p>
                    {editing ? (
                      <select value={editForm.payment_terms} onChange={e => setEditForm(f => ({ ...f, payment_terms: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2 py-1.5 h-8">
                        {["Immediate", "7 Days", "14 Days", "30 Days", "60 Days"].map(v => <option key={v}>{v}</option>)}
                      </select>
                    ) : (
                      <p className="text-foreground">{client.payment_terms || "—"}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Tax Rate %</p>
                    {editing ? (
                      <Input type="number" value={editForm.tax_rate ?? ""} onChange={e => setEditForm(f => ({ ...f, tax_rate: e.target.value }))} className="h-8" />
                    ) : (
                      <p className="text-foreground">{client.tax_rate || "—"}</p>
                    )}
                  </div>
                </div>
                {client.credit_limit && (
                  <div>
                    <p className="text-xs text-muted-foreground">Credit Limit</p>
                    {editing ? (
                      <Input type="number" value={editForm.credit_limit ?? ""} onChange={e => setEditForm(f => ({ ...f, credit_limit: e.target.value }))} className="h-8" />
                    ) : (
                      <p className="text-foreground">£{client.credit_limit.toFixed(2)}</p>
                    )}
                  </div>
                )}
              </div>
                      </DetailCard>
                    ) },
                    { id: "status_email", render: (p) => <ClientStatusEmailCard client={client} canEdit={["admin", "manager"].includes(user?.role)} {...p} /> },
                    { id: "banking", render: (p) => (
                      <ClientBankingCard client={client} onClientUpdated={(updates) => setClient(prev => ({ ...prev, ...updates }))} {...p} />
                    ) },
                    { id: "payouts", render: (p) => <ConsignmentPayoutsCard client={client} {...p} /> },
                    { id: "accounts_contact", render: (p) => (
                      <AccountsContactCard
                        client={client}
                        contacts={contacts}
                        onContactsChanged={() => base44.entities.ClientContact.filter({ client_id: client.id }, "-created_date").then(setContacts)}
                        onClientUpdated={(updates) => setClient(prev => ({ ...prev, ...updates }))}
                        {...p}
                      />
                    ) },
                    { id: "notes", wide: true, render: (p) => (
                      <DetailCard icon={MessageSquare} title="Notes" {...p}>
              {editing ? (
                <div className="space-y-3">
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Internal Notes</label>
                    <textarea value={editForm.notes || ""} onChange={e => setEditForm(f => ({ ...f, notes: e.target.value }))} rows={3} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Custom Notes</label>
                    <textarea value={editForm.custom_notes || ""} onChange={e => setEditForm(f => ({ ...f, custom_notes: e.target.value }))} rows={3} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {client.notes ? (
                    <div>
                      <p className="text-xs text-muted-foreground mb-1">Internal Notes</p>
                      <p className="text-sm text-foreground whitespace-pre-wrap">{client.notes}</p>
                    </div>
                  ) : null}
                  {client.custom_notes ? (
                    <div>
                      <p className="text-xs text-muted-foreground mb-1">Custom Notes</p>
                      <p className="text-sm text-foreground whitespace-pre-wrap">{client.custom_notes}</p>
                    </div>
                  ) : null}
                  {!client.notes && !client.custom_notes && <p className="text-sm text-muted-foreground">No notes added.</p>}
                </div>
              )}
                      </DetailCard>
                    ) },
                  ]}
                />
              )}
            </DraggableCollapsibleSection>
          );
        })}
        </div>
      </div>
    </div>
  );
}
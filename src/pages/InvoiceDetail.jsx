import { useState, useEffect, useRef, useCallback } from "react";
import { showsVat } from "@/lib/vat";
import { useParams, useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { companyFor, companyKey, DEFAULT_CUTOVER } from "@/lib/company";
import ClickitRecordBadge from "@/components/clickit/ClickitRecordBadge";
import { useSystemStatuses } from "@/hooks/useSystemStatuses";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { recordWindowStore } from "@/lib/recordWindowStore";
import DraggableCollapsibleSection from "@/components/shared/DraggableCollapsibleSection";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import {
  ArrowLeft, Save, Loader2, Minus, FileText, CreditCard, Mail, Download,
  RefreshCw, Ticket, CheckCircle, AlertCircle, User, Phone, MapPin, ScrollText, PauseCircle, Link2, X, Printer, Copy, ChevronLeft, ChevronRight
} from "lucide-react";
import { MoreHorizontal, Building2 as ClientIcon } from "lucide-react";
import { useCompactScreen } from "@/hooks/useCompactScreen";
import TagInput from "@/components/shared/TagInput";
import { formatDate } from "@/lib/utils";
import { printInvoiceReceipt } from "@/utils/invoiceReceiptPrint";
import InvoiceFormModal from "@/components/invoices/InvoiceFormModal";
import InvoicePasswordModal from "@/components/invoices/InvoicePasswordModal";
import RecordPaymentModal from "@/components/invoices/RecordPaymentModal";
import CardPaymentModal from "@/components/payments/CardPaymentModal";
import ManagePaymentsModal from "@/components/invoices/ManagePaymentsModal";
import RecurringScheduleFormModal from "@/components/recurring/RecurringScheduleFormModal";
import InvoiceEmailModal from "@/components/invoices/InvoiceEmailModal";
import { generateInvoicePDF } from "@/utils/invoicePdf";
import { itemPrice, itemQty, fmtQty, itemDiscountPct, discountedLineTotal, invoiceDiscount } from "@/utils/invoiceItem";
import { logOutboundCall } from "@/lib/logOutboundCall";

const STATUS_COLORS = {
  Draft: "bg-slate-500/15 text-slate-600 border-slate-500/30",
  Sent: "bg-blue-500/15 text-blue-600 border-blue-500/30",
  Paid: "bg-green-500/15 text-green-600 border-green-500/30",
  Overdue: "bg-red-500/15 text-red-600 border-red-500/30",
  Cancelled: "bg-slate-500/15 text-slate-500 border-slate-500/30",
  Partial: "bg-red-500/15 text-red-600 border-red-500/30",
};

/* ── Client Sidebar ── */
function ClientSidebar({ client, invoice }) {
  const navigate = useNavigate();

  return (
    <div className="space-y-0 divide-y divide-border">
      {/* Customer */}
      <div className="p-4">
        <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Customer</p>
        {client ? (
          <div className="space-y-1.5">
            <button onClick={() => navigate(`/clients/${client.id}`)} className="text-sm font-semibold text-blue-600 hover:underline block">{client.company_name}</button>
            {(client.first_name || client.last_name) && (
              <div className="flex items-center gap-1.5 text-xs text-foreground">
                <User className="h-3 w-3 text-muted-foreground" />{client.first_name} {client.last_name}
              </div>
            )}
            {client.phone && (
              <a href={`tel:${client.phone}`} className="flex items-center gap-1.5 text-xs text-foreground hover:text-blue-500" onClick={() => logOutboundCall(client.id, client.phone, client.company_name)}>
                <Phone className="h-3 w-3 text-muted-foreground" />{client.phone}
              </a>
            )}
            {client.mobile && (
              <a href={`tel:${client.mobile}`} className="flex items-center gap-1.5 text-xs text-foreground hover:text-blue-500" onClick={() => logOutboundCall(client.id, client.mobile, client.company_name)}>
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
                <span>
                  {[client.address_line1, client.city].filter(Boolean).join(", ")}
                  {client.postcode && (
                    <>
                      {(client.address_line1 || client.city) ? ", " : ""}
                      <span
                        title="Double-click to open in Google Maps"
                        className="cursor-pointer underline decoration-dotted hover:text-blue-500"
                        onDoubleClick={() => window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(client.postcode)}`, "_blank")}
                      >{client.postcode}</span>
                    </>
                  )}
                </span>
              </div>
            )}
            {client.client_type && (
              <div className="flex items-center gap-1.5 mt-1">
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
          <p className="text-xs text-muted-foreground">No client assigned</p>
        )}
      </div>
    </div>
  );
}

/* ── Collapsible Section ── */
function CollapsibleSection({ icon: Icon, title, color = "text-foreground", defaultOpen = true, badge, badgeGreen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-border bg-background">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center gap-2 px-5 py-2 hover:bg-muted/40 transition-colors text-left"
      >
        <Icon className={`h-4 w-4 flex-shrink-0 ${color}`} />
        <h3 className="text-sm font-semibold text-foreground flex-1">{title}</h3>
        {badge && (
          <span className={`text-xs px-2 py-0.5 rounded-full mr-1 ${badgeGreen ? "text-green-600 bg-green-50 dark:bg-green-950/20 font-medium" : "text-muted-foreground bg-muted"}`}>{badge}</span>
        )}
        {open
          ? <span className="h-4 w-4 text-muted-foreground flex-shrink-0">▼</span>
          : <span className="h-4 w-4 text-muted-foreground flex-shrink-0">▶</span>}
      </button>
      {open && <div className="px-5 pb-1.5 pt-1.5">{children}</div>}
    </div>
  );
}

export default function InvoiceDetail() {
  // Phones: client sidebar as a slide-over, less-used actions behind "…".
  const compact = useCompactScreen();
  const [showClientPanel, setShowClientPanel] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const more = !compact || moreOpen;
  const { id } = useParams();
  const navigate = useNavigate();
  const { statuses: invoiceStatuses } = useSystemStatuses("Invoice");
  const [invoice, setInvoice] = useState(null);
  const [statusRequest, setStatusRequest] = useState(null);
  const invVat = invoice ? showsVat(invoice) : false;
  const [client, setClient] = useState(null);
  const [paymentTermOptions, setPaymentTermOptions] = useState([]);
  const [invoiceList, setInvoiceList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(null);
  const [showCardLink, setShowCardLink] = useState(false);
  const [showManagePaymentsModal, setShowManagePaymentsModal] = useState(null);
  const [showRecurringModal, setShowRecurringModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [linkedTicket, setLinkedTicket] = useState(null);
  const [showLinkTicketModal, setShowLinkTicketModal] = useState(false);
  const [linkableTickets, setLinkableTickets] = useState([]);
  const scrollBodyRef = useRef(null);
  const [showMoreBtn, setShowMoreBtn] = useState(false);
  const [user, setUser] = useState(null);
  const { prefs: sectionPrefs, savePrefs } = useUserPreferences("invoice_detail_sections", user?.email, {});
  const [draggedSection, setDraggedSection] = useState(null);
  const [sectionOrder, setSectionOrder] = useState(() => {
    if (sectionPrefs?.order) return sectionPrefs.order;
    return ["invoice_details", "invoice_items", "invoice_payments", "invoice_notes"];
  });

  useEffect(() => {
    if (sectionPrefs?.order && JSON.stringify(sectionPrefs.order) !== JSON.stringify(sectionOrder)) {
      setSectionOrder(sectionPrefs.order);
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
      await savePrefs({ order: newOrder });
    }
  };

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
    base44.entities.Invoice.list('-invoice_date', 5000).then(setInvoiceList).catch(() => {});
    const loadData = async () => {
      try {
        const [inv, termSettings] = await Promise.all([
          base44.entities.Invoice.get(id),
          base44.entities.AppSetting.filter({ key: "payment_terms" }),
        ]);
        
        setInvoice(inv);
        if (termSettings[0]) {
          try { setPaymentTermOptions(JSON.parse(termSettings[0].value || "[]")); } catch {}
        } else {
          setPaymentTermOptions([
            { label: "Immediate", days: 0 },
            { label: "7 Days", days: 7 },
            { label: "14 Days", days: 14 },
            { label: "30 Days", days: 30 },
            { label: "60 Days", days: 60 },
          ]);
        }
        
        // Load client only if needed
        if (inv?.client_id) {
          const c = await base44.entities.Client.get(inv.client_id).catch(() => null);
          setClient(c || null);
        }
        
        // Load linked ticket only if needed
        if (inv?.ticket_id) {
          const t = await base44.entities.Ticket.filter({ id: inv.ticket_id }).then(results => results[0] || null).catch((err) => {
            // Ticket may have been deleted - silently handle
            if (err.message?.includes("not found") || err.message?.includes("Ticket")) {
              console.warn("Linked ticket was deleted, clearing reference");
              return null;
            }
            console.warn("Failed to load linked ticket:", err);
            return null;
          });
          setLinkedTicket(t || null);
        }
        
        setLoading(false);
      } catch (err) {
        console.error("Error loading invoice:", err);
        setLoading(false);
      }
    };
    loadData();
  }, [id]);

  // Load linkable tickets when client is known
  useEffect(() => {
    if (!client?.id || showLinkTicketModal) return;
    base44.entities.Ticket.filter({ client_id: client.id }).then(allTickets => {
      const filtered = allTickets.filter(t => 
        t.id !== invoice?.ticket_id &&
        !["Resolved", "Closed", "Cancelled"].includes(t.status)
      );
      setLinkableTickets(filtered);
    }).catch((err) => {
      if (!err.message?.includes("not found")) {
        console.warn("Failed to load linkable tickets:", err);
      }
    });
  }, [client?.id, invoice?.ticket_id, showLinkTicketModal]);

  const save = async () => {
    if (!invoice) return;
    setSaving(true);
    await base44.entities.Invoice.update(invoice.id, invoice);
    setSaving(false);
  };

  const downloadPDF = async () => {
    if (!invoice || !client) return;
    setSaving(true);
    const pdf = await generateInvoicePDF(invoice, client);
    pdf.save(`Invoice-${invoice.invoice_number}.pdf`);
    setSaving(false);
  };

  const generateStatement = async () => {
    if (!invoice || !client) return;
    setSaving(true);
    try {
      const result = await base44.functions.invoke('generateInvoiceStatement', {
        invoice_id: invoice.id,
        client_id: client.id,
      });
      if (result.data?.pdf_url) {
        // Download the PDF
        const link = document.createElement('a');
        link.href = result.data.pdf_url;
        link.download = `Statement-${client.company_name}-${new Date().toISOString().split('T')[0]}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } catch (err) {
      alert(`Error generating statement: ${err.message}`);
    }
    setSaving(false);
  };

  const sendEmail = async () => {
    if (!invoice || !client) {
      alert("No client found for this invoice");
      return;
    }
    setSaving(true);

    // Resolve email: accounts contact → primary contact → client email
    let emailTo = client.email || "";
    let recipientName = client.company_name;
    if (client.accounts_contact_id) {
      const contacts = await base44.entities.ClientContact.filter({ client_id: client.id }).catch(() => []);
      const accountsContact = contacts.find(c => c.id === client.accounts_contact_id);
      if (accountsContact?.email) {
        emailTo = accountsContact.email;
        recipientName = [accountsContact.first_name, accountsContact.last_name].filter(Boolean).join(" ") || client.company_name;
      } else {
        // Fall back to primary contact
        const primary = contacts.find(c => c.is_primary) || contacts[0];
        if (primary?.email) {
          emailTo = primary.email;
          recipientName = [primary.first_name, primary.last_name].filter(Boolean).join(" ") || client.company_name;
        }
      }
    } else {
      // No accounts contact set — try primary contact first
      const contacts = await base44.entities.ClientContact.filter({ client_id: client.id }).catch(() => []);
      const primary = contacts.find(c => c.is_primary);
      if (primary?.email) {
        emailTo = primary.email;
        recipientName = [primary.first_name, primary.last_name].filter(Boolean).join(" ") || client.company_name;
      }
    }

    if (!emailTo) {
      setSaving(false);
      alert("No email address found for this client or their contacts");
      return;
    }

    // Load company settings
    const companyName = (await companyFor(invoice)).company_trading_name;

    const formatUKDate = (dateStr) => {
      if (!dateStr) return "Immediate";
      const d = new Date(dateStr);
      return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
    };

    await base44.functions.invoke('sendInvoiceEmail', {
      to: emailTo,
      from_name: companyName,
      subject: `Invoice #${invoice.invoice_number} from ${companyName}`,
      body: `Dear ${recipientName},\n\nPlease find attached your invoice #${invoice.invoice_number} for £${(invoice.total || 0).toFixed(2)}.\n\nDue date: ${formatUKDate(invoice.due_date)}\n\nThank you for your business.\n\n${companyName}`,
      invoice_id: invoice.id,
      client_id: invoice.client_id,
    });
    
    if (invoice.status === "Draft") {
      await base44.entities.Invoice.update(invoice.id, { status: "Sent" });
      setInvoice(inv => ({ ...inv, status: "Sent" }));
    }
    
    setSaving(false);
    alert(`Invoice email sent to ${emailTo}`);
  };

  const cloneInvoice = async () => {
    if (!invoice) return;
    setSaving(true);
    const nextNumResult = await base44.functions.invoke("getNextInvoiceNumber", {}).catch(() => null);
    const nextNum = nextNumResult?.data?.invoice_number || `INV${Date.now().toString().slice(-6)}`;
    const cloned = await base44.entities.Invoice.create({
      client_id: invoice.client_id,
      invoice_number: nextNum,
      invoice_date: new Date().toISOString().split("T")[0],
      due_date: invoice.due_date,
      status: "Draft",
      items: invoice.items || [],
      subtotal: invoice.subtotal || 0,
      vat_amount: invoice.vat_amount || 0,
      total: invoice.total || 0,
      payment_terms: invoice.payment_terms || "",
      notes: invoice.notes || "",
      tags: invoice.tags || [],
      source_type: invoice.source_type || "Manual",
    });
    setSaving(false);
    navigate(`/invoices/${cloned.id}`);
  };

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
  if (!invoice) return <div className="p-8 text-muted-foreground">Invoice not found.</div>;

  const statusClass = STATUS_COLORS[invoice.status] || "bg-muted text-muted-foreground border-border";
    const isPaid = invoice.status === "Paid";
    // Reflect what's actually owed: unpaid sent invoices show "Outstanding",
    // partial invoices show "Partial" — both in red. Other statuses unchanged.
    const balance = Math.round(((invoice.total || 0) - (invoice.amount_paid || 0)) * 100) / 100;
    const displayStatus = invoice.status === "Partial" ? "Partial"
      : (invoice.status === "Sent" && balance > 0) ? "Outstanding" : invoice.status;
    const displayStatusClass = (invoice.status === "Partial" || (invoice.status === "Sent" && balance > 0))
      ? "bg-red-500/15 text-red-600 border-red-500/30" : statusClass;
    const isCancelled = invoice.status === "Cancelled";
    const isWriteoff = (invoice.status || "").toLowerCase().trim().replace(/[-\s]+/g, "") === "writeoff";
    const outstanding = (isWriteoff || isCancelled) ? 0 : Math.round(((invoice.total || 0) - (invoice.amount_paid || 0)) * 100) / 100;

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
        <ClientSidebar client={client} invoice={invoice} />
      </div>

      {/* ── Main content ── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">

        {/* Top header bar */}
        <div className={`border-b border-border bg-card flex-shrink-0 ${compact ? "px-2 py-1.5 space-y-1" : "px-5 py-3 space-y-2"}`}>
          {/* Row 1: Back, Minimize buttons + Badges */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-shrink-0">
              <Button variant="ghost" size="sm" onClick={() => navigate("/invoices")} className="h-8 w-8 p-0">
                <ArrowLeft className="h-4 w-4" />
              </Button>
              {compact && (
                <Button variant="outline" size="sm" onClick={() => setShowClientPanel(true)} className="h-8 px-2 gap-1 text-xs" title="Client details">
                  <ClientIcon className="h-3.5 w-3.5" /> Client
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                title="Minimise to taskbar"
                className="h-8 w-8 p-0"
                onClick={() => { const winId = recordWindowStore.open("Invoice", invoice); recordWindowStore.minimize(winId); navigate("/invoices"); }}
              >
                <Minus className="h-4 w-4" />
              </Button>
            </div>
            <span className="text-xs font-mono font-bold text-foreground bg-muted px-2 py-0.5 rounded flex items-center gap-1 flex-shrink-0">
              <FileText className="h-3 w-3" />#{invoice.invoice_number || invoice.id?.slice(0, 6)}
            </span>
            <span className={`text-xs px-2 py-0.5 rounded-full border font-medium flex-shrink-0 ${displayStatusClass}`}>{displayStatus}</span>
            {invoice.emailed && (
              <span
                className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border border-blue-500/30 bg-blue-500/15 text-blue-600 dark:text-blue-400 font-medium flex-shrink-0"
                title={invoice.emailed_at ? `Emailed on ${new Date(invoice.emailed_at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}` : "Emailed"}
              >
                <Mail className="h-3 w-3" /> Emailed{invoice.emailed_at ? ` ${new Date(invoice.emailed_at).toLocaleDateString("en-GB")}` : ""}
              </span>
            )}
            {invoice.ticket_id && linkedTicket && (
              <button
                onClick={() => navigate(`/tickets/${invoice.ticket_id}`)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-blue-500 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 text-xs font-medium transition-colors flex-shrink-0"
              >
                <Ticket className="h-3 w-3" />
                Ticket #{linkedTicket.ticket_number || linkedTicket.id?.slice(0, 6)}
              </button>
            )}
          </div>

          {/* Row 2: Company name (full width) */}
          <h1 className="text-sm font-semibold text-foreground leading-tight flex items-center gap-2 flex-wrap">
            {client?.company_name || "Unknown Client"}
            {companyKey(invoice) === "clickit" && <ClickitRecordBadge label="ClickIT invoice" locked={String(invoice.created_date || "").slice(0, 10) < DEFAULT_CUTOVER} />}
          </h1>

          {/* Row 3: Action buttons (less-used ones behind "…" on phones) */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {compact && (
              <Button size="sm" variant={moreOpen ? "default" : "outline"} className="h-8 w-8 p-0 flex-shrink-0" onClick={() => setMoreOpen(o => !o)} title="More actions">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            )}
            {!isPaid && !isWriteoff && !isCancelled && (
              <Button onClick={() => setShowPaymentModal(invoice)} size="sm" variant="outline" className="border-green-600 text-green-600 hover:bg-green-50">
                <CreditCard className="h-3.5 w-3.5" /> Payment
              </Button>
            )}
            {!isPaid && !isWriteoff && !isCancelled && invoice.status !== "Draft" && (
              <Button onClick={() => setShowCardLink(true)} size="sm" variant="outline" className="border-blue-600 text-blue-600 hover:bg-blue-50" title="Square card payment link">
                <CreditCard className="h-3.5 w-3.5" /> Card link
              </Button>
            )}
            {more && (isPaid || invoice.status === "Partial") && (
              <Button onClick={() => printInvoiceReceipt(invoice, client)} size="sm" variant="outline" className="border-teal-600 text-teal-600 hover:bg-teal-50">
                <Printer className="h-3.5 w-3.5" /> Receipt
              </Button>
            )}
            <Button onClick={downloadPDF} disabled={saving} size="sm" variant="outline" className="border-purple-600 text-purple-600 hover:bg-purple-50">
              <Download className="h-3.5 w-3.5" /> PDF
            </Button>
            {more && <Button onClick={generateStatement} disabled={saving} size="sm" variant="outline" className="border-indigo-600 text-indigo-600 hover:bg-indigo-50">
              <ScrollText className="h-3.5 w-3.5" /> Statement
            </Button>}
            <Button onClick={() => setShowEmailModal(true)} size="sm" variant="outline" className="border-blue-600 text-blue-600 hover:bg-blue-50">
              <Mail className="h-3.5 w-3.5" /> Send
            </Button>
            {more && <>
            <Button onClick={() => setShowRecurringModal(true)} size="sm" variant="outline" className="border-orange-500 text-orange-600 hover:bg-orange-50">
              <RefreshCw className="h-3.5 w-3.5" /> Recurring
            </Button>
            {linkedTicket ? (
              <Button onClick={() => navigate(`/tickets/${linkedTicket.id}`)} size="sm" variant="outline" className="border-blue-500 text-blue-600 hover:bg-blue-50 gap-1.5">
                <Ticket className="h-3.5 w-3.5" /> View Ticket
              </Button>
            ) : (
              <Button onClick={() => setShowLinkTicketModal(true)} size="sm" variant="outline" className="border-blue-500 text-blue-600 hover:bg-blue-50 gap-1.5">
                <Link2 className="h-3.5 w-3.5" /> Link Ticket
              </Button>
            )}
            <Button onClick={cloneInvoice} disabled={saving} size="sm" variant="outline" className="border-amber-500 text-amber-600 hover:bg-amber-50 gap-1.5">
              <Copy className="h-3.5 w-3.5" /> Clone
            </Button>
            <Button onClick={() => setShowEditModal(true)} size="sm" variant="outline" className="gap-1.5">
              Edit
            </Button>
            {invoiceList.length > 0 && (() => {
              const currentIdx = invoiceList.findIndex(inv => inv.id === id);
              const prevInvoice = currentIdx > 0 ? invoiceList[currentIdx - 1] : null;
              const nextInvoice = currentIdx < invoiceList.length - 1 ? invoiceList[currentIdx + 1] : null;
              return (
                <div className="flex items-center border border-border rounded-md overflow-hidden flex-shrink-0">
                  <Button size="sm" variant="ghost" disabled={!prevInvoice} onClick={() => navigate(`/invoices/${prevInvoice.id}`)} className="h-7 px-1.5 rounded-none border-r border-border" title={prevInvoice ? `#${prevInvoice.invoice_number}` : ""}>
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <span className="text-xs text-muted-foreground px-2">{currentIdx + 1}/{invoiceList.length}</span>
                  <Button size="sm" variant="ghost" disabled={!nextInvoice} onClick={() => navigate(`/invoices/${nextInvoice.id}`)} className="h-7 px-1.5 rounded-none border-l border-border" title={nextInvoice ? `#${nextInvoice.invoice_number}` : ""}>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              );
            })()}
            </>}
            <Button onClick={save} disabled={saving} size="sm" className="bg-blue-600 hover:bg-blue-700 gap-1.5 flex-shrink-0">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {saving ? "Saving..." : "Save"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => navigate("/invoices")} className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground" title="Close">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Scrollable body */}
        <div ref={scrollBodyRef} className="flex-1 overflow-y-auto relative pb-[150vh]">

          {/* ── Sections in user-defined order ── */}
          {sectionOrder.map(sectionId => {
            const config = {
              invoice_details: { icon: FileText, title: "Invoice Details", color: "text-blue-500", defaultOpen: true },
              invoice_items: { icon: FileText, title: "Line Items", color: "text-foreground", defaultOpen: true },
              invoice_payments: { icon: CreditCard, title: "Payments", color: "text-green-500", defaultOpen: true },
              invoice_notes: { icon: FileText, title: "Notes", color: "text-foreground", defaultOpen: false },
            };
            
            const { icon: Icon, title, color, defaultOpen } = config[sectionId] || {};
            if (!Icon) return null;

            const badge = sectionId === "invoice_items" ? `${(invoice.items || []).length} items` :
              sectionId === "invoice_payments" ? `${(invoice.payments || []).length} payment(s)` : undefined;
            
            const badgeGreen = (sectionId === "invoice_payments" && (invoice.payments || []).length > 0);

            return (
              <DraggableCollapsibleSection
                key={sectionId}
                sectionId={sectionId}
                preferenceKey="invoice_detail_sections"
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
                {sectionId === "invoice_details" && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <InvoicePasswordModal request={statusRequest} onClose={() => setStatusRequest(null)}
                      onDone={(res) => {
                        const fields = res?.applied?.[invoice.id] || { status: statusRequest.status };
                        setInvoice(inv => ({ ...inv, ...fields }));
                        setStatusRequest(null);
                      }} />
                    <div>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">Status</label>
                      <select value={invoice.status} title="Changing status asks for your password" onChange={e => {
                        const newStatus = e.target.value;
                        if (newStatus === invoice.status) return;
                        setStatusRequest({ action: "status", status: newStatus, invoices: [invoice] });
                      }}
                        className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                        {invoiceStatuses.map(s => (
                          <option key={s.id} value={s.name}>{s.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">Issued by</label>
                      <select value={companyKey(invoice)} title="Which company's letterhead, bank details and email this invoice uses" onChange={async e => {
                        const v = e.target.value;
                        try {
                          await base44.entities.Invoice.update(invoice.id, { issuing_company: v });
                          setInvoice(inv => ({ ...inv, issuing_company: v }));
                        } catch (err) { if (!err?.cancelled) alert(err.message); }
                      }}
                        className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                        <option value="netevo">Netevo</option>
                        <option value="clickit">ClickIT Group Ltd</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">Invoice Date</label>
                      <Input type="date" value={invoice.invoice_date} onChange={e => setInvoice(inv => ({ ...inv, invoice_date: e.target.value }))} className="h-8 text-sm" />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">Payment Terms</label>
                      <select
                        value={invoice.payment_terms || ""}
                        onChange={e => {
                          const selected = paymentTermOptions.find(t => t.label === e.target.value);
                          const newTerm = e.target.value;
                          let newDueDate = invoice.due_date || "";
                          if (selected !== undefined && invoice.invoice_date) {
                            const base = new Date(invoice.invoice_date);
                            base.setDate(base.getDate() + selected.days);
                            newDueDate = base.toISOString().split("T")[0];
                          }
                          setInvoice(inv => ({ ...inv, payment_terms: newTerm, due_date: newDueDate }));
                        }}
                        className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring h-8"
                      >
                        <option value="">— Select Terms —</option>
                        {paymentTermOptions.map(t => (
                          <option key={t.label} value={t.label}>{t.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">Due Date</label>
                      <Input type="date" value={invoice.due_date || ""} onChange={e => setInvoice(inv => ({ ...inv, due_date: e.target.value }))} className="h-8 text-sm" />
                      {invoice.payment_terms && (
                        <p className="text-xs text-muted-foreground mt-1">Terms: {invoice.payment_terms}</p>
                      )}
                    </div>
                    <div>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">Client PO Ref</label>
                      <Input value={invoice.client_po_ref || ""} onChange={e => setInvoice(inv => ({ ...inv, client_po_ref: e.target.value }))} className="h-8 text-sm" placeholder="Optional" />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">Amount Paid</label>
                      <Input type="number" value={invoice.amount_paid || 0} onChange={e => setInvoice(inv => ({ ...inv, amount_paid: parseFloat(e.target.value) || 0 }))} className="h-8 text-sm" />
                    </div>
                    <div className="col-span-2 md:col-span-4">
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">Tags</label>
                      <TagInput entityType="invoice" value={invoice.tags || []} onChange={v => setInvoice(inv => ({ ...inv, tags: v }))} placeholder="Add tags..." />
                    </div>
                  </div>
                )}
                {sectionId === "invoice_details" && !isWriteoff && !isPaid && outstanding > 0.005 && (
                  <div className="mt-3 p-3 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-500/30 rounded-lg flex items-center gap-2 text-sm text-yellow-700 dark:text-yellow-400">
                    <AlertCircle className="h-4 w-4 flex-shrink-0" />
                    Outstanding balance: <strong>£{outstanding.toFixed(2)}</strong>
                  </div>
                )}
                {sectionId === "invoice_details" && isCancelled && (
                  <div className="mt-3 p-3 bg-slate-50 dark:bg-slate-900/20 border border-slate-200 dark:border-slate-500/30 rounded-lg flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
                    <AlertCircle className="h-4 w-4 flex-shrink-0" />
                    <span>Cancelled{invoice.cancelled_at ? ` on ${formatDate(invoice.cancelled_at)}` : ""}{invoice.cancelled_by ? ` by ${invoice.cancelled_by}` : ""} — consider marking as <strong>Paid</strong> if payment was received</span>
                  </div>
                )}
                {sectionId === "invoice_details" && !isWriteoff && !isCancelled && outstanding <= 0 && invoice.status !== "Paid" && (
                  <div className="mt-3 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-500/30 rounded-lg flex items-center gap-2 text-sm text-green-700 dark:text-green-400">
                    <CheckCircle className="h-4 w-4 flex-shrink-0" />
                    Fully paid — consider marking as <strong>Paid</strong>
                  </div>
                )}
                {sectionId === "invoice_items" && (invoice.items && invoice.items.length > 0 ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-12 gap-2 text-xs font-medium text-muted-foreground border-b border-border pb-2">
                      <div className={invVat ? "col-span-6" : "col-span-7"}>Description</div>
                      <div className="col-span-1 text-right">Qty</div>
                      <div className="col-span-2 text-right">Price</div>
                      {invVat && <div className="col-span-1 text-right">VAT%</div>}
                      <div className="col-span-2 text-right">Total</div>
                    </div>
                    {invoice.items.map((item, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 text-sm">
                        <div className={`${invVat ? "col-span-6" : "col-span-7"} text-foreground cursor-pointer`}
                          onDoubleClick={async () => {
                            const name = item.description || item.name;
                            if (item.product_id) { navigate(`/products/${item.product_id}`); return; }
                            if (!name) return;
                            try {
                              const matches = await base44.entities.Product.filter({ name });
                              if (matches.length > 0) { navigate(`/products/${matches[0].id}`); return; }
                              navigate(`/products?search=${encodeURIComponent(name)}`);
                            } catch (_) {
                              navigate(`/products?search=${encodeURIComponent(name)}`);
                            }
                          }}
                          title="Double-click to open product"
                          style={{ cursor: "pointer" }}>
                          <div className="font-medium underline decoration-dotted hover:text-primary">{item.description || item.name}</div>
                          {item.short_description && <div className="text-xs text-muted-foreground mt-0.5 italic">{item.short_description}</div>}
                          {item.notes && <div className="text-xs text-muted-foreground mt-0.5 prose prose-xs max-w-none pointer-events-none" dangerouslySetInnerHTML={{ __html: item.notes }} />}
                          {itemDiscountPct(item) > 0 && <div className="text-xs text-red-600 mt-0.5">Less {itemDiscountPct(item)}% discount (−£{(itemPrice(item) * itemQty(item) - discountedLineTotal(item)).toFixed(2)})</div>}
                        </div>
                        <div className="col-span-1 text-right text-muted-foreground">{fmtQty(itemQty(item))}</div>
                        <div className="col-span-2 text-right text-foreground">£{itemPrice(item).toFixed(2)}</div>
                        {invVat && <div className="col-span-1 text-right text-muted-foreground">{item.vat_rate ?? 20}%</div>}
                        <div className="col-span-2 text-right font-medium text-foreground">£{discountedLineTotal(item).toFixed(2)}</div>
                      </div>
                    ))}
                    
                    {/* Totals underneath line items - like physical invoice */}
                    <div className="mt-4 pt-4 border-t border-border flex flex-col items-end gap-2">
                      {(() => { const d = invoiceDiscount(invoice); return d.amount > 0 && <>
                        <div className="grid grid-cols-3 gap-8 text-sm w-full max-w-xs">
                          <div className="text-right text-muted-foreground">Subtotal:</div>
                          <div className="col-span-2 text-right text-foreground font-medium">£{d.before.toFixed(2)}</div>
                        </div>
                        <div className="grid grid-cols-3 gap-8 text-sm w-full max-w-xs text-red-600">
                          <div className="text-right">Discount{d.pct > 0 ? ` (${d.pct}%)` : ""}:</div>
                          <div className="col-span-2 text-right font-medium">−£{d.amount.toFixed(2)}</div>
                        </div>
                      </>; })()}
                      <div className="grid grid-cols-3 gap-8 text-sm w-full max-w-xs">
                        <div className="text-right text-muted-foreground">{invoiceDiscount(invoice).amount > 0 ? "Net:" : "Subtotal:"}</div>
                        <div className="col-span-2 text-right text-foreground font-medium">£{(invoice.subtotal || 0).toFixed(2)}</div>
                      </div>
                      {invVat && <div className="grid grid-cols-3 gap-8 text-sm w-full max-w-xs">
                        <div className="text-right text-muted-foreground">VAT Amount:</div>
                        <div className="col-span-2 text-right text-foreground font-medium">£{(invoice.vat_amount || 0).toFixed(2)}</div>
                      </div>}
                      <div className="grid grid-cols-3 gap-8 text-base font-bold w-full max-w-xs pt-2 border-t border-border">
                        <div className="text-right text-foreground">Total:</div>
                        <div className="col-span-2 text-right text-foreground">£{(invoice.total || 0).toFixed(2)}</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No line items</p>
                ))}
                {sectionId === "invoice_payments" && (invoice.payments && invoice.payments.length > 0 ? (
                  <div className="space-y-2">
                    {invoice.payments.map((p, idx) => (
                      <div key={idx} className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-500/30 rounded-lg">
                        <div>
                          <div className="text-sm font-medium text-green-800 dark:text-green-300">£{Math.abs(parseFloat(p.amount) || 0).toFixed(2)}</div>
                          <div className="text-xs text-green-600 dark:text-green-400">{formatDate(p.payment_date)} · {p.payment_type || "Unknown"}</div>
                          {p.reference && <div className="text-xs text-green-600 dark:text-green-400">Ref: {p.reference}</div>}
                        </div>
                        <Button size="sm" variant="outline" onClick={() => setShowManagePaymentsModal(invoice)} className="h-7 text-xs">Manage</Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No payments recorded</p>
                ))}
                {sectionId === "invoice_notes" && (
                  <textarea
                    value={invoice.notes || ""}
                    onChange={e => setInvoice(inv => ({ ...inv, notes: e.target.value }))}
                    rows={4}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
                    placeholder="Add notes..."
                  />
                )}
              </DraggableCollapsibleSection>
            );
          })}

        </div>

        {/* More button */}
        {showMoreBtn && (
          <button
            onClick={() => scrollBodyRef.current?.scrollBy({ top: 300, behavior: "smooth" })}
            className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-800/85 text-white text-xs font-medium shadow-lg hover:bg-slate-700 transition-colors backdrop-blur-sm"
          >
            More <span className="h-3 w-3">▼</span>
          </button>
        )}

      </div>

      {/* Modals */}
      {showEditModal && (
        <InvoiceFormModal
          invoice={invoice}
          clients={client ? [client] : []}
          client_id={invoice?.client_id}
          onClose={() => setShowEditModal(false)}
          onSave={() => { setShowEditModal(false); setInvoice(null); setTimeout(() => base44.entities.Invoice.get(id).then(setInvoice), 100); }}
        />
      )}
      {showCardLink && <CardPaymentModal invoice={invoice} onClose={() => setShowCardLink(false)} onPaid={() => base44.entities.Invoice.get(id).then(setInvoice)} />}
      {showPaymentModal && (
        <RecordPaymentModal
          invoice={showPaymentModal}
          clients={client ? [client] : []}
          onClose={() => setShowPaymentModal(null)}
          onSave={() => { setShowPaymentModal(null); base44.entities.Invoice.get(id).then(setInvoice); }}
        />
      )}
      {showManagePaymentsModal && (
        <ManagePaymentsModal
          invoice={showManagePaymentsModal}
          clients={client ? [client] : []}
          onClose={() => setShowManagePaymentsModal(null)}
          onSave={() => { setShowManagePaymentsModal(null); base44.entities.Invoice.get(id).then(setInvoice); }}
        />
      )}
      {showRecurringModal && (
        <RecurringScheduleFormModal
          schedule={{
            client_id: invoice.client_id,
            reference_entity_type: "Invoice",
            reference_entity_id: invoice.id,
            name: `Recurring - ${invoice.invoice_number || "Invoice"}`,
          }}
          onClose={() => setShowRecurringModal(false)}
          onSave={() => { setShowRecurringModal(false); }}
        />
      )}

      {showEmailModal && (
        <InvoiceEmailModal
          invoice={invoice}
          client={client}
          onClose={() => setShowEmailModal(false)}
          onSent={(to) => {
            setShowEmailModal(false);
            setInvoice(inv => ({ ...inv, status: inv?.status === "Draft" ? "Sent" : inv?.status }));
            alert(`Invoice email sent to ${to}`);
          }}
        />
      )}

      {showLinkTicketModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b">
              <h2 className="text-lg font-semibold">Link Ticket to Invoice</h2>
              <button onClick={() => setShowLinkTicketModal(false)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {linkableTickets.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">
                  {client ? "No active tickets found for this client." : "Select a client first."}
                </p>
              ) : (
                <div className="space-y-2">
                  {linkableTickets.map(ticket => (
                    <button
                      key={ticket.id}
                      onClick={async () => {
                        await base44.entities.Invoice.update(invoice.id, { ticket_id: ticket.id, source_type: "Ticket", source_id: ticket.id });
                        setLinkedTicket(ticket);
                        setShowLinkTicketModal(false);
                      }}
                      className="w-full text-left p-3 rounded-lg border border-border hover:bg-muted transition-colors"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium text-foreground">#{ticket.ticket_number || ticket.id.slice(0, 6)} — {ticket.title}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {ticket.status} · {ticket.priority}
                          </p>
                        </div>
                        <span className={`text-xs px-2 py-1 rounded-full font-semibold ${
                          ticket.status === "New" ? "bg-blue-100 text-blue-700" :
                          ticket.status === "Assigned" ? "bg-purple-100 text-purple-700" :
                          ticket.status === "In Diagnosis" ? "bg-orange-100 text-orange-700" :
                          "bg-muted text-muted-foreground"
                        }`}>{ticket.status}</span>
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
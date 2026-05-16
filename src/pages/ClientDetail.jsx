import { useState, useEffect } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { batchRequests } from "@/lib/rateLimitHelper";
import { Button } from "@/components/ui/button";
import {
  ArrowLeft, Edit, Archive, RefreshCw, AlertTriangle, Building2,
  User, MapPin, Link2, Monitor, FileText, ReceiptText, ClipboardList,
  Shield, RotateCcw, CheckCircle, XCircle, Plus, ChevronDown, Lock, Eye, EyeOff, Trash2, Wallet, Printer, Mail, Loader2,
  ChevronUp, ScrollText
} from "lucide-react";
import ClientFormModal from "@/components/clients/ClientFormModal";
import InvoiceFormModal from "@/components/invoices/InvoiceFormModal";
import RecordPaymentModal from "@/components/invoices/RecordPaymentModal";
import TakePaymentModal from "@/components/invoices/TakePaymentModal";
import ContractFormModal from "@/components/contracts/ContractFormModal";
import AssetFormModal from "@/components/assets/AssetFormModal";
import TicketFormModal from "@/components/tickets/TicketFormModal";
import ClientCredentials from "@/components/clients/ClientCredentials";
import ClientContactFormModal from "@/components/clients/ClientContactFormModal";
import ClientCommsLogTab from "@/components/clients/ClientCommsLog";
import ClientSecurityReportModal from "@/components/clients/ClientSecurityReportModal";
import RecurringScheduleFormModal from "@/components/recurring/RecurringScheduleFormModal";
import VaultPanel from "@/components/vault/VaultPanel";
import { logOutboundCall } from "@/lib/logOutboundCall";
import AddressLabelModal from "@/components/shared/AddressLabelModal";
import AcronisClientPanel from "@/components/acronis/AcronisClientPanel";
import { recordWindowStore } from "@/lib/recordWindowStore";
import { Minus } from "lucide-react";

const statusColors = { Active: "green", Inactive: "slate", Prospect: "blue", "On Hold": "yellow" };

function InfoRow({ label, value }) {
  return (
    <div className="flex items-start gap-2">
      <span className="text-xs text-muted-foreground w-32 flex-shrink-0 pt-0.5">{label}</span>
      <span className="text-sm text-foreground">{value}</span>
    </div>
  );
}

export default function ClientDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [client, setClient] = useState(null);
  const [allClients, setAllClients] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [assets, setAssets] = useState([]);
  const [rmmNodes, setRmmNodes] = useState([]);
  const [credentials, setCredentials] = useState([]);
  const [recurring, setRecurring] = useState([]);
  const [availableCredit, setAvailableCredit] = useState(0);
  const [tab, setTab] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [showEdit, setShowEdit] = useState(false);
  const [editInvoice, setEditInvoice] = useState(null);
  const [editQuote, setEditQuote] = useState(null);
  const [editContract, setEditContract] = useState(null);
  const [editAsset, setEditAsset] = useState(null);
  const [paymentInvoice, setPaymentInvoice] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState("");
  const [showAddDropdown, setShowAddDropdown] = useState(false);
  const [showTakePayment, setShowTakePayment] = useState(false);
  const [editTicket, setEditTicket] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [editContact, setEditContact] = useState(null);
  const [editRecurring, setEditRecurring] = useState(null);
  const [showAllTickets, setShowAllTickets] = useState(false);
  const [showAllInvoices, setShowAllInvoices] = useState(false);
  const [showAllQuotes, setShowAllQuotes] = useState(false);
  const [showAllContracts, setShowAllContracts] = useState(false);
  const [showAllAssets, setShowAllAssets] = useState(false);
  // Sort state for tickets tab
  const [ticketSort, setTicketSort] = useState({ field: "updated_date", dir: "desc" });
  // Sort state for invoices tab
  const [invoiceSort, setInvoiceSort] = useState({ field: "invoice_date", dir: "desc" });
  const [showSecurityReport, setShowSecurityReport] = useState(false);
  const [showAddressLabel, setShowAddressLabel] = useState(false);
  const PAGE_SIZE = 8;

  const load = async () => {
    setLoading(true);
    try {
      // Load sequentially to avoid rate limits
      const allC = await base44.entities.Client.list();
      const foundClient = (Array.isArray(allC) ? allC : []).find(c => c.id === id) || null;
      const t = await base44.entities.Ticket.filter({ client_id: id });
      const inv = await base44.entities.Invoice.filter({ client_id: id });
      const q = await base44.entities.Quote.filter({ client_id: id });
      const con = await base44.entities.Contract.filter({ client_id: id });
      const a = await base44.entities.Asset.filter({ client_id: id });
      const nodes = await base44.entities.RMMNode.list();
      const creds = await base44.entities.SecureCredential.filter({ client_id: id });
      const credAv = await base44.entities.ClientCredit.filter({ client_id: id, status: "Available" });
      const credPa = await base44.entities.ClientCredit.filter({ client_id: id, status: "Partially Used" });
      const contactsList = await base44.entities.ClientContact.filter({ client_id: id });
      const rec = await base44.entities.RecurringSchedule.filter({ client_id: id });
      // If client location is blank, set it to "-"
      if (foundClient && !foundClient.location?.trim()) {
        await base44.entities.Client.update(id, { location: "-" });
        foundClient.location = "-";
      }
    setAllClients(allC);
    setClient(foundClient);
    setTickets(t);
    setInvoices(inv);
    setQuotes(q);
    setContracts(con);
    setAssets(a);
    setRmmNodes(nodes);
    setCredentials(creds);
    setContacts(contactsList);
    setRecurring(rec);
      const totalCredit = [...credAv, ...credPa].reduce((sum, c) => sum + ((c.amount || 0) - (c.amount_used || 0)), 0);
      setAvailableCredit(totalCredit);
      setLoading(false);
    } catch (err) {
      console.error("Error loading client:", err);
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);



  const handleArchive = async () => {
    if (!confirm(`Archive "${client.company_name}"?`)) return;
    await base44.entities.Client.update(id, { archived: true });
    navigate("/clients");
  };

  const handleUnarchive = async () => {
    await base44.entities.Client.update(id, { archived: false });
    load();
  };

  const syncToNetLock = async () => {
    setSyncing(true);
    setSyncMsg("");
    const name = client.company_name;
    if (client.netlock_tenant_id) {
      const res = await base44.functions.invoke("netlockMySQL", {
        action: "update_tenant",
        tenant_id: client.netlock_tenant_id,
        name,
        description: client.notes || ""
      });
      setSyncMsg(res.data?.success ? "Updated in NetLock ✓" : (res.data?.error || "Failed"));
    } else {
      const res = await base44.functions.invoke("netlockMySQL", {
        action: "create_tenant",
        name,
        description: client.notes || ""
      });
      if (res.data?.id) {
        await base44.entities.Client.update(id, { netlock_tenant_id: String(res.data.id) });
        setSyncMsg("Created in NetLock ✓");
        load();
      } else {
        setSyncMsg(res.data?.error || "Failed to create in NetLock");
      }
    }
    setSyncing(false);
  };

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="h-6 w-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  if (!client) return (
    <div className="p-6 text-center text-muted-foreground">
      Client not found. <Link to="/clients" className="text-blue-500 hover:underline">Back to clients</Link>
    </div>
  );

  const openCriticalTickets = tickets.filter(t => !["Closed", "Resolved", "Completed"].includes(t.status) && ["Critical", "High"].includes(t.priority));
  const isWriteOff = (status) => {
    const normalized = (status || "").toLowerCase().trim().replace(/\s+/g, "-");
    return normalized === "write-off";
  };
  const validInvoices = invoices.filter(i => {
    const status = (i.status || "").toLowerCase().trim();
    return !["paid", "cancelled"].includes(status) && !isWriteOff(i.status);
  });
  const overdueInvoices = invoices.filter(i => {
    const status = (i.status || "").toLowerCase().trim();
    if (["paid", "cancelled"].includes(status) || isWriteOff(i.status)) return false;
    const balance = Math.max(0, (i.total || 0) - (i.amount_paid || 0));
    if (balance <= 0) return false; // Fully paid or overpaid
    return i.due_date && new Date(i.due_date) < new Date();
  });
  console.log("DEBUG: Overdue invoices count:", overdueInvoices.length, overdueInvoices.map(i => ({ number: i.invoice_number, status: i.status, isWriteOff: isWriteOff(i.status) })));
  const hasProblems = openCriticalTickets.length > 0 || overdueInvoices.length > 0;

  const parentClient = (Array.isArray(allClients) ? allClients : []).find(c => c.id === client.parent_client_id);
  const childClients = (Array.isArray(allClients) ? allClients : []).filter(c => c.parent_client_id === id && !c.archived);

  const handleTicketSort = (field) => {
    setTicketSort(s => s.field === field ? { field, dir: s.dir === "asc" ? "desc" : "asc" } : { field, dir: ["created_date", "due_date"].includes(field) ? "desc" : "asc" });
    setShowAllTickets(false);
  };
  const handleInvoiceSort = (field) => {
    setInvoiceSort(s => s.field === field ? { field, dir: s.dir === "asc" ? "desc" : "asc" } : { field, dir: ["invoice_date", "due_date"].includes(field) ? "desc" : "asc" });
    setShowAllInvoices(false);
  };
  const SortIcon = ({ sort, field }) => sort.field === field
    ? (sort.dir === "asc" ? <ChevronUp className="h-3 w-3 inline ml-0.5" /> : <ChevronDown className="h-3 w-3 inline ml-0.5" />)
    : <ChevronUp className="h-3 w-3 inline ml-0.5 opacity-20" />;

  const sortData = (arr, sort) => {
    return [...arr].sort((a, b) => {
      const av = a[sort.field] ?? ""; const bv = b[sort.field] ?? "";
      const numFields = ["total", "subtotal", "amount_paid", "vat_amount", "value"];
      if (numFields.includes(sort.field)) {
        const diff = (parseFloat(av) || 0) - (parseFloat(bv) || 0);
        return sort.dir === "asc" ? diff : -diff;
      }
      const cmp = String(av).localeCompare(String(bv));
      return sort.dir === "asc" ? cmp : -cmp;
    });
  };

  const getRmmNode = (assetId) => {
    const asset = assets.find(a => a.id === assetId);
    return asset?.rmm_node_id ? rmmNodes.find(n => n.node_id === asset.rmm_node_id) : null;
  };

  const printInvoice = (inv) => {
    const logoUrl = "https://media.base44.com/images/public/69c122d3376f9fe88e06abd3/939bffc0a_400x400ProfileImage-Trans.png";
    const w = window.open("", "_blank");
    w.document.write(`<html><head><title>Invoice ${inv.invoice_number}</title>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: Arial, sans-serif; padding: 40px; color: #333; }
        .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 40px; gap: 20px; }
        .company-left { flex: 1; }
        .company-logo { height: 50px; margin-bottom: 15px; }
        .company-info { font-size: 11px; line-height: 1.6; color: #333; }
        .company-info strong { display: block; margin-bottom: 3px; }
        .header-right { text-align: right; flex: 1; }
        .invoice-title { color: #2563eb; font-size: 28px; font-weight: bold; margin: 0; }
        .invoice-number { color: #2563eb; font-size: 18px; margin: 5px 0 15px 0; }
        .header-info { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 25px; }
        .header-info div { font-size: 12px; }
        .header-label { color: #999; font-weight: bold; font-size: 10px; text-transform: uppercase; margin-bottom: 5px; }
        .header-value { color: #333; font-weight: bold; font-size: 13px; }
        .bill-to { margin-bottom: 25px; font-size: 11px; }
        .bill-to strong { display: block; margin-bottom: 8px; color: #2563eb; font-size: 12px; }
        .items-table { width: 100%; border-collapse: collapse; margin: 25px 0; }
        .items-table th { background: #2563eb; color: white; padding: 10px; text-align: left; font-size: 12px; font-weight: bold; }
        .items-table td { padding: 10px; border-bottom: 1px solid #eee; font-size: 11px; }
        .items-table tr:last-child td { border-bottom: none; }
        .amount-col { text-align: right; }
        .qty-col { text-align: center; width: 60px; }
        .totals { text-align: right; margin-top: 30px; font-size: 12px; }
        .totals-row { display: flex; justify-content: flex-end; gap: 20px; margin: 8px 0; }
        .totals-label { width: 100px; color: #999; }
        .totals-amount { width: 80px; text-align: right; }
        .total-final { border-top: 2px solid #2563eb; border-bottom: 2px solid #2563eb; padding-top: 8px; padding-bottom: 8px; margin-top: 12px; font-weight: bold; font-size: 14px; }
        .paid-stamp { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-45deg); font-size: 120px; font-weight: bold; color: rgba(76, 175, 80, 0.15); z-index: -1; }
        .disclaimer { margin-top: 40px; padding-top: 20px; border-top: 1px solid #ddd; font-size: 10px; line-height: 1.5; }
        .disclaimer h4 { font-size: 11px; margin-top: 10px; margin-bottom: 5px; }
        .disclaimer p { margin: 0 0 8px 0; }
        .disclaimer a { color: #2563eb; }
      </style>
    </head><body>
      ${inv.status === "Paid" ? '<div class="paid-stamp">PAID</div>' : ''}
      <div class="header">
        <div class="company-left">
          <img src="${logoUrl}" class="company-logo" />
          <div class="company-info">
            <strong>ClickIT Group Ltd</strong>
            11 Brook Square<br>
            Rugeley<br>
            Staffs WS15 2DU<br>
            <br>
            REG No. 13934056<br>
            VAT No. GB314337722
          </div>
        </div>
        <div class="header-right">
          <h1 class="invoice-title">INVOICE</h1>
          <h2 class="invoice-number">#${inv.invoice_number}</h2>
        </div>
      </div>

      <div class="header-info">
        <div>
          <div class="header-label">Invoice Date</div>
          <div class="header-value">${inv.invoice_date}</div>
        </div>
        <div>
          <div class="header-label">Due Date</div>
          <div class="header-value">${inv.due_date || "—"}</div>
        </div>
        ${inv.client_po_ref ? `<div><div class="header-label">PO Reference</div><div class="header-value">${inv.client_po_ref}</div></div>` : ''}
      </div>

      <div class="bill-to">
        <strong>BILL TO</strong>
        ${client?.company_name || ""}<br>
        ${client?.address_line1 || ""}<br>
        ${client?.city || ""} ${client?.postcode || ""}
      </div>

      <table class="items-table">
        <thead><tr>
          <th>Description</th>
          <th class="qty-col">QTY</th>
          <th class="amount-col">Price</th>
          <th class="amount-col">VAT</th>
          <th class="amount-col">Total</th>
        </tr></thead>
        <tbody>
          ${(inv.items || []).map(item => `<tr>
            <td>${item.name || item.description || ""}</td>
            <td class="qty-col">${item.qty || 1}</td>
            <td class="amount-col">£${(item.price || 0).toFixed(2)}</td>
            <td class="amount-col">${item.vat_rate || 20}%</td>
            <td class="amount-col">£${((item.price || 0) * (item.qty || 1)).toFixed(2)}</td>
          </tr>`).join("")}
        </tbody>
      </table>

      <div class="totals">
        <div class="totals-row">
          <div class="totals-label">Subtotal</div>
          <div class="totals-amount">£${(inv.subtotal || 0).toFixed(2)}</div>
        </div>
        <div class="totals-row">
          <div class="totals-label">VAT Total</div>
          <div class="totals-amount">£${(inv.vat_amount || 0).toFixed(2)}</div>
        </div>
        <div class="totals-row total-final">
          <div class="totals-label">TOTAL</div>
          <div class="totals-amount">£${(inv.total || 0).toFixed(2)}</div>
        </div>
        ${inv.amount_paid ? `<div class="totals-row" style="margin-top: 15px;">
          <div class="totals-label">Paid</div>
          <div class="totals-amount">£${inv.amount_paid.toFixed(2)}</div>
        </div>
        <div class="totals-row">
          <div class="totals-label">Balance Due</div>
          <div class="totals-amount">£${Math.max(0, (inv.total || 0) - (inv.amount_paid || 0)).toFixed(2)}</div>
        </div>` : ""}
      </div>

      ${inv.notes ? `<div style="margin-top: 25px; padding-top: 20px; border-top: 1px solid #ddd; font-size: 11px;"><strong>Notes:</strong> ${inv.notes}</div>` : ""}

      <div class="disclaimer">
        <h4>DISCLAIMER</h4>
        <p>Cleared payment for all hardware is required prior to the placement of any orders.</p>

        <h4>PAYMENT DETAILS</h4>
        <p>
          Bank Name: Barclays Bank<br>
          Account Name: Click IT Group Ltd<br>
          Account Number: 23904121<br>
          Sort Code: 20-84-13<br>
          SWIFTBIC: BUKBGB22<br>
          IBAN: GB48 BUKB 2084 1323 9041 21<br>
          <br>
          Cheques made payable to Click IT Group Ltd<br>
          or by Direct Debit using GoCardless service click on the link below to setup<br>
          <a href="https://pay.gocardless.com/AL000052Y2Q9E7">https://pay.gocardless.com/AL000052Y2Q9E7</a><br>
          You will then set up a direct debit agreement whereby we invoice via GoCardless then if you are happy with the invoice you agree to pay.
        </p>

        <h4>Queries or Corrections</h4>
        <p>
          Any queries or questions to be raised within 5 days of invoice - contact@clickitgroup.co.uk<br>
          All goods remain the property of Click IT Group Ltd until payment has been received in full
        </p>
      </div>
    </body></html>`);
    w.document.close();
    w.print();
  };

  const emailInvoice = async (inv) => {
    if (!client?.email) { alert("Client has no email address"); return; }
    const emailSubject = `Invoice #${inv.invoice_number} from ClickIT Services`;
    const emailBody = `Dear ${client.company_name},\n\nPlease find attached your invoice #${inv.invoice_number} for £${(inv.total || 0).toFixed(2)}.\n\nDue date: ${inv.due_date || "Immediate"}\n\nThank you for your business.\n\nClickIT Services`;
    await base44.integrations.Core.SendEmail({
      to: client.email,
      subject: emailSubject,
      body: emailBody
    });
    base44.entities.ClientCommsLog.create({
      client_id: id,
      channel: "Email",
      direction: "Outbound",
      subject: emailSubject,
      body: emailBody,
      sent_at: new Date().toISOString(),
      related_entity_type: "Invoice",
      related_entity_id: inv.id,
      source: "Auto - Email",
    }).catch(() => {});
    const isOverdue = inv.status === "Overdue" || (inv.status !== "Paid" && inv.status !== "Cancelled" && inv.due_date && new Date(inv.due_date) < new Date());
    const updates = { ...(inv.status === "Draft" ? { status: "Sent" } : {}) };
    if (isOverdue) {
      updates.custom_fields = { ...(inv.custom_fields || {}), reminders_sent: ((inv.custom_fields?.reminders_sent || 0) + 1) };
    }
    if (Object.keys(updates).length > 0) {
      await base44.entities.Invoice.update(inv.id, updates);
    }
    load();
    alert("Invoice email sent!");
  };

  const generateStatement = async () => {
    if (!client) return;
    setSyncing(true);
    try {
      const result = await base44.functions.invoke('generateInvoiceStatement', {
        client_id: id,
      });
      if (result.data?.pdf_data) {
        const link = document.createElement('a');
        link.href = result.data.pdf_data;
        link.download = `Statement-${client.company_name}-${new Date().toISOString().split('T')[0]}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else {
        alert('No PDF data received');
      }
    } catch (err) {
      alert(`Error generating statement: ${err.message}`);
    }
    setSyncing(false);
  };

  const TABS = [
    { key: "overview", label: "Overview", icon: Building2 },
    { key: "contacts", label: `Contacts (${contacts.length})`, icon: User },
    { key: "tickets", label: `Tickets (${tickets.length})`, icon: ClipboardList, navPath: `/tickets?client_id=${id}` },
    { key: "invoices", label: `Invoices (${invoices.length})`, icon: ReceiptText, navPath: `/invoices?client_id=${id}` },
    { key: "quotes", label: `Quotes (${quotes.length})`, icon: FileText, navPath: `/quotes?client_id=${id}` },
    { key: "contracts", label: `Contracts (${contracts.length})`, icon: Shield, navPath: `/contracts?client_id=${id}` },
    { key: "assets", label: `Assets (${assets.length})`, icon: Monitor, navPath: `/assets?client_id=${id}` },
    { key: "recurring", label: `Recurring (${recurring.length})`, icon: RefreshCw, navPath: `/recurring?client_id=${id}` },
    { key: "credentials", label: `Credentials (${credentials.length})`, icon: Lock },
    { key: "comms", label: "Comms", icon: Mail },
    { key: "security", label: "Security", icon: Shield },
  ];

  return (
    <div className="p-6 space-y-4 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="ghost" size="icon" onClick={() => navigate("/clients")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            title="Minimise to taskbar"
            className="h-8 w-8 p-0"
            onClick={() => { recordWindowStore.open("Client", client); recordWindowStore.minimizeLatest(); navigate("/clients"); }}
          >
            <Minus className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold text-foreground truncate">{client.company_name}</h1>
              <span className={`px-2 py-0.5 rounded text-xs bg-${statusColors[client.status] || "slate"}-500/20 text-${statusColors[client.status] || "slate"}-600`}>{client.status}</span>
              <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{client.client_type}</span>
              {client.archived && <span className="px-2 py-0.5 rounded bg-orange-500/20 text-orange-600 text-xs">Archived</span>}
              {client.netlock_tenant_id && <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-600 text-xs">NetLock #{client.netlock_tenant_id}</span>}
            </div>
            {parentClient && (
              <div className="flex items-center gap-1 mt-1 text-xs text-muted-foreground">
                <Link2 className="h-3 w-3" />
                <span>Part of:</span>
                <Link to={`/clients/${parentClient.id}`} className="text-blue-500 hover:underline ml-1">{parentClient.company_name}</Link>
              </div>
            )}
          </div>
        </div>
        <div className="flex gap-2 flex-wrap items-center relative">
          {syncMsg && (
            <span className={`text-xs px-2 py-1 rounded border ${syncMsg.includes("✓") ? "text-green-600 bg-green-50 border-green-200" : "text-red-600 bg-red-50 border-red-200"}`}>
              {syncMsg}
            </span>
          )}
          <div className="relative">
            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white gap-1" onClick={() => setShowAddDropdown(v => !v)}>
              <Plus className="h-3.5 w-3.5" /> Add <ChevronDown className="h-3.5 w-3.5" />
            </Button>
            {showAddDropdown && (
              <div className="absolute right-0 top-full mt-1 z-20 bg-card border border-border rounded-lg shadow-lg py-1 min-w-40">
                <button onClick={() => { setEditTicket({ client_id: id, client_name: client.company_name }); setShowAddDropdown(false); }} className="w-full text-left px-4 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-2">
                   <ClipboardList className="h-3.5 w-3.5 text-blue-500" /> Ticket
                 </button>
                <button onClick={() => { setEditAsset({ client_id: id, client_name: client.company_name }); setShowAddDropdown(false); }} className="w-full text-left px-4 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-2">
                   <Monitor className="h-3.5 w-3.5 text-blue-500" /> Asset
                 </button>
                <button onClick={() => { navigate(`/new-quote?client_id=${id}`); setShowAddDropdown(false); }} className="w-full text-left px-4 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-2">
                  <FileText className="h-3.5 w-3.5 text-blue-500" /> Quote
                </button>
                <button onClick={() => { setShowTakePayment(true); setShowAddDropdown(false); }} className="w-full text-left px-4 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-2">
                  <Wallet className="h-3.5 w-3.5 text-green-500" /> Payment
                </button>
                <button onClick={() => { setEditContract({ client_id: id, client_name: client.company_name }); setShowAddDropdown(false); }} className="w-full text-left px-4 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-2">
                   <Shield className="h-3.5 w-3.5 text-blue-500" /> Contract
                 </button>
                <button onClick={() => { setEditInvoice({ client_id: id, client_name: client.company_name }); setShowAddDropdown(false); }} className="w-full text-left px-4 py-2 text-sm hover:bg-muted transition-colors flex items-center gap-2">
                   <ReceiptText className="h-3.5 w-3.5 text-blue-500" /> Invoice
                 </button>
              </div>
            )}
          </div>
          <Button variant="outline" size="sm" className="gap-1" onClick={syncToNetLock} disabled={syncing}>
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {client.netlock_tenant_id ? "Sync to NetLock" : "Add to NetLock"}
          </Button>
          <Button variant="outline" size="sm" className="gap-1" onClick={() => setShowSecurityReport(true)}>
            <Lock className="h-3.5 w-3.5" /> Security Report
          </Button>
          <Button variant="outline" size="sm" className="gap-1" onClick={() => setShowAddressLabel(true)}>
            <Printer className="h-3.5 w-3.5" /> Label
          </Button>
          <Button variant="outline" size="sm" className="gap-1" onClick={() => setShowEdit(true)}>
            <Edit className="h-3.5 w-3.5" /> Edit
          </Button>
          {client.archived ? (
            <Button variant="outline" size="sm" className="gap-1" onClick={handleUnarchive}>
              <RotateCcw className="h-3.5 w-3.5" /> Unarchive
            </Button>
          ) : (
            <Button variant="outline" size="sm" className="gap-1 text-orange-600 border-orange-200 hover:bg-orange-50" onClick={handleArchive}>
              <Archive className="h-3.5 w-3.5" /> Archive
            </Button>
          )}
        </div>
      </div>

      {/* Problem banner */}
      {hasProblems && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 text-red-500 mt-0.5 flex-shrink-0" />
          <div className="text-sm text-red-700 space-y-0.5">
            {openCriticalTickets.length > 0 && <p>{openCriticalTickets.length} open High/Critical priority {openCriticalTickets.length === 1 ? "ticket" : "tickets"}</p>}
            {overdueInvoices.length > 0 && (
              <div>
                <p className="mb-1">{overdueInvoices.length} overdue {overdueInvoices.length === 1 ? "invoice" : "invoices"}:</p>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {overdueInvoices.map(inv => (
                    <button
                      key={inv.id}
                      onDoubleClick={() => { setTab("invoices"); setEditInvoice(inv); }}
                      title="Double-click to open invoice"
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-red-200 hover:bg-red-300 text-red-900 text-xs font-semibold transition-colors cursor-pointer select-none"
                    >
                      {inv.invoice_number || "Invoice"} — £{Math.max(0, (inv.total || 0) - (inv.amount_paid || 0)).toFixed(2)}
                      {(inv.custom_fields?.reminders_sent || 0) > 0 && (
                        <span className="ml-1">✉ {inv.custom_fields.reminders_sent}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-0 border-b border-border overflow-x-auto">
        {TABS.map(t => (
          <button key={t.key}
            onClick={() => setTab(t.key)}
            onDoubleClick={() => t.navPath && navigate(t.navPath)}
            title={t.navPath ? "Double-click to open full list view" : undefined}
            className={`px-3 py-1.5 text-xs whitespace-nowrap border-b-2 transition-colors ${tab === t.key ? "border-blue-500 text-blue-600 font-medium" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === "overview" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-card border border-border rounded-xl p-4 space-y-3">
            <h3 className="font-semibold text-sm flex items-center gap-2"><User className="h-4 w-4 text-blue-500" /> Contact</h3>
            {(client.first_name || client.last_name) && <InfoRow label="Name" value={`${client.first_name || ""} ${client.last_name || ""}`.trim()} />}
            {client.email && <InfoRow label="Email" value={<a href={`mailto:${client.email}`} className="text-blue-500 hover:underline">{client.email}</a>} />}
            {client.phone && <InfoRow label="Business No." value={<a href={`tel:${client.phone}`} className="hover:underline" onClick={() => logOutboundCall(id, client.phone)}>{client.phone}</a>} />}
            {client.home_phone && <InfoRow label="Home No." value={<a href={`tel:${client.home_phone}`} className="hover:underline" onClick={() => logOutboundCall(id, client.home_phone)}>{client.home_phone}</a>} />}
            {client.mobile && <InfoRow label="Mobile" value={<a href={`tel:${client.mobile}`} className="hover:underline" onClick={() => logOutboundCall(id, client.mobile)}>{client.mobile}</a>} />}
            {client.website && <InfoRow label="Website" value={<a href={client.website} target="_blank" rel="noreferrer" className="text-blue-500 hover:underline">{client.website}</a>} />}
          </div>
          <div className="bg-card border border-border rounded-xl p-4 space-y-3">
            <h3 className="font-semibold text-sm flex items-center gap-2"><MapPin className="h-4 w-4 text-blue-500" /> Address</h3>
            {[client.address_line1, client.address_line2, client.city, client.county, client.postcode].filter(Boolean).map((v, i) => (
              <p key={i} className="text-sm text-muted-foreground">{v}</p>
            ))}
            {client.location && <InfoRow label="Location" value={client.location} />}
          </div>
          <div className="bg-card border border-border rounded-xl p-4 space-y-3">
            <h3 className="font-semibold text-sm flex items-center gap-2"><Building2 className="h-4 w-4 text-blue-500" /> Financial</h3>
            {client.vat_number && <InfoRow label="VAT No." value={client.vat_number} />}
            {client.account_number && <InfoRow label="Account No." value={client.account_number} />}
            {client.payment_terms && <InfoRow label="Payment Terms" value={client.payment_terms} />}
            {client.tax_rate != null && <InfoRow label="Tax Rate" value={`${client.tax_rate}%`} />}
            <div className="pt-1 border-t border-border space-y-1.5">
              <div className="flex items-start gap-2">
                <span className="text-xs text-muted-foreground w-32 flex-shrink-0 pt-0.5">Outstanding</span>
                <span className={`text-sm font-semibold ${validInvoices.reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0) > 0 ? "text-orange-600" : "text-muted-foreground"}`}>
                  £{validInvoices.reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0).toFixed(2)}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-xs text-muted-foreground w-32 flex-shrink-0 pt-0.5">Available Credit</span>
                <span className={`text-sm font-semibold ${availableCredit > 0 ? "text-green-600" : "text-muted-foreground"}`}>
                  £{availableCredit.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
          {(childClients.length > 0 || parentClient) && (
            <div className="bg-card border border-border rounded-xl p-4 space-y-3">
              <h3 className="font-semibold text-sm flex items-center gap-2"><Link2 className="h-4 w-4 text-blue-500" /> Related Clients</h3>
              {parentClient && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Parent Organisation</p>
                  <Link to={`/clients/${parentClient.id}`} className="text-sm text-blue-500 hover:underline">{parentClient.company_name}</Link>
                </div>
              )}
              {childClients.length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Subsidiaries / Family Members ({childClients.length})</p>
                  <div className="space-y-1">
                    {childClients.map(ch => (
                      <Link key={ch.id} to={`/clients/${ch.id}`} className="block text-sm text-blue-500 hover:underline">{ch.company_name}</Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          <VaultPanel clientId={id} embedded />
          {(client.notes || client.custom_notes) && (
            <div className="bg-card border border-border rounded-xl p-4 md:col-span-2 space-y-2">
              <h3 className="font-semibold text-sm">Notes</h3>
              {client.notes && <p className="text-sm text-muted-foreground whitespace-pre-wrap">{client.notes}</p>}
              {client.custom_notes && <p className="text-sm text-muted-foreground whitespace-pre-wrap border-t border-border pt-2">{client.custom_notes}</p>}
            </div>
          )}
          {client.custom_fields && Object.keys(client.custom_fields).filter(k => k !== "portal_pin" && k !== "portal_pin_temp" && k !== "portal_pin_temp_expiry" && client.custom_fields[k] !== null && client.custom_fields[k] !== "").length > 0 && (
            <div className="bg-card border border-border rounded-xl p-4 md:col-span-2 space-y-2">
              <h3 className="font-semibold text-sm">Custom Fields</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {Object.entries(client.custom_fields)
                  .filter(([k, v]) => !["portal_pin","portal_pin_temp","portal_pin_temp_expiry"].includes(k) && v !== null && v !== "")
                  .map(([k, v]) => (
                    <InfoRow key={k} label={k.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())} value={String(v)} />
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Contacts */}
      {tab === "contacts" && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => setEditContact({})}>+ Add Contact</Button>
          </div>
          <div className="grid gap-3">
            {contacts.length === 0 ? (
              <div className="text-center py-10 text-muted-foreground">No contacts</div>
            ) : (
              contacts.map(c => (
                <div key={c.id} className="bg-card border border-border rounded-lg p-4 hover:bg-muted/50 cursor-pointer" onDoubleClick={() => setEditContact(c)}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="font-semibold text-sm">{c.first_name} {c.last_name}</h4>
                        {c.is_primary && <span className="px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-600 text-xs font-medium">Primary</span>}
                      </div>
                      {c.job_title && <p className="text-xs text-muted-foreground mt-0.5">{c.job_title}</p>}
                      <div className="flex flex-col gap-1 mt-2">
                        {c.email && <p className="text-xs text-blue-500"><a href={`mailto:${c.email}`}>{c.email}</a></p>}
                        {c.phone && <p className="text-xs text-muted-foreground">📞 <a href={`tel:${c.phone}`} className="hover:underline" onClick={() => logOutboundCall(id, c.phone, `${c.first_name} ${c.last_name}`)}>{c.phone}</a></p>}
                        {c.mobile && <p className="text-xs text-muted-foreground">📱 <a href={`tel:${c.mobile}`} className="hover:underline" onClick={() => logOutboundCall(id, c.mobile, `${c.first_name} ${c.last_name}`)}>{c.mobile}</a></p>}
                      </div>
                      {c.notes && <p className="text-xs text-muted-foreground mt-2 whitespace-pre-wrap">{c.notes}</p>}
                    </div>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setEditContact(c)}>Edit</Button>
                      <Button variant="ghost" size="sm" className="h-7 text-xs text-red-600 hover:text-red-700" onClick={async () => {
                        if (confirm("Delete this contact?")) {
                          await base44.entities.ClientContact.delete(c.id);
                          load();
                        }
                      }}>Delete</Button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tickets */}
      {tab === "tickets" && (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border bg-muted/50">
              {[["ticket_number","Ticket #"],["title","Title"],["ticket_type","Type"],["status","Status"],["priority","Priority"],["due_date","Due"],["created_date","Created"],["updated_date","Updated"]].map(([f, h]) => (
                <th key={f} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => handleTicketSort(f)}>
                  {h}<SortIcon sort={ticketSort} field={f} />
                </th>
              ))}
            </tr></thead>
            <tbody>
              {(() => {
                const sorted = sortData(tickets, ticketSort);
                const visible = showAllTickets ? sorted : sorted.slice(0, PAGE_SIZE);
                const hidden = sorted.length - PAGE_SIZE;
                return (
                  <>
                    {sorted.length === 0 ? <tr><td colSpan={8} className="text-center py-10 text-muted-foreground">No tickets</td></tr> : visible.map(t => (
                      <tr key={t.id} className="border-b border-border hover:bg-muted/50 cursor-pointer" onClick={() => navigate(`/tickets/${t.id}`)}>
                        <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{t.ticket_number}</td>
                        <td className="px-4 py-2.5 font-medium">{t.title}</td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">{t.ticket_type}</td>
                        <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded bg-muted text-xs">{t.status}</span></td>
                        <td className="px-4 py-2.5">
                          <span className={`px-2 py-0.5 rounded text-xs ${t.priority === "Critical" ? "bg-red-500/20 text-red-600" : t.priority === "High" ? "bg-orange-500/20 text-orange-600" : "bg-muted text-muted-foreground"}`}>{t.priority}</span>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">{t.due_date ? new Date(t.due_date).toLocaleDateString("en-GB") : "-"}</td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">{t.created_date ? new Date(t.created_date).toLocaleDateString("en-GB") : "-"}</td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">{t.updated_date ? new Date(t.updated_date).toLocaleDateString("en-GB") : "-"}</td>
                      </tr>
                    ))}
                    {!showAllTickets && hidden > 0 && (
                      <tr><td colSpan={8} className="px-4 py-2">
                        <button onClick={() => setShowAllTickets(true)} className="text-xs text-blue-500 hover:underline font-medium">+{hidden} more</button>
                      </td></tr>
                    )}
                  </>
                );
              })()}
            </tbody>
          </table>
        </div>
      )}

      {/* Invoices */}
      {tab === "invoices" && (
        <div className="space-y-3">
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={generateStatement} disabled={syncing} className="border-indigo-600 text-indigo-600 hover:bg-indigo-50">
              <ScrollText className="h-3.5 w-3.5" /> Statement
            </Button>
            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => setEditInvoice({ client_id: id, client_name: client.company_name })}>+ New Invoice</Button>
          </div>
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border bg-muted/50">
                {[["invoice_number","Invoice #"],["invoice_date","Date"],["due_date","Due Date"],["status","Status"],["total","Total"],["amount_paid","Paid"]].map(([f,h]) => (
                  <th key={f} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => handleInvoiceSort(f)}>
                    {h}<SortIcon sort={invoiceSort} field={f} />
                  </th>
                ))}
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Balance</th>
                <th className="px-4 py-3" />
              </tr></thead>
              <tbody>
                {(() => {
                  const sortedInvoices = sortData(validInvoices, invoiceSort);
                  const visible = showAllInvoices ? sortedInvoices : sortedInvoices.slice(0, PAGE_SIZE);
                  const hidden = validInvoices.length - PAGE_SIZE;
                  return (
                    <>
                      {validInvoices.length === 0
                        ? <tr><td colSpan={8} className="text-center py-10 text-muted-foreground">No invoices</td></tr>
                        : visible.map((inv) => (
                        <tr key={inv.id} className={`border-b border-border hover:bg-muted/50 cursor-pointer ${!isWriteOff(inv.status) && inv.status === "Overdue" ? "bg-red-50/50 dark:bg-red-950/10" : ""}`} onClick={() => navigate(`/invoices/${inv.id}`)}>
                          <td className="px-4 py-2.5 font-mono text-xs font-medium">{inv.invoice_number}</td>
                          <td className="px-4 py-2.5 text-xs text-muted-foreground">{inv.invoice_date}</td>
                          <td className="px-4 py-2.5 text-xs text-muted-foreground">{inv.due_date || "-"}</td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`px-2 py-0.5 rounded text-xs ${
                                inv.status === "Overdue" ? "bg-red-500/20 text-red-600" :
                                inv.status === "Paid" ? "bg-green-500/20 text-green-600" :
                                inv.status === "Partial" ? "bg-yellow-500/20 text-yellow-600" :
                                "bg-muted text-muted-foreground"}`}>{inv.status}</span>
                              {(inv.custom_fields?.reminders_sent || 0) > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-xs font-semibold" title="Payment reminders sent">
                                  ✉ {inv.custom_fields.reminders_sent}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-medium">£{(inv.total || 0).toFixed(2)}</td>
                          <td className="px-4 py-2.5 text-green-600">£{(inv.amount_paid || 0).toFixed(2)}</td>
                          <td className="px-4 py-2.5 font-medium text-orange-600">{(() => {
                            const bal = Math.max(0, Math.round(((inv.total || 0) - (inv.amount_paid || 0)) * 100) / 100);
                            return `£${bal.toFixed(2)}`;
                          })()}</td>
                          <td className="px-4 py-2.5">
                            <div className="flex gap-1">
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); printInvoice(inv); }} title="Print"><Printer className="h-3.5 w-3.5" /></Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); emailInvoice(inv); }} title="Email"><Mail className="h-3.5 w-3.5" /></Button>
                              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={(e) => { e.stopPropagation(); navigate(`/invoices/${inv.id}`); }}>Edit</Button>
                              {inv.status !== "Paid" && inv.status !== "Cancelled" && Math.round(((inv.total || 0) - (inv.amount_paid || 0)) * 100) > 0 && (
                                <Button variant="ghost" size="sm" className="h-7 text-xs text-green-600 hover:text-green-700" onClick={(e) => { e.stopPropagation(); setPaymentInvoice(inv); }}>+ Pay</Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {!showAllInvoices && hidden > 0 && (
                        <tr><td colSpan={8} className="px-4 py-2">
                          <button onClick={() => setShowAllInvoices(true)} className="text-xs text-blue-500 hover:underline font-medium">+{hidden} more</button>
                        </td></tr>
                      )}
                    </>
                  );
                })()}
              </tbody>
            </table>
          </div>
          {invoices.some(inv => (inv.payments || []).length > 0) && (
            <div className="bg-card border border-border rounded-xl p-4">
              <h3 className="text-sm font-semibold text-foreground mb-3">Payment History</h3>
              <div className="space-y-2">
                {invoices
                  .flatMap(inv => (inv.payments || []).map((p, i) => ({ ...p, invoice_number: inv.invoice_number, _key: `${inv.id}_${i}` })))
                  .sort((a, b) => (b.payment_date || "").localeCompare(a.payment_date || ""))
                  .map(p => (
                  <div key={p._key} className="flex items-center justify-between text-sm border-b border-border/50 pb-2 last:border-0 last:pb-0">
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-muted-foreground w-24">{p.payment_date}</span>
                      <span className="text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground">{p.payment_type}</span>
                      <span className="text-xs text-muted-foreground">INV {p.invoice_number}</span>
                      {p.reference && <span className="text-xs text-muted-foreground italic">{p.reference}</span>}
                    </div>
                    <span className="font-semibold text-green-600">£{(Number(p.amount) || 0).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quotes */}
      {tab === "quotes" && (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border bg-muted/50">
              {["Quote #", "Title", "Date", "Status", "Total"].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {(() => {
                const visible = showAllQuotes ? quotes : quotes.slice(0, PAGE_SIZE);
                const hidden = quotes.length - PAGE_SIZE;
                return (
                  <>
                    {quotes.length === 0 ? <tr><td colSpan={5} className="text-center py-10 text-muted-foreground">No quotes</td></tr> : visible.map(q => (
                      <tr key={q.id} className="border-b border-border hover:bg-muted/50 cursor-pointer" onClick={() => setEditQuote(q)}>
                        <td className="px-4 py-2.5 font-mono text-xs">{q.quote_number}</td>
                        <td className="px-4 py-2.5 font-medium">{q.title}</td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">{q.quote_date}</td>
                        <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded bg-muted text-xs">{q.status}</span></td>
                        <td className="px-4 py-2.5 font-medium">£{(q.total || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                    {!showAllQuotes && hidden > 0 && (
                      <tr><td colSpan={5} className="px-4 py-2">
                        <button onClick={() => setShowAllQuotes(true)} className="text-xs text-blue-500 hover:underline font-medium">+{hidden} more</button>
                      </td></tr>
                    )}
                  </>
                );
              })()}
            </tbody>
          </table>
        </div>
      )}

      {/* Contracts */}
      {tab === "contracts" && (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border bg-muted/50">
              {["Contract #", "Title", "Status", "Start", "End", "Value"].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {(() => {
                const visible = showAllContracts ? contracts : contracts.slice(0, PAGE_SIZE);
                const hidden = contracts.length - PAGE_SIZE;
                return (
                  <>
                    {contracts.length === 0 ? <tr><td colSpan={6} className="text-center py-10 text-muted-foreground">No contracts</td></tr> : visible.map(c => (
                      <tr key={c.id} className="border-b border-border hover:bg-muted/50 cursor-pointer" onClick={() => setEditContract(c)}>
                        <td className="px-4 py-2.5 font-mono text-xs">{c.contract_number}</td>
                        <td className="px-4 py-2.5 font-medium">{c.title}</td>
                        <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded text-xs ${c.status === "Active" ? "bg-green-500/20 text-green-600" : "bg-muted text-muted-foreground"}`}>{c.status}</span></td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">{c.start_date}</td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">{c.end_date}</td>
                        <td className="px-4 py-2.5 font-medium">{c.value ? `£${c.value.toFixed(2)}` : "-"}</td>
                      </tr>
                    ))}
                    {!showAllContracts && hidden > 0 && (
                      <tr><td colSpan={6} className="px-4 py-2">
                        <button onClick={() => setShowAllContracts(true)} className="text-xs text-blue-500 hover:underline font-medium">+{hidden} more</button>
                      </td></tr>
                    )}
                  </>
                );
              })()}
            </tbody>
          </table>
        </div>
      )}

      {/* Assets */}
      {tab === "assets" && (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border bg-muted/50">
              {["Name", "Type", "Status", "RMM", "Services", "Serial"].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {(() => {
                const visible = showAllAssets ? assets : assets.slice(0, PAGE_SIZE);
                const hidden = assets.length - PAGE_SIZE;
                return (
                  <>
                    {assets.length === 0 ? <tr><td colSpan={6} className="text-center py-10 text-muted-foreground">No assets</td></tr> : visible.map(a => {
                      const node = a.rmm_node_id ? rmmNodes.find(n => n.node_id === a.rmm_node_id) : null;
                      const rmmStatus = node ? node.status : null;
                      return (
                        <tr key={a.id} className="border-b border-border hover:bg-muted/50 cursor-pointer" onClick={() => setEditAsset(a)}>
                          <td className="px-4 py-2.5 font-medium">{a.name}</td>
                          <td className="px-4 py-2.5 text-xs text-muted-foreground">{a.asset_type}</td>
                          <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded bg-muted text-xs">{a.status}</span></td>
                          <td className="px-4 py-2.5">
                            {a.rmm_node_id ? (
                              <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs border ${rmmStatus === "Online" ? "bg-green-500/10 text-green-600 border-green-200" : rmmStatus === "Offline" ? "bg-red-500/10 text-red-500 border-red-200" : "bg-blue-500/10 text-blue-600 border-blue-200"}`}>
                                <span className={`h-1.5 w-1.5 rounded-full ${rmmStatus === "Online" ? "bg-green-500" : rmmStatus === "Offline" ? "bg-red-500" : "bg-blue-500"}`} />
                                {rmmStatus || "RMM"}
                              </span>
                            ) : "-"}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex gap-1">
                              {a.is_monitored && <span title="Monitored" className="h-5 w-5 rounded bg-blue-500/10 text-blue-600 flex items-center justify-center text-xs">M</span>}
                              {a.managed_security && <span title="Managed Security" className="h-5 w-5 rounded bg-red-500/10 text-red-600 flex items-center justify-center text-xs">S</span>}
                              {a.managed_backup && <span title="Managed Backup" className="h-5 w-5 rounded bg-green-500/10 text-green-600 flex items-center justify-center text-xs">B</span>}
                              {a.auto_patching && <span title="Auto Patching" className="h-5 w-5 rounded bg-orange-500/10 text-orange-600 flex items-center justify-center text-xs">P</span>}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{a.serial_number || "-"}</td>
                        </tr>
                      );
                    })}
                    {!showAllAssets && hidden > 0 && (
                      <tr><td colSpan={6} className="px-4 py-2">
                        <button onClick={() => setShowAllAssets(true)} className="text-xs text-blue-500 hover:underline font-medium">+{hidden} more</button>
                      </td></tr>
                    )}
                  </>
                );
              })()}
            </tbody>
          </table>
        </div>
      )}

      {/* Recurring */}
      {tab === "recurring" && (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border bg-muted/50">
              {["Name", "Type", "Frequency", "Next Date", "Amount"].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {recurring.length === 0 ? (
                <tr><td colSpan={5} className="text-center py-10 text-muted-foreground">No recurring schedules</td></tr>
              ) : (
                recurring.map(r => (
                  <tr key={r.id} className="border-b border-border hover:bg-muted/50 cursor-pointer" onClick={() => setEditRecurring(r)}>
                    <td className="px-4 py-2.5 font-medium">{r.name || r.description || "-"}</td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{r.type || "-"}</td>
                    <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded bg-muted text-xs">{r.frequency || "-"}</span></td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{r.next_run_date ? new Date(r.next_run_date).toLocaleDateString("en-GB") : "-"}</td>
                    <td className="px-4 py-2.5 font-medium">{r.amount ? `£${Number(r.amount).toFixed(2)}` : "-"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Credentials */}
      {tab === "credentials" && (
        <ClientCredentials clientId={id} credentials={credentials} onRefresh={load} />
      )}

      {/* Comms */}
      {tab === "comms" && <ClientCommsLogTab clientId={id} />}

      {/* Security / Backup */}
      {tab === "security" && (
        <div className="bg-card border border-border rounded-xl p-5">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2 mb-4">
            <Shield className="h-4 w-4 text-blue-500" /> Security &amp; Backup Provider
          </h3>
          <AcronisClientPanel clientId={id} clientName={client.company_name} />
        </div>
      )}

      {showEdit && (
        <ClientFormModal
          client={client}
          allClients={(Array.isArray(allClients) ? allClients : []).filter(c => c.id !== id)}
          onClose={() => setShowEdit(false)}
          onSave={() => { setShowEdit(false); load(); }}
        />
      )}
      {editTicket && (
        <TicketFormModal
          ticket={editTicket?.id ? editTicket : { client_id: id }}
          clients={Array.isArray(allClients) ? allClients : []}
          onClose={() => setEditTicket(null)}
          onSave={(opts) => { load(); if (!opts?.noClose) setEditTicket(null); }}
        />
      )}
      {editInvoice && (
        <InvoiceFormModal
          invoice={editInvoice?.id ? editInvoice : null}
          client_id={editInvoice?.client_id || id}
          clients={Array.isArray(allClients) ? allClients : []}
          onClose={() => setEditInvoice(null)}
          onSave={() => { setEditInvoice(null); load(); }}
          embedded={true}
        />
      )}
      {paymentInvoice && (
        <RecordPaymentModal
          invoice={paymentInvoice}
          clients={Array.isArray(allClients) ? allClients : []}
          onClose={() => setPaymentInvoice(null)}
          onSave={() => { setPaymentInvoice(null); load(); }}
        />
      )}
      {showTakePayment && (
        <TakePaymentModal
          clients={Array.isArray(allClients) ? allClients : []}
          initialClientId={id}
          onClose={() => setShowTakePayment(false)}
          onSave={() => setShowTakePayment(false)}
        />
      )}
      {editContract && (
        <ContractFormModal
          contract={editContract}
          clients={Array.isArray(allClients) ? allClients : []}
          templates={[]}
          onClose={() => setEditContract(null)}
          onSave={() => { setEditContract(null); load(); }}
        />
      )}
      {editAsset && (
        <AssetFormModal
          asset={editAsset}
          clients={Array.isArray(allClients) ? allClients : []}
          onClose={() => setEditAsset(null)}
          onSave={() => { setEditAsset(null); load(); }}
        />
      )}
      {editContact !== null && (
        <ClientContactFormModal
          contact={editContact?.id ? editContact : null}
          clientId={id}
          onClose={() => setEditContact(null)}
          onSave={() => { setEditContact(null); load(); }}
        />
      )}
      {editRecurring && (
        <RecurringScheduleFormModal
          schedule={editRecurring}
          onClose={() => setEditRecurring(null)}
          onSave={() => { setEditRecurring(null); load(); }}
        />
      )}
      {editQuote && (
        <div onClick={() => setEditQuote(null)} className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div onClick={e => e.stopPropagation()} className="bg-card border border-border rounded-xl max-w-4xl w-full max-h-[90vh] overflow-auto">
            <button onClick={() => setEditQuote(null)} className="absolute top-4 right-4 text-muted-foreground hover:text-foreground">✕</button>
            <iframe src={`/quote/${editQuote.id}`} className="w-full h-[600px] border-none" />
          </div>
        </div>
      )}
      {showSecurityReport && (
        <ClientSecurityReportModal
          clientId={id}
          clientName={client.company_name}
          onClose={() => setShowSecurityReport(false)}
        />
      )}
      {showAddressLabel && (
        <AddressLabelModal
          entity={client}
          entityType="client"
          contacts={contacts}
          onClose={() => setShowAddressLabel(false)}
        />
      )}
      </div>
      );
      }
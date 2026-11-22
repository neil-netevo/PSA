import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { formatDate } from "@/lib/utils";
import {
  FileText, Ticket, HardDrive, RefreshCw, AlertCircle, CheckCircle,
  ChevronDown, ChevronUp, Shield, ShieldCheck, ShieldAlert,
  ShieldOff, AlertTriangle, LogOut, Eye, EyeOff,
  BarChart2, Mail, Phone, ArrowRight,
  Clock, TrendingUp, User, MessageSquare, Plus, Save,
  Trash2, UserPlus
} from "lucide-react";
import { useCompany, companyFor } from "@/lib/company";

// ─── Status helpers ───────────────────────────────────────────────────────────
const INV_STATUS = {
  Paid:      "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  Partial:   "bg-amber-500/15 text-amber-400 border-amber-500/30",
  Overdue:   "bg-red-500/15 text-red-400 border-red-500/30",
  Sent:      "bg-blue-500/15 text-blue-400 border-blue-500/30",
  Draft:     "bg-slate-500/15 text-slate-400 border-slate-500/30",
  Cancelled: "bg-slate-500/15 text-slate-400 border-slate-500/30",
};

function Badge({ label, cls }) {
  return <span className={`text-xs px-2.5 py-1 rounded-full border font-medium tracking-wide ${cls}`}>{label}</span>;
}

// ─── Invoice card ─────────────────────────────────────────────────────────────
function InvoiceCard({ invoice, pay }) {
  const [open, setOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payErr, setPayErr] = useState("");
  const payByCard = async (e) => {
    e.stopPropagation();
    setPaying(true); setPayErr("");
    const r = await base44.functions.invoke("clientPortalAuth", { action: "invoice_pay_link", client_id: pay.clientId, email: pay.email, invoice_id: invoice.id })
      .catch((x) => ({ data: { error: x?.response?.data?.error || "Card payment isn't available right now." } }));
    if (r.data?.url) window.location.href = r.data.url;
    else { setPayErr(r.data?.error || "Card payment isn't available right now."); setPaying(false); }
  };
  const canPay = !!pay?.enabled && balance >= 1 && !["Paid", "Cancelled", "Write-off", "Draft"].includes(invoice.status);
  const balance = Math.max(0, (invoice.total || 0) - (invoice.amount_paid || 0));
  const isOverdue = invoice.status === "Overdue" || (
    invoice.status !== "Paid" && invoice.status !== "Cancelled" &&
    invoice.due_date && new Date(invoice.due_date) < new Date()
  );
  const statusLabel = isOverdue && invoice.status !== "Overdue" ? "Overdue" : invoice.status;
  const statusCls = isOverdue ? "bg-red-500/15 text-red-400 border-red-500/30" : (INV_STATUS[invoice.status] || "bg-slate-500/15 text-slate-400 border-slate-500/30");

  return (
    <div className={`rounded-2xl overflow-hidden border transition-all duration-200 ${isOverdue ? "border-red-500/30 bg-gradient-to-br from-red-950/30 to-slate-900" : "border-slate-700/60 bg-slate-800/60"} backdrop-blur-sm`}>
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between p-5 text-left hover:bg-white/3 transition-colors">
        <div className="flex items-center gap-4">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${isOverdue ? "bg-red-500/20" : "bg-blue-500/15"}`}>
            <FileText className={`h-5 w-5 ${isOverdue ? "text-red-400" : "text-blue-400"}`} />
          </div>
          <div>
            <p className="text-white font-semibold">{invoice.invoice_number}</p>
            <p className="text-slate-400 text-xs mt-0.5">
              Issued {formatDate(invoice.invoice_date)}{invoice.due_date && <span> · Due <span className={isOverdue ? "text-red-400 font-medium" : ""}>{formatDate(invoice.due_date)}</span></span>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right hidden sm:block">
            <p className="text-white font-bold text-lg">£{(invoice.total || 0).toFixed(2)}</p>
            {balance > 0 && <p className="text-red-400 text-xs font-medium">Balance: £{balance.toFixed(2)}</p>}
          </div>
          <Badge label={statusLabel} cls={statusCls} />
          <div className="text-slate-500">{open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</div>
        </div>
      </button>
      {open && (
        <div className="border-t border-slate-700/50 p-5 space-y-4">
          {(invoice.items || []).length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-slate-500 text-xs border-b border-slate-700/50">
                    <th className="text-left pb-3 font-medium">Description</th>
                    <th className="text-center pb-3 font-medium w-16">Qty</th>
                    <th className="text-right pb-3 font-medium w-24">Unit</th>
                    <th className="text-right pb-3 font-medium w-24">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/30">
                  {invoice.items.map((item, i) => (
                    <tr key={i}>
                      <td className="py-2.5 text-slate-300">{item.description || item.name}</td>
                      <td className="py-2.5 text-center text-slate-400">{item.quantity || item.qty || 1}</td>
                      <td className="py-2.5 text-right text-slate-400">£{parseFloat(item.unit_price || item.price || 0).toFixed(2)}</td>
                      <td className="py-2.5 text-right text-white font-medium">£{parseFloat(item.total || (item.unit_price || item.price || 0) * (item.quantity || item.qty || 1)).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex justify-end">
            <div className="space-y-1.5 text-sm min-w-48">
              <div className="flex justify-between gap-8 text-slate-400"><span>Subtotal</span><span>£{(invoice.subtotal || 0).toFixed(2)}</span></div>
              {Number(invoice.vat_amount) > 0 && <div className="flex justify-between gap-8 text-slate-400"><span>VAT</span><span>£{(invoice.vat_amount || 0).toFixed(2)}</span></div>}
              <div className="flex justify-between gap-8 text-white font-bold text-base pt-1 border-t border-slate-700/50"><span>Total</span><span>£{(invoice.total || 0).toFixed(2)}</span></div>
              {(invoice.amount_paid || 0) > 0 && <div className="flex justify-between gap-8 text-emerald-400"><span>Paid</span><span>£{(invoice.amount_paid || 0).toFixed(2)}</span></div>}
            </div>
          </div>
          {invoice.notes && <p className="text-xs text-slate-400 bg-slate-700/30 rounded-xl p-3 border border-slate-700/40">{invoice.notes}</p>}
        </div>
      )}
      {canPay && (
        <div className="border-t border-slate-700/50 px-5 py-3 flex items-center justify-end gap-3 flex-wrap">
          {payErr && <p className="text-xs text-red-400 mr-auto">{payErr}</p>}
          <button onClick={payByCard} disabled={paying} className="text-sm font-semibold rounded-xl px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-60">
            {paying ? "Opening secure payment…" : `Pay £${balance.toFixed(2)} by card`}
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Ticket card ──────────────────────────────────────────────────────────────
function TicketCard({ ticket, clientId, portalEmail, assets, invoices }) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState(null);
  const [loadingNotes, setLoadingNotes] = useState(false);

  const isResolved = ["Resolved", "Closed", "Cancelled"].includes(ticket.status);
  const priorityConfig = {
    Critical: { cls: "bg-red-500/15 text-red-400 border-red-500/30" },
    High: { cls: "bg-orange-500/15 text-orange-400 border-orange-500/30" },
    Normal: { cls: "bg-slate-500/15 text-slate-400 border-slate-500/30" },
    Medium: { cls: "bg-slate-500/15 text-slate-400 border-slate-500/30" },
    Low: { cls: "bg-slate-500/15 text-slate-400 border-slate-500/30" },
  };
  const pc = priorityConfig[ticket.priority] || priorityConfig.Normal;

  const linkedAsset = assets?.find(a => a.id === ticket.asset_id);
  const linkedInvoices = invoices?.filter(i => i.ticket_id === ticket.id || i.source_id === ticket.id) || [];

  const handleOpen = async () => {
    const newOpen = !open;
    setOpen(newOpen);
    if (newOpen && notes === null) {
      setLoadingNotes(true);
      const res = await base44.functions.invoke('clientPortalAuth', {
        action: 'get_ticket_notes', client_id: clientId, email: portalEmail, ticket_id: ticket.id
      });
      if (res.data?.success) {
        const all = res.data.notes || [];
        // Collection notes first, then by date desc
        const normalize = s => (s || '').toLowerCase().replace(/[\s_-]/g, '');
        const isCollection = n => normalize(n.workflow_status).includes('readyfor') || normalize(n.workflow_status).includes('collection') || normalize(n.workflow_status).includes('ready');
        const collectionNotes = all.filter(isCollection);
        const otherNotes = all.filter(n => !isCollection(n));
        setNotes([...collectionNotes, ...otherNotes]);
      } else {
        setNotes([]);
      }
      setLoadingNotes(false);
    }
  };

  const stripHtml = (html) => html ? html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim() : '';

  return (
    <div className="rounded-2xl overflow-hidden border border-slate-700/60 bg-slate-800/60 backdrop-blur-sm transition-all duration-200">
      <button onClick={handleOpen} className="w-full flex items-center justify-between p-5 text-left hover:bg-white/3 transition-colors">
        <div className="flex items-center gap-4">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${isResolved ? "bg-emerald-500/15" : "bg-blue-500/15"}`}>
            <Ticket className={`h-5 w-5 ${isResolved ? "text-emerald-400" : "text-blue-400"}`} />
          </div>
          <div>
            <p className="text-white font-semibold">{ticket.title}</p>
            <p className="text-slate-400 text-xs mt-0.5">#{ticket.ticket_number} · {ticket.ticket_type}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Badge label={ticket.priority} cls={pc.cls} />
          <Badge label={ticket.status} cls="bg-slate-500/15 text-slate-300 border-slate-600/40" />
          <div className="text-slate-500">{open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</div>
        </div>
      </button>
      {open && (
        <div className="border-t border-slate-700/50 p-5 space-y-4">
          {ticket.description && <p className="text-sm text-slate-300 leading-relaxed">{ticket.description}</p>}
          
          {/* Meta info */}
          <div className="flex flex-wrap gap-5 text-xs text-slate-500">
            {ticket.assigned_to && <span>Engineer: <span className="text-slate-300">{ticket.assigned_to}</span></span>}
            {ticket.due_date && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />Due: <span className="text-slate-300">{new Date(ticket.due_date).toLocaleDateString("en-GB")}</span></span>}
            {ticket.created_date && <span>Opened: <span className="text-slate-300">{new Date(ticket.created_date).toLocaleDateString("en-GB")}</span></span>}
            {ticket.resolved_date && <span className="flex items-center gap-1"><CheckCircle className="h-3 w-3 text-emerald-400" />Resolved: <span className="text-slate-300">{new Date(ticket.resolved_date).toLocaleDateString("en-GB")}</span></span>}
          </div>

          {/* Linked asset */}
          {linkedAsset && (
            <div className="bg-cyan-500/10 border border-cyan-500/20 rounded-xl p-3 flex items-center gap-3">
              <HardDrive className="h-4 w-4 text-cyan-400 flex-shrink-0" />
              <div>
                <p className="text-xs text-cyan-300 font-semibold">Device</p>
                <p className="text-sm text-white">{linkedAsset.name}</p>
                {linkedAsset.model && <p className="text-xs text-slate-400">{linkedAsset.manufacturer} {linkedAsset.model}</p>}
                {linkedAsset.serial_number && <p className="text-xs text-slate-500 font-mono">S/N: {linkedAsset.serial_number}</p>}
              </div>
            </div>
          )}

          {/* Linked invoices */}
          {linkedInvoices.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs text-slate-500 font-semibold uppercase tracking-wider">Invoices</p>
              {linkedInvoices.map(inv => (
                <div key={inv.id} className="flex items-center justify-between bg-slate-700/30 rounded-xl px-3 py-2">
                  <span className="text-sm text-white font-medium">{inv.invoice_number}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-slate-300">£{(inv.total || 0).toFixed(2)}</span>
                    <Badge label={inv.status} cls={INV_STATUS[inv.status] || "bg-slate-500/15 text-slate-400 border-slate-500/30"} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Public notes */}
          <div>
            <p className="text-xs text-slate-500 font-semibold uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <MessageSquare className="h-3.5 w-3.5" /> Updates & Notes
            </p>
            {loadingNotes && <p className="text-xs text-slate-500 py-2">Loading notes…</p>}
            {!loadingNotes && notes !== null && notes.length === 0 && (
              <p className="text-xs text-slate-600 italic">No public updates yet.</p>
            )}
            {!loadingNotes && notes && notes.length > 0 && (
              <div className="space-y-2">
                {notes.map((n, i) => {
                  const normalize = s => (s || '').toLowerCase().replace(/[\s_-]/g, '');
                  const isCollection = normalize(n.workflow_status).includes('readyfor') || normalize(n.workflow_status).includes('collection') || normalize(n.workflow_status).includes('ready');
                  const content = n.is_rich_text ? stripHtml(n.content) : (n.content || '');
                  return (
                    <div key={n.id || i} className={`rounded-xl p-3 border ${isCollection ? 'bg-green-500/10 border-green-500/30' : 'bg-slate-700/30 border-slate-700/40'}`}>
                      <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                        <div className="flex items-center gap-2">
                          {isCollection && <span className="text-xs font-bold text-green-400">✓ Ready for Collection</span>}
                          {n.workflow_status && !isCollection && <span className="text-xs text-blue-400 font-medium">{n.workflow_status}</span>}
                          {n.author_name && <span className="text-xs text-slate-500">{n.author_name}</span>}
                        </div>
                        <span className="text-xs text-slate-600">{new Date(n.created_date).toLocaleDateString("en-GB", { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                      <p className="text-sm text-slate-300 leading-relaxed">{content}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Asset card ───────────────────────────────────────────────────────────────
function AssetCard({ asset }) {
  const [open, setOpen] = useState(false);
  const isWarrantyExpired = asset.warranty_expiry && new Date(asset.warranty_expiry) < new Date();
  const statusCls = {
    Active: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    "In Repair": "bg-amber-500/15 text-amber-400 border-amber-500/30",
  }[asset.status] || "bg-slate-500/15 text-slate-400 border-slate-500/30";

  return (
    <div className="rounded-2xl overflow-hidden border border-slate-700/60 bg-slate-800/60 backdrop-blur-sm">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between p-5 text-left hover:bg-white/3 transition-colors">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 flex items-center justify-center flex-shrink-0">
            <HardDrive className="h-5 w-5 text-cyan-400" />
          </div>
          <div>
            <p className="text-white font-semibold">{asset.name}</p>
            <p className="text-slate-400 text-xs mt-0.5">{[asset.asset_type, asset.manufacturer, asset.model].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Badge label={asset.status} cls={statusCls} />
          <div className="text-slate-500">{open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</div>
        </div>
      </button>
      {open && (
        <div className="border-t border-slate-700/50 p-5 space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            {asset.serial_number && <div className="bg-slate-700/30 rounded-xl p-3"><p className="text-slate-500 text-xs mb-1">Serial Number</p><p className="text-slate-200 font-mono text-xs">{asset.serial_number}</p></div>}
            {asset.asset_tag && <div className="bg-slate-700/30 rounded-xl p-3"><p className="text-slate-500 text-xs mb-1">Asset Tag</p><p className="text-slate-200">{asset.asset_tag}</p></div>}
            {asset.location && <div className="bg-slate-700/30 rounded-xl p-3"><p className="text-slate-500 text-xs mb-1">Location</p><p className="text-slate-200">{asset.location}</p></div>}
            {asset.warranty_expiry && <div className={`bg-slate-700/30 rounded-xl p-3 ${isWarrantyExpired ? "border border-red-500/30" : ""}`}><p className="text-slate-500 text-xs mb-1">Warranty</p><p className={`text-xs font-medium ${isWarrantyExpired ? "text-red-400" : "text-slate-200"}`}>{new Date(asset.warranty_expiry).toLocaleDateString("en-GB")}{isWarrantyExpired ? " · Expired" : ""}</p></div>}
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {asset.is_monitored && <span className="text-xs px-2.5 py-1 rounded-full bg-blue-500/10 text-blue-300 border border-blue-500/20 font-medium">RMM Monitored</span>}
            {asset.managed_security && <span className="text-xs px-2.5 py-1 rounded-full bg-red-500/10 text-red-300 border border-red-500/20 font-medium">Managed Security</span>}
            {asset.managed_backup && <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 font-medium">Managed Backup</span>}
            {asset.auto_patching && <span className="text-xs px-2.5 py-1 rounded-full bg-orange-500/10 text-orange-300 border border-orange-500/20 font-medium">Auto Patching</span>}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Quote card ───────────────────────────────────────────────────────────────
const QUOTE_STATUS = {
  Draft:    "bg-slate-500/15 text-slate-400 border-slate-500/30",
  Sent:     "bg-blue-500/15 text-blue-400 border-blue-500/30",
  Approved: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  Rejected: "bg-red-500/15 text-red-400 border-red-500/30",
  Expired:  "bg-amber-500/15 text-amber-400 border-amber-500/30",
};

function QuoteCard({ quote }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl overflow-hidden border border-slate-700/60 bg-slate-800/60 backdrop-blur-sm">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between p-5 text-left hover:bg-white/3 transition-colors">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-purple-500/15 flex items-center justify-center flex-shrink-0">
            <FileText className="h-5 w-5 text-purple-400" />
          </div>
          <div>
            <p className="text-white font-semibold">{quote.quote_number || `Quote`}</p>
            <p className="text-slate-400 text-xs mt-0.5">{quote.title || ''}{quote.created_date ? ` · ${new Date(quote.created_date).toLocaleDateString("en-GB")}` : ''}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-white font-bold hidden sm:block">£{(quote.total || 0).toFixed(2)}</span>
          <Badge label={quote.status || 'Draft'} cls={QUOTE_STATUS[quote.status] || QUOTE_STATUS.Draft} />
          <div className="text-slate-500">{open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</div>
        </div>
      </button>
      {open && (
        <div className="border-t border-slate-700/50 p-5 space-y-3">
          {quote.notes && <p className="text-sm text-slate-300">{quote.notes}</p>}
          <div className="flex justify-end">
            <div className="space-y-1 text-sm min-w-40">
              {quote.subtotal != null && <div className="flex justify-between gap-6 text-slate-400"><span>Subtotal</span><span>£{(quote.subtotal || 0).toFixed(2)}</span></div>}
              {Number(quote.vat_amount) > 0 && <div className="flex justify-between gap-6 text-slate-400"><span>VAT</span><span>£{(quote.vat_amount || 0).toFixed(2)}</span></div>}
              <div className="flex justify-between gap-6 text-white font-bold pt-1 border-t border-slate-700/50"><span>Total</span><span>£{(quote.total || 0).toFixed(2)}</span></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── My Details tab ───────────────────────────────────────────────────────────
function MyDetailsTab({ client, clientId, portalEmail, onClientUpdated }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");

  const [contacts, setContacts] = useState([]);
  const [loadingContacts, setLoadingContacts] = useState(true);
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContact, setNewContact] = useState({ first_name: '', last_name: '', email: '', phone: '', mobile: '', job_title: '' });
  const [addingContact, setAddingContact] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteSent, setDeleteSent] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    base44.functions.invoke('clientPortalAuth', { action: 'get_contacts', client_id: clientId, email: portalEmail })
      .then(res => { if (res.data?.success) setContacts(res.data.contacts || []); })
      .finally(() => setLoadingContacts(false));
  }, [clientId]);

  const startEdit = () => {
    setForm({
      company_name: client.company_name || '',
      first_name: client.first_name || '',
      last_name: client.last_name || '',
      phone: client.phone || '',
      mobile: client.mobile || '',
      address_line1: client.address_line1 || '',
      address_line2: client.address_line2 || '',
      city: client.city || '',
      county: client.county || '',
      postcode: client.postcode || '',
    });
    setEditing(true);
    setSaveMsg('');
  };

  const handleSave = async () => {
    setSaving(true);
    const res = await base44.functions.invoke('clientPortalAuth', { action: 'update_client', client_id: clientId, email: portalEmail, updates: form });
    if (res.data?.success) {
      onClientUpdated(res.data.client);
      setEditing(false);
      setSaveMsg('Details updated successfully.');
      setTimeout(() => setSaveMsg(''), 3000);
    }
    setSaving(false);
  };

  const handleAddContact = async () => {
    if (!newContact.first_name && !newContact.last_name) return;
    setAddingContact(true);
    const res = await base44.functions.invoke('clientPortalAuth', { action: 'add_contact', client_id: clientId, email: portalEmail, contact: newContact });
    if (res.data?.success) {
      setContacts(prev => [...prev, res.data.contact]);
      setNewContact({ first_name: '', last_name: '', email: '', phone: '', mobile: '', job_title: '' });
      setShowAddContact(false);
    }
    setAddingContact(false);
  };

  const handleRequestDeletion = async () => {
    setDeleting(true);
    await base44.functions.invoke('clientPortalAuth', { action: 'request_deletion', client_id: clientId, email: portalEmail });
    setDeleting(false);
    setDeleteSent(true);
    setShowDeleteConfirm(false);
  };

  const field = (label, key, type = 'text') => (
    <div>
      <label className="block text-xs text-slate-500 mb-1">{label}</label>
      {editing
        ? <input type={type} value={form[key] || ''} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
            className="w-full bg-slate-900/60 border border-slate-600/60 text-white rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-500 transition-all" />
        : <p className="text-sm text-slate-300 py-1">{client[key] || <span className="text-slate-600 italic">Not set</span>}</p>
      }
    </div>
  );

  const addr = [client.address_line1, client.address_line2, client.city, client.county, client.postcode].filter(Boolean).join(", ");

  return (
    <div className="space-y-6">

      {/* Client info card */}
      <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2"><User className="h-4 w-4 text-blue-400" />Account Details</h3>
          {!editing
            ? <button onClick={startEdit} className="text-xs text-blue-400 hover:text-blue-300 border border-blue-500/30 rounded-xl px-3 py-1.5 transition-colors">Edit</button>
            : <div className="flex gap-2">
                <button onClick={() => setEditing(false)} className="text-xs text-slate-400 hover:text-white border border-slate-700 rounded-xl px-3 py-1.5">Cancel</button>
                <button onClick={handleSave} disabled={saving} className="text-xs text-white bg-blue-600 hover:bg-blue-500 rounded-xl px-3 py-1.5 flex items-center gap-1.5 disabled:opacity-50">
                  <Save className="h-3 w-3" />{saving ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
          }
        </div>
        {saveMsg && <p className="text-xs text-emerald-400 mb-3 flex items-center gap-1.5"><CheckCircle className="h-3.5 w-3.5" />{saveMsg}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {field('Company / Name', 'company_name')}
          {field('First Name', 'first_name')}
          {field('Last Name', 'last_name')}
          {field('Phone', 'phone', 'tel')}
          {field('Mobile', 'mobile', 'tel')}
          {field('Address Line 1', 'address_line1')}
          {field('Address Line 2', 'address_line2')}
          {field('Town / City', 'city')}
          {field('County', 'county')}
          {field('Postcode', 'postcode')}
        </div>
        {!editing && (
          <div className="mt-3 pt-3 border-t border-slate-700/50 text-xs text-slate-500 flex items-center gap-1.5">
            <Mail className="h-3.5 w-3.5" />{portalEmail}
          </div>
        )}
      </div>

      {/* Contacts */}
      <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2"><UserPlus className="h-4 w-4 text-purple-400" />Contacts</h3>
          <button onClick={() => setShowAddContact(v => !v)} className="text-xs text-purple-400 hover:text-purple-300 border border-purple-500/30 rounded-xl px-3 py-1.5 flex items-center gap-1.5">
            <Plus className="h-3 w-3" /> Add Contact
          </button>
        </div>

        {showAddContact && (
          <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-4 mb-4 space-y-3">
            <p className="text-xs text-slate-400 font-semibold uppercase tracking-wide">New Contact</p>
            <div className="grid grid-cols-2 gap-3">
              {[['First Name','first_name'],['Last Name','last_name'],['Email','email'],['Phone','phone'],['Mobile','mobile'],['Job Title','job_title']].map(([label, key]) => (
                <div key={key}>
                  <label className="block text-xs text-slate-500 mb-1">{label}</label>
                  <input value={newContact[key]} onChange={e => setNewContact(c => ({ ...c, [key]: e.target.value }))}
                    className="w-full bg-slate-800 border border-slate-600/60 text-white rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={() => setShowAddContact(false)} className="text-xs text-slate-400 border border-slate-700 rounded-xl px-3 py-1.5">Cancel</button>
              <button onClick={handleAddContact} disabled={addingContact || (!newContact.first_name && !newContact.last_name)}
                className="text-xs text-white bg-purple-600 hover:bg-purple-500 rounded-xl px-3 py-1.5 disabled:opacity-50 flex items-center gap-1.5">
                <Plus className="h-3 w-3" />{addingContact ? 'Adding…' : 'Add Contact'}
              </button>
            </div>
          </div>
        )}

        {loadingContacts
          ? <p className="text-xs text-slate-500">Loading contacts…</p>
          : contacts.length === 0
            ? <p className="text-xs text-slate-600 italic">No contacts added yet.</p>
            : <div className="space-y-2">
                {contacts.map(c => (
                  <div key={c.id} className="bg-slate-700/30 rounded-xl p-3">
                    <p className="text-sm text-white font-medium">{[c.first_name, c.last_name].filter(Boolean).join(' ')}</p>
                    {c.job_title && <p className="text-xs text-slate-400">{c.job_title}</p>}
                    <div className="flex flex-wrap gap-3 mt-1">
                      {c.email && <span className="text-xs text-slate-400 flex items-center gap-1"><Mail className="h-3 w-3" />{c.email}</span>}
                      {(c.phone || c.mobile) && <span className="text-xs text-slate-400 flex items-center gap-1"><Phone className="h-3 w-3" />{c.phone || c.mobile}</span>}
                    </div>
                  </div>
                ))}
              </div>
        }
      </div>

      {/* Danger zone */}
      <div className="bg-red-950/20 border border-red-500/20 rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-red-400 flex items-center gap-2 mb-2"><AlertTriangle className="h-4 w-4" />Remove My Data</h3>
        <p className="text-xs text-slate-400 leading-relaxed mb-4">
          You can request that we delete your account and all associated data. Please be aware this will remove your entire repair history, invoices, and warranty records — making it harder for us to service your devices in future. This cannot be undone.
        </p>
        {deleteSent
          ? <div className="flex items-center gap-2 text-emerald-400 text-xs bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-4 py-3">
              <CheckCircle className="h-4 w-4 flex-shrink-0" />
              Request submitted. We've emailed you with next steps. Please contact us directly to confirm.
            </div>
          : !showDeleteConfirm
            ? <button onClick={() => setShowDeleteConfirm(true)} className="text-xs text-red-400 hover:text-red-300 border border-red-500/30 hover:border-red-500/60 rounded-xl px-4 py-2 transition-colors flex items-center gap-1.5">
                <Trash2 className="h-3.5 w-3.5" /> Request Account Deletion
              </button>
            : <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 space-y-3">
                <p className="text-sm text-red-300 font-semibold">Are you sure?</p>
                <p className="text-xs text-slate-400">We'll send a confirmation email to <span className="text-white">{portalEmail}</span> and our team will contact you to process your request.</p>
                <div className="flex gap-2">
                  <button onClick={() => setShowDeleteConfirm(false)} className="text-xs text-slate-400 border border-slate-700 rounded-xl px-3 py-1.5">Cancel</button>
                  <button onClick={handleRequestDeletion} disabled={deleting} className="text-xs text-white bg-red-600 hover:bg-red-700 rounded-xl px-3 py-1.5 flex items-center gap-1.5 disabled:opacity-50">
                    <Trash2 className="h-3 w-3" />{deleting ? 'Sending…' : 'Yes, send deletion request'}
                  </button>
                </div>
              </div>
        }
      </div>
    </div>
  );
}

// ─── PIN input boxes ──────────────────────────────────────────────────────────
function PinBoxes({ pin, setPin, error, showPin, inputsRef }) {
  const handleChange = (i, val) => {
    const cleaned = val.replace(/\D/g, "").slice(-1);
    const next = [...pin];
    next[i] = cleaned;
    setPin(next);
    if (cleaned && i < 3) inputsRef.current[i + 1]?.focus();
  };
  const handleKeyDown = (i, e) => {
    if (e.key === "Backspace" && !pin[i] && i > 0) inputsRef.current[i - 1]?.focus();
  };
  return (
    <div className="flex justify-center gap-3">
      {pin.map((digit, i) => (
        <input
          key={i}
          ref={el => inputsRef.current[i] = el}
          type={showPin ? "text" : "password"}
          inputMode="numeric"
          value={digit}
          onChange={e => handleChange(i, e.target.value)}
          onKeyDown={e => handleKeyDown(i, e)}
          maxLength={1}
          className={`w-14 h-16 text-center text-2xl font-bold rounded-2xl border-2 bg-slate-800/80 text-white focus:outline-none transition-all duration-150 ${digit ? "border-blue-500 shadow-lg shadow-blue-500/20" : "border-slate-600"} ${error ? "border-red-500" : ""}`}
        />
      ))}
    </div>
  );
}

// ─── Portal logo: the logo from Settings → Company Details (the Netevo shield if none),
// shown large on a white card so a dark wordmark reads on the dark page. Waits for the
// company settings before showing anything, so it never starts as one image and swaps. ───
const PORTAL_LOGO = "/icon-512.png";
function PortalLogo() {
  const [src, setSrc] = useState(null);
  const [name, setName] = useState("");
  useEffect(() => {
    let live = true;
    companyFor().then((c) => { if (live) { setSrc(c.company_logo_url || PORTAL_LOGO); setName(c.company_trading_name || c.company_name || ""); } })
      .catch(() => live && setSrc(PORTAL_LOGO));
    return () => { live = false; };
  }, []);
  return (
    <div className="h-28 mb-5 flex items-center justify-center">
      {src && (
        <div className="keep-light bg-white rounded-2xl px-6 py-4 shadow-2xl shadow-blue-500/20 animate-in fade-in duration-300">
          <img src={src} alt={name || "Logo"} onError={() => src !== PORTAL_LOGO && setSrc(PORTAL_LOGO)}
            className="h-20 w-auto max-w-[280px] object-contain" />
        </div>
      )}
    </div>
  );
}

// ─── Email entry screen ───────────────────────────────────────────────────────
function EmailEntryScreen({ onConfirm }) {
  const co = useCompany();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!email.trim() || !email.includes("@")) { setError("Please enter a valid email address."); return; }
    onConfirm(email.trim().toLowerCase());
  };

  return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4">
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/8 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-indigo-600/6 rounded-full blur-3xl" />
      </div>
      <div className="w-full max-w-sm relative">
        <div className="flex flex-col items-center mb-10">
          <PortalLogo />
          <h1 className="text-white text-2xl font-bold tracking-tight">Client Portal</h1>
          <p className="text-slate-400 text-sm mt-1.5">{co.company_name}</p>
        </div>
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-7 shadow-2xl backdrop-blur-xl">
          <h2 className="text-white font-semibold text-lg mb-1">Welcome back</h2>
          <p className="text-slate-400 text-sm mb-6">Enter your email address to access your account</p>
          {error && (
            <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 mb-4">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />{error}
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input type="email" value={email} onChange={e => { setEmail(e.target.value); setError(""); }}
                placeholder="your@email.com" autoFocus required
                className="w-full bg-slate-900/60 border border-slate-600/60 text-white rounded-xl pl-11 pr-4 py-3.5 text-sm focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-all placeholder:text-slate-600" />
            </div>
            <button type="submit" disabled={!email.trim()}
              className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold rounded-xl py-3.5 transition-all duration-200 flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20">
              Continue <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
        <p className="text-center text-slate-600 text-xs mt-6">
          Need help? <a href={`mailto:${co.company_support_email}`} className="text-slate-400 hover:text-white transition-colors">Contact support</a>
        </p>
      </div>
    </div>
  );
}

// ─── PIN login screen ─────────────────────────────────────────────────────────
function PinLoginScreen({ email, onSuccess, onBack, fromQR }) {
  const co = useCompany();
  const [screen, setScreen] = useState("login");
  const [pin, setPin] = useState(["", "", "", ""]);
  const [newPin, setNewPin] = useState(["", "", "", ""]);
  const [confirmPin, setConfirmPin] = useState(["", "", "", ""]);
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resetEmail, setResetEmail] = useState(email || "");
  const [pendingClientId, setPendingClientId] = useState(null);
  const [pendingClientName, setPendingClientName] = useState(null);
  const [verifiedPin, setVerifiedPin] = useState("");
  const [checking, setChecking] = useState(fromQR);
  const [hasPin, setHasPin] = useState(true);
  const inputs = useRef([]);
  const newInputs = useRef([]);
  const confirmInputs = useRef([]);

  useEffect(() => {
    if (!fromQR || !email) return;
    base44.functions.invoke("clientPortalAuth", { action: "check_account", email })
      .then(res => {
        if (res.data?.exists) {
          setHasPin(res.data.has_pin);
          if (!res.data.has_pin) setScreen("setup_sent");
        } else {
          setError("No account found for this email. Please contact support.");
        }
        setChecking(false);
      })
      .catch(() => setChecking(false));
  }, [fromQR, email]);

  if (checking) return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center">
      <div className="w-8 h-8 border-4 border-slate-700 border-t-blue-500 rounded-full animate-spin" />
    </div>
  );

  const handleLogin = async (e) => {
    e.preventDefault();
    const code = pin.join("");
    if (code.length < 4) { setError("Please enter your 4-digit PIN."); return; }
    setLoading(true); setError("");
    const res = await base44.functions.invoke("clientPortalAuth", { action: "verify_pin", pin: code, email });
    if (res.data?.success) {
      if (res.data.must_change_pin) {
        setPendingClientId(res.data.client_id);
        setPendingClientName(res.data.client_name);
        setVerifiedPin(code);
        setPin(["", "", "", ""]);
        setScreen("set_new_pin");
      } else {
        onSuccess(res.data.client_id, res.data.client_name);
      }
    } else {
      setError(res.data?.error || "Invalid PIN. Please try again.");
      setPin(["", "", "", ""]);
      setTimeout(() => inputs.current[0]?.focus(), 100);
    }
    setLoading(false);
  };

  const handleRequestReset = async (e) => {
    e.preventDefault();
    setLoading(true); setError("");
    await base44.functions.invoke("clientPortalAuth", { action: "request_pin_reset", email: resetEmail.trim() });
    setLoading(false);
    setScreen("forgot_sent");
  };

  const handleSetNewPin = async (e) => {
    e.preventDefault();
    const np = newPin.join(""), cp = confirmPin.join("");
    if (np.length < 4) { setError("Please enter a 4-digit PIN."); return; }
    if (np !== cp) { setError("PINs do not match."); setConfirmPin(["", "", "", ""]); confirmInputs.current[0]?.focus(); return; }
    setLoading(true); setError("");
    const res = await base44.functions.invoke("clientPortalAuth", { action: "set_new_pin", client_id: pendingClientId, new_pin: np, current_pin: verifiedPin, email });
    if (res.data?.success) {
      onSuccess(pendingClientId, pendingClientName);
    } else {
      setError(res.data?.error || "Failed to set PIN.");
    }
    setLoading(false);
  };

  const BgDecor = () => (
    <div className="fixed inset-0 overflow-hidden pointer-events-none">
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/8 rounded-full blur-3xl" />
      <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-indigo-600/6 rounded-full blur-3xl" />
    </div>
  );

  const Brand = () => (
    <div className="flex flex-col items-center mb-10">
      <PortalLogo />
      <h1 className="text-white text-2xl font-bold tracking-tight">Client Portal</h1>
      <p className="text-slate-400 text-sm mt-1.5">{email}</p>
    </div>
  );

  if (screen === "setup_sent") return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4"><BgDecor />
      <div className="w-full max-w-sm relative"><Brand />
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-7 shadow-2xl backdrop-blur-xl text-center space-y-5">
          <div className="h-16 w-16 rounded-2xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center mx-auto"><Mail className="h-8 w-8 text-blue-400" /></div>
          <div><p className="text-white font-semibold text-lg">Check your email</p><p className="text-slate-400 text-sm mt-2 leading-relaxed">We've sent a setup PIN to <span className="text-white font-medium">{email}</span>.</p></div>
          <button onClick={() => setScreen("login")} className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl py-3.5 transition-all">Enter Setup PIN</button>
        </div>
      </div>
    </div>
  );

  if (screen === "forgot") return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4"><BgDecor />
      <div className="w-full max-w-sm relative"><Brand />
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-7 shadow-2xl backdrop-blur-xl space-y-5">
          <div><h2 className="text-white font-semibold text-lg">Reset your PIN</h2><p className="text-slate-400 text-sm mt-1">We'll send a temporary PIN to your email address.</p></div>
          {error && <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3"><AlertCircle className="h-4 w-4 flex-shrink-0" />{error}</div>}
          <form onSubmit={handleRequestReset} className="space-y-3">
            <div className="relative"><Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input type="email" value={resetEmail} onChange={e => { setResetEmail(e.target.value); setError(""); }} placeholder="your@email.com" required
                className="w-full bg-slate-900/60 border border-slate-600/60 text-white rounded-xl pl-11 pr-4 py-3.5 text-sm focus:outline-none focus:border-blue-500 transition-all placeholder:text-slate-600" />
            </div>
            <button type="submit" disabled={loading || !resetEmail.trim()} className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-semibold rounded-xl py-3.5 transition-all">{loading ? "Sending…" : "Send Reset PIN"}</button>
            <button type="button" onClick={() => { setScreen("login"); setError(""); }} className="w-full text-slate-400 hover:text-white text-sm py-2 transition-colors">← Back to login</button>
          </form>
        </div>
      </div>
    </div>
  );

  if (screen === "forgot_sent") return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4"><BgDecor />
      <div className="w-full max-w-sm relative"><Brand />
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-7 shadow-2xl backdrop-blur-xl text-center space-y-5">
          <div className="h-16 w-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto"><CheckCircle className="h-8 w-8 text-emerald-400" /></div>
          <div><p className="text-white font-semibold text-lg">Check your email</p><p className="text-slate-400 text-sm mt-2 leading-relaxed">A temporary PIN has been sent to <span className="text-white font-medium">{resetEmail}</span>.</p></div>
          <button onClick={() => { setScreen("login"); setPin(["", "", "", ""]); setError(""); }} className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl py-3.5 transition-all">Enter Temporary PIN</button>
        </div>
      </div>
    </div>
  );

  if (screen === "set_new_pin") return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4"><BgDecor />
      <div className="w-full max-w-sm relative"><Brand />
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-7 shadow-2xl backdrop-blur-xl space-y-6">
          <div><h2 className="text-white font-semibold text-lg">Set a new PIN</h2><p className="text-slate-400 text-sm mt-1">Choose a secure 4-digit PIN for your portal access.</p></div>
          <form onSubmit={handleSetNewPin} className="space-y-5">
            <div className="space-y-2"><p className="text-xs text-slate-500 text-center uppercase tracking-widest font-medium">New PIN</p><PinBoxes pin={newPin} setPin={p => { setNewPin(p); setError(""); }} error={!!error} showPin={showPin} inputsRef={newInputs} /></div>
            <div className="space-y-2"><p className="text-xs text-slate-500 text-center uppercase tracking-widest font-medium">Confirm PIN</p><PinBoxes pin={confirmPin} setPin={p => { setConfirmPin(p); setError(""); }} error={!!error} showPin={showPin} inputsRef={confirmInputs} /></div>
            <button type="button" onClick={() => setShowPin(s => !s)} className="w-full flex items-center justify-center gap-1.5 text-xs text-slate-500 hover:text-slate-300 transition-colors">{showPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}{showPin ? "Hide digits" : "Show digits"}</button>
            {error && <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3"><AlertCircle className="h-4 w-4 flex-shrink-0" />{error}</div>}
            <button type="submit" disabled={loading || newPin.join("").length < 4 || confirmPin.join("").length < 4} className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-semibold rounded-xl py-3.5 transition-all shadow-lg shadow-blue-600/20">{loading ? "Saving…" : "Save & Enter Portal"}</button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4"><BgDecor />
      <div className="w-full max-w-sm relative"><Brand />
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-7 shadow-2xl backdrop-blur-xl space-y-6">
          <div><h2 className="text-white font-semibold text-lg">Enter your PIN</h2><p className="text-slate-400 text-sm mt-1">Enter your 4-digit security PIN to continue.</p></div>
          <form onSubmit={handleLogin} className="space-y-5">
            <PinBoxes pin={pin} setPin={p => { setPin(p); setError(""); }} error={!!error} showPin={showPin} inputsRef={inputs} />
            <button type="button" onClick={() => setShowPin(s => !s)} className="w-full flex items-center justify-center gap-1.5 text-xs text-slate-500 hover:text-slate-300 transition-colors">{showPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}{showPin ? "Hide digits" : "Show digits"}</button>
            {error && <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3"><AlertCircle className="h-4 w-4 flex-shrink-0" />{error}</div>}
            <button type="submit" disabled={loading || pin.join("").length < 4}
              className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold rounded-xl py-3.5 transition-all duration-200 shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2">
              {loading ? <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Verifying…</> : <>Access Portal <ArrowRight className="h-4 w-4" /></>}
            </button>
          </form>
          <div className="flex items-center justify-between pt-1">
            <button onClick={onBack} className="text-xs text-slate-500 hover:text-slate-300 transition-colors">← Change email</button>
            <button onClick={() => { setScreen("forgot"); setError(""); }} className="text-xs text-blue-400 hover:text-blue-300 transition-colors">Forgot PIN?</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Robot Loading Screen ─────────────────────────────────────────────────────
function RobotLoadingScreen() {
  const messages = ["Fetching your invoices…", "Checking open tickets…", "Loading your assets…", "Crunching the numbers…", "Almost there…", "Gathering your data…"];
  const [msgIdx, setMsgIdx] = useState(0);
  const [robotPos, setRobotPos] = useState({ x: 50, y: 50 });
  const [targetPos, setTargetPos] = useState({ x: 50, y: 50 });
  const [facing, setFacing] = useState(1);
  const [dots, setDots] = useState([]);
  const [collected, setCollected] = useState([]);

  useEffect(() => { const t = setInterval(() => setMsgIdx(i => (i + 1) % messages.length), 1800); return () => clearInterval(t); }, []);
  useEffect(() => {
    const icons = ["📄", "🎫", "💻", "💰", "🔒", "📊"];
    setDots(Array.from({ length: 6 }, (_, i) => ({ id: i, x: 10 + Math.random() * 80, y: 15 + Math.random() * 70, icon: icons[i % icons.length], collected: false })));
  }, []);
  useEffect(() => {
    const uncollected = dots.filter(d => !d.collected);
    if (uncollected.length === 0) return;
    const nearest = uncollected.reduce((best, d) => Math.hypot(d.x - robotPos.x, d.y - robotPos.y) < Math.hypot(best.x - robotPos.x, best.y - robotPos.y) ? d : best);
    setTargetPos({ x: nearest.x, y: nearest.y });
    setFacing(nearest.x > robotPos.x ? 1 : -1);
  }, [dots, robotPos]);
  useEffect(() => {
    const interval = setInterval(() => {
      setRobotPos(prev => {
        const dx = targetPos.x - prev.x, dy = targetPos.y - prev.y, dist = Math.hypot(dx, dy);
        if (dist < 2) { setDots(d => d.map(dot => !dot.collected && Math.hypot(dot.x - prev.x, dot.y - prev.y) < 5 ? { ...dot, collected: true } : dot)); setCollected(c => [...c, Date.now()]); return prev; }
        return { x: prev.x + (dx / dist) * 0.8, y: prev.y + (dy / dist) * 0.8 };
      });
    }, 30);
    return () => clearInterval(interval);
  }, [targetPos]);
  useEffect(() => {
    if (dots.length > 0 && dots.every(d => d.collected)) {
      setTimeout(() => { const icons = ["📄", "🎫", "💻", "💰", "🔒", "📊"]; setDots(Array.from({ length: 6 }, (_, i) => ({ id: Date.now() + i, x: 10 + Math.random() * 80, y: 15 + Math.random() * 70, icon: icons[i % icons.length], collected: false }))); }, 400);
    }
  }, [dots]);

  return (
    <div className="min-h-screen bg-[#080d17] flex flex-col items-center justify-center select-none overflow-hidden">
      <div className="fixed inset-0 overflow-hidden pointer-events-none"><div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/8 rounded-full blur-3xl" /></div>
      <div className="relative w-80 h-64 bg-slate-800/50 border border-slate-700/50 rounded-3xl overflow-hidden mb-6 shadow-2xl backdrop-blur-xl">
        <svg className="absolute inset-0 w-full h-full opacity-5" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M 20 0 L 0 0 0 20" fill="none" stroke="#3b82f6" strokeWidth="0.5"/></pattern></defs><rect width="100%" height="100%" fill="url(#grid)" /></svg>
        {dots.map(dot => !dot.collected && (<div key={dot.id} className="absolute" style={{ left: `${dot.x}%`, top: `${dot.y}%`, transform: "translate(-50%, -50%)" }}><div className="text-lg animate-bounce" style={{ animationDelay: `${dot.id * 0.2}s` }}>{dot.icon}</div></div>))}
        <div className="absolute" style={{ left: `${robotPos.x}%`, top: `${robotPos.y}%`, transform: `translate(-50%, -50%) scaleX(${facing})` }}>
          <div className="flex flex-col items-center">
            <div className="w-9 h-8 bg-blue-600 rounded-lg border-2 border-blue-400 flex items-center justify-center relative shadow-lg shadow-blue-500/40">
              <div className="flex gap-1.5"><div className="w-2 h-2 bg-white rounded-full flex items-center justify-center"><div className="w-1 h-1 bg-blue-900 rounded-full" /></div><div className="w-2 h-2 bg-white rounded-full flex items-center justify-center"><div className="w-1 h-1 bg-blue-900 rounded-full" /></div></div>
              <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-0.5 h-2.5 bg-blue-300"><div className="w-1.5 h-1.5 bg-yellow-400 rounded-full absolute -top-1 -left-0.5 animate-pulse" /></div>
            </div>
            <div className="w-8 h-6 bg-blue-700 rounded border border-blue-500 mt-0.5 flex items-center justify-center"><div className="w-3 h-1.5 bg-blue-400 rounded-full animate-pulse" /></div>
            <div className="flex gap-1 mt-0.5"><div className="w-2 h-2 bg-blue-600 rounded-sm" /><div className="w-2 h-2 bg-blue-600 rounded-sm" /></div>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2.5 text-slate-300 text-sm font-medium"><div className="w-4 h-4 border-2 border-slate-600 border-t-blue-500 rounded-full animate-spin flex-shrink-0" /><span>{messages[msgIdx]}</span></div>
      <p className="text-slate-600 text-xs mt-2">Securely loading your account data</p>
    </div>
  );
}

// ─── Security tab ─────────────────────────────────────────────────────────────
function SecurityTab({ client, email }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadReport = async () => {
    setLoading(true); setError(null);
    const toDate = new Date().toISOString().split("T")[0];
    const fromDate = new Date(Date.now() - 30 * 86400000).toISOString().split("T")[0];
    const res = await base44.functions.invoke("clientPortalAuth", { action: "security_report", client_id: client.id, email }).catch((e) => ({ data: { error: e?.response?.data?.error || "The security report is not available right now." } }));
    if (res.data?.success) setReport(res.data.data);
    else setError(res.data?.error || "Failed to load security report.");
    setLoading(false);
  };

  useEffect(() => { loadReport(); }, []);

  const ScoreRing = ({ score }) => {
    const color = score >= 80 ? "#22c55e" : score >= 60 ? "#f59e0b" : "#ef4444";
    const r = 44, circ = 2 * Math.PI * r, offset = circ - (score / 100) * circ;
    return (
      <div className="flex flex-col items-center">
        <svg width="120" height="120" viewBox="0 0 120 120">
          <circle cx="60" cy="60" r={r} fill="none" stroke="#1e293b" strokeWidth="10" />
          <circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="10" strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round" transform="rotate(-90 60 60)" />
          <text x="60" y="60" textAnchor="middle" dominantBaseline="central" fill="white" fontSize="22" fontWeight="bold">{score}</text>
          <text x="60" y="78" textAnchor="middle" fill="#64748b" fontSize="10">/100</text>
        </svg>
        <p className="text-xs text-slate-500 mt-1 font-medium uppercase tracking-wider">Security Score</p>
      </div>
    );
  };

  if (loading) return <div className="flex flex-col items-center justify-center py-20 gap-3"><div className="w-8 h-8 border-4 border-slate-700 border-t-blue-500 rounded-full animate-spin" /><p className="text-slate-400 text-sm">Loading security report…</p></div>;
  if (error) return <div className="flex flex-col items-center justify-center py-16 gap-3"><ShieldOff className="h-10 w-10 text-slate-600" /><p className="text-slate-400 text-sm">{error}</p><button onClick={loadReport} className="text-xs text-blue-400 hover:text-blue-300 border border-blue-500/30 rounded-xl px-4 py-2">Retry</button></div>;
  if (!report) return null;
  if (report.no_site_found) return <div className="flex flex-col items-center justify-center py-16 gap-3"><Shield className="h-10 w-10 text-slate-600" /><p className="text-slate-300 font-medium">Not on ThreatDown protection yet</p><p className="text-slate-400 text-sm text-center max-w-sm">Your devices aren't on our ThreatDown protection yet. Ask us about adding it.</p></div>;

  const score = report.security_score ?? 100;
  const scoreColor = score >= 80 ? "text-emerald-400" : score >= 60 ? "text-amber-400" : "text-red-400";
  const ScoreIcon = score >= 80 ? ShieldCheck : score >= 60 ? Shield : ShieldAlert;

  return (
    <div className="space-y-4">
      {report.active_infection && (<div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 flex items-start gap-3"><AlertTriangle className="h-5 w-5 text-red-400 flex-shrink-0 mt-0.5" /><div><p className="text-red-300 font-semibold text-sm">Active Infection Detected</p><p className="text-red-400/80 text-xs mt-0.5">{report.recommendation}</p></div></div>)}
      <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-5">
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <ScoreRing score={score} />
          <div className="flex-1 space-y-4 w-full">
            <div className="flex items-center gap-2"><ScoreIcon className={`h-5 w-5 ${scoreColor}`} /><p className={`font-semibold ${scoreColor}`}>{score >= 80 ? "Good Standing" : score >= 60 ? "Needs Attention" : "Critical"}</p><span className="text-slate-600 text-xs ml-auto">{report.period_label}</span></div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[{ label: "Total Threats", value: report.total_threats, color: "text-white" }, { label: "Critical", value: report.critical, color: "text-red-400" }, { label: "High", value: report.high, color: "text-orange-400" }, { label: "Medium / Low", value: (report.medium || 0) + (report.low || 0), color: "text-amber-400" }].map(({ label, value, color }) => (
                <div key={label} className="bg-slate-700/40 rounded-xl p-3 text-center"><p className={`text-2xl font-bold ${color}`}>{value}</p><p className="text-slate-500 text-xs mt-0.5">{label}</p></div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {!report.active_infection && (<div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-4 flex items-start gap-3"><ShieldCheck className="h-5 w-5 text-blue-400 flex-shrink-0 mt-0.5" /><div><p className="text-slate-300 text-sm font-medium">Recommendation</p><p className="text-slate-400 text-xs mt-1 leading-relaxed">{report.recommendation}</p></div></div>)}
      <div className="flex justify-end"><button onClick={loadReport} className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 border border-slate-700/60 rounded-xl px-3 py-2 transition-colors hover:bg-slate-800"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button></div>
    </div>
  );
}

// ─── Main Portal ──────────────────────────────────────────────────────────────
export default function ClientPortal() {
  const co = useCompany();
  const urlEmail = (() => { try { return new URLSearchParams(window.location.search).get("email") || ""; } catch { return ""; } })();

  const [portalEmail, setPortalEmail] = useState(urlEmail);
  const [emailConfirmed, setEmailConfirmed] = useState(!!urlEmail);
  const [pinVerified, setPinVerified] = useState(false);
  const [clientId, setClientId] = useState(null);
  const [clientName, setClientName] = useState("");
  const [client, setClient] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [assets, setAssets] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [cardPayments, setCardPayments] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [tab, setTab] = useState("overview");
  const [notFound, setNotFound] = useState(false);

  const loadData = async (cId) => {
    setDataLoading(true);
    const res = await base44.functions.invoke("clientPortalAuth", { action: "get_portal_data", client_id: cId, email: portalEmail });
    if (res.data?.success) {
      setClient(res.data.client);
      setInvoices(res.data.invoices || []);
      setTickets(res.data.tickets || []);
      setAssets(res.data.assets || []);
      setQuotes(res.data.quotes || []);
      setCardPayments(!!res.data.card_payments);
    } else {
      setNotFound(true);
    }
    setDataLoading(false);
  };

  const handlePinSuccess = (cId, cName) => {
    setPinVerified(true);
    setClientId(cId);
    setClientName(cName);
    loadData(cId);
  };

  const handleLogout = () => {
    setPortalEmail(""); setEmailConfirmed(false); setPinVerified(false);
    setClientId(null); setClientName(""); setClient(null);
    setInvoices([]); setTickets([]); setAssets([]); setQuotes([]);
    window.history.replaceState({}, "", window.location.pathname);
  };

  // Back from Square after paying: say thanks (the payment shows once Square confirms it).
  const paidNote = (() => { try { const q = new URLSearchParams(window.location.search); return q.get("paid") ? `Thank you, your card payment for invoice ${q.get("paid")} has been taken. It will show here within a few minutes.` : q.get("topup") ? "Thank you, your top-up has been taken. It will show on your account within a few minutes." : ""; } catch { return ""; } })();
  const PaidBanner = () => paidNote ? <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 max-w-md w-[calc(100%-2rem)] rounded-xl bg-emerald-600 text-white text-sm px-4 py-3 shadow-lg">{paidNote}</div> : null;
  if (!emailConfirmed) return <><PaidBanner /><EmailEntryScreen onConfirm={(em) => { setPortalEmail(em); setEmailConfirmed(true); }} /></>;
  if (!pinVerified) return <><PaidBanner /><PinLoginScreen email={portalEmail} onSuccess={handlePinSuccess} fromQR={!!urlEmail} onBack={() => { setEmailConfirmed(false); setPortalEmail(""); window.history.replaceState({}, "", window.location.pathname); }} /></>;
  if (dataLoading) return <RobotLoadingScreen />;

  if (notFound) return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4">
      <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-8 max-w-md text-center backdrop-blur-xl">
        <div className="h-14 w-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto mb-4"><AlertCircle className="h-7 w-7 text-amber-400" /></div>
        <h2 className="text-white text-lg font-semibold mb-2">Account Not Found</h2>
        <p className="text-slate-400 text-sm leading-relaxed">No client account is linked to <span className="text-white font-medium">{portalEmail}</span>.</p>
        <a href={`mailto:${co.company_support_email}`} className="inline-flex items-center gap-2 mt-5 text-sm text-blue-400 hover:text-blue-300 transition-colors"><Mail className="h-4 w-4" /> {co.company_support_email}</a>
      </div>
    </div>
  );

  const openTickets = tickets.filter(t => !["Resolved", "Closed", "Cancelled"].includes(t.status));
  const resolvedTickets = tickets.filter(t => ["Resolved", "Closed", "Cancelled"].includes(t.status));
  const visibleInvoices = invoices.filter(i => i.status !== "Draft" && i.status !== "Cancelled");
  const overdueInvoices = visibleInvoices.filter(i => i.status === "Overdue" || (i.status !== "Paid" && i.due_date && new Date(i.due_date) < new Date()));
  const totalOutstanding = visibleInvoices.reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0);
  const activeAssets = assets.filter(a => a.status === "Active");
  const sentQuotes = quotes.filter(q => q.status !== "Draft");

  const TABS = [
    { key: "overview", label: "Overview", icon: BarChart2 },
    { key: "invoices", label: "Invoices", count: visibleInvoices.length, icon: FileText },
    { key: "tickets", label: "Support", count: tickets.length, icon: Ticket },
    { key: "assets", label: "Assets", count: assets.length, icon: HardDrive },
    { key: "quotes", label: "Quotes", count: sentQuotes.length, icon: FileText },
    { key: "security", label: "Security", icon: Shield },
    { key: "mydetails", label: "My Details", icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#080d17] text-white overflow-x-hidden">
      {/* Background */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-0 left-1/3 w-[600px] h-[300px] bg-blue-600/5 rounded-full blur-3xl" />
      </div>

      {/* Header */}
      <div className="bg-slate-900/80 border-b border-slate-800/80 sticky top-0 z-10 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-blue-600 flex items-center justify-center flex-shrink-0 shadow-lg shadow-blue-500/20"><Shield className="h-5 w-5 text-white" /></div>
            <div>
              <p className="text-white font-semibold text-sm leading-none">{clientName}</p>
              <p className="text-slate-500 text-xs mt-0.5">Client Portal · {co.company_trading_name}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => loadData(clientId)} className="text-slate-500 hover:text-white transition-colors p-2 hover:bg-slate-800 rounded-lg"><RefreshCw className="h-4 w-4" /></button>
            <button onClick={handleLogout} className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white border border-slate-700/60 hover:border-slate-600 rounded-xl px-3 py-2 transition-all hover:bg-slate-800">
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6 relative">
        {/* Overdue alert */}
        {overdueInvoices.length > 0 && (
          <div className="bg-red-500/10 border border-red-500/25 rounded-2xl p-4 flex items-start gap-3">
            <div className="h-8 w-8 rounded-lg bg-red-500/20 flex items-center justify-center flex-shrink-0 mt-0.5"><AlertTriangle className="h-4 w-4 text-red-400" /></div>
            <div>
              <p className="text-red-300 font-semibold text-sm">{overdueInvoices.length} Overdue Invoice{overdueInvoices.length !== 1 ? "s" : ""}</p>
              <p className="text-red-400/70 text-xs mt-0.5">Total outstanding: <strong className="text-red-300">£{totalOutstanding.toFixed(2)}</strong>. Please contact our team to arrange payment.</p>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex border-b border-slate-800/80 gap-0 overflow-x-auto scrollbar-none">
          {TABS.map(({ key, label, count, icon: Icon }) => (
            <button key={key} onClick={() => setTab(key)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-all whitespace-nowrap -mb-px ${tab === key ? "border-blue-500 text-white" : "border-transparent text-slate-500 hover:text-slate-300"}`}>
              <Icon className="h-4 w-4" />
              {label}
              {count !== undefined && <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${tab === key ? "bg-blue-500/20 text-blue-300" : "bg-slate-800 text-slate-500"}`}>{count}</span>}
            </button>
          ))}
        </div>

        {/* Overview */}
        {tab === "overview" && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: "Open Tickets", value: openTickets.length, sub: `${resolvedTickets.length} resolved`, color: "text-blue-400", icon: Ticket, iconBg: "bg-blue-500/15", tab: "tickets" },
                { label: "Active Assets", value: activeAssets.length, sub: `${assets.length} total`, color: "text-cyan-400", icon: HardDrive, iconBg: "bg-cyan-500/15", tab: "assets" },
                { label: "Overdue", value: overdueInvoices.length, sub: overdueInvoices.length > 0 ? "Action required" : "All clear", color: overdueInvoices.length > 0 ? "text-red-400" : "text-emerald-400", icon: AlertTriangle, iconBg: overdueInvoices.length > 0 ? "bg-red-500/15" : "bg-emerald-500/15", tab: "invoices" },
                { label: "Amount Due", value: `£${totalOutstanding.toFixed(2)}`, sub: `${visibleInvoices.length} invoices`, color: totalOutstanding > 0 ? "text-amber-400" : "text-emerald-400", icon: TrendingUp, iconBg: totalOutstanding > 0 ? "bg-amber-500/15" : "bg-emerald-500/15", tab: "invoices" },
              ].map(({ label, value, sub, color, icon: Icon, iconBg, tab: cardTab }) => (
                <button key={label} onClick={() => cardTab && setTab(cardTab)}
                  className="bg-slate-800/50 border border-slate-700/50 rounded-2xl p-4 backdrop-blur-sm text-left transition-all hover:border-slate-600 hover:bg-slate-800/80 cursor-pointer">
                  <div className={`w-9 h-9 rounded-xl ${iconBg} flex items-center justify-center mb-3`}><Icon className={`h-4 w-4 ${color}`} /></div>
                  <p className={`text-2xl font-bold ${color}`}>{value}</p>
                  <p className="text-slate-400 text-xs mt-0.5 font-medium">{label}</p>
                  <p className="text-slate-600 text-xs mt-0.5">{sub}</p>
                </button>
              ))}
            </div>
            {openTickets.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-widest">Active Support</h3>
                  {openTickets.length > 3 && <button onClick={() => setTab("tickets")} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1">View all <ArrowRight className="h-3 w-3" /></button>}
                </div>
                {openTickets.slice(0, 3).map(t => <TicketCard key={t.id} ticket={t} clientId={clientId} portalEmail={portalEmail} assets={assets} invoices={invoices} />)}
              </div>
            )}
            {overdueInvoices.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-red-500/70 uppercase tracking-widest">Overdue Invoices</h3>
                  {overdueInvoices.length > 3 && <button onClick={() => setTab("invoices")} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1">View all <ArrowRight className="h-3 w-3" /></button>}
                </div>
                {overdueInvoices.slice(0, 3).map(inv => <InvoiceCard key={inv.id} invoice={inv} pay={{ enabled: cardPayments, clientId, email: portalEmail }} />)}
              </div>
            )}
            {openTickets.length === 0 && overdueInvoices.length === 0 && (
              <div className="bg-slate-800/30 border border-slate-700/40 rounded-2xl p-8 text-center">
                <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 flex items-center justify-center mx-auto mb-3"><CheckCircle className="h-6 w-6 text-emerald-400" /></div>
                <p className="text-slate-300 font-medium">All clear!</p>
                <p className="text-slate-500 text-sm mt-1">No open tickets or overdue invoices.</p>
              </div>
            )}
          </div>
        )}

        {tab === "invoices" && (
          <div className="space-y-3">
            {visibleInvoices.length === 0
              ? <div className="text-center py-16 text-slate-500">No invoices found.</div>
              : visibleInvoices.map(inv => <InvoiceCard key={inv.id} invoice={inv} pay={{ enabled: cardPayments, clientId, email: portalEmail }} />)}
          </div>
        )}

        {tab === "tickets" && (
          <div className="space-y-5">
            {openTickets.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-widest">Active ({openTickets.length})</h3>
                {openTickets.map(t => <TicketCard key={t.id} ticket={t} clientId={clientId} portalEmail={portalEmail} assets={assets} invoices={invoices} />)}
              </div>
            )}
            {resolvedTickets.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-widest">Resolved ({resolvedTickets.length})</h3>
                {resolvedTickets.map(t => <TicketCard key={t.id} ticket={t} clientId={clientId} portalEmail={portalEmail} assets={assets} invoices={invoices} />)}
              </div>
            )}
            {tickets.length === 0 && <div className="text-center py-16 text-slate-500">No support tickets found.</div>}
          </div>
        )}

        {tab === "assets" && (
          <div className="space-y-3">
            {assets.length === 0
              ? <div className="text-center py-16 text-slate-500">No assets found.</div>
              : assets.map(a => <AssetCard key={a.id} asset={a} />)}
          </div>
        )}

        {tab === "quotes" && (
          <div className="space-y-3">
            {sentQuotes.length === 0
              ? <div className="text-center py-16 text-slate-500">No quotes found.</div>
              : sentQuotes.map(q => <QuoteCard key={q.id} quote={q} />)}
          </div>
        )}

        {tab === "security" && client && <SecurityTab client={client} email={portalEmail} />}

        {tab === "mydetails" && client && (
          <MyDetailsTab client={client} clientId={clientId} portalEmail={portalEmail} onClientUpdated={setClient} />
        )}
      </div>

      {/* Footer */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <div className="border-t border-slate-800/60 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
          <p>© {new Date().getFullYear()} {co.company_name} · All rights reserved</p>
          <a href={`mailto:${co.company_support_email}`} className="hover:text-slate-400 transition-colors">{co.company_support_email}</a>
        </div>
      </div>
    </div>
  );
}
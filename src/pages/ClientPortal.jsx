import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import {
  FileText, Ticket, HardDrive, RefreshCw, AlertCircle, CheckCircle,
  ChevronDown, ChevronUp, Shield, ShieldCheck, ShieldAlert,
  ShieldOff, AlertTriangle, LogOut, Lock, Eye, EyeOff,
  BarChart2, Mail, Phone, Building2, ArrowRight,
  Clock, TrendingUp, User, MapPin
} from "lucide-react";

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
function InvoiceCard({ invoice }) {
  const [open, setOpen] = useState(false);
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
              Issued {invoice.invoice_date}{invoice.due_date && <span> · Due <span className={isOverdue ? "text-red-400 font-medium" : ""}>{invoice.due_date}</span></span>}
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
              <div className="flex justify-between gap-8 text-slate-400"><span>VAT</span><span>£{(invoice.vat_amount || 0).toFixed(2)}</span></div>
              <div className="flex justify-between gap-8 text-white font-bold text-base pt-1 border-t border-slate-700/50"><span>Total</span><span>£{(invoice.total || 0).toFixed(2)}</span></div>
              {(invoice.amount_paid || 0) > 0 && <div className="flex justify-between gap-8 text-emerald-400"><span>Paid</span><span>£{(invoice.amount_paid || 0).toFixed(2)}</span></div>}
            </div>
          </div>
          {invoice.notes && <p className="text-xs text-slate-400 bg-slate-700/30 rounded-xl p-3 border border-slate-700/40">{invoice.notes}</p>}
        </div>
      )}
    </div>
  );
}

// ─── Ticket card ──────────────────────────────────────────────────────────────
function TicketCard({ ticket }) {
  const [open, setOpen] = useState(false);
  const isResolved = ["Resolved", "Closed", "Cancelled"].includes(ticket.status);
  const priorityConfig = {
    Critical: { cls: "bg-red-500/15 text-red-400 border-red-500/30", dot: "bg-red-400" },
    High: { cls: "bg-orange-500/15 text-orange-400 border-orange-500/30", dot: "bg-orange-400" },
    Normal: { cls: "bg-slate-500/15 text-slate-400 border-slate-500/30", dot: "bg-slate-400" },
    Medium: { cls: "bg-slate-500/15 text-slate-400 border-slate-500/30", dot: "bg-slate-400" },
    Low: { cls: "bg-slate-500/15 text-slate-400 border-slate-500/30", dot: "bg-slate-400" },
  };
  const pc = priorityConfig[ticket.priority] || priorityConfig.Normal;

  return (
    <div className="rounded-2xl overflow-hidden border border-slate-700/60 bg-slate-800/60 backdrop-blur-sm transition-all duration-200">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between p-5 text-left hover:bg-white/3 transition-colors">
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
        <div className="border-t border-slate-700/50 p-5 space-y-3">
          {ticket.description && <p className="text-sm text-slate-300 leading-relaxed">{ticket.description}</p>}
          <div className="flex flex-wrap gap-5 text-xs text-slate-500 pt-1">
            {ticket.assigned_to && <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-slate-500 inline-block" />Engineer: <span className="text-slate-300">{ticket.assigned_to}</span></span>}
            {ticket.due_date && <span className="flex items-center gap-1.5"><Clock className="h-3 w-3" />Due: <span className="text-slate-300">{new Date(ticket.due_date).toLocaleDateString("en-GB")}</span></span>}
            {ticket.created_date && <span>Opened: <span className="text-slate-300">{new Date(ticket.created_date).toLocaleDateString("en-GB")}</span></span>}
            {ticket.resolved_date && <span className="flex items-center gap-1.5"><CheckCircle className="h-3 w-3 text-emerald-400" />Resolved: <span className="text-slate-300">{new Date(ticket.resolved_date).toLocaleDateString("en-GB")}</span></span>}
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
          {(quote.items || []).length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-slate-500 text-xs border-b border-slate-700/50">
                  <th className="text-left pb-2 font-medium">Description</th>
                  <th className="text-center pb-2 font-medium w-16">Qty</th>
                  <th className="text-right pb-2 font-medium w-24">Total</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-700/30">
                  {quote.items.map((item, i) => (
                    <tr key={i}>
                      <td className="py-2 text-slate-300">{item.description || item.name}</td>
                      <td className="py-2 text-center text-slate-400">{item.quantity || item.qty || 1}</td>
                      <td className="py-2 text-right text-white font-medium">£{parseFloat(item.total || 0).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex justify-end">
            <div className="space-y-1 text-sm min-w-40">
              {quote.subtotal != null && <div className="flex justify-between gap-6 text-slate-400"><span>Subtotal</span><span>£{(quote.subtotal || 0).toFixed(2)}</span></div>}
              {quote.vat_amount != null && <div className="flex justify-between gap-6 text-slate-400"><span>VAT</span><span>£{(quote.vat_amount || 0).toFixed(2)}</span></div>}
              <div className="flex justify-between gap-6 text-white font-bold pt-1 border-t border-slate-700/50"><span>Total</span><span>£{(quote.total || 0).toFixed(2)}</span></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Client Details card ──────────────────────────────────────────────────────
function ClientDetailsCard({ client }) {
  if (!client) return null;
  const addr = [client.address_line1, client.address_line2, client.city, client.county, client.postcode].filter(Boolean).join(", ");
  return (
    <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-5 space-y-3">
      <div className="flex items-center gap-3 mb-1">
        <div className="w-10 h-10 rounded-xl bg-blue-500/15 flex items-center justify-center flex-shrink-0">
          <User className="h-5 w-5 text-blue-400" />
        </div>
        <div>
          <p className="text-white font-semibold">{client.company_name}</p>
          <p className="text-slate-400 text-xs">{client.client_type || ''} {client.status ? `· ${client.status}` : ''}</p>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
        {client.email && <div className="flex items-center gap-2 text-slate-400"><Mail className="h-3.5 w-3.5 flex-shrink-0" /><span className="truncate">{client.email}</span></div>}
        {(client.phone || client.mobile) && <div className="flex items-center gap-2 text-slate-400"><Phone className="h-3.5 w-3.5 flex-shrink-0" /><span>{client.phone || client.mobile}</span></div>}
        {addr && <div className="flex items-start gap-2 text-slate-400 sm:col-span-2"><MapPin className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" /><span>{addr}</span></div>}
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
          className={`w-14 h-16 text-center text-2xl font-bold rounded-2xl border-2 bg-slate-800/80 text-white focus:outline-none transition-all duration-150 ${digit ? "border-blue-500 shadow-lg shadow-blue-500/20" : "border-slate-600"} ${error ? "border-red-500 shake" : ""}`}
        />
      ))}
    </div>
  );
}

// ─── Email entry screen ───────────────────────────────────────────────────────
function EmailEntryScreen({ onConfirm }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!email.trim() || !email.includes("@")) { setError("Please enter a valid email address."); return; }
    onConfirm(email.trim().toLowerCase());
  };

  return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4">
      {/* Background gradient orbs */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/8 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-indigo-600/6 rounded-full blur-3xl" />
      </div>

      <div className="w-full max-w-sm relative">
        {/* Logo */}
         <div className="flex flex-col items-center mb-10">
           <img src="https://media.base44.com/images/public/69c122d3376f9fe88e06abd3/939bffc0a_400x400ProfileImage-Trans.png" alt="ClickIT" className="h-16 w-16 rounded-2xl mb-5 shadow-2xl shadow-blue-500/30 object-cover" />
           <h1 className="text-white text-2xl font-bold tracking-tight">Client Portal</h1>
           <p className="text-slate-400 text-sm mt-1.5">ClickIT Group Ltd</p>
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
              <input
                type="email"
                value={email}
                onChange={e => { setEmail(e.target.value); setError(""); }}
                placeholder="your@email.com"
                autoFocus
                required
                className="w-full bg-slate-900/60 border border-slate-600/60 text-white rounded-xl pl-11 pr-4 py-3.5 text-sm focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 transition-all placeholder:text-slate-600"
              />
            </div>
            <button type="submit" disabled={!email.trim()}
              className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold rounded-xl py-3.5 transition-all duration-200 flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20">
              Continue <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>

        <p className="text-center text-slate-600 text-xs mt-6">
          Need help? <a href="mailto:support@clickitgroup.co.uk" className="text-slate-400 hover:text-white transition-colors">Contact support</a>
        </p>
      </div>
    </div>
  );
}

// ─── PIN login screen ─────────────────────────────────────────────────────────
function PinLoginScreen({ email, onSuccess, onBack, fromQR }) {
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
  const [checking, setChecking] = useState(fromQR);
  const [hasPin, setHasPin] = useState(true);
  const inputs = useRef([]);
  const newInputs = useRef([]);
  const confirmInputs = useRef([]);

  // When arriving via QR code, check if account has a PIN set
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
    const res = await base44.functions.invoke("clientPortalAuth", { action: "set_new_pin", client_id: pendingClientId, new_pin: np, email });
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
      <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center mb-5 shadow-2xl shadow-blue-500/30">
        <Lock className="h-7 w-7 text-white" />
      </div>
      <h1 className="text-white text-2xl font-bold tracking-tight">Client Portal</h1>
      <p className="text-slate-400 text-sm mt-1.5">{email}</p>
    </div>
  );

  if (screen === "setup_sent") return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4">
      <BgDecor />
      <div className="w-full max-w-sm relative">
        <Brand />
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-7 shadow-2xl backdrop-blur-xl text-center space-y-5">
          <div className="h-16 w-16 rounded-2xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center mx-auto">
            <Mail className="h-8 w-8 text-blue-400" />
          </div>
          <div>
            <p className="text-white font-semibold text-lg">Check your email</p>
            <p className="text-slate-400 text-sm mt-2 leading-relaxed">
              We've sent a setup PIN to <span className="text-white font-medium">{email}</span>. Use it to log in and create your personal PIN.
            </p>
          </div>
          <button onClick={() => setScreen("login")}
            className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl py-3.5 transition-all">
            Enter Setup PIN
          </button>
        </div>
      </div>
    </div>
  );

  if (screen === "forgot") return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4">
      <BgDecor />
      <div className="w-full max-w-sm relative">
        <Brand />
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-7 shadow-2xl backdrop-blur-xl space-y-5">
          <div>
            <h2 className="text-white font-semibold text-lg">Reset your PIN</h2>
            <p className="text-slate-400 text-sm mt-1">We'll send a temporary PIN to your email address.</p>
          </div>
          {error && <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3"><AlertCircle className="h-4 w-4 flex-shrink-0" />{error}</div>}
          <form onSubmit={handleRequestReset} className="space-y-3">
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input type="email" value={resetEmail} onChange={e => { setResetEmail(e.target.value); setError(""); }} placeholder="your@email.com" required
                className="w-full bg-slate-900/60 border border-slate-600/60 text-white rounded-xl pl-11 pr-4 py-3.5 text-sm focus:outline-none focus:border-blue-500 transition-all placeholder:text-slate-600" />
            </div>
            <button type="submit" disabled={loading || !resetEmail.trim()}
              className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-semibold rounded-xl py-3.5 transition-all">
              {loading ? "Sending…" : "Send Reset PIN"}
            </button>
            <button type="button" onClick={() => { setScreen("login"); setError(""); }}
              className="w-full text-slate-400 hover:text-white text-sm py-2 transition-colors">
              ← Back to login
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  if (screen === "forgot_sent") return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4">
      <BgDecor />
      <div className="w-full max-w-sm relative">
        <Brand />
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-7 shadow-2xl backdrop-blur-xl text-center space-y-5">
          <div className="h-16 w-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
            <CheckCircle className="h-8 w-8 text-emerald-400" />
          </div>
          <div>
            <p className="text-white font-semibold text-lg">Check your email</p>
            <p className="text-slate-400 text-sm mt-2 leading-relaxed">A temporary PIN has been sent to <span className="text-white font-medium">{resetEmail}</span>. It expires in 15 minutes.</p>
          </div>
          <button onClick={() => { setScreen("login"); setPin(["", "", "", ""]); setError(""); }}
            className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl py-3.5 transition-all">
            Enter Temporary PIN
          </button>
        </div>
      </div>
    </div>
  );

  if (screen === "set_new_pin") return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4">
      <BgDecor />
      <div className="w-full max-w-sm relative">
        <Brand />
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-7 shadow-2xl backdrop-blur-xl space-y-6">
          <div>
            <h2 className="text-white font-semibold text-lg">Set a new PIN</h2>
            <p className="text-slate-400 text-sm mt-1">Choose a secure 4-digit PIN for your portal access.</p>
          </div>
          <form onSubmit={handleSetNewPin} className="space-y-5">
            <div className="space-y-2"><p className="text-xs text-slate-500 text-center uppercase tracking-widest font-medium">New PIN</p>
              <PinBoxes pin={newPin} setPin={p => { setNewPin(p); setError(""); }} error={!!error} showPin={showPin} inputsRef={newInputs} />
            </div>
            <div className="space-y-2"><p className="text-xs text-slate-500 text-center uppercase tracking-widest font-medium">Confirm PIN</p>
              <PinBoxes pin={confirmPin} setPin={p => { setConfirmPin(p); setError(""); }} error={!!error} showPin={showPin} inputsRef={confirmInputs} />
            </div>
            <button type="button" onClick={() => setShowPin(s => !s)} className="w-full flex items-center justify-center gap-1.5 text-xs text-slate-500 hover:text-slate-300 transition-colors">
              {showPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showPin ? "Hide digits" : "Show digits"}
            </button>
            {error && <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3"><AlertCircle className="h-4 w-4 flex-shrink-0" />{error}</div>}
            <button type="submit" disabled={loading || newPin.join("").length < 4 || confirmPin.join("").length < 4}
              className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-semibold rounded-xl py-3.5 transition-all shadow-lg shadow-blue-600/20">
              {loading ? "Saving…" : "Save & Enter Portal"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  // Login screen
  return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4">
      <BgDecor />
      <div className="w-full max-w-sm relative">
        <Brand />
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-7 shadow-2xl backdrop-blur-xl space-y-6">
          <div>
            <h2 className="text-white font-semibold text-lg">Enter your PIN</h2>
            <p className="text-slate-400 text-sm mt-1">Enter your 4-digit security PIN to continue.</p>
          </div>
          <form onSubmit={handleLogin} className="space-y-5">
            <PinBoxes pin={pin} setPin={p => { setPin(p); setError(""); }} error={!!error} showPin={showPin} inputsRef={inputs} />
            <button type="button" onClick={() => setShowPin(s => !s)} className="w-full flex items-center justify-center gap-1.5 text-xs text-slate-500 hover:text-slate-300 transition-colors">
              {showPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showPin ? "Hide digits" : "Show digits"}
            </button>
            {error && <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3"><AlertCircle className="h-4 w-4 flex-shrink-0" />{error}</div>}
            <button type="submit" disabled={loading || pin.join("").length < 4}
              className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold rounded-xl py-3.5 transition-all duration-200 shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2">
              {loading ? (
                <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Verifying…</>
              ) : (
                <>Access Portal <ArrowRight className="h-4 w-4" /></>
              )}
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

  useEffect(() => {
    const t = setInterval(() => setMsgIdx(i => (i + 1) % messages.length), 1800);
    return () => clearInterval(t);
  }, []);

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
        if (dist < 2) {
          setDots(d => d.map(dot => !dot.collected && Math.hypot(dot.x - prev.x, dot.y - prev.y) < 5 ? { ...dot, collected: true } : dot));
          setCollected(c => [...c, Date.now()]);
          return prev;
        }
        const speed = 0.8;
        return { x: prev.x + (dx / dist) * speed, y: prev.y + (dy / dist) * speed };
      });
    }, 30);
    return () => clearInterval(interval);
  }, [targetPos]);

  useEffect(() => {
    if (dots.length > 0 && dots.every(d => d.collected)) {
      setTimeout(() => {
        const icons = ["📄", "🎫", "💻", "💰", "🔒", "📊"];
        setDots(Array.from({ length: 6 }, (_, i) => ({ id: Date.now() + i, x: 10 + Math.random() * 80, y: 15 + Math.random() * 70, icon: icons[i % icons.length], collected: false })));
      }, 400);
    }
  }, [dots]);

  return (
    <div className="min-h-screen bg-[#080d17] flex flex-col items-center justify-center select-none overflow-hidden">
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/8 rounded-full blur-3xl" />
      </div>
      <div className="relative w-80 h-64 bg-slate-800/50 border border-slate-700/50 rounded-3xl overflow-hidden mb-6 shadow-2xl backdrop-blur-xl">
        <svg className="absolute inset-0 w-full h-full opacity-5" xmlns="http://www.w3.org/2000/svg">
          <defs><pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M 20 0 L 0 0 0 20" fill="none" stroke="#3b82f6" strokeWidth="0.5"/></pattern></defs>
          <rect width="100%" height="100%" fill="url(#grid)" />
        </svg>
        {dots.map(dot => !dot.collected && (
          <div key={dot.id} className="absolute transition-opacity duration-300" style={{ left: `${dot.x}%`, top: `${dot.y}%`, transform: "translate(-50%, -50%)" }}>
            <div className="text-lg animate-bounce" style={{ animationDelay: `${dot.id * 0.2}s` }}>{dot.icon}</div>
          </div>
        ))}
        {collected.slice(-3).map(ts => (
          <div key={ts} className="absolute pointer-events-none" style={{ left: `${robotPos.x}%`, top: `${robotPos.y}%`, transform: "translate(-50%,-50%)" }}>
            <div className="text-yellow-400 text-xs animate-ping">✨</div>
          </div>
        ))}
        <div className="absolute transition-none" style={{ left: `${robotPos.x}%`, top: `${robotPos.y}%`, transform: `translate(-50%, -50%) scaleX(${facing})` }}>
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
      <div className="flex items-center gap-2.5 text-slate-300 text-sm font-medium">
        <div className="w-4 h-4 border-2 border-slate-600 border-t-blue-500 rounded-full animate-spin flex-shrink-0" />
        <span>{messages[msgIdx]}</span>
      </div>
      <p className="text-slate-600 text-xs mt-2">Securely loading your account data</p>
    </div>
  );
}

// ─── Security tab ─────────────────────────────────────────────────────────────
function SecurityTab({ client }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadReport = async () => {
    setLoading(true); setError(null);
    const toDate = new Date().toISOString().split("T")[0];
    const fromDate = new Date(Date.now() - 30 * 86400000).toISOString().split("T")[0];
    const res = await base44.functions.invoke("wbrootSecurityReport", { action: "generateReport", client_id: client.id, date_from: fromDate, date_to: toDate, period_label: "Last 30 Days" });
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
  if (report.no_site_found) return <div className="flex flex-col items-center justify-center py-16 gap-3"><Shield className="h-10 w-10 text-slate-600" /><p className="text-slate-300 font-medium">No Webroot Site Found</p><p className="text-slate-400 text-sm text-center max-w-sm">We couldn't find a matching Webroot protection site for your account. Please contact our support team.</p></div>;

  const score = report.security_score ?? 100;
  const scoreColor = score >= 80 ? "text-emerald-400" : score >= 60 ? "text-amber-400" : "text-red-400";
  const ScoreIcon = score >= 80 ? ShieldCheck : score >= 60 ? Shield : ShieldAlert;

  return (
    <div className="space-y-4">
      {report.active_infection && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-red-400 flex-shrink-0 mt-0.5" />
          <div><p className="text-red-300 font-semibold text-sm">Active Infection Detected</p><p className="text-red-400/80 text-xs mt-0.5">{report.recommendation}</p></div>
        </div>
      )}
      <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-5">
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <ScoreRing score={score} />
          <div className="flex-1 space-y-4 w-full">
            <div className="flex items-center gap-2">
              <ScoreIcon className={`h-5 w-5 ${scoreColor}`} />
              <p className={`font-semibold ${scoreColor}`}>{score >= 80 ? "Good Standing" : score >= 60 ? "Needs Attention" : "Critical"}</p>
              <span className="text-slate-600 text-xs ml-auto">{report.period_label}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[{ label: "Total Threats", value: report.total_threats, color: "text-white" }, { label: "Critical", value: report.critical, color: "text-red-400" }, { label: "High", value: report.high, color: "text-orange-400" }, { label: "Medium / Low", value: (report.medium || 0) + (report.low || 0), color: "text-amber-400" }].map(({ label, value, color }) => (
                <div key={label} className="bg-slate-700/40 rounded-xl p-3 text-center">
                  <p className={`text-2xl font-bold ${color}`}>{value}</p>
                  <p className="text-slate-500 text-xs mt-0.5">{label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {!report.active_infection && (
        <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-4 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-blue-400 flex-shrink-0 mt-0.5" />
          <div><p className="text-slate-300 text-sm font-medium">Recommendation</p><p className="text-slate-400 text-xs mt-1 leading-relaxed">{report.recommendation}</p></div>
        </div>
      )}
      <div className="flex justify-end">
        <button onClick={loadReport} className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 border border-slate-700/60 rounded-xl px-3 py-2 transition-colors hover:bg-slate-800">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>
    </div>
  );
}

// ─── Main Portal ──────────────────────────────────────────────────────────────
export default function ClientPortal() {
  // Pre-fill email from URL param (e.g. /portal?email=...)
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
    // Clear URL param on logout
    window.history.replaceState({}, "", window.location.pathname);
  };

  if (!emailConfirmed) return <EmailEntryScreen onConfirm={(em) => { setPortalEmail(em); setEmailConfirmed(true); }} />;
  if (!pinVerified) return <PinLoginScreen email={portalEmail} onSuccess={handlePinSuccess} fromQR={!!urlEmail} onBack={() => { setEmailConfirmed(false); setPortalEmail(""); window.history.replaceState({}, "", window.location.pathname); }} />;
  if (dataLoading) return <RobotLoadingScreen />;

  if (notFound) return (
    <div className="min-h-screen bg-[#080d17] flex items-center justify-center p-4">
      <div className="bg-slate-800/50 border border-slate-700/50 rounded-3xl p-8 max-w-md text-center backdrop-blur-xl">
        <div className="h-14 w-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto mb-4">
          <AlertCircle className="h-7 w-7 text-amber-400" />
        </div>
        <h2 className="text-white text-lg font-semibold mb-2">Account Not Found</h2>
        <p className="text-slate-400 text-sm leading-relaxed">No client account is linked to <span className="text-white font-medium">{portalEmail}</span>. Please contact our support team.</p>
        <a href="mailto:support@clickitgroup.co.uk" className="inline-flex items-center gap-2 mt-5 text-sm text-blue-400 hover:text-blue-300 transition-colors">
          <Mail className="h-4 w-4" /> support@clickitgroup.co.uk
        </a>
      </div>
    </div>
  );

  // Derived stats
  const openTickets = tickets.filter(t => !["Resolved", "Closed", "Cancelled"].includes(t.status));
  const resolvedTickets = tickets.filter(t => ["Resolved", "Closed", "Cancelled"].includes(t.status));
  const visibleInvoices = invoices.filter(i => i.status !== "Draft" && i.status !== "Cancelled");
  const overdueInvoices = visibleInvoices.filter(i => i.status === "Overdue" || (i.status !== "Paid" && i.due_date && new Date(i.due_date) < new Date()));
  const totalOutstanding = visibleInvoices.reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0);
  const activeAssets = assets.filter(a => a.status === "Active");

  const sentQuotes = quotes.filter(q => q.status !== "Draft");

  const TABS = [
    { key: "overview", label: "Overview", icon: BarChart2 },
    { key: "invoices", label: `Invoices`, count: visibleInvoices.length, icon: FileText },
    { key: "tickets", label: `Support`, count: tickets.length, icon: Ticket },
    { key: "assets", label: `Assets`, count: assets.length, icon: HardDrive },
    { key: "quotes", label: `Quotes`, count: sentQuotes.length, icon: FileText },
    { key: "security", label: "Security", icon: Shield },
  ];

  return (
    <div className="min-h-screen bg-[#080d17] text-white">
      {/* Background */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 left-1/3 w-[600px] h-[300px] bg-blue-600/5 rounded-full blur-3xl" />
      </div>

      {/* Header */}
      <div className="bg-slate-900/80 border-b border-slate-800/80 sticky top-0 z-10 backdrop-blur-xl">
         <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
           <div className="flex items-center gap-3">
             <img src="https://media.base44.com/images/public/69c122d3376f9fe88e06abd3/939bffc0a_400x400ProfileImage-Trans.png" alt="ClickIT" className="h-9 w-9 rounded-lg object-cover flex-shrink-0 shadow-lg shadow-blue-500/20" />
             <div>
               <p className="text-white font-semibold text-sm leading-none">{clientName}</p>
               <p className="text-slate-500 text-xs mt-0.5">Client Portal · ClickIT Group</p>
             </div>
           </div>
          <div className="flex items-center gap-2">
            <button onClick={() => loadData(clientId)} className="text-slate-500 hover:text-white transition-colors p-2 hover:bg-slate-800 rounded-lg">
              <RefreshCw className="h-4 w-4" />
            </button>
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
            <div className="h-8 w-8 rounded-lg bg-red-500/20 flex items-center justify-center flex-shrink-0 mt-0.5">
              <AlertTriangle className="h-4 w-4 text-red-400" />
            </div>
            <div>
              <p className="text-red-300 font-semibold text-sm">{overdueInvoices.length} Overdue Invoice{overdueInvoices.length !== 1 ? "s" : ""}</p>
              <p className="text-red-400/70 text-xs mt-0.5">Total outstanding: <strong className="text-red-300">£{totalOutstanding.toFixed(2)}</strong>. Please contact our team to arrange payment.</p>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex border-b border-slate-800/80 gap-0 overflow-x-auto">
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
            {/* Client details */}
            <ClientDetailsCard client={client} />

            {/* Stat cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: "Open Tickets", value: openTickets.length, sub: `${resolvedTickets.length} resolved`, color: "text-blue-400", icon: Ticket, iconBg: "bg-blue-500/15", tab: "tickets" },
                { label: "Active Assets", value: activeAssets.length, sub: `${assets.length} total`, color: "text-cyan-400", icon: HardDrive, iconBg: "bg-cyan-500/15", tab: "assets" },
                { label: "Overdue", value: overdueInvoices.length, sub: overdueInvoices.length > 0 ? "Action required" : "All clear", color: overdueInvoices.length > 0 ? "text-red-400" : "text-emerald-400", icon: AlertTriangle, iconBg: overdueInvoices.length > 0 ? "bg-red-500/15" : "bg-emerald-500/15", tab: "invoices" },
                { label: "Amount Due", value: `£${totalOutstanding.toFixed(2)}`, sub: `${visibleInvoices.length} invoices`, color: totalOutstanding > 0 ? "text-amber-400" : "text-emerald-400", icon: TrendingUp, iconBg: totalOutstanding > 0 ? "bg-amber-500/15" : "bg-emerald-500/15", tab: "invoices" },
              ].map(({ label, value, sub, color, icon: Icon, iconBg, tab: cardTab }) => (
                <button key={label} onClick={() => cardTab && setTab(cardTab)}
                  className={`bg-slate-800/50 border border-slate-700/50 rounded-2xl p-4 backdrop-blur-sm text-left transition-all ${cardTab ? "hover:border-slate-600 hover:bg-slate-800/80 cursor-pointer" : "cursor-default"}`}>
                  <div className={`w-9 h-9 rounded-xl ${iconBg} flex items-center justify-center mb-3`}>
                    <Icon className={`h-4 w-4 ${color}`} />
                  </div>
                  <p className={`text-2xl font-bold ${color}`}>{value}</p>
                  <p className="text-slate-400 text-xs mt-0.5 font-medium">{label}</p>
                  <p className="text-slate-600 text-xs mt-0.5">{sub}</p>
                </button>
              ))}
            </div>

            {/* Open tickets preview */}
            {openTickets.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-widest">Active Support</h3>
                  {openTickets.length > 3 && <button onClick={() => setTab("tickets")} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1">View all <ArrowRight className="h-3 w-3" /></button>}
                </div>
                {openTickets.slice(0, 3).map(t => <TicketCard key={t.id} ticket={t} />)}
              </div>
            )}

            {/* Overdue invoices preview */}
            {overdueInvoices.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-red-500/70 uppercase tracking-widest">Overdue Invoices</h3>
                  {overdueInvoices.length > 3 && <button onClick={() => setTab("invoices")} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1">View all <ArrowRight className="h-3 w-3" /></button>}
                </div>
                {overdueInvoices.slice(0, 3).map(inv => <InvoiceCard key={inv.id} invoice={inv} />)}
              </div>
            )}

            {openTickets.length === 0 && overdueInvoices.length === 0 && (
              <div className="bg-slate-800/30 border border-slate-700/40 rounded-2xl p-8 text-center">
                <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 flex items-center justify-center mx-auto mb-3">
                  <CheckCircle className="h-6 w-6 text-emerald-400" />
                </div>
                <p className="text-slate-300 font-medium">All clear!</p>
                <p className="text-slate-500 text-sm mt-1">No open tickets or overdue invoices.</p>
              </div>
            )}
          </div>
        )}

        {/* Invoices */}
        {tab === "invoices" && (
          <div className="space-y-3">
            {visibleInvoices.length === 0
              ? <div className="text-center py-16 text-slate-500">No invoices found.</div>
              : visibleInvoices.map(inv => <InvoiceCard key={inv.id} invoice={inv} />)
            }
          </div>
        )}

        {/* Tickets */}
        {tab === "tickets" && (
          <div className="space-y-5">
            {openTickets.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-widest">Active ({openTickets.length})</h3>
                {openTickets.map(t => <TicketCard key={t.id} ticket={t} />)}
              </div>
            )}
            {resolvedTickets.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-widest">Resolved ({resolvedTickets.length})</h3>
                {resolvedTickets.map(t => <TicketCard key={t.id} ticket={t} />)}
              </div>
            )}
            {tickets.length === 0 && <div className="text-center py-16 text-slate-500">No support tickets found.</div>}
          </div>
        )}

        {/* Assets */}
        {tab === "assets" && (
          <div className="space-y-3">
            {assets.length === 0
              ? <div className="text-center py-16 text-slate-500">No assets found.</div>
              : assets.map(a => <AssetCard key={a.id} asset={a} />)
            }
          </div>
        )}

        {/* Quotes */}
        {tab === "quotes" && (
          <div className="space-y-3">
            {sentQuotes.length === 0
              ? <div className="text-center py-16 text-slate-500">No quotes found.</div>
              : sentQuotes.map(q => <QuoteCard key={q.id} quote={q} />)
            }
          </div>
        )}

        {/* Security */}
        {tab === "security" && client && <SecurityTab client={client} />}
      </div>

      {/* Footer */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <div className="border-t border-slate-800/60 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
          <p>© {new Date().getFullYear()} ClickIT Group Ltd · All rights reserved</p>
          <a href="mailto:support@clickitgroup.co.uk" className="hover:text-slate-400 transition-colors">support@clickitgroup.co.uk</a>
        </div>
      </div>
    </div>
  );
}
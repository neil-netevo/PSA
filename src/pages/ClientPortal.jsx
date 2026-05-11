import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import {
  FileText, Ticket, HardDrive, RefreshCw, AlertCircle, CheckCircle,
  XCircle, Clock, ChevronDown, ChevronUp, Shield, ShieldCheck, ShieldAlert,
  ShieldOff, Wifi, AlertTriangle, LogOut, Lock, Eye, EyeOff, Activity,
  BarChart2, Monitor
} from "lucide-react";

// ─── Status helpers ───────────────────────────────────────────────────────────

const INV_STATUS = {
  Paid:      "bg-green-500/20 text-green-400 border-green-500/30",
  Partial:   "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  Overdue:   "bg-red-500/20 text-red-400 border-red-500/30",
  Sent:      "bg-blue-500/20 text-blue-400 border-blue-500/30",
  Draft:     "bg-slate-500/20 text-slate-400 border-slate-500/30",
  Cancelled: "bg-slate-500/20 text-slate-400 border-slate-500/30",
};

function Badge({ label, cls }) {
  return <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${cls}`}>{label}</span>;
}

// ─── Invoice card ─────────────────────────────────────────────────────────────

function InvoiceCard({ invoice }) {
  const [open, setOpen] = useState(false);
  const balance = Math.max(0, (invoice.total || 0) - (invoice.amount_paid || 0));
  const isOverdue = invoice.status === "Overdue" || (
    invoice.status !== "Paid" && invoice.status !== "Cancelled" &&
    invoice.due_date && new Date(invoice.due_date) < new Date()
  );
  return (
    <div className={`rounded-xl overflow-hidden border ${isOverdue ? "border-red-500/40 bg-red-500/5" : "border-slate-700 bg-slate-800"}`}>
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between p-4 text-left hover:bg-white/5 transition-colors">
        <div className="flex items-center gap-3">
          <FileText className={`h-5 w-5 flex-shrink-0 ${isOverdue ? "text-red-400" : "text-blue-400"}`} />
          <div>
            <p className="text-white font-medium">{invoice.invoice_number}</p>
            <p className="text-slate-400 text-xs mt-0.5">
              {invoice.invoice_date}{invoice.due_date && ` · Due ${invoice.due_date}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-white font-semibold">£{(invoice.total || 0).toFixed(2)}</p>
            {balance > 0 && <p className="text-red-400 text-xs">Balance: £{balance.toFixed(2)}</p>}
          </div>
          <Badge label={isOverdue && invoice.status !== "Overdue" ? "Overdue" : invoice.status} cls={isOverdue ? "bg-red-500/20 text-red-400 border-red-500/30" : (INV_STATUS[invoice.status] || "bg-slate-500/20 text-slate-400 border-slate-500/30")} />
          {open ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
        </div>
      </button>
      {open && (
        <div className="border-t border-slate-700/50 p-4 space-y-3">
          {(invoice.items || []).length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-slate-500 text-xs border-b border-slate-700">
                  <th className="text-left pb-2">Description</th>
                  <th className="text-center pb-2">Qty</th>
                  <th className="text-right pb-2">Unit</th>
                  <th className="text-right pb-2">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/40">
                {invoice.items.map((item, i) => (
                  <tr key={i}>
                    <td className="py-2 text-slate-300">{item.description || item.name}</td>
                    <td className="py-2 text-center text-slate-400">{item.quantity || item.qty || 1}</td>
                    <td className="py-2 text-right text-slate-400">£{parseFloat(item.unit_price || item.price || 0).toFixed(2)}</td>
                    <td className="py-2 text-right text-white">£{parseFloat(item.total || (item.unit_price || item.price || 0) * (item.quantity || item.qty || 1)).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="flex justify-end text-sm pt-2 border-t border-slate-700/50">
            <div className="space-y-1 text-right">
              <div className="flex gap-6 text-slate-400"><span>Subtotal</span><span>£{(invoice.subtotal || 0).toFixed(2)}</span></div>
              <div className="flex gap-6 text-slate-400"><span>VAT</span><span>£{(invoice.vat_amount || 0).toFixed(2)}</span></div>
              <div className="flex gap-6 text-white font-bold"><span>Total</span><span>£{(invoice.total || 0).toFixed(2)}</span></div>
              {(invoice.amount_paid || 0) > 0 && <div className="flex gap-6 text-green-400"><span>Paid</span><span>£{(invoice.amount_paid || 0).toFixed(2)}</span></div>}
            </div>
          </div>
          {invoice.notes && <p className="text-xs text-slate-400 bg-slate-700/40 rounded-lg p-3">{invoice.notes}</p>}
        </div>
      )}
    </div>
  );
}

// ─── Ticket card ──────────────────────────────────────────────────────────────

function TicketCard({ ticket }) {
  const [open, setOpen] = useState(false);
  const isResolved = ["Resolved", "Closed", "Cancelled"].includes(ticket.status);
  const Icon = isResolved ? CheckCircle : ["Critical", "High"].includes(ticket.priority) ? AlertTriangle : Clock;
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between p-4 text-left hover:bg-white/5 transition-colors">
        <div className="flex items-center gap-3">
          <Icon className={`h-5 w-5 flex-shrink-0 ${isResolved ? "text-green-400" : ticket.priority === "Critical" ? "text-red-400" : "text-blue-400"}`} />
          <div>
            <p className="text-white font-medium">{ticket.title}</p>
            <p className="text-slate-400 text-xs mt-0.5">#{ticket.ticket_number} · {ticket.ticket_type}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge label={ticket.priority} cls={ticket.priority === "Critical" ? "bg-red-500/20 text-red-400 border-red-500/30" : ticket.priority === "High" ? "bg-orange-500/20 text-orange-400 border-orange-500/30" : "bg-slate-500/20 text-slate-400 border-slate-500/30"} />
          <Badge label={ticket.status} cls="bg-blue-500/10 text-blue-300 border-blue-500/20" />
          {open ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
        </div>
      </button>
      {open && (
        <div className="border-t border-slate-700/50 p-4 space-y-2">
          {ticket.description && <p className="text-sm text-slate-300 whitespace-pre-wrap">{ticket.description}</p>}
          <div className="flex flex-wrap gap-4 text-xs text-slate-500 pt-1">
            {ticket.assigned_to && <span>Engineer: <span className="text-slate-300">{ticket.assigned_to}</span></span>}
            {ticket.due_date && <span>Due: <span className="text-slate-300">{new Date(ticket.due_date).toLocaleDateString("en-GB")}</span></span>}
            {ticket.created_date && <span>Opened: <span className="text-slate-300">{new Date(ticket.created_date).toLocaleDateString("en-GB")}</span></span>}
            {ticket.resolved_date && <span>Resolved: <span className="text-slate-300">{new Date(ticket.resolved_date).toLocaleDateString("en-GB")}</span></span>}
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
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between p-4 text-left hover:bg-white/5 transition-colors">
        <div className="flex items-center gap-3">
          <HardDrive className="h-5 w-5 text-cyan-400 flex-shrink-0" />
          <div>
            <p className="text-white font-medium">{asset.name}</p>
            <p className="text-slate-400 text-xs mt-0.5">{[asset.asset_type, asset.manufacturer, asset.model].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge label={asset.status} cls={asset.status === "Active" ? "bg-green-500/20 text-green-400 border-green-500/30" : asset.status === "In Repair" ? "bg-orange-500/20 text-orange-400 border-orange-500/30" : "bg-slate-500/20 text-slate-400 border-slate-500/30"} />
          {open ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
        </div>
      </button>
      {open && (
        <div className="border-t border-slate-700/50 p-4 space-y-2 text-sm">
          {asset.serial_number && <p className="text-slate-300"><span className="text-slate-500">Serial:</span> <span className="font-mono">{asset.serial_number}</span></p>}
          {asset.asset_tag && <p className="text-slate-300"><span className="text-slate-500">Tag:</span> {asset.asset_tag}</p>}
          {asset.location && <p className="text-slate-300"><span className="text-slate-500">Location:</span> {asset.location}</p>}
          <div className="flex flex-wrap gap-4 text-xs text-slate-500 pt-1">
            {asset.purchase_date && <span>Purchased: <span className="text-slate-300">{new Date(asset.purchase_date).toLocaleDateString("en-GB")}</span></span>}
            {asset.warranty_expiry && (
              <span className={isWarrantyExpired ? "text-red-400" : ""}>
                Warranty: <span className={isWarrantyExpired ? "text-red-300 font-semibold" : "text-slate-300"}>{new Date(asset.warranty_expiry).toLocaleDateString("en-GB")}{isWarrantyExpired ? " (Expired)" : ""}</span>
              </span>
            )}
          </div>
          {/* Managed services badges */}
          <div className="flex flex-wrap gap-2 pt-1">
            {asset.is_monitored && <span className="text-xs px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/20">RMM Monitored</span>}
            {asset.managed_security && <span className="text-xs px-2 py-0.5 rounded bg-red-500/10 text-red-300 border border-red-500/20">Managed Security</span>}
            {asset.managed_backup && <span className="text-xs px-2 py-0.5 rounded bg-green-500/10 text-green-300 border border-green-500/20">Managed Backup</span>}
            {asset.auto_patching && <span className="text-xs px-2 py-0.5 rounded bg-orange-500/10 text-orange-300 border border-orange-500/20">Auto Patching</span>}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Security tab ─────────────────────────────────────────────────────────────

function SecurityTab({ client }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadReport = async () => {
    setLoading(true);
    setError(null);
    const toDate = new Date().toISOString().split("T")[0];
    const fromDate = new Date(Date.now() - 30 * 86400000).toISOString().split("T")[0];
    const res = await base44.functions.invoke("wbrootSecurityReport", {
      action: "generateReport",
      client_id: client.id,
      date_from: fromDate,
      date_to: toDate,
      period_label: "Last 30 Days",
    });
    if (res.data?.success) {
      setReport(res.data.data);
    } else {
      setError(res.data?.error || "Failed to load security report.");
    }
    setLoading(false);
  };

  useEffect(() => { loadReport(); }, []);

  const ScoreRing = ({ score }) => {
    const color = score >= 80 ? "#22c55e" : score >= 60 ? "#f59e0b" : "#ef4444";
    const r = 44;
    const circ = 2 * Math.PI * r;
    const offset = circ - (score / 100) * circ;
    return (
      <div className="flex flex-col items-center">
        <svg width="120" height="120" viewBox="0 0 120 120">
          <circle cx="60" cy="60" r={r} fill="none" stroke="#334155" strokeWidth="10" />
          <circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="10"
            strokeDasharray={circ} strokeDashoffset={offset}
            strokeLinecap="round" transform="rotate(-90 60 60)" />
          <text x="60" y="60" textAnchor="middle" dominantBaseline="central" fill="white" fontSize="22" fontWeight="bold">{score}</text>
          <text x="60" y="78" textAnchor="middle" fill="#94a3b8" fontSize="10">/100</text>
        </svg>
        <p className="text-xs text-slate-400 mt-1">Security Score</p>
      </div>
    );
  };

  if (loading) return (
    <div className="flex flex-col items-center justify-center py-20 gap-3">
      <div className="w-8 h-8 border-4 border-slate-700 border-t-blue-500 rounded-full animate-spin" />
      <p className="text-slate-400 text-sm">Loading security report…</p>
    </div>
  );

  if (error) return (
    <div className="flex flex-col items-center justify-center py-16 gap-3">
      <ShieldOff className="h-10 w-10 text-slate-500" />
      <p className="text-slate-400 text-sm">{error}</p>
      <button onClick={loadReport} className="text-xs text-blue-400 hover:text-blue-300 border border-blue-500/30 rounded-lg px-4 py-1.5">Retry</button>
    </div>
  );

  if (!report) return null;

  if (report.no_site_found) return (
    <div className="flex flex-col items-center justify-center py-16 gap-3">
      <Shield className="h-10 w-10 text-slate-500" />
      <p className="text-slate-300 font-medium">No Webroot Site Found</p>
      <p className="text-slate-400 text-sm text-center max-w-sm">We couldn't find a matching Webroot protection site for your account. Please contact our support team.</p>
    </div>
  );

  const score = report.security_score ?? 100;
  const scoreColor = score >= 80 ? "text-green-400" : score >= 60 ? "text-yellow-400" : "text-red-400";
  const ScoreIcon = score >= 80 ? ShieldCheck : score >= 60 ? Shield : ShieldAlert;

  return (
    <div className="space-y-4">
      {report.active_infection && (
        <div className="bg-red-500/10 border border-red-500/40 rounded-xl p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-red-400 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-red-300 font-semibold text-sm">Active Infection Detected</p>
            <p className="text-red-400/80 text-xs mt-0.5">{report.recommendation}</p>
          </div>
        </div>
      )}

      {/* Score + summary */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <ScoreRing score={score} />
          <div className="flex-1 space-y-3 w-full">
            <div className="flex items-center gap-2">
              <ScoreIcon className={`h-5 w-5 ${scoreColor}`} />
              <p className={`font-semibold ${scoreColor}`}>{score >= 80 ? "Good" : score >= 60 ? "Needs Attention" : "Critical"}</p>
              <span className="text-slate-500 text-xs ml-auto">{report.period_label}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: "Total Threats", value: report.total_threats, color: "text-white" },
                { label: "Critical", value: report.critical, color: "text-red-400" },
                { label: "High", value: report.high, color: "text-orange-400" },
                { label: "Medium / Low", value: (report.medium || 0) + (report.low || 0), color: "text-yellow-400" },
              ].map(({ label, value, color }) => (
                <div key={label} className="bg-slate-700/40 rounded-lg p-3 text-center">
                  <p className={`text-xl font-bold ${color}`}>{value}</p>
                  <p className="text-slate-400 text-xs mt-0.5">{label}</p>
                </div>
              ))}
            </div>
            {report.total_endpoints > 0 && (
              <div className="flex items-center gap-6 text-xs text-slate-400 pt-1">
                <span className="flex items-center gap-1.5"><Monitor className="h-3.5 w-3.5" />{report.total_endpoints} Endpoints</span>
                {report.infected_endpoints > 0 && <span className="flex items-center gap-1.5 text-red-400"><AlertTriangle className="h-3.5 w-3.5" />{report.infected_endpoints} Currently Infected</span>}
                {report.pcs_infected_24h > 0 && <span className="flex items-center gap-1.5 text-orange-400"><Activity className="h-3.5 w-3.5" />{report.pcs_infected_24h} Infected (24h)</span>}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recommendation */}
      {!report.active_infection && (
        <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-4 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-blue-400 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-slate-300 text-sm font-medium">Recommendation</p>
            <p className="text-slate-400 text-xs mt-1">{report.recommendation}</p>
          </div>
        </div>
      )}

      <div className="flex justify-end">
        <button onClick={loadReport} className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 border border-slate-700 rounded-lg px-3 py-1.5 transition-colors">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Report
        </button>
      </div>
    </div>
  );
}

// ─── Reusable PIN input boxes ─────────────────────────────────────────────────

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
          className={`w-14 h-14 text-center text-xl font-bold rounded-xl border-2 bg-slate-700 text-white focus:outline-none transition-colors ${digit ? "border-blue-500" : "border-slate-600"} ${error ? "border-red-500" : ""}`}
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
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <div className="h-14 w-14 rounded-2xl bg-blue-600 flex items-center justify-center mb-4 shadow-lg shadow-blue-500/20">
            <Lock className="h-7 w-7 text-white" />
          </div>
          <h1 className="text-white text-2xl font-bold">Client Portal</h1>
          <p className="text-slate-400 text-sm mt-1">Enter your email to continue</p>
        </div>
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-2xl space-y-4">
          {error && (
            <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />{error}
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              type="email"
              value={email}
              onChange={e => { setEmail(e.target.value); setError(""); }}
              placeholder="your@email.com"
              autoFocus
              required
              className="w-full bg-slate-700 border border-slate-600 text-white rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-blue-500 transition-colors placeholder:text-slate-500"
            />
            <button type="submit" disabled={!email.trim()}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-xl py-3 transition-colors">
              Continue
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

// ─── PIN login screen ─────────────────────────────────────────────────────────

function PinLoginScreen({ email, onSuccess, onBack }) {
  // Screens: "login" | "forgot" | "forgot_sent" | "set_new_pin"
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
  const inputs = useRef([]);
  const newInputs = useRef([]);
  const confirmInputs = useRef([]);

  // ── Login ──
  const handleLogin = async (e) => {
    e.preventDefault();
    const code = pin.join("");
    if (code.length < 4) { setError("Please enter your 4-digit PIN."); return; }
    setLoading(true);
    setError("");
    const res = await base44.functions.invoke("clientPortalAuth", { action: "verify_pin", pin: code, email });
    if (res.data?.success) {
      if (res.data.must_change_pin) {
        // Temp PIN accepted — ask for new PIN
        setPendingClientId(res.data.client_id);
        setPendingClientName(res.data.client_name);
        setPin(["", "", "", ""]);
        setScreen("set_new_pin");
      } else {
        onSuccess(res.data.client_id, res.data.client_name);
      }
    } else {
      setError(res.data?.error || "Invalid PIN.");
      setPin(["", "", "", ""]);
      inputs.current[0]?.focus();
    }
    setLoading(false);
  };

  // ── Request reset email ──
  const handleRequestReset = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    await base44.functions.invoke("clientPortalAuth", { action: "request_pin_reset", email: resetEmail.trim() });
    setLoading(false);
    setScreen("forgot_sent");
  };

  // ── Set new PIN ──
  const handleSetNewPin = async (e) => {
    e.preventDefault();
    const np = newPin.join("");
    const cp = confirmPin.join("");
    if (np.length < 4) { setError("Please enter a 4-digit PIN."); return; }
    if (np !== cp) { setError("PINs do not match. Please try again."); setConfirmPin(["", "", "", ""]); confirmInputs.current[0]?.focus(); return; }
    setLoading(true);
    setError("");
    const res = await base44.functions.invoke("clientPortalAuth", { action: "set_new_pin", client_id: pendingClientId, new_pin: np, email });
    if (res.data?.success) {
      onSuccess(pendingClientId, pendingClientName);
    } else {
      setError(res.data?.error || "Failed to set PIN.");
    }
    setLoading(false);
  };

  const Brand = () => (
    <div className="flex flex-col items-center mb-8">
      <div className="h-14 w-14 rounded-2xl bg-blue-600 flex items-center justify-center mb-4 shadow-lg shadow-blue-500/20">
        <Lock className="h-7 w-7 text-white" />
      </div>
      <h1 className="text-white text-2xl font-bold">Client Portal</h1>
      <p className="text-slate-400 text-sm mt-1">{email}</p>
    </div>
  );

  // ── Screens ──
  if (screen === "forgot") return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <Brand />
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-2xl space-y-5">
          <div className="text-center">
            <p className="text-white font-semibold">Reset Your PIN</p>
            <p className="text-slate-400 text-sm mt-1">Enter your registered email address and we'll send you a temporary PIN.</p>
          </div>
          {error && (
            <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />{error}
            </div>
          )}
          <form onSubmit={handleRequestReset} className="space-y-3">
            <input
              type="email"
              value={resetEmail}
              onChange={e => { setResetEmail(e.target.value); setError(""); }}
              placeholder="your@email.com"
              required
              className="w-full bg-slate-700 border border-slate-600 text-white rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-blue-500 transition-colors placeholder:text-slate-500"
            />
            <button type="submit" disabled={loading || !resetEmail.trim()}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-xl py-3 transition-colors">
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
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <Brand />
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-2xl space-y-5 text-center">
          <div className="h-14 w-14 rounded-full bg-green-500/20 border border-green-500/30 flex items-center justify-center mx-auto">
            <CheckCircle className="h-7 w-7 text-green-400" />
          </div>
          <div>
            <p className="text-white font-semibold">Check Your Email</p>
            <p className="text-slate-400 text-sm mt-2">A temporary PIN has been sent to <span className="text-white">{resetEmail}</span>. It expires in 15 minutes.</p>
          </div>
          <button onClick={() => { setScreen("login"); setPin(["", "", "", ""]); setError(""); }}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl py-3 transition-colors">
            Enter Temporary PIN
          </button>
        </div>
      </div>
    </div>
  );

  if (screen === "set_new_pin") return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <Brand />
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-2xl space-y-5">
          <div className="text-center">
            <p className="text-white font-semibold">Set a New PIN</p>
            <p className="text-slate-400 text-sm mt-1">Choose a new 4-digit PIN for your portal access.</p>
          </div>
          <form onSubmit={handleSetNewPin} className="space-y-5">
            <div className="space-y-2">
              <p className="text-xs text-slate-400 text-center">New PIN</p>
              <PinBoxes pin={newPin} setPin={p => { setNewPin(p); setError(""); }} error={!!error} showPin={showPin} inputsRef={newInputs} />
            </div>
            <div className="space-y-2">
              <p className="text-xs text-slate-400 text-center">Confirm PIN</p>
              <PinBoxes pin={confirmPin} setPin={p => { setConfirmPin(p); setError(""); }} error={!!error} showPin={showPin} inputsRef={confirmInputs} />
            </div>
            <button type="button" onClick={() => setShowPin(s => !s)} className="w-full flex items-center justify-center gap-1.5 text-xs text-slate-400 hover:text-slate-300 transition-colors">
              {showPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showPin ? "Hide PIN" : "Show PIN"}
            </button>
            {error && (
              <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />{error}
              </div>
            )}
            <button type="submit" disabled={loading || newPin.join("").length < 4 || confirmPin.join("").length < 4}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-xl py-3 transition-colors">
              {loading ? "Saving…" : "Save New PIN & Enter Portal"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  // Default: login screen
  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <Brand />
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-2xl">
          <p className="text-slate-300 text-sm font-medium mb-5 text-center">Enter your 4-digit security PIN</p>
          <form onSubmit={handleLogin} className="space-y-5">
            <PinBoxes pin={pin} setPin={p => { setPin(p); setError(""); }} error={!!error} showPin={showPin} inputsRef={inputs} />
            <button type="button" onClick={() => setShowPin(s => !s)} className="w-full flex items-center justify-center gap-1.5 text-xs text-slate-400 hover:text-slate-300 transition-colors">
              {showPin ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showPin ? "Hide PIN" : "Show PIN"}
            </button>
            {error && (
              <div className="flex items-center gap-2 text-red-400 text-sm bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />{error}
              </div>
            )}
            <button type="submit" disabled={loading || pin.join("").length < 4}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-xl py-3 transition-colors">
              {loading ? "Verifying…" : "Access Portal"}
            </button>
          </form>
          <div className="mt-4 flex items-center justify-between">
            <button onClick={onBack}
              className="text-xs text-slate-500 hover:text-slate-300 transition-colors">
              ← Change email
            </button>
            <button onClick={() => { setScreen("forgot"); setError(""); }}
              className="text-xs text-blue-400 hover:text-blue-300 transition-colors">
              Forgot PIN? Reset via email
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Robot Loading Screen ─────────────────────────────────────────────────────

function RobotLoadingScreen() {
  const messages = [
    "Fetching your invoices…",
    "Checking open tickets…",
    "Loading your assets…",
    "Crunching the numbers…",
    "Almost there…",
    "Just gathering all your data…",
  ];
  const [msgIdx, setMsgIdx] = useState(0);
  const [robotPos, setRobotPos] = useState({ x: 50, y: 50 });
  const [targetPos, setTargetPos] = useState({ x: 50, y: 50 });
  const [facing, setFacing] = useState(1); // 1 = right, -1 = left
  const [dots, setDots] = useState([]);
  const [collected, setCollected] = useState([]);

  // Cycle messages
  useEffect(() => {
    const t = setInterval(() => setMsgIdx(i => (i + 1) % messages.length), 1800);
    return () => clearInterval(t);
  }, []);

  // Spawn data dots
  useEffect(() => {
    const icons = ["📄", "🎫", "💻", "💰", "🔒", "📊"];
    const initial = Array.from({ length: 6 }, (_, i) => ({
      id: i,
      x: 10 + Math.random() * 80,
      y: 15 + Math.random() * 70,
      icon: icons[i % icons.length],
      collected: false,
    }));
    setDots(initial);
  }, []);

  // Robot moves toward nearest uncollected dot
  useEffect(() => {
    const uncollected = dots.filter(d => !d.collected);
    if (uncollected.length === 0) return;
    const nearest = uncollected.reduce((best, d) => {
      const dist = Math.hypot(d.x - robotPos.x, d.y - robotPos.y);
      return dist < Math.hypot(best.x - robotPos.x, best.y - robotPos.y) ? d : best;
    });
    setTargetPos({ x: nearest.x, y: nearest.y });
    setFacing(nearest.x > robotPos.x ? 1 : -1);
  }, [dots, robotPos]);

  // Animate robot toward target
  useEffect(() => {
    const interval = setInterval(() => {
      setRobotPos(prev => {
        const dx = targetPos.x - prev.x;
        const dy = targetPos.y - prev.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 2) {
          // Collect dot at this position
          setDots(d => d.map(dot =>
            !dot.collected && Math.hypot(dot.x - prev.x, dot.y - prev.y) < 5
              ? { ...dot, collected: true }
              : dot
          ));
          setCollected(c => [...c, Date.now()]);
          return prev;
        }
        const speed = 0.8;
        return { x: prev.x + (dx / dist) * speed, y: prev.y + (dy / dist) * speed };
      });
    }, 30);
    return () => clearInterval(interval);
  }, [targetPos]);

  // Reset dots when all collected
  useEffect(() => {
    if (dots.length > 0 && dots.every(d => d.collected)) {
      setTimeout(() => {
        const icons = ["📄", "🎫", "💻", "💰", "🔒", "📊"];
        setDots(Array.from({ length: 6 }, (_, i) => ({
          id: Date.now() + i,
          x: 10 + Math.random() * 80,
          y: 15 + Math.random() * 70,
          icon: icons[i % icons.length],
          collected: false,
        })));
      }, 400);
    }
  }, [dots]);

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center select-none overflow-hidden">
      {/* Arena */}
      <div className="relative w-80 h-64 bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden mb-6 shadow-2xl">
        {/* Grid lines */}
        <svg className="absolute inset-0 w-full h-full opacity-10" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#3b82f6" strokeWidth="0.5"/>
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />
        </svg>

        {/* Data dots */}
        {dots.map(dot => !dot.collected && (
          <div
            key={dot.id}
            className="absolute transition-opacity duration-300"
            style={{ left: `${dot.x}%`, top: `${dot.y}%`, transform: "translate(-50%, -50%)" }}
          >
            <div className="text-lg animate-bounce" style={{ animationDelay: `${dot.id * 0.2}s` }}>
              {dot.icon}
            </div>
          </div>
        ))}

        {/* Collection sparks */}
        {collected.slice(-3).map(ts => (
          <div key={ts} className="absolute pointer-events-none"
            style={{ left: `${robotPos.x}%`, top: `${robotPos.y}%`, transform: "translate(-50%,-50%)" }}>
            <div className="text-yellow-400 text-xs animate-ping">✨</div>
          </div>
        ))}

        {/* Robot */}
        <div
          className="absolute transition-none"
          style={{
            left: `${robotPos.x}%`,
            top: `${robotPos.y}%`,
            transform: `translate(-50%, -50%) scaleX(${facing})`,
          }}
        >
          <div className="flex flex-col items-center">
            {/* Head */}
            <div className="w-9 h-8 bg-blue-600 rounded-lg border-2 border-blue-400 flex items-center justify-center relative shadow-lg shadow-blue-500/40">
              {/* Eyes */}
              <div className="flex gap-1.5">
                <div className="w-2 h-2 bg-white rounded-full flex items-center justify-center">
                  <div className="w-1 h-1 bg-blue-900 rounded-full" />
                </div>
                <div className="w-2 h-2 bg-white rounded-full flex items-center justify-center">
                  <div className="w-1 h-1 bg-blue-900 rounded-full" />
                </div>
              </div>
              {/* Antenna */}
              <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-0.5 h-2.5 bg-blue-300">
                <div className="w-1.5 h-1.5 bg-yellow-400 rounded-full absolute -top-1 -left-0.5 animate-pulse" />
              </div>
            </div>
            {/* Body */}
            <div className="w-8 h-6 bg-blue-700 rounded border border-blue-500 mt-0.5 flex items-center justify-center">
              <div className="w-3 h-1.5 bg-blue-400 rounded-full animate-pulse" />
            </div>
            {/* Legs */}
            <div className="flex gap-1 mt-0.5">
              <div className="w-2 h-2 bg-blue-600 rounded-sm" />
              <div className="w-2 h-2 bg-blue-600 rounded-sm" />
            </div>
          </div>
        </div>

        {/* Trail */}
        <div
          className="absolute w-3 h-3 rounded-full bg-blue-500/20 border border-blue-500/30 pointer-events-none"
          style={{ left: `${robotPos.x}%`, top: `${robotPos.y}%`, transform: "translate(-50%,-50%)" }}
        />
      </div>

      {/* Message */}
      <div className="flex items-center gap-2 text-slate-300 text-sm font-medium">
        <div className="w-4 h-4 border-2 border-slate-600 border-t-blue-500 rounded-full animate-spin flex-shrink-0" />
        <span className="transition-all duration-500">{messages[msgIdx]}</span>
      </div>
      <p className="text-slate-600 text-xs mt-2">Our robot is fetching your data</p>
    </div>
  );
}

// ─── Main Portal ──────────────────────────────────────────────────────────────

export default function ClientPortal() {
  const [portalEmail, setPortalEmail] = useState("");
  const [emailConfirmed, setEmailConfirmed] = useState(false);
  const [pinVerified, setPinVerified] = useState(false);
  const [clientId, setClientId] = useState(null);
  const [clientName, setClientName] = useState("");

  const [client, setClient] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [assets, setAssets] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [tab, setTab] = useState("overview");
  const [notFound, setNotFound] = useState(false);

  const loadData = async (cId, email) => {
    setDataLoading(true);
    const res = await base44.functions.invoke("clientPortalAuth", { action: "get_portal_data", client_id: cId, email });
    if (res.data?.success) {
      setClient(res.data.client);
      setInvoices(res.data.invoices || []);
      setTickets(res.data.tickets || []);
      setAssets(res.data.assets || []);
    } else {
      setNotFound(true);
    }
    setDataLoading(false);
  };

  const handlePinSuccess = (cId, cName) => {
    setPinVerified(true);
    setClientId(cId);
    setClientName(cName);
    loadData(cId, portalEmail);
  };

  const handleLogout = () => {
    setPortalEmail("");
    setEmailConfirmed(false);
    setPinVerified(false);
    setClientId(null);
    setClientName("");
    setClient(null);
  };

  // Email entry screen
  if (!emailConfirmed) return <EmailEntryScreen onConfirm={(em) => { setPortalEmail(em); setEmailConfirmed(true); }} />;

  // PIN not yet verified
  if (!pinVerified) return <PinLoginScreen email={portalEmail} onSuccess={handlePinSuccess} onBack={() => setEmailConfirmed(false)} />;

  // Loading data
  if (dataLoading) return <RobotLoadingScreen />;


  if (notFound) return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-8 max-w-md text-center">
        <AlertCircle className="h-10 w-10 text-yellow-400 mx-auto mb-3" />
        <h2 className="text-white text-lg font-semibold mb-2">Account Not Found</h2>
        <p className="text-slate-400 text-sm">No client account is linked to <span className="text-white">{portalEmail}</span>. Please contact support.</p>
      </div>
    </div>
  );

  // Derived stats
  const openTickets = tickets.filter(t => !["Resolved", "Closed", "Cancelled"].includes(t.status));
  const resolvedTickets = tickets.filter(t => ["Resolved", "Closed", "Cancelled"].includes(t.status));
  const visibleInvoices = invoices.filter(i => i.status !== "Draft" && i.status !== "Cancelled");
  const overdueInvoices = visibleInvoices.filter(i => i.status === "Overdue" || (
    i.status !== "Paid" && i.due_date && new Date(i.due_date) < new Date()
  ));
  const totalOutstanding = visibleInvoices.reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0);
  const activeAssets = assets.filter(a => a.status === "Active");

  const TABS = [
    { key: "overview", label: "Overview", icon: BarChart2 },
    { key: "invoices", label: `Invoices (${visibleInvoices.length})`, icon: FileText },
    { key: "tickets", label: `Support (${tickets.length})`, icon: Ticket },
    { key: "assets", label: `Assets (${assets.length})`, icon: HardDrive },
    { key: "security", label: "Security", icon: Shield },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Header */}
      <div className="bg-slate-900 border-b border-slate-800 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-blue-600 flex items-center justify-center flex-shrink-0">
              <Wifi className="h-4 w-4 text-white" />
            </div>
            <div>
              <p className="text-white font-semibold leading-none">{clientName}</p>
              <p className="text-slate-400 text-xs mt-0.5">Client Portal</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => loadData(clientId)} className="text-slate-400 hover:text-white transition-colors p-1.5">
              <RefreshCw className="h-4 w-4" />
            </button>
            <button onClick={handleLogout} className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white border border-slate-700 rounded-md px-3 py-1.5 transition-colors">
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
        {/* Overdue alert banner */}
        {overdueInvoices.length > 0 && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-red-300 font-semibold text-sm">{overdueInvoices.length} Overdue Invoice{overdueInvoices.length !== 1 ? "s" : ""}</p>
              <p className="text-red-400/80 text-xs mt-0.5">
                Total outstanding: <strong>£{totalOutstanding.toFixed(2)}</strong>. Please contact our team to arrange payment.
              </p>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex border-b border-slate-800 gap-0 overflow-x-auto">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button key={key} onClick={() => setTab(key)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${tab === key ? "border-blue-500 text-white" : "border-transparent text-slate-400 hover:text-white"}`}>
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </div>

        {/* Overview */}
        {tab === "overview" && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: "Open Tickets", value: openTickets.length, color: "text-blue-400", sub: `${resolvedTickets.length} resolved` },
                { label: "Active Assets", value: activeAssets.length, color: "text-cyan-400", sub: `${assets.length} total` },
                { label: "Overdue Invoices", value: overdueInvoices.length, color: overdueInvoices.length > 0 ? "text-red-400" : "text-green-400", sub: overdueInvoices.length > 0 ? "Action required" : "All clear" },
                { label: "Amount Due", value: `£${totalOutstanding.toFixed(2)}`, color: totalOutstanding > 0 ? "text-orange-400" : "text-green-400", sub: `${visibleInvoices.length} invoices` },
              ].map(({ label, value, color, sub }) => (
                <div key={label} className="bg-slate-800 border border-slate-700 rounded-xl p-4 text-center">
                  <p className={`text-2xl font-bold ${color}`}>{value}</p>
                  <p className="text-slate-400 text-xs mt-1">{label}</p>
                  <p className="text-slate-500 text-xs mt-0.5">{sub}</p>
                </div>
              ))}
            </div>

            {/* Open tickets preview */}
            {openTickets.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Support Tickets</h3>
                {openTickets.slice(0, 3).map(t => <TicketCard key={t.id} ticket={t} />)}
                {openTickets.length > 3 && (
                  <button onClick={() => setTab("tickets")} className="text-xs text-blue-400 hover:text-blue-300 transition-colors">
                    +{openTickets.length - 3} more → View all tickets
                  </button>
                )}
              </div>
            )}

            {/* Overdue invoices preview */}
            {overdueInvoices.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-red-500/80 uppercase tracking-wider">Overdue Invoices</h3>
                {overdueInvoices.slice(0, 3).map(inv => <InvoiceCard key={inv.id} invoice={inv} />)}
                {overdueInvoices.length > 3 && (
                  <button onClick={() => setTab("invoices")} className="text-xs text-blue-400 hover:text-blue-300 transition-colors">
                    +{overdueInvoices.length - 3} more → View all invoices
                  </button>
                )}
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
          <div className="space-y-4">
            {openTickets.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active ({openTickets.length})</h3>
                {openTickets.map(t => <TicketCard key={t.id} ticket={t} />)}
              </div>
            )}
            {resolvedTickets.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Resolved / Closed ({resolvedTickets.length})</h3>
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

        {/* Security */}
        {tab === "security" && client && <SecurityTab client={client} />}
      </div>

      <div className="h-8" />
    </div>
  );
}
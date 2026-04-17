import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { X, CreditCard, Edit2, Trash2, RefreshCw, Save, AlertTriangle, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DEFAULT_PAYMENT_METHODS = ["Cash", "BACS", "Cheque", "Square", "Klarna", "PayPal", "SumUp", "On Account", "Credit"];
const statusColors = { Draft: "slate", Sent: "blue", Paid: "green", Overdue: "red", Cancelled: "slate", Partial: "yellow" };

function computeStatus(total, paid, dueDate, currentStatus) {
  if (currentStatus === "Draft" || currentStatus === "Cancelled") return currentStatus;
  if (total > 0 && paid >= total) return "Paid";
  if (paid > 0 && paid < total) return "Partial";
  if (dueDate && new Date(dueDate) < new Date() && paid < total) return "Overdue";
  return currentStatus || "Sent";
}

function buildLogEntry(action, before, after, user) {
  return {
    timestamp: new Date().toISOString(),
    action,
    user: user || "Unknown",
    before: before || null,
    after: after || null,
  };
}

export default function ManagePaymentsModal({ invoice, clients, onClose, onSave }) {
  const [payments, setPayments] = useState(
    (invoice.payments || []).map((p, i) => ({ ...p, _idx: i }))
  );
  const isPaid = invoice.status === "Paid";
  const [pendingLog, setPendingLog] = useState([]);
  const [editingIdx, setEditingIdx] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [editSnapshot, setEditSnapshot] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [tab, setTab] = useState("payments"); // "payments" | "log"

  const client = clients?.find(c => c.id === invoice.client_id);
  const totalPaid = payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const balance = Math.max(0, (invoice.total || 0) - totalPaid);
  const existingLog = invoice.payment_audit_log || [];

  const startEdit = (p) => {
    setEditingIdx(p._idx);
    setEditForm({ ...p });
    setEditSnapshot({ ...p });
  };

  const cancelEdit = () => { setEditingIdx(null); setEditForm({}); setEditSnapshot(null); };

  const saveEdit = async () => {
    const before = { ...editSnapshot };
    const after = { ...editForm };
    delete before._idx; delete after._idx;
    const user = (await base44.auth.me().catch(() => null))?.full_name || "Staff";
    const entry = buildLogEntry("edited", before, after, user);
    setPayments(prev => prev.map(p => p._idx === editingIdx ? { ...editForm, _idx: editingIdx } : p));
    setPendingLog(prev => [...prev, entry]);
    setEditingIdx(null);
    setEditForm({});
    setEditSnapshot(null);
  };

  const removePayment = async (idx) => {
    const target = payments.find(p => p._idx === idx);
    const before = { ...target };
    delete before._idx;
    const user = (await base44.auth.me().catch(() => null))?.full_name || "Staff";
    const entry = buildLogEntry("removed", before, null, user);
    setPayments(prev => prev.filter(p => p._idx !== idx));
    setPendingLog(prev => [...prev, entry]);
    setConfirm(null);
  };

  const addRefund = async (p) => {
    const newIdx = Date.now();
    const refundPayment = {
      id: `pay_${newIdx}_refund`,
      payment_type: p.payment_type,
      amount: -(Math.abs(parseFloat(p.amount) || 0)),
      payment_date: new Date().toISOString().split("T")[0],
      reference: `Refund of ${p.reference || p.payment_type}`,
      notes: "Refund",
    };
    const user = (await base44.auth.me().catch(() => null))?.full_name || "Staff";
    const entry = buildLogEntry("refund_added", null, refundPayment, user);
    setPayments(prev => [...prev, { ...refundPayment, _idx: newIdx }]);
    setPendingLog(prev => [...prev, entry]);
    setConfirm(null);
  };

  const persist = async () => {
    setSaving(true);
    const clean = payments.map(({ _idx, ...rest }) => rest);
    const newTotalPaid = Math.round(clean.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0) * 100) / 100;
    const newStatus = computeStatus(invoice.total || 0, newTotalPaid, invoice.due_date, invoice.status);
    const updatedLog = [...existingLog, ...pendingLog];
    await base44.entities.Invoice.update(invoice.id, {
      payments: clean,
      amount_paid: Math.max(0, newTotalPaid),
      status: newStatus,
      payment_audit_log: updatedLog,
    });
    setSaving(false);
    onSave();
  };

  const allLog = [...existingLog, ...pendingLog].slice().reverse();

  const actionLabels = {
    edited: { label: "Edited", color: "text-blue-400 bg-blue-500/10" },
    removed: { label: "Removed", color: "text-red-400 bg-red-500/10" },
    refund_added: { label: "Refund Added", color: "text-orange-400 bg-orange-500/10" },
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[70] p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-2xl flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-800 flex-shrink-0">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-green-400" /> Manage Payments
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">{invoice.invoice_number} — {client?.company_name}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        {/* Invoice summary */}
        <div className="px-4 py-3 border-b border-slate-800 bg-slate-800/50 flex-shrink-0">
          <div className="flex gap-6 text-sm">
            <div>
              <span className="text-slate-400 text-xs">Invoice Total</span>
              <p className="text-white font-semibold">£{(invoice.total || 0).toFixed(2)}</p>
            </div>
            <div>
              <span className="text-slate-400 text-xs">Total Paid</span>
              <p className="text-green-400 font-semibold">£{totalPaid.toFixed(2)}</p>
            </div>
            <div>
              <span className="text-slate-400 text-xs">Balance Due</span>
              <p className={`font-semibold ${balance > 0 ? "text-yellow-400" : "text-green-400"}`}>£{balance.toFixed(2)}</p>
            </div>
            <div>
              <span className="text-slate-400 text-xs">Status</span>
              <p className={`text-xs px-2 py-0.5 rounded inline-block mt-0.5 bg-${statusColors[computeStatus(invoice.total||0, totalPaid, invoice.due_date, invoice.status)]||"slate"}-500/20 text-${statusColors[computeStatus(invoice.total||0, totalPaid, invoice.due_date, invoice.status)]||"slate"}-400`}>
                {computeStatus(invoice.total || 0, totalPaid, invoice.due_date, invoice.status)}
              </p>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-800 flex-shrink-0">
          <button onClick={() => setTab("payments")}
            className={`px-4 py-2.5 text-xs font-medium transition-colors border-b-2 ${tab === "payments" ? "border-green-400 text-green-400" : "border-transparent text-slate-400 hover:text-white"}`}>
            Payments ({payments.length})
          </button>
          <button onClick={() => setTab("log")}
            className={`px-4 py-2.5 text-xs font-medium transition-colors border-b-2 flex items-center gap-1.5 ${tab === "log" ? "border-blue-400 text-blue-400" : "border-transparent text-slate-400 hover:text-white"}`}>
            <History className="h-3.5 w-3.5" /> Audit Log {allLog.length > 0 && `(${allLog.length})`}
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {isPaid && tab === "payments" && (
            <div className="px-3 py-2.5 bg-green-500/10 border border-green-500/30 rounded-lg text-xs text-green-300 mb-2">
              This invoice is <strong>Paid</strong>. You can only remove payments to unlock editing. Adding or editing payments is disabled.
            </div>
          )}
          {tab === "payments" ? (
            <>
              {payments.length === 0 && (
                <p className="text-center text-slate-500 py-8 text-sm">No payments recorded.</p>
              )}
              {payments.map((p) => (
                <div key={p._idx} className={`rounded-lg border ${parseFloat(p.amount) < 0 ? "bg-red-500/10 border-red-500/30" : "bg-slate-800 border-slate-700"}`}>
                  {editingIdx === p._idx ? (
                    <div className="p-3 space-y-3">
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="text-xs text-slate-400 mb-1 block">Payment Method</label>
                          <select value={editForm.payment_type || ""} onChange={e => setEditForm(f => ({ ...f, payment_type: e.target.value }))}
                            className="w-full rounded bg-slate-700 border border-slate-600 text-white text-xs px-2 py-1.5">
                            {DEFAULT_PAYMENT_METHODS.map(m => <option key={m}>{m}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="text-xs text-slate-400 mb-1 block">Amount (£)</label>
                          <Input type="number" step="0.01" value={editForm.amount || ""}
                            onChange={e => setEditForm(f => ({ ...f, amount: e.target.value }))}
                            className="bg-slate-700 border-slate-600 text-white text-xs h-8" />
                        </div>
                        <div>
                          <label className="text-xs text-slate-400 mb-1 block">Date</label>
                          <Input type="date" value={editForm.payment_date || ""}
                            onChange={e => setEditForm(f => ({ ...f, payment_date: e.target.value }))}
                            className="bg-slate-700 border-slate-600 text-white text-xs h-8" />
                        </div>
                        <div className="col-span-3">
                          <label className="text-xs text-slate-400 mb-1 block">Reference</label>
                          <Input value={editForm.reference || ""} onChange={e => setEditForm(f => ({ ...f, reference: e.target.value }))}
                            placeholder="Reference / notes..."
                            className="bg-slate-700 border-slate-600 text-white text-xs h-8" />
                        </div>
                      </div>
                      <div className="flex gap-2 justify-end">
                        <Button size="sm" variant="outline" className="h-7 text-xs border-slate-600 text-slate-300" onClick={cancelEdit}>Cancel</Button>
                        <Button size="sm" className="h-7 text-xs bg-blue-600 hover:bg-blue-700 gap-1" onClick={saveEdit}>
                          <Save className="h-3 w-3" /> Save
                        </Button>
                      </div>
                    </div>
                  ) : confirm?.idx === p._idx ? (
                    <div className="p-3 flex items-center gap-3">
                      <AlertTriangle className="h-4 w-4 text-yellow-400 flex-shrink-0" />
                      <p className="text-xs text-slate-300 flex-1">
                        {confirm.action === "delete" ? "Remove this payment? This will recalculate the balance." : "Add a refund entry for this payment?"}
                      </p>
                      <Button size="sm" variant="outline" className="h-6 text-xs border-slate-600 text-slate-300" onClick={() => setConfirm(null)}>No</Button>
                      <Button size="sm" className={`h-6 text-xs ${confirm.action === "delete" ? "bg-red-600 hover:bg-red-700" : "bg-orange-600 hover:bg-orange-700"}`}
                        onClick={() => confirm.action === "delete" ? removePayment(p._idx) : addRefund(p)}>
                        Yes
                      </Button>
                    </div>
                  ) : (
                    <div className="p-3 flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-medium text-slate-300 bg-slate-700 px-2 py-0.5 rounded">{p.payment_type}</span>
                          <span className="text-xs text-slate-400">{p.payment_date}</span>
                          {p.reference && <span className="text-xs text-slate-500 truncate">{p.reference}</span>}
                          {parseFloat(p.amount) < 0 && <span className="text-xs text-red-400 bg-red-500/10 px-1.5 py-0.5 rounded">Refund</span>}
                        </div>
                      </div>
                      <span className={`font-semibold text-sm ${parseFloat(p.amount) < 0 ? "text-red-400" : "text-green-400"}`}>
                        {parseFloat(p.amount) < 0 ? "-" : "+"}£{Math.abs(parseFloat(p.amount) || 0).toFixed(2)}
                      </span>
                      <div className="flex gap-1 flex-shrink-0">
                        {!isPaid && (
                          <button onClick={() => startEdit(p)} title="Edit"
                            className="p-1.5 rounded text-slate-400 hover:text-blue-400 hover:bg-blue-500/10 transition-colors">
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {!isPaid && parseFloat(p.amount) > 0 && (
                          <button onClick={() => setConfirm({ idx: p._idx, action: "refund" })} title="Refund"
                            className="p-1.5 rounded text-slate-400 hover:text-orange-400 hover:bg-orange-500/10 transition-colors">
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button onClick={() => setConfirm({ idx: p._idx, action: "delete" })} title="Remove"
                          className="p-1.5 rounded text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </>
          ) : (
            /* Audit Log tab */
            <>
              {allLog.length === 0 && (
                <p className="text-center text-slate-500 py-8 text-sm">No changes logged yet.</p>
              )}
              {allLog.map((entry, i) => {
                const cfg = actionLabels[entry.action] || { label: entry.action, color: "text-slate-400 bg-slate-700" };
                return (
                  <div key={i} className="bg-slate-800 border border-slate-700 rounded-lg p-3 space-y-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded ${cfg.color}`}>{cfg.label}</span>
                      <span className="text-xs text-slate-400">{new Date(entry.timestamp).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                      <span className="text-xs text-slate-500">by {entry.user}</span>
                      {i < pendingLog.length && <span className="text-xs text-yellow-400 bg-yellow-500/10 px-1.5 py-0.5 rounded">Unsaved</span>}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {entry.before && (
                        <div className="bg-red-500/5 border border-red-500/20 rounded p-2">
                          <p className="text-slate-500 mb-1 font-medium">Before</p>
                          <p className="text-slate-300">{entry.before.payment_type} — £{Math.abs(parseFloat(entry.before.amount)||0).toFixed(2)}</p>
                          {entry.before.payment_date && <p className="text-slate-500">{entry.before.payment_date}</p>}
                          {entry.before.reference && <p className="text-slate-500">{entry.before.reference}</p>}
                        </div>
                      )}
                      {entry.after && (
                        <div className="bg-green-500/5 border border-green-500/20 rounded p-2">
                          <p className="text-slate-500 mb-1 font-medium">After</p>
                          <p className="text-slate-300">{entry.after.payment_type} — £{Math.abs(parseFloat(entry.after.amount)||0).toFixed(2)}</p>
                          {entry.after.payment_date && <p className="text-slate-500">{entry.after.payment_date}</p>}
                          {entry.after.reference && <p className="text-slate-500">{entry.after.reference}</p>}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 p-4 border-t border-slate-800 flex-shrink-0">
          <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Discard</Button>
          <Button onClick={persist} disabled={saving} className="bg-green-600 hover:bg-green-700">
            {saving ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </div>
    </div>
  );
}
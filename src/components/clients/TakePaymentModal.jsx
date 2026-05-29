import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, CreditCard, Wallet, Loader2, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePaymentMethods } from "@/hooks/usePaymentMethods";
import { printInvoiceReceipt } from "@/utils/invoiceReceiptPrint";
import { Printer } from "lucide-react";

const OPEN_STATUSES = ["New", "Sent", "Overdue", "Partial", "Draft"];

export default function TakePaymentModal({ client, onClose, onSave }) {
  const paymentMethods = usePaymentMethods();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [openInvoices, setOpenInvoices] = useState([]);
  const [availableCredits, setAvailableCredits] = useState([]);
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split("T")[0]);
  const [reference, setReference] = useState("");
  // Map of invoiceId -> amount to apply
  const [allocations, setAllocations] = useState({});
  const [newPaymentAmount, setNewPaymentAmount] = useState("");
  const [done, setDone] = useState(false);
  const [lastSavedInvoice, setLastSavedInvoice] = useState(null);

  const totalAvailableCredit = availableCredits.reduce((s, c) => s + (c.amount - (c.amount_used || 0)), 0);
  const totalAllocated = Object.values(allocations).reduce((s, v) => s + (parseFloat(v) || 0), 0);
  const newAmt = parseFloat(newPaymentAmount) || 0;
  const grandTotal = newAmt + totalAvailableCredit; // what's available to distribute

  useEffect(() => {
    Promise.all([
      base44.entities.Invoice.filter({ client_id: client.id }),
      base44.entities.ClientCredit.filter({ client_id: client.id, status: "Available" }),
      base44.entities.ClientCredit.filter({ client_id: client.id, status: "Partially Used" }),
    ]).then(([invs, av, pa]) => {
      const open = invs.filter(i => OPEN_STATUSES.includes(i.status));
      setOpenInvoices(open);
      const allCredits = [...av, ...pa].filter(c => (c.amount - (c.amount_used || 0)) > 0);
      setAvailableCredits(allCredits);
      // Pre-fill allocations with the outstanding balance per invoice
      const init = {};
      open.forEach(inv => {
        const bal = Math.max(0, (inv.total || 0) - (inv.amount_paid || 0));
        init[inv.id] = bal.toFixed(2);
      });
      setAllocations(init);
      setLoading(false);
    });
  }, [client.id]);

  const balance = (invId) => {
    const inv = openInvoices.find(i => i.id === invId);
    if (!inv) return 0;
    return Math.max(0, Math.round(((inv.total || 0) - (inv.amount_paid || 0)) * 100) / 100);
  };

  const computeStatus = (inv, newPaid) => {
    const total = inv.total || 0;
    const bal = Math.round((total - newPaid) * 100) / 100;
    if (bal <= 0) return "Paid";
    if (newPaid > 0) return "Partial";
    if (inv.due_date && new Date(inv.due_date) < new Date()) return "Overdue";
    return inv.status;
  };

  const handleSave = async () => {
    const toProcess = Object.entries(allocations).filter(([, v]) => parseFloat(v) > 0);
    if (toProcess.length === 0 && newAmt === 0) {
      alert("Enter a payment amount or allocate credit to invoices.");
      return;
    }
    setSaving(true);

    let creditRemaining = totalAvailableCredit;
    let creditRecordsRemaining = [...availableCredits.map(c => ({ ...c, _avail: c.amount - (c.amount_used || 0) }))];

    // If new payment & no open invoices, just store as credit
    if (toProcess.length === 0 && newAmt > 0) {
      await base44.entities.ClientCredit.create({
        client_id: client.id,
        amount: newAmt,
        amount_used: 0,
        payment_type: paymentMethod,
        payment_date: paymentDate,
        reference: reference || "On Account",
        status: "Available",
      });
      setSaving(false);
      onSave();
      return;
    }

    let lastInv = null;
    for (const [invId, amtStr] of toProcess) {
      const inv = openInvoices.find(i => i.id === invId);
      if (!inv) continue;
      let amt = parseFloat(amtStr) || 0;
      const payments = [...(inv.payments || [])];

      // First apply from new payment cash
      let cashToApply = Math.min(amt, newAmt > 0 ? newAmt : 0);
      // Then from credits
      let creditToApply = Math.max(0, amt - cashToApply);
      creditToApply = Math.min(creditToApply, creditRemaining);

      const totalApplied = cashToApply + creditToApply;
      if (totalApplied <= 0) continue;

      if (cashToApply > 0) {
        payments.push({
          id: `pay_${Date.now()}_${invId.slice(0, 4)}`,
          payment_type: paymentMethod,
          amount: cashToApply,
          payment_date: paymentDate,
          reference: reference,
        });
      }
      if (creditToApply > 0) {
        payments.push({
          id: `pay_cr_${Date.now()}_${invId.slice(0, 4)}`,
          payment_type: "Credit",
          amount: creditToApply,
          payment_date: paymentDate,
          reference: "Applied from account credit",
        });
        // Deduct from credit records oldest first
        let rem = creditToApply;
        for (const cr of creditRecordsRemaining) {
          if (rem <= 0) break;
          const toDeduct = Math.min(rem, cr._avail);
          cr._avail -= toDeduct;
          await base44.entities.ClientCredit.update(cr.id, {
            amount_used: (cr.amount_used || 0) + toDeduct,
            status: cr._avail <= 0 ? "Fully Used" : "Partially Used",
          });
          rem -= toDeduct;
        }
        creditRemaining -= creditToApply;
      }

      const newAmountPaid = Math.round(((inv.amount_paid || 0) + totalApplied) * 100) / 100;
      const newStatus = computeStatus(inv, newAmountPaid);
      await base44.entities.Invoice.update(invId, { payments, amount_paid: newAmountPaid, status: newStatus });
      lastInv = { ...inv, payments, amount_paid: newAmountPaid, status: newStatus };
    }

    // If new payment and any leftover (not applied to invoices), store as credit
    const totalCashApplied = toProcess.reduce((s, [, v]) => s + Math.min(parseFloat(v) || 0, newAmt), 0);
    const leftover = newAmt - totalCashApplied;
    if (leftover > 0.001) {
      await base44.entities.ClientCredit.create({
        client_id: client.id,
        amount: leftover,
        amount_used: 0,
        payment_type: paymentMethod,
        payment_date: paymentDate,
        reference: reference || "On Account",
        status: "Available",
      });
    }

    setSaving(false);
    setLastSavedInvoice(lastInv);
    setDone(true);
  };

  const totalOutstanding = openInvoices.reduce((s, inv) => s + Math.max(0, (inv.total || 0) - (inv.amount_paid || 0)), 0);

  if (done) {
    return (
      <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
        <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm shadow-2xl p-6 space-y-5 text-center">
          <div className="flex justify-center">
            <div className="h-14 w-14 rounded-full bg-green-100 flex items-center justify-center">
              <CheckCircle2 className="h-8 w-8 text-green-600" />
            </div>
          </div>
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Payment Recorded</h3>
            <p className="text-sm text-slate-500 mt-1">Invoices have been updated successfully.</p>
          </div>
          <div className="flex gap-2 justify-center">
            {lastSavedInvoice && (
              <Button variant="outline" onClick={() => printInvoiceReceipt(lastSavedInvoice, client)} className="border-teal-600 text-teal-600 hover:bg-teal-50 gap-1.5">
                <Printer className="h-4 w-4" /> Print Receipt
              </Button>
            )}
            <Button onClick={onSave} className="bg-green-600 hover:bg-green-700">Done</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-200">
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-green-600" /> Take Payment — {client.company_name}
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {loading ? (
            <div className="flex items-center justify-center py-12 gap-3 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" /> Loading...
            </div>
          ) : (
            <>
              {/* Summary strip */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-center">
                  <p className="text-xs text-slate-500 mb-0.5">Open Invoices</p>
                  <p className="text-lg font-bold text-slate-900">{openInvoices.length}</p>
                </div>
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-center">
                  <p className="text-xs text-yellow-700 mb-0.5">Total Outstanding</p>
                  <p className="text-lg font-bold text-yellow-800">£{totalOutstanding.toFixed(2)}</p>
                </div>
                <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-center">
                  <p className="text-xs text-green-700 mb-0.5 flex items-center justify-center gap-1"><Wallet className="h-3 w-3" />Available Credit</p>
                  <p className="text-lg font-bold text-green-800">£{totalAvailableCredit.toFixed(2)}</p>
                </div>
              </div>

              {/* Payment details */}
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 md:col-span-1">
                  <label className="text-xs text-slate-500 mb-1 block">New Payment Amount (£)</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newPaymentAmount}
                    onChange={e => setNewPaymentAmount(e.target.value)}
                    placeholder="0.00"
                    className="text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Payment Method</label>
                  <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}
                    className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2">
                    {paymentMethods.map(m => <option key={m}>{m}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Payment Date</label>
                  <Input type="date" value={paymentDate} onChange={e => setPaymentDate(e.target.value)} className="text-sm" />
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Reference (optional)</label>
                  <Input value={reference} onChange={e => setReference(e.target.value)} placeholder="Cheque #, transaction ID..." className="text-sm" />
                </div>
              </div>

              {/* Open invoices allocation */}
              {openInvoices.length === 0 ? (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-center text-sm text-slate-500">
                  No open invoices. Payment will be stored as account credit.
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-medium text-slate-700">Allocate to Open Invoices</h3>
                    <div className="flex gap-2">
                      <button
                        className="text-xs text-blue-600 hover:underline"
                        onClick={() => {
                          const init = {};
                          openInvoices.forEach(inv => {
                            init[inv.id] = Math.max(0, (inv.total || 0) - (inv.amount_paid || 0)).toFixed(2);
                          });
                          setAllocations(init);
                        }}
                      >
                        Fill all balances
                      </button>
                      <button
                        className="text-xs text-slate-400 hover:underline"
                        onClick={() => {
                          const init = {};
                          openInvoices.forEach(inv => { init[inv.id] = "0.00"; });
                          setAllocations(init);
                        }}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2 text-left text-xs font-medium text-slate-500">Invoice #</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-slate-500">Date</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-slate-500">Status</th>
                          <th className="px-3 py-2 text-right text-xs font-medium text-slate-500">Total</th>
                          <th className="px-3 py-2 text-right text-xs font-medium text-slate-500">Outstanding</th>
                          <th className="px-3 py-2 text-right text-xs font-medium text-slate-500">Apply (£)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {openInvoices.map(inv => {
                          const bal = balance(inv.id);
                          return (
                            <tr key={inv.id} className="border-b border-slate-100 last:border-0">
                              <td className="px-3 py-2 font-mono text-xs text-slate-600">{inv.invoice_number || "—"}</td>
                              <td className="px-3 py-2 text-xs text-slate-500">{inv.invoice_date || "—"}</td>
                              <td className="px-3 py-2">
                                <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                                  inv.status === "Overdue" ? "bg-red-100 text-red-700" :
                                  inv.status === "Partial" ? "bg-orange-100 text-orange-700" :
                                  "bg-slate-100 text-slate-600"
                                }`}>{inv.status}</span>
                              </td>
                              <td className="px-3 py-2 text-right text-slate-700">£{(inv.total || 0).toFixed(2)}</td>
                              <td className="px-3 py-2 text-right font-medium text-yellow-700">£{bal.toFixed(2)}</td>
                              <td className="px-3 py-2 text-right">
                                <Input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  max={bal}
                                  value={allocations[inv.id] ?? ""}
                                  onChange={e => setAllocations(a => ({ ...a, [inv.id]: e.target.value }))}
                                  className="w-24 text-sm text-right ml-auto h-7"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Totals summary */}
                  <div className="mt-3 bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm space-y-1">
                    {newAmt > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>New payment ({paymentMethod})</span>
                        <span>£{newAmt.toFixed(2)}</span>
                      </div>
                    )}
                    {totalAvailableCredit > 0 && (
                      <div className="flex justify-between text-green-700">
                        <span>Available credit</span>
                        <span>£{totalAvailableCredit.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1 mt-1">
                      <span>Total being applied</span>
                      <span className={totalAllocated > grandTotal + 0.001 ? "text-red-600" : "text-green-700"}>
                        £{totalAllocated.toFixed(2)}
                      </span>
                    </div>
                    {totalAllocated > grandTotal + 0.001 && (
                      <p className="text-xs text-red-600">Amount allocated exceeds available funds.</p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 p-4 border-t border-slate-200">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            onClick={handleSave}
            disabled={saving || loading || totalAllocated > grandTotal + 0.001}
            className="bg-green-600 hover:bg-green-700 gap-1.5"
          >
            {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving...</> : <><CreditCard className="h-4 w-4" /> Record Payment</>}
          </Button>
        </div>
      </div>
    </div>
  );
}
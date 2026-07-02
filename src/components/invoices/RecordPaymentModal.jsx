import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useDraggable } from "@/hooks/useDraggable";
import { X, CreditCard, Wallet, CheckCircle2, Ticket, Printer } from "lucide-react";
import { printInvoiceReceipt } from "@/utils/invoiceReceiptPrint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePaymentMethods } from "@/hooks/usePaymentMethods";

export default function RecordPaymentModal({ invoice, clients, onClose, onSave }) {
  const paymentMethods = usePaymentMethods();
  const { dragHandleProps, modalStyle } = useDraggable();
  const [form, setForm] = useState({
    payment_type: "Cash",
    amount: (Math.round(Math.max(0, (invoice.total || 0) - (invoice.amount_paid || 0)) * 100) / 100).toFixed(2),
    payment_date: new Date().toISOString().split("T")[0],
    reference: "",
    notes: "",
    isRefund: false,
  });
  const [saving, setSaving] = useState(false);
  const [availableCredits, setAvailableCredits] = useState([]);
  const [applyCredit, setApplyCredit] = useState(false);
  const [creditAmountToApply, setCreditAmountToApply] = useState("");
  const [resolveTicketPrompt, setResolveTicketPrompt] = useState(null); // { ticketId, ticketNumber }
  const [savedInvoice, setSavedInvoice] = useState(null); // invoice state after save, for receipt printing
  const balance = Math.round(Math.max(0, (invoice.total || 0) - (invoice.amount_paid || 0)) * 100) / 100;
  const client = clients?.find(c => c.id === invoice.client_id);

  const totalAvailableCredit = availableCredits.reduce((sum, c) => sum + (c.amount - (c.amount_used || 0)), 0);

  useEffect(() => {
    if (invoice.client_id) {
      Promise.all([
        base44.entities.ClientCredit.filter({ client_id: invoice.client_id, status: "Available" }),
        base44.entities.ClientCredit.filter({ client_id: invoice.client_id, status: "Partially Used" }),
      ]).then(([av, pa]) => {
        const all = [...av, ...pa].filter(c => (c.amount - (c.amount_used || 0)) > 0);
        setAvailableCredits(all);
      }).catch(() => {});
    }
  }, []);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const computeStatus = (total, paid, dueDate, currentStatus) => {
    if (currentStatus === "Cancelled") return currentStatus;
    const roundedTotal = Math.round((total || 0) * 100) / 100;
    const roundedPaid = Math.round((paid || 0) * 100) / 100;
    const balance = Math.round((roundedTotal - roundedPaid) * 100) / 100;
    if (roundedTotal > 0 && balance <= 0) return "Paid";
    if (roundedPaid > 0 && balance > 0) return "Partial";
    if (dueDate && new Date(dueDate) < new Date() && balance > 0) return "Overdue";
    return currentStatus || "Sent";
  };

  const save = async () => {
    setSaving(true);

    const payments = [...(invoice.payments || [])];
    let totalAdded = 0;

    // Apply credit if selected
    if (applyCredit && parseFloat(creditAmountToApply) > 0) {
      const creditAmt = Math.min(parseFloat(creditAmountToApply), balance, totalAvailableCredit);
      if (creditAmt > 0) {
        payments.push({
          id: `pay_${Date.now()}_cr`,
          payment_type: "Credit",
          amount: creditAmt,
          payment_date: form.payment_date,
          reference: "Applied from account credit",
        });
        totalAdded += creditAmt;

        // Deduct from credit records oldest first
        let remaining = creditAmt;
        for (const cr of availableCredits) {
          if (remaining <= 0) break;
          const crAvail = cr.amount - (cr.amount_used || 0);
          const toDeduct = Math.min(remaining, crAvail);
          const newUsed = (cr.amount_used || 0) + toDeduct;
          await base44.entities.ClientCredit.update(cr.id, {
            amount_used: newUsed,
            status: newUsed >= cr.amount ? "Fully Used" : "Partially Used",
          });
          remaining -= toDeduct;
        }
      }
    }

    // Add regular payment or refund if amount entered
    if (form.amount && parseFloat(form.amount) > 0) {
      const paymentAmount = form.isRefund ? -parseFloat(form.amount) : parseFloat(form.amount);
      payments.push({
        id: `pay_${Date.now()}`,
        payment_type: form.payment_type,
        amount: paymentAmount,
        payment_date: form.payment_date,
        reference: form.reference,
        notes: form.notes,
      });
      totalAdded += paymentAmount;

      if (form.payment_type === "On Account" && !form.isRefund) {
        await base44.entities.ClientCredit.create({
          client_id: invoice.client_id,
          amount: parseFloat(form.amount),
          amount_used: 0,
          payment_type: "On Account",
          payment_date: form.payment_date,
          reference: form.reference || `Credit for INV-${invoice.invoice_number}`,
          notes: form.notes,
          status: "Available",
        });
      }
    }

    if (totalAdded <= 0) { alert("Enter an amount or apply credit."); setSaving(false); return; }

    const newAmountPaid = Math.round(((invoice.amount_paid || 0) + totalAdded) * 100) / 100;
    const newStatus = computeStatus(invoice.total || 0, newAmountPaid, invoice.due_date, invoice.status);

    await base44.entities.Invoice.update(invoice.id, { payments, amount_paid: newAmountPaid, status: newStatus });
    const updatedInvoice = { ...invoice, payments, amount_paid: newAmountPaid, status: newStatus };
    setSavedInvoice(updatedInvoice);

    // If invoice is now fully paid, check for Trial items and create CRM tasks
    if (newStatus === "Paid") {
      const trialItems = (invoice.items || []).filter(item => item.product_id);
      if (trialItems.length > 0) {
        // Fetch product details for each item to check for Trial type
        const productIds = [...new Set(trialItems.map(i => i.product_id))];
        for (const pid of productIds) {
          try {
            const prod = await base44.entities.Product.get(pid);
            if (prod?.product_type === "Trial") {
              const startDate = new Date();
              const preset = prod.custom_fields?.trial_duration_preset || "1_month";
              let endDate = new Date(startDate);
              if (preset === "14_days") endDate.setDate(endDate.getDate() + 14);
              else if (preset === "2_months") endDate.setMonth(endDate.getMonth() + 2);
              else if (preset === "3_months") endDate.setMonth(endDate.getMonth() + 3);
              else if (preset === "custom" && prod.custom_fields?.trial_custom_end_date) {
                endDate = new Date(prod.custom_fields.trial_custom_end_date);
              } else {
                endDate.setMonth(endDate.getMonth() + 1); // default 1 month
              }
              const followUpDate = new Date(endDate);
              followUpDate.setDate(followUpDate.getDate() - 7);
              const endDateStr = endDate.toISOString().split("T")[0];
              const followUpDateStr = followUpDate.toISOString().split("T")[0];
              await base44.entities.CRMTask.create({
                client_id: invoice.client_id,
                title: `Trial Follow-up: ${prod.name}`,
                task_type: "Follow-up",
                contact_method: "Phone Call",
                status: "Pending",
                priority: "High",
                due_date: followUpDateStr,
                auto_triggered: true,
                notes: `Trial initiated on ${startDate.toLocaleDateString("en-GB")} for product: ${prod.name}.\n\nTrial end date: ${new Date(endDateStr).toLocaleDateString("en-GB")}.\n\nCall the client at least 1 week before the trial ends to discuss next steps.\n\nInvoice: ${invoice.invoice_number || invoice.id}`,
                related_entity_type: "Invoice",
                related_entity_id: invoice.id,
              });
            }
          } catch {}
        }
      }
    }

    // If invoice is now fully paid and has a linked ticket, prompt to resolve it
    if (newStatus === "Paid" && invoice.ticket_id) {
      try {
        const tickets = await base44.entities.Ticket.filter({ id: invoice.ticket_id });
        const ticket = tickets[0];
        if (ticket && ticket.status !== "Resolved" && ticket.status !== "Closed") {
          setSaving(false);
          setResolveTicketPrompt({ ticketId: ticket.id, ticketNumber: ticket.ticket_number, ticketTitle: ticket.title });
          return;
        }
      } catch (err) {
        // Ticket may have been deleted - skip prompt
        if (err.message?.includes("not found")) {
          // Silently skip - ticket no longer exists
        } else {
          console.warn("Failed to check linked ticket:", err);
        }
      }
    }

    setSaving(false);
    onSave();
  };

  const handleResolveTicket = async (resolve) => {
    if (resolve && resolveTicketPrompt) {
      await base44.entities.Ticket.update(resolveTicketPrompt.ticketId, {
        status: "Resolved",
        resolved_date: new Date().toISOString(),
      });
    }
    setResolveTicketPrompt(null);
    // Don't call onSave() here — let the user see the receipt print button first
    // savedInvoice is already set so the modal will show Print Receipt + Done buttons
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
      <div data-draggable-modal className="bg-white border border-slate-200 rounded-xl w-full max-w-md" style={modalStyle}>
        <div className="flex items-center justify-between p-4 border-b border-slate-200" {...dragHandleProps}>
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2 select-none">
            <CreditCard className="h-5 w-5 text-green-600" /> Record Payment
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
        <div className="p-4 space-y-4">
          {/* Invoice summary */}
          <div className="bg-slate-50 rounded-lg p-3 text-sm border border-slate-200">
            <div className="flex justify-between text-slate-600 mb-1">
              <span>{invoice.invoice_number}</span>
              <span>{client?.company_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Invoice Total</span>
              <span className="text-slate-900 font-semibold">£{(invoice.total || 0).toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Already Paid</span>
              <span className="text-green-600">£{(invoice.amount_paid || 0).toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1 mt-1">
              <span className="text-slate-700 font-medium">Balance Due</span>
              <span className="text-yellow-600 font-bold">£{balance.toFixed(2)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="flex items-center gap-2 text-xs text-slate-600 mb-3 cursor-pointer">
                <input type="checkbox" checked={form.isRefund} onChange={e => set("isRefund", e.target.checked)} className="rounded" />
                <span>This is a refund</span>
              </label>
            </div>
            <div className="col-span-2">
              <label className="text-xs text-slate-600 mb-1 block">Payment Method</label>
              <select value={form.payment_type} onChange={e => set("payment_type", e.target.value)}
                className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2">
                {paymentMethods.map(m => <option key={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-600 mb-1 block">Amount (£)</label>
              <Input type="number" step="0.01" min="0" value={form.amount}
                onChange={e => set("amount", e.target.value)}
                className="bg-white border-slate-300 text-slate-900 text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-600 mb-1 block">Payment Date</label>
              <Input type="date" value={form.payment_date}
                onChange={e => set("payment_date", e.target.value)}
                className="bg-white border-slate-300 text-slate-900 text-sm" />
            </div>
            <div className="col-span-2">
              <label className="text-xs text-slate-600 mb-1 block">Reference (optional)</label>
              <Input value={form.reference} onChange={e => set("reference", e.target.value)}
                placeholder="Cheque #, transaction ID..."
                className="bg-white border-slate-300 text-slate-900 text-sm" />
            </div>
          </div>

          {/* Available credit */}
          {totalAvailableCredit > 0 && (
            <div className="bg-green-50 border border-green-200 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-green-700 flex items-center gap-1.5">
                  <Wallet className="h-3.5 w-3.5" />
                  Client has <strong>£{totalAvailableCredit.toFixed(2)}</strong> available credit
                </span>
                <button onClick={() => {
                    const next = !applyCredit;
                    setApplyCredit(next);
                    if (next) {
                      const creditAmt = parseFloat(Math.min(totalAvailableCredit, balance).toFixed(2));
                      setCreditAmountToApply(creditAmt.toFixed(2));
                      // Reduce the cash payment amount by the credit being applied
                      set("amount", Math.max(0, balance - creditAmt).toFixed(2));
                    } else {
                      // Restore full balance when credit is removed
                      set("amount", balance.toFixed(2));
                    }
                  }}
                  className={`text-xs px-2 py-0.5 rounded font-medium transition-colors ${applyCredit ? "bg-green-600 text-white" : "bg-green-100 text-green-700 hover:bg-green-200"}`}>
                  {applyCredit ? "✓ Applying Credit" : "Apply Credit"}
                </button>
              </div>
              {applyCredit && (
                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-600 whitespace-nowrap">Credit to apply (£)</label>
                  <Input type="number" step="0.01" min="0" max={Math.min(totalAvailableCredit, balance)}
                  value={creditAmountToApply} onChange={e => {
                    const val = parseFloat(e.target.value) || 0;
                    setCreditAmountToApply(e.target.value);
                    set("amount", Math.max(0, balance - val).toFixed(2));
                  }}
                  className="bg-white border-slate-300 text-slate-900 text-sm h-7 w-28" />
                  <span className="text-xs text-slate-500">max £{Math.min(totalAvailableCredit, balance).toFixed(2)}</span>
                </div>
              )}
            </div>
          )}

          {form.isRefund && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700">
              <span className="font-medium">Refund Mode:</span> This will reduce the amount paid and increase the balance due.
            </div>
          )}

          {form.payment_type === "On Account" && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-700">
              <Wallet className="h-3.5 w-3.5 inline mr-1" />
              This payment will be stored as a client credit and can be applied to future invoices.
            </div>
          )}

          {/* Existing payments */}
          {(invoice.payments || []).length > 0 && (
            <div>
              <p className="text-xs text-slate-600 font-medium mb-2">Payment History</p>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {invoice.payments.map((p, i) => (
                  <div key={i} className="flex items-center justify-between text-xs bg-slate-50 border border-slate-200 rounded px-3 py-1.5">
                    <span className="text-slate-700">{p.payment_date} — {p.payment_type}</span>
                    {p.reference && <span className="text-slate-500">{p.reference}</span>}
                    <span className="text-green-600 font-medium">£{(p.amount || 0).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 p-4 border-t border-slate-200">
          {savedInvoice ? (
            <>
              <Button variant="outline" onClick={() => printInvoiceReceipt(savedInvoice, client)} className="border-teal-600 text-teal-600 hover:bg-teal-50 gap-1.5">
                <Printer className="h-4 w-4" /> Print Receipt
              </Button>
              <Button onClick={onSave} className="bg-green-600 hover:bg-green-700">
                Done
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={onClose} className="border-slate-300 text-slate-700">Cancel</Button>
              <Button onClick={save} disabled={saving} className="bg-green-600 hover:bg-green-700">
                {saving ? "Saving..." : "Record Payment"}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Resolve ticket prompt */}
      {resolveTicketPrompt && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[70] p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm shadow-2xl">
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
                  <CheckCircle2 className="h-5 w-5 text-green-600" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Invoice Paid in Full</h3>
                  <p className="text-xs text-slate-600">Payment has cleared the outstanding balance.</p>
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm">
                <p className="text-slate-700">
                  This invoice is linked to ticket{" "}
                  <span className="font-mono font-semibold text-blue-600">#{resolveTicketPrompt.ticketNumber}</span>
                  {resolveTicketPrompt.ticketTitle && <span className="text-slate-600"> — {resolveTicketPrompt.ticketTitle}</span>}
                </p>
                <p className="text-slate-600 text-xs mt-1">Would you like to mark this ticket as Resolved?</p>
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="outline" onClick={() => handleResolveTicket(false)} className="border-slate-300 text-slate-700">
                  Leave Open
                </Button>
                <Button onClick={() => handleResolveTicket(true)} className="bg-green-600 hover:bg-green-700 gap-1.5">
                  <CheckCircle2 className="h-4 w-4" /> Mark as Resolved
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
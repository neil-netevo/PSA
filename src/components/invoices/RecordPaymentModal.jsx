import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, CreditCard, Wallet, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DEFAULT_PAYMENT_METHODS = ["Cash", "BACS", "Cheque", "Square", "Klarna", "PayPal", "SumUp", "On Account"];

export default function RecordPaymentModal({ invoice, clients, onClose, onSave }) {
  const [paymentMethods, setPaymentMethods] = useState(DEFAULT_PAYMENT_METHODS);
  const [form, setForm] = useState({
    payment_type: "Cash",
    amount: Math.max(0, (invoice.total || 0) - (invoice.amount_paid || 0)),
    payment_date: new Date().toISOString().split("T")[0],
    reference: "",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const balance = Math.max(0, (invoice.total || 0) - (invoice.amount_paid || 0));
  const client = clients?.find(c => c.id === invoice.client_id);

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "payment_methods" }).then(res => {
      if (res?.length && res[0].value) {
        try { setPaymentMethods(JSON.parse(res[0].value)); } catch {}
      }
    }).catch(() => {});
  }, []);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.amount || form.amount <= 0) { alert("Enter a valid amount."); return; }
    setSaving(true);

    const payment = {
      id: `pay_${Date.now()}`,
      payment_type: form.payment_type,
      amount: parseFloat(form.amount),
      payment_date: form.payment_date,
      reference: form.reference,
      notes: form.notes,
    };

    if (form.payment_type === "On Account") {
      // Store as a client credit
      await base44.entities.ClientCredit.create({
        client_id: invoice.client_id,
        amount: parseFloat(form.amount),
        amount_used: 0,
        payment_type: "On Account",
        payment_date: form.payment_date,
        reference: form.reference || `Credit for INV${invoice.invoice_number}`,
        notes: form.notes,
        status: "Available",
      });
      // Mark payment on invoice too
      const payments = [...(invoice.payments || []), payment];
      const newAmountPaid = (invoice.amount_paid || 0) + parseFloat(form.amount);
      const newStatus = newAmountPaid >= (invoice.total || 0) ? "Paid" : newAmountPaid > 0 ? "Partial" : invoice.status;
      await base44.entities.Invoice.update(invoice.id, {
        payments,
        amount_paid: newAmountPaid,
        status: newStatus,
      });
    } else {
      const payments = [...(invoice.payments || []), payment];
      const newAmountPaid = (invoice.amount_paid || 0) + parseFloat(form.amount);
      const newStatus = newAmountPaid >= (invoice.total || 0) ? "Paid" : newAmountPaid > 0 ? "Partial" : invoice.status;
      await base44.entities.Invoice.update(invoice.id, {
        payments,
        amount_paid: newAmountPaid,
        status: newStatus,
      });
    }

    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-md">
        <div className="flex items-center justify-between p-4 border-b border-slate-800">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-green-400" /> Record Payment
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
        <div className="p-4 space-y-4">
          {/* Invoice summary */}
          <div className="bg-slate-800 rounded-lg p-3 text-sm">
            <div className="flex justify-between text-slate-400 mb-1">
              <span>{invoice.invoice_number}</span>
              <span>{client?.company_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Invoice Total</span>
              <span className="text-white font-semibold">£{(invoice.total || 0).toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Already Paid</span>
              <span className="text-green-400">£{(invoice.amount_paid || 0).toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-700 pt-1 mt-1">
              <span className="text-slate-300 font-medium">Balance Due</span>
              <span className="text-yellow-400 font-bold">£{balance.toFixed(2)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="text-xs text-slate-400 mb-1 block">Payment Method</label>
              <select value={form.payment_type} onChange={e => set("payment_type", e.target.value)}
                className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                {paymentMethods.map(m => <option key={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Amount (£)</label>
              <Input type="number" step="0.01" min="0" value={form.amount}
                onChange={e => set("amount", e.target.value)}
                className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Payment Date</label>
              <Input type="date" value={form.payment_date}
                onChange={e => set("payment_date", e.target.value)}
                className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
            <div className="col-span-2">
              <label className="text-xs text-slate-400 mb-1 block">Reference (optional)</label>
              <Input value={form.reference} onChange={e => set("reference", e.target.value)}
                placeholder="Cheque #, transaction ID..."
                className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
          </div>

          {form.payment_type === "On Account" && (
            <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3 text-xs text-blue-300">
              <Wallet className="h-3.5 w-3.5 inline mr-1" />
              This payment will be stored as a client credit and automatically allocated to future invoices.
            </div>
          )}

          {/* Existing payments */}
          {(invoice.payments || []).length > 0 && (
            <div>
              <p className="text-xs text-slate-400 font-medium mb-2">Payment History</p>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {invoice.payments.map((p, i) => (
                  <div key={i} className="flex items-center justify-between text-xs bg-slate-800 rounded px-3 py-1.5">
                    <span className="text-slate-300">{p.payment_date} — {p.payment_type}</span>
                    {p.reference && <span className="text-slate-500">{p.reference}</span>}
                    <span className="text-green-400 font-medium">£{(p.amount || 0).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 p-4 border-t border-slate-800">
          <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
          <Button onClick={save} disabled={saving} className="bg-green-600 hover:bg-green-700">
            {saving ? "Saving..." : "Record Payment"}
          </Button>
        </div>
      </div>
    </div>
  );
}
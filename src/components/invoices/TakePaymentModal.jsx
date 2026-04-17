import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { X, CreditCard, Printer, CheckCircle2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DEFAULT_PAYMENT_METHODS = ["Cash", "BACS", "Cheque", "Square", "Klarna", "PayPal", "SumUp"];

export default function TakePaymentModal({ clients, onClose, onSave, initialClientId = "" }) {
  const [paymentMethods, setPaymentMethods] = useState(DEFAULT_PAYMENT_METHODS);
  const [form, setForm] = useState({
    client_id: initialClientId,
    amount: "",
    payment_type: "Cash",
    payment_date: new Date().toISOString().split("T")[0],
    reference: "",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null); // holds the created credit record
  const receiptRef = useRef(null);

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "payment_methods" }).then(res => {
      if (res?.length && res[0].value) {
        try { setPaymentMethods(JSON.parse(res[0].value)); } catch {}
      }
    }).catch(() => {});
  }, []);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const client = clients?.find(c => c.id === form.client_id);

  const save = async () => {
    if (!form.client_id) { alert("Please select a client."); return; }
    if (!form.amount || parseFloat(form.amount) <= 0) { alert("Enter a valid amount."); return; }
    setSaving(true);

    const creditRecord = await base44.entities.ClientCredit.create({
      client_id: form.client_id,
      amount: parseFloat(form.amount),
      amount_used: 0,
      payment_type: form.payment_type,
      payment_date: form.payment_date,
      reference: form.reference,
      notes: form.notes,
      status: "Available",
    });

    setSaved({ ...creditRecord, ...form, clientName: client?.company_name });
    setSaving(false);
    if (onSave) onSave();
  };

  const printReceipt = () => {
    const w = window.open("", "_blank");
    w.document.write(`<html><head><title>Payment Receipt</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 40px; color: #333; max-width: 400px; margin: 0 auto; }
        .header { text-align: center; margin-bottom: 24px; border-bottom: 2px solid #2563eb; padding-bottom: 16px; }
        .header h1 { color: #2563eb; margin: 0; font-size: 24px; }
        .header p { margin: 4px 0; color: #666; font-size: 13px; }
        .amount { font-size: 36px; font-weight: bold; text-align: center; color: #16a34a; margin: 24px 0; }
        .row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #eee; font-size: 14px; }
        .label { color: #666; }
        .value { font-weight: 500; }
        .credit-notice { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px; margin-top: 20px; font-size: 13px; color: #1d4ed8; text-align: center; }
        .footer { text-align: center; margin-top: 24px; font-size: 12px; color: #999; }
      </style>
    </head><body>
      <div class="header">
        <h1>PAYMENT RECEIPT</h1>
        <p>ClickIT Services</p>
        <p>Date: ${saved.payment_date}</p>
      </div>
      <div class="amount">£${parseFloat(saved.amount).toFixed(2)}</div>
      <div class="row"><span class="label">Client</span><span class="value">${saved.clientName || ""}</span></div>
      <div class="row"><span class="label">Payment Method</span><span class="value">${saved.payment_type}</span></div>
      <div class="row"><span class="label">Date</span><span class="value">${saved.payment_date}</span></div>
      ${saved.reference ? `<div class="row"><span class="label">Reference</span><span class="value">${saved.reference}</span></div>` : ""}
      ${saved.notes ? `<div class="row"><span class="label">Notes</span><span class="value">${saved.notes}</span></div>` : ""}
      <div class="credit-notice">
        ✓ This payment has been stored as a credit on the client's account and can be applied to future invoices.
      </div>
      <div class="footer">Thank you for your payment.</div>
    </body></html>`);
    w.document.close();
    w.print();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-md">
        <div className="flex items-center justify-between p-4 border-b border-slate-800">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Wallet className="h-5 w-5 text-green-400" /> Take Payment (Credit Account)
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        {saved ? (
          <div className="p-6 text-center space-y-4">
            <CheckCircle2 className="h-12 w-12 text-green-400 mx-auto" />
            <div>
              <p className="text-white font-semibold text-lg">Payment Recorded!</p>
              <p className="text-slate-400 text-sm mt-1">
                £{parseFloat(saved.amount).toFixed(2)} credit added to {saved.clientName}
              </p>
            </div>
            <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-3 text-xs text-green-300 text-left">
              <Wallet className="h-3.5 w-3.5 inline mr-1" />
              This credit is now available to apply against future invoices.
            </div>
            <div className="flex gap-2 justify-center pt-2">
              <Button variant="outline" onClick={printReceipt} className="border-slate-600 text-slate-300 gap-2">
                <Printer className="h-4 w-4" /> Print Receipt
              </Button>
              <Button onClick={onClose} className="bg-blue-600 hover:bg-blue-700">Done</Button>
            </div>
          </div>
        ) : (
          <>
            <div className="p-4 space-y-4">
              <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3 text-xs text-blue-300">
                <Wallet className="h-3.5 w-3.5 inline mr-1" />
                This takes a payment and stores it as a client credit to be applied to future invoices.
              </div>

              <div>
                <label className="text-xs text-slate-400 mb-1 block">Client</label>
                <select value={form.client_id} onChange={e => set("client_id", e.target.value)}
                  className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                  <option value="">— Select Client —</option>
                  {clients?.filter(c => !c.archived).sort((a, b) => (a.company_name || "").localeCompare(b.company_name || "")).map(c => (
                    <option key={c.id} value={c.id}>{c.company_name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Amount (£)</label>
                  <Input type="number" step="0.01" min="0" value={form.amount}
                    onChange={e => set("amount", e.target.value)} placeholder="0.00"
                    className="bg-slate-800 border-slate-700 text-white text-sm" />
                </div>
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Payment Date</label>
                  <Input type="date" value={form.payment_date}
                    onChange={e => set("payment_date", e.target.value)}
                    className="bg-slate-800 border-slate-700 text-white text-sm" />
                </div>
                <div className="col-span-2">
                  <label className="text-xs text-slate-400 mb-1 block">Payment Method</label>
                  <select value={form.payment_type} onChange={e => set("payment_type", e.target.value)}
                    className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                    {paymentMethods.map(m => <option key={m}>{m}</option>)}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="text-xs text-slate-400 mb-1 block">Reference (optional)</label>
                  <Input value={form.reference} onChange={e => set("reference", e.target.value)}
                    placeholder="Cheque #, transaction ID..."
                    className="bg-slate-800 border-slate-700 text-white text-sm" />
                </div>
                <div className="col-span-2">
                  <label className="text-xs text-slate-400 mb-1 block">Notes (optional)</label>
                  <Input value={form.notes} onChange={e => set("notes", e.target.value)}
                    placeholder="Any notes..."
                    className="bg-slate-800 border-slate-700 text-white text-sm" />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 p-4 border-t border-slate-800">
              <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
              <Button onClick={save} disabled={saving} className="bg-green-600 hover:bg-green-700 gap-2">
                <CreditCard className="h-4 w-4" />
                {saving ? "Saving..." : "Take Payment & Store Credit"}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
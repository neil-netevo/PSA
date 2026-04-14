import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { X, Plus, Trash2, Package, CreditCard, Monitor } from "lucide-react";
import QuickAddClient from "@/components/shared/QuickAddClient";
import RecordPaymentModal from "@/components/invoices/RecordPaymentModal";
import ProductPickerModal from "@/components/shared/ProductPickerModal";
import AddPartsAsAssetModal from "@/components/tickets/AddPartsAsAssetModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function InvoiceFormModal({ invoice, clients: initialClients, onClose, onSave }) {
  const [clients, setClients] = useState(initialClients || []);
  const today = new Date().toISOString().split("T")[0];
  const normaliseItems = (items) => (items || []).map(it => ({ ...it, price: parseFloat(it.price ?? it.unit_price ?? 0) }));
  const [form, setForm] = useState(invoice ? { ...invoice, items: normaliseItems(invoice.items) } : {
    invoice_number: `INV${Date.now().toString().slice(-6)}`,
    client_id: "", invoice_date: today, due_date: "", status: "Draft",
    items: [], payments: [], subtotal: 0, vat_amount: 0, total: 0, amount_paid: 0, notes: ""
  });
  const [saving, setSaving] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [showAssetModal, setShowAssetModal] = useState(false);

  const calcTotals = (items) => {
    const subtotal = Math.round(items.reduce((s, i) => s + (parseFloat(i.price ?? i.unit_price ?? 0) * (parseFloat(i.qty || 1))), 0) * 100) / 100;
    const vat_amount = Math.round(items.reduce((s, i) => s + (parseFloat(i.price ?? i.unit_price ?? 0) * (parseFloat(i.qty || 1)) * ((parseFloat(i.vat_rate || 20)) / 100)), 0) * 100) / 100;
    const total = Math.round((subtotal + vat_amount) * 100) / 100;
    return { subtotal, vat_amount, total };
  };

  const addProductAsItem = (p) => {
    const items = [...(form.items || []), { description: p.name, short_description: p.short_description || "", qty: 1, price: p.sell_price || 0, vat_rate: p.vat_rate || 20, product_id: p.id }];
    setForm(f => ({ ...f, items, ...calcTotals(items) }));
  };

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const addItem = () => {
    const items = [...(form.items || []), { description: "", qty: 1, price: 0, vat_rate: 20 }];
    setForm(f => ({ ...f, items, ...calcTotals(items) }));
  };

  const updateItem = (idx, field, val) => {
    const items = form.items.map((item, i) => i === idx ? { ...item, [field]: val } : item);
    setForm(f => ({ ...f, items, ...calcTotals(items) }));
  };

  const removeItem = (idx) => {
    const items = form.items.filter((_, i) => i !== idx);
    setForm(f => ({ ...f, items, ...calcTotals(items) }));
  };

  const computeStatus = (f) => {
    if (f.status === "Draft" || f.status === "Cancelled") return f.status;
    const total = parseFloat(f.total) || 0;
    const paid = parseFloat(f.amount_paid) || 0;
    if (total > 0 && paid >= total) return "Paid";
    if (paid > 0 && paid < total) return "Partial";
    if (f.due_date && new Date(f.due_date) < new Date() && paid < total) return "Overdue";
    return f.status || "Sent";
  };

  const save = async () => {
    setSaving(true);
    const dataToSave = { ...form, status: computeStatus(form) };
    if (invoice?.id) await base44.entities.Invoice.update(invoice.id, dataToSave);
    else await base44.entities.Invoice.create(dataToSave);
    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      {showPicker && <ProductPickerModal onSelect={addProductAsItem} onClose={() => setShowPicker(false)} />}
      {showAssetModal && (
        <AddPartsAsAssetModal
          parts={(form.items || []).map(i => ({ name: i.description, qty: i.qty, product_id: i.product_id }))}
          clientId={form.client_id}
          onClose={() => setShowAssetModal(false)}
          onSaved={() => setShowAssetModal(false)}
        />
      )}
      {showPayment && invoice?.id && (
        <RecordPaymentModal invoice={form} clients={clients} onClose={() => setShowPayment(false)}
          onSave={() => { setShowPayment(false); onSave(); }} />
      )}
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-slate-800 flex-shrink-0">
          <h2 className="text-lg font-semibold text-white">{invoice ? "Edit Invoice" : "New Invoice"}</h2>
          <div className="flex items-center gap-2">
            {invoice?.id && (
              <Button variant="outline" onClick={() => setShowPayment(true)} className="border-green-600 text-green-400 hover:bg-green-900/20">
                <CreditCard className="h-4 w-4 mr-1" /> Record Payment
              </Button>
            )}
            <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
            <Button onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700">
              {saving ? "Saving..." : "Save Invoice"}
            </Button>
            <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Invoice #</label>
              <Input value={form.invoice_number} onChange={e => set("invoice_number", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Client</label>
              <select value={form.client_id} onChange={e => set("client_id", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                <option value="">-- Select --</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
              </select>
              <QuickAddClient onAdded={c => { setClients(prev => [...prev, c]); set("client_id", c.id); }} />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Status</label>
              <select value={form.status} onChange={e => set("status", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                {["Draft", "Sent", "Paid", "Overdue", "Cancelled", "Partial"].map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Invoice Date</label>
              <Input type="date" value={form.invoice_date} onChange={e => set("invoice_date", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Due Date</label>
              <Input type="date" value={form.due_date || ""} onChange={e => set("due_date", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Amount Paid</label>
              <Input type="number" value={form.amount_paid || 0} onChange={e => set("amount_paid", parseFloat(e.target.value))} className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium text-slate-300">Line Items</label>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setShowPicker(true)} className="border-slate-700 text-slate-300 h-7 text-xs"><Package className="h-3 w-3 mr-1" /> From Products</Button>
                <Button variant="outline" size="sm" onClick={addItem} className="border-slate-700 text-slate-300 h-7 text-xs"><Plus className="h-3 w-3 mr-1" /> Manual</Button>
                {(form.items || []).length > 0 && (
                  <Button variant="outline" size="sm" onClick={() => setShowAssetModal(true)} className="border-blue-600 text-blue-400 hover:bg-blue-900/20 h-7 text-xs"><Monitor className="h-3 w-3 mr-1" /> Add as Assets</Button>
                )}
              </div>
            </div>
            <div className="space-y-2">
              {(form.items || []).map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-start">
                  <div className="col-span-5 space-y-1">
                    <Input value={item.description || ""} onChange={e => updateItem(idx, "description", e.target.value)} placeholder="Product name" className="bg-slate-800 border-slate-700 text-white text-sm h-8" />
                    <Input value={item.short_description || ""} onChange={e => updateItem(idx, "short_description", e.target.value)} placeholder="Short description (optional)" className="bg-slate-800 border-slate-700 text-slate-400 text-xs h-7" />
                  </div>
                  <Input type="number" value={item.qty || 1} onChange={e => updateItem(idx, "qty", parseInt(e.target.value))} className="col-span-1 bg-slate-800 border-slate-700 text-white text-sm h-8" />
                  <Input type="number" step="0.01" value={parseFloat(item.price ?? item.unit_price ?? 0)} onChange={e => updateItem(idx, "price", parseFloat(e.target.value))} placeholder="Price" className="col-span-2 bg-slate-800 border-slate-700 text-white text-sm h-8" />
                  <Input type="number" value={item.vat_rate || 20} onChange={e => updateItem(idx, "vat_rate", parseFloat(e.target.value))} placeholder="VAT%" className="col-span-2 bg-slate-800 border-slate-700 text-white text-sm h-8" />
                  <span className="col-span-1 text-green-400 text-xs text-right">£{(Math.round((parseFloat(item.price ?? item.unit_price ?? 0)) * (parseFloat(item.qty) || 1) * 100) / 100).toFixed(2)}</span>
                  <button onClick={() => removeItem(idx)} className="col-span-1 text-slate-500 hover:text-red-400 flex justify-center"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-4 pt-2 border-t border-slate-800">
            <div className="text-right space-y-1">
              <div className="flex gap-8 text-sm text-slate-400"><span>Subtotal</span><span>£{(form.subtotal || 0).toFixed(2)}</span></div>
              <div className="flex gap-8 text-sm text-slate-400"><span>VAT</span><span>£{(form.vat_amount || 0).toFixed(2)}</span></div>
              <div className="flex gap-8 text-lg font-bold text-white"><span>Total</span><span>£{(form.total || 0).toFixed(2)}</span></div>
            </div>
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1 block">Notes</label>
            <textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={2} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2 resize-none" />
          </div>
        </div>

      </div>
    </div>
  );
}
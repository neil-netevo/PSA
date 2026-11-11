import { generateQuoteNumber } from "@/lib/quoteNumber";
import { useState } from "react";
import { useVat, lineRate } from "@/lib/vat";
import { base44 } from "@/api/base44Client";
import { X, Plus, Trash2, Package } from "lucide-react";

function generatePin() { return Math.floor(100000 + Math.random() * 900000).toString(); }
import ProductPickerModal from "@/components/shared/ProductPickerModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function QuoteFormModal({ quote, clients, onClose, onSave }) {
  const vat = useVat(quote);
  const today = new Date().toISOString().split("T")[0];
  const [form, setForm] = useState(quote || {
    quote_number: generateQuoteNumber(),
    client_id: "", title: "", quote_date: today, expiry_date: "",
    status: "Draft", items: [], subtotal: 0, vat_amount: 0, total: 0, notes: "", terms: ""
  });
  const [saving, setSaving] = useState(false);
  const [showPicker, setShowPicker] = useState(false);

  const addProductAsItem = (p) => {
    const items = [...(form.items || []), { description: p.name, qty: 1, price: p.sell_price || 0, vat_rate: p.vat_rate ?? 20, product_id: p.id }];
    setForm(f => ({ ...f, items, ...calcTotals(items) }));
  };

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const calcTotals = (items) => {
    const subtotal = items.reduce((s, i) => s + (parseFloat(i.price || 0) * (parseInt(i.qty || 1))), 0);
    const vat_amount = items.reduce((s, i) => s + (parseFloat(i.price || 0) * (parseInt(i.qty || 1)) * (lineRate(i.vat_rate, vat) / 100)), 0);
    return { subtotal, vat_amount, total: subtotal + vat_amount };
  };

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

  const save = async () => {
    setSaving(true);
    if (quote?.id && !quote.parent_quote_id) await base44.entities.Quote.update(quote.id, form);
    else await base44.entities.Quote.create({ ...form, pin: form.pin || generatePin() });
    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      {showPicker && <ProductPickerModal onSelect={addProductAsItem} onClose={() => setShowPicker(false)} />}
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-slate-800 flex-shrink-0">
          <h2 className="text-lg font-semibold text-white">{quote ? (quote.parent_quote_id ? "Duplicate Quote" : "Edit Quote") : "New Quote"}</h2>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
            <Button onClick={save} disabled={saving || !form.title} className="bg-blue-600 hover:bg-blue-700">
              {saving ? "Saving..." : "Save Quote"}
            </Button>
            <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Quote #</label>
              <Input value={form.quote_number} onChange={e => set("quote_number", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Client</label>
              <select value={form.client_id} onChange={e => set("client_id", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                <option value="">-- Select --</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Status</label>
              <select value={form.status} onChange={e => set("status", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                {["Draft", "Sent", "Accepted", "Rejected", "Expired", "Converted"].map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div className="col-span-2 md:col-span-3">
              <label className="text-xs text-slate-400 mb-1 block">Title</label>
              <Input value={form.title} onChange={e => set("title", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Quote Date</label>
              <Input type="date" value={form.quote_date} onChange={e => set("quote_date", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Expiry Date</label>
              <Input type="date" value={form.expiry_date || ""} onChange={e => set("expiry_date", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium text-slate-300">Line Items</label>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setShowPicker(true)} className="border-slate-700 text-slate-300 h-7 text-xs"><Package className="h-3 w-3 mr-1" /> From Products</Button>
                <Button variant="outline" size="sm" onClick={addItem} className="border-slate-700 text-slate-300 h-7 text-xs"><Plus className="h-3 w-3 mr-1" /> Manual</Button>
              </div>
            </div>
            <div className="space-y-2">
              {(form.items || []).map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <Input value={item.description || ""} onChange={e => updateItem(idx, "description", e.target.value)} placeholder="Description" className="col-span-5 bg-slate-800 border-slate-700 text-white text-sm h-8" />
                  <Input type="number" value={item.qty || 1} onChange={e => updateItem(idx, "qty", parseInt(e.target.value))} className="col-span-1 bg-slate-800 border-slate-700 text-white text-sm h-8" />
                  <Input type="number" value={item.price || 0} onChange={e => updateItem(idx, "price", parseFloat(e.target.value))} placeholder="£" className="col-span-2 bg-slate-800 border-slate-700 text-white text-sm h-8" />
                  {vat.on ? <Input type="number" value={item.vat_rate ?? 20} onChange={e => updateItem(idx, "vat_rate", parseFloat(e.target.value))} placeholder="VAT%" className="col-span-2 bg-slate-800 border-slate-700 text-white text-sm h-8" /> : <span className="col-span-2" />}
                  <span className="col-span-1 text-green-400 text-xs text-right">£{((item.price || 0) * (item.qty || 1)).toFixed(2)}</span>
                  <button onClick={() => removeItem(idx)} className="col-span-1 text-slate-500 hover:text-red-400 flex justify-center"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-4 pt-2 border-t border-slate-800">
            <div className="text-right space-y-1">
              <div className="flex gap-8 text-sm text-slate-400"><span>Subtotal</span><span>£{(form.subtotal || 0).toFixed(2)}</span></div>
              {vat.on && <div className="flex gap-8 text-sm text-slate-400"><span>VAT</span><span>£{(form.vat_amount || 0).toFixed(2)}</span></div>}
              <div className="flex gap-8 text-lg font-bold text-white"><span>Total</span><span>£{(form.total || 0).toFixed(2)}</span></div>
            </div>
          </div>

          {[["notes", "Notes"], ["terms", "Terms & Conditions"]].map(([k, l]) => (
            <div key={k}>
              <label className="text-xs text-slate-400 mb-1 block">{l}</label>
              <textarea value={form[k] || ""} onChange={e => set(k, e.target.value)} rows={2} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2 resize-none" />
            </div>
          ))}
        </div>

      </div>
    </div>
  );
}
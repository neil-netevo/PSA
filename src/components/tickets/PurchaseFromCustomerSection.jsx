import { useState } from "react";
import { ShoppingCart, Save, Loader2, TrendingUp, PoundSterling } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const CONDITIONS = ["New", "Good", "Fair", "Poor", "For Parts"];
const PAYMENT_METHODS = ["Cash", "Bank Transfer", "Account Credit", "Cheque", "Other"];
const RESALE_STATUSES = ["Not Set", "Pending", "Listed", "Sold"];

export default function PurchaseFromCustomerSection({ ticket, onTicketUpdate }) {
  const purchase = ticket.custom_fields?.purchase || {};
  const [form, setForm] = useState({
    item_description: purchase.item_description || "",
    purchase_price: purchase.purchase_price ?? "",
    purchase_date: purchase.purchase_date || new Date().toISOString().split("T")[0],
    payment_method: purchase.payment_method || "Cash",
    condition: purchase.condition || "Good",
    refurbish_cost: purchase.refurbish_cost ?? "",
    refurbish_notes: purchase.refurbish_notes || "",
    resale_price: purchase.resale_price ?? "",
    resale_status: purchase.resale_status || "Not Set",
    resale_date: purchase.resale_date || "",
    sold_to: purchase.sold_to || "",
    notes: purchase.notes || "",
  });
  const [saving, setSaving] = useState(false);

  const update = (field, val) => setForm(f => ({ ...f, [field]: val }));

  const profit = (() => {
    const resale = parseFloat(form.resale_price) || 0;
    const cost = (parseFloat(form.purchase_price) || 0) + (parseFloat(form.refurbish_cost) || 0);
    return resale - cost;
  })();

  const margin = (() => {
    const resale = parseFloat(form.resale_price) || 0;
    if (resale <= 0) return 0;
    const cost = (parseFloat(form.purchase_price) || 0) + (parseFloat(form.refurbish_cost) || 0);
    return ((resale - cost) / resale) * 100;
  })();

  const save = async () => {
    setSaving(true);
    const purchaseData = {
      ...form,
      purchase_price: parseFloat(form.purchase_price) || 0,
      refurbish_cost: parseFloat(form.refurbish_cost) || 0,
      resale_price: parseFloat(form.resale_price) || 0,
    };
    await onTicketUpdate({ custom_fields: { ...(ticket.custom_fields || {}), purchase: purchaseData } });
    setSaving(false);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Purchase Details */}
        <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-700/30 rounded-xl p-4">
          <h4 className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <ShoppingCart className="h-3.5 w-3.5" /> Purchase from Customer
          </h4>
          <div className="space-y-3">
            <div>
              <label className="text-xs text-muted-foreground block mb-1">Item Description</label>
              <Input value={form.item_description} onChange={e => update("item_description", e.target.value)} placeholder="e.g. Dell OptiPlex 7090 SFF" className="h-8 text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Purchase Price (£)</label>
                <Input type="number" step="0.01" value={form.purchase_price} onChange={e => update("purchase_price", e.target.value)} placeholder="0.00" className="h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Purchase Date</label>
                <Input type="date" value={form.purchase_date} onChange={e => update("purchase_date", e.target.value)} className="h-8 text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Payment Method</label>
                <select value={form.payment_method} onChange={e => update("payment_method", e.target.value)} className="w-full h-8 text-sm bg-background border border-input rounded px-2">
                  {PAYMENT_METHODS.map(m => <option key={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Condition</label>
                <select value={form.condition} onChange={e => update("condition", e.target.value)} className="w-full h-8 text-sm bg-background border border-input rounded px-2">
                  {CONDITIONS.map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Refurbish & Resale */}
        <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-700/30 rounded-xl p-4">
          <h4 className="text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <TrendingUp className="h-3.5 w-3.5" /> Refurbish & Resale
          </h4>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Refurbish Cost (£)</label>
                <Input type="number" step="0.01" value={form.refurbish_cost} onChange={e => update("refurbish_cost", e.target.value)} placeholder="0.00" className="h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Resale Price (£)</label>
                <Input type="number" step="0.01" value={form.resale_price} onChange={e => update("resale_price", e.target.value)} placeholder="0.00" className="h-8 text-sm" />
              </div>
            </div>
            <div>
              <label className="text-xs text-muted-foreground block mb-1">Refurbish Notes</label>
              <textarea value={form.refurbish_notes} onChange={e => update("refurbish_notes", e.target.value)} rows={2} placeholder="Parts replaced, work done..." className="w-full text-sm bg-background border border-input rounded px-2 py-1.5 resize-none" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Resale Status</label>
                <select value={form.resale_status} onChange={e => update("resale_status", e.target.value)} className="w-full h-8 text-sm bg-background border border-input rounded px-2">
                  {RESALE_STATUSES.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Sold Date</label>
                <Input type="date" value={form.resale_date} onChange={e => update("resale_date", e.target.value)} className="h-8 text-sm" />
              </div>
            </div>
            <div>
              <label className="text-xs text-muted-foreground block mb-1">Sold To</label>
              <Input value={form.sold_to} onChange={e => update("sold_to", e.target.value)} placeholder="Buyer name / customer" className="h-8 text-sm" />
            </div>
          </div>
        </div>
      </div>

      {/* Profit Summary */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-card border border-border rounded-lg p-3 text-center">
          <p className="text-xs text-muted-foreground">Total Cost</p>
          <p className="text-lg font-bold text-red-600 flex items-center justify-center gap-0.5">
            <PoundSterling className="h-4 w-4" />{((parseFloat(form.purchase_price) || 0) + (parseFloat(form.refurbish_cost) || 0)).toFixed(2)}
          </p>
        </div>
        <div className="bg-card border border-border rounded-lg p-3 text-center">
          <p className="text-xs text-muted-foreground">Resale Price</p>
          <p className="text-lg font-bold text-blue-600 flex items-center justify-center gap-0.5">
            <PoundSterling className="h-4 w-4" />{(parseFloat(form.resale_price) || 0).toFixed(2)}
          </p>
        </div>
        <div className={`bg-card border rounded-lg p-3 text-center ${profit > 0 ? "border-green-300" : profit < 0 ? "border-red-300" : "border-border"}`}>
          <p className="text-xs text-muted-foreground">Profit / Margin</p>
          <p className={`text-lg font-bold flex items-center justify-center gap-0.5 ${profit > 0 ? "text-green-600" : profit < 0 ? "text-red-600" : "text-muted-foreground"}`}>
            <PoundSterling className="h-4 w-4" />{profit.toFixed(2)}
          </p>
          <p className="text-xs text-muted-foreground">{margin.toFixed(1)}% margin</p>
        </div>
      </div>

      <div>
        <label className="text-xs text-muted-foreground block mb-1">Notes</label>
        <textarea value={form.notes} onChange={e => update("notes", e.target.value)} rows={2} placeholder="Additional notes..." className="w-full text-sm bg-background border border-input rounded px-2 py-1.5 resize-none" />
      </div>

      <div className="flex justify-end">
        <Button onClick={save} disabled={saving} size="sm" className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {saving ? "Saving…" : "Save Purchase Details"}
        </Button>
      </div>
    </div>
  );
}
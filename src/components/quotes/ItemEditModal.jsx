import { useState, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import RichTextEditor from "@/components/quotes/RichTextEditor";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Upload, Loader2, X, Image, Link, RefreshCw, CalendarDays } from "lucide-react";

export default function ItemEditModal({ item, onSave, onClose }) {
  const [form, setForm] = useState({ ...item });
  // Raw string inputs so fields don't snap back to 0/1 while typing
  const [raw, setRaw] = useState({
    quantity: String(item.quantity ?? 1),
    cost_price_ex_vat: String(item.cost_price_ex_vat ?? ""),
    unit_price: String(item.unit_price ?? ""),
    unit_price_inc_vat: String(item.unit_price_inc_vat ?? ""),
    margin_percent: String(item.margin_percent ?? ""),
  });
  const setRawField = (field, val) => setRaw(r => ({ ...r, [field]: val }));
  const [uploading, setUploading] = useState(false);
  const [fetchingImage, setFetchingImage] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const fileRef = useRef();

  const handleFetchFromSupplier = async () => {
    if (!form.supplier_url) return;
    setFetchingImage(true);
    setFetchError("");
    try {
      const response = await base44.functions.invoke("fetchProductImage", { url: form.supplier_url, current_why_needed: form.why_needed });
      const data = response.data;
      if (data?.image_url || data?.tech_specs) {
        setForm(prev => ({
          ...prev,
          ...(data.image_url ? { image_url: data.image_url } : {}),
          ...(data.tech_specs ? { tech_specs: data.tech_specs } : {}),
          ...(data.why_needed ? { why_needed: data.why_needed } : {}),
        }));
      } else {
        setFetchError(data?.error || "Could not find product data on that page.");
      }
    } catch {
      setFetchError("Failed to fetch supplier page.");
    }
    setFetchingImage(false);
  };

  const set = (field, value) => {
    setForm(p => {
      const updated = { ...p, [field]: value };
      if (["unit_price", "unit_price_inc_vat", "cost_price_ex_vat", "margin_percent", "quantity"].includes(field)) {
        const qty = Number(field === "quantity" ? value : updated.quantity) || 1;
        const cost = parseFloat(field === "cost_price_ex_vat" ? value : updated.cost_price_ex_vat) || 0;

        if (field === "unit_price") {
          const sell = parseFloat(value) || 0;
          updated.unit_price_inc_vat = parseFloat((sell * 1.2).toFixed(2));
          updated.margin_percent = sell > 0 ? parseFloat((((sell - cost) / sell) * 100).toFixed(2)) : 0;
          setRaw(r => ({ ...r, unit_price_inc_vat: String(updated.unit_price_inc_vat), margin_percent: String(updated.margin_percent) }));
        } else if (field === "unit_price_inc_vat") {
          const incVat = parseFloat(value) || 0;
          const sell = parseFloat((incVat / 1.2).toFixed(2));
          updated.unit_price = sell;
          updated.margin_percent = sell > 0 ? parseFloat((((sell - cost) / sell) * 100).toFixed(2)) : 0;
          setRaw(r => ({ ...r, unit_price: String(sell), margin_percent: String(updated.margin_percent) }));
        } else if (field === "margin_percent") {
          const margin = parseFloat(value) || 0;
          if (cost > 0 && margin < 100) {
            const sell = parseFloat((cost / (1 - margin / 100)).toFixed(2));
            updated.unit_price = sell;
            updated.unit_price_inc_vat = parseFloat((sell * 1.2).toFixed(2));
            setRaw(r => ({ ...r, unit_price: String(sell), unit_price_inc_vat: String(updated.unit_price_inc_vat) }));
          }
        } else if (field === "cost_price_ex_vat") {
          const sell = parseFloat(updated.unit_price) || 0;
          updated.margin_percent = sell > 0 ? parseFloat((((sell - (parseFloat(value) || 0)) / sell) * 100).toFixed(2)) : 0;
          setRaw(r => ({ ...r, margin_percent: String(updated.margin_percent) }));
        }

        const exVat = parseFloat(updated.unit_price) || 0;
        const incVat = parseFloat(updated.unit_price_inc_vat) || 0;
        updated.total_price = parseFloat((exVat * qty).toFixed(2));
        updated.total_price_inc_vat = parseFloat((incVat * qty).toFixed(2));
      }
      return updated;
    });
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    set("image_url", file_url);
    setUploading(false);
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Item: {item.name}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Name</Label>
            <Input value={form.name || ""} onChange={e => set("name", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Description (customer-facing)</Label>
            <RichTextEditor value={form.description || ""} onChange={v => set("description", v)} />
          </div>
          <div className="space-y-1.5">
            <Label>Technical Specs <span className="text-muted-foreground text-xs">(separate with |)</span></Label>
            <Textarea value={form.tech_specs || ""} onChange={e => set("tech_specs", e.target.value)} className="min-h-[70px] font-mono text-xs" />
          </div>
          <div className="space-y-1.5">
            <Label>Why Needed</Label>
            <Input value={form.why_needed || ""} onChange={e => set("why_needed", e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5"><Link className="w-3.5 h-3.5 text-primary" /> Supplier URL</Label>
            <div className="flex gap-2">
              <Input placeholder="https://supplier.com/product/..." value={form.supplier_url || ""}
                onChange={e => set("supplier_url", e.target.value)} className="flex-1" />
              <Button type="button" variant="outline" size="sm" className="gap-1.5 shrink-0"
                onClick={handleFetchFromSupplier} disabled={!form.supplier_url || fetchingImage}>
                {fetchingImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                {fetchingImage ? "Fetching..." : "Fetch"}
              </Button>
            </div>
            {fetchError && <p className="text-xs text-destructive">{fetchError}</p>}
          </div>

          <div className="space-y-1.5">
            <Label>Vendor / Supplier Name</Label>
            <Input placeholder="e.g. Amazon UK, Scan, Ebuyer..." value={form.vendor || ""} onChange={e => set("vendor", e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label>Product Image</Label>
            <div className="flex gap-3 items-start">
              {form.image_url ? (
                <div className="relative w-24 h-24 border border-border rounded-lg overflow-hidden bg-muted flex-shrink-0">
                  <img src={form.image_url} alt="" className="w-full h-full object-contain p-1" />
                  <button onClick={() => set("image_url", "")}
                    className="absolute top-0.5 right-0.5 bg-black/60 text-white rounded-full w-5 h-5 flex items-center justify-center">
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div className="w-24 h-24 border-2 border-dashed border-border rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
                  <Image className="w-8 h-8 text-muted-foreground/40" />
                </div>
              )}
              <div className="flex-1 space-y-2">
                <Input placeholder="Paste image URL..." value={form.image_url || ""} onChange={e => set("image_url", e.target.value)} />
                <Button type="button" variant="outline" size="sm" className="gap-2"
                  onClick={() => fileRef.current?.click()} disabled={uploading}>
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  {uploading ? "Uploading..." : "Upload Image"}
                </Button>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
              </div>
            </div>
          </div>

          {/* Hide unit/total price toggle */}
          <div className="flex items-center justify-between border border-border rounded-xl px-4 py-3 bg-muted/30">
            <div>
              <p className="text-sm font-semibold">Hide unit &amp; total prices</p>
              <p className="text-xs text-muted-foreground">Customer won't see individual item pricing on the card</p>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="w-4 h-4 accent-primary" checked={!!form.hide_unit_price}
                onChange={e => setForm(p => ({ ...p, hide_unit_price: e.target.checked }))} />
            </label>
          </div>

          {/* Monthly / Annual billing option */}
          <div className="border border-border rounded-xl p-4 space-y-3 bg-muted/30">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-sm flex items-center gap-1.5"><CalendarDays className="w-4 h-4 text-primary" /> Recurring Billing</p>
              <label className="flex items-center gap-2 cursor-pointer">
                <span className="text-xs text-muted-foreground">Monthly fee?</span>
                <input type="checkbox" className="w-4 h-4 accent-primary" checked={!!form.is_monthly_fee}
                  onChange={e => setForm(p => ({ ...p, is_monthly_fee: e.target.checked }))} />
              </label>
            </div>
            {form.is_monthly_fee && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Monthly Price (inc. VAT) £</Label>
                    <Input type="number" step="0.01" min="0"
                      value={form.monthly_price_inc_vat ?? ""}
                      onChange={e => setForm(p => ({ ...p, monthly_price_inc_vat: e.target.value === "" ? "" : parseFloat(e.target.value) || 0 }))}
                      placeholder="e.g. 9.99" className="border-blue-200 focus:border-blue-500" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Annual Price (inc. VAT) £ <span className="text-muted-foreground font-normal">(discounted)</span></Label>
                    <Input type="number" step="0.01" min="0"
                      value={form.annual_price_inc_vat ?? ""}
                      onChange={e => setForm(p => ({ ...p, annual_price_inc_vat: e.target.value === "" ? "" : parseFloat(e.target.value) || 0 }))}
                      placeholder="e.g. 99.99" className="border-green-200 focus:border-green-500" />
                  </div>
                </div>
                {form.monthly_price_inc_vat > 0 && form.annual_price_inc_vat > 0 && (() => {
                  const monthly = Number(form.monthly_price_inc_vat);
                  const annual = Number(form.annual_price_inc_vat);
                  const monthlyYearly = monthly * 12;
                  const saving = monthlyYearly - annual;
                  const savingPct = ((saving / monthlyYearly) * 100).toFixed(0);
                  return (
                    <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-xs space-y-1">
                      <p className="font-semibold text-green-700">Annual deal preview (shown to customer):</p>
                      <p className="text-green-600">Pay yearly: <strong>£{annual.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</strong> / yr</p>
                      <p className="text-green-600">Saving: <strong>£{saving.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</strong> ({savingPct}% vs monthly)</p>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          <div className="border border-border rounded-xl p-4 space-y-3 bg-muted/30">
            <p className="font-semibold text-sm">Pricing <span className="text-xs font-normal text-muted-foreground ml-1">— any field auto-calculates the others</span></p>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Quantity</Label>
                <Input type="number" min="1" value={raw.quantity}
                  onChange={e => { setRawField("quantity", e.target.value); const v = parseFloat(e.target.value); if (v > 0) set("quantity", v); }}
                  onBlur={e => { const v = parseFloat(e.target.value); if (!v || v <= 0) { setRawField("quantity", "1"); set("quantity", 1); } }} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-amber-700">Buy Price (ex. VAT) £ <span className="text-muted-foreground font-normal">— cost</span></Label>
                <Input type="number" step="0.01" min="0" value={raw.cost_price_ex_vat}
                  onChange={e => { setRawField("cost_price_ex_vat", e.target.value); set("cost_price_ex_vat", parseFloat(e.target.value) || 0); }}
                  className="border-amber-200 focus:border-amber-400" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 bg-background border border-border rounded-lg p-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-blue-700">Sell Price (ex. VAT) £</Label>
                <Input type="number" step="0.01" min="0" value={raw.unit_price}
                  onChange={e => { setRawField("unit_price", e.target.value); set("unit_price", e.target.value); }}
                  className="border-blue-200 focus:border-blue-500" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-blue-700">Sell Price (inc. VAT) £</Label>
                <Input type="number" step="0.01" min="0" value={raw.unit_price_inc_vat}
                  onChange={e => { setRawField("unit_price_inc_vat", e.target.value); set("unit_price_inc_vat", e.target.value); }}
                  className="border-blue-200 focus:border-blue-500" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-green-700">Margin %</Label>
                <Input type="number" step="0.1" min="0" max="99" value={raw.margin_percent}
                  onChange={e => { setRawField("margin_percent", e.target.value); set("margin_percent", e.target.value); }}
                  className="border-green-200 focus:border-green-500" />
              </div>
            </div>

            <p className="text-xs text-muted-foreground italic">Enter sell ex-VAT, sell inc-VAT, or margin — the others will auto-calculate. Changing the buy price recalculates margin.</p>

            <div className="bg-slate-50 border border-border rounded-lg p-3 grid grid-cols-3 gap-3 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Line Total (ex. VAT)</p>
                <p className="font-bold">£{Number(form.total_price || 0).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Line Total (inc. VAT)</p>
                <p className="font-bold">£{Number(form.total_price_inc_vat || 0).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Gross Margin</p>
                <p className={`font-bold text-lg ${Number(form.margin_percent) > 0 ? "text-green-600" : "text-muted-foreground"}`}>
                  {Number(form.margin_percent || 0).toFixed(1)}%
                </p>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onSave(form)}>Save Item</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
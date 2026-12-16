import { useState, useEffect } from "react";
import { useVat } from "@/lib/vat";
import ReactQuill from "react-quill";
import { base44 } from "@/api/base44Client";
import { X, Upload, Plus, Download, Loader2, Info, Search } from "lucide-react";
import TagInput from "@/components/shared/TagInput";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import TargetProductPicker from "./TargetProductPicker";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VatToggle, toDisplayValue, fromDisplayValue } from "@/components/shared/VatToggle";

const sel = "w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 disabled:opacity-40";
const ta = "w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none";

export default function ProductFormModal({ product, categories, onClose, onSave, onVendorClick }) {
  const defaults = {
    name: "", sku: "", barcode: "", product_id: "", description: "", long_description: "",
    product_type: "Physical", condition: "New", cost_price: 0, margin_percent: 0, sell_price: 0, discount_percent: 0,
    vat_rate: 20, taxable: true, maintain_stock: false, stock_quantity: 0, min_stock_level: 0,
    reorder_at: 0, desired_stock_level: 0, location: "", warranty: "", vendor: "", supplier: "",
    pdf: "", is_active: true, disabled: false, can_be_asset: false, can_be_rmm: false,
    is_consignment: false, consignment_client_id: "", consignment_fee_type: "percentage", consignment_fee_value: 0
  };
  const [form, setForm] = useState({ ...defaults, ...(product || {}) });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [newSerial, setNewSerial] = useState("");
  const [importUrl, setImportUrl] = useState("");
  const [importLoading, setImportLoading] = useState(false);
  const [showTargetPicker, setShowTargetPicker] = useState(false);
  const [generatingDesc, setGeneratingDesc] = useState(false);
  const [similarProducts, setSimilarProducts] = useState([]);
  const [showDuplicateWarning, setShowDuplicateWarning] = useState(false);
  const [vendors, setVendors] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [allProducts, setAllProducts] = useState([]);
  const [clients, setClients] = useState([]);
  const [relatedSearch, setRelatedSearch] = useState("");
  const [showRelatedDropdown, setShowRelatedDropdown] = useState(false);
  const vat = useVat();
  const [priceIncVatRaw, setPriceIncVat] = useState(false);
  const priceIncVat = priceIncVatRaw && vat.on;

  useEffect(() => {
    base44.entities.Product.list("name", 500).then(setAllProducts).catch(() => {});
    base44.entities.Vendor.list().then(all => {
      setVendors(all.filter(v => v.vendor_type !== "Supplier"));
      setSuppliers(all.filter(v => v.vendor_type === "Supplier"));
    }).catch(() => {});
    base44.entities.Client.list().then(setClients).catch(() => {});
  }, []);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const uploadPhoto = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    setUploading(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    set("photo_url", file_url);
    setUploading(false);
  };

  const addSerial = () => {
    if (!newSerial.trim()) return;
    set("serial_numbers", [...(form.serial_numbers || []), newSerial.trim()]);
    setNewSerial("");
  };

  const importFromURL = async () => {
    if (!importUrl.trim()) return;
    setImportLoading(true);
    try {
      const res = await base44.functions.invoke('importProductFromURL', { url: importUrl.trim() });
      if (res.data?.success && res.data?.data) {
        const imported = res.data.data;
        setForm(f => ({
          ...f,
          name: imported.name ? String(imported.name).trim() : f.name,
          description: imported.description ? String(imported.description).trim() : f.description,
          sell_price: imported.sell_price ? Number(imported.sell_price) : f.sell_price,
          pdf: imported.pdf ? String(imported.pdf).trim() : f.pdf,
        }));
        setImportUrl("");
      } else {
        alert('Could not import from URL. Please check the link and try again.');
      }
    } catch (err) {
      alert('Import failed: ' + (err.response?.data?.error || err.message || 'Unknown error'));
    }
    setImportLoading(false);
    };

  const doSave = async () => {
    setSaving(true);
    if (product?.id) await base44.entities.Product.update(product.id, form);
    else await base44.entities.Product.create({ ...form, prices_include_vat: form.prices_include_vat ?? !vat.on });
    setSaving(false);
    setShowDuplicateWarning(false);
    onSave();
  };

  const save = async () => {
    // Only check duplicates for new products
    if (!product?.id && form.name) {
      const newNameLower = form.name.toLowerCase().trim();
      const existing = await base44.entities.Product.list();
      const newDescLower = (form.description || "").replace(/<[^>]+>/g, "").toLowerCase().trim();
      const similar = existing.filter(p => {
        const existingName = (p.name || "").toLowerCase().trim();
        const existingDesc = (p.description || "").replace(/<[^>]+>/g, "").toLowerCase().trim();
        // Check name similarity
        const nameSimilar = existingName && (
          existingName.includes(newNameLower) || newNameLower.includes(existingName) ||
          levenshteinSimilarity(newNameLower, existingName) > 0.75
        );
        // Check description similarity (only if both have descriptions)
        const descSimilar = newDescLower.length > 10 && existingDesc.length > 10 && (
          existingDesc.includes(newDescLower) || newDescLower.includes(existingDesc) ||
          levenshteinSimilarity(newDescLower, existingDesc) > 0.8
        );
        return nameSimilar || descSimilar;
      });
      if (similar.length > 0) {
        setSimilarProducts(similar);
        setShowDuplicateWarning(true);
        return;
      }
    }
    await doSave();
  };

  const levenshteinSimilarity = (a, b) => {
    if (a === b) return 1;
    const m = a.length, n = b.length;
    if (m === 0 || n === 0) return 0;
    const dp = Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => i === 0 ? j : j === 0 ? i : 0));
    for (let i = 1; i <= m; i++)
      for (let j = 1; j <= n; j++)
        dp[i][j] = a[i-1] === b[j-1] ? dp[i-1][j-1] : 1 + Math.min(dp[i-1][j], dp[i][j-1], dp[i-1][j-1]);
    return 1 - dp[m][n] / Math.max(m, n);
  };

    // Category hierarchy helpers
  const l1cats = categories.filter(c => !c.parent_id);
  const selL1direct = l1cats.find(c => c.id === form.category_id);
  const selAsL2 = !selL1direct && categories.find(c => c.id === form.category_id && c.parent_id && l1cats.some(l => l.id === c.parent_id));
  const selAsL3 = !selL1direct && !selAsL2 && categories.find(c => c.id === form.category_id);
  const currentL1Id = selL1direct?.id || selAsL2?.parent_id || (selAsL3 ? categories.find(c => c.id === selAsL3?.parent_id)?.parent_id : null);
  const l2cats = categories.filter(c => c.parent_id === currentL1Id);
  const currentL2Id = selAsL2?.id || (selAsL3 ? selAsL3.parent_id : null);
  const l3cats = categories.filter(c => c.parent_id === currentL2Id);

  const field = (label, key, type = "text") => (
    <div key={key}>
      <label className="text-xs text-muted-foreground mb-1 block">{label}</label>
      <Input type={type} value={form[key] ?? ""} onChange={e => set(key, type === "number" ? parseFloat(e.target.value) || 0 : e.target.value)} className="text-sm" />
    </div>
  );

  const checkbox = (label, key) => (
    <label key={key} className="flex items-center gap-2 cursor-pointer">
      <input type="checkbox" checked={form[key] || false} onChange={e => set(key, e.target.checked)} className="rounded" />
      <span className="text-sm text-foreground">{label}</span>
    </label>
  );

  return (
    <>
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[92vh] flex flex-col p-0">
        <DialogHeader className="p-4 border-b border-border flex-shrink-0">
          <div className="flex items-center justify-between">
            <DialogTitle>{product ? "Edit Product" : "Add Product"}</DialogTitle>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={save} disabled={saving || !form.name} className="bg-blue-600 hover:bg-blue-700 text-white">
                {saving ? "Saving..." : "Save Product"}
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Target Catalog Picker */}
          {!product && (
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowTargetPicker(true)}
                className="gap-2 border-orange-300 text-orange-600 hover:bg-orange-50"
              >
                <Download className="h-3.5 w-3.5" />
                Import from Target Components
              </Button>
            </div>
          )}

          {/* URL Import */}
          {!product && (
            <div className="bg-muted/50 border border-border rounded-lg p-3 space-y-2">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Import from URL</label>
              <div className="flex gap-2">
                <Input
                  placeholder="Paste product URL to auto-fill data..."
                  value={importUrl}
                  onChange={e => setImportUrl(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && importFromURL()}
                  className="text-sm"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={importFromURL}
                  disabled={importLoading || !importUrl.trim()}
                  className="flex-shrink-0 gap-2"
                >
                  {importLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  Import
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Extracts title, description, and price to get you started.</p>
            </div>
          )}

          {/* Photo */}
           <div className="flex items-start gap-4">
            <div className="w-20 h-20 rounded-lg bg-muted border border-border flex items-center justify-center overflow-hidden flex-shrink-0">
              {form.photo_url ? <img src={form.photo_url} className="w-full h-full object-cover" alt="" /> : <Upload className="h-6 w-6 text-muted-foreground" />}
            </div>
            <div className="flex flex-col gap-2 flex-1">
              <label className="cursor-pointer">
                <input type="file" accept="image/*" className="hidden" onChange={uploadPhoto} />
                <span className="px-3 py-2 bg-muted border border-border rounded-lg text-sm text-foreground hover:bg-accent cursor-pointer inline-block">
                  {uploading ? "Uploading..." : "Upload Photo"}
                </span>
              </label>
              <div className="flex gap-2">
                <Input
                  placeholder="Or paste image URL..."
                  value={form.photo_url || ""}
                  onChange={e => set("photo_url", e.target.value)}
                  className="text-sm"
                />
                {form.photo_url && (
                  <Button variant="outline" size="sm" className="flex-shrink-0 text-red-500 hover:text-red-600" onClick={() => set("photo_url", "")}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Section: Identification */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Identification</p>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Product Name *</label>
                <Input value={form.name ?? ""} onChange={e => set("name", e.target.value)} className="text-sm w-full" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                {field("Product ID", "product_id")}
                {field("SKU", "sku")}
                {field("Barcode", "barcode")}
              </div>
            </div>
          </div>

          {/* Section: Category */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Category</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Category</label>
                <select value={currentL1Id || ""} onChange={e => set("category_id", e.target.value || "")} className={sel}>
                  <option value="">None</option>
                  {l1cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Sub-category</label>
                <select value={currentL2Id || ""} onChange={e => set("category_id", e.target.value || currentL1Id || "")} disabled={!currentL1Id || l2cats.length === 0} className={sel}>
                  <option value="">{l2cats.length === 0 ? "No sub-categories" : "None"}</option>
                  {l2cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Sub-sub-category</label>
                <select value={selAsL3 ? selAsL3.id : ""} onChange={e => set("category_id", e.target.value || currentL2Id || currentL1Id || "")} disabled={!currentL2Id || l3cats.length === 0} className={sel}>
                  <option value="">{l3cats.length === 0 ? "No sub-sub-categories" : "None"}</option>
                  {l3cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Section: Details */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Details</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Type</label>
                <select value={form.product_type || ""} onChange={e => set("product_type", e.target.value)} className={sel}>
                  {["Physical", "Service", "Software", "Part", "Consumable"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Condition</label>
                <select value={form.condition || "New"} onChange={e => set("condition", e.target.value)} className={sel}>
                  {["New", "Refurbished", "Used", "For Parts"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              {field("Warranty", "warranty")}
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Vendor</label>
                <div className="flex gap-1">
                  <select value={form.vendor || ""} onChange={e => set("vendor", e.target.value)} className={`${sel} flex-1`}>
                    <option value="">-- None --</option>
                    {vendors.map(v => (
                      <option key={v.id} value={v.name}>{v.name}</option>
                    ))}
                  </select>
                  {form.vendor && vendors.find(v => v.name === form.vendor) && onVendorClick && (
                    <button type="button" onClick={() => onVendorClick(vendors.find(v => v.name === form.vendor))}
                      className="flex items-center justify-center w-9 h-9 rounded-md border border-input bg-background hover:bg-blue-50 hover:border-blue-300 transition-colors" title="View vendor details">
                      <Info className="h-3.5 w-3.5 text-blue-500" />
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Supplier</label>
                <div className="flex gap-1">
                  <select value={form.supplier || ""} onChange={e => set("supplier", e.target.value)} className={`${sel} flex-1`}>
                    <option value="">-- None --</option>
                    {suppliers.map(v => (
                      <option key={v.id} value={v.name}>{v.name}</option>
                    ))}
                  </select>
                  {form.supplier && vendors.find(v => v.name === form.supplier) && onVendorClick && (
                    <button type="button" onClick={() => onVendorClick(vendors.find(v => v.name === form.supplier))}
                      className="flex items-center justify-center w-9 h-9 rounded-md border border-input bg-background hover:bg-blue-50 hover:border-blue-300 transition-colors" title="View supplier details">
                      <Info className="h-3.5 w-3.5 text-blue-500" />
                    </button>
                  )}
                </div>
              </div>
              {field("Location", "location")}
              {field("PDF / Datasheet URL", "pdf")}
            </div>
          </div>

          {/* Section: Pricing */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Pricing</p>
              {vat.on && <VatToggle incVat={priceIncVat} setIncVat={setPriceIncVat} size="sm" />}
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div key="cost_price">
                <label className="text-xs text-muted-foreground mb-1 block">Cost Price (£){vat.on ? (priceIncVat ? ' inc VAT' : ' ex VAT') : ''}</label>
                <Input type="number" step="0.01"
                  value={toDisplayValue(form.cost_price, form.vat_rate, priceIncVat)}
                  onChange={e => {
                    const exVat = fromDisplayValue(e.target.value, form.vat_rate, priceIncVat);
                    set("cost_price", exVat);
                    if (exVat > 0 && form.margin_percent) set("sell_price", parseFloat((exVat * (1 + form.margin_percent / 100)).toFixed(2)));
                  }} className="text-sm" />
              </div>
              <div key="margin_percent">
                <label className="text-xs text-muted-foreground mb-1 block">Margin %</label>
                <Input type="number" value={form.margin_percent ?? 0}
                  onChange={e => {
                    const m = parseFloat(e.target.value) || 0;
                    set("margin_percent", m);
                    if (form.cost_price > 0) set("sell_price", parseFloat((form.cost_price * (1 + m / 100)).toFixed(2)));
                  }} className="text-sm" />
              </div>
              <div key="sell_price">
                <label className="text-xs text-muted-foreground mb-1 block">Sell Price (£){vat.on ? (priceIncVat ? ' inc VAT' : ' ex VAT') : ''}</label>
                <Input type="number" step="0.01"
                  value={toDisplayValue(form.sell_price, form.vat_rate, priceIncVat)}
                  onChange={e => {
                    const exVat = fromDisplayValue(e.target.value, form.vat_rate, priceIncVat);
                    set("sell_price", exVat);
                    if (form.cost_price > 0) set("margin_percent", parseFloat(((exVat - form.cost_price) / form.cost_price * 100).toFixed(2)));
                  }} className="text-sm" />
              </div>
              <div key="business_sell_price">
                <label className="text-xs text-muted-foreground mb-1 block">Business Price (£){vat.on ? (priceIncVat ? ' inc VAT' : ' ex VAT') : ''}</label>
                <Input type="number" step="0.01" placeholder="Same as sell price"
                  value={form.business_sell_price ? toDisplayValue(form.business_sell_price, form.vat_rate, priceIncVat) : ""}
                  onChange={e => set("business_sell_price", e.target.value === "" ? null : fromDisplayValue(e.target.value, form.vat_rate, priceIncVat))}
                  className="text-sm" />
                <p className="text-[11px] text-muted-foreground mt-1">For Business and Both clients. Leave blank to use the sell price.</p>
              </div>
              <div key="discount_percent">
                <label className="text-xs text-muted-foreground mb-1 block">Discount %</label>
                <Input type="number" value={form.discount_percent ?? 0}
                  onChange={e => set("discount_percent", parseFloat(e.target.value) || 0)}
                  className="text-sm" />
                {(form.discount_percent > 0) && (
                  <p className="text-xs text-orange-600 mt-1">
                    Discounted: £{(form.sell_price * (1 - (form.discount_percent / 100))).toFixed(2)}
                  </p>
                )}
              </div>
              {vat.on && field("VAT Rate %", "vat_rate", "number")}
            </div>
          </div>

          {/* Section: Consignment */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Consignment</p>
              <label className="flex items-center gap-1.5 cursor-pointer ml-auto">
                <input type="checkbox" checked={form.is_consignment || false} onChange={e => set("is_consignment", e.target.checked)} className="rounded" />
                <span className="text-sm text-foreground">Sell on behalf of a client</span>
              </label>
            </div>
            {form.is_consignment && (
              <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-lg p-3 space-y-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Client (Owner / Supplier)</label>
                  <ClientSearchPicker
                    selectedClient={clients.find(c => c.id === form.consignment_client_id) || null}
                    onSelect={(client) => set("consignment_client_id", client.id)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Fee Type</label>
                    <select value={form.consignment_fee_type || "percentage"} onChange={e => set("consignment_fee_type", e.target.value)} className={sel}>
                      <option value="percentage">Percentage of sell price</option>
                      <option value="fixed">Fixed fee per unit</option>
                      <option value="retained_amount">Retained amount (flat per sale)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">
                      {form.consignment_fee_type === "fixed" ? "Fee per unit (£)" : form.consignment_fee_type === "retained_amount" ? "Retained amount (£)" : "Fee (%)"}
                    </label>
                    <Input
                      type="number"
                      value={form.consignment_fee_value ?? 0}
                      onChange={e => set("consignment_fee_value", parseFloat(e.target.value) || 0)}
                      className="text-sm"
                    />
                  </div>
                </div>
                {form.sell_price > 0 && form.consignment_fee_value > 0 && form.consignment_client_id && (
                  <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/20 rounded-md px-3 py-2">
                    <Info className="h-3.5 w-3.5 flex-shrink-0" />
                    {form.consignment_fee_type === "percentage"
                      ? <>Client receives <strong>£{(form.sell_price * (1 - form.consignment_fee_value / 100)).toFixed(2)}</strong> per unit (your fee: £{(form.sell_price * form.consignment_fee_value / 100).toFixed(2)})</>
                      : form.consignment_fee_type === "retained_amount"
                      ? <>Business retains <strong>£{form.consignment_fee_value.toFixed(2)}</strong> flat per sale line; client receives the remainder</>
                      : <>Client receives <strong>£{(form.sell_price - form.consignment_fee_value).toFixed(2)}</strong> per unit (your fee: £{form.consignment_fee_value.toFixed(2)})</>}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section: Stock */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Stock</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {field("Stock Qty", "stock_quantity", "number")}
              {field("Min Stock Level", "min_stock_level", "number")}
              {field("Reorder At (Qty)", "reorder_at", "number")}
              {field("Desired Stock Level", "desired_stock_level", "number")}
            </div>
          </div>

          {/* Section: Descriptions */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Descriptions</p>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Description</label>
                <div className="rounded-md border border-input bg-background text-sm">
                  <ReactQuill
                    theme="snow"
                    value={form.description || ""}
                    onChange={v => set("description", v)}
                    modules={{ toolbar: [["bold","italic","underline","strike"],[{list:"ordered"},{list:"bullet"}],[{indent:"-1"},{indent:"+1"}],["clean"]] }}
                    formats={["bold","italic","underline","strike","list","bullet","indent"]}
                    style={{ minHeight: "120px" }}
                  />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-muted-foreground">Short Description (Receipt)</label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={generatingDesc || !form.name}
                    onClick={async () => {
                      setGeneratingDesc(true);
                      const res = await base44.integrations.Core.InvokeLLM({
                        prompt: `Generate a concise, professional product description suitable for a sales receipt (2-3 sentences max). Product name: "${form.name}". ${form.description ? 'Short description: ' + form.description.replace(/<[^>]+>/g, '') : ''} ${form.long_description ? 'Full details: ' + form.long_description.replace(/<[^>]+>/g, '') : ''}. Return plain text only, no HTML.`,
                      });
                      set('short_description', res);
                      setGeneratingDesc(false);
                    }}
                    className="gap-1 text-xs h-7 border-purple-300 text-purple-600 hover:bg-purple-50"
                  >
                    {generatingDesc ? <Loader2 className="h-3 w-3 animate-spin" /> : '✨'}
                    {generatingDesc ? 'Generating...' : 'AI Generate'}
                  </Button>
                </div>
                <textarea
                  value={form.short_description || ""}
                  onChange={e => set("short_description", e.target.value)}
                  rows={2}
                  placeholder="Short description for receipts and invoices..."
                  className={ta}
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Long Description</label>
                <div className="rounded-md border border-input bg-background text-sm">
                  <ReactQuill
                    theme="snow"
                    value={form.long_description || ""}
                    onChange={v => set("long_description", v)}
                    modules={{ toolbar: [["bold","italic","underline","strike"],[{list:"ordered"},{list:"bullet"}],[{indent:"-1"},{indent:"+1"}],["link"],["clean"]] }}
                    formats={["bold","italic","underline","strike","list","bullet","indent","link"]}
                    style={{ minHeight: "150px" }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section: Flags */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Options</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {checkbox("Active", "is_active")}
              {vat.on && checkbox("Taxable", "taxable")}
              {checkbox("Maintain Stock", "maintain_stock")}
              {checkbox("Disabled", "disabled")}
              {checkbox("Can be Asset", "can_be_asset")}
              {checkbox("Can be RMM Device", "can_be_rmm")}
            </div>
          </div>

          {/* Section: Related Products */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Related Products</p>
            <div className="space-y-2">
              {/* Search input */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search products to add..."
                  value={relatedSearch}
                  onChange={e => { setRelatedSearch(e.target.value); setShowRelatedDropdown(true); }}
                  onFocus={() => setShowRelatedDropdown(true)}
                  onBlur={() => setTimeout(() => setShowRelatedDropdown(false), 150)}
                  className="text-sm pl-9"
                />
                {showRelatedDropdown && relatedSearch.trim() && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-background border border-input rounded-md shadow-lg z-20 max-h-48 overflow-y-auto">
                    {allProducts
                      .filter(p =>
                        p.id !== product?.id &&
                        !(form.related_product_ids || []).includes(p.id) &&
                        (p.name?.toLowerCase().includes(relatedSearch.toLowerCase()) ||
                         p.sku?.toLowerCase().includes(relatedSearch.toLowerCase()))
                      )
                      .slice(0, 10)
                      .map(p => (
                        <button
                          key={p.id}
                          type="button"
                          onMouseDown={() => {
                            set("related_product_ids", [...(form.related_product_ids || []), p.id]);
                            setRelatedSearch("");
                            setShowRelatedDropdown(false);
                          }}
                          className="w-full text-left px-3 py-2 text-sm hover:bg-muted flex items-center gap-3 border-b border-border last:border-0"
                        >
                          {p.photo_url && <img src={p.photo_url} className="w-7 h-7 rounded object-cover flex-shrink-0" alt="" />}
                          <div className="min-w-0">
                            <p className="font-medium truncate">{p.name}</p>
                            <p className="text-xs text-muted-foreground">£{(p.sell_price || 0).toFixed(2)}{p.sku ? ` · ${p.sku}` : ""}</p>
                          </div>
                        </button>
                      ))}
                    {allProducts.filter(p =>
                      p.id !== product?.id &&
                      !(form.related_product_ids || []).includes(p.id) &&
                      (p.name?.toLowerCase().includes(relatedSearch.toLowerCase()) ||
                       p.sku?.toLowerCase().includes(relatedSearch.toLowerCase()))
                    ).length === 0 && (
                      <div className="px-3 py-2 text-sm text-muted-foreground">No products found</div>
                    )}
                  </div>
                )}
              </div>
              {/* Selected related products */}
              <div className="flex flex-wrap gap-2">
                {(form.related_product_ids || []).map(pid => {
                  const p = allProducts.find(x => x.id === pid);
                  if (!p) return null;
                  return (
                    <span key={pid} className="flex items-center gap-1.5 px-2 py-1 bg-muted border border-border rounded-lg text-xs text-foreground">
                      {p.photo_url && <img src={p.photo_url} className="w-4 h-4 rounded object-cover" alt="" />}
                      {p.name}
                      <button type="button" onClick={() => set("related_product_ids", (form.related_product_ids || []).filter(id => id !== pid))}
                        className="text-muted-foreground hover:text-red-500 ml-0.5">
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section: Tags */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Tags</p>
            <TagInput entityType="product" value={form.tags || []} onChange={v => set("tags", v)} placeholder="Add tags..." />
          </div>

          {/* Section: Serial Numbers */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Serial Numbers</p>
            <div className="flex gap-2 mb-2">
              <Input value={newSerial} onChange={e => setNewSerial(e.target.value)} placeholder="Add serial number" className="text-sm" onKeyDown={e => e.key === "Enter" && addSerial()} />
              <Button variant="outline" size="icon" onClick={addSerial} className="flex-shrink-0"><Plus className="h-4 w-4" /></Button>
            </div>
            <div className="flex flex-wrap gap-1">
              {(form.serial_numbers || []).map((s, i) => (
                <span key={i} className="px-2 py-0.5 rounded bg-muted text-xs text-foreground flex items-center gap-1">
                  {s}
                  <button onClick={() => set("serial_numbers", form.serial_numbers.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-red-500 ml-1">×</button>
                </span>
              ))}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>

    {showTargetPicker && (

      <TargetProductPicker
        margin={form.margin_percent || 0}
        onClose={() => setShowTargetPicker(false)}
        onSelect={data => { setForm(f => ({ ...f, ...data })); setShowTargetPicker(false); }}
      />
    )}

    <Dialog open={showDuplicateWarning} onOpenChange={(open) => { if (!open) setShowDuplicateWarning(false); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Similar Product Found</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground mb-3">
          The following product(s) with a similar name already exist:
        </p>
        <div className="space-y-2 mb-4 max-h-48 overflow-y-auto">
          {similarProducts.map(p => {
            const newNameLower = form.name.toLowerCase().trim();
            const existingName = (p.name || "").toLowerCase().trim();
            const newDescLower = (form.description || "").replace(/<[^>]+>/g, "").toLowerCase().trim();
            const existingDesc = (p.description || "").replace(/<[^>]+>/g, "").toLowerCase().trim();
            const matchedByDesc = newDescLower.length > 10 && existingDesc.length > 10 && (
              existingDesc.includes(newDescLower) || newDescLower.includes(existingDesc) ||
              levenshteinSimilarity(newDescLower, existingDesc) > 0.8
            );
            const matchedByName = existingName.includes(newNameLower) || newNameLower.includes(existingName) ||
              levenshteinSimilarity(newNameLower, existingName) > 0.75;
            return (
              <div key={p.id} className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {p.photo_url && <img src={p.photo_url} className="w-8 h-8 object-cover rounded flex-shrink-0" alt="" />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground truncate">{p.name}</p>
                  {p.sku && <p className="text-xs text-muted-foreground">SKU: {p.sku}</p>}
                  <p className="text-xs text-amber-700">£{(p.sell_price || 0).toFixed(2)}</p>
                  <p className="text-xs text-amber-600 mt-0.5">
                    Matched by: {[matchedByName && "name", matchedByDesc && "description"].filter(Boolean).join(" & ")}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
        <p className="text-sm text-foreground mb-4">Do you still want to save this product?</p>
        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={() => setShowDuplicateWarning(false)}>Cancel</Button>
          <Button className="bg-blue-600 hover:bg-blue-700 text-white" onClick={doSave} disabled={saving}>
            {saving ? "Saving..." : "Save Anyway"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  </>
  );
}
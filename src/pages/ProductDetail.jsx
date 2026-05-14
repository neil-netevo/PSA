import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { recordWindowStore } from "@/lib/recordWindowStore";
import {
  ArrowLeft, Package, Minus, Save, Loader2, ExternalLink, DollarSign, Tag,
  Barcode, FileText, Image as ImageIcon, MapPin, User, Building,
  ChevronDown, ChevronRight, AlertTriangle, CheckCircle
} from "lucide-react";
import ProductFormModal from "@/components/products/ProductFormModal";

/* ── Collapsible Section ── */
function CollapsibleSection({ icon: Icon, title, color = "text-foreground", defaultOpen = true, badge, badgeGreen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-border bg-background">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center gap-2 px-5 py-2 hover:bg-muted/40 transition-colors text-left"
      >
        <Icon className={`h-4 w-4 flex-shrink-0 ${color}`} />
        <h3 className="text-sm font-semibold text-foreground flex-1">{title}</h3>
        {badge && (
          <span className={`text-xs px-2 py-0.5 rounded-full mr-1 ${badgeGreen ? "text-green-600 bg-green-50 dark:bg-green-950/20 font-medium" : "text-muted-foreground bg-muted"}`}>{badge}</span>
        )}
        {open
          ? <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" />
          : <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
      </button>
      {open && <div className="px-5 pb-4 pt-2">{children}</div>}
    </div>
  );
}

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState(null);
  const [categories, setCategories] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const scrollBodyRef = useRef(null);
  const [showMoreBtn, setShowMoreBtn] = useState(false);

  useEffect(() => {
    Promise.all([
      base44.entities.Product.get(id),
      base44.entities.ProductCategory.list(),
      base44.entities.Vendor.list()
    ]).then(([p, c, v]) => {
      setProduct(p);
      setCategories(c);
      setVendors(v);
      setLoading(false);
    });
  }, [id]);

  const save = async () => {
    if (!product) return;
    setSaving(true);
    await base44.entities.Product.update(product.id, product);
    setSaving(false);
    alert("Product saved!");
  };

  const getCatName = (catId) => {
    const cat = categories.find(c => c.id === catId);
    return cat ? cat.name : "-";
  };

  const getCategoryPath = (catId) => {
    const path = [];
    let current = categories.find(c => c.id === catId);
    while (current) {
      path.unshift(current.name);
      current = categories.find(c => c.id === current.parent_id);
    }
    return path.join(" > ") || "-";
  };

  const checkScroll = () => {
    const el = scrollBodyRef.current;
    if (!el) return;
    const hasMore = el.scrollTop + el.clientHeight < el.scrollHeight - 10;
    setShowMoreBtn(hasMore);
  };

  useEffect(() => {
    const el = scrollBodyRef.current;
    if (!el) return;
    checkScroll();
    el.addEventListener("scroll", checkScroll);
    window.addEventListener("resize", checkScroll);
    return () => { el.removeEventListener("scroll", checkScroll); window.removeEventListener("resize", checkScroll); };
  }, [loading]);

  if (loading) return <div className="flex items-center justify-center h-full"><Loader2 className="h-6 w-6 animate-spin text-blue-500" /></div>;
  if (!product) return <div className="p-8 text-muted-foreground">Product not found.</div>;

  const stockStatus = product.stock_quantity <= (product.min_stock_level || 0)
    ? { label: "Low Stock", color: "text-red-500", bg: "bg-red-50 dark:bg-red-500/10" }
    : { label: "In Stock", color: "text-green-600", bg: "bg-green-50 dark:bg-green-500/10" };

  return (
    <div className="flex h-full overflow-hidden bg-background">
      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">

        {/* Top header bar */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-border bg-card flex-shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Button variant="ghost" size="sm" onClick={() => navigate("/products")} className="h-8 w-8 p-0 flex-shrink-0">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              title="Minimise to taskbar"
              className="h-8 w-8 p-0 flex-shrink-0"
              onClick={() => { recordWindowStore.open("Product", product); recordWindowStore.minimizeLatest(); navigate("/products"); }}
            >
              <Minus className="h-4 w-4" />
            </Button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-0.5">
                <span className="text-sm font-medium text-foreground bg-muted px-2 py-0.5 rounded flex items-center gap-1"><Package className="h-3.5 w-3.5" />{product.product_id || product.id?.slice(0, 6)}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${product.is_active ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"}`}>
                  {product.is_active ? "Active" : "Inactive"}
                </span>
                {product.disabled && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400">Disabled</span>
                )}
                {product.maintain_stock && (
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${stockStatus.bg} ${stockStatus.color}`}>
                    {stockStatus.label}: {product.stock_quantity}
                  </span>
                )}
              </div>
              <h1 className="text-base font-semibold text-foreground leading-tight truncate">{product.name}</h1>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0 flex-wrap">
            <Button onClick={() => setShowEditModal(true)} size="sm" variant="outline" className="gap-1.5">
              <FileText className="h-3.5 w-3.5" /> Edit Details
            </Button>
            <Button onClick={save} disabled={saving} size="sm" className="bg-blue-600 hover:bg-blue-700 gap-1.5 flex-shrink-0">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {saving ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </div>

        {/* Scrollable body */}
        <div ref={scrollBodyRef} className="flex-1 overflow-y-auto relative pb-[150vh]">

          {/* Basic Info */}
          <CollapsibleSection icon={Package} title="Basic Information" color="text-blue-500" defaultOpen={true}>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Left: Photo */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-muted-foreground block">Photo</label>
                {product.photo_url ? (
                  <img src={product.photo_url} alt={product.name} className="w-full max-h-64 object-contain rounded-lg border border-border bg-muted" />
                ) : (
                  <div className="w-full h-48 rounded-lg border border-border bg-muted flex items-center justify-center">
                    <ImageIcon className="h-12 w-12 text-muted-foreground" />
                  </div>
                )}
                <Input value={product.photo_url || ""} onChange={e => setProduct(p => ({ ...p, photo_url: e.target.value }))} placeholder="Photo URL" className="h-8 text-sm" />
              </div>

              {/* Right: Product ID, SKU, Barcode + Settings */}
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Product ID</label>
                  <Input value={product.product_id || ""} onChange={e => setProduct(p => ({ ...p, product_id: e.target.value }))} className="h-8 text-sm" />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">SKU</label>
                  <Input value={product.sku || ""} onChange={e => setProduct(p => ({ ...p, sku: e.target.value }))} className="h-8 text-sm" />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Barcode</label>
                  <Input value={product.barcode || ""} onChange={e => setProduct(p => ({ ...p, barcode: e.target.value }))} className="h-8 text-sm" />
                </div>
                {/* Settings options side by side */}
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <div className="flex items-center gap-2">
                    <input type="checkbox" checked={product.is_active} onChange={e => setProduct(p => ({ ...p, is_active: e.target.checked }))} id="active" className="rounded" />
                    <label htmlFor="active" className="text-sm text-foreground">Active</label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" checked={product.disabled} onChange={e => setProduct(p => ({ ...p, disabled: e.target.checked }))} id="disabled" className="rounded" />
                    <label htmlFor="disabled" className="text-sm text-foreground">Disabled</label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" checked={product.can_be_asset} onChange={e => setProduct(p => ({ ...p, can_be_asset: e.target.checked }))} id="can_be_asset" className="rounded" />
                    <label htmlFor="can_be_asset" className="text-sm text-foreground">Can be Asset</label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" checked={product.can_be_rmm} onChange={e => setProduct(p => ({ ...p, can_be_rmm: e.target.checked }))} id="can_be_rmm" className="rounded" />
                    <label htmlFor="can_be_rmm" className="text-sm text-foreground">Can be RMM</label>
                  </div>
                </div>
              </div>

              {/* Middle: Name, Description, Type, Condition, Category */}
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Name</label>
                  <Input value={product.name || ""} onChange={e => setProduct(p => ({ ...p, name: e.target.value }))} className="h-9 text-sm" />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Description</label>
                  <textarea value={product.description || ""} onChange={e => setProduct(p => ({ ...p, description: e.target.value }))} rows={6} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-y" />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Type</label>
                  <select value={product.product_type || ""} onChange={e => setProduct(p => ({ ...p, product_type: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8">
                    {["Physical", "Service", "Software", "Part", "Consumable"].map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Condition</label>
                  <select value={product.condition || ""} onChange={e => setProduct(p => ({ ...p, condition: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8">
                    {["New", "Refurbished", "Used", "For Parts"].map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Category</label>
                  <div className="h-8 flex items-center text-sm text-foreground px-2.5 rounded-md bg-muted border border-input">
                    {getCategoryPath(product.category_id)}
                  </div>
                </div>
              </div>
            </div>
          </CollapsibleSection>

          {/* Pricing */}
          <CollapsibleSection icon={DollarSign} title="Pricing" color="text-green-500" defaultOpen={true}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Cost Price</label>
                <Input type="number" step="0.01" value={product.cost_price || ""} onChange={e => setProduct(p => ({ ...p, cost_price: parseFloat(e.target.value) || 0 }))} className="h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Sell Price</label>
                <Input type="number" step="0.01" value={product.sell_price || ""} onChange={e => setProduct(p => ({ ...p, sell_price: parseFloat(e.target.value) || 0 }))} className="h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Margin %</label>
                <Input type="number" value={product.margin_percent || 0} onChange={e => setProduct(p => ({ ...p, margin_percent: parseFloat(e.target.value) || 0 }))} className="h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">VAT Rate %</label>
                <Input type="number" value={product.vat_rate || 20} onChange={e => setProduct(p => ({ ...p, vat_rate: parseFloat(e.target.value) || 20 }))} className="h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Discount %</label>
                <Input type="number" value={product.discount_percent || 0} onChange={e => setProduct(p => ({ ...p, discount_percent: parseFloat(e.target.value) || 0 }))} className="h-8 text-sm" />
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" checked={product.taxable} onChange={e => setProduct(p => ({ ...p, taxable: e.target.checked }))} id="taxable" className="rounded" />
                <label htmlFor="taxable" className="text-sm text-foreground">Taxable</label>
              </div>
            </div>
          </CollapsibleSection>

          {/* Stock */}
          <CollapsibleSection icon={Package} title="Stock Control" color="text-orange-500" defaultOpen={true} badge={`${product.stock_quantity} in stock`}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Stock Quantity</label>
                <Input type="number" value={product.stock_quantity || 0} onChange={e => setProduct(p => ({ ...p, stock_quantity: parseInt(e.target.value) || 0 }))} className={`h-8 text-sm ${product.stock_quantity <= (product.min_stock_level || 0) ? "border-red-500" : ""}`} />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Min Stock Level</label>
                <Input type="number" value={product.min_stock_level || ""} onChange={e => setProduct(p => ({ ...p, min_stock_level: parseInt(e.target.value) || 0 }))} className="h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Reorder At</label>
                <Input type="number" value={product.reorder_at || ""} onChange={e => setProduct(p => ({ ...p, reorder_at: parseInt(e.target.value) || 0 }))} className="h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Desired Stock Level</label>
                <Input type="number" value={product.desired_stock_level || ""} onChange={e => setProduct(p => ({ ...p, desired_stock_level: parseInt(e.target.value) || 0 }))} className="h-8 text-sm" />
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" checked={product.maintain_stock} onChange={e => setProduct(p => ({ ...p, maintain_stock: e.target.checked }))} id="maintain" className="rounded" />
                <label htmlFor="maintain" className="text-sm text-foreground">Maintain Stock Levels</label>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Location</label>
                <Input value={product.location || ""} onChange={e => setProduct(p => ({ ...p, location: e.target.value }))} className="h-8 text-sm" />
              </div>
            </div>
          </CollapsibleSection>

          {/* Vendor & Supplier */}
          <CollapsibleSection icon={Building} title="Vendor & Supplier" color="text-purple-500" defaultOpen={false}>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Vendor</label>
                <select
                  value={product.vendor || ""}
                  onChange={e => setProduct(p => ({ ...p, vendor: e.target.value }))}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8"
                >
                  <option value="">— None —</option>
                  {vendors.map(v => (
                    <option key={v.id} value={v.name}>{v.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Supplier</label>
                <select
                  value={product.supplier || ""}
                  onChange={e => setProduct(p => ({ ...p, supplier: e.target.value }))}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8"
                >
                  <option value="">— None —</option>
                  {vendors.map(v => (
                    <option key={v.id} value={v.name}>{v.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </CollapsibleSection>

          {/* Additional Info */}
          <CollapsibleSection icon={FileText} title="Additional Information" color="text-slate-500" defaultOpen={false}>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Warranty</label>
                <Input value={product.warranty || ""} onChange={e => setProduct(p => ({ ...p, warranty: e.target.value }))} className="h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">PDF / Datasheet URL</label>
                <Input value={product.pdf || ""} onChange={e => setProduct(p => ({ ...p, pdf: e.target.value }))} className="h-8 text-sm" />
              </div>
            </div>
          </CollapsibleSection>



        </div>

        {/* More button */}
        {showMoreBtn && (
          <button
            onClick={() => scrollBodyRef.current?.scrollBy({ top: 300, behavior: "smooth" })}
            className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-800/85 text-white text-xs font-medium shadow-lg hover:bg-slate-700 transition-colors backdrop-blur-sm"
          >
            More <ChevronDown className="h-3.5 w-3.5" />
          </button>
        )}

      </div>

      {showEditModal && (
        <ProductFormModal
          product={product}
          categories={categories}
          onClose={() => setShowEditModal(false)}
          onSave={() => {
            setShowEditModal(false);
            base44.entities.Product.get(id).then(setProduct);
          }}
        />
      )}
    </div>
  );
}
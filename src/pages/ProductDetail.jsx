import { useState, useEffect, useRef } from "react";
import { useVat } from "@/lib/vat";

// Module-level cache so the full product list is only fetched once per session
let _productListCache = null;
let _productListFetching = null;
import ReactQuill from "react-quill";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { recordWindowStore } from "@/lib/recordWindowStore";
import {
  ArrowLeft, Package, Minus, Save, Loader2, DollarSign, Image, Building, Wand2, Plus, X as XIcon,
  ChevronDown, ChevronRight, AlertTriangle, CheckCircle, Printer, ShieldCheck, Truck,
  ChevronLeft, Info
} from "lucide-react";
import { printProductSheet } from "@/utils/productSheetPdf";
import ProductSuppliers from "@/components/products/ProductSuppliers";
import ProductWarrantyRMA from "@/components/products/ProductWarrantyRMA";
import ServicePlanSection from "@/components/products/ServicePlanSection";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";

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
  const location = useLocation();
  // Remember the page we came from before entering any product detail (survive prev/next navigation)
  const originRef = useRef(location.state?.origin || (location.key !== "default" ? null : "/products"));
  const [product, setProduct] = useState(null);
  const vat = useVat();
  const [categories, setCategories] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [productList, setProductList] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const scrollBodyRef = useRef(null);
  const [showMoreBtn, setShowMoreBtn] = useState(false);
  const [generatingDesc, setGeneratingDesc] = useState(false);
  const [newSerial, setNewSerial] = useState("");

  const defaults = {
    name: "", sku: "", barcode: "", product_id: "", description: "", long_description: "",
    product_type: "Physical", condition: "New", cost_price: 0, margin_percent: 0, sell_price: 0, discount_percent: 0,
    vat_rate: 20, taxable: true, maintain_stock: false, stock_quantity: 0, min_stock_level: 0,
    reorder_at: 0, desired_stock_level: 0, location: "", warranty: "", vendor: "", supplier: "",
    pdf: "", is_active: true, disabled: false, can_be_asset: false, can_be_rmm: false,
    is_consignment: false, consignment_client_id: "", consignment_fee_type: "percentage", consignment_fee_value: 0
  };

  useEffect(() => {
    // Fetch categories, vendors, and product list in parallel
    base44.entities.ProductCategory.list()
      .then(c => { setCategories(c); setCategoriesLoading(false); })
      .catch(() => setCategoriesLoading(false));
    base44.entities.AppSetting.filter({ key: "product_types" })
      .then(r => { if (r[0]?.value) { try { setProductTypes(JSON.parse(r[0].value)); } catch {} } })
      .catch(() => {});
    base44.entities.Client.list().then(setClients).catch(() => {});
    base44.entities.Vendor.list()
      .then(v => setVendors(v))
      .catch(() => {});
    if (_productListCache) {
      setProductList(_productListCache);
    } else {
      if (!_productListFetching) {
        _productListFetching = base44.entities.Product.list("name", 5000)
          .then(ps => { _productListCache = ps; return ps; })
          .catch(() => []);
      }
      _productListFetching.then(ps => setProductList(ps));
    }

    if (!id || id === "new") {
      const cloned = location.state?.clonedProduct;
      setProduct(cloned ? { ...defaults, ...cloned } : defaults);
      setLoading(false);
      return;
    }
    
    base44.entities.Product.get(id)
      .then(p => { setProduct(p); setLoading(false); })
      .catch(err => { console.error("Failed to load product:", err); setLoading(false); });
  }, [id]);

  const save = async (andClose = false) => {
    if (!product) return;
    setSaving(true);
    try {
      if (product.id) {
        await base44.entities.Product.update(product.id, product);
        if (andClose) originRef.current ? navigate(originRef.current) : navigate(-1);
      } else {
        const created = await base44.entities.Product.create({ ...product, prices_include_vat: product.prices_include_vat ?? !vat.on });
        if (andClose) originRef.current ? navigate(originRef.current) : navigate(-1);
        else navigate(`/products/${created.id}`, { state: { origin: originRef.current } });
      }
    } catch (err) {
      alert("Error saving product: " + err.message);
    }
    setSaving(false);
  };

  const [productTypes, setProductTypes] = useState(["Physical", "Service", "Software", "Part", "Consumable"]);
  const [generatingShortDesc, setGeneratingShortDesc] = useState(false);
  const [scrapingWeb, setScrapingWeb] = useState(false);

  const scrapeFromWeb = async () => {
    // Find preferred supplier URL first, else fall back to identifiers
    const preferredSupplier = (product.suppliers || []).find(s => s.is_preferred && s.url) || (product.suppliers || []).find(s => s.url);
    const supplierUrl = preferredSupplier?.url || product.pdf || "";

    setScrapingWeb(true);
    try {
      const payload = supplierUrl
        ? { url: supplierUrl }
        : { barcode: product.barcode || "", sku: product.sku || "", name: product.name || "" };

      const res = await base44.functions.invoke('scrapeProductUrl', payload);
      const data = res.data?.data;
      if (!data) { alert("No data returned from scrape."); return; }

      setProduct(p => ({
        ...p,
        ...(data.product_name && !p.name ? { name: data.product_name } : {}),
        ...(data.description ? { description: data.description } : {}),
        ...(data.photo_url && !p.photo_url ? { photo_url: data.photo_url } : {}),
        ...(data.cost_price && !p.cost_price ? { cost_price: data.cost_price } : {}),
      }));
    } catch (e) {
      alert("Scrape failed: " + e.message);
    }
    setScrapingWeb(false);
  };

  const handlePrintProductSheet = () => {
    const cat = categories.find(c => c.id === product.category_id);
    const catName = cat ? cat.name : "";
    printProductSheet(product, catName);
  };

  const stripHtml = (html) => {
    if (!html) return "";
    return html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
  };

  const generateDescription = async () => {
    if (!product.name) return;
    setGeneratingDesc(true);
    try {
      const res = await base44.integrations.Core.InvokeLLM({
        prompt: `Write a concise plain-text product description (2-3 sentences) for: ${product.name}${product.product_type ? ` (Type: ${product.product_type})` : ""}${product.condition ? `, Condition: ${product.condition}` : ""}. Include key features and benefits. Plain text only, no HTML.`,
        add_context_from_internet: true,
      });
      setProduct(p => ({ ...p, description: typeof res === "string" ? res : "" }));
    } catch (e) {
      alert("Failed to generate description");
    }
    setGeneratingDesc(false);
  };

  const generateShortDescription = async () => {
    const desc = product.description || product.name;
    if (!desc) return;
    setGeneratingShortDesc(true);
    try {
      const res = await base44.integrations.Core.InvokeLLM({
        prompt: `Write a very short product summary (max 1 sentence, under 15 words) for a retail till receipt based on this description: "${desc}". Plain text only.`,
      });
      setProduct(p => ({ ...p, short_description: typeof res === "string" ? res : "" }));
    } catch (e) {
      alert("Failed to generate short description");
    }
    setGeneratingShortDesc(false);
  };

  const addSerial = () => {
    if (!newSerial.trim()) return;
    const serials = product.serial_numbers || [];
    if (!serials.includes(newSerial.trim())) {
      setProduct(p => ({ ...p, serial_numbers: [...serials, newSerial.trim()] }));
    }
    setNewSerial("");
  };

  const removeSerial = (idx) => {
    setProduct(p => ({ ...p, serial_numbers: (p.serial_numbers || []).filter((_, i) => i !== idx) }));
  };

  // Category helpers
  const l1Categories = categories.filter(c => !c.parent_id);
  const getL2 = (l1Id) => categories.filter(c => c.parent_id === l1Id);
  const getL3 = (l2Id) => categories.filter(c => c.parent_id === l2Id);

  const getAncestorIds = (catId) => {
    const result = [];
    let current = categories.find(c => c.id === catId);
    while (current) {
      result.unshift(current.id);
      current = current.parent_id ? categories.find(c => c.id === current.parent_id) : null;
    }
    return result; // [l1Id, l2Id?, l3Id?]
  };

  const selectedAncestors = product?.category_id ? getAncestorIds(product.category_id) : [];
  const selectedL1 = selectedAncestors[0] || "";
  const selectedL2 = selectedAncestors[1] || "";
  const selectedL3 = selectedAncestors[2] || "";
  const l2Options = selectedL1 ? getL2(selectedL1) : [];
  const l3Options = selectedL2 ? getL3(selectedL2) : [];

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
          <Button variant="ghost" size="sm" onClick={() => originRef.current ? navigate(originRef.current) : navigate(-1)} className="h-8 w-8 p-0 flex-shrink-0">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          {id !== "new" && (
            <Button
              variant="ghost"
              size="sm"
              title="Minimise to taskbar"
              className="h-8 w-8 p-0 flex-shrink-0"
              onClick={() => { recordWindowStore.open("Product", product); recordWindowStore.minimizeLatest(); navigate(-1); }}
            >
              <Minus className="h-4 w-4" />
            </Button>
          )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-0.5">
                {id !== "new" && (
                  <span className="text-sm font-medium text-foreground bg-muted px-2 py-0.5 rounded flex items-center gap-1"><Package className="h-3.5 w-3.5" />{product.product_id || product.id?.slice(0, 6)}</span>
                )}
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
                {product.billing_period && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 font-medium">
                    {product.billing_period}
                  </span>
                )}
              </div>
              <h1 className="text-base font-semibold text-foreground leading-tight truncate">{product.name || "New Product"}</h1>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0 flex-wrap">
            {id !== "new" && (
              <Button onClick={handlePrintProductSheet} size="sm" variant="outline" className="gap-1.5">
                <Printer className="h-3.5 w-3.5" />
                Product Sheet
              </Button>
            )}
            {id !== "new" && productList.length > 0 && (() => {
              const currentIdx = productList.findIndex(p => p.id === id);
              const prevProduct = currentIdx > 0 ? productList[currentIdx - 1] : null;
              const nextProduct = currentIdx < productList.length - 1 ? productList[currentIdx + 1] : null;
              return (
                <div className="flex items-center border border-border rounded-md overflow-hidden">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!prevProduct}
                    onClick={() => navigate(`/products/${prevProduct.id}`, { state: { origin: originRef.current } })}
                    className="h-8 px-2 rounded-none border-r border-border"
                    title={prevProduct ? `Previous: ${prevProduct.name}` : "No previous product"}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="text-xs text-muted-foreground px-2">
                    {currentIdx + 1} / {productList.length}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!nextProduct}
                    onClick={() => navigate(`/products/${nextProduct.id}`, { state: { origin: originRef.current } })}
                    className="h-8 px-2 rounded-none border-l border-border"
                    title={nextProduct ? `Next: ${nextProduct.name}` : "No next product"}
                  >
                    <ChevronDown className="h-4 w-4 -rotate-90" />
                  </Button>
                </div>
              );
            })()}
            <Button onClick={() => save(false)} disabled={saving || !product.name} size="sm" variant="outline" className="border-blue-500 text-blue-600 hover:bg-blue-50 gap-1.5 flex-shrink-0">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {saving ? "Saving..." : id === "new" ? "Create" : "Save"}
            </Button>
            <Button onClick={() => save(true)} disabled={saving || !product.name} size="sm" className="bg-blue-600 hover:bg-blue-700 gap-1.5 flex-shrink-0">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {saving ? "Saving..." : "Save & Close"}
            </Button>
            <Button variant="ghost" size="icon" onClick={() => originRef.current ? navigate(originRef.current) : navigate("/products")} className="h-8 w-8 p-0 flex-shrink-0">
              <XIcon className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Scrollable body */}
        <div ref={scrollBodyRef} className="flex-1 overflow-y-auto relative">

          {/* Basic Info */}
          <CollapsibleSection icon={Package} title="Basic Information" color="text-blue-500" defaultOpen={true}>
            <div className="space-y-4">
              {/* Product Name - Full width at top */}
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Product Name</label>
                <Input value={product.name || ""} onChange={e => setProduct(p => ({ ...p, name: e.target.value }))} className="h-10 text-base font-medium" />
              </div>

              {/* Photo URL + Product ID/SKU/Barcode row */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {/* Left: Photo */}
                <div className="md:col-span-1 space-y-2">
                  <label className="text-xs font-medium text-muted-foreground block">Photo</label>
                  {product.photo_url ? (
                    <img src={product.photo_url} alt={product.name} className="w-full h-[274px] object-contain rounded-lg border border-border bg-muted" />
                  ) : (
                    <div className="w-full h-[274px] rounded-lg border border-border bg-muted flex items-center justify-center">
                      <Image className="h-8 w-8 text-muted-foreground" />
                    </div>
                  )}
                  <div className="flex gap-1.5">
                    <Input value={product.photo_url || ""} onChange={e => setProduct(p => ({ ...p, photo_url: e.target.value }))} placeholder="Photo URL" className="h-8 text-sm flex-1" />
                    <Button size="sm" variant="outline" onClick={scrapeFromWeb} disabled={scrapingWeb || (!product.name && !product.barcode && !product.sku)} className="h-8 text-xs gap-1 flex-shrink-0 whitespace-nowrap" title="Scrape product data from supplier website using URL, barcode, SKU or name">
                      {scrapingWeb ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
                      {scrapingWeb ? "Scraping..." : "Scrape Web"}
                    </Button>
                  </div>
                </div>

                {/* Right: Product ID, SKU, Barcode + Settings */}
                <div className="md:col-span-3 space-y-3">
                  <div className="grid grid-cols-3 gap-3">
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
                  </div>
                  {/* Settings options */}
                  <div className="grid grid-cols-4 gap-3 pt-2">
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
                  {/* Type & Condition */}
                  <div className="grid grid-cols-3 gap-3 pt-2">
                   <div>
                     <label className="text-xs font-medium text-muted-foreground mb-1 block">Type</label>
                     <select value={product.product_type || ""} onChange={e => setProduct(p => ({ ...p, product_type: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8">
                       <option value="">— Select —</option>
                       {productTypes.map(t => <option key={t}>{t}</option>)}
                     </select>
                   </div>
                   <div>
                     <label className="text-xs font-medium text-muted-foreground mb-1 block">Condition</label>
                     <select value={product.condition || ""} onChange={e => setProduct(p => ({ ...p, condition: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8">
                       <option value="">— Select —</option>
                       {["New", "Refurbished", "Used", "For Parts"].map(c => <option key={c}>{c}</option>)}
                     </select>
                   </div>
                   <div>
                     <label className="text-xs font-medium text-muted-foreground mb-1 block">Billing Period <span className="text-muted-foreground/60">(subscriptions/services)</span></label>
                     <select value={product.billing_period || ""} onChange={e => setProduct(p => ({ ...p, billing_period: e.target.value || null }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8">
                       <option value="">— None —</option>
                       {["Per Hour", "Daily", "Weekly", "Monthly", "Annually"].map(p => <option key={p}>{p}</option>)}
                     </select>
                   </div>
                  </div>

                  {/* Trial Duration — shown only for Trial product type */}
                  {product.product_type === "Trial" && (
                   <div className="grid grid-cols-2 gap-3 pt-2 p-3 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-600/30 rounded-lg">
                     <div className="col-span-2">
                       <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-2">⏱ Trial Duration</p>
                     </div>
                     <div>
                       <label className="text-xs font-medium text-muted-foreground mb-1 block">Duration Preset</label>
                       <select
                         value={product.custom_fields?.trial_duration_preset || "1_month"}
                         onChange={e => {
                           const preset = e.target.value;
                           setProduct(p => ({
                             ...p,
                             custom_fields: {
                               ...(p.custom_fields || {}),
                               trial_duration_preset: preset,
                               trial_custom_end_date: preset === "custom" ? (p.custom_fields?.trial_custom_end_date || "") : null,
                             }
                           }));
                         }}
                         className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8"
                       >
                         <option value="14_days">14 Days</option>
                         <option value="1_month">1 Month (default)</option>
                         <option value="2_months">2 Months</option>
                         <option value="3_months">3 Months</option>
                         <option value="custom">Custom End Date</option>
                       </select>
                     </div>
                     {product.custom_fields?.trial_duration_preset === "custom" && (
                       <div>
                         <label className="text-xs font-medium text-muted-foreground mb-1 block">Custom End Date</label>
                         <Input
                           type="date"
                           value={product.custom_fields?.trial_custom_end_date || ""}
                           onChange={e => setProduct(p => ({
                             ...p,
                             custom_fields: { ...(p.custom_fields || {}), trial_custom_end_date: e.target.value }
                           }))}
                           className="h-8 text-sm"
                         />
                       </div>
                     )}
                     {product.custom_fields?.trial_duration_preset !== "custom" && (
                       <div className="flex items-end pb-1">
                         <p className="text-xs text-amber-700 dark:text-amber-400">
                           Trial end will be calculated from invoice payment date.
                           A CRM follow-up call will be created <strong>1 week before</strong> the trial ends.
                         </p>
                       </div>
                     )}
                   </div>
                  )}
                  {/* Category */}
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="col-span-2 space-y-2">
                      <label className="text-xs font-medium text-muted-foreground mb-1 flex items-center gap-1.5">
                        Category
                        {categoriesLoading && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
                      </label>
                      {/* L1 */}
                      <select
                        value={selectedL1}
                        onChange={e => setProduct(p => ({ ...p, category_id: e.target.value || null }))}
                        className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8"
                      >
                        <option value="">— Select Category —</option>
                        {l1Categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                      {/* L2 */}
                      {l2Options.length > 0 && (
                        <select
                          value={selectedL2}
                          onChange={e => setProduct(p => ({ ...p, category_id: e.target.value || selectedL1 }))}
                          className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8"
                        >
                          <option value="">— All {categories.find(c=>c.id===selectedL1)?.name} —</option>
                          {l2Options.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      )}
                      {/* L3 */}
                      {l3Options.length > 0 && (
                        <select
                          value={selectedL3}
                          onChange={e => setProduct(p => ({ ...p, category_id: e.target.value || selectedL2 }))}
                          className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8"
                        >
                          <option value="">— All {categories.find(c=>c.id===selectedL2)?.name} —</option>
                          {l3Options.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      )}
                    </div>
                  </div>
                  </div>
                  </div>

                  {/* Short Description */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-muted-foreground block">Short Description <span className="text-muted-foreground/60">(for receipt/till)</span></label>
                  <Button size="sm" variant="outline" onClick={generateShortDescription} disabled={generatingShortDesc} className="h-7 text-xs gap-1">
                    {generatingShortDesc ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
                    {generatingShortDesc ? "Generating..." : "AI from Description"}
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  <Input value={product.short_description || ""} onChange={e => setProduct(p => ({ ...p, short_description: e.target.value }))} placeholder="Short summary for receipts..." className="h-8 text-sm flex-1" />
                  {product.billing_period && (
                    <span className="px-2 py-1 rounded-md bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 text-xs font-medium whitespace-nowrap flex-shrink-0">
                      {product.billing_period}
                    </span>
                  )}
                </div>
                {product.billing_period && (
                  <p className="text-xs text-muted-foreground mt-1">
                    Display: <span className="text-foreground font-medium">{product.name}{product.short_description ? ` — ${product.short_description}` : ""} · {product.billing_period}</span>
                  </p>
                )}
              </div>

              {/* Description - Full width under Photo */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-muted-foreground block">Description</label>
                  <Button size="sm" variant="outline" onClick={generateDescription} disabled={generatingDesc} className="h-7 text-xs gap-1">
                    {generatingDesc ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
                    {generatingDesc ? "Generating..." : "AI Generate"}
                  </Button>
                </div>
                <div className="rounded-md border border-input bg-background text-sm">
                  <ReactQuill
                    theme="snow"
                    value={product.description || ""}
                    onChange={v => setProduct(p => ({ ...p, description: v }))}
                    modules={{ toolbar: [["bold","italic","underline","strike"],[{list:"ordered"},{list:"bullet"}],[{indent:"-1"},{indent:"+1"}],["clean"]] }}
                    formats={["bold","italic","underline","strike","list","bullet","indent"]}
                    style={{ minHeight: "120px" }}
                  />
                </div>
              </div>



              {/* Serial Numbers */}
              {product.maintain_stock && (
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Serial Numbers (for stock tracking)</label>
                  <div className="flex gap-2 mb-2">
                    <Input
                      value={newSerial}
                      onChange={e => setNewSerial(e.target.value)}
                      placeholder="Add serial number..."
                      className="flex-1 h-8 text-sm"
                      onKeyDown={e => e.key === "Enter" && addSerial()}
                    />
                    <Button size="sm" onClick={addSerial} className="h-8">
                      <Plus className="h-4 w-4" /> Add
                    </Button>
                  </div>
                  {(product.serial_numbers || []).length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {product.serial_numbers.map((sn, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1 px-2 py-1 bg-muted border border-border rounded text-xs">
                          {sn}
                          <button onClick={() => removeSerial(idx)} className="text-muted-foreground hover:text-red-500">
                            <XIcon className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </CollapsibleSection>

          {/* Pricing */}
          <CollapsibleSection icon={DollarSign} title="Pricing" color="text-green-500" defaultOpen={true}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Cost Price (£)</label>
                <Input type="number" step="0.01" value={product.cost_price ?? ""} onChange={e => {
                  const cost = parseFloat(e.target.value) || 0;
                  setProduct(p => {
                    const margin = p.margin_percent || 0;
                    const sell = margin > 0 ? parseFloat((cost / (1 - margin / 100)).toFixed(2)) : p.sell_price || 0;
                    return { ...p, cost_price: cost, sell_price: margin > 0 ? sell : p.sell_price };
                  });
                }} className="h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Sell Price (£)</label>
                <Input type="number" step="0.01" value={product.sell_price ?? ""} onChange={e => {
                  const sell = parseFloat(e.target.value) || 0;
                  setProduct(p => {
                    const cost = p.cost_price || 0;
                    const margin = cost > 0 && sell > 0 ? parseFloat(((sell - cost) / sell * 100).toFixed(2)) : p.margin_percent || 0;
                    return { ...p, sell_price: sell, margin_percent: margin };
                  });
                }} className="h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block" title="For Business and Both clients. Leave blank to use the sell price.">Business Price (£)</label>
                <Input type="number" step="0.01" placeholder="Same as sell" value={product.business_sell_price || ""} onChange={e => {
                  const v = e.target.value === "" ? null : parseFloat(e.target.value) || null;
                  setProduct(p => ({ ...p, business_sell_price: v }));
                }} className="h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Margin %</label>
                <Input type="number" step="0.01" value={product.margin_percent ?? ""} onChange={e => {
                  const margin = parseFloat(e.target.value) || 0;
                  setProduct(p => {
                    const cost = p.cost_price || 0;
                    const sell = cost > 0 && margin > 0 ? parseFloat((cost / (1 - margin / 100)).toFixed(2)) : p.sell_price || 0;
                    return { ...p, margin_percent: margin, sell_price: cost > 0 ? sell : p.sell_price };
                  });
                }} className="h-8 text-sm" />
              </div>
              {vat.on && <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">VAT Rate %</label>
                <Input type="number" value={product.vat_rate ?? 20} onChange={e => setProduct(p => ({ ...p, vat_rate: e.target.value === "" ? 20 : parseFloat(e.target.value) }))} className="h-8 text-sm" />
              </div>}
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Discount %</label>
                <Input type="number" value={product.discount_percent ?? 0} onChange={e => setProduct(p => ({ ...p, discount_percent: parseFloat(e.target.value) || 0 }))} className="h-8 text-sm" />
              </div>
              {vat.on && <div className="flex items-center gap-2 mt-4">
                <input type="checkbox" checked={product.taxable ?? true} onChange={e => setProduct(p => ({ ...p, taxable: e.target.checked }))} id="taxable" className="rounded" />
                <label htmlFor="taxable" className="text-sm text-foreground">Taxable</label>
              </div>}
              {product.cost_price > 0 && product.sell_price > 0 && (
                <div className="col-span-2 md:col-span-4 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-500/30 rounded-lg text-sm text-green-700 dark:text-green-400">
                  Profit: £{(product.sell_price - product.cost_price).toFixed(2)} per unit · Margin: {product.margin_percent?.toFixed(1)}%
                </div>
              )}

              {/* Scheduled Price Increase */}
              <div className="col-span-2 md:col-span-4 border border-dashed border-amber-300 dark:border-amber-600/50 rounded-lg p-3 space-y-2 bg-amber-50/50 dark:bg-amber-900/10">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5" /> Scheduled Price Increase
                  </p>
                  {product.custom_fields?.price_increase && (
                    <button
                      onClick={() => setProduct(p => ({ ...p, custom_fields: { ...(p.custom_fields || {}), price_increase: null } }))}
                      className="text-xs text-red-500 hover:text-red-700 hover:underline"
                    >
                      Cancel schedule
                    </button>
                  )}
                </div>
                {product.custom_fields?.price_increase?.applied ? (
                  <p className="text-xs text-green-600 dark:text-green-400 flex items-center gap-1.5">
                    <CheckCircle className="h-3.5 w-3.5" />
                    Price increase applied on {new Date(product.custom_fields.price_increase.effective_date).toLocaleDateString("en-GB")} — new price: £{product.custom_fields.price_increase.new_sell_price?.toFixed(2)}
                  </p>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">New Sell Price (£)</label>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="e.g. 99.99"
                        value={product.custom_fields?.price_increase?.new_sell_price ?? ""}
                        onChange={e => setProduct(p => ({
                          ...p,
                          custom_fields: {
                            ...(p.custom_fields || {}),
                            price_increase: {
                              ...(p.custom_fields?.price_increase || {}),
                              new_sell_price: parseFloat(e.target.value) || null,
                              applied: false,
                            }
                          }
                        }))}
                        className="h-8 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">Effective Date</label>
                      <Input
                        type="date"
                        value={product.custom_fields?.price_increase?.effective_date ?? ""}
                        onChange={e => setProduct(p => ({
                          ...p,
                          custom_fields: {
                            ...(p.custom_fields || {}),
                            price_increase: {
                              ...(p.custom_fields?.price_increase || {}),
                              effective_date: e.target.value,
                              applied: false,
                            }
                          }
                        }))}
                        className="h-8 text-sm"
                      />
                    </div>
                    {product.custom_fields?.price_increase?.new_sell_price && product.custom_fields?.price_increase?.effective_date && (
                      <div className="flex items-end">
                        <p className="text-xs text-amber-700 dark:text-amber-400 pb-1">
                          Price will change from <span className="font-semibold">£{(product.sell_price || 0).toFixed(2)}</span> to <span className="font-semibold">£{parseFloat(product.custom_fields.price_increase.new_sell_price).toFixed(2)}</span> on <span className="font-semibold">{new Date(product.custom_fields.price_increase.effective_date).toLocaleDateString("en-GB")}</span>
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </CollapsibleSection>

          {/* Consignment */}
          <CollapsibleSection icon={Building} title="Consignment Sale" color="text-amber-500" defaultOpen={false}
            badge={product.is_consignment ? "On behalf of client" : undefined}>
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <input type="checkbox" checked={product.is_consignment || false} onChange={e => setProduct(p => ({ ...p, is_consignment: e.target.checked }))} id="is_consignment" className="rounded" />
                <label htmlFor="is_consignment" className="text-sm text-foreground">Sell on behalf of a client for a fee</label>
              </div>
              {product.is_consignment && (
                <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-lg p-3 space-y-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground mb-1 block">Client (Owner / Supplier)</label>
                    <ClientSearchPicker
                      selectedClient={clients.find(c => c.id === product.consignment_client_id) || null}
                      onSelect={(client) => setProduct(p => ({ ...p, consignment_client_id: client.id }))}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">Fee Type</label>
                      <select value={product.consignment_fee_type || "percentage"} onChange={e => setProduct(p => ({ ...p, consignment_fee_type: e.target.value }))}
                        className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8">
                        <option value="percentage">Percentage of sell price</option>
                        <option value="fixed">Fixed fee per unit</option>
                        <option value="retained_amount">Retained amount (flat per sale)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-muted-foreground mb-1 block">
                        {product.consignment_fee_type === "fixed" ? "Fee per unit (£)" : product.consignment_fee_type === "retained_amount" ? "Retained amount (£)" : "Fee (%)"}
                      </label>
                      <Input type="number" step="0.01" value={product.consignment_fee_value ?? 0}
                        onChange={e => setProduct(p => ({ ...p, consignment_fee_value: parseFloat(e.target.value) || 0 }))}
                        className="h-8 text-sm" />
                    </div>
                  </div>
                  {product.sell_price > 0 && product.consignment_fee_value > 0 && product.consignment_client_id && (
                    <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/20 rounded-md px-3 py-2">
                      <Info className="h-3.5 w-3.5 flex-shrink-0" />
                      {product.consignment_fee_type === "percentage"
                        ? <>Client receives <strong>£{(product.sell_price * (1 - product.consignment_fee_value / 100)).toFixed(2)}</strong> per unit (your fee: £{(product.sell_price * product.consignment_fee_value / 100).toFixed(2)})</>
                        : product.consignment_fee_type === "retained_amount"
                        ? <>Business retains <strong>£{product.consignment_fee_value.toFixed(2)}</strong> flat per sale line; client receives the remainder</>
                        : <>Client receives <strong>£{(product.sell_price - product.consignment_fee_value).toFixed(2)}</strong> per unit (your fee: £{product.consignment_fee_value.toFixed(2)})</>}
                    </div>
                  )}
                </div>
              )}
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

          {/* Suppliers */}
          <CollapsibleSection icon={Truck} title="Suppliers & Part Codes" color="text-purple-500" defaultOpen={false}
            badge={product.suppliers?.length ? `${product.suppliers.length} supplier${product.suppliers.length !== 1 ? "s" : ""}` : undefined}>
            <div className="space-y-3">
              {/* Legacy single vendor/supplier fields */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Manufacturer / Vendor</label>
                  <select value={product.vendor || ""} onChange={e => setProduct(p => ({ ...p, vendor: e.target.value }))}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8">
                    <option value="">— None —</option>
                    {vendors.map(v => <option key={v.id} value={v.name}>{v.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">PDF / Datasheet URL</label>
                  <Input value={product.pdf || ""} onChange={e => setProduct(p => ({ ...p, pdf: e.target.value }))} className="h-8 text-sm" />
                </div>
              </div>
              <div className="border-t border-border pt-3">
                <p className="text-xs font-semibold text-muted-foreground mb-2">Supplier List <span className="font-normal">(for ordering, part codes &amp; pricing)</span></p>
                <ProductSuppliers product={product} setProduct={setProduct} vendors={vendors} />
              </div>
            </div>
          </CollapsibleSection>

          {/* Warranty & RMA */}
          <CollapsibleSection icon={ShieldCheck} title="Warranty & RMA" color="text-green-500" defaultOpen={false}
            badge={product.warranty_duration || product.warranty_type || undefined}>
            <ProductWarrantyRMA product={product} setProduct={setProduct} />
          </CollapsibleSection>

          {/* Service plan: what a client is set up with when they take this product */}
          {!["Physical", "Part", "Consumable"].includes(product.product_type) || product.service_plan?.enabled ? (
            <ServicePlanSection product={product} setProduct={setProduct} />
          ) : null}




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


    </div>
  );
}
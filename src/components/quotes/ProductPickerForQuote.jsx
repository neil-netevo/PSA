import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Search, Package, Link as LinkIcon, Loader2, CheckCircle2, X, Plus } from "lucide-react";
import ProductFormModal from "@/components/products/ProductFormModal";

export default function ProductPickerForQuote({ onAdd, onClose , vat = { on: false, rate: 0 }, rate = 0 }) {
  const k = 1 + (vat.on ? rate : 0) / 100;
  const [tab, setTab] = useState("db"); // "db" | "url"
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [url, setUrl] = useState("");
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const [added, setAdded] = useState(new Set());
  const [showCreateProduct, setShowCreateProduct] = useState(false);
  const [categories, setCategories] = useState([]);
  // Inline add state: { productId, qty, price }
  const [inlineAdd, setInlineAdd] = useState(null);

  useEffect(() => {
    Promise.all([
      base44.entities.Product.list(),
      base44.entities.ProductCategory.list(),
    ]).then(([p, c]) => { setProducts(p); setCategories(c); setLoading(false); });
  }, []);

  const handleProductCreated = async () => {
    // Reload products and auto-add the newest one
    const updated = await base44.entities.Product.list();
    setProducts(updated);
    const newest = [...updated].sort((a, b) => new Date(b.created_date) - new Date(a.created_date))[0];
    if (newest) handleAddProduct(newest);
    setShowCreateProduct(false);
  };

  const filtered = products.filter(p => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (p.name || "").toLowerCase().includes(q) || (p.short_description || "").toLowerCase().includes(q) || (p.sku || "").toLowerCase().includes(q);
  });

  const handleAddProduct = (p, qty = 1, customPrice = null) => {
    const sellPrice = customPrice !== null ? Number(customPrice) : Number(p.sell_price || 0);
    const totalEx = parseFloat((sellPrice * qty).toFixed(2));
    const totalInc = parseFloat((totalEx * k).toFixed(2));
    const item = {
      id: `i${Math.random().toString(36).slice(2, 8)}`,
      product_id: p.id,
      name: p.name || "",
      description: p.short_description || p.description || "",
      tech_specs: p.specs || "",
      why_needed: "",
      image_url: p.photo_url || p.image_url || "",
      supplier_url: p.supplier_url || "",
      cost_price_ex_vat: Number(p.buy_price || p.cost_price || 0),
      unit_price: sellPrice,
      unit_price_inc_vat: parseFloat((sellPrice * k).toFixed(2)),
      quantity: qty,
      total_price: totalEx,
      total_price_inc_vat: totalInc,
      margin_percent: (sellPrice > 0 && (p.buy_price || p.cost_price) > 0)
        ? parseFloat((((sellPrice - Number(p.buy_price || p.cost_price || 0)) / sellPrice) * 100).toFixed(2))
        : 0,
      product_id: p.id,
    };
    onAdd(item);
    setAdded(prev => new Set([...prev, p.id]));
    setInlineAdd(null);
  };

  const handleFetchUrl = async () => {
    if (!url.trim()) return;
    setFetchingUrl(true);
    setFetchError("");
    try {
      const res = await base44.functions.invoke("fetchProductImage", { url, current_why_needed: "" });
      const data = res.data;
      const item = {
        id: `i${Math.random().toString(36).slice(2, 8)}`,
        name: data?.name || url,
        description: data?.description || "",
        tech_specs: data?.tech_specs || "",
        why_needed: data?.why_needed || "",
        image_url: data?.image_url || "",
        supplier_url: url,
        cost_price_ex_vat: 0,
        unit_price: 0,
        unit_price_inc_vat: 0,
        quantity: 1,
        total_price: 0,
        total_price_inc_vat: 0,
        margin_percent: 0,
      };
      onAdd(item);
      setUrl("");
      setFetchError("");
    } catch {
      setFetchError("Could not fetch product from that URL.");
    }
    setFetchingUrl(false);
  };

  return (
    <>
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="w-4 h-4 text-primary" /> Add Products to Quote
          </DialogTitle>
        </DialogHeader>

        {/* Tabs */}
        <div className="flex border-b border-border">
          <button onClick={() => setTab("db")}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === "db" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            📦 From Database
          </button>
          <button onClick={() => setTab("url")}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === "url" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            <LinkIcon className="inline w-3.5 h-3.5 mr-1" />From URL
          </button>
        </div>

        {tab === "db" && (
          <div className="flex flex-col flex-1 min-h-0">
            <div className="flex gap-2 mb-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input placeholder="Search by name, SKU, description..." value={search}
                  onChange={e => setSearch(e.target.value)} className="pl-9" />
              </div>
              <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={() => setShowCreateProduct(true)}>
                <Plus className="w-3.5 h-3.5" /> New Product
              </Button>
            </div>
            {loading ? (
              <div className="flex items-center justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
            ) : (
              <div className="overflow-y-auto flex-1 space-y-1.5 pr-1">
                {filtered.length === 0 && (
                  <p className="text-center text-sm text-muted-foreground py-8">No products found</p>
                )}
                {filtered.map(p => {
                  const isAdded = added.has(p.id);
                  const isExpanded = inlineAdd?.productId === p.id;
                  return (
                    <div key={p.id} className={`border rounded-lg transition-colors ${isExpanded ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"}`}>
                      <div className="flex items-center gap-3 p-3">
                        {(p.photo_url || p.image_url) ? (
                          <img src={p.photo_url || p.image_url} alt={p.name} className="w-10 h-10 object-contain rounded border border-border flex-shrink-0 bg-white" onError={e => e.target.style.display = "none"} />
                        ) : (
                          <div className="w-10 h-10 bg-muted rounded border border-border flex items-center justify-center flex-shrink-0">
                            <Package className="w-5 h-5 text-muted-foreground/40" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold truncate">{p.name}</p>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                            {p.sku && <span>SKU: {p.sku}</span>}
                            {p.sell_price > 0 && <span className="text-green-700 font-medium">£{Number(p.sell_price).toFixed(2)}</span>}
                            {p.cost_price > 0 && <span className="text-amber-600">Cost: £{Number(p.cost_price).toFixed(2)}</span>}
                            <span className={p.stock_quantity > 0 ? "text-green-600" : "text-orange-500"}>
                              {p.stock_quantity > 0 ? `In stock (${p.stock_quantity})` : "Out of stock"}
                            </span>
                          </div>
                        </div>
                        {isAdded && !isExpanded ? (
                          <Button size="sm" variant="outline" className="shrink-0 gap-1.5 text-green-600 border-green-300"
                            onClick={() => setInlineAdd({ productId: p.id, qty: 1, price: p.sell_price || 0 })}>
                            <CheckCircle2 className="w-3.5 h-3.5" /> Add Again
                          </Button>
                        ) : !isExpanded ? (
                          <Button size="sm" className="shrink-0 gap-1.5"
                            onClick={() => setInlineAdd({ productId: p.id, qty: 1, price: p.sell_price || 0 })}>
                            + Add
                          </Button>
                        ) : (
                          <button onClick={() => setInlineAdd(null)} className="text-muted-foreground hover:text-foreground p-1">
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      {isExpanded && (
                        <div className="px-3 pb-3 flex items-end gap-2 flex-wrap border-t border-primary/20 pt-2">
                          <div>
                            <label className="text-xs text-muted-foreground block mb-1">Qty</label>
                            <Input type="number" min={1} value={inlineAdd.qty}
                              onChange={e => setInlineAdd(a => ({ ...a, qty: parseInt(e.target.value) || 1 }))}
                              className="h-8 w-20 text-sm" />
                          </div>
                          <div>
                            <label className="text-xs text-muted-foreground block mb-1">Sale Price{vat.on ? " (ex. VAT)" : ""}</label>
                            <Input type="number" step="0.01" min={0} value={inlineAdd.price}
                              onChange={e => setInlineAdd(a => ({ ...a, price: e.target.value }))}
                              className="h-8 w-32 text-sm" />
                          </div>
                          <div className="text-xs text-muted-foreground pb-1">
                            Total{vat.on ? " inc. VAT" : ""}: <span className="font-semibold text-primary">£{(Number(inlineAdd.price || 0) * (inlineAdd.qty || 1) * k).toFixed(2)}</span>
                          </div>
                          <Button size="sm" className="bg-green-600 hover:bg-green-700 gap-1.5 ml-auto"
                            onClick={() => handleAddProduct(p, inlineAdd.qty, inlineAdd.price)}>
                            <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Add
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === "url" && (
          <div className="space-y-4 pt-2">
            <p className="text-sm text-muted-foreground">
              Paste a supplier product URL — the system will attempt to fetch the product name, image and specs automatically.
            </p>
            <div className="flex gap-2">
              <Input placeholder="https://supplier.com/product/..." value={url}
                onChange={e => setUrl(e.target.value)} className="flex-1" />
              <Button onClick={handleFetchUrl} disabled={!url.trim() || fetchingUrl} className="gap-1.5 shrink-0">
                {fetchingUrl ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Fetching...</> : "Fetch & Add"}
              </Button>
            </div>
            {fetchError && <p className="text-xs text-destructive">{fetchError}</p>}
            <p className="text-xs text-muted-foreground">
              Pricing will be set to £0 — you can edit the item after adding it to set buy price, sell price and margin.
            </p>
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-border mt-2">
          <Button variant="outline" onClick={onClose} className="gap-2"><X className="w-4 h-4" /> Done</Button>
        </div>
      </DialogContent>
    </Dialog>

    {showCreateProduct && (
      <ProductFormModal
        product={null}
        categories={categories}
        onClose={() => setShowCreateProduct(false)}
        onSave={handleProductCreated}
      />
    )}
    </>
  );
}
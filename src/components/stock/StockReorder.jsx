import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, ShoppingCart, Package, AlertTriangle, CheckCircle2, Loader2, ExternalLink, RefreshCw, TrendingDown, XCircle, ChevronDown, ChevronRight, PoundSterling } from "lucide-react";
import { useNavigate } from "react-router-dom";

const FILTER_ALL       = "all";
const FILTER_OUT       = "out";
const FILTER_BELOW     = "below";
const FILTER_HEALTHY   = "healthy";
const FILTER_VALUATION = "valuation";

export default function StockReorder() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("All");
  const [selected, setSelected] = useState(new Set());
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [cardFilter, setCardFilter] = useState(FILTER_ALL);
  // For vendor-grouped order view
  const [expandedVendors, setExpandedVendors] = useState({});

  const load = async () => {
    setLoading(true);
    const prods = await base44.entities.Product.list(undefined, 5000);
    const cats = await base44.entities.ProductCategory.list();
    setProducts(prods);
    setCategories(cats);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const getCatName = (id) => categories.find(c => c.id === id)?.name || "—";
  const l1Cats = categories.filter(c => !c.parent_id);

  // Stock tracked products only
  const tracked = products.filter(p => p.maintain_stock !== false && !p.disabled);

  const outOfStock   = tracked.filter(p => (p.stock_quantity || 0) <= 0);
  const belowReorder = tracked.filter(p =>
    typeof p.reorder_at === "number" &&
    (p.stock_quantity || 0) > 0 &&
    (p.stock_quantity || 0) <= p.reorder_at
  );
  const needsReorder = tracked.filter(p =>
    typeof p.reorder_at === "number" &&
    (p.stock_quantity || 0) <= p.reorder_at
  ); // out + below combined
  const healthy = tracked.filter(p =>
    (p.stock_quantity || 0) > 0 &&
    (typeof p.reorder_at !== "number" || (p.stock_quantity || 0) > p.reorder_at)
  );

  // Stock holding valuation
  const totalValuation = tracked.reduce((sum, p) => sum + ((p.stock_quantity || 0) * (p.cost_price || 0)), 0);
  const totalSellValue = tracked.reduce((sum, p) => sum + ((p.stock_quantity || 0) * (p.sell_price || 0)), 0);

  // Which set to show based on card
  const baseSet = cardFilter === FILTER_OUT     ? outOfStock
                : cardFilter === FILTER_BELOW   ? needsReorder
                : cardFilter === FILTER_HEALTHY  ? healthy
                : cardFilter === FILTER_VALUATION ? tracked
                : needsReorder; // default: show items needing reorder

  const filtered = baseSet
    .filter(p => catFilter === "All" || p.category_id === catFilter)
    .filter(p => {
      const q = search.toLowerCase();
      return !q || (p.name || "").toLowerCase().includes(q) || (p.sku || "").toLowerCase().includes(q);
    });

  const toggleSelect = (id) => setSelected(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const toggleAll = () => {
    if (selected.size === filtered.length) setSelected(new Set());
    else setSelected(new Set(filtered.map(p => p.id)));
  };

  // Group selected items by vendor/supplier for order creation
  const selectedProducts = filtered.filter(p => selected.has(p.id));
  const vendorGroups = selectedProducts.reduce((groups, p) => {
    const key = p.supplier || p.vendor || "No Supplier";
    if (!groups[key]) groups[key] = [];
    groups[key].push(p);
    return groups;
  }, {});

  const createPartsOrderForVendor = async (vendor, items) => {
    setCreatingOrder(true);
    try {
      const res = await base44.functions.invoke("getNextPartsOrderNumber", {});
      const orderNum = res.data.order_number;
      const order = await base44.entities.PartsOrder.create({
        order_number: orderNum,
        supplier: vendor === "No Supplier" ? "" : vendor,
        status: "draft",
        notes: `Re-order for ${items.length} product(s) below reorder threshold`,
      });
      await Promise.all(items.map(p =>
        base44.entities.PartsOrderLine.create({
          order_id: order.id,
          product_name: p.name,
          description: p.sku ? `SKU: ${p.sku}` : "",
          cost_price: p.cost_price || 0,
          sell_price: p.sell_price || 0,
          margin_percent: p.margin_percent || 0,
          quantity: Math.max(1, (p.desired_stock_level || p.reorder_at || 1) - (p.stock_quantity || 0)),
          photo_url: p.photo_url || "",
          product_id: p.id,
          received: false,
          invoiced: false,
        })
      ));
    } finally {
      setCreatingOrder(false);
    }
    navigate("/parts-orders");
  };

  const createAllOrders = async () => {
    if (!selectedProducts.length) return;
    setCreatingOrder(true);
    try {
      for (const [vendor, items] of Object.entries(vendorGroups)) {
        const res = await base44.functions.invoke("getNextPartsOrderNumber", {});
        const orderNum = res.data.order_number;
        const order = await base44.entities.PartsOrder.create({
          order_number: orderNum,
          supplier: vendor === "No Supplier" ? "" : vendor,
          status: "draft",
          notes: `Re-order for ${items.length} product(s)`,
        });
        await Promise.all(items.map(p =>
          base44.entities.PartsOrderLine.create({
            order_id: order.id,
            product_name: p.name,
            description: p.sku ? `SKU: ${p.sku}` : "",
            cost_price: p.cost_price || 0,
            sell_price: p.sell_price || 0,
            margin_percent: p.margin_percent || 0,
            quantity: Math.max(1, (p.desired_stock_level || p.reorder_at || 1) - (p.stock_quantity || 0)),
            photo_url: p.photo_url || "",
            product_id: p.id,
            received: false,
            invoiced: false,
          })
        ));
      }
    } finally {
      setCreatingOrder(false);
    }
    navigate("/parts-orders");
  };

  const getSeverity = (p) => {
    const qty = p.stock_quantity || 0;
    if (qty <= 0) return "critical";
    if (qty <= (p.reorder_at || 0) * 0.5) return "high";
    return "low";
  };

  const SEVERITY_STYLES = {
    critical: "border-red-300 bg-red-50 dark:bg-red-900/10 dark:border-red-700/50",
    high: "border-orange-300 bg-orange-50 dark:bg-orange-900/10 dark:border-orange-700/50",
    low: "border-amber-200 bg-amber-50 dark:bg-amber-900/10 dark:border-amber-700/30",
    ok: "border-green-200 bg-green-50 dark:bg-green-900/10 dark:border-green-700/30",
  };

  const cardClass = (id) =>
    `cursor-pointer rounded-xl px-4 py-3 border-2 transition-all select-none ${
      cardFilter === id ? "ring-2 ring-offset-1 scale-[1.02] shadow-md" : "hover:scale-[1.01] hover:shadow-sm"
    }`;

  return (
    <div className="flex flex-col h-full overflow-hidden px-6 py-4">

      {/* Summary Cards */}
      {!loading && (
        <div className="flex-shrink-0 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3 mb-4">
          {/* Out of Stock */}
          <div
            className={`${cardClass(FILTER_OUT)} bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-700/40 ${cardFilter === FILTER_OUT ? "ring-red-400" : ""}`}
            onClick={() => setCardFilter(cardFilter === FILTER_OUT ? FILTER_ALL : FILTER_OUT)}
          >
            <div className="flex items-center gap-2 mb-1">
              <XCircle className="h-4 w-4 text-red-500" />
              <p className="text-xs text-red-600 font-medium">Out of Stock</p>
            </div>
            <p className="text-2xl font-bold text-red-700">{outOfStock.length}</p>
            <p className="text-xs text-red-500 mt-0.5">items at zero</p>
          </div>

          {/* Below Reorder */}
          <div
            className={`${cardClass(FILTER_BELOW)} bg-orange-50 dark:bg-orange-900/10 border-orange-200 dark:border-orange-700/40 ${cardFilter === FILTER_BELOW ? "ring-orange-400" : ""}`}
            onClick={() => setCardFilter(cardFilter === FILTER_BELOW ? FILTER_ALL : FILTER_BELOW)}
          >
            <div className="flex items-center gap-2 mb-1">
              <TrendingDown className="h-4 w-4 text-orange-500" />
              <p className="text-xs text-orange-600 font-medium">Needs Reorder</p>
            </div>
            <p className="text-2xl font-bold text-orange-700">{needsReorder.length}</p>
            <p className="text-xs text-orange-500 mt-0.5">at/below threshold</p>
          </div>

          {/* Healthy */}
          <div
            className={`${cardClass(FILTER_HEALTHY)} bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-700/40 ${cardFilter === FILTER_HEALTHY ? "ring-green-400" : ""}`}
            onClick={() => setCardFilter(cardFilter === FILTER_HEALTHY ? FILTER_ALL : FILTER_HEALTHY)}
          >
            <div className="flex items-center gap-2 mb-1">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <p className="text-xs text-green-600 font-medium">In Stock</p>
            </div>
            <p className="text-2xl font-bold text-green-700">{healthy.length}</p>
            <p className="text-xs text-green-500 mt-0.5">healthy levels</p>
          </div>

          {/* Stock Valuation (cost) */}
          <div
            className={`${cardClass(FILTER_VALUATION)} bg-blue-50 dark:bg-blue-900/10 border-blue-200 dark:border-blue-700/40 ${cardFilter === FILTER_VALUATION ? "ring-blue-400" : ""}`}
            onClick={() => setCardFilter(cardFilter === FILTER_VALUATION ? FILTER_ALL : FILTER_VALUATION)}
          >
            <div className="flex items-center gap-2 mb-1">
              <PoundSterling className="h-4 w-4 text-blue-500" />
              <p className="text-xs text-blue-600 font-medium">Cost Value</p>
            </div>
            <p className="text-xl font-bold text-blue-700">£{totalValuation.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            <p className="text-xs text-blue-500 mt-0.5">holding at cost</p>
          </div>

          {/* Sell Valuation */}
          <div
            className={`${cardClass("sellval")} bg-violet-50 dark:bg-violet-900/10 border-violet-200 dark:border-violet-700/40`}
            style={{ cursor: "default" }}
          >
            <div className="flex items-center gap-2 mb-1">
              <PoundSterling className="h-4 w-4 text-violet-500" />
              <p className="text-xs text-violet-600 font-medium">Sell Value</p>
            </div>
            <p className="text-xl font-bold text-violet-700">£{totalSellValue.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            <p className="text-xs text-violet-500 mt-0.5">holding at sell price</p>
          </div>
        </div>
      )}

      {/* Active filter label */}
      {cardFilter !== FILTER_ALL && (
        <div className="flex-shrink-0 mb-3 flex items-center gap-2">
          <span className="text-sm font-semibold text-primary">
            {cardFilter === FILTER_OUT ? "Showing: Out of Stock items" :
             cardFilter === FILTER_BELOW ? "Showing: Items needing reorder" :
             cardFilter === FILTER_HEALTHY ? "Showing: Healthy stock items" :
             cardFilter === FILTER_VALUATION ? "Showing: All stocked items (valuation)" : ""}
          </span>
          <button className="text-xs text-muted-foreground hover:text-foreground underline" onClick={() => setCardFilter(FILTER_ALL)}>
            Clear filter
          </button>
        </div>
      )}

      {/* Controls */}
      <div className="flex-shrink-0 flex items-center gap-3 flex-wrap mb-4">
        <div className="relative flex-1 min-w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search products..." className="pl-9" />
        </div>
        <select value={catFilter} onChange={e => setCatFilter(e.target.value)}
          className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
          <option value="All">All Categories</option>
          {l1Cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <Button variant="outline" size="sm" onClick={load} className="gap-1.5">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      </div>

      {/* Vendor-grouped order panel — shown when items selected */}
      {selected.size > 0 && (
        <div className="flex-shrink-0 mb-4 border border-blue-200 bg-blue-50 dark:bg-blue-900/10 dark:border-blue-700/40 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-blue-800 dark:text-blue-300">
              {selected.size} item{selected.size !== 1 ? "s" : ""} selected — grouped by supplier
            </p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setSelected(new Set())}>Clear</Button>
              <Button size="sm" className="h-7 text-xs gap-1.5 bg-blue-600 hover:bg-blue-700" onClick={createAllOrders} disabled={creatingOrder}>
                {creatingOrder ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShoppingCart className="h-3.5 w-3.5" />}
                {creatingOrder ? "Creating..." : `Create ${Object.keys(vendorGroups).length} Order${Object.keys(vendorGroups).length !== 1 ? "s" : ""}`}
              </Button>
            </div>
          </div>

          {/* Vendor groups */}
          <div className="space-y-2">
            {Object.entries(vendorGroups).map(([vendor, items]) => {
              const isOpen = expandedVendors[vendor] !== false;
              const orderTotal = items.reduce((sum, p) => {
                const qty = Math.max(1, (p.desired_stock_level || p.reorder_at || 1) - (p.stock_quantity || 0));
                return sum + qty * (p.cost_price || 0);
              }, 0);
              return (
                <div key={vendor} className="bg-white dark:bg-card border border-blue-100 dark:border-border rounded-lg overflow-hidden">
                  <button
                    className="w-full flex items-center justify-between px-3 py-2 hover:bg-muted/30 transition-colors"
                    onClick={() => setExpandedVendors(prev => ({ ...prev, [vendor]: !isOpen }))}
                  >
                    <div className="flex items-center gap-2">
                      {isOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                      <span className="font-semibold text-sm">{vendor}</span>
                      <span className="text-xs text-muted-foreground bg-muted rounded-full px-2 py-0.5">{items.length} item{items.length !== 1 ? "s" : ""}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-muted-foreground">Est. cost: <span className="font-semibold text-foreground">£{orderTotal.toFixed(2)}</span></span>
                      <Button size="sm" variant="outline" className="h-6 text-xs px-2 gap-1" onClick={e => { e.stopPropagation(); createPartsOrderForVendor(vendor, items); }} disabled={creatingOrder}>
                        <ShoppingCart className="h-3 w-3" /> Order
                      </Button>
                    </div>
                  </button>
                  {isOpen && (
                    <div className="px-3 pb-2 space-y-1 border-t border-blue-50 dark:border-border pt-2">
                      {items.map(p => {
                        const qty = Math.max(1, (p.desired_stock_level || p.reorder_at || 1) - (p.stock_quantity || 0));
                        return (
                          <div key={p.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                            <span className="font-medium text-foreground truncate flex-1">{p.name}</span>
                            {p.sku && <span className="font-mono">{p.sku}</span>}
                            <span>Qty: <span className="font-semibold text-foreground">{qty}</span></span>
                            <span>@ £{(p.cost_price || 0).toFixed(2)}</span>
                            <span className="text-foreground font-semibold">= £{(qty * (p.cost_price || 0)).toFixed(2)}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* List */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center gap-2 text-muted-foreground py-12 justify-center">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading stock levels...
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <CheckCircle2 className="h-12 w-12 mx-auto mb-3 text-green-400" />
            <p className="font-semibold">
              {cardFilter === FILTER_HEALTHY ? "No healthy stock items match your filters." :
               cardFilter === FILTER_VALUATION ? "No stocked products found." :
               "All stock levels are healthy!"}
            </p>
            <p className="text-sm mt-1">
              {(cardFilter === FILTER_ALL || cardFilter === FILTER_OUT || cardFilter === FILTER_BELOW)
                ? "No products are currently below their reorder threshold."
                : "Try adjusting your search or category filter."}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2 px-1 pb-1">
              <input type="checkbox" checked={selected.size === filtered.length && filtered.length > 0}
                onChange={toggleAll} className="rounded" />
              <span className="text-xs text-muted-foreground">Select all ({filtered.length})</span>
              <span className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
              <span>Cost: <span className="font-semibold text-foreground">£{filtered.reduce((s, p) => s + (p.stock_quantity || 0) * (p.cost_price || 0), 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></span>
              <span>Sell: <span className="font-semibold text-violet-700">£{filtered.reduce((s, p) => s + (p.stock_quantity || 0) * (p.sell_price || 0), 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></span>
            </span>
            </div>

            {filtered.map(p => {
              const severity = getSeverity(p);
              const styleKey = (p.stock_quantity || 0) > (p.reorder_at || 0) ? "ok" : severity;
              const deficit = Math.max(0, (p.desired_stock_level || p.reorder_at || 1) - (p.stock_quantity || 0));
              const lineValue = (p.stock_quantity || 0) * (p.cost_price || 0);
              return (
                <div key={p.id} className={`flex items-center gap-3 p-3 rounded-xl border ${SEVERITY_STYLES[styleKey]} transition-colors`}>
                  <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggleSelect(p.id)} className="rounded flex-shrink-0" />
                  {p.photo_url ? (
                    <img src={p.photo_url} alt="" className="h-10 w-10 object-cover rounded-lg border border-border flex-shrink-0 bg-white"
                      onError={e => e.target.style.display = "none"} />
                  ) : (
                    <div className="h-10 w-10 bg-muted rounded-lg border border-border flex items-center justify-center flex-shrink-0">
                      <Package className="h-5 w-5 text-muted-foreground/40" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold truncate">{p.name}</p>
                      {p.sku && <span className="text-xs text-muted-foreground font-mono">{p.sku}</span>}
                      {(p.stock_quantity || 0) <= 0 && (
                        <span className="text-[10px] font-bold bg-red-500 text-white px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
                          <AlertTriangle className="h-2.5 w-2.5" /> OUT OF STOCK
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 mt-0.5 text-xs text-muted-foreground flex-wrap">
                      <span>{getCatName(p.category_id)}</span>
                      {p.location && <span>📍 {p.location}</span>}
                      {(p.supplier || p.vendor) && <span className="font-medium text-foreground/70">{p.supplier || p.vendor}</span>}
                    </div>
                  </div>
                  <div className="flex-shrink-0 text-right space-y-0.5">
                    <div className="flex items-center gap-3 justify-end">
                      <div className="text-center">
                        <p className="text-xs text-muted-foreground">In Stock</p>
                        <p className={`text-lg font-bold ${(p.stock_quantity || 0) <= 0 ? "text-red-600" : (p.stock_quantity || 0) <= (p.reorder_at || 0) ? "text-orange-500" : "text-green-600"}`}>{p.stock_quantity || 0}</p>
                      </div>
                      {typeof p.reorder_at === "number" && (
                        <div className="text-center">
                          <p className="text-xs text-muted-foreground">Reorder At</p>
                          <p className="text-lg font-bold text-muted-foreground">{p.reorder_at}</p>
                        </div>
                      )}
                      {p.desired_stock_level && (
                        <div className="text-center">
                          <p className="text-xs text-muted-foreground">Target</p>
                          <p className="text-lg font-bold text-blue-600">{p.desired_stock_level}</p>
                        </div>
                      )}
                      {cardFilter !== FILTER_HEALTHY && deficit > 0 && (
                        <div className="text-center">
                          <p className="text-xs text-muted-foreground">Order Qty</p>
                          <p className="text-lg font-bold text-green-600">{deficit}</p>
                        </div>
                      )}
                      {(cardFilter === FILTER_VALUATION || cardFilter === FILTER_HEALTHY || cardFilter === FILTER_ALL) && (
                        <div className="text-center">
                          <p className="text-xs text-muted-foreground">Value</p>
                          <p className="text-sm font-bold text-blue-600">£{lineValue.toFixed(2)}</p>
                        </div>
                      )}
                    </div>
                    <button onClick={() => navigate(`/products/${p.id}`)}
                      className="text-xs text-primary hover:underline flex items-center gap-1 ml-auto">
                      <ExternalLink className="h-3 w-3" /> View
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
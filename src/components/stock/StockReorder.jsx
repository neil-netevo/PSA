import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, ShoppingCart, Package, AlertTriangle, CheckCircle2, Loader2, ExternalLink, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";

export default function StockReorder() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("All");
  const [selected, setSelected] = useState(new Set());
  const [creatingOrder, setCreatingOrder] = useState(false);

  const load = async () => {
    setLoading(true);
    const [prods, cats] = await Promise.all([
      base44.entities.Product.list(undefined, 5000),
      base44.entities.ProductCategory.list(),
    ]);
    setProducts(prods);
    setCategories(cats);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const getCatName = (id) => categories.find(c => c.id === id)?.name || "—";

  // Products that need re-ordering: maintain_stock=true AND stock_quantity <= reorder_at
  const needsReorder = products.filter(p =>
    p.maintain_stock !== false &&
    !p.disabled &&
    typeof p.reorder_at === "number" &&
    (p.stock_quantity || 0) <= p.reorder_at
  );

  const filtered = needsReorder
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

  const createPartsOrder = async () => {
    const toOrder = filtered.filter(p => selected.has(p.id));
    if (!toOrder.length) return;
    setCreatingOrder(true);
    try {
      const res = await base44.functions.invoke("getNextPartsOrderNumber", {});
      const orderNum = res.data.order_number;
      const order = await base44.entities.PartsOrder.create({
        order_number: orderNum,
        status: "draft",
        notes: `Re-order for ${toOrder.length} product(s) below reorder threshold`,
      });
      await Promise.all(toOrder.map(p =>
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
      navigate(`/parts-orders`);
    } finally {
      setCreatingOrder(false);
    }
  };

  // Severity colour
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
  };

  const l1Cats = categories.filter(c => !c.parent_id);

  return (
    <div className="flex flex-col h-full overflow-hidden px-6 py-4">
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
        {selected.size > 0 && (
          <Button size="sm" className="gap-1.5 bg-blue-600 hover:bg-blue-700" onClick={createPartsOrder} disabled={creatingOrder}>
            {creatingOrder ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShoppingCart className="h-3.5 w-3.5" />}
            {creatingOrder ? "Creating..." : `Create Parts Order (${selected.size})`}
          </Button>
        )}
      </div>

      {/* Summary banner */}
      {!loading && (
        <div className="flex-shrink-0 grid grid-cols-3 gap-3 mb-4">
          <div className="bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-700/40 rounded-xl px-4 py-3">
            <p className="text-xs text-red-600 font-medium">Out of Stock</p>
            <p className="text-2xl font-bold text-red-700">{needsReorder.filter(p => (p.stock_quantity || 0) <= 0).length}</p>
          </div>
          <div className="bg-orange-50 dark:bg-orange-900/10 border border-orange-200 dark:border-orange-700/40 rounded-xl px-4 py-3">
            <p className="text-xs text-orange-600 font-medium">Below Reorder Level</p>
            <p className="text-2xl font-bold text-orange-700">{needsReorder.length}</p>
          </div>
          <div className="bg-muted border border-border rounded-xl px-4 py-3">
            <p className="text-xs text-muted-foreground font-medium">Showing</p>
            <p className="text-2xl font-bold text-foreground">{filtered.length}</p>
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
            <p className="font-semibold">All stock levels are healthy!</p>
            <p className="text-sm mt-1">No products are currently below their reorder threshold.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {/* Select all */}
            <div className="flex items-center gap-2 px-1 pb-1">
              <input type="checkbox" checked={selected.size === filtered.length && filtered.length > 0}
                onChange={toggleAll} className="rounded" />
              <span className="text-xs text-muted-foreground">Select all ({filtered.length})</span>
            </div>

            {filtered.map(p => {
              const severity = getSeverity(p);
              const deficit = Math.max(0, (p.desired_stock_level || p.reorder_at || 1) - (p.stock_quantity || 0));
              return (
                <div key={p.id} className={`flex items-center gap-3 p-3 rounded-xl border ${SEVERITY_STYLES[severity]} transition-colors`}>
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
                      {severity === "critical" && (
                        <span className="text-[10px] font-bold bg-red-500 text-white px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
                          <AlertTriangle className="h-2.5 w-2.5" /> OUT OF STOCK
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground flex-wrap">
                      <span>{getCatName(p.category_id)}</span>
                      {p.location && <span>📍 {p.location}</span>}
                      {p.vendor && <span>Vendor: {p.vendor}</span>}
                    </div>
                  </div>
                  <div className="flex-shrink-0 text-right space-y-0.5">
                    <div className="flex items-center gap-3 justify-end">
                      <div className="text-center">
                        <p className="text-xs text-muted-foreground">In Stock</p>
                        <p className={`text-lg font-bold ${(p.stock_quantity || 0) <= 0 ? "text-red-600" : "text-orange-500"}`}>{p.stock_quantity || 0}</p>
                      </div>
                      <div className="text-center">
                        <p className="text-xs text-muted-foreground">Reorder At</p>
                        <p className="text-lg font-bold text-muted-foreground">{p.reorder_at || 0}</p>
                      </div>
                      {p.desired_stock_level && (
                        <div className="text-center">
                          <p className="text-xs text-muted-foreground">Target</p>
                          <p className="text-lg font-bold text-blue-600">{p.desired_stock_level}</p>
                        </div>
                      )}
                      <div className="text-center">
                        <p className="text-xs text-muted-foreground">Order Qty</p>
                        <p className="text-lg font-bold text-green-600">{deficit}</p>
                      </div>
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
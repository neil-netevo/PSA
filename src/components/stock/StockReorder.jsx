import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, ShoppingCart, Package, CheckCircle2, Loader2, ExternalLink, RefreshCw, TrendingDown, XCircle, ChevronDown, ChevronRight, PoundSterling, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import { useNavigate } from "react-router-dom";
import StockColumnConfig, { loadColumns, saveColumns } from "./StockColumnConfig";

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
  const [supplierFilter, setSupplierFilter] = useState("All");
  const [selected, setSelected] = useState(new Set());
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [cardFilter, setCardFilter] = useState(FILTER_ALL);
  const [expandedVendors, setExpandedVendors] = useState({});
  const [salesStats, setSalesStats] = useState({});
  const [loadingStats, setLoadingStats] = useState(false);
  const [sortBy, setSortBy] = useState("priority"); // "priority" | "sold30" | "daysLeft" | "name" | col.id
  const [sortDir, setSortDir] = useState("asc"); // "asc" | "desc"

  const handleColSort = (colId) => {
    if (sortBy === colId) {
      setSortDir(d => d === "asc" ? "desc" : "asc");
    } else {
      setSortBy(colId);
      setSortDir("asc");
    }
  };
  const [refreshingPrices, setRefreshingPrices] = useState(false);
  const [priceRefreshResult, setPriceRefreshResult] = useState(null); // { updated, skipped, errors }
  const [columns, setColumns] = useState(loadColumns);

  const load = async () => {
    setLoading(true);
    const [prods, cats] = await Promise.all([
      base44.entities.Product.list(undefined, 5000),
      base44.entities.ProductCategory.list(),
    ]);
    setProducts(prods);
    setCategories(cats);
    setLoading(false);
    // Load sales velocity separately
    setLoadingStats(true);
    try {
      const res = await base44.functions.invoke('getProductSalesVelocity', {});
      setSalesStats(res.data.stats || {});
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => { load(); }, []);

  const getCatName = (id) => categories.find(c => c.id === id)?.name || "—";
  const l1Cats = categories.filter(c => !c.parent_id);

  // Stock tracked products only
  const tracked = products.filter(p => p.maintain_stock !== false && !p.disabled);

  // Get the effective primary supplier name for a product (preferred from suppliers[], else legacy field)
  const getEffectiveSupplier = (p) => {
    const preferred = (p.suppliers || []).find(s => s.is_preferred) || (p.suppliers || [])[0];
    return preferred?.name || p.supplier || p.vendor || null;
  };

  // Get the preferred supplier object for cost/part code lookups
  const getPreferredSupplier = (p) => {
    return (p.suppliers || []).find(s => s.is_preferred) || (p.suppliers || [])[0] || null;
  };

  // Derive unique suppliers from tracked products — include all supplier entries
  const allSuppliers = [...new Set(
    tracked.flatMap(p => {
      if (p.suppliers?.length) return p.suppliers.map(s => s.name).filter(Boolean);
      return [p.supplier || p.vendor].filter(Boolean);
    })
  )].sort();

  // Apply search + category + supplier — cards reflect this scope
  const searchCatFiltered = tracked
    .filter(p => catFilter === "All" || p.category_id === catFilter)
    .filter(p => {
      if (supplierFilter === "All") return true;
      if (p.suppliers?.length) return p.suppliers.some(s => s.name === supplierFilter);
      return (p.supplier || p.vendor) === supplierFilter;
    })
    .filter(p => {
      const q = search.toLowerCase();
      return !q || (p.name || "").toLowerCase().includes(q) || (p.sku || "").toLowerCase().includes(q);
    });

  const outOfStock   = searchCatFiltered.filter(p => (p.stock_quantity || 0) <= 0);
  const needsReorder = searchCatFiltered.filter(p =>
    typeof p.reorder_at === "number" &&
    (p.stock_quantity || 0) <= p.reorder_at
  );
  const healthy = searchCatFiltered.filter(p =>
    (p.stock_quantity || 0) > 0 &&
    (typeof p.reorder_at !== "number" || (p.stock_quantity || 0) > p.reorder_at)
  );

  const totalValuation = searchCatFiltered.reduce((sum, p) => sum + ((p.stock_quantity || 0) * (p.cost_price || 0)), 0);
  const totalSellValue = searchCatFiltered.reduce((sum, p) => sum + ((p.stock_quantity || 0) * (p.sell_price || 0)), 0);

  // Priority score: high sales + low stock = buy urgently
  const getPriority = (p) => {
    const stat = salesStats[p.id];
    const qty30 = stat?.qty30 || 0;
    const stock = p.stock_quantity || 0;
    if (!stat || qty30 === 0) return null;
    const dailyRate = qty30 / 30;
    const daysLeft = dailyRate > 0 ? stock / dailyRate : 999;
    if (daysLeft <= 7) return "critical";
    if (daysLeft <= 21) return "high";
    if (daysLeft <= 45) return "medium";
    return "low";
  };

  const PRIORITY_LABEL = { critical: "🔴 <7d", high: "🟠 <3w", medium: "🟡 <6w", low: "🟢 ok" };

  const baseFiltered = cardFilter === FILTER_OUT      ? outOfStock
                    : cardFilter === FILTER_BELOW    ? needsReorder
                    : cardFilter === FILTER_HEALTHY  ? healthy
                    : cardFilter === FILTER_VALUATION ? searchCatFiltered
                    : needsReorder;

  const PRIORITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };
  const filtered = [...baseFiltered].sort((a, b) => {
    const dir = sortDir === "asc" ? 1 : -1;
    if (sortBy === "sold30") {
      return dir * ((salesStats[a.id]?.qty30 || 0) - (salesStats[b.id]?.qty30 || 0));
    }
    if (sortBy === "sold90") {
      return dir * ((salesStats[a.id]?.qty90 || 0) - (salesStats[b.id]?.qty90 || 0));
    }
    if (sortBy === "days_left") {
      const rateA = (salesStats[a.id]?.qty30 || 0) / 30;
      const rateB = (salesStats[b.id]?.qty30 || 0) / 30;
      const dA = rateA > 0 ? (a.stock_quantity || 0) / rateA : 9999;
      const dB = rateB > 0 ? (b.stock_quantity || 0) / rateB : 9999;
      return dir * (dA - dB);
    }
    if (sortBy === "daysLeft") { // legacy dropdown value
      const rateA = (salesStats[a.id]?.qty30 || 0) / 30;
      const rateB = (salesStats[b.id]?.qty30 || 0) / 30;
      const dA = rateA > 0 ? (a.stock_quantity || 0) / rateA : 9999;
      const dB = rateB > 0 ? (b.stock_quantity || 0) / rateB : 9999;
      return dA - dB;
    }
    if (sortBy === "priority") {
      const pA = getPriority(a) ?? "zzz";
      const pB = getPriority(b) ?? "zzz";
      const pa = PRIORITY_ORDER[pA] ?? 9;
      const pb = PRIORITY_ORDER[pB] ?? 9;
      return pa !== pb ? pa - pb : (b.stock_quantity || 0) - (a.stock_quantity || 0);
    }
    if (sortBy === "stock") return dir * ((a.stock_quantity || 0) - (b.stock_quantity || 0));
    if (sortBy === "reorder_at") return dir * ((a.reorder_at || 0) - (b.reorder_at || 0));
    if (sortBy === "target") return dir * ((a.desired_stock_level || 0) - (b.desired_stock_level || 0));
    if (sortBy === "order_qty") {
      const dA = Math.max(0, (a.desired_stock_level || a.reorder_at || 1) - (a.stock_quantity || 0));
      const dB = Math.max(0, (b.desired_stock_level || b.reorder_at || 1) - (b.stock_quantity || 0));
      return dir * (dA - dB);
    }
    if (sortBy === "cost_val") return dir * (((a.stock_quantity || 0) * (a.cost_price || 0)) - ((b.stock_quantity || 0) * (b.cost_price || 0)));
    if (sortBy === "supplier") return dir * (getEffectiveSupplier(a) || "").localeCompare(getEffectiveSupplier(b) || "");
    return (a.name || "").localeCompare(b.name || "");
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

  const selectedProducts = filtered.filter(p => selected.has(p.id));
  const vendorGroups = selectedProducts.reduce((groups, p) => {
    const key = getEffectiveSupplier(p) || "No Supplier";
    if (!groups[key]) groups[key] = [];
    groups[key].push(p);
    return groups;
  }, {});

  const createOrderLine = (order, p) => {
    const preferred = getPreferredSupplier(p);
    const costPrice = preferred?.cost_price || p.cost_price || 0;
    const partCode = preferred?.part_code || "";
    const description = [partCode ? `Part: ${partCode}` : "", p.sku ? `SKU: ${p.sku}` : ""].filter(Boolean).join(" · ") || "";
    return base44.entities.PartsOrderLine.create({
      order_id: order.id,
      product_name: p.name,
      description,
      cost_price: costPrice,
      sell_price: p.sell_price || 0,
      margin_percent: p.margin_percent || 0,
      quantity: Math.max(1, (p.desired_stock_level || p.reorder_at || 1) - (p.stock_quantity || 0)),
      photo_url: p.photo_url || "",
      product_id: p.id,
      received: false,
      invoiced: false,
    });
  };

  const createOrderForVendorItems = async (vendor, items) => {
    const res = await base44.functions.invoke("getNextPartsOrderNumber", {});
    const order = await base44.entities.PartsOrder.create({
      order_number: res.data.order_number,
      supplier: vendor === "No Supplier" ? "" : vendor,
      status: "draft",
      notes: `Re-order for ${items.length} product(s) below reorder threshold`,
    });
    for (const p of items) {
      await createOrderLine(order, p);
    }
  };

  const createPartsOrderForVendor = async (vendor, items) => {
    setCreatingOrder(true);
    try { await createOrderForVendorItems(vendor, items); }
    finally { setCreatingOrder(false); }
    navigate("/parts-orders");
  };

  // Refresh supplier prices by scraping each supplier's URL for products in current view
  const refreshSupplierPrices = async () => {
    setRefreshingPrices(true);
    setPriceRefreshResult(null);
    let updated = 0, skipped = 0, errors = 0;

    // Collect all products with at least one supplier URL
    const toRefresh = tracked.filter(p =>
      (p.suppliers || []).some(s => s.url)
    );

    for (const p of toRefresh) {
      const updatedSuppliers = [...(p.suppliers || [])];
      let changed = false;

      for (let i = 0; i < updatedSuppliers.length; i++) {
        const s = updatedSuppliers[i];
        if (!s.url) continue;
        try {
          const res = await base44.functions.invoke("scrapeProductUrl", { url: s.url });
          const price = res.data?.data?.cost_price;
          if (price && price > 0) {
            updatedSuppliers[i] = { ...s, cost_price: price };
            changed = true;
          } else {
            skipped++;
          }
        } catch {
          errors++;
        }
      }

      if (changed) {
        // Also sync top-level cost_price to preferred supplier's price
        const preferred = updatedSuppliers.find(s => s.is_preferred) || updatedSuppliers[0];
        await base44.entities.Product.update(p.id, {
          suppliers: updatedSuppliers,
          cost_price: preferred?.cost_price || p.cost_price,
        });
        updated++;
      }
    }

    setPriceRefreshResult({ updated, skipped, errors, total: toRefresh.length });
    setRefreshingPrices(false);
    // Reload products to reflect new prices
    const prods = await base44.entities.Product.list(undefined, 5000);
    setProducts(prods);
  };

  const createAllOrders = async () => {
    if (!selectedProducts.length) return;
    setCreatingOrder(true);
    try {
      for (const [vendor, items] of Object.entries(vendorGroups)) {
        await createOrderForVendorItems(vendor, items);
      }
    } finally { setCreatingOrder(false); }
    navigate("/parts-orders");
  };

  const getSeverity = (p) => {
    const qty = p.stock_quantity || 0;
    if (qty <= 0) return "critical";
    if (qty <= (p.reorder_at || 0) * 0.5) return "high";
    return "low";
  };

  const SEVERITY_STYLES = {
    critical: "border-l-4 border-l-red-400 bg-red-50/60 dark:bg-red-900/10",
    high:     "border-l-4 border-l-orange-400 bg-orange-50/60 dark:bg-orange-900/10",
    low:      "border-l-4 border-l-amber-300 bg-amber-50/40 dark:bg-amber-900/10",
    ok:       "border-l-4 border-l-green-300 bg-green-50/40 dark:bg-green-900/10",
  };

  const cardClass = (id) =>
    `cursor-pointer rounded-lg px-3 py-2.5 border-2 transition-all select-none ${
      cardFilter === id ? "ring-2 ring-offset-1 scale-[1.02] shadow-md" : "hover:scale-[1.01] hover:shadow-sm"
    }`;

  const hasOrders = selected.size > 0;

  return (
    <div className="flex flex-col h-full overflow-hidden px-4 py-3 gap-3">

      {/* Summary Cards — compact single row */}
      {!loading && (
        <div className="flex-shrink-0 grid grid-cols-5 gap-2">
          <div className={`${cardClass(FILTER_OUT)} bg-red-50 dark:bg-red-900/10 border-red-200 ${cardFilter === FILTER_OUT ? "ring-red-400" : ""}`}
            onClick={() => setCardFilter(cardFilter === FILTER_OUT ? FILTER_ALL : FILTER_OUT)}>
            <div className="flex items-center gap-1.5 mb-0.5">
              <XCircle className="h-3.5 w-3.5 text-red-500" />
              <p className="text-xs text-red-600 font-medium">Out of Stock</p>
            </div>
            <p className="text-xl font-bold text-red-700">{outOfStock.length}</p>
            <p className="text-[10px] text-red-500">items at zero</p>
          </div>

          <div className={`${cardClass(FILTER_BELOW)} bg-orange-50 dark:bg-orange-900/10 border-orange-200 ${cardFilter === FILTER_BELOW ? "ring-orange-400" : ""}`}
            onClick={() => setCardFilter(cardFilter === FILTER_BELOW ? FILTER_ALL : FILTER_BELOW)}>
            <div className="flex items-center gap-1.5 mb-0.5">
              <TrendingDown className="h-3.5 w-3.5 text-orange-500" />
              <p className="text-xs text-orange-600 font-medium">Needs Reorder</p>
            </div>
            <p className="text-xl font-bold text-orange-700">{needsReorder.length}</p>
            <p className="text-[10px] text-orange-500">at/below threshold</p>
          </div>

          <div className={`${cardClass(FILTER_HEALTHY)} bg-green-50 dark:bg-green-900/10 border-green-200 ${cardFilter === FILTER_HEALTHY ? "ring-green-400" : ""}`}
            onClick={() => setCardFilter(cardFilter === FILTER_HEALTHY ? FILTER_ALL : FILTER_HEALTHY)}>
            <div className="flex items-center gap-1.5 mb-0.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
              <p className="text-xs text-green-600 font-medium">In Stock</p>
            </div>
            <p className="text-xl font-bold text-green-700">{healthy.length}</p>
            <p className="text-[10px] text-green-500">healthy levels</p>
          </div>

          <div className={`${cardClass(FILTER_VALUATION)} bg-blue-50 dark:bg-blue-900/10 border-blue-200 ${cardFilter === FILTER_VALUATION ? "ring-blue-400" : ""}`}
            onClick={() => setCardFilter(cardFilter === FILTER_VALUATION ? FILTER_ALL : FILTER_VALUATION)}>
            <div className="flex items-center gap-1.5 mb-0.5">
              <PoundSterling className="h-3.5 w-3.5 text-blue-500" />
              <p className="text-xs text-blue-600 font-medium">Cost Value</p>
            </div>
            <p className="text-sm font-bold text-blue-700">£{totalValuation.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            <p className="text-[10px] text-blue-500">holding at cost</p>
          </div>

          <div className="rounded-lg px-3 py-2.5 border-2 bg-violet-50 dark:bg-violet-900/10 border-violet-200">
            <div className="flex items-center gap-1.5 mb-0.5">
              <PoundSterling className="h-3.5 w-3.5 text-violet-500" />
              <p className="text-xs text-violet-600 font-medium">Sell Value</p>
            </div>
            <p className="text-sm font-bold text-violet-700">£{totalSellValue.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            <p className="text-[10px] text-violet-500">holding at sell price</p>
          </div>
        </div>
      )}

      {/* Filters row */}
      <div className="flex-shrink-0 flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search products..." className="pl-9 h-8 text-sm" />
        </div>
        <select value={catFilter} onChange={e => setCatFilter(e.target.value)}
          className="bg-background border border-input text-foreground text-sm rounded-lg px-3 h-8">
          <option value="All">All Categories</option>
          {l1Cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={supplierFilter} onChange={e => setSupplierFilter(e.target.value)}
          className="bg-background border border-input text-foreground text-sm rounded-lg px-3 h-8">
          <option value="All">All Suppliers</option>
          {allSuppliers.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        {cardFilter !== FILTER_ALL && (
          <button className="text-xs text-primary hover:underline whitespace-nowrap" onClick={() => setCardFilter(FILTER_ALL)}>
            Clear card filter
          </button>
        )}
        <select value={sortBy} onChange={e => setSortBy(e.target.value)}
          className="bg-background border border-input text-foreground text-sm rounded-lg px-3 h-8">
          <option value="priority">Sort: Buy Priority</option>
          <option value="sold30">Sort: Top Sellers (30d)</option>
          <option value="daysLeft">Sort: Days Left (urgent first)</option>
          <option value="name">Sort: Name</option>
        </select>
        <Button variant="outline" size="sm" onClick={load} className="gap-1.5 h-8 ml-auto">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
        <StockColumnConfig columns={columns} onChange={setColumns} />
        <Button variant="outline" size="sm" onClick={refreshSupplierPrices} disabled={refreshingPrices}
          className="gap-1.5 h-8 border-amber-400 text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-900/20 whitespace-nowrap"
          title="Scrape supplier URLs to update cost prices">
          {refreshingPrices ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {refreshingPrices ? "Refreshing prices..." : "Refresh Supplier Prices"}
        </Button>
      </div>
      {priceRefreshResult && (
        <div className={`flex-shrink-0 flex items-center gap-3 px-3 py-2 rounded-lg text-xs border ${priceRefreshResult.errors > 0 ? "bg-red-50 border-red-200 text-red-700" : "bg-green-50 border-green-200 text-green-700"}`}>
          <span className="font-medium">Price refresh complete:</span>
          <span>{priceRefreshResult.updated} product{priceRefreshResult.updated !== 1 ? "s" : ""} updated</span>
          {priceRefreshResult.skipped > 0 && <span className="text-muted-foreground">· {priceRefreshResult.skipped} no price found</span>}
          {priceRefreshResult.errors > 0 && <span className="text-red-600">· {priceRefreshResult.errors} error{priceRefreshResult.errors !== 1 ? "s" : ""}</span>}
          {priceRefreshResult.total === 0 && <span className="text-muted-foreground">— No products have supplier URLs set. Add URLs in the Suppliers section of each product.</span>}
          <button onClick={() => setPriceRefreshResult(null)} className="ml-auto text-muted-foreground hover:text-foreground">✕</button>
        </div>
      )}

      {/* Main content: split pane when orders selected, full-width list otherwise */}
      <div className="flex-1 overflow-hidden flex gap-3 min-h-0">

        {/* Product list */}
        <div className="flex-1 overflow-y-auto min-w-0">
          {loading ? (
            <div className="flex items-center gap-2 text-muted-foreground py-12 justify-center">
              <Loader2 className="h-5 w-5 animate-spin" /> Loading stock levels...
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <CheckCircle2 className="h-10 w-10 mx-auto mb-3 text-green-400" />
              <p className="font-semibold text-sm">
                {cardFilter === FILTER_HEALTHY ? "No healthy stock items match your filters." :
                 cardFilter === FILTER_VALUATION ? "No stocked products found." :
                 "All stock levels are healthy!"}
              </p>
            </div>
          ) : (
            <div className="bg-card border border-border rounded-xl overflow-hidden">
              {/* Table header */}
              {(() => {
                const visCols = columns.filter(c => !c.hidden);
                const costTotal = filtered.reduce((s, p) => s + (p.stock_quantity || 0) * (p.cost_price || 0), 0);
                return (
                  <>
                    <div className="flex items-center gap-2 px-3 py-2 bg-muted/50 border-b border-border text-xs text-muted-foreground font-medium sticky top-0 z-10">
                      <input type="checkbox" checked={selected.size === filtered.length && filtered.length > 0}
                        onChange={toggleAll} className="rounded" />
                      <span className="flex-1">Product ({filtered.length})</span>
                      {visCols.map(col => {
                        const isSorted = sortBy === col.id;
                        const SortIcon = isSorted ? (sortDir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
                        if (col.id === "cost_val") return (
                          <button key={col.id} onClick={() => handleColSort(col.id)}
                            className={`${col.width} text-right flex items-center justify-end gap-0.5 hover:text-foreground transition-colors ${isSorted ? "text-primary" : ""}`}>
                            <span>Cost: <span className="text-foreground">£{costTotal.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</span></span>
                            <SortIcon className="h-3 w-3 flex-shrink-0" />
                          </button>
                        );
                        const tooltips = { sold30: "Units sold in last 30 days", sold90: "Units sold in last 90 days", days_left: "Est. days of stock left", priority: "Buy priority based on sales velocity vs stock" };
                        return (
                          <button key={col.id} onClick={() => handleColSort(col.id)} title={tooltips[col.id]}
                            className={`${col.width} flex items-center justify-center gap-0.5 hover:text-foreground transition-colors ${isSorted ? "text-primary" : ""}`}>
                            <span>{col.label}</span>
                            <SortIcon className="h-3 w-3 flex-shrink-0" />
                          </button>
                        );
                      })}
                      <span className="w-6"></span>
                    </div>

                    {filtered.map(p => {
                      const severity = getSeverity(p);
                      const styleKey = (p.stock_quantity || 0) > (p.reorder_at || 0) ? "ok" : severity;
                      const deficit = Math.max(0, (p.desired_stock_level || p.reorder_at || 1) - (p.stock_quantity || 0));
                      const isSelected = selected.has(p.id);
                      const stat = salesStats[p.id];
                      const qty30 = stat?.qty30 || 0;
                      const qty90 = stat?.qty90 || 0;
                      const dailyRate = qty30 / 30;
                      const daysLeft = dailyRate > 0 ? Math.round((p.stock_quantity || 0) / dailyRate) : null;
                      const priority = getPriority(p);
                      const preferred = getPreferredSupplier(p);

                      const renderCell = (col) => {
                        switch (col.id) {
                          case "supplier": return (
                            <span key={col.id} className={`${col.width} text-[10px] text-center text-muted-foreground truncate`} title={p.suppliers?.length > 1 ? `${p.suppliers.length} suppliers` : undefined}>
                              {getEffectiveSupplier(p) || "—"}
                              {p.suppliers?.length > 1 && <span className="text-muted-foreground/60"> +{p.suppliers.length - 1}</span>}
                            </span>
                          );
                          case "stock": return (
                            <span key={col.id} className={`${col.width} text-center text-sm font-bold ${(p.stock_quantity || 0) <= 0 ? "text-red-600" : (p.stock_quantity || 0) <= (p.reorder_at || 0) ? "text-orange-500" : "text-green-600"}`}>
                              {p.stock_quantity || 0}
                            </span>
                          );
                          case "reorder_at": return (
                            <span key={col.id} className={`${col.width} text-center text-sm text-muted-foreground`}>{typeof p.reorder_at === "number" ? p.reorder_at : "—"}</span>
                          );
                          case "target": return (
                            <span key={col.id} className={`${col.width} text-center text-sm text-blue-600`}>{p.desired_stock_level || "—"}</span>
                          );
                          case "order_qty": return (
                            <span key={col.id} className={`${col.width} text-center text-sm font-bold ${deficit > 0 ? "text-green-600" : "text-muted-foreground"}`}>{deficit > 0 ? deficit : "—"}</span>
                          );
                          case "sold30": return (
                            <span key={col.id} className={`${col.width} text-center text-xs font-semibold ${qty30 > 0 ? "text-foreground" : "text-muted-foreground"}`}>
                              {loadingStats ? "…" : qty30 > 0 ? qty30 : "—"}
                            </span>
                          );
                          case "sold90": return (
                            <span key={col.id} className={`${col.width} text-center text-xs ${qty90 > 0 ? "text-muted-foreground" : "text-muted-foreground/50"}`}>
                              {loadingStats ? "…" : qty90 > 0 ? qty90 : "—"}
                            </span>
                          );
                          case "days_left": return (
                            <span key={col.id} className={`${col.width} text-center text-xs font-medium ${daysLeft !== null && daysLeft <= 7 ? "text-red-600" : daysLeft !== null && daysLeft <= 21 ? "text-orange-500" : "text-muted-foreground"}`}>
                              {loadingStats ? "…" : daysLeft !== null ? `${daysLeft}d` : "—"}
                            </span>
                          );
                          case "priority": return (
                            <span key={col.id} className={`${col.width} text-center text-xs`}>
                              {loadingStats ? "…" : priority ? PRIORITY_LABEL[priority] : "—"}
                            </span>
                          );
                          case "cost_val": return (
                            <span key={col.id} className={`${col.width} text-right text-xs text-muted-foreground`}>
                              £{((p.stock_quantity || 0) * (p.cost_price || 0)).toFixed(2)}
                            </span>
                          );
                          default: return null;
                        }
                      };

                      return (
                        <div key={p.id}
                          className={`flex items-center gap-2 px-3 py-1.5 border-b border-border/50 last:border-0 transition-colors ${SEVERITY_STYLES[styleKey]} ${isSelected ? "bg-blue-50/80 dark:bg-blue-900/20" : ""}`}>
                          <input type="checkbox" checked={isSelected} onChange={() => toggleSelect(p.id)} className="rounded flex-shrink-0" />
                          {p.photo_url ? (
                            <img src={p.photo_url} alt="" className="h-7 w-7 object-cover rounded flex-shrink-0"
                              onError={e => e.target.style.display = "none"} />
                          ) : (
                            <div className="h-7 w-7 bg-muted rounded flex items-center justify-center flex-shrink-0">
                              <Package className="h-3.5 w-3.5 text-muted-foreground/40" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0"
                            onDoubleClick={() => navigate(`/products/${p.id}`)}
                            title="Double-click to open product"
                            style={{ cursor: "pointer" }}>
                            <div className="flex items-center gap-1.5">
                              <p className="text-xs font-semibold truncate">{p.name}</p>
                              {p.sku && <span className="text-[10px] text-muted-foreground font-mono flex-shrink-0">{p.sku}</span>}
                              {(p.stock_quantity || 0) <= 0 && (
                                <span className="text-[9px] font-bold bg-red-500 text-white px-1 py-0.5 rounded flex-shrink-0">OUT</span>
                              )}
                            </div>
                            <p className="text-[10px] text-muted-foreground truncate">{getCatName(p.category_id)}</p>
                          </div>
                          {visCols.map(col => renderCell(col))}
                          <button onClick={() => navigate(`/products/${p.id}`)}
                            className="w-6 text-primary hover:text-primary/70 flex-shrink-0">
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {/* Order panel — right side, only when items selected */}
        {hasOrders && (
          <div className="w-80 flex-shrink-0 flex flex-col gap-2 overflow-y-auto">
            <div className="border border-blue-200 bg-blue-50 dark:bg-blue-900/10 dark:border-blue-700/40 rounded-xl p-3">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold text-blue-800 dark:text-blue-300">
                  {selected.size} item{selected.size !== 1 ? "s" : ""} selected
                </p>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" className="h-7 text-xs px-2" onClick={() => setSelected(new Set())}>Clear</Button>
                  <Button size="sm" className="h-7 text-xs gap-1 bg-blue-600 hover:bg-blue-700 px-2" onClick={createAllOrders} disabled={creatingOrder}>
                    {creatingOrder ? <Loader2 className="h-3 w-3 animate-spin" /> : <ShoppingCart className="h-3 w-3" />}
                    {creatingOrder ? "Creating..." : `Create ${Object.keys(vendorGroups).length} Order${Object.keys(vendorGroups).length !== 1 ? "s" : ""}`}
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                {Object.entries(vendorGroups).map(([vendor, items]) => {
                  const isOpen = expandedVendors[vendor] !== false;
                  const orderTotal = items.reduce((sum, p) => {
                    const qty = Math.max(1, (p.desired_stock_level || p.reorder_at || 1) - (p.stock_quantity || 0));
                    const preferred = getPreferredSupplier(p);
                    return sum + qty * (preferred?.cost_price || p.cost_price || 0);
                  }, 0);
                  return (
                    <div key={vendor} className="bg-white dark:bg-card border border-blue-100 dark:border-border rounded-lg overflow-hidden">
                      <button
                        className="w-full flex items-center justify-between px-2.5 py-2 hover:bg-muted/30 transition-colors"
                        onClick={() => setExpandedVendors(prev => ({ ...prev, [vendor]: !isOpen }))}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />}
                          <span className="font-semibold text-xs truncate">{vendor}</span>
                          <span className="text-[10px] text-muted-foreground bg-muted rounded-full px-1.5 flex-shrink-0">{items.length}</span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <span className="text-[10px] text-muted-foreground">£{orderTotal.toFixed(2)}</span>
                          <Button size="sm" variant="outline" className="h-5 text-[10px] px-1.5 gap-0.5" onClick={e => { e.stopPropagation(); createPartsOrderForVendor(vendor, items); }} disabled={creatingOrder}>
                            <ShoppingCart className="h-2.5 w-2.5" /> Order
                          </Button>
                        </div>
                      </button>
                      {isOpen && (
                        <div className="px-2.5 pb-2 space-y-1 border-t border-blue-50 dark:border-border pt-1.5">
                          {items.map(p => {
                            const qty = Math.max(1, (p.desired_stock_level || p.reorder_at || 1) - (p.stock_quantity || 0));
                            const preferred = (p.suppliers || []).find(s => s.is_preferred) || (p.suppliers || [])[0];
                            const partCode = preferred?.part_code || p.sku || "";
                            return (
                              <div key={p.id} className="flex items-start gap-1.5 text-[10px] text-muted-foreground py-0.5">
                                <div className="flex-1 min-w-0">
                                  <span className="font-medium text-foreground truncate block">{p.name}</span>
                                  {partCode && <span className="font-mono text-[9px] text-muted-foreground">{partCode}</span>}
                                </div>
                                <span className="flex-shrink-0">x{qty}</span>
                                <span className="flex-shrink-0 font-semibold text-foreground">£{(qty * (preferred?.cost_price || p.cost_price || 0)).toFixed(2)}</span>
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
          </div>
        )}
      </div>
    </div>
  );
}
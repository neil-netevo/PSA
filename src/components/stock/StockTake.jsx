import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ClipboardList, Package, Search, CheckCircle2, Loader2, AlertTriangle, Download, RefreshCw, ExternalLink } from "lucide-react";
import ResizableTh from "@/components/shared/ResizableTh";
import StockTakeColumnConfig, { loadColumns, saveColumns } from "./StockTakeColumnConfig";

export default function StockTake() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [catFilter, setCatFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [counts, setCounts] = useState({}); // { productId: string (input value) }
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(new Set());
  const [committed, setCommitted] = useState(false);
  const [showDiffsOnly, setShowDiffsOnly] = useState(false);
  const [sessionStarted, setSessionStarted] = useState(false);
  const inputRefs = useRef({});
  const [columns, setColumns] = useState(loadColumns);

  const updateColumnWidth = (id, width) => {
    const next = columns.map(c => c.id === id ? { ...c, width } : c);
    setColumns(next);
    saveColumns(next);
  };

  const openProduct = (p) => {
    // Open in a new tab so the stock take list (scroll position + counts) is preserved
    window.open(`/products/${p.id}`, "_blank", "noopener,noreferrer");
  };

  const load = async () => {
    setLoading(true);
    const [prods, cats] = await Promise.all([
      base44.entities.Product.list(undefined, 5000),
      base44.entities.ProductCategory.list(),
    ]);
    setProducts(prods.filter(p => !p.disabled && p.maintain_stock !== false));
    setCategories(cats);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const getCatName = (id) => categories.find(c => c.id === id)?.name || "—";
  const l1Cats = categories.filter(c => !c.parent_id);

  // Build category options including children
  const getCatDescendants = (catId) => {
    const result = [catId];
    const queue = [catId];
    while (queue.length) {
      const cur = queue.shift();
      categories.filter(c => c.parent_id === cur).forEach(c => { result.push(c.id); queue.push(c.id); });
    }
    return result;
  };

  const filtered = products
    .filter(p => catFilter === "All" || getCatDescendants(catFilter).includes(p.category_id))
    .filter(p => {
      const q = search.toLowerCase();
      return !q || (p.name || "").toLowerCase().includes(q) || (p.sku || "").toLowerCase().includes(q);
    })
    .filter(p => !showDiffsOnly || (counts[p.id] !== undefined && counts[p.id] !== "" && Number(counts[p.id]) !== (p.stock_quantity || 0)));

  const setCount = (id, val) => {
    setCounts(prev => ({ ...prev, [id]: val }));
    setSaved(prev => { const n = new Set(prev); n.delete(id); return n; });
  };

  // Count statistics
  const entered = Object.entries(counts).filter(([id, v]) => v !== "" && v !== undefined && products.find(p => p.id === id)).length;
  const diffs = products.filter(p => counts[p.id] !== undefined && counts[p.id] !== "" && Number(counts[p.id]) !== (p.stock_quantity || 0));
  const totalVariance = diffs.reduce((sum, p) => sum + (Number(counts[p.id]) - (p.stock_quantity || 0)), 0);

  const commitStockTake = async () => {
    const toUpdate = products.filter(p => counts[p.id] !== undefined && counts[p.id] !== "");
    if (!toUpdate.length) return;
    if (!confirm(`Commit stock take? This will update ${toUpdate.length} product(s) with the counted quantities.`)) return;
    setSaving(true);
    await Promise.all(toUpdate.map(p =>
      base44.entities.Product.update(p.id, { stock_quantity: Number(counts[p.id]) })
    ));
    setSaving(false);
    setCommitted(true);
    load();
  };

  const exportCSV = () => {
    const rows = filtered.map(p => {
      const counted = counts[p.id] !== undefined && counts[p.id] !== "" ? Number(counts[p.id]) : "";
      const diff = counted !== "" ? counted - (p.stock_quantity || 0) : "";
      return [p.name, p.sku || "", getCatName(p.category_id), p.stock_quantity || 0, counted, diff].join(",");
    });
    const header = "Product,SKU,Category,System Stock,Counted,Variance";
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `stock-take-${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
  };

  const handleKeyDown = (e, idx) => {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      const nextId = filtered[idx + 1]?.id;
      if (nextId && inputRefs.current[nextId]) inputRefs.current[nextId].focus();
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      const prevId = filtered[idx - 1]?.id;
      if (prevId && inputRefs.current[prevId]) inputRefs.current[prevId].focus();
    }
  };

  if (!sessionStarted) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-6 px-6">
        <div className="text-center max-w-md">
          <ClipboardList className="h-14 w-14 text-primary mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-2">Start a Stock Take</h2>
          <p className="text-muted-foreground text-sm mb-6">
            Count your physical stock and enter quantities below. You can filter by category to do a partial stock take. Differences will be highlighted before you commit.
          </p>
          <div className="grid grid-cols-2 gap-4 text-left mb-6 bg-muted/50 border border-border rounded-xl p-4">
            <div>
              <p className="text-xs text-muted-foreground">Total Products (with stock)</p>
              <p className="text-2xl font-bold">{products.length}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Categories</p>
              <p className="text-2xl font-bold">{l1Cats.length}</p>
            </div>
          </div>
          <div className="space-y-3 mb-6">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Filter by Category (optional)</label>
              <select value={catFilter} onChange={e => setCatFilter(e.target.value)}
                className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
                <option value="All">All Products</option>
                {l1Cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <Button className="w-full gap-2 bg-primary" onClick={() => setSessionStarted(true)} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardList className="h-4 w-4" />}
            {loading ? "Loading..." : `Start Stock Take${catFilter !== "All" ? ` (${getCatName(catFilter)})` : ""}`}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden px-6 py-4">
      {/* Header */}
      <div className="flex-shrink-0 space-y-3 mb-4">
        {committed && (
          <div className="bg-green-50 dark:bg-green-900/20 border border-green-300 dark:border-green-700/50 rounded-xl px-4 py-3 flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-green-600 flex-shrink-0" />
            <p className="text-sm text-green-800 dark:text-green-300 font-medium">Stock take committed successfully! Quantities have been updated.</p>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-4 gap-3">
          <div className="bg-muted/50 border border-border rounded-xl px-4 py-3">
            <p className="text-xs text-muted-foreground">Products</p>
            <p className="text-xl font-bold">{filtered.length}</p>
          </div>
          <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-700/40 rounded-xl px-4 py-3">
            <p className="text-xs text-blue-600">Counted</p>
            <p className="text-xl font-bold text-blue-700">{entered}</p>
          </div>
          <div className={`border rounded-xl px-4 py-3 ${diffs.length > 0 ? "bg-amber-50 dark:bg-amber-900/10 border-amber-300 dark:border-amber-700/40" : "bg-muted/50 border-border"}`}>
            <p className={`text-xs ${diffs.length > 0 ? "text-amber-600" : "text-muted-foreground"}`}>Discrepancies</p>
            <p className={`text-xl font-bold ${diffs.length > 0 ? "text-amber-700" : "text-foreground"}`}>{diffs.length}</p>
          </div>
          <div className={`border rounded-xl px-4 py-3 ${totalVariance < 0 ? "bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-700/40" : totalVariance > 0 ? "bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-700/40" : "bg-muted/50 border-border"}`}>
            <p className="text-xs text-muted-foreground">Net Variance</p>
            <p className={`text-xl font-bold ${totalVariance < 0 ? "text-red-600" : totalVariance > 0 ? "text-green-600" : "text-foreground"}`}>
              {totalVariance >= 0 ? "+" : ""}{totalVariance}
            </p>
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search..." className="pl-9" />
          </div>
          <select value={catFilter} onChange={e => setCatFilter(e.target.value)}
            className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
            <option value="All">All Categories</option>
            {l1Cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none whitespace-nowrap">
            <input type="checkbox" checked={showDiffsOnly} onChange={e => setShowDiffsOnly(e.target.checked)} className="rounded" />
            Discrepancies only
          </label>
          <StockTakeColumnConfig columns={columns} onChange={setColumns} />
          <Button variant="outline" size="sm" className="gap-1.5" onClick={exportCSV}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { setCounts({}); setSaved(new Set()); setCommitted(false); }}>
            <RefreshCw className="h-3.5 w-3.5" /> Reset Counts
          </Button>
          <Button size="sm" className="gap-1.5 bg-green-600 hover:bg-green-700"
            onClick={commitStockTake} disabled={saving || entered === 0}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            {saving ? "Committing..." : `Commit Stock Take${entered > 0 ? ` (${entered})` : ""}`}
          </Button>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm table-fixed">
            <colgroup>
              {columns.filter(c => !c.hidden).map(c => (
                <col key={c.id} style={{ width: c.width }} />
              ))}
            </colgroup>
            <thead className="bg-muted sticky top-0 z-10">
              <tr className="border-b border-border">
                {columns.filter(c => !c.hidden).map(c => {
                  const isCounted = c.id === "counted";
                  const align = ["system_qty", "counted", "variance"].includes(c.id) ? "text-center" : "text-left";
                  return (
                    <ResizableTh
                      key={c.id}
                      width={c.width}
                      onWidthChange={w => updateColumnWidth(c.id, w)}
                      className={`${align} font-semibold text-xs ${isCounted ? "text-blue-600" : "text-muted-foreground"}`}
                    >
                      {c.label}
                    </ResizableTh>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr><td colSpan={columns.filter(c => !c.hidden).length} className="text-center py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin mx-auto" /></td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={columns.filter(c => !c.hidden).length} className="text-center py-12 text-muted-foreground">No products match your filters</td></tr>
              ) : filtered.map((p, idx) => {
                const systemQty = p.stock_quantity || 0;
                const counted = counts[p.id];
                const hasCounted = counted !== undefined && counted !== "";
                const countedNum = hasCounted ? Number(counted) : null;
                const variance = hasCounted ? countedNum - systemQty : null;
                const hasDiscrepancy = variance !== null && variance !== 0;

                return (
                  <tr key={p.id} className={`hover:bg-muted/30 transition-colors ${hasDiscrepancy ? "bg-amber-50/50 dark:bg-amber-900/10" : ""}`}>
                    {columns.filter(c => !c.hidden).map(c => {
                      const cellBase = "px-3 py-2.5 overflow-hidden";
                      switch (c.id) {
                        case "product":
                          return (
                            <td key={c.id} className={`${cellBase}`}>
                              <div className="flex items-center gap-2 min-w-0">
                                {p.photo_url ? (
                                  <img src={p.photo_url} alt="" className="h-8 w-8 object-cover rounded border border-border flex-shrink-0 bg-white"
                                    onError={e => e.target.style.display = "none"} />
                                ) : (
                                  <div className="h-8 w-8 bg-muted rounded border border-border flex items-center justify-center flex-shrink-0">
                                    <Package className="h-4 w-4 text-muted-foreground/40" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1 cursor-pointer" onDoubleClick={() => openProduct(p)} title="Double-click to open product in a new tab">
                                  <div className="flex items-center gap-1">
                                    <span className="font-medium truncate">{p.name}</span>
                                    <ExternalLink className="h-3 w-3 text-muted-foreground/50 flex-shrink-0" />
                                  </div>
                                  {p.short_description ? (
                                    <div className="text-xs text-muted-foreground truncate">{p.short_description}</div>
                                  ) : p.description ? (
                                    <div className="text-xs text-muted-foreground truncate" dangerouslySetInnerHTML={{ __html: p.description }} />
                                  ) : null}
                                </div>
                              </div>
                            </td>
                          );
                        case "sku":
                          return <td key={c.id} className={`${cellBase} text-xs text-muted-foreground font-mono truncate`}>{p.sku || "—"}</td>;
                        case "category":
                          return <td key={c.id} className={`${cellBase} text-xs text-muted-foreground truncate`}>{getCatName(p.category_id)}</td>;
                        case "location":
                          return <td key={c.id} className={`${cellBase} text-xs text-muted-foreground truncate`}>{p.location || "—"}</td>;
                        case "system_qty":
                          return <td key={c.id} className={`${cellBase} text-center font-semibold text-muted-foreground`}>{systemQty}</td>;
                        case "counted":
                          return (
                            <td key={c.id} className={cellBase}>
                              <Input
                                ref={el => { if (el) inputRefs.current[p.id] = el; }}
                                type="number"
                                min={0}
                                value={counted ?? ""}
                                onChange={e => setCount(p.id, e.target.value)}
                                onKeyDown={e => handleKeyDown(e, idx)}
                                placeholder="Enter count"
                                className={`h-8 text-center text-sm font-semibold ${hasDiscrepancy ? "border-amber-400 focus-visible:ring-amber-400" : hasCounted ? "border-green-400 focus-visible:ring-green-400" : ""}`}
                              />
                            </td>
                          );
                        case "variance":
                          return (
                            <td key={c.id} className={`${cellBase} text-center`}>
                              {variance !== null ? (
                                <span className={`font-bold text-sm ${variance < 0 ? "text-red-600" : variance > 0 ? "text-green-600" : "text-muted-foreground"}`}>
                                  {variance > 0 ? "+" : ""}{variance}
                                  {hasDiscrepancy && (
                                    <AlertTriangle className="inline h-3.5 w-3.5 ml-1 text-amber-500" />
                                  )}
                                </span>
                              ) : (
                                <span className="text-muted-foreground text-xs">—</span>
                              )}
                            </td>
                          );
                        default:
                          return null;
                      }
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
import { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { useRowHeight } from "@/hooks/useRowHeight";
import { Plus, Search, Upload, Download, Package, ChevronUp, ChevronDown, Trash2, ToggleLeft, RefreshCw, Tag } from "lucide-react";
import TargetFTPImportModal from "@/components/products/TargetFTPImportModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ProductFormModal from "@/components/products/ProductFormModal";
import BulkCategoryModal from "@/components/products/BulkCategoryModal";
import { useColumnConfig } from "@/hooks/useColumnConfig";
import ColumnCustomizer from "@/components/shared/ColumnCustomizer";
import ResizableTh from "@/components/shared/ResizableTh";
import { useAuth } from "@/lib/AuthContext";
import { useListViews } from "@/hooks/useListViews";
import ListViewManager from "@/components/shared/ListViewManager";

const DEFAULT_PRODUCT_COLUMNS = [
  { key: "photo", label: "Photo", width: 56 },
  { key: "name", label: "Product", width: 220 },
  { key: "sku", label: "SKU", width: 120 },
  { key: "barcode", label: "Barcode", width: 120, visible: false },
  { key: "category_id", label: "Category", width: 130 },
  { key: "product_type", label: "Type", width: 110 },
  { key: "sell_price", label: "Price", width: 90 },
  { key: "cost_price", label: "Cost", width: 90, visible: false },
  { key: "stock_quantity", label: "Stock", width: 80 },
  { key: "vendor", label: "Vendor", width: 120, visible: false },
  { key: "location", label: "Location", width: 120, visible: false },
  { key: "is_active", label: "Active", width: 70, visible: false },
  { key: "last_ordered_date", label: "Last Purchased", width: 120, visible: false },
];

const ALL_FIELDS = [
  "product_id", "name", "sku", "barcode", "description", "long_description",
  "product_type", "condition", "category_id", "sub_category", "sub_sub_category",
  "cost_price", "sell_price", "discount_percent", "vat_rate", "taxable",
  "maintain_stock", "stock_quantity", "min_stock_level", "reorder_at", "desired_stock_level",
  "location", "warranty", "vendor", "supplier", "pdf",
  "is_active", "disabled", "can_be_asset", "can_be_rmm"
];

const NUM_FIELDS = ["cost_price", "sell_price", "discount_percent", "vat_rate", "stock_quantity", "min_stock_level", "reorder_at", "desired_stock_level"];
const BOOL_FIELDS = ["taxable", "maintain_stock", "is_active", "disabled", "can_be_asset", "can_be_rmm"];

function CategoryMultiSelect({ categories, value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const allIds = categories.map(c => c.id);
  // null = unset (show all), array = explicit selection
  const isAll = value === null;
  const effectiveSelected = isAll ? allIds : value;

  const toggle = (id) => {
    const current = isAll ? allIds : value;
    const next = current.includes(id) ? current.filter(x => x !== id) : [...current, id];
    onChange(next);
  };

  const toggleAll = () => {
    if (isAll || effectiveSelected.length === categories.length) {
      onChange([]); // deselect all
    } else {
      onChange(null); // select all
    }
  };

  const allSelected = isAll || effectiveSelected.length === categories.length;
  const noneSelected = !isAll && effectiveSelected.length === 0;

  const label = allSelected
    ? "All Categories"
    : noneSelected
      ? "No Categories"
      : effectiveSelected.length === 1
        ? categories.find(c => c.id === effectiveSelected[0])?.name || "1 selected"
        : `${effectiveSelected.length} of ${categories.length}`;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2 hover:bg-muted whitespace-nowrap"
      >
        {label}
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      </button>
      {open && (
        <div className="absolute z-50 top-full mt-1 left-0 bg-card border border-border rounded-lg shadow-lg min-w-48 max-h-72 overflow-y-auto">
          <div className="p-1">
            <button
              onClick={toggleAll}
              className={`w-full text-left px-3 py-1.5 text-sm rounded hover:bg-muted flex items-center gap-2 ${allSelected ? "text-blue-600 font-medium" : "text-foreground"}`}
            >
              <div className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${allSelected ? "bg-blue-600 border-blue-600" : "border-input"}`}>
                {allSelected && <span className="text-white text-xs">✓</span>}
              </div>
              All Categories
            </button>
            {categories.map(c => {
              const checked = isAll || effectiveSelected.includes(c.id);
              return (
                <button
                  key={c.id}
                  onClick={() => toggle(c.id)}
                  className="w-full text-left px-3 py-1.5 text-sm rounded hover:bg-muted flex items-center gap-2"
                >
                  <div className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${checked ? "bg-blue-600 border-blue-600" : "border-input"}`}>
                    {checked && <span className="text-white text-xs">✓</span>}
                  </div>
                  <span className="truncate">{c.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Products() {
  const { user } = useAuth();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState(null); // null = all, [] = none, [...ids] = specific
  const [typeFilter, setTypeFilter] = useState("All");
  const [sortField, setSortField] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const [showModal, setShowModal] = useState(false);
  const [editProduct, setEditProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState([]);
  const [showTargetImport, setShowTargetImport] = useState(false);
  const [showBulkCategory, setShowBulkCategory] = useState(false);
  const [showDisabled, setShowDisabled] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [importStatus, setImportStatus] = useState(null); // { total, done, errors, errorLog }
  const fileRef = useRef();
  const { columns: productCols, visibleColumns, toggleColumn, setWidth, resetColumns, reorderColumns } = useColumnConfig("products_columns", DEFAULT_PRODUCT_COLUMNS, user?.id);
  const { py } = useRowHeight();
  const { savedViews, defaultViewId, saveView, deleteView, setDefault, getDefaultView } = useListViews("products", user?.id);

  const toggleSelect = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const toggleAll = () => setSelected(s => s.length === filtered.length ? [] : filtered.map(p => p.id));

  const bulkDelete = async () => {
    if (!confirm(`Delete ${selected.length} products?`)) return;
    await Promise.all(selected.map(id => base44.entities.Product.delete(id)));
    setSelected([]); load();
  };

  const bulkSetActive = async (val) => {
    await Promise.all(selected.map(id => base44.entities.Product.update(id, { is_active: val })));
    setSelected([]); load();
  };

  const bulkDisable = async () => {
    await Promise.all(selected.map(id => base44.entities.Product.update(id, { disabled: true })));
    setSelected([]); load();
  };

  // Apply default view on mount
  useEffect(() => {
    const def = getDefaultView();
    if (def) applyView(def);
  }, [savedViews.length]);

  const applyView = (v) => {
    const c = v.config;
    if (c.sortField) setSortField(c.sortField);
    if (c.sortDir) setSortDir(c.sortDir);
    if (c.typeFilter !== undefined) setTypeFilter(c.typeFilter);
    if (c.catFilter !== undefined) setCatFilter(c.catFilter);
    if (c.showDisabled !== undefined) setShowDisabled(c.showDisabled);
    if (c.inStockOnly !== undefined) setInStockOnly(c.inStockOnly);
    if (c.columns) {
      // Apply column config
      const colMap = c.columns.reduce((m, col) => ({ ...m, [col.key]: col }), {});
      productCols.forEach(col => {
        if (colMap[col.key]) {
          col.visible = colMap[col.key].visible;
          col.width = colMap[col.key].width;
        }
      });
    }
  };

  const handleSaveView = async (name) => {
    await saveView(name, { sortField, sortDir, typeFilter, catFilter, showDisabled, inStockOnly, columns: productCols });
  };

  const load = () => {
    Promise.all([
      base44.entities.Product.list(undefined, 5000),
      base44.entities.ProductCategory.list()
    ]).then(([p, c]) => { setProducts(p); setCategories(c); setLoading(false); });
  };
  useEffect(load, []);

  const handleSort = (field) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  };

  const getCatName = (id) => categories.find(c => c.id === id)?.name || "-";

  const filtered = products
    .filter(p => showDisabled ? p.disabled : !p.disabled)
    .filter(p => {
      const q = search.toLowerCase();
      return p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode?.includes(q);
    })
    .filter(p => catFilter === null || catFilter.includes(p.category_id))
    .filter(p => typeFilter === "All" || p.product_type === typeFilter)
    .filter(p => !inStockOnly || (p.stock_quantity > 0))
    .sort((a, b) => {
      const av = a[sortField] ?? ""; const bv = b[sortField] ?? "";
      if (typeof av === "number") return sortDir === "asc" ? av - bv : bv - av;
      return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });

  const SortIcon = ({ field }) => sortField === field
    ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)
    : <ChevronUp className="h-3 w-3 opacity-20" />;

  const importCSV = (e) => {
    const file = e.target.files[0]; if (!file) return;
    e.target.value = "";
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const text = ev.target.result;

      const parseCSV = (raw) => {
        const rows = [];
        let row = [];
        let cur = "";
        let inQuotes = false;
        const firstLine = raw.split(/\r?\n/)[0];
        const delim = firstLine.includes("\t") ? "\t" : firstLine.includes(";") ? ";" : ",";
        for (let i = 0; i < raw.length; i++) {
          const ch = raw[i]; const next = raw[i + 1];
          if (inQuotes) {
            if (ch === '"' && next === '"') { cur += '"'; i++; }
            else if (ch === '"') inQuotes = false;
            else cur += ch;
          } else {
            if (ch === '"') { inQuotes = true; }
            else if (ch === delim) { row.push(cur.trim()); cur = ""; }
            else if (ch === '\n' || (ch === '\r' && next === '\n')) {
              if (ch === '\r') i++;
              row.push(cur.trim()); cur = "";
              if (row.some(v => v !== "")) rows.push(row);
              row = [];
            } else if (ch === '\r') {
              row.push(cur.trim()); cur = "";
              if (row.some(v => v !== "")) rows.push(row);
              row = [];
            } else { cur += ch; }
          }
        }
        row.push(cur.trim());
        if (row.some(v => v !== "")) rows.push(row);
        return rows;
      };

      const allRows = parseCSV(text);
      if (allRows.length < 2) { alert("No data rows found in CSV."); return; }
      const headers = allRows[0].map(h => h.replace(/^"|"$/g, "").trim());
      const rows = allRows.slice(1).map(vals =>
        headers.reduce((o, h, i) => { o[h] = vals[i] ?? ""; return o; }, {})
      );

      const total = rows.length;
      setImportStatus({ total, done: 0, errors: 0, errorLog: [], message: `Sending ${total} products to server for processing...` });

      try {
        const res = await base44.functions.invoke('importProductsCSV', { rows });
        const { created, updated, errors: errorLog } = res.data;
        setImportStatus({ total, done: created + updated, errors: errorLog.length, errorLog, complete: true, created, updated });
        load();
      } catch (err) {
        setImportStatus({ total, done: 0, errors: 1, errorLog: [err.message || 'Import failed'], complete: true });
      }
    };
    reader.readAsText(file);
  };

  const exportCSV = () => {
    const escape = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filtered.map(p => ALL_FIELDS.map(h => escape(p[h] ?? "")).join(","));
    const blob = new Blob([ALL_FIELDS.join(",") + "\n" + rows.join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "products.csv"; a.click();
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-shrink-0 px-6 pt-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Package className="h-6 w-6 text-blue-500" /> Products <span className="text-base font-normal text-muted-foreground">({filtered.length})</span></h1>
        <div className="flex gap-2">
          <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={importCSV} />
          <Button variant="outline" size="sm" onClick={() => setShowTargetImport(true)} className="gap-1"><RefreshCw className="h-4 w-4" /> Target FTP</Button>
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4 mr-1" /> Import CSV</Button>
          <Button variant="outline" size="sm" onClick={exportCSV}><Download className="h-4 w-4 mr-1" /> Export</Button>
          <ColumnCustomizer columns={productCols} onToggle={toggleColumn} onReset={resetColumns} onReorder={reorderColumns} />
          <ListViewManager
            currentConfig={{ sortField, sortDir, typeFilter, catFilter, showDisabled, inStockOnly }}
            savedViews={savedViews}
            onApplyView={applyView}
            onSaveView={handleSaveView}
            onDeleteView={deleteView}
            onSetDefault={setDefault}
            defaultViewId={defaultViewId}
          />
          <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => { setEditProduct(null); setShowModal(true); }}>
            <Plus className="h-4 w-4 mr-1" /> Add Product
          </Button>
        </div>
      </div>

      {importStatus && (
        <div className={`rounded-lg border text-sm ${importStatus.complete && importStatus.errors === 0 ? "bg-green-50 border-green-300 text-green-700" : importStatus.errors > 0 ? "bg-red-50 border-red-300 text-red-700" : "bg-blue-50 border-blue-300 text-blue-700"}`}>
          <div className="flex items-center gap-3 px-4 py-2">
            {!importStatus.complete && <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin flex-shrink-0" />}
            <span className="flex-1">
              {importStatus.complete
                ? importStatus.errors > 0
                  ? `Import finished: ${importStatus.created} created, ${importStatus.updated} updated, ${importStatus.errors} errors — see details below.`
                  : `Import complete: ${importStatus.created} created, ${importStatus.updated} updated — all successful! ✓`
                : importStatus.message || `Importing ${importStatus.total} products — please wait, this may take a minute...`}
            </span>
            {importStatus.complete && <button onClick={() => setImportStatus(null)} className="text-xs underline opacity-70 hover:opacity-100">Dismiss</button>}
          </div>
          {importStatus.errorLog?.length > 0 && (
            <div className="border-t border-red-200 px-4 py-2 max-h-40 overflow-y-auto space-y-1">
              <p className="text-xs font-semibold mb-1">Error details:</p>
              {importStatus.errorLog.map((e, i) => <p key={i} className="text-xs font-mono">{e}</p>)}
            </div>
          )}
        </div>
      )}

      {selected.length > 0 && (
        <div className="flex items-center gap-3 px-4 py-2 bg-blue-600/10 border border-blue-600/30 rounded-lg">
          <span className="text-sm font-medium text-blue-600">{selected.length} selected</span>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => bulkSetActive(true)}><ToggleLeft className="h-3.5 w-3.5 mr-1" /> Activate</Button>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => bulkSetActive(false)}><ToggleLeft className="h-3.5 w-3.5 mr-1" /> Deactivate</Button>
          <Button size="sm" variant="outline" className="h-7 text-xs text-orange-600 border-orange-300 hover:bg-orange-50" onClick={bulkDisable}><ToggleLeft className="h-3.5 w-3.5 mr-1" /> Disable</Button>
          <Button size="sm" variant="outline" className="h-7 text-xs text-purple-600 border-purple-300 hover:bg-purple-50" onClick={() => setShowBulkCategory(true)}><Tag className="h-3.5 w-3.5 mr-1" /> Set Category</Button>
          <Button size="sm" variant="outline" className="h-7 text-xs text-red-500 border-red-300 hover:bg-red-50" onClick={bulkDelete}><Trash2 className="h-3.5 w-3.5 mr-1" /> Delete</Button>
          <button className="ml-auto text-xs text-muted-foreground hover:text-foreground" onClick={() => setSelected([])}>Clear</button>
        </div>
      )}

      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, SKU, barcode..." className="pl-9" />
        </div>
        <CategoryMultiSelect categories={categories} value={catFilter} onChange={setCatFilter} />
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
          {["All", "Physical", "Service", "Software", "Part", "Consumable"].map(t => <option key={t}>{t}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none whitespace-nowrap">
          <input type="checkbox" checked={showDisabled} onChange={e => setShowDisabled(e.target.checked)} className="rounded" />
          Show Disabled
        </label>
        <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none whitespace-nowrap">
          <input type="checkbox" checked={inStockOnly} onChange={e => setInStockOnly(e.target.checked)} className="rounded" />
          In Stock Only
        </label>
      </div>
      </div>
      <div className="flex-1 overflow-auto px-6 pb-6 pt-4">
      <div className="bg-card border border-border rounded-xl">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-border bg-muted">
              <th className="px-4 py-3 w-10"><input type="checkbox" checked={filtered.length > 0 && selected.length === filtered.length} onChange={toggleAll} className="rounded" /></th>
              {visibleColumns.map(col => (
                <ResizableTh key={col.key} width={col.width} onWidthChange={w => setWidth(col.key, w)}
                  onClick={col.key !== "photo" ? () => handleSort(col.key) : undefined}
                  className={col.key !== "photo" ? "cursor-pointer hover:text-foreground" : ""}>
                  {col.key !== "photo" ? <span className="flex items-center gap-1">{col.label} <SortIcon field={col.key} /></span> : ""}
                </ResizableTh>
              ))}

            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={visibleColumns.length + 2} className="text-center py-12 text-muted-foreground">Loading...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={visibleColumns.length + 2} className="text-center py-12 text-muted-foreground">No products found</td></tr>
            ) : filtered.map(p => (
              <tr key={p.id} onDoubleClick={() => { setEditProduct(p); setShowModal(true); }}
                className={`border-b border-border hover:bg-muted/50 transition-colors cursor-pointer ${selected.includes(p.id) ? "bg-blue-50 dark:bg-blue-900/10" : ""}`}>
                <td className={`px-4 ${py}`} onClick={e => { e.stopPropagation(); toggleSelect(p.id); }}>
                  <input type="checkbox" checked={selected.includes(p.id)} onChange={() => toggleSelect(p.id)} className="rounded" />
                </td>
                {visibleColumns.map(col => {
                  const style = col.width ? { width: col.width, minWidth: col.width, maxWidth: col.width } : {};
                  if (col.key === "photo") return (
                    <td key={col.key} style={style} className={`px-2 ${py}`}>
                      {p.photo_url ? <img src={p.photo_url} className="w-8 h-8 rounded object-cover" alt="" /> : <div className="w-8 h-8 rounded bg-muted flex items-center justify-center"><Package className="h-4 w-4 text-muted-foreground" /></div>}
                    </td>
                  );
                  if (col.key === "name") return <td key={col.key} style={style} className={`px-4 ${py} font-medium text-foreground truncate`}>{p.name}</td>;
                  if (col.key === "sku") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground font-mono text-xs truncate`}>{p.sku}</td>;
                  if (col.key === "barcode") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground font-mono text-xs truncate`}>{p.barcode}</td>;
                  if (col.key === "category_id") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground truncate`}>{getCatName(p.category_id)}</td>;
                  if (col.key === "product_type") return <td key={col.key} style={style} className={`px-4 ${py} truncate`}><span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{p.product_type}</span></td>;
                  if (col.key === "sell_price") return <td key={col.key} style={style} className={`px-4 ${py} text-green-600 font-medium truncate`}>£{(p.sell_price || 0).toFixed(2)}</td>;
                  if (col.key === "cost_price") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground truncate`}>£{(p.cost_price || 0).toFixed(2)}</td>;
                  if (col.key === "stock_quantity") return <td key={col.key} style={style} className={`px-4 ${py} truncate`}><span className={`font-medium ${p.stock_quantity <= (p.min_stock_level || 0) ? "text-red-500" : "text-foreground"}`}>{p.stock_quantity || 0}</span></td>;
                  if (col.key === "vendor") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground text-xs truncate`}>{p.vendor || "-"}</td>;
                  if (col.key === "location") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground text-xs truncate`}>{p.location || "-"}</td>;
                  if (col.key === "is_active") return <td key={col.key} style={style} className={`px-4 ${py} truncate`}><span className={`text-xs font-medium ${p.is_active ? "text-green-600" : "text-red-500"}`}>{p.is_active ? "Yes" : "No"}</span></td>;
                  if (col.key === "last_ordered_date") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground text-xs truncate`}>{p.last_ordered_date ? new Date(p.last_ordered_date).toLocaleDateString('en-GB') : "-"}</td>;
                  return <td key={col.key} style={style} className={`px-4 ${py} text-xs text-muted-foreground truncate`}>{String(p[col.key] ?? "-")}</td>;
                })}

              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </div>
      {showTargetImport && (
        <TargetFTPImportModal onClose={() => setShowTargetImport(false)} onImported={() => { setShowTargetImport(false); load(); }} />
      )}
      {showModal && (
        <ProductFormModal product={editProduct} categories={categories} onClose={() => setShowModal(false)} onSave={() => { setShowModal(false); load(); }} />
      )}
      {showBulkCategory && (
        <BulkCategoryModal
          selectedIds={selected}
          categories={categories}
          onClose={() => setShowBulkCategory(false)}
          onSave={() => { setShowBulkCategory(false); setSelected([]); load(); }}
        />
      )}
    </div>
  );
}
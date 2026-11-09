import { useState, useEffect, useRef, useCallback } from "react";
import { useVat, lineRate } from "@/lib/vat";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useRowHeight } from "@/hooks/useRowHeight";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { Plus, Search, Upload, Download, Package, ChevronUp, ChevronDown, Trash2, ToggleLeft, RefreshCw, Tag, LayoutGrid, List, Table2, Copy, EyeOff, CheckCircle, Layers, Receipt, Cpu, Monitor, Wrench, Building } from "lucide-react";
import TargetFTPImportModal from "@/components/products/TargetFTPImportModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import BulkCategoryModal from "@/components/products/BulkCategoryModal";
import { useColumnConfig } from "@/hooks/useColumnConfig";
import ColumnCustomizer from "@/components/shared/ColumnCustomizer";
import ExportModal from "@/components/shared/ExportModal";
import ResizableTh from "@/components/shared/ResizableTh";
import { useAuth } from "@/lib/AuthContext";
import { useListViews } from "@/hooks/useListViews";
import ListViewManager from "@/components/shared/ListViewManager";

import VendorPopup from "@/components/vendors/VendorPopup";
import BulkEditBar from "@/components/products/BulkEditBar";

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
  { key: "flags", label: "Flags", width: 130 },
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



export default function Products() {
  const { user } = useAuth();
  const navigate = useNavigate();

  // Restore filter state from sessionStorage on mount
  const savedFilters = (() => { try { return JSON.parse(sessionStorage.getItem("products_filters") || "{}"); } catch { return {}; } })();

  const [pageView, setPageView] = useState(savedFilters.pageView || "list");
  const [activeL1, setActiveL1] = useState(savedFilters.activeL1 || null);
  const [activeL2, setActiveL2] = useState(savedFilters.activeL2 || null);
  const [browserCatFilter, setBrowserCatFilter] = useState(savedFilters.browserCatFilter || "All");
  const [browserViewMode, setBrowserViewMode] = useState(savedFilters.browserViewMode || "tiles");
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState(() => {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get("search") || savedFilters.search || "";
  });
  const [catFilter, setCatFilter] = useState(savedFilters.catFilter || "All");
  const [typeFilter, setTypeFilter] = useState(savedFilters.typeFilter || "All");
  const [sortField, setSortField] = useState(savedFilters.sortField || "name");
  const [sortDir, setSortDir] = useState(savedFilters.sortDir || "asc");

  const [loading, setLoading] = useState(true);
  const [allVendors, setAllVendors] = useState([]);
  const [selected, setSelected] = useState([]);
  const [showTargetImport, setShowTargetImport] = useState(false);
  const [showBulkCategory, setShowBulkCategory] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const EXPORT_COLUMNS = [
    { key: "name", label: "Product" },
    { key: "sku", label: "SKU" },
    { key: "barcode", label: "Barcode" },
    { key: "product_type", label: "Type" },
    { key: "sell_price", label: "Sell Price" },
    { key: "cost_price", label: "Cost Price" },
    { key: "stock_quantity", label: "Stock" },
    { key: "vendor", label: "Vendor" },
    { key: "supplier", label: "Supplier" },
    { key: "is_active", label: "Active" },
    { key: "is_consignment", label: "Consignment" },
  ];
  const [showDisabled, setShowDisabled] = useState(savedFilters.showDisabled || false);
  const [inStockOnly, setInStockOnly] = useState(savedFilters.inStockOnly || false);
  const [tagFilter, setTagFilter] = useState(savedFilters.tagFilter || "");
  const [availableProductTags, setAvailableProductTags] = useState([]);
  const [flagFilters, setFlagFilters] = useState(savedFilters.flagFilters || []);
  const [flagFilterMode, setFlagFilterMode] = useState(savedFilters.flagFilterMode || "include");
  const [showFlagDropdown, setShowFlagDropdown] = useState(false);
  const flagDropdownRef = useRef(null);
  const [showVatInc, setShowVatInc] = useState(savedFilters.showVatInc || false);
  const vat = useVat();

  // Persist filters to sessionStorage whenever they change
  useEffect(() => {
    sessionStorage.setItem("products_filters", JSON.stringify({
      pageView, activeL1, activeL2, browserCatFilter, browserViewMode,
      search, catFilter, typeFilter, sortField, sortDir,
      showDisabled, inStockOnly, tagFilter, flagFilters, flagFilterMode, showVatInc,
    }));
  }, [pageView, activeL1, activeL2, browserCatFilter, browserViewMode, search, catFilter, typeFilter, sortField, sortDir, showDisabled, inStockOnly, tagFilter, flagFilters, flagFilterMode, showVatInc]);
  const [importStatus, setImportStatus] = useState(null); // { total, done, errors, errorLog }
  const [vendorPopup, setVendorPopup] = useState(null);
  const fileRef = useRef();
  const { columns: productCols, visibleColumns, toggleColumn, setWidth, resetColumns, reorderColumns } = useColumnConfig("products_columns", DEFAULT_PRODUCT_COLUMNS, user?.id);
  const { py } = useRowHeight();
  const { savedViews, defaultViewId, saveView, deleteView, setDefault, getDefaultView } = useListViews("products", user?.id);

  const toggleSelect = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const toggleAll = () => setSelected(s => s.length === filtered.length ? [] : filtered.map(p => p.id));

  const cloneProduct = () => {
    const source = products.find(p => p.id === selected[0]);
    if (!source) return;
    const { id, created_date, updated_date, created_by, ...rest } = source;
    navigate("/products/new", { state: { clonedProduct: { ...rest, name: `${rest.name} (Copy)`, sku: "", barcode: "", product_id: "", stock_quantity: 0 } } });
    setSelected([]);
  };

  // Sequential batch update to avoid rate limits
  const batchUpdate = async (ids, patch) => {
    for (const id of ids) {
      await base44.entities.Product.update(id, patch);
      await new Promise(r => setTimeout(r, 400));
    }
  };

  const bulkDelete = async () => {
    if (!confirm(`Delete ${selected.length} products?`)) return;
    const BATCH = 5;
    for (let i = 0; i < selected.length; i += BATCH) {
      const chunk = selected.slice(i, i + BATCH);
      await Promise.all(chunk.map(id => base44.entities.Product.delete(id)));
      if (i + BATCH < selected.length) await new Promise(r => setTimeout(r, 300));
    }
    setSelected([]); load();
  };

  const bulkSetActive = async (val) => {
    await batchUpdate(selected, { is_active: val });
    setSelected([]); load();
  };

  const bulkDisable = async (val) => {
    await batchUpdate(selected, { disabled: val });
    setSelected([]); load();
  };

  const bulkSetField = async (field, val) => {
    await batchUpdate(selected, { [field]: val });
    setSelected([]); load();
  };

  const bulkSetType = async (type) => {
    if (!type) return;
    await batchUpdate(selected, { product_type: type });
    setSelected([]); load();
  };

  const bulkSetSupplier = async (vendorName) => {
    if (!vendorName) return;
    await batchUpdate(selected, { vendor: vendorName });
    setSelected([]); load();
  };

  const fixAllTaxable = async () => {
    const untaxed = products.filter(p => p.taxable !== true);
    if (untaxed.length === 0) { alert("All products already have Taxable ticked."); return; }
    if (!confirm(`Set Taxable = true on ${untaxed.length} product(s)?`)) return;
    // Update sequentially with substantial delay and error handling
    let updated = 0;
    for (const product of untaxed) {
      try {
        await base44.entities.Product.update(product.id, { taxable: true });
        updated++;
      } catch (err) {
        console.error(`Failed to update product ${product.id}:`, err);
      }
      await new Promise(r => setTimeout(r, 2000)); // 2 second delay between updates
    }
    alert(`Updated ${updated}/${untaxed.length} products`);
    load();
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

  const [productTypes, setProductTypes] = useState(["Physical", "Service", "Software", "Part", "Consumable"]);

  // Cache static data (categories, vendors, settings) for the session
  const staticCacheRef = useRef(null);

  const load = async (forceRefreshStatic = false) => {
    setLoading(true);
    try {
      let staticData = staticCacheRef.current;
      if (!staticData || forceRefreshStatic) {
        // Stagger static fetches to avoid simultaneous requests
        const c = await base44.entities.ProductCategory.list();
        await new Promise(r => setTimeout(r, 150));
        const settings = await base44.entities.AppSetting.filter({ key: "product_types" });
        await new Promise(r => setTimeout(r, 150));
        const v = await base44.entities.Vendor.list(undefined, 500);
        staticData = { c, settings, v };
        staticCacheRef.current = staticData;
      }
      setCategories(staticData.c);
      setAllVendors(staticData.v);
      if (staticData.settings[0]?.value) {
        try { setProductTypes(JSON.parse(staticData.settings[0].value)); } catch {}
      }
      await new Promise(r => setTimeout(r, 150));
      const p = await base44.entities.Product.list(undefined, 2000);
      setProducts(p);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Delay to avoid colliding with AppLayout's parallel client fetch on mount
    const t = setTimeout(() => load(), 500);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      base44.entities.AppSetting.filter({ key: "tags_product" }).then(r => {
        if (r[0]) { try { setAvailableProductTags(JSON.parse(r[0].value || "[]")); } catch {} }
      }).catch(() => {});
    }, 800);
    return () => clearTimeout(t);
  }, []);

  // Auto-open new product modal from URL params (e.g. from EPOS "barcode not found" banner)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "true") {
      const barcode = params.get("barcode") || "";
      if (barcode) navigate("/products/new", { state: { barcode } });
      // Clean up URL without reloading
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [navigate]);

  const handleSort = (field) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  };

  const getCatName = (id) => categories.find(c => c.id === id)?.name || "-";

  // Category order (drag-and-drop, persisted to localStorage)
  const [catOrder, setCatOrder] = useState(() => {
    try { return JSON.parse(localStorage.getItem("products_cat_order") || "null") || null; } catch { return null; }
  });

  // Hidden categories (persisted to localStorage)
  const [hiddenCats, setHiddenCats] = useState(() => {
    try { return JSON.parse(localStorage.getItem("products_hidden_cats") || "[]"); } catch { return []; }
  });
  const [showHideCatDropdown, setShowHideCatDropdown] = useState(false);
  const hideCatRef = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (hideCatRef.current && !hideCatRef.current.contains(e.target)) setShowHideCatDropdown(false);
      if (flagDropdownRef.current && !flagDropdownRef.current.contains(e.target)) setShowFlagDropdown(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const toggleHideCat = (id) => {
    setHiddenCats(prev => {
      const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id];
      localStorage.setItem("products_hidden_cats", JSON.stringify(next));
      return next;
    });
  };

  const onDragEndCats = (result) => {
    if (!result.destination) return;
    const base = catOrder || l1CatsRaw.map(c => c.id);
    const reordered = [...base];
    const [moved] = reordered.splice(result.source.index, 1);
    reordered.splice(result.destination.index, 0, moved);
    setCatOrder(reordered);
    localStorage.setItem("products_cat_order", JSON.stringify(reordered));
  };

  // Get category hierarchy
  const l1CatsRaw = categories.filter(c => !c.parent_id);
  const l1Categories = (catOrder
    ? [...l1CatsRaw].sort((a, b) => {
        const ai = catOrder.indexOf(a.id); const bi = catOrder.indexOf(b.id);
        return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
      })
    : l1CatsRaw).filter(c => !hiddenCats.includes(c.id));
  const l2Categories = activeL1 ? categories.filter(c => c.parent_id === activeL1) : [];
  const l3Categories = activeL2 ? categories.filter(c => c.parent_id === activeL2) : [];

  // Get descendant IDs for category filtering
  const getDescendantIds = (id) => {
    const result = [id];
    const queue = [id];
    const childMap = {};
    categories.forEach(c => {
      if (c.parent_id) {
        if (!childMap[c.parent_id]) childMap[c.parent_id] = [];
        childMap[c.parent_id].push(c.id);
      }
    });
    while (queue.length > 0) {
      const current = queue.shift();
      const children = childMap[current] || [];
      children.forEach(childId => { result.push(childId); queue.push(childId); });
    }
    return result;
  };

  // All descendant IDs for hidden L1 categories
  const hiddenDescendantIds = hiddenCats.flatMap(id => getDescendantIds(id).map(String));

  const filtered = products
    .filter(p => showDisabled ? p.disabled : !p.disabled)
    .filter(p => {
      const q = search.toLowerCase();
      return p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode?.includes(q);
    })
    .filter(p => {
      if (catFilter === "All") return true;
      if (!p.category_id) return false;
      const descendantIds = getDescendantIds(catFilter).map(String);
      return descendantIds.includes(String(p.category_id));
    })
    .filter(p => {
      // Hide products belonging to hidden categories (only when showing "All")
      if (catFilter !== "All") return true;
      if (!p.category_id) return true;
      return !hiddenDescendantIds.includes(String(p.category_id));
    })
    .filter(p => typeFilter === "All" || p.product_type === typeFilter)
    .filter(p => !inStockOnly || (p.stock_quantity > 0))
    .filter(p => !tagFilter || (p.tags || []).includes(tagFilter))
    .filter(p => {
      if (flagFilters.length === 0) return true;
      if (flagFilterMode === "exclude") return flagFilters.every(f => !p[f]);
      return flagFilters.every(f => p[f] === true);
    })
    .sort((a, b) => {
      const av = a[sortField] ?? ""; const bv = b[sortField] ?? "";
      if (typeof av === "number") return sortDir === "asc" ? av - bv : bv - av;
      return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });

  const browserFiltered = products
    .filter(p => !p.disabled)
    .filter(p => !inStockOnly || (p.stock_quantity > 0))
    .filter(p => {
      if (browserCatFilter === "All") return true;
      const cat = categories.find(c => c.id === browserCatFilter);
      if (!cat) return p.category_id === browserCatFilter;
      // Include children
      const childIds = categories.filter(c => c.parent_id === browserCatFilter).map(c => c.id);
      const grandChildIds = categories.filter(c => childIds.includes(c.parent_id)).map(c => c.id);
      return [browserCatFilter, ...childIds, ...grandChildIds].includes(p.category_id);
    })
    .filter(p => {
      const q = search.toLowerCase();
      return !q || p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode?.includes(q);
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
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Package className="h-6 w-6 text-primary" /> Products <span className="text-base font-normal text-muted-foreground">({pageView === "list" ? filtered.length : browserFiltered.length})</span></h1>
        <div className="flex gap-2">
          {/* View toggle */}
          <div className="flex border border-border rounded-lg overflow-hidden">
            <button onClick={() => setPageView("list")} title="List View"
              className={`px-3 py-2 flex items-center gap-1.5 text-sm transition-colors ${pageView === "list" ? "bg-primary text-white" : "bg-card text-muted-foreground hover:bg-muted"}`}>
              <Table2 className="h-4 w-4" /> List
            </button>
            <button onClick={() => setPageView("browser")} title="Category Browser"
              className={`px-3 py-2 flex items-center gap-1.5 text-sm transition-colors ${pageView === "browser" ? "bg-primary text-white" : "bg-card text-muted-foreground hover:bg-muted"}`}>
              <LayoutGrid className="h-4 w-4" /> Browse
            </button>
          </div>
          <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={importCSV} />
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4 mr-1" /> Import CSV</Button>
          <Button variant="outline" size="sm" onClick={() => setShowExport(true)}><Download className="h-4 w-4 mr-1" /> Export</Button>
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
          <Button size="sm" onClick={() => navigate("/products/new")}>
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

      {pageView === "list" && selected.length > 0 && (
        <BulkEditBar
          selected={selected}
          products={products}
          onClone={cloneProduct}
          onClear={() => setSelected([])}
          onDelete={bulkDelete}
          onSetActive={bulkSetActive}
          onSetDisabled={bulkDisable}
          onSetField={bulkSetField}
          onSetCategory={() => setShowBulkCategory(true)}
          onSetType={bulkSetType}
          onSetSupplier={bulkSetSupplier}
          productTypes={productTypes}
          vendors={allVendors}
        />
      )}

      {pageView === "list" && (
      <div className="flex flex-col gap-3">
      <div className="flex gap-3 items-center flex-wrap">
        <div className="relative flex-1 min-w-80 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, SKU, barcode..." className="pl-9" />
        </div>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2 flex-shrink-0">
          {["All", ...productTypes].map(t => <option key={t}>{t}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none whitespace-nowrap flex-shrink-0">
          <input type="checkbox" checked={showDisabled} onChange={e => setShowDisabled(e.target.checked)} className="rounded" />
          Show Disabled
        </label>
        <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none whitespace-nowrap flex-shrink-0">
          <input type="checkbox" checked={inStockOnly} onChange={e => setInStockOnly(e.target.checked)} className="rounded" />
          In Stock Only
        </label>
        {vat.on && <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none whitespace-nowrap flex-shrink-0">
          <input type="checkbox" checked={showVatInc} onChange={e => setShowVatInc(e.target.checked)} className="rounded" />
          VAT Inc.
        </label>}
        {availableProductTags.length > 0 && (
          <select value={tagFilter} onChange={e => setTagFilter(e.target.value)}
            className={`rounded-lg bg-muted border border-border text-foreground text-xs px-3 py-1.5 h-9 flex-shrink-0 ${tagFilter ? "border-primary text-primary" : ""}`}>
            <option value="">All Tags</option>
            {availableProductTags.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <div className="relative flex-shrink-0" ref={flagDropdownRef}>
          <button
            onClick={() => setShowFlagDropdown(v => !v)}
            className={`flex items-center gap-1.5 rounded-lg border text-xs px-3 py-1.5 h-9 transition-colors ${flagFilters.length > 0 ? flagFilterMode === "exclude" ? "border-red-400 bg-red-50 text-red-600" : "border-primary bg-primary/10 text-primary" : "border-border bg-muted text-muted-foreground hover:text-foreground"}`}
          >
            Flags{flagFilters.length > 0 ? ` ${flagFilterMode === "exclude" ? "NOT" : "HAS"} (${flagFilters.length})` : ""}
            <ChevronDown className="h-3 w-3" />
          </button>
          {showFlagDropdown && (
            <div className="absolute left-0 top-full mt-1 z-50 bg-card border border-border rounded-xl shadow-xl min-w-48 py-1">
              <div className="flex gap-1 px-3 py-2 border-b border-border">
                <button onClick={() => setFlagFilterMode("include")}
                  className={`flex-1 text-xs px-2 py-1 rounded font-medium transition-colors ${flagFilterMode === "include" ? "bg-primary text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
                  Has flags
                </button>
                <button onClick={() => setFlagFilterMode("exclude")}
                  className={`flex-1 text-xs px-2 py-1 rounded font-medium transition-colors ${flagFilterMode === "exclude" ? "bg-red-500 text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
                  Missing flags
                </button>
              </div>
              {[
                { key: "is_active", label: "✅ Active" },
                { key: "maintain_stock", label: "📦 Stock Tracked" },
                { key: "taxable", label: "🏷️ Taxable" },
                { key: "can_be_asset", label: "🖥️ Can be Asset" },
                { key: "can_be_rmm", label: "⚙️ RMM Managed" },
                { key: "is_consignment", label: "🏢 Consignment" },
              ].map(({ key, label }) => (
                <label key={key} className="flex items-center gap-2 px-3 py-1.5 hover:bg-muted cursor-pointer text-sm">
                  <input type="checkbox" className="rounded"
                    checked={flagFilters.includes(key)}
                    onChange={() => setFlagFilters(prev => prev.includes(key) ? prev.filter(f => f !== key) : [...prev, key])}
                  />
                  <span className={flagFilters.includes(key) ? "text-foreground font-medium" : "text-muted-foreground"}>{label}</span>
                </label>
              ))}
              {flagFilters.length > 0 && (
                <button onClick={() => setFlagFilters([])} className="w-full text-left px-3 py-1.5 text-xs text-red-500 hover:bg-muted border-t border-border mt-1">
                  Clear all
                </button>
              )}
            </div>
          )}
        </div>
        {/* Hide categories dropdown */}
        {l1CatsRaw.length > 0 && (
          <div className="relative flex-shrink-0" ref={hideCatRef}>
            <button
              onClick={() => setShowHideCatDropdown(v => !v)}
              className={`flex items-center gap-1.5 rounded-lg border text-xs px-3 py-1.5 h-9 transition-colors ${hiddenCats.length > 0 ? "border-orange-400 bg-orange-50 text-orange-700" : "border-border bg-muted text-muted-foreground hover:text-foreground"}`}
              title="Hide categories from list view"
            >
              <EyeOff className="h-3.5 w-3.5" />
              Hide Cats{hiddenCats.length > 0 ? ` (${hiddenCats.length})` : ""}
            </button>
            {showHideCatDropdown && (
              <div className="absolute right-0 top-full mt-1 z-50 bg-card border border-border rounded-xl shadow-xl min-w-48 py-1">
                <p className="text-xs text-muted-foreground px-3 pt-2 pb-1 font-medium">Hide from list &amp; count:</p>
                {l1CatsRaw.map(cat => (
                  <label key={cat.id} className="flex items-center gap-2 px-3 py-1.5 hover:bg-muted cursor-pointer text-sm">
                    <input
                      type="checkbox"
                      checked={hiddenCats.includes(cat.id)}
                      onChange={() => toggleHideCat(cat.id)}
                      className="rounded"
                    />
                    <span className={hiddenCats.includes(cat.id) ? "text-muted-foreground line-through" : "text-foreground"}>{cat.name}</span>
                  </label>
                ))}
                {hiddenCats.length > 0 && (
                  <button
                    onClick={() => { setHiddenCats([]); localStorage.setItem("products_hidden_cats", "[]"); }}
                    className="w-full text-left px-3 py-1.5 text-xs text-red-500 hover:bg-muted border-t border-border mt-1"
                  >
                    Clear all hidden
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {/* Category buttons */}
      <div>
        <DragDropContext onDragEnd={onDragEndCats}>
          <Droppable droppableId="cat-buttons" direction="horizontal">
            {(provided) => (
              <div className="flex gap-2 overflow-x-auto pb-1" ref={provided.innerRef} {...provided.droppableProps}>
                <button onClick={() => { setCatFilter("All"); setActiveL1(null); setActiveL2(null); }}
                  className={`flex-shrink-0 px-4 py-2 rounded-xl text-sm font-semibold transition-all border-2 ${catFilter === "All" ? "bg-primary border-primary text-white shadow-md" : "bg-card border-border text-foreground hover:border-primary hover:bg-muted"}`}>
                  All
                </button>
                {l1Categories.map((cat, idx) => (
                  <Draggable key={cat.id} draggableId={cat.id} index={idx}>
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.draggableProps}
                        className={`flex-shrink-0 flex items-center rounded-xl border-2 text-sm font-semibold transition-all ${snapshot.isDragging ? "opacity-80 shadow-lg scale-105" : ""} ${activeL1 === cat.id ? "bg-primary border-primary text-white shadow-md" : "bg-card border-border text-foreground hover:border-primary hover:bg-muted"}`}>
                        <span
                          {...provided.dragHandleProps}
                          className="px-1.5 py-2 cursor-grab active:cursor-grabbing text-current opacity-40 hover:opacity-70 select-none"
                          title="Drag to reorder"
                        >⠿</span>
                        <button
                          onClick={() => { setActiveL1(cat.id); setActiveL2(null); setCatFilter(cat.id); }}
                          className="pr-4 py-2 leading-none">
                          {cat.name}
                        </button>
                      </div>
                    )}
                  </Draggable>
                ))}
                {provided.placeholder}
              </div>
            )}
          </Droppable>
          </DragDropContext>
          </div>
          {activeL1 && l2Categories.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1 pl-2 w-full">
            <button onClick={() => { setCatFilter(activeL1); setActiveL2(null); }}
              className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${catFilter === activeL1 && !activeL2 ? "bg-primary/20 border-primary text-primary" : "bg-muted border-border text-muted-foreground hover:text-foreground"}`}>
              All in category
            </button>
            {l2Categories.map(cat => (
              <button key={cat.id} onClick={() => { setActiveL2(cat.id); setCatFilter(cat.id); }}
                className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${activeL2 === cat.id ? "bg-primary/20 border-primary text-primary" : "bg-muted border-border text-muted-foreground hover:text-foreground"}`}>
                {cat.name}
              </button>
            ))}
          </div>
        )}
        {activeL2 && l3Categories.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1 pl-4 w-full">
            <button onClick={() => setCatFilter(activeL2)}
              className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${catFilter === activeL2 ? "bg-purple-500/20 border-purple-400 text-purple-600" : "bg-muted border-border text-muted-foreground hover:text-foreground"}`}>
              All in subcategory
            </button>
            {l3Categories.map(cat => (
              <button key={cat.id} onClick={() => setCatFilter(cat.id)}
                className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${catFilter === cat.id ? "bg-purple-500/20 border-purple-400 text-purple-600" : "bg-muted border-border text-muted-foreground hover:text-foreground"}`}>
                {cat.name}
              </button>
            ))}
            </div>
            )}
            </div>
      )}
      </div>
      {pageView === "list" ? (
      <div className="flex-1 overflow-auto px-6 pb-6 pt-4 min-w-0">
      <div className="bg-card border border-border rounded-xl overflow-x-auto">
        <table className="min-w-max w-full text-sm">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-border bg-muted">
              <th className="px-4 py-3 w-10"><input type="checkbox" checked={filtered.length > 0 && selected.length === filtered.length} onChange={toggleAll} className="rounded" /></th>
              {visibleColumns.map(col => (
                <ResizableTh key={col.key} width={col.width} onWidthChange={w => setWidth(col.key, w)}
                  onClick={!["photo","flags"].includes(col.key) ? () => handleSort(col.key) : undefined}
                  className={!["photo","flags"].includes(col.key) ? "cursor-pointer hover:text-foreground" : ""}>
                  {!["photo","flags"].includes(col.key) ? <span className="flex items-center gap-1">{col.label} <SortIcon field={col.key} /></span> : col.key === "flags" ? <span className="text-xs">{col.label}</span> : ""}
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
              <tr key={p.id} onClick={() => navigate(`/products/${p.id}`)}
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
                  if (col.key === "sell_price") {
                    const vatRate = lineRate(p.vat_rate, vat);
                    const basePrice = p.sell_price || 0;
                    const vatIncPrice = showVatInc && vat.on ? basePrice * (1 + vatRate / 100) : basePrice;
                    return (
                      <td key={col.key} style={style} className={`px-4 ${py} text-green-600 font-medium truncate`}>
                        £{vatIncPrice.toFixed(2)}
                        {showVatInc && vat.on && <span className="text-xs text-muted-foreground ml-1">inc VAT</span>}
                      </td>
                    );
                  }
                  if (col.key === "cost_price") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground truncate`}>£{(p.cost_price || 0).toFixed(2)}</td>;
                  if (col.key === "stock_quantity") return <td key={col.key} style={style} className={`px-4 ${py} truncate`}><span className={`font-medium ${p.stock_quantity <= (p.min_stock_level || 0) ? "text-red-500" : "text-foreground"}`}>{p.stock_quantity || 0}</span></td>;
                  if (col.key === "vendor") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground text-xs truncate`}>{p.vendor || "-"}</td>;
                  if (col.key === "location") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground text-xs truncate`}>{p.location || "-"}</td>;
                  if (col.key === "flags") return (
                    <td key={col.key} style={style} className={`px-3 ${py}`} onClick={e => e.stopPropagation()}>
                      <div className="flex items-center gap-1">
                        <span title={p.is_active ? "Active" : "Inactive"}>
                          <CheckCircle className={`h-3.5 w-3.5 ${p.is_active ? "text-green-500" : "text-slate-300"}`} />
                        </span>
                        <span title={p.maintain_stock ? "Stock Tracked" : "No Stock Tracking"}>
                          <Layers className={`h-3.5 w-3.5 ${p.maintain_stock ? "text-blue-500" : "text-slate-300"}`} />
                        </span>
                        <span title={p.taxable ? "Taxable" : "Not Taxable"}>
                          <Receipt className={`h-3.5 w-3.5 ${p.taxable ? "text-amber-500" : "text-slate-300"}`} />
                        </span>
                        <span title={p.can_be_asset ? "Can be Asset" : "Not an Asset"}>
                          <Monitor className={`h-3.5 w-3.5 ${p.can_be_asset ? "text-purple-500" : "text-slate-300"}`} />
                        </span>
                        <span title={p.can_be_rmm ? "RMM Managed" : "Not RMM"}>
                          <Cpu className={`h-3.5 w-3.5 ${p.can_be_rmm ? "text-cyan-500" : "text-slate-300"}`} />
                        </span>
                        {p.is_consignment && (
                          <span title="Consignment Sale (on behalf of a client)">
                            <Building className="h-3.5 w-3.5 text-amber-500" />
                          </span>
                        )}
                      </div>
                    </td>
                  );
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
      ) : (
      /* Category Browser View */
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Category nav */}
        <div className="flex-shrink-0 px-6 pb-3 space-y-2">
          {/* Search bar */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search products..." className="pl-9" />
            </div>
            <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none whitespace-nowrap flex-shrink-0">
              <input type="checkbox" checked={inStockOnly} onChange={e => setInStockOnly(e.target.checked)} className="rounded" />
              In Stock Only
            </label>
            <div className="flex border border-border rounded-md overflow-hidden flex-shrink-0">
              <button onClick={() => setBrowserViewMode("tiles")} className={`px-2 py-1.5 transition-colors ${browserViewMode === "tiles" ? "bg-primary text-white" : "bg-card text-muted-foreground hover:bg-muted"}`}>
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button onClick={() => setBrowserViewMode("list")} className={`px-2 py-1.5 transition-colors ${browserViewMode === "list" ? "bg-primary text-white" : "bg-card text-muted-foreground hover:bg-muted"}`}>
                  <List className="h-4 w-4" />
                </button>
            </div>
          </div>
          {/* L1 */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button onClick={() => { setBrowserCatFilter("All"); setActiveL1(null); setActiveL2(null); }}
              className={`flex-shrink-0 px-4 py-2 rounded-xl text-sm font-semibold transition-all border-2 ${browserCatFilter === "All" ? "bg-blue-600 border-blue-600 text-white shadow-md" : "bg-card border-border text-foreground hover:border-blue-400 hover:bg-muted"}`}>
              All
            </button>
            {l1Categories.map(cat => (
              <button key={cat.id} onClick={() => { setActiveL1(cat.id); setActiveL2(null); setBrowserCatFilter(cat.id); }}
                className={`flex-shrink-0 px-4 py-2 rounded-xl text-sm font-semibold transition-all border-2 ${activeL1 === cat.id ? "bg-primary border-primary text-white shadow-md" : "bg-card border-border text-foreground hover:border-primary hover:bg-muted"}`}>
                {cat.name}
              </button>
            ))}
          </div>
          {/* L2 */}
          {activeL1 && l2Categories.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1 pl-2">
              <button onClick={() => { setBrowserCatFilter(activeL1); setActiveL2(null); }}
                className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${browserCatFilter === activeL1 && !activeL2 ? "bg-primary/20 border-primary text-primary" : "bg-muted border-border text-muted-foreground hover:text-foreground"}`}>
                All in category
              </button>
              {l2Categories.map(cat => (
                <button key={cat.id} onClick={() => { setActiveL2(cat.id); setBrowserCatFilter(cat.id); }}
                  className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${activeL2 === cat.id ? "bg-primary/20 border-primary text-primary" : "bg-muted border-border text-muted-foreground hover:text-foreground"}`}>
                  {cat.name}
                </button>
              ))}
            </div>
          )}
          {/* L3 */}
          {activeL2 && l3Categories.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1 pl-4">
              <button onClick={() => setBrowserCatFilter(activeL2)}
                className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${browserCatFilter === activeL2 ? "bg-primary/20 border-primary text-primary" : "bg-muted border-border text-muted-foreground hover:text-foreground"}`}>
                All in subcategory
              </button>
              {l3Categories.map(cat => (
                <button key={cat.id} onClick={() => setBrowserCatFilter(cat.id)}
                  className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${browserCatFilter === cat.id ? "bg-primary/20 border-primary text-primary" : "bg-muted border-border text-muted-foreground hover:text-foreground"}`}>
                  {cat.name}
                </button>
              ))}
            </div>
          )}
        </div>
        {/* Product grid/list */}
        <div className={`flex-1 overflow-y-auto px-6 pb-6 ${browserViewMode === "tiles" ? "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 content-start" : "flex flex-col gap-2"}`}>
          {loading ? (
            <div className="col-span-5 text-center text-muted-foreground py-12">Loading...</div>
          ) : browserFiltered.length === 0 ? (
            <div className="col-span-5 text-center text-muted-foreground py-12">No products found</div>
          ) : browserFiltered.map(p => browserViewMode === "tiles" ? (
            <button key={p.id} onClick={() => navigate(`/products/${p.id}`)}
              className="bg-card border border-border rounded-xl p-3 hover:border-primary hover:bg-muted transition-all text-left active:scale-95">
              {p.photo_url
                ? <img src={p.photo_url} className="w-full h-20 object-cover rounded-lg mb-2" alt="" />
                : <div className="w-full h-20 bg-muted rounded-lg mb-2 flex items-center justify-center"><Package className="h-8 w-8 text-muted-foreground/40" /></div>}
              <p className="text-sm font-medium text-foreground leading-snug">{p.name}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{p.sku}</p>
              <p className="text-green-600 font-bold mt-1">£{(p.sell_price || 0).toFixed(2)}</p>
              {p.is_consignment && <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 mt-1"><Building className="h-3 w-3" />Consignment</span>}
              {p.maintain_stock && <p className={`text-xs mt-0.5 ${p.stock_quantity <= 0 ? "text-red-500" : "text-muted-foreground"}`}>Stock: {p.stock_quantity || 0}</p>}
            </button>
          ) : (
            <button key={p.id} onClick={() => navigate(`/products/${p.id}`)}
              className="bg-card border border-border rounded-lg px-4 py-2.5 hover:border-primary hover:bg-muted transition-all text-left active:scale-95 flex items-center gap-4">
              {p.photo_url
                ? <img src={p.photo_url} className="w-10 h-10 object-cover rounded-md flex-shrink-0" alt="" />
                : <div className="w-10 h-10 bg-muted rounded-md flex items-center justify-center flex-shrink-0"><Package className="h-5 w-5 text-muted-foreground/40" /></div>}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{p.name}</p>
                {p.sku && <p className="text-xs text-muted-foreground">{p.sku}</p>}
              </div>
              <p className="text-xs text-muted-foreground flex-shrink-0">{getCatName(p.category_id)}</p>
              {p.is_consignment && <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 flex-shrink-0"><Building className="h-3 w-3" />Consignment</span>}
              {p.maintain_stock && <p className={`text-xs flex-shrink-0 ${p.stock_quantity <= 0 ? "text-red-500" : "text-muted-foreground"}`}>Stock: {p.stock_quantity || 0}</p>}
              <p className="text-green-600 font-bold text-sm flex-shrink-0">£{(p.sell_price || 0).toFixed(2)}</p>
            </button>
          ))}
        </div>
      </div>
      )}
      {showTargetImport && (
        <TargetFTPImportModal onClose={() => setShowTargetImport(false)} onImported={() => { setShowTargetImport(false); load(); }} />
      )}
      {vendorPopup && <VendorPopup vendor={vendorPopup} onClose={() => setVendorPopup(null)} />}
      {showBulkCategory && (
        <BulkCategoryModal
          selectedIds={selected}
          categories={categories}
          onClose={() => setShowBulkCategory(false)}
          onSave={() => { setShowBulkCategory(false); setSelected([]); load(); }}
        />
      )}
      {showExport && (
        <ExportModal
          title="Products"
          columns={EXPORT_COLUMNS}
          rows={products}
          includeAllFields
          entity={base44.entities.Product}
          onClose={() => setShowExport(false)}
        />
      )}
    </div>
  );
}
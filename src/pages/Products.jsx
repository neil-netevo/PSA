import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Search, Upload, Download, Package, ChevronUp, ChevronDown, Image, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ProductFormModal from "@/components/products/ProductFormModal";

export default function Products() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All");
  const [sortField, setSortField] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const [showModal, setShowModal] = useState(false);
  const [editProduct, setEditProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const fileRef = useRef();

  const load = () => {
    Promise.all([
      base44.entities.Product.list(),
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
    .filter(p => {
      const q = search.toLowerCase();
      return p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode?.includes(q);
    })
    .filter(p => catFilter === "All" || p.category_id === catFilter)
    .filter(p => typeFilter === "All" || p.product_type === typeFilter)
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
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const lines = ev.target.result.split("\n");
      const headers = lines[0].split(",").map(h => h.trim());
      const rows = lines.slice(1).filter(l => l.trim()).map(line => {
        const vals = line.split(",");
        return headers.reduce((obj, h, i) => { obj[h] = vals[i]?.trim(); return obj; }, {});
      });
      await base44.entities.Product.bulkCreate(rows);
      load();
    };
    reader.readAsText(file);
  };

  const exportCSV = () => {
    const headers = ["name", "sku", "barcode", "product_type", "cost_price", "sell_price", "stock_quantity", "supplier"];
    const rows = filtered.map(p => headers.map(h => p[h] ?? "").join(","));
    const blob = new Blob([headers.join(",") + "\n" + rows.join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "products.csv"; a.click();
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white flex items-center gap-2"><Package className="h-6 w-6 text-blue-400" /> Products</h1>
        <div className="flex gap-2">
          <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={importCSV} />
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} className="border-slate-700 text-slate-300"><Upload className="h-4 w-4 mr-1" /> Import CSV</Button>
          <Button variant="outline" size="sm" onClick={exportCSV} className="border-slate-700 text-slate-300"><Download className="h-4 w-4 mr-1" /> Export</Button>
          <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={() => { setEditProduct(null); setShowModal(true); }}>
            <Plus className="h-4 w-4 mr-1" /> Add Product
          </Button>
        </div>
      </div>

      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, SKU, barcode..." className="pl-9 bg-slate-900 border-slate-700 text-white" />
        </div>
        <select value={catFilter} onChange={e => setCatFilter(e.target.value)} className="bg-slate-800 border border-slate-700 text-white text-sm rounded-lg px-3 py-2">
          <option value="All">All Categories</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="bg-slate-800 border border-slate-700 text-white text-sm rounded-lg px-3 py-2">
          {["All", "Physical", "Service", "Software", "Part", "Consumable"].map(t => <option key={t}>{t}</option>)}
        </select>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-800">
              <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 w-12"></th>
              {[["name", "Product"], ["sku", "SKU"], ["barcode", "Barcode"], ["category_id", "Category"], ["product_type", "Type"], ["sell_price", "Price"], ["stock_quantity", "Stock"]].map(([f, l]) => (
                <th key={f} className="px-4 py-3 text-left text-xs font-medium text-slate-400 cursor-pointer hover:text-white" onClick={() => handleSort(f)}>
                  <span className="flex items-center gap-1">{l} <SortIcon field={f} /></span>
                </th>
              ))}
              <th className="px-4 py-3 text-left text-xs font-medium text-slate-400">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} className="text-center py-12 text-slate-500">Loading...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={9} className="text-center py-12 text-slate-500">No products found</td></tr>
            ) : filtered.map(p => (
              <tr key={p.id} onDoubleClick={() => { setEditProduct(p); setShowModal(true); }}
                className="border-b border-slate-800/50 hover:bg-slate-800/50 transition-colors cursor-pointer">
                <td className="px-4 py-3">
                  {p.photo_url ? <img src={p.photo_url} className="w-8 h-8 rounded object-cover" alt="" /> : <div className="w-8 h-8 rounded bg-slate-700 flex items-center justify-center"><Package className="h-4 w-4 text-slate-500" /></div>}
                </td>
                <td className="px-4 py-3 font-medium text-white">{p.name}</td>
                <td className="px-4 py-3 text-slate-400 font-mono text-xs">{p.sku}</td>
                <td className="px-4 py-3 text-slate-400 font-mono text-xs">{p.barcode}</td>
                <td className="px-4 py-3 text-slate-400">{getCatName(p.category_id)}</td>
                <td className="px-4 py-3"><span className="px-2 py-0.5 rounded bg-slate-700 text-slate-300 text-xs">{p.product_type}</span></td>
                <td className="px-4 py-3 text-green-400 font-medium">£{(p.sell_price || 0).toFixed(2)}</td>
                <td className="px-4 py-3">
                  <span className={`font-medium ${p.stock_quantity <= (p.min_stock_level || 0) ? "text-red-400" : "text-slate-300"}`}>{p.stock_quantity || 0}</span>
                </td>
                <td className="px-4 py-3">
                  <Button variant="ghost" size="sm" onClick={() => { setEditProduct(p); setShowModal(true); }} className="text-slate-400 hover:text-white text-xs h-7">Edit</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <ProductFormModal product={editProduct} categories={categories} onClose={() => setShowModal(false)} onSave={() => { setShowModal(false); load(); }} />
      )}
    </div>
  );
}
import { useState, useEffect } from "react";
import { vatFor } from "@/lib/vat";
import { base44 } from "@/api/base44Client";
import { X, Search, Package, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ProductPickerModal({ onSelect, onClose }) {
  const vatOn = vatFor().on;
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedCat1, setSelectedCat1] = useState("");
  const [selectedCat2, setSelectedCat2] = useState("");
  const [selectedCat3, setSelectedCat3] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      base44.entities.Product.list(),
      base44.entities.ProductCategory.list()
    ]).then(([p, c]) => { setProducts(p); setCategories(c); setLoading(false); });
  }, []);

  const getChildCategories = (parentId) => categories.filter(c => c.parent_id === parentId);
  const getDescendantIds = (catId) => {
    const children = getChildCategories(catId);
    return [catId, ...children.flatMap(c => getDescendantIds(c.id))];
  };

  const topLevelCats = categories.filter(c => !c.parent_id);
  const level2Cats = selectedCat1 ? getChildCategories(selectedCat1) : [];
  const level3Cats = selectedCat2 ? getChildCategories(selectedCat2) : [];

  const activeCatId = selectedCat3 || selectedCat2 || selectedCat1 || null;

  const filtered = products
    .filter(p => {
      const q = search.toLowerCase();
      return p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode?.includes(q);
    })
    .filter(p => {
      if (!activeCatId) return true;
      const validIds = getDescendantIds(activeCatId);
      return validIds.includes(p.category_id);
    });

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[80vh] flex flex-col shadow-xl">
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Package className="h-5 w-5 text-blue-500" /> Select Product
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="p-3 border-b border-border space-y-2 flex-shrink-0">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, SKU, barcode..." className="pl-9" />
          </div>
          <div className="space-y-2 flex flex-wrap gap-2">
            <select value={selectedCat1} onChange={(e) => { setSelectedCat1(e.target.value); setSelectedCat2(""); setSelectedCat3(""); }}
              className="px-3 py-1 rounded-lg text-xs border border-input bg-background text-foreground">
              <option value="">Select Category</option>
              {topLevelCats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>

            {selectedCat1 && level2Cats.length > 0 && (
              <select value={selectedCat2} onChange={(e) => { setSelectedCat2(e.target.value); setSelectedCat3(""); }}
                className="px-3 py-1 rounded-lg text-xs border border-input bg-background text-foreground">
                <option value="">Select Subcategory</option>
                {level2Cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}

            {selectedCat2 && level3Cats.length > 0 && (
              <select value={selectedCat3} onChange={(e) => setSelectedCat3(e.target.value)}
                className="px-3 py-1 rounded-lg text-xs border border-input bg-background text-foreground">
                <option value="">Select Sub-Subcategory</option>
                {level3Cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="text-center py-12 text-muted-foreground">Loading...</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">No products found</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted/80 backdrop-blur">
                <tr className="border-b border-border">
                  <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground">Product</th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-muted-foreground">SKU</th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-muted-foreground">Price</th>
                  {vatOn && <th className="px-4 py-2 text-right text-xs font-medium text-muted-foreground">VAT%</th>}
                  <th className="px-4 py-2 text-right text-xs font-medium text-muted-foreground">Stock</th>
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(p => (
                  <tr key={p.id} className="border-b border-border/50 hover:bg-muted/50 cursor-pointer" onClick={() => { onSelect(p); onClose(); }}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-foreground">{p.name}</p>
                      <p className="text-xs text-muted-foreground">{p.description?.slice(0, 50)}</p>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground font-mono text-xs">{p.sku}</td>
                    <td className="px-4 py-2.5 text-right text-green-600 font-medium">£{(p.sell_price || 0).toFixed(2)}</td>
                    {vatOn && <td className="px-4 py-2.5 text-right text-muted-foreground">{p.vat_rate ?? 20}%</td>}
                    <td className="px-4 py-2.5 text-right text-muted-foreground">{p.product_type === "Service" ? "—" : (p.stock_quantity || 0)}</td>
                    <td className="px-4 py-2.5">
                      <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-7">Select</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
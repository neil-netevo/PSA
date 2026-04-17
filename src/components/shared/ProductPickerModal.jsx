import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Search, Package, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ProductPickerModal({ onSelect, onClose }) {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("All");
  const [loading, setLoading] = useState(true);
  const [expandedCats, setExpandedCats] = useState({});

  useEffect(() => {
    Promise.all([
      base44.entities.Product.list(),
      base44.entities.ProductCategory.list()
    ]).then(([p, c]) => { setProducts(p); setCategories(c); setLoading(false); });
  }, []);

  // Get all descendant category IDs for a given parent (recursive)
  const getDescendantIds = (parentId) => {
    const children = categories.filter(c => c.parent_id === parentId);
    return [parentId, ...children.flatMap(c => getDescendantIds(c.id))];
  };

  const topLevelCats = categories.filter(c => !c.parent_id);
  
  const getChildCategories = (parentId) => categories.filter(c => c.parent_id === parentId);
  
  const getCategoryPath = (catId) => {
    const cat = categories.find(c => c.id === catId);
    if (!cat) return null;
    if (!cat.parent_id) return cat.name;
    const parent = categories.find(c => c.id === cat.parent_id);
    return parent ? `${getCategoryPath(cat.parent_id)} > ${cat.name}` : cat.name;
  };

  const filtered = products
    .filter(p => {
      const q = search.toLowerCase();
      return p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode?.includes(q);
    })
    .filter(p => {
      if (catFilter === "All") return true;
      const validIds = getDescendantIds(catFilter);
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
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button onClick={() => setCatFilter("All")}
              className={`px-3 py-1 rounded-lg text-xs font-medium flex-shrink-0 transition-colors ${catFilter === "All" ? "bg-blue-600 text-white" : "bg-muted text-muted-foreground hover:bg-accent"}`}>
              All
            </button>
            {topLevelCats.map(c => {
              const hasChildren = getChildCategories(c.id).length > 0;
              return (
                <div key={c.id} className="relative group flex-shrink-0">
                  <button onClick={() => { setCatFilter(c.id); setExpandedCats({}); }}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors flex items-center gap-1 ${catFilter === c.id ? "bg-blue-600 text-white" : "bg-muted text-muted-foreground hover:bg-accent"}`}>
                    {c.name}
                    {hasChildren && <ChevronDown className="h-3 w-3" />}
                  </button>
                  {hasChildren && (
                    <div className="absolute left-0 top-full mt-1 bg-card border border-border rounded-lg shadow-lg z-10 min-w-48 hidden group-hover:block">
                      {getChildCategories(c.id).map(sub => {
                        const hasSubChildren = getChildCategories(sub.id).length > 0;
                        return (
                          <div key={sub.id}>
                            <button onClick={() => { setCatFilter(sub.id); setExpandedCats({}); }}
                              className="w-full text-left px-3 py-2 text-xs hover:bg-muted transition-colors flex items-center justify-between">
                              {sub.name}
                              {hasSubChildren && <ChevronDown className="h-3 w-3" />}
                            </button>
                            {hasSubChildren && expandedCats[sub.id] && (
                              <div className="bg-muted/30 border-l border-border">
                                {getChildCategories(sub.id).map(subsub => (
                                  <button key={subsub.id} onClick={() => { setCatFilter(subsub.id); setExpandedCats({}); }}
                                    className="w-full text-left px-6 py-2 text-xs hover:bg-muted transition-colors">
                                    {subsub.name}
                                  </button>
                                ))}
                              </div>
                            )}
                            {hasSubChildren && !expandedCats[sub.id] && (
                              <button onClick={() => setExpandedCats(prev => ({ ...prev, [sub.id]: true }))}
                                className="w-full text-left px-6 py-1 text-xs text-muted-foreground hover:text-foreground text-center">
                                →
                              </button>
                            )}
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
                  <th className="px-4 py-2 text-right text-xs font-medium text-muted-foreground">VAT%</th>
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
                    <td className="px-4 py-2.5 text-right text-muted-foreground">{p.vat_rate || 20}%</td>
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
import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Search, X, Package } from "lucide-react";

export default function ContractProductPicker({ selectedIds = [], onChange }) {
  const [products, setProducts] = useState([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    base44.entities.Product.list().then(setProducts).catch(() => {});
  }, []);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const selectedProducts = products.filter(p => selectedIds.includes(p.id));
  const filtered = products.filter(p =>
    !selectedIds.includes(p.id) &&
    (p.name?.toLowerCase().includes(query.toLowerCase()) || p.sku?.toLowerCase().includes(query.toLowerCase()))
  ).slice(0, 20);

  const add = (product) => {
    onChange([...selectedIds, product.id]);
    setQuery("");
    setOpen(false);
  };

  const remove = (id) => onChange(selectedIds.filter(sid => sid !== id));

  return (
    <div className="space-y-2">
      {/* Selected products */}
      {selectedProducts.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedProducts.map(p => (
            <span key={p.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-700">
              <Package className="h-3 w-3 flex-shrink-0" />
              <span className="font-medium">{p.name}</span>
              {p.sku && <span className="text-blue-400">({p.sku})</span>}
              <button onClick={() => remove(p.id)} className="ml-0.5 text-blue-400 hover:text-blue-600">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Search input */}
      <div className="relative" ref={ref}>
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
        <input
          value={query}
          onChange={e => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder="Search products to link..."
          className="w-full pl-8 pr-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        {open && filtered.length > 0 && (
          <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
            {filtered.map(p => (
              <button
                key={p.id}
                onClick={() => add(p)}
                className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 transition-colors"
              >
                <Package className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm text-slate-900 font-medium truncate">{p.name}</p>
                  {p.sku && <p className="text-xs text-slate-400">SKU: {p.sku}</p>}
                </div>
                {p.sell_price != null && (
                  <span className="ml-auto text-xs text-slate-500 flex-shrink-0">£{Number(p.sell_price).toFixed(2)}</span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
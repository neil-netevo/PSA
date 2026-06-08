import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Search, X, Package, ChevronDown } from "lucide-react";

/**
 * Contract product picker that stores line items with qty and discount.
 * Props:
 *   linkedProducts: array of { product_id, qty, discount_percent }
 *   onChange: (linkedProducts) => void
 */
export default function ContractProductPicker({ linkedProducts = [], onChange }) {
  const [products, setProducts] = useState([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    base44.entities.Product.list("name").then(setProducts).catch(() => {});
  }, []);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const selectedIds = linkedProducts.map(lp => lp.product_id);

  const filtered = products.filter(p =>
    !selectedIds.includes(p.id) &&
    (p.name?.toLowerCase().includes(query.toLowerCase()) || p.sku?.toLowerCase().includes(query.toLowerCase()))
  ).slice(0, 20);

  const add = (product) => {
    onChange([...linkedProducts, { product_id: product.id, qty: 1, discount_percent: 0 }]);
    setQuery("");
    setOpen(false);
  };

  const remove = (productId) => onChange(linkedProducts.filter(lp => lp.product_id !== productId));

  const updateLine = (productId, field, value) => {
    onChange(linkedProducts.map(lp =>
      lp.product_id === productId ? { ...lp, [field]: value } : lp
    ));
  };

  const getProduct = (productId) => products.find(p => p.id === productId);

  const calcLineTotal = (lp) => {
    const p = getProduct(lp.product_id);
    if (!p) return 0;
    const base = (p.sell_price || 0) * (lp.qty || 1);
    const disc = base * ((lp.discount_percent || 0) / 100);
    return base - disc;
  };

  const grandTotal = linkedProducts.reduce((sum, lp) => sum + calcLineTotal(lp), 0);

  return (
    <div className="space-y-2">
      {/* Line items table */}
      {linkedProducts.length > 0 && (
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 text-left font-medium text-slate-500">Product</th>
                <th className="px-2 py-2 text-center font-medium text-slate-500 w-16">Qty</th>
                <th className="px-2 py-2 text-center font-medium text-slate-500 w-20">Disc %</th>
                <th className="px-2 py-2 text-right font-medium text-slate-500 w-20">Unit</th>
                <th className="px-2 py-2 text-right font-medium text-slate-500 w-20">Total</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {linkedProducts.map((lp) => {
                const p = getProduct(lp.product_id);
                if (!p) return null;
                const lineTotal = calcLineTotal(lp);
                return (
                  <tr key={lp.product_id} className="border-t border-slate-100">
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <Package className="h-3 w-3 text-slate-400 flex-shrink-0" />
                        <span className="font-medium text-slate-800 truncate max-w-[140px]">{p.name}</span>
                        {p.sku && <span className="text-slate-400">({p.sku})</span>}
                      </div>
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <input
                        type="number"
                        min="1"
                        value={lp.qty || 1}
                        onChange={e => updateLine(lp.product_id, "qty", Math.max(1, parseInt(e.target.value) || 1))}
                        className="w-14 text-center border border-slate-200 rounded px-1 py-0.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={lp.discount_percent || 0}
                        onChange={e => updateLine(lp.product_id, "discount_percent", Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                        className="w-16 text-center border border-slate-200 rounded px-1 py-0.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400"
                      />
                    </td>
                    <td className="px-2 py-2 text-right text-slate-500">£{(p.sell_price || 0).toFixed(2)}</td>
                    <td className="px-2 py-2 text-right font-medium text-slate-800">£{lineTotal.toFixed(2)}</td>
                    <td className="px-2 py-2 text-center">
                      <button onClick={() => remove(lp.product_id)} className="text-slate-300 hover:text-red-400 transition-colors">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-slate-50 border-t border-slate-200">
              <tr>
                <td colSpan={4} className="px-3 py-2 text-xs font-semibold text-slate-600 text-right">Products Total</td>
                <td className="px-2 py-2 text-right text-xs font-bold text-slate-800">£{grandTotal.toFixed(2)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Search input */}
      <div className="relative" ref={ref}>
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
        <input
          value={query}
          onChange={e => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder="Search products to add..."
          className="w-full pl-8 pr-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        {open && filtered.length > 0 && (
          <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
            {filtered.map(p => (
              <button
                key={p.id}
                onMouseDown={() => add(p)}
                className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 transition-colors"
              >
                <Package className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
                <div className="min-w-0 flex-1">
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
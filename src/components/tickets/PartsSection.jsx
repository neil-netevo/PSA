import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Search, X, Monitor } from "lucide-react";
import { Button } from "@/components/ui/button";
import AddPartsAsAssetModal from "@/components/tickets/AddPartsAsAssetModal";

export default function PartsSection({ parts, onChange, clientId }) {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [showAssetModal, setShowAssetModal] = useState(false);
  const searchRef = useRef(null);

  useEffect(() => {
    base44.entities.Product.list("-updated_date", 500).then(setProducts).catch(() => {});
  }, []);

  const filtered = search.trim()
    ? products.filter(p =>
        p.name?.toLowerCase().includes(search.toLowerCase()) ||
        p.sku?.toLowerCase().includes(search.toLowerCase())
      ).slice(0, 10)
    : [];

  const addProduct = (p) => {
    onChange([...parts, {
      name: p.name,
      qty: 1,
      unit_price: p.sell_price || 0,
      vat_rate: p.vat_rate ?? 20,
      product_id: p.id,
      asset_id: p.asset_id || undefined,
    }]);
    setSearch("");
    setShowDropdown(false);
  };

  const addManual = () => onChange([...parts, { name: "", qty: 1, unit_price: 0, vat_rate: 20 }]);

  const update = (i, field, value) => onChange(parts.map((r, idx) => idx === i ? { ...r, [field]: value } : r));
  const remove = (i) => onChange(parts.filter((_, idx) => idx !== i));

  const subtotal = Math.round(parts.reduce((s, r) => s + (parseFloat(r.qty) || 0) * (parseFloat(r.unit_price) || 0), 0) * 100) / 100;
  const vatTotal = Math.round(parts.reduce((s, r) => s + (parseFloat(r.qty) || 0) * (parseFloat(r.unit_price) || 0) * ((parseFloat(r.vat_rate) || 0) / 100), 0) * 100) / 100;

  return (
    <div className="space-y-3">
      {/* Product search */}
      <div className="relative" ref={searchRef}>
        <div className="flex items-center gap-2 bg-background border border-input rounded-md px-3 py-1.5">
          <Search className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
          <input
            value={search}
            onChange={e => { setSearch(e.target.value); setShowDropdown(true); }}
            onFocus={() => setShowDropdown(true)}
            onBlur={() => setTimeout(() => setShowDropdown(false), 150)}
            placeholder="Search products to add..."
            className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          {search && (
            <button onClick={() => { setSearch(""); setShowDropdown(false); }} className="text-muted-foreground hover:text-foreground">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {showDropdown && filtered.length > 0 && (
          <div className="absolute z-20 top-full mt-1 left-0 right-0 bg-popover border border-border rounded-lg shadow-lg overflow-hidden">
            {filtered.map(p => (
              <button key={p.id} onMouseDown={() => addProduct(p)}
                className="w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-accent text-left transition-colors">
                <div>
                  <span className="font-medium text-foreground">{p.name}</span>
                  {p.sku && <span className="ml-2 text-xs text-muted-foreground">SKU: {p.sku}</span>}
                  {p.product_type && <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{p.product_type}</span>}
                </div>
                <span className="text-sm font-semibold text-foreground ml-4 flex-shrink-0">£{(p.sell_price || 0).toFixed(2)}</span>
              </button>
            ))}
          </div>
        )}
        {showDropdown && search.trim() && filtered.length === 0 && (
          <div className="absolute z-20 top-full mt-1 left-0 right-0 bg-popover border border-border rounded-lg shadow-lg px-3 py-2 text-sm text-muted-foreground">
            No products found. Add manually below.
          </div>
        )}
      </div>

      {/* Line items table */}
      {parts.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-2">Description</th>
                <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-2 w-16">Qty</th>
                <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-2 w-24">Unit Price</th>
                <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-2 w-20">VAT %</th>
                <th className="text-left text-xs font-medium text-muted-foreground pb-2 w-20">Total</th>
                <th className="text-left text-xs font-medium text-muted-foreground pb-2 w-32">Parent Asset</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {parts.map((row, i) => {
                const lineTotal = Math.round((parseFloat(row.qty) || 0) * (parseFloat(row.unit_price) || 0) * 100) / 100;
                return (
                  <tr key={i} className="border-b border-border/50">
                    <td className="pr-2 py-1.5">
                      <input value={row.name} onChange={e => update(i, "name", e.target.value)} placeholder="Description"
                        className="w-full bg-background border border-input rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                    </td>
                    <td className="pr-2 py-1.5">
                      <input type="number" min="0" value={row.qty} onChange={e => update(i, "qty", e.target.value)}
                        className="w-full bg-background border border-input rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                    </td>
                    <td className="pr-2 py-1.5">
                      <input type="number" min="0" step="0.01" value={row.unit_price} onChange={e => update(i, "unit_price", e.target.value)}
                        className="w-full bg-background border border-input rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                    </td>
                    <td className="pr-2 py-1.5">
                      <select value={row.vat_rate} onChange={e => update(i, "vat_rate", parseFloat(e.target.value))}
                        className="w-full bg-background border border-input rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                        <option value={0}>0%</option>
                        <option value={5}>5%</option>
                        <option value={20}>20%</option>
                      </select>
                    </td>
                    <td className="py-1.5 text-sm text-foreground font-medium">£{lineTotal.toFixed(2)}</td>
                    <td className="pr-2 py-1.5">
                      <input type="text" value={row.asset_id || ""} onChange={e => update(i, "asset_id", e.target.value || undefined)} placeholder="Asset ID" className="w-full bg-background border border-input rounded px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                    </td>
                    <td className="py-1.5 pl-1">
                      <button onClick={() => remove(i)} className="text-muted-foreground hover:text-red-500 transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={addManual} className="gap-1 text-xs h-7">
          <Plus className="h-3.5 w-3.5" /> Add Line Manually
        </Button>
        {parts.length > 0 && (
          <>
            <Button size="sm" variant="outline" onClick={() => setShowAssetModal(true)} className="gap-1 text-xs h-7 text-blue-600 border-blue-300 hover:bg-blue-50">
              <Monitor className="h-3.5 w-3.5" /> Create Assets
            </Button>
            <Button size="sm" variant="outline" onClick={() => onChange(parts.map(p => ({ ...p, asset_id: undefined })))} className="gap-1 text-xs h-7 text-red-600 border-red-300 hover:bg-red-50">
              Clear Parent Assets
            </Button>
          </>
        )}
      </div>

      {showAssetModal && (
       <AddPartsAsAssetModal
         parts={parts}
         clientId={clientId}
         onClose={() => setShowAssetModal(false)}
         onSaved={(created, parentAsset) => {
           const updatedParts = parts.map((part, idx) => {
             if (!created[idx]) return part;
             // Only child products get the parent asset_id
             return created[idx].isParent ? part : { ...part, asset_id: parentAsset?.id };
           });
           onChange(updatedParts);
           setShowAssetModal(false);
         }}
       />
      )}

      {parts.length > 0 && (
        <div className="flex justify-end gap-6 text-sm border-t border-border pt-3">
          <span className="text-muted-foreground">Subtotal: <span className="font-medium text-foreground">£{subtotal.toFixed(2)}</span></span>
          <span className="text-muted-foreground">VAT: <span className="font-medium text-foreground">£{vatTotal.toFixed(2)}</span></span>
          <span className="text-muted-foreground">Total: <span className="font-bold text-foreground">£{(subtotal + vatTotal).toFixed(2)}</span></span>
        </div>
      )}
    </div>
  );
}
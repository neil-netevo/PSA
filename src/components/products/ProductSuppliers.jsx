import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Plus, Trash2, Star, ExternalLink, ChevronDown, ChevronRight } from "lucide-react";

const emptySupplier = () => ({
  name: "", part_code: "", cost_price: "", lead_time_days: "", min_order_qty: 1, url: "", notes: "", is_preferred: false
});

export default function ProductSuppliers({ product, setProduct, vendors }) {
  const suppliers = product.suppliers || [];
  const [expanded, setExpanded] = useState({});

  const update = (idx, field, value) => {
    const next = suppliers.map((s, i) => i === idx ? { ...s, [field]: value } : s);
    setProduct(p => ({ ...p, suppliers: next }));
  };

  const addRow = () => {
    const next = [...suppliers, emptySupplier()];
    setProduct(p => ({ ...p, suppliers: next }));
    setExpanded(e => ({ ...e, [next.length - 1]: true }));
  };

  const remove = (idx) => {
    setProduct(p => ({ ...p, suppliers: suppliers.filter((_, i) => i !== idx) }));
  };

  const setPreferred = (idx) => {
    const next = suppliers.map((s, i) => ({ ...s, is_preferred: i === idx }));
    setProduct(p => ({ ...p, suppliers: next, supplier: next[idx]?.name || p.supplier }));
  };

  const toggleExpand = (idx) => setExpanded(e => ({ ...e, [idx]: !e[idx] }));

  return (
    <div className="space-y-2">
      {suppliers.length === 0 && (
        <p className="text-sm text-muted-foreground italic">No suppliers added yet. Add a supplier to track part codes, pricing and lead times.</p>
      )}
      {suppliers.map((s, idx) => (
        <div key={idx} className={`border rounded-lg overflow-hidden ${s.is_preferred ? "border-blue-300 bg-blue-50/40 dark:bg-blue-900/10" : "border-border bg-background"}`}>
          {/* Collapsed header row */}
          <div className="flex items-center gap-2 px-3 py-2">
            <button onClick={() => toggleExpand(idx)} className="flex items-center gap-1.5 flex-1 min-w-0 text-left">
              {expanded[idx] ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />}
              <span className="text-sm font-medium text-foreground truncate">{s.name || <span className="text-muted-foreground italic">New Supplier</span>}</span>
              {s.part_code && <span className="text-xs text-muted-foreground font-mono ml-1 flex-shrink-0">· {s.part_code}</span>}
              {s.cost_price && <span className="text-xs text-green-600 font-medium flex-shrink-0 ml-1">· £{parseFloat(s.cost_price).toFixed(2)}</span>}
              {s.lead_time_days && <span className="text-xs text-muted-foreground flex-shrink-0 ml-1">· {s.lead_time_days}d lead</span>}
              {s.is_preferred && <span className="text-[10px] font-bold text-blue-600 bg-blue-100 dark:bg-blue-900/30 px-1.5 py-0.5 rounded-full flex-shrink-0 ml-1">PREFERRED</span>}
            </button>
            <button onClick={() => setPreferred(idx)} title="Set as preferred supplier"
              className={`flex-shrink-0 p-1 rounded transition-colors ${s.is_preferred ? "text-blue-500" : "text-muted-foreground hover:text-blue-400"}`}>
              <Star className={`h-3.5 w-3.5 ${s.is_preferred ? "fill-blue-500" : ""}`} />
            </button>
            {s.url && (
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex-shrink-0 text-muted-foreground hover:text-primary p-1" title="Open supplier product page">
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button onClick={() => remove(idx)} className="flex-shrink-0 text-muted-foreground hover:text-red-500 p-1">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Expanded detail */}
          {expanded[idx] && (
            <div className="px-3 pb-3 pt-1 border-t border-border space-y-3">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Supplier Name</label>
                  <select
                    value={s.name || ""}
                    onChange={e => update(idx, "name", e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8"
                  >
                    <option value="">— Select Supplier —</option>
                    {vendors.map(v => <option key={v.id} value={v.name}>{v.name}</option>)}
                    <option value="__custom__">Other (type below)</option>
                  </select>
                  {(s.name === "__custom__" || (!vendors.find(v => v.name === s.name) && s.name)) && (
                    <Input value={s.name === "__custom__" ? "" : s.name} onChange={e => update(idx, "name", e.target.value)}
                      placeholder="Supplier name..." className="h-8 text-sm mt-1" />
                  )}
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block font-medium">Supplier Part Code</label>
                  <Input value={s.part_code || ""} onChange={e => update(idx, "part_code", e.target.value)}
                    placeholder="e.g. ABC-12345" className="h-8 text-sm font-mono" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Cost Price (£)</label>
                  <Input type="number" step="0.01" value={s.cost_price || ""} onChange={e => update(idx, "cost_price", parseFloat(e.target.value) || "")}
                    placeholder="0.00" className="h-8 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Lead Time (days)</label>
                  <Input type="number" value={s.lead_time_days || ""} onChange={e => update(idx, "lead_time_days", parseInt(e.target.value) || "")}
                    placeholder="e.g. 3" className="h-8 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Min Order Qty</label>
                  <Input type="number" value={s.min_order_qty || 1} onChange={e => update(idx, "min_order_qty", parseInt(e.target.value) || 1)}
                    className="h-8 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Supplier Product URL</label>
                  <Input value={s.url || ""} onChange={e => update(idx, "url", e.target.value)}
                    placeholder="https://..." className="h-8 text-sm" />
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
                <Input value={s.notes || ""} onChange={e => update(idx, "notes", e.target.value)}
                  placeholder="Any notes about ordering from this supplier..." className="h-8 text-sm" />
              </div>
            </div>
          )}
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={addRow} className="gap-1.5 h-8 text-xs">
        <Plus className="h-3.5 w-3.5" /> Add Supplier
      </Button>
    </div>
  );
}
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Copy, Tag, Trash2, ChevronDown, Check } from "lucide-react";

const BOOL_FIELDS = [
  { key: "is_active",       label: "Active",          color: "text-green-700" },
  { key: "disabled",        label: "Disabled",        color: "text-orange-600" },
  { key: "maintain_stock",  label: "Maintain Stock",  color: "text-cyan-700" },
  { key: "taxable",         label: "Taxable",         color: "text-amber-700" },
  { key: "can_be_asset",    label: "Can be Asset",    color: "text-violet-700" },
  { key: "can_be_rmm",     label: "Can be RMM",      color: "text-indigo-700" },
];

// Compute the "mixed" state of a boolean field across selected products
function getFieldState(field, selectedProducts) {
  const trueCount = selectedProducts.filter(p => !!p[field]).length;
  if (trueCount === 0) return false;
  if (trueCount === selectedProducts.length) return true;
  return "mixed";
}

export default function BulkEditBar({
  selected, onClone, onClear, onDelete,
  onSetActive, onSetDisabled, onSetField,
  onSetCategory, onSetType, onSetSupplier, productTypes,
  products = [], vendors = [],
}) {
  const [showFields, setShowFields] = useState(false);
  const [saving, setSaving] = useState(false);

  // Local pending state: { field -> true | false | null (no change) }
  const [pending, setPending] = useState({});

  const selectedProducts = products.filter(p => selected.includes(p.id));

  const cycleField = (key) => {
    // cycle: no-change → true → false → no-change
    const cur = pending[key];
    if (cur === undefined || cur === null) setPending(s => ({ ...s, [key]: true }));
    else if (cur === true) setPending(s => ({ ...s, [key]: false }));
    else setPending(s => { const n = { ...s }; delete n[key]; return n; });
  };

  const applyChanges = async () => {
    setSaving(true);
    const entries = Object.entries(pending);
    for (const [field, val] of entries) {
      if (val === null || val === undefined) continue;
      if (field === "is_active") await onSetActive(val);
      else if (field === "disabled") await onSetDisabled(val);
      else await onSetField(field, val);
    }
    setPending({});
    setSaving(false);
  };

  const hasPending = Object.keys(pending).length > 0;

  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 bg-blue-600/10 border border-blue-600/30 rounded-lg">
      <span className="text-sm font-semibold text-blue-700">{selected.length} selected</span>

      {/* Boolean fields toggle panel */}
      <div className="relative">
        <Button
          size="sm" variant="outline"
          className="h-7 text-xs gap-1"
          onClick={() => setShowFields(v => !v)}
        >
          Set Flags <ChevronDown className="h-3 w-3" />
        </Button>
        {showFields && (
          <div className="absolute top-full mt-1 left-0 z-50 bg-card border border-border rounded-xl shadow-xl p-3 min-w-[220px]">
            <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wide">Toggle fields</p>
            {BOOL_FIELDS.map(({ key, label, color }) => {
              const val = pending[key];
              const isSet = val !== undefined && val !== null;
              return (
                <label key={key} className="flex items-center gap-3 py-1.5 cursor-pointer group">
                  {/* Three-state visual: no-change / ON / OFF */}
                  <button
                    type="button"
                    onClick={() => cycleField(key)}
                    className={`w-10 h-5 rounded-full border-2 flex items-center transition-all flex-shrink-0 relative
                      ${!isSet ? "bg-muted border-border" : val ? "bg-green-500 border-green-500" : "bg-red-400 border-red-400"}`}
                  >
                    <span className={`absolute w-3.5 h-3.5 rounded-full bg-white shadow transition-all
                      ${!isSet ? "left-0.5" : val ? "left-[calc(100%-18px)]" : "left-0.5"}`} />
                  </button>
                  <span className={`text-sm ${isSet ? (val ? "text-green-700 font-semibold" : "text-red-600 font-semibold") : "text-foreground"}`}>
                    {label}
                    {isSet && <span className="ml-1 text-xs opacity-70">{val ? "→ ON" : "→ OFF"}</span>}
                  </span>
                </label>
              );
            })}
            <div className="mt-3 pt-2 border-t border-border flex gap-2">
              <Button size="sm" className="h-7 text-xs flex-1 gap-1" disabled={!hasPending || saving} onClick={() => { applyChanges(); setShowFields(false); }}>
                <Check className="h-3 w-3" /> Apply
              </Button>
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setPending({}); setShowFields(false); }}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Category / Type */}
      <Button size="sm" variant="outline" className="h-7 text-xs text-purple-700 border-purple-300 hover:bg-purple-50" onClick={onSetCategory}>
        <Tag className="h-3.5 w-3.5 mr-1" /> Set Category
      </Button>
      <select onChange={e => { onSetType(e.target.value); e.target.value = ""; }} defaultValue=""
        className="h-7 text-xs bg-background border border-input rounded-md px-2 text-foreground cursor-pointer">
        <option value="" disabled>Set Type…</option>
        {productTypes.map(t => <option key={t} value={t}>{t}</option>)}
      </select>
      <select onChange={e => { onSetSupplier(e.target.value); e.target.value = ""; }} defaultValue=""
        className="h-7 text-xs bg-background border border-input rounded-md px-2 text-foreground cursor-pointer max-w-[160px]">
        <option value="" disabled>Set Supplier…</option>
        {vendors.map(v => <option key={v.id} value={v.name}>{v.name}</option>)}
      </select>

      {selected.length === 1 && (
        <Button size="sm" variant="outline" className="h-7 text-xs text-blue-600 border-blue-300 hover:bg-blue-50" onClick={onClone}>
          <Copy className="h-3.5 w-3.5 mr-1" /> Clone
        </Button>
      )}

      <Button size="sm" variant="outline" className="h-7 text-xs text-red-500 border-red-300 hover:bg-red-50" onClick={onDelete}>
        <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
      </Button>

      <button className="ml-auto text-xs text-muted-foreground hover:text-foreground" onClick={onClear}>Clear</button>
    </div>
  );
}
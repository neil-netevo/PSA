import { useState, useRef, useEffect } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

export default function CategoryTierSelector({ categories, value, onChange }) {
  const [open, setOpen] = useState(false);
  const [tier1, setTier1] = useState(null); // selected top-level category
  const [tier2, setTier2] = useState(null); // selected sub-category
  const ref = useRef();

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const allIds = categories.map(c => c.id);
  const isAll = value === null;
  const effectiveSelected = isAll ? allIds : value;

  // Get top-level categories (no parent_id)
  const topLevel = categories.filter(c => !c.parent_id);
  
  // Get sub-categories for selected top-level
  const subCats = tier1 ? categories.filter(c => c.parent_id === tier1) : [];
  
  // Get sub-sub-categories for selected sub-category
  const subSubCats = tier2 ? categories.filter(c => c.parent_id === tier2) : [];

  const toggle = (id) => {
    const current = isAll ? allIds : value;
    const next = current.includes(id) ? current.filter(x => x !== id) : [...current, id];
    onChange(next);
  };

  const toggleAll = () => {
    if (isAll || effectiveSelected.length === categories.length) {
      onChange([]);
    } else {
      onChange(null);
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
        <div className="absolute z-50 top-full mt-1 left-0 bg-card border border-border rounded-lg shadow-lg flex">
          {/* Tier 1: Top-level categories */}
          <div className="w-48 border-r border-border max-h-72 overflow-y-auto">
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
              {topLevel.map(cat => {
                const checked = isAll || effectiveSelected.includes(cat.id);
                const hasSubs = subCats.some(s => s.parent_id === cat.id) || categories.some(c => c.parent_id === cat.id);
                return (
                  <button
                    key={cat.id}
                    onClick={() => {
                      if (!hasSubs) {
                        toggle(cat.id);
                      } else {
                        setTier1(cat.id);
                        setTier2(null);
                      }
                    }}
                    className={`w-full text-left px-3 py-1.5 text-sm rounded flex items-center gap-2 ${
                      tier1 === cat.id ? "bg-muted font-medium text-foreground" : "hover:bg-muted"
                    }`}
                  >
                    {hasSubs ? (
                      <ChevronRight className={`h-4 w-4 text-muted-foreground flex-shrink-0 ${tier1 === cat.id ? "rotate-90" : ""}`} />
                    ) : (
                      <div className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${checked ? "bg-blue-600 border-blue-600" : "border-input"}`}>
                        {checked && <span className="text-white text-xs">✓</span>}
                      </div>
                    )}
                    <span className="truncate">{cat.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tier 2: Sub-categories */}
          {tier1 && (
            <div className="w-48 border-r border-border max-h-72 overflow-y-auto">
              <div className="p-1">
                <button
                  onClick={() => setTier2(null)}
                  className="w-full text-left px-3 py-1.5 text-sm rounded hover:bg-muted flex items-center gap-2 font-medium text-foreground"
                >
                  <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0 rotate-180" />
                  <span className="truncate">Back</span>
                </button>
                {subCats.map(cat => {
                  const checked = isAll || effectiveSelected.includes(cat.id);
                  const hasSubs = categories.some(c => c.parent_id === cat.id);
                  return (
                    <button
                      key={cat.id}
                      onClick={() => {
                        if (!hasSubs) {
                          toggle(cat.id);
                        } else {
                          setTier2(cat.id);
                        }
                      }}
                      className={`w-full text-left px-3 py-1.5 text-sm rounded flex items-center gap-2 ${
                        tier2 === cat.id ? "bg-muted font-medium text-foreground" : "hover:bg-muted"
                      }`}
                    >
                      {hasSubs ? (
                        <ChevronRight className={`h-4 w-4 text-muted-foreground flex-shrink-0 ${tier2 === cat.id ? "rotate-90" : ""}`} />
                      ) : (
                        <div className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${checked ? "bg-blue-600 border-blue-600" : "border-input"}`}>
                          {checked && <span className="text-white text-xs">✓</span>}
                        </div>
                      )}
                      <span className="truncate">{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tier 3: Sub-sub-categories */}
          {tier2 && (
            <div className="w-48 max-h-72 overflow-y-auto">
              <div className="p-1">
                <button
                  onClick={() => setTier2(null)}
                  className="w-full text-left px-3 py-1.5 text-sm rounded hover:bg-muted flex items-center gap-2 font-medium text-foreground"
                >
                  <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0 rotate-180" />
                  <span className="truncate">Back</span>
                </button>
                {subSubCats.map(cat => {
                  const checked = isAll || effectiveSelected.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      onClick={() => toggle(cat.id)}
                      className="w-full text-left px-3 py-1.5 text-sm rounded hover:bg-muted flex items-center gap-2"
                    >
                      <div className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${checked ? "bg-blue-600 border-blue-600" : "border-input"}`}>
                        {checked && <span className="text-white text-xs">✓</span>}
                      </div>
                      <span className="truncate">{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
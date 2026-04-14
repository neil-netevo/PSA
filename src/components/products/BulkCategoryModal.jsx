import { useState, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { X, Tag, ChevronRight } from "lucide-react";

export default function BulkCategoryModal({ selectedIds, categories, onClose, onSave }) {
  const [categoryId, setCategoryId] = useState("");
  const [subCategory, setSubCategory] = useState("");
  const [subSubCategory, setSubSubCategory] = useState("");
  const [loading, setLoading] = useState(false);

  const [applyCategory, setApplyCategory] = useState(false);
  const [applySubCat, setApplySubCat] = useState(false);
  const [applySubSubCat, setApplySubSubCat] = useState(false);

  const topLevel = useMemo(() => categories.filter(c => !c.parent_id), [categories]);

  // All L2 nodes across ALL top-level categories
  const allL2 = useMemo(() => categories.filter(c => c.parent_id && topLevel.some(t => t.id === c.parent_id)), [categories, topLevel]);

  // Filter L2 by selected category (if one is chosen), otherwise show all L2
  const l2Options = useMemo(() =>
    categoryId ? categories.filter(c => c.parent_id === categoryId) : allL2,
    [categoryId, categories, allL2]
  );

  // Find the selected L2 node by name within the relevant L2 options
  const selectedL2Node = useMemo(() => l2Options.find(c => c.name === subCategory), [l2Options, subCategory]);

  // L3 options: children of the selected L2 node
  const l3Options = useMemo(() =>
    selectedL2Node ? categories.filter(c => c.parent_id === selectedL2Node.id) : [],
    [selectedL2Node, categories]
  );

  const handleApply = async () => {
    if (!applyCategory && !applySubCat && !applySubSubCat) return;
    setLoading(true);
    const patch = {};
    if (applyCategory) patch.category_id = categoryId || null;
    if (applySubCat) patch.sub_category = subCategory || "";
    if (applySubSubCat) patch.sub_sub_category = subSubCategory || "";
    await Promise.all(selectedIds.map(id => base44.entities.Product.update(id, patch)));
    setLoading(false);
    onSave();
  };

  const noneApplied = !applyCategory && !applySubCat && !applySubSubCat;

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-card rounded-xl border border-border p-6 w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-blue-500" />
            <h3 className="font-semibold">Bulk Update Category</h3>
          </div>
          <button onClick={onClose}><X className="h-4 w-4 text-muted-foreground" /></button>
        </div>

        <p className="text-sm text-muted-foreground">
          Updating <strong>{selectedIds.length}</strong> product{selectedIds.length !== 1 ? "s" : ""}. Tick the fields you want to update.
        </p>

        {/* Category */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-sm font-medium cursor-pointer select-none">
            <input type="checkbox" checked={applyCategory} onChange={e => setApplyCategory(e.target.checked)} className="rounded" />
            Category
          </label>
          <select
            disabled={!applyCategory}
            value={categoryId}
            onChange={e => { setCategoryId(e.target.value); setSubCategory(""); setSubSubCategory(""); if (e.target.value) setApplyCategory(true); }}
            className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background disabled:opacity-40"
          >
            <option value="">— None / Clear —</option>
            {topLevel.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        {/* Sub-category */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-sm font-medium cursor-pointer select-none">
            <input type="checkbox" checked={applySubCat} onChange={e => setApplySubCat(e.target.checked)} className="rounded" />
            <ChevronRight className="h-3 w-3 text-muted-foreground" /> Sub-category
          </label>
          {l2Options.length > 0 ? (
            <select
              disabled={!applySubCat}
              value={subCategory}
              onChange={e => { setSubCategory(e.target.value); setSubSubCategory(""); if (e.target.value) setApplySubCat(true); }}
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background disabled:opacity-40"
            >
              <option value="">— None / Clear —</option>
              {l2Options.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          ) : (
            <input
              disabled={!applySubCat}
              value={subCategory}
              onChange={e => { setSubCategory(e.target.value); setSubSubCategory(""); if (e.target.value) setApplySubCat(true); }}
              placeholder="Sub-category name..."
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background disabled:opacity-40"
            />
          )}
        </div>

        {/* Sub-sub-category */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-sm font-medium cursor-pointer select-none">
            <input type="checkbox" checked={applySubSubCat} onChange={e => setApplySubSubCat(e.target.checked)} className="rounded" />
            <ChevronRight className="h-3 w-3 text-muted-foreground" />
            <ChevronRight className="h-3 w-3 text-muted-foreground -ml-2" /> Sub-sub-category
          </label>
          {l3Options.length > 0 ? (
            <select
              disabled={!applySubSubCat}
              value={subSubCategory}
              onChange={e => { setSubSubCategory(e.target.value); if (e.target.value) setApplySubSubCat(true); }}
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background disabled:opacity-40"
            >
              <option value="">— None / Clear —</option>
              {l3Options.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          ) : (
            <input
              disabled={!applySubSubCat}
              value={subSubCategory}
              onChange={e => { setSubSubCategory(e.target.value); if (e.target.value) setApplySubSubCat(true); }}
              placeholder={subCategory ? "Sub-sub-category name..." : "Select a sub-category first"}
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background disabled:opacity-40"
            />
          )}
        </div>

        <div className="flex gap-2 justify-end pt-2 border-t border-border">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleApply} disabled={loading || noneApplied} className="bg-blue-600 hover:bg-blue-700 text-white">
            {loading ? "Saving..." : `Apply to ${selectedIds.length} product${selectedIds.length !== 1 ? "s" : ""}`}
          </Button>
        </div>
      </div>
    </div>
  );
}
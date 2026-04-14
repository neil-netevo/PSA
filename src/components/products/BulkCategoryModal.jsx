import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { X, Tag, ChevronRight } from "lucide-react";

export default function BulkCategoryModal({ selectedIds, categories, onClose, onSave }) {
  const [categoryId, setCategoryId] = useState("");
  const [subCategory, setSubCategory] = useState("");
  const [subSubCategory, setSubSubCategory] = useState("");
  const [loading, setLoading] = useState(false);

  // Which fields to apply — user can opt-in to each
  const [applyCategory, setApplyCategory] = useState(false);
  const [applySubCat, setApplySubCat] = useState(false);
  const [applySubSubCat, setApplySubSubCat] = useState(false);

  const topLevel = categories.filter(c => !c.parent_id);
  const selectedCat = categories.find(c => c.id === categoryId);
  // L2 children of selected top-level category
  const l2 = categoryId ? categories.filter(c => c.parent_id === categoryId) : [];
  // L3 children based on matching sub_category name → find the L2 node
  const selectedL2 = l2.find(c => c.name === subCategory);
  const l3 = selectedL2 ? categories.filter(c => c.parent_id === selectedL2.id) : [];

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
          Updating <strong>{selectedIds.length}</strong> product{selectedIds.length !== 1 ? "s" : ""}. Tick a field to apply it.
        </p>

        {/* Category */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
            <input type="checkbox" checked={applyCategory} onChange={e => setApplyCategory(e.target.checked)} className="rounded" />
            Category
          </label>
          <select
            disabled={!applyCategory}
            value={categoryId}
            onChange={e => { setCategoryId(e.target.value); setSubCategory(""); setSubSubCategory(""); }}
            className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background disabled:opacity-50"
          >
            <option value="">— Clear / None —</option>
            {topLevel.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        {/* Sub-category */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
            <input type="checkbox" checked={applySubCat} onChange={e => setApplySubCat(e.target.checked)} className="rounded" />
            <ChevronRight className="h-3 w-3 text-muted-foreground" /> Sub-category
          </label>
          {l2.length > 0 ? (
            <select
              disabled={!applySubCat}
              value={subCategory}
              onChange={e => { setSubCategory(e.target.value); setSubSubCategory(""); }}
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background disabled:opacity-50"
            >
              <option value="">— Clear / None —</option>
              {l2.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          ) : (
            <input
              disabled={!applySubCat}
              value={subCategory}
              onChange={e => { setSubCategory(e.target.value); setSubSubCategory(""); }}
              placeholder="Sub-category name..."
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background disabled:opacity-50"
            />
          )}
        </div>

        {/* Sub-sub-category */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
            <input type="checkbox" checked={applySubSubCat} onChange={e => setApplySubSubCat(e.target.checked)} className="rounded" />
            <ChevronRight className="h-3 w-3 text-muted-foreground" /><ChevronRight className="h-3 w-3 text-muted-foreground -ml-2" /> Sub-sub-category
          </label>
          {l3.length > 0 ? (
            <select
              disabled={!applySubSubCat}
              value={subSubCategory}
              onChange={e => setSubSubCategory(e.target.value)}
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background disabled:opacity-50"
            >
              <option value="">— Clear / None —</option>
              {l3.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          ) : (
            <input
              disabled={!applySubSubCat}
              value={subSubCategory}
              onChange={e => setSubSubCategory(e.target.value)}
              placeholder="Sub-sub-category name..."
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background disabled:opacity-50"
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
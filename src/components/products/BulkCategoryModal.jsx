import { useState, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { X, Tag, ChevronRight } from "lucide-react";

export default function BulkCategoryModal({ selectedIds, categories, onClose, onSave }) {
  const [categoryId, setCategoryId] = useState("_nochange_");
  const [subCategory, setSubCategory] = useState("_nochange_");
  const [subSubCategory, setSubSubCategory] = useState("_nochange_");
  const [loading, setLoading] = useState(false);

  const topLevel = useMemo(() => categories.filter(c => !c.parent_id), [categories]);

  const l2Options = useMemo(() => {
    if (categoryId && categoryId !== "_nochange_" && categoryId !== "_clear_") {
      return categories.filter(c => c.parent_id === categoryId);
    }
    // Show all L2 options
    return categories.filter(c => c.parent_id && topLevel.some(t => t.id === c.parent_id));
  }, [categoryId, categories, topLevel]);

  const selectedL2Node = useMemo(() =>
    l2Options.find(c => c.name === subCategory),
    [l2Options, subCategory]
  );

  const l3Options = useMemo(() =>
    selectedL2Node ? categories.filter(c => c.parent_id === selectedL2Node.id) : [],
    [selectedL2Node, categories]
  );

  // When category changes, reset sub-levels
  const handleCategoryChange = (val) => {
    setCategoryId(val);
    setSubCategory("_nochange_");
    setSubSubCategory("_nochange_");
  };

  const handleSubCatChange = (val) => {
    setSubCategory(val);
    setSubSubCategory("_nochange_");
  };

  const handleApply = async () => {
    const patch = {};
    if (categoryId !== "_nochange_") patch.category_id = categoryId === "_clear_" ? null : categoryId;
    if (subCategory !== "_nochange_") patch.sub_category = subCategory === "_clear_" ? "" : subCategory;
    if (subSubCategory !== "_nochange_") patch.sub_sub_category = subSubCategory === "_clear_" ? "" : subSubCategory;

    if (Object.keys(patch).length === 0) return;

    setLoading(true);
    await Promise.all(selectedIds.map(id => base44.entities.Product.update(id, patch)));
    setLoading(false);
    onSave();
  };

  const nothingSelected = categoryId === "_nochange_" && subCategory === "_nochange_" && subSubCategory === "_nochange_";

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
          Updating <strong>{selectedIds.length}</strong> product{selectedIds.length !== 1 ? "s" : ""}. Leave a field as "— No change —" to skip it.
        </p>

        {/* Category */}
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Category</label>
          <select
            value={categoryId}
            onChange={e => handleCategoryChange(e.target.value)}
            className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background"
          >
            <option value="_nochange_">— No change —</option>
            <option value="_clear_">Clear category</option>
            {topLevel.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        {/* Sub-category */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-1 text-sm font-medium">
            <ChevronRight className="h-3 w-3 text-muted-foreground" /> Sub-category
          </label>
          {l2Options.length > 0 ? (
            <select
              value={subCategory}
              onChange={e => handleSubCatChange(e.target.value)}
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background"
            >
              <option value="_nochange_">— No change —</option>
              <option value="_clear_">Clear sub-category</option>
              {l2Options.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          ) : (
            <input
              value={subCategory === "_nochange_" ? "" : subCategory}
              onChange={e => handleSubCatChange(e.target.value || "_nochange_")}
              placeholder="Type sub-category name (leave blank to skip)..."
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background"
            />
          )}
        </div>

        {/* Sub-sub-category */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-1 text-sm font-medium">
            <ChevronRight className="h-3 w-3 text-muted-foreground" />
            <ChevronRight className="h-3 w-3 text-muted-foreground -ml-2" /> Sub-sub-category
          </label>
          {l3Options.length > 0 ? (
            <select
              value={subSubCategory}
              onChange={e => setSubSubCategory(e.target.value)}
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background"
            >
              <option value="_nochange_">— No change —</option>
              <option value="_clear_">Clear sub-sub-category</option>
              {l3Options.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          ) : (
            <input
              value={subSubCategory === "_nochange_" ? "" : subSubCategory}
              onChange={e => setSubSubCategory(e.target.value || "_nochange_")}
              placeholder="Type sub-sub-category name (leave blank to skip)..."
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background"
            />
          )}
        </div>

        <div className="flex gap-2 justify-end pt-2 border-t border-border">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleApply} disabled={loading || nothingSelected} className="bg-blue-600 hover:bg-blue-700 text-white">
            {loading ? "Saving..." : `Apply to ${selectedIds.length} product${selectedIds.length !== 1 ? "s" : ""}`}
          </Button>
        </div>
      </div>
    </div>
  );
}
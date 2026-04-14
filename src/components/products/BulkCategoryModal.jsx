import { useState, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { X, Tag, ChevronRight } from "lucide-react";

export default function BulkCategoryModal({ selectedIds, categories, onClose, onSave }) {
  const [l1Id, setL1Id] = useState("");
  const [l2Id, setL2Id] = useState("");
  const [l3Id, setL3Id] = useState("");
  const [loading, setLoading] = useState(false);

  const topLevel = useMemo(() => categories.filter(c => !c.parent_id), [categories]);
  const l2Options = useMemo(() => l1Id ? categories.filter(c => c.parent_id === l1Id) : [], [l1Id, categories]);
  const l3Options = useMemo(() => l2Id ? categories.filter(c => c.parent_id === l2Id) : [], [l2Id, categories]);

  const handleL1Change = (val) => { setL1Id(val); setL2Id(""); setL3Id(""); };
  const handleL2Change = (val) => { setL2Id(val); setL3Id(""); };

  // The category_id to save is the deepest selected level
  const effectiveCategoryId = l3Id || l2Id || l1Id;

  const handleApply = async () => {
    if (!effectiveCategoryId) return;
    setLoading(true);
    await Promise.all(selectedIds.map(id => base44.entities.Product.update(id, { category_id: effectiveCategoryId })));
    setLoading(false);
    onSave();
  };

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
          Updating <strong>{selectedIds.length}</strong> product{selectedIds.length !== 1 ? "s" : ""}. Select the category to apply.
        </p>

        {/* L1 */}
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Category</label>
          <select
            value={l1Id}
            onChange={e => handleL1Change(e.target.value)}
            className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background"
          >
            <option value="">— Select category —</option>
            {topLevel.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        {/* L2 */}
        {l1Id && (
          <div className="space-y-1.5">
            <label className="flex items-center gap-1 text-sm font-medium">
              <ChevronRight className="h-3 w-3 text-muted-foreground" /> Sub-category
            </label>
            {l2Options.length > 0 ? (
              <select
                value={l2Id}
                onChange={e => handleL2Change(e.target.value)}
                className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background"
              >
                <option value="">— None —</option>
                {l2Options.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            ) : (
              <p className="text-xs text-muted-foreground italic">No sub-categories for this category.</p>
            )}
          </div>
        )}

        {/* L3 */}
        {l2Id && (
          <div className="space-y-1.5">
            <label className="flex items-center gap-1 text-sm font-medium">
              <ChevronRight className="h-3 w-3 text-muted-foreground" />
              <ChevronRight className="h-3 w-3 text-muted-foreground -ml-2" /> Sub-sub-category
            </label>
            {l3Options.length > 0 ? (
              <select
                value={l3Id}
                onChange={e => setL3Id(e.target.value)}
                className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background"
              >
                <option value="">— None —</option>
                {l3Options.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            ) : (
              <p className="text-xs text-muted-foreground italic">No sub-sub-categories for this sub-category.</p>
            )}
          </div>
        )}

        {effectiveCategoryId && (
          <p className="text-xs text-blue-600 bg-blue-50 rounded-lg px-3 py-2">
            Will set category to: <strong>{categories.find(c => c.id === effectiveCategoryId)?.name}</strong>
          </p>
        )}

        <div className="flex gap-2 justify-end pt-2 border-t border-border">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleApply} disabled={loading || !effectiveCategoryId} className="bg-blue-600 hover:bg-blue-700 text-white">
            {loading ? "Saving..." : `Apply to ${selectedIds.length} product${selectedIds.length !== 1 ? "s" : ""}`}
          </Button>
        </div>
      </div>
    </div>
  );
}
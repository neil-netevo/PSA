import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Eye, EyeOff, Save } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function EPOSCategorySettings() {
  const [categories, setCategories] = useState([]);
  const [hiddenIds, setHiddenIds] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    Promise.all([
      base44.entities.ProductCategory.list("name"),
      base44.entities.AppSetting.filter({ key: "epos_hidden_categories" }),
    ]).then(([cats, settings]) => {
      setCategories(cats);
      if (settings[0]?.value) {
        try {
          setHiddenIds(new Set(JSON.parse(settings[0].value)));
        } catch {}
      }
      setLoading(false);
    });
  }, []);

  // Only show top-level (L1) categories — hiding an L1 hides all its children too
  const l1Categories = categories.filter(c => !c.parent_id);

  const toggle = (id) => {
    setHiddenIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setSaved(false);
  };

  const save = async () => {
    setSaving(true);
    const existing = await base44.entities.AppSetting.filter({ key: "epos_hidden_categories" });
    const value = JSON.stringify([...hiddenIds]);
    if (existing[0]) {
      await base44.entities.AppSetting.update(existing[0].id, { value });
    } else {
      await base44.entities.AppSetting.create({ key: "epos_hidden_categories", value, category: "epos" });
    }
    setSaving(false);
    setSaved(true);
  };

  if (loading) return <div className="text-sm text-muted-foreground">Loading...</div>;

  return (
    <div className="max-w-lg">
      <h2 className="text-lg font-semibold text-foreground mb-1">EPOS Categories</h2>
      <p className="text-sm text-muted-foreground mb-4">
        Choose which top-level categories are visible in the EPOS. Hidden categories (and their sub-categories) won't appear in the category bar.
      </p>

      <div className="bg-card border border-border rounded-xl overflow-hidden mb-4">
        {l1Categories.length === 0 && (
          <p className="text-sm text-muted-foreground p-4">No categories found. Add categories first.</p>
        )}
        {l1Categories.map((cat, idx) => {
          const isHidden = hiddenIds.has(cat.id);
          return (
            <div key={cat.id}
              className={`flex items-center justify-between px-4 py-3 ${idx < l1Categories.length - 1 ? "border-b border-border/60" : ""}`}>
              <div>
                <p className={`text-sm font-medium ${isHidden ? "text-muted-foreground line-through" : "text-foreground"}`}>
                  {cat.name}
                </p>
              </div>
              <button
                onClick={() => toggle(cat.id)}
                className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border transition-colors ${
                  isHidden
                    ? "border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
                    : "border-green-200 bg-green-50 text-green-700 hover:bg-green-100"
                }`}>
                {isHidden ? <><EyeOff className="h-3.5 w-3.5" /> Hidden</> : <><Eye className="h-3.5 w-3.5" /> Visible</>}
              </button>
            </div>
          );
        })}
      </div>

      <Button onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white">
        <Save className="h-4 w-4 mr-1" />
        {saving ? "Saving..." : saved ? "Saved!" : "Save Changes"}
      </Button>
    </div>
  );
}
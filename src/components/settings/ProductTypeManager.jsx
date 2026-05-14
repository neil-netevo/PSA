import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DEFAULT_TYPES = ["Physical", "Service", "Software", "Part", "Consumable"];
const SETTING_KEY = "product_types";

export default function ProductTypeManager() {
  const [types, setTypes] = useState([]);
  const [newType, setNewType] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [settingId, setSettingId] = useState(null);

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: SETTING_KEY }).then(results => {
      if (results[0]) {
        setSettingId(results[0].id);
        setTypes(JSON.parse(results[0].value || "[]"));
      } else {
        setTypes([...DEFAULT_TYPES]);
      }
      setLoading(false);
    });
  }, []);

  const save = async () => {
    setSaving(true);
    const value = JSON.stringify(types);
    if (settingId) {
      await base44.entities.AppSetting.update(settingId, { key: SETTING_KEY, value });
    } else {
      const created = await base44.entities.AppSetting.create({ key: SETTING_KEY, value, category: "products" });
      setSettingId(created.id);
    }
    setSaving(false);
    alert("Product types saved!");
  };

  const add = () => {
    const trimmed = newType.trim();
    if (!trimmed || types.includes(trimmed)) return;
    setTypes(t => [...t, trimmed]);
    setNewType("");
  };

  const remove = (idx) => setTypes(t => t.filter((_, i) => i !== idx));

  if (loading) return <div className="text-muted-foreground text-sm">Loading...</div>;

  return (
    <div className="max-w-lg">
      <h2 className="text-lg font-semibold text-foreground mb-1">Product Types</h2>
      <p className="text-sm text-muted-foreground mb-4">Manage the list of product types available when creating or editing products.</p>

      <div className="flex gap-2 mb-4">
        <Input
          value={newType}
          onChange={e => setNewType(e.target.value)}
          onKeyDown={e => e.key === "Enter" && add()}
          placeholder="New product type..."
          className="flex-1"
        />
        <Button onClick={add} size="sm" className="bg-blue-600 hover:bg-blue-700 text-white">
          <Plus className="h-4 w-4 mr-1" /> Add
        </Button>
      </div>

      <div className="space-y-2 mb-4">
        {types.map((type, idx) => (
          <div key={idx} className="flex items-center justify-between px-4 py-2.5 bg-card border border-border rounded-lg">
            <span className="text-sm text-foreground">{type}</span>
            <button onClick={() => remove(idx)} className="text-muted-foreground hover:text-red-500 transition-colors">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        {types.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-4">No product types defined.</p>
        )}
      </div>

      <Button onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white">
        <Save className="h-4 w-4 mr-1" /> {saving ? "Saving..." : "Save Product Types"}
      </Button>
    </div>
  );
}
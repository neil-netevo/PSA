import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Save, Factory } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ManufacturerSettings() {
  const [manufacturers, setManufacturers] = useState([]);
  const [newName, setNewName] = useState("");
  const [settingId, setSettingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "manufacturers" }).then(rows => {
      if (rows[0]) {
        setSettingId(rows[0].id);
        try { setManufacturers(JSON.parse(rows[0].value) || []); } catch { setManufacturers([]); }
      }
      setLoading(false);
    });
  }, []);

  const add = () => {
    const name = newName.trim();
    if (!name || manufacturers.includes(name)) return;
    setManufacturers(prev => [...prev.sort ? [...prev, name].sort((a, b) => a.localeCompare(b)) : [...prev, name]]);
    setNewName("");
  };

  const remove = (name) => setManufacturers(prev => prev.filter(x => x !== name));

  const save = async () => {
    setSaving(true);
    const value = JSON.stringify([...manufacturers].sort((a, b) => a.localeCompare(b)));
    if (settingId) {
      await base44.entities.AppSetting.update(settingId, { value });
    } else {
      const r = await base44.entities.AppSetting.create({ key: "manufacturers", category: "products", value });
      setSettingId(r.id);
    }
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  if (loading) return <div className="flex justify-center py-6"><div className="h-5 w-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="bg-card border border-border rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Factory className="h-4 w-4 text-blue-500" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">Manufacturers</h3>
            <p className="text-xs text-muted-foreground mt-0.5">Common manufacturers available as a dropdown when adding products or assets.</p>
          </div>
        </div>
        <Button onClick={save} disabled={saving} size="sm" className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
          <Save className="h-3.5 w-3.5" />
          {saved ? "Saved!" : saving ? "Saving..." : "Save"}
        </Button>
      </div>

      <div className="flex gap-2">
        <Input
          value={newName}
          onChange={e => setNewName(e.target.value)}
          onKeyDown={e => e.key === "Enter" && add()}
          placeholder="e.g. Apple, Dell, HP..."
          className="flex-1"
        />
        <Button variant="outline" size="sm" onClick={add} className="gap-1">
          <Plus className="h-4 w-4" /> Add
        </Button>
      </div>

      {manufacturers.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {[...manufacturers].sort((a, b) => a.localeCompare(b)).map(name => (
            <div key={name} className="flex items-center gap-1.5 bg-muted rounded-lg px-3 py-1.5 text-sm text-foreground">
              <span>{name}</span>
              <button onClick={() => remove(name)} className="text-muted-foreground hover:text-red-500 ml-1">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground italic">No manufacturers added yet.</p>
      )}
    </div>
  );
}
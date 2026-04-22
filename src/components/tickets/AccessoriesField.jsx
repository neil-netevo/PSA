import { useState } from "react";
import { Package, Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";

const PRESET_ACCESSORIES = [
  { key: "charger", label: "Charger" },
  { key: "mouse", label: "Mouse" },
  { key: "keyboard", label: "Keyboard" },
  { key: "cables", label: "Cables" },
  { key: "power_supply", label: "Power Supply" },
  { key: "stylus", label: "Stylus / Pen" },
];

const BAG_OPTIONS = [
  { value: "", label: "No bag" },
  { value: "laptop_bag", label: "Laptop Bag" },
  { value: "backpack", label: "Backpack" },
  { value: "plastic_bag", label: "Plastic Bag" },
  { value: "other_bag", label: "Other Bag" },
];

export default function AccessoriesField({ value = {}, onChange }) {
  const [customItem, setCustomItem] = useState("");

  const accessories = value.accessories || [];
  const bag = value.bag || "";
  const notes = value.notes || "";

  const update = (patch) => onChange({ ...value, ...patch });

  const toggleAccessory = (key) => {
    const next = accessories.includes(key)
      ? accessories.filter(a => a !== key)
      : [...accessories, key];
    update({ accessories: next });
  };

  const addCustom = () => {
    const trimmed = customItem.trim();
    if (!trimmed || accessories.includes(trimmed)) return;
    update({ accessories: [...accessories, trimmed] });
    setCustomItem("");
  };

  const removeAccessory = (key) => {
    update({ accessories: accessories.filter(a => a !== key) });
  };

  const isPreset = (key) => PRESET_ACCESSORIES.some(p => p.key === key);

  return (
    <div className="space-y-3">
      {/* Bag */}
      <div>
        <label className="text-xs font-medium text-muted-foreground mb-1 block">Bag / Carrying Case</label>
        <select
          value={bag}
          onChange={e => update({ bag: e.target.value })}
          className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
        >
          {BAG_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      {/* Preset accessories */}
      <div>
        <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Accessories Left</label>
        <div className="flex flex-wrap gap-2">
          {PRESET_ACCESSORIES.map(p => {
            const active = accessories.includes(p.key);
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => toggleAccessory(p.key)}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                  active
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-background text-muted-foreground border-input hover:border-blue-400 hover:text-foreground"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom items */}
      <div className="flex gap-2">
        <Input
          value={customItem}
          onChange={e => setCustomItem(e.target.value)}
          onKeyDown={e => e.key === "Enter" && (e.preventDefault(), addCustom())}
          placeholder="Add other item..."
          className="h-7 text-xs bg-background flex-1"
        />
        <button
          type="button"
          onClick={addCustom}
          className="flex items-center gap-1 px-2 py-1 rounded-md bg-muted border border-input text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
      </div>

      {/* Non-preset custom items */}
      {accessories.filter(a => !isPreset(a)).length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {accessories.filter(a => !isPreset(a)).map(a => (
            <span key={a} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-xs text-foreground border border-border">
              {a}
              <button type="button" onClick={() => removeAccessory(a)} className="text-muted-foreground hover:text-red-500">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Notes */}
      <div>
        <label className="text-xs font-medium text-muted-foreground mb-1 block">Accessories Notes</label>
        <textarea
          value={notes}
          onChange={e => update({ notes: e.target.value })}
          rows={2}
          placeholder="e.g. charger has frayed cable, bag has name tag..."
          className="w-full rounded-md bg-background border border-input text-foreground text-xs px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
        />
      </div>
    </div>
  );
}
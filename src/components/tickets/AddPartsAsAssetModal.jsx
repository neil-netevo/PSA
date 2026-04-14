import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { X, Monitor, CheckSquare, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ASSET_TYPES = ["Desktop", "Laptop", "Server", "Network Device", "Printer", "Mobile", "Tablet", "Monitor", "Phone System", "Other"];

export default function AddPartsAsAssetModal({ parts, clientId, onClose, onSaved }) {
  const eligibleParts = parts.filter(p => p.name?.trim());

  // Per-item config: { selected, assetType, assetTag, location }
  const [items, setItems] = useState(
    eligibleParts.map(p => ({ selected: true, assetType: "Other", assetTag: "", location: "" }))
  );

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState([]);

  const toggleItem = (i) => setItems(prev => prev.map((it, idx) => idx === i ? { ...it, selected: !it.selected } : it));
  const updateItem = (i, field, val) => setItems(prev => prev.map((it, idx) => idx === i ? { ...it, [field]: val } : it));

  const selectedCount = items.filter(it => it.selected).length;

  const handleSave = async () => {
    const toCreate = eligibleParts
      .map((p, i) => ({ part: p, cfg: items[i] }))
      .filter(({ cfg }) => cfg.selected);
    if (!toCreate.length) return;
    setSaving(true);
    const created = await Promise.all(toCreate.map(({ part, cfg }) =>
      base44.entities.Asset.create({
        name: part.name,
        asset_type: cfg.assetType,
        asset_tag: cfg.assetTag || undefined,
        location: cfg.location || undefined,
        client_id: clientId || undefined,
        status: "Active",
        product_id: part.product_id || undefined,
      })
    ));
    setSaved(created.map(a => a.name));
    setSaving(false);
    onSaved && onSaved(created);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Monitor className="h-4 w-4 text-blue-500" /> Add Items as Assets
          </h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>

        {saved.length > 0 ? (
          <div className="p-6 space-y-3 text-center">
            <p className="text-green-600 font-medium">✓ {saved.length} asset{saved.length !== 1 ? "s" : ""} created:</p>
            <ul className="text-sm text-foreground space-y-1">
              {saved.map((n, i) => <li key={i} className="bg-muted rounded px-3 py-1">{n}</li>)}
            </ul>
            <Button onClick={onClose} className="mt-2">Done</Button>
          </div>
        ) : (
          <>
            <div className="p-5 space-y-2 max-h-[65vh] overflow-y-auto">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-3">Select items and configure each asset</p>

              {eligibleParts.map((p, i) => {
                const cfg = items[i];
                return (
                  <div key={i} className={`rounded-lg border transition-colors ${cfg.selected ? "border-blue-400 dark:border-blue-500/50 bg-blue-50/50 dark:bg-blue-500/5" : "border-border bg-background"}`}>
                    {/* Row header: checkbox + name */}
                    <button
                      onClick={() => toggleItem(i)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 text-left"
                    >
                      {cfg.selected
                        ? <CheckSquare className="h-4 w-4 text-blue-500 flex-shrink-0" />
                        : <Square className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
                      <span className="flex-1 text-sm font-medium text-foreground">{p.name}</span>
                      {p.qty > 1 && <span className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded">x{p.qty}</span>}
                    </button>

                    {/* Expanded config when selected */}
                    {cfg.selected && (
                      <div className="grid grid-cols-3 gap-2 px-3 pb-3">
                        <div>
                          <label className="text-xs text-muted-foreground mb-1 block">Asset Type</label>
                          <select
                            value={cfg.assetType}
                            onChange={e => updateItem(i, "assetType", e.target.value)}
                            className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
                          >
                            {ASSET_TYPES.map(t => <option key={t}>{t}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="text-xs text-muted-foreground mb-1 block">Asset Tag</label>
                          <Input
                            value={cfg.assetTag}
                            onChange={e => updateItem(i, "assetTag", e.target.value)}
                            placeholder="e.g. AST-001"
                            className="h-7 text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-muted-foreground mb-1 block">Location</label>
                          <Input
                            value={cfg.location}
                            onChange={e => updateItem(i, "location", e.target.value)}
                            placeholder="e.g. Office"
                            className="h-7 text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 px-5 py-4 border-t border-border">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={handleSave} disabled={saving || selectedCount === 0} className="bg-blue-600 hover:bg-blue-700">
                {saving ? "Creating..." : `Create ${selectedCount} Asset${selectedCount !== 1 ? "s" : ""}`}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Monitor, CheckSquare, Square, Plus, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ASSET_TYPES = ["Desktop", "Laptop", "Server", "Network Device", "Printer", "Mobile", "Tablet", "Monitor", "Phone System", "Other"];

export default function AddPartsAsAssetModal({ parts, clientId, onClose, onSaved }) {
  const eligibleParts = parts.filter(p => p.name?.trim());

  // Per-item config: { selected, mode: "create"|"link", assetType, assetTag, location, linkedAssetId, isParent }
  const [items, setItems] = useState(
    eligibleParts.map((p, idx) => ({ selected: true, mode: "create", assetType: "Other", assetTag: "", location: "", linkedAssetId: "", isParent: idx === 0 }))
  );

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState([]);
  const [existingAssets, setExistingAssets] = useState([]);
  const [loadingAssets, setLoadingAssets] = useState(true);

  // Fetch existing assets for this client
  useEffect(() => {
    const load = async () => {
      try {
        const assets = await base44.entities.Asset.filter({ client_id: clientId });
        setExistingAssets(assets);
      } catch (err) {
        console.error("Failed to load assets:", err);
      } finally {
        setLoadingAssets(false);
      }
    };
    if (clientId) load();
  }, [clientId]);

  const toggleItem = (i) => setItems(prev => prev.map((it, idx) => idx === i ? { ...it, selected: !it.selected } : it));
  const updateItem = (i, field, val) => setItems(prev => prev.map((it, idx) => idx === i ? { ...it, [field]: val } : it));

  const selectedCount = items.filter(it => it.selected).length;

  const handleSave = async () => {
    const toCreate = eligibleParts
      .map((p, i) => ({ part: p, cfg: items[i] }))
      .filter(({ cfg }) => cfg.selected);
    if (!toCreate.length) return;
    setSaving(true);

    const created = await Promise.all(toCreate.map(async ({ part, cfg }) => {
      if (cfg.mode === "link" && cfg.linkedAssetId) {
        return { name: part.name, id: cfg.linkedAssetId, asset_id: cfg.linkedAssetId, isParent: cfg.isParent };
      } else {
        return base44.entities.Asset.create({
          name: part.name,
          asset_type: cfg.assetType,
          asset_tag: cfg.assetTag || undefined,
          location: cfg.location || undefined,
          client_id: clientId || undefined,
          status: "Active",
          product_id: part.product_id || undefined,
        }).then(a => ({ ...a, isParent: cfg.isParent }));
      }
    }));

    // Find the parent asset
    const parentAsset = created.find(a => a.isParent);
    
    setSaved(created.map(a => a.name));
    setSaving(false);
    onSaved && onSaved(created, parentAsset);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Monitor className="h-4 w-4 text-blue-500" /> Add Items to Assets
          </h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>

        {saved.length > 0 ? (
          <div className="p-6 space-y-3 text-center">
            <p className="text-green-600 font-medium">✓ {saved.length} item{saved.length !== 1 ? "s" : ""} processed:</p>
            <ul className="text-sm text-foreground space-y-1">
              {saved.map((n, i) => <li key={i} className="bg-muted rounded px-3 py-1">{n}</li>)}
            </ul>
            <Button onClick={onClose} className="mt-2">Done</Button>
          </div>
        ) : (
          <>
            <div className="p-5 space-y-2 max-h-[65vh] overflow-y-auto">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-3">Select items and choose to create or link to asset</p>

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
                      {cfg.selected && cfg.isParent && <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 dark:bg-green-600/30 dark:text-green-300 flex-shrink-0 font-medium">Parent</span>}
                    </button>

                    {/* Expanded config when selected */}
                    {cfg.selected && (
                      <div className="px-3 pb-3 space-y-2">
                        {/* Parent checkbox */}
                        {eligibleParts.filter((_, idx) => items[idx].selected).length > 1 && (
                          <label className="flex items-center gap-2 p-2 rounded-md bg-muted/50">
                            <input
                              type="checkbox"
                              checked={cfg.isParent}
                              onChange={e => {
                                if (e.target.checked) {
                                  setItems(prev => prev.map((it, idx) => ({ ...it, isParent: idx === i })));
                                }
                              }}
                              className="rounded w-4 h-4"
                            />
                            <span className="text-xs font-medium text-foreground">This is the parent asset (others will link to it)</span>
                          </label>
                        )}
                        
                        {/* Mode toggle */}
                        <div className="flex gap-2">
                          <button
                            onClick={() => updateItem(i, "mode", "create")}
                            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs rounded-md transition-colors ${cfg.mode === "create" ? "bg-blue-500 text-white" : "bg-muted text-muted-foreground hover:bg-muted/80"}`}
                          >
                            <Plus className="h-3 w-3" /> Create New
                          </button>
                          <button
                            onClick={() => updateItem(i, "mode", "link")}
                            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs rounded-md transition-colors ${cfg.mode === "link" ? "bg-blue-500 text-white" : "bg-muted text-muted-foreground hover:bg-muted/80"}`}
                          >
                            <Link2 className="h-3 w-3" /> Link to Existing
                          </button>
                        </div>

                        {/* Create new mode */}
                        {cfg.mode === "create" && (
                          <div className="grid grid-cols-3 gap-2">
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

                        {/* Link to existing mode */}
                        {cfg.mode === "link" && (
                          <div>
                            <label className="text-xs text-muted-foreground mb-1 block">Select Asset</label>
                            {loadingAssets ? (
                              <p className="text-xs text-muted-foreground">Loading assets...</p>
                            ) : existingAssets.length === 0 ? (
                              <p className="text-xs text-destructive">No assets available. Create a new one instead.</p>
                            ) : (
                              <select
                                value={cfg.linkedAssetId}
                                onChange={e => updateItem(i, "linkedAssetId", e.target.value)}
                                className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
                              >
                                <option value="">-- Choose an asset --</option>
                                {existingAssets.map(asset => (
                                  <option key={asset.id} value={asset.id}>
                                    {asset.name} {asset.asset_tag ? `(${asset.asset_tag})` : ""}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 px-5 py-4 border-t border-border">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={handleSave} disabled={saving || selectedCount === 0} className="bg-blue-600 hover:bg-blue-700">
                {saving ? "Processing..." : `Process ${selectedCount} Item${selectedCount !== 1 ? "s" : ""}`}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { X, Monitor, CheckSquare, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ASSET_TYPES = ["Desktop", "Laptop", "Server", "Network Device", "Printer", "Mobile", "Tablet", "Monitor", "Phone System", "Other"];

export default function AddPartsAsAssetModal({ parts, clientId, onClose, onSaved }) {
  const eligibleParts = parts.filter(p => p.name?.trim());
  const [selected, setSelected] = useState(new Set(eligibleParts.map((_, i) => i)));
  const [assetType, setAssetType] = useState("Other");
  const [assetTag, setAssetTag] = useState("");
  const [location, setLocation] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState([]);

  const toggle = (i) => setSelected(s => {
    const n = new Set(s);
    n.has(i) ? n.delete(i) : n.add(i);
    return n;
  });

  const handleSave = async () => {
    const toCreate = eligibleParts.filter((_, i) => selected.has(i));
    if (!toCreate.length) return;
    setSaving(true);
    const created = await Promise.all(toCreate.map(p =>
      base44.entities.Asset.create({
        name: p.name,
        asset_type: assetType,
        asset_tag: assetTag || undefined,
        location: location || undefined,
        client_id: clientId || undefined,
        status: "Active",
        product_id: p.product_id || undefined,
      })
    ));
    setSaved(created.map(a => a.name));
    setSaving(false);
    onSaved && onSaved(created);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Monitor className="h-4 w-4 text-blue-500" /> Add Parts as Assets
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
            <div className="p-5 space-y-4">
              {/* Part selection */}
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">Select parts to convert</p>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {eligibleParts.map((p, i) => (
                    <button key={i} onClick={() => toggle(i)}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg border text-left transition-colors ${selected.has(i) ? "bg-blue-50 border-blue-300 dark:bg-blue-500/10 dark:border-blue-500/30" : "bg-background border-border hover:bg-muted"}`}>
                      {selected.has(i)
                        ? <CheckSquare className="h-4 w-4 text-blue-500 flex-shrink-0" />
                        : <Square className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
                      <span className="flex-1 text-sm text-foreground">{p.name}</span>
                      {p.qty > 1 && <span className="text-xs text-muted-foreground">x{p.qty}</span>}
                    </button>
                  ))}
                </div>
              </div>

              {/* Asset settings */}
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Asset Type</label>
                  <select value={assetType} onChange={e => setAssetType(e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                    {ASSET_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Asset Tag (optional)</label>
                  <Input value={assetTag} onChange={e => setAssetTag(e.target.value)} placeholder="e.g. AST-001" className="h-8 text-sm" />
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Location (optional)</label>
                  <Input value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. Office, Server Room" className="h-8 text-sm" />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-4 border-t border-border">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={handleSave} disabled={saving || selected.size === 0} className="bg-blue-600 hover:bg-blue-700">
                {saving ? "Creating..." : `Create ${selected.size} Asset${selected.size !== 1 ? "s" : ""}`}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
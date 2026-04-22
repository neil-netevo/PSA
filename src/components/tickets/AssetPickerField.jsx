import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Monitor, Plus, X, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ASSET_TYPES = ["Desktop", "Laptop", "Server", "Network Device", "Printer", "Mobile", "Tablet", "Monitor", "Phone System", "Other"];

export default function AssetPickerField({ clientId, assetId, onAssetChange }) {
  const [assets, setAssets] = useState([]);
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [mode, setMode] = useState("select"); // "select" | "new"
  const [newAsset, setNewAsset] = useState({ name: "", asset_type: "Laptop", manufacturer: "", model: "", serial_number: "" });

  useEffect(() => {
    if (clientId) {
      base44.entities.Asset.filter({ client_id: clientId })
        .then(a => {
          setAssets(a);
          if (assetId) {
            const found = a.find(x => x.id === assetId);
            if (found) setSelectedAsset(found);
          }
        })
        .catch(() => {});
    } else {
      setAssets([]);
      setSelectedAsset(null);
    }
  }, [clientId]);

  // If assetId prop changes externally (e.g. editing existing ticket)
  useEffect(() => {
    if (assetId && assets.length > 0) {
      const found = assets.find(x => x.id === assetId);
      if (found) setSelectedAsset(found);
    }
  }, [assetId, assets]);

  const handleSelectChange = (e) => {
    const val = e.target.value;
    if (val === "__new__") {
      setMode("new");
      setSelectedAsset(null);
      onAssetChange(null, null);
    } else if (val === "") {
      setSelectedAsset(null);
      setMode("select");
      onAssetChange(null, null);
    } else {
      const asset = assets.find(a => a.id === val);
      setSelectedAsset(asset || null);
      setMode("select");
      onAssetChange(val, null);
    }
  };

  const handleNewAssetField = (k, v) => {
    const updated = { ...newAsset, [k]: v };
    setNewAsset(updated);
    onAssetChange(null, updated);
  };

  const clearNew = () => {
    setMode("select");
    setNewAsset({ name: "", asset_type: "Laptop", manufacturer: "", model: "", serial_number: "" });
    onAssetChange(null, null);
  };

  if (!clientId) {
    return <p className="text-xs text-muted-foreground italic">Select a client first</p>;
  }

  return (
    <div className="space-y-2">
      {mode === "select" && (
        <select
          value={selectedAsset?.id || ""}
          onChange={handleSelectChange}
          className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
        >
          <option value="">— No asset —</option>
          {assets.map(a => (
            <option key={a.id} value={a.id}>
              {a.name} {a.asset_type ? `(${a.asset_type})` : ""} {a.serial_number ? `· ${a.serial_number}` : ""}
            </option>
          ))}
          <option value="__new__">+ Enter new asset details</option>
        </select>
      )}

      {selectedAsset && mode === "select" && (
        <div className="flex items-center gap-2 px-2.5 py-1.5 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-500/30 rounded-md text-xs text-blue-700 dark:text-blue-300">
          <Monitor className="h-3.5 w-3.5 flex-shrink-0" />
          <span className="font-medium">{selectedAsset.name}</span>
          {selectedAsset.manufacturer && <span className="text-blue-500">· {selectedAsset.manufacturer}</span>}
          {selectedAsset.model && <span className="text-blue-500">{selectedAsset.model}</span>}
          {selectedAsset.serial_number && <span className="text-muted-foreground">S/N: {selectedAsset.serial_number}</span>}
        </div>
      )}

      {mode === "new" && (
        <div className="border border-border rounded-lg p-3 space-y-2 bg-muted/40">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-medium text-foreground flex items-center gap-1.5"><Plus className="h-3.5 w-3.5 text-blue-500" />New Asset Details</span>
            <button onClick={clearNew} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2">
              <label className="text-[10px] text-muted-foreground mb-0.5 block">Device Name *</label>
              <Input value={newAsset.name} onChange={e => handleNewAssetField("name", e.target.value)} placeholder="e.g. John's Laptop" className="h-7 text-xs bg-background" />
            </div>
            <div>
              <label className="text-[10px] text-muted-foreground mb-0.5 block">Type</label>
              <select value={newAsset.asset_type} onChange={e => handleNewAssetField("asset_type", e.target.value)}
                className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2 py-1 h-7 focus:outline-none focus:ring-1 focus:ring-ring">
                {ASSET_TYPES.map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-muted-foreground mb-0.5 block">Manufacturer</label>
              <Input value={newAsset.manufacturer} onChange={e => handleNewAssetField("manufacturer", e.target.value)} placeholder="e.g. Dell" className="h-7 text-xs bg-background" />
            </div>
            <div>
              <label className="text-[10px] text-muted-foreground mb-0.5 block">Model</label>
              <Input value={newAsset.model} onChange={e => handleNewAssetField("model", e.target.value)} placeholder="e.g. XPS 15" className="h-7 text-xs bg-background" />
            </div>
            <div>
              <label className="text-[10px] text-muted-foreground mb-0.5 block">Serial Number</label>
              <Input value={newAsset.serial_number} onChange={e => handleNewAssetField("serial_number", e.target.value)} placeholder="S/N..." className="h-7 text-xs bg-background" />
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground">Asset will be created and linked when ticket is saved.</p>
        </div>
      )}
    </div>
  );
}
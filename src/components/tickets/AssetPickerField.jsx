import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Monitor, Plus, X, Search } from "lucide-react";
import { Input } from "@/components/ui/input";

const ASSET_TYPES = ["Desktop", "Laptop", "Server", "Network Device", "Printer", "Mobile", "Tablet", "Monitor", "Phone System", "Other"];

export default function AssetPickerField({ clientId, assetId, onAssetChange }) {
  const [assets, setAssets] = useState([]);
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [mode, setMode] = useState("select"); // "select" | "new"
  const [newAsset, setNewAsset] = useState({ name: "", asset_type: "Laptop", manufacturer: "", model: "", serial_number: "" });

  // Manufacturer & model database
  const [manufacturers, setManufacturers] = useState([]);
  const [allModels, setAllModels] = useState([]);

  // Model search popover
  const [modelSearch, setModelSearch] = useState("");
  const [showModelDrop, setShowModelDrop] = useState(false);
  const modelRef = useRef(null);

  useEffect(() => {
    // Load manufacturer & model DB on mount
    Promise.all([
      base44.entities.DeviceManufacturer.list(),
      base44.entities.DeviceModel.list(),
    ]).then(([m, mo]) => {
      setManufacturers(m.sort((a, b) => a.name.localeCompare(b.name)));
      setAllModels(mo);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (clientId) {
      base44.entities.Asset.filter({ client_id: clientId })
        .then(allAssets => {
          const a = allAssets.filter(x => x.status !== "Retired" && x.status !== "Disposed");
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

  useEffect(() => {
    if (assetId && assets.length > 0) {
      const found = assets.find(x => x.id === assetId);
      if (found) setSelectedAsset(found);
    }
  }, [assetId, assets]);

  // Close model dropdown on outside click
  useEffect(() => {
    const handler = (e) => {
      if (modelRef.current && !modelRef.current.contains(e.target)) setShowModelDrop(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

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
    setModelSearch("");
    onAssetChange(null, null);
  };

  // Filter models by selected manufacturer + search text
  const filteredModels = allModels.filter(m => {
    const matchesMfr = !newAsset.manufacturer || m.manufacturer_name?.toLowerCase() === newAsset.manufacturer.toLowerCase();
    const matchesSearch = !modelSearch || m.model_name?.toLowerCase().includes(modelSearch.toLowerCase()) || m.manufacturer_name?.toLowerCase().includes(modelSearch.toLowerCase());
    return matchesMfr && matchesSearch;
  });

  const selectModel = (m) => {
    const updated = { ...newAsset, model: m.model_name, manufacturer: newAsset.manufacturer || m.manufacturer_name, asset_type: m.device_type || newAsset.asset_type };
    setNewAsset(updated);
    setModelSearch(m.model_name);
    setShowModelDrop(false);
    onAssetChange(null, updated);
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
        <div className="flex items-start gap-2 px-2.5 py-1.5 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-500/30 rounded-md text-xs text-blue-700 dark:text-blue-300">
          <Monitor className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="font-medium truncate">{selectedAsset.name}</p>
            {(selectedAsset.manufacturer || selectedAsset.model || selectedAsset.serial_number) && (
              <p className="text-blue-500 truncate text-[10px] mt-0.5">
                {[selectedAsset.manufacturer, selectedAsset.model, selectedAsset.serial_number ? `S/N: ${selectedAsset.serial_number}` : null].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
        </div>
      )}

      {mode === "new" && (
        <div className="border border-border rounded-lg p-3 space-y-2 bg-muted/40">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
              <Plus className="h-3.5 w-3.5 text-blue-500" />New Asset Details
            </span>
            <button onClick={clearNew} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {/* Device Name */}
            <div className="col-span-2">
              <label className="text-[10px] text-muted-foreground mb-0.5 block">Device Name *</label>
              <Input value={newAsset.name} onChange={e => handleNewAssetField("name", e.target.value)} placeholder="e.g. John's Laptop" className="h-7 text-xs bg-background" />
            </div>

            {/* Type */}
            <div>
              <label className="text-[10px] text-muted-foreground mb-0.5 block">Type</label>
              <select value={newAsset.asset_type} onChange={e => handleNewAssetField("asset_type", e.target.value)}
                className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2 py-1 h-7 focus:outline-none focus:ring-1 focus:ring-ring">
                {ASSET_TYPES.map(t => <option key={t}>{t}</option>)}
              </select>
            </div>

            {/* Manufacturer (from DB) */}
            <div>
              <label className="text-[10px] text-muted-foreground mb-0.5 block">Manufacturer</label>
              {manufacturers.length > 0 ? (
                <select
                  value={newAsset.manufacturer}
                  onChange={e => {
                    handleNewAssetField("manufacturer", e.target.value);
                    setModelSearch("");
                  }}
                  className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2 py-1 h-7 focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="">— Select —</option>
                  {manufacturers.map(m => <option key={m.id} value={m.name}>{m.name}</option>)}
                </select>
              ) : (
                <Input value={newAsset.manufacturer} onChange={e => handleNewAssetField("manufacturer", e.target.value)} placeholder="e.g. Dell" className="h-7 text-xs bg-background" />
              )}
            </div>

            {/* Model (search from DB) */}
            <div className="col-span-2" ref={modelRef}>
              <label className="text-[10px] text-muted-foreground mb-0.5 block">Model</label>
              <div className="relative">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground pointer-events-none" />
                <input
                  value={modelSearch}
                  onChange={e => { setModelSearch(e.target.value); setShowModelDrop(true); handleNewAssetField("model", e.target.value); }}
                  onFocus={() => setShowModelDrop(true)}
                  placeholder="Search model database or type manually..."
                  className="w-full rounded-md bg-background border border-input text-foreground text-xs pl-6 pr-2 py-1 h-7 focus:outline-none focus:ring-1 focus:ring-ring"
                />
                {showModelDrop && filteredModels.length > 0 && (
                  <div className="absolute z-20 top-full mt-1 left-0 right-0 bg-card border border-border rounded-lg shadow-lg max-h-40 overflow-y-auto">
                    {filteredModels.slice(0, 30).map(m => (
                      <button
                        key={m.id}
                        type="button"
                        onMouseDown={() => selectModel(m)}
                        className="w-full text-left px-3 py-1.5 text-xs hover:bg-muted flex items-center justify-between gap-2"
                      >
                        <span>
                          <span className="text-muted-foreground">{m.manufacturer_name} </span>
                          <span className="font-medium text-foreground">{m.model_name}</span>
                        </span>
                        {m.device_type && <span className="text-[10px] text-muted-foreground flex-shrink-0">{m.device_type}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Serial Number */}
            <div className="col-span-2">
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
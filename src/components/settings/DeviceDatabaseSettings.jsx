import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Search, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DEVICE_TYPES = ["Desktop", "Laptop", "Server", "Network Device", "Printer", "Mobile", "Tablet", "Monitor", "Phone System", "Other"];

export default function DeviceDatabaseSettings() {
  const [manufacturers, setManufacturers] = useState([]);
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("manufacturers");

  // Manufacturer form
  const [newMfr, setNewMfr] = useState("");
  const [savingMfr, setSavingMfr] = useState(false);

  // Model form
  const [modelSearch, setModelSearch] = useState("");
  const [showAddModel, setShowAddModel] = useState(false);
  const [newModel, setNewModel] = useState({ manufacturer_id: "", manufacturer_name: "", model_name: "", device_type: "Laptop", notes: "" });
  const [savingModel, setSavingModel] = useState(false);

  const load = () =>
    Promise.all([
      base44.entities.DeviceManufacturer.list(),
      base44.entities.DeviceModel.list(),
    ]).then(([m, mo]) => {
      setManufacturers(m.sort((a, b) => a.name.localeCompare(b.name)));
      setModels(mo.sort((a, b) => `${a.manufacturer_name} ${a.model_name}`.localeCompare(`${b.manufacturer_name} ${b.model_name}`)));
      setLoading(false);
    });

  useEffect(() => { load(); }, []);

  const addManufacturer = async () => {
    if (!newMfr.trim()) return;
    setSavingMfr(true);
    const m = await base44.entities.DeviceManufacturer.create({ name: newMfr.trim() });
    setManufacturers(prev => [...prev, m].sort((a, b) => a.name.localeCompare(b.name)));
    setNewMfr("");
    setSavingMfr(false);
  };

  const deleteManufacturer = async (id) => {
    if (!confirm("Delete this manufacturer? Associated models will lose their manufacturer link.")) return;
    await base44.entities.DeviceManufacturer.delete(id);
    setManufacturers(prev => prev.filter(m => m.id !== id));
  };

  const handleMfrSelect = (id) => {
    const mfr = manufacturers.find(m => m.id === id);
    setNewModel(p => ({ ...p, manufacturer_id: id, manufacturer_name: mfr?.name || "" }));
  };

  const addModel = async () => {
    if (!newModel.model_name.trim() || !newModel.manufacturer_name.trim()) return;
    setSavingModel(true);
    const mo = await base44.entities.DeviceModel.create(newModel);
    setModels(prev => [...prev, mo].sort((a, b) => `${a.manufacturer_name} ${a.model_name}`.localeCompare(`${b.manufacturer_name} ${b.model_name}`)));
    setNewModel({ manufacturer_id: "", manufacturer_name: "", model_name: "", device_type: "Laptop", notes: "" });
    setShowAddModel(false);
    setSavingModel(false);
  };

  const deleteModel = async (id) => {
    if (!confirm("Delete this model?")) return;
    await base44.entities.DeviceModel.delete(id);
    setModels(prev => prev.filter(m => m.id !== id));
  };

  const filteredModels = models.filter(m =>
    !modelSearch ||
    m.model_name?.toLowerCase().includes(modelSearch.toLowerCase()) ||
    m.manufacturer_name?.toLowerCase().includes(modelSearch.toLowerCase()) ||
    m.device_type?.toLowerCase().includes(modelSearch.toLowerCase())
  );

  if (loading) return <div className="animate-pulse text-sm text-muted-foreground">Loading...</div>;

  return (
    <div className="max-w-2xl space-y-4">
      <h2 className="text-lg font-semibold text-foreground">Device Database</h2>
      <p className="text-sm text-muted-foreground -mt-2">Manage manufacturers and models used when adding devices to tickets and assets.</p>

      {/* Sub-tabs */}
      <div className="flex gap-1 bg-muted rounded-lg p-1 w-fit">
        {[{ key: "manufacturers", label: "Manufacturers" }, { key: "models", label: "Model Database" }].map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${activeTab === t.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── Manufacturers ── */}
      {activeTab === "manufacturers" && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <Input
              value={newMfr}
              onChange={e => setNewMfr(e.target.value)}
              onKeyDown={e => e.key === "Enter" && addManufacturer()}
              placeholder="e.g. Dell, HP, Lenovo..."
              className="flex-1"
            />
            <Button onClick={addManufacturer} disabled={savingMfr || !newMfr.trim()} className="bg-blue-600 hover:bg-blue-700 text-white">
              <Plus className="h-4 w-4 mr-1" /> Add
            </Button>
          </div>

          <div className="bg-card border border-border rounded-xl overflow-hidden">
            {manufacturers.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No manufacturers added yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="px-4 py-3 text-left text-xs text-muted-foreground">Manufacturer</th>
                    <th className="px-4 py-3 text-right text-xs text-muted-foreground">Models</th>
                    <th className="px-4 py-3 w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {manufacturers.map(m => (
                    <tr key={m.id} className="border-b border-border/50 hover:bg-muted/30">
                      <td className="px-4 py-2.5 font-medium text-foreground">{m.name}</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground text-xs">
                        {models.filter(mo => mo.manufacturer_id === m.id).length}
                      </td>
                      <td className="px-4 py-2.5">
                        <button onClick={() => deleteManufacturer(m.id)} className="text-muted-foreground hover:text-red-500">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ── Model Database ── */}
      {activeTab === "models" && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={modelSearch} onChange={e => setModelSearch(e.target.value)} placeholder="Search models..." className="pl-9" />
            </div>
            <Button onClick={() => setShowAddModel(v => !v)} className="bg-blue-600 hover:bg-blue-700 text-white">
              <Plus className="h-4 w-4 mr-1" /> Add Model
            </Button>
          </div>

          {showAddModel && (
            <div className="bg-card border border-blue-200 dark:border-blue-500/30 rounded-xl p-4 space-y-3">
              <p className="text-sm font-medium text-foreground">New Model</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Manufacturer *</label>
                  <select
                    value={newModel.manufacturer_id}
                    onChange={e => handleMfrSelect(e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2"
                  >
                    <option value="">Select manufacturer...</option>
                    {manufacturers.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Model Name *</label>
                  <Input value={newModel.model_name} onChange={e => setNewModel(p => ({ ...p, model_name: e.target.value }))} placeholder="e.g. Latitude 5520" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Device Type</label>
                  <select
                    value={newModel.device_type}
                    onChange={e => setNewModel(p => ({ ...p, device_type: e.target.value }))}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2"
                  >
                    {DEVICE_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
                  <Input value={newModel.notes} onChange={e => setNewModel(p => ({ ...p, notes: e.target.value }))} placeholder="Optional" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setShowAddModel(false)}>Cancel</Button>
                <Button onClick={addModel} disabled={savingModel || !newModel.model_name || !newModel.manufacturer_name} className="bg-blue-600 hover:bg-blue-700 text-white">
                  {savingModel ? "Saving..." : "Save Model"}
                </Button>
              </div>
            </div>
          )}

          <div className="bg-card border border-border rounded-xl overflow-hidden">
            {filteredModels.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">{modelSearch ? "No models match your search." : "No models added yet."}</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="px-4 py-3 text-left text-xs text-muted-foreground">Manufacturer</th>
                    <th className="px-4 py-3 text-left text-xs text-muted-foreground">Model</th>
                    <th className="px-4 py-3 text-left text-xs text-muted-foreground">Type</th>
                    <th className="px-4 py-3 w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredModels.map(m => (
                    <tr key={m.id} className="border-b border-border/50 hover:bg-muted/30">
                      <td className="px-4 py-2.5 text-muted-foreground">{m.manufacturer_name}</td>
                      <td className="px-4 py-2.5 font-medium text-foreground">{m.model_name}</td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{m.device_type || "—"}</td>
                      <td className="px-4 py-2.5">
                        <button onClick={() => deleteModel(m.id)} className="text-muted-foreground hover:text-red-500">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{filteredModels.length} model{filteredModels.length !== 1 ? "s" : ""} shown</p>
        </div>
      )}
    </div>
  );
}
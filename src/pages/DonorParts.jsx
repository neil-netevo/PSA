import { useState, useEffect, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Search, Pencil, Trash2, PackageCheck, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import DonorPartFormModal from "@/components/assets/DonorPartFormModal";

const STATUS_COLORS = {
  Available: "bg-green-100 text-green-700 border-green-200",
  Used: "bg-blue-100 text-blue-700 border-blue-200",
  Binned: "bg-slate-100 text-slate-500 border-slate-200",
  Sold: "bg-purple-100 text-purple-700 border-purple-200",
};

const CONDITION_COLORS = {
  Working: "bg-green-50 text-green-600",
  Faulty: "bg-red-50 text-red-600",
  Untested: "bg-amber-50 text-amber-600",
};

export default function DonorParts() {
  const [parts, setParts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All");
  const [showModal, setShowModal] = useState(false);
  const [editingPart, setEditingPart] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await base44.entities.DonorPart.list("-updated_date", 500);
      setParts(data);
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = parts.filter(p => {
    if (statusFilter !== "All" && p.status !== statusFilter) return false;
    if (typeFilter !== "All" && p.component_type !== typeFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      const hay = `${p.component_name || ""} ${p.source_asset_name || ""} ${p.source_client_name || ""} ${p.serial_number || ""} ${p.destination_asset_name || ""} ${p.notes || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const stats = {
    total: parts.length,
    available: parts.filter(p => p.status === "Available").length,
    used: parts.filter(p => p.status === "Used").length,
    binned: parts.filter(p => p.status === "Binned").length,
  };

  const handleDelete = async (part) => {
    if (!confirm(`Delete donor part "${part.component_name}"?`)) return;
    await base44.entities.DonorPart.delete(part.id);
    load();
  };

  const handleSave = () => {
    setShowModal(false);
    setEditingPart(null);
    load();
  };

  const componentTypes = ["All", "RAM", "HDD", "SSD", "GPU", "CPU", "PSU", "Motherboard", "Optical Drive", "Screen", "Battery", "Charger/Adapter", "Network Card", "Cooling", "Case", "Cable", "Other"];

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <PackageCheck className="h-6 w-6 text-blue-600" />
            Donor Parts
          </h1>
          <p className="text-sm text-muted-foreground">Inventory of components stripped from donor assets with full provenance.</p>
        </div>
        <Button onClick={() => { setEditingPart(null); setShowModal(true); }} className="bg-blue-600 hover:bg-blue-700">
          <Plus className="h-4 w-4" /> Add Donor Part
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-card border border-border rounded-lg p-3">
          <p className="text-xs text-muted-foreground">Total Parts</p>
          <p className="text-2xl font-bold text-foreground">{stats.total}</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-3">
          <p className="text-xs text-muted-foreground">Available</p>
          <p className="text-2xl font-bold text-green-600">{stats.available}</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-3">
          <p className="text-xs text-muted-foreground">Used</p>
          <p className="text-2xl font-bold text-blue-600">{stats.used}</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-3">
          <p className="text-xs text-muted-foreground">Binned</p>
          <p className="text-2xl font-bold text-slate-500">{stats.binned}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search component, asset, client, serial..." className="pl-9 text-sm" />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
          {["All", "Available", "Used", "Binned", "Sold"].map(v => <option key={v}>{v}</option>)}
        </select>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
          {componentTypes.map(v => <option key={v}>{v}</option>)}
        </select>
      </div>

      <div className="bg-card border border-border rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-muted-foreground">Loading...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">
            {parts.length === 0 ? "No donor parts recorded yet. Click \"Add Donor Part\" to get started." : "No parts match your filters."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground text-xs uppercase tracking-wide">
                <tr>
                  <th className="text-left p-3 font-medium">Component</th>
                  <th className="text-left p-3 font-medium">Type</th>
                  <th className="text-left p-3 font-medium">Condition</th>
                  <th className="text-left p-3 font-medium">Source (Donor)</th>
                  <th className="text-left p-3 font-medium">Destination</th>
                  <th className="text-left p-3 font-medium">Status</th>
                  <th className="text-right p-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map(p => (
                  <tr key={p.id} className="hover:bg-muted/30">
                    <td className="p-3">
                      <p className="font-medium text-foreground">{p.component_name}</p>
                      {p.serial_number && <p className="text-xs text-muted-foreground">SN: {p.serial_number}</p>}
                      {p.notes && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{p.notes}</p>}
                    </td>
                    <td className="p-3 text-muted-foreground">{p.component_type}</td>
                    <td className="p-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${CONDITION_COLORS[p.condition] || ""}`}>{p.condition}</span>
                    </td>
                    <td className="p-3">
                      {p.source_asset_id ? (
                        <div>
                          <p className="text-foreground">{p.source_asset_name}</p>
                          {p.source_client_name && <p className="text-xs text-muted-foreground">{p.source_client_name}</p>}
                          {p.removed_date && <p className="text-xs text-muted-foreground">Removed: {new Date(p.removed_date).toLocaleDateString("en-GB")}</p>}
                        </div>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="p-3">
                      {p.status === "Used" && p.destination_asset_id ? (
                        <div className="flex items-start gap-1">
                          <ArrowRight className="h-3 w-3 text-blue-500 mt-0.5 flex-shrink-0" />
                          <div>
                            <p className="text-foreground">{p.destination_asset_name}</p>
                            {p.destination_client_name && <p className="text-xs text-muted-foreground">{p.destination_client_name}</p>}
                            {p.installed_date && <p className="text-xs text-muted-foreground">Installed: {new Date(p.installed_date).toLocaleDateString("en-GB")}</p>}
                          </div>
                        </div>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="p-3">
                      <span className={`text-xs px-2 py-1 rounded-full border ${STATUS_COLORS[p.status] || ""}`}>{p.status}</span>
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" onClick={() => { setEditingPart(p); setShowModal(true); }}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => handleDelete(p)} className="text-red-600 hover:text-red-700">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <DonorPartFormModal
          part={editingPart}
          onClose={() => { setShowModal(false); setEditingPart(null); }}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
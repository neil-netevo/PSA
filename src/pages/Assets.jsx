import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Monitor, Plus, Search, ChevronUp, ChevronDown, Download, Upload } from "lucide-react";
import ImportCSVModal from "@/components/shared/ImportCSVModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import AssetFormModal from "@/components/assets/AssetFormModal";

export default function Assets() {
  const [assets, setAssets] = useState([]);
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortField, setSortField] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const [showModal, setShowModal] = useState(false);
  const [editAsset, setEditAsset] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showImport, setShowImport] = useState(false);

  const ASSET_FIELD_MAP = {
    "Asset Tag": "asset_tag", "Name": "name", "Type": "asset_type",
    "Serial Number": "serial_number", "Manufacturer": "manufacturer",
    "Model": "model", "Status": "status", "IP Address": "ip_address",
    "Location": "location", "Warranty Expiry": "warranty_expiry", "Notes": "notes"
  };

  const handleImport = async (rows) => {
    await base44.entities.Asset.bulkCreate(rows.map(r => ({ ...r, status: r.status || "Active", asset_type: r.asset_type || "Other" })));
    load();
  };

  const [products, setProducts] = useState([]);

  const load = () => {
    Promise.all([
      base44.entities.Asset.list(),
      base44.entities.Client.list(),
      base44.entities.Product.list()
    ]).then(([a, c, p]) => { setAssets(a); setClients(c); setProducts(p); setLoading(false); });
  };
  useEffect(load, []);

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "-";

  const handleSort = (f) => {
    if (sortField === f) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(f); setSortDir("asc"); }
  };

  const filtered = assets
    .filter(a => {
      const q = search.toLowerCase();
      return a.name?.toLowerCase().includes(q) || a.serial_number?.toLowerCase().includes(q) || a.asset_tag?.toLowerCase().includes(q);
    })
    .filter(a => typeFilter === "All" || a.asset_type === typeFilter)
    .filter(a => statusFilter === "All" || a.status === statusFilter)
    .sort((a, b) => {
      const av = a[sortField] || ""; const bv = b[sortField] || "";
      return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });

  const SortIcon = ({ field }) => sortField === field
    ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)
    : <ChevronUp className="h-3 w-3 opacity-20" />;

  const statusColors = { Active: "green", Inactive: "slate", "In Repair": "yellow", Retired: "slate", "Lost/Stolen": "red" };

  const exportCSV = () => {
    const headers = ["asset_tag", "name", "asset_type", "serial_number", "manufacturer", "model", "status", "ip_address"];
    const rows = filtered.map(a => headers.map(h => a[h] ?? "").join(","));
    const blob = new Blob([headers.join(",") + "\n" + rows.join("\n")], { type: "text/csv" });
    const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "assets.csv"; link.click();
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Monitor className="h-6 w-6 text-blue-500" /> Assets</h1>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCSV}><Download className="h-4 w-4 mr-1" /> Export</Button>
          <Button variant="outline" size="sm" onClick={() => setShowImport(true)}><Upload className="h-4 w-4 mr-1" /> Import</Button>
          <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => { setEditAsset(null); setShowModal(true); }}>
            <Plus className="h-4 w-4 mr-1" /> Add Asset
          </Button>
        </div>
      </div>

      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, serial, tag..." className="pl-9" />
        </div>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
          <option value="All">All Types</option>
          {["Desktop", "Laptop", "Server", "Network Device", "Printer", "Mobile", "Tablet", "Monitor", "Phone System", "Other"].map(t => <option key={t}>{t}</option>)}
        </select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
          {["All", "Active", "Inactive", "In Repair", "Retired", "Lost/Stolen"].map(s => <option key={s}>{s}</option>)}
        </select>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              {[["asset_tag", "Tag"], ["name", "Name"], ["asset_type", "Type"], ["client_id", "Client"], ["serial_number", "Serial"], ["ip_address", "IP"], ["status", "Status"], ["warranty_expiry", "Warranty"]].map(([f, l]) => (
                <th key={f} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort(f)}>
                  <span className="flex items-center gap-1">{l} <SortIcon field={f} /></span>
                </th>
              ))}
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} className="text-center py-12 text-muted-foreground">Loading...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={9} className="text-center py-12 text-muted-foreground">No assets found</td></tr>
            ) : filtered.map(a => (
              <tr key={a.id} onDoubleClick={() => { setEditAsset(a); setShowModal(true); }}
                className="border-b border-border hover:bg-muted/50 transition-colors cursor-pointer">
                <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{a.asset_tag}</td>
                <td className="px-4 py-3 font-medium text-foreground">
                  <div className="flex items-center gap-2">
                    {a.name}
                    {a.rmm_node_id && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs bg-blue-500/10 text-blue-600 border border-blue-200 dark:border-blue-800">
                        <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />RMM
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3"><span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{a.asset_type}</span></td>
                <td className="px-4 py-3 text-muted-foreground">{getClientName(a.client_id)}</td>
                <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{a.serial_number}</td>
                <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{a.ip_address}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-xs bg-${statusColors[a.status] || "slate"}-500/20 text-${statusColors[a.status] || "slate"}-600`}>{a.status}</span>
                </td>
                <td className="px-4 py-3 text-xs text-muted-foreground">
                  {a.warranty_expiry ? (
                    <span className={new Date(a.warranty_expiry) < new Date() ? "text-red-500" : "text-muted-foreground"}>
                      {new Date(a.warranty_expiry).toLocaleDateString("en-GB")}
                    </span>
                  ) : "-"}
                </td>
                <td className="px-4 py-3">
                  <Button variant="ghost" size="sm" onClick={() => { setEditAsset(a); setShowModal(true); }} className="text-xs h-7">Edit</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showImport && (
        <ImportCSVModal title="Assets" fieldMap={ASSET_FIELD_MAP} requiredFields={["name"]}
          sampleRow={{ asset_tag: "AST-001", name: "Dell Laptop", asset_type: "Laptop", serial_number: "SN123456", manufacturer: "Dell", model: "Latitude 5520", status: "Active", ip_address: "192.168.1.10" }}
          onImport={handleImport} onClose={() => setShowImport(false)} />
      )}
      {showModal && <AssetFormModal asset={editAsset} clients={clients} products={products} onClose={() => setShowModal(false)} onSave={() => { setShowModal(false); load(); }} />}
    </div>
  );
}
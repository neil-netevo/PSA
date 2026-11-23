import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useRowHeight } from "@/hooks/useRowHeight";
import { Monitor, Plus, Search, ChevronUp, ChevronDown, Download, Upload, Lock, Vault, Bandage, Scroll, Trash2, Recycle, Tag } from "lucide-react";
import BulkActionBar from "@/components/shared/BulkActionBar";
import ImportCSVModal from "@/components/shared/ImportCSVModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import AssetFormModal from "@/components/assets/AssetFormModal";
import DonorPartFormModal from "@/components/assets/DonorPartFormModal";
import { generateAssetLabel, printLabel } from "@/utils/labelPrinting";
import NetLockDeviceDetail from "@/components/netlock/NetLockDeviceDetail";
import { useAuth } from "@/lib/AuthContext";
import { useListViews } from "@/hooks/useListViews";
import ListViewManager from "@/components/shared/ListViewManager";
import { useColumnConfig } from "@/hooks/useColumnConfig";

const statusColors = { Active: "green", Inactive: "slate", "In Repair": "yellow", Retired: "slate", "Lost/Stolen": "red" };

const SERVICE_ICONS = { Monitored: Monitor, Security: Lock, Backup: Vault, Patching: Bandage, Scripts: Scroll };

const DEFAULT_ASSET_COLUMNS = [
  { key: "asset_tag", label: "Tag", width: 100 },
  { key: "name", label: "Name", width: 180 },
  { key: "asset_type", label: "Type", width: 120 },
  { key: "client_id", label: "Client", width: 150 },
  { key: "ip_address", label: "IP", width: 140 },
  { key: "status", label: "Status", width: 120 },
  { key: "rmm_node_id", label: "RMM", width: 100 },
  { key: "warranty_expiry", label: "Warranty", width: 120 },
];

function ServiceDot({ enabled, label, color }) {
  const Icon = SERVICE_ICONS[label] || Monitor;
  return (
    <span title={label} className={`inline-flex items-center justify-center h-5 w-5 rounded ${enabled ? `bg-${color}-500/15 text-${color}-600` : "bg-muted text-muted-foreground/30"}`}>
      <Icon className="h-3 w-3" />
    </span>
  );
}

function RmmStatusBadge({ node, onDoubleClick }) {
  if (!node) return <span className="text-xs text-muted-foreground">—</span>;
  const isOnline = node.status === "Online";
  const isWarning = node.status === "Warning";
  const isCritical = node.status === "Critical";
  const hasAlert = node.alerts_count > 0;
  const dotColor = isOnline && !hasAlert ? "bg-green-500" : (isOnline && hasAlert) || isWarning ? "bg-orange-500" : "bg-red-500";
  const badgeClass = isOnline && !hasAlert
    ? "bg-green-500/10 text-green-600 border-green-200"
    : (isOnline && hasAlert) || isWarning
    ? "bg-orange-500/10 text-orange-600 border-orange-200"
    : "bg-red-500/10 text-red-500 border-red-200";
  return (
    <span
      onDoubleClick={onDoubleClick}
      title={`${node.name} — ${node.status}${hasAlert ? ` — ${node.alerts_count} alert(s)` : ""}\nDouble-click to open`}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs border cursor-pointer select-none ${badgeClass}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
      {node.status}
      {hasAlert ? ` ⚠${node.alerts_count}` : ""}
    </span>
  );
}

export default function Assets() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const { py } = useRowHeight();
  const { columns: assetCols, visibleColumns, toggleColumn, setWidth, resetColumns, reorderColumns } = useColumnConfig("assets_columns", DEFAULT_ASSET_COLUMNS, user?.id);
  const { savedViews, defaultViewId, saveView, deleteView, setDefault, getDefaultView } = useListViews("assets", user?.id);

  const _sf = (() => { try { return JSON.parse(sessionStorage.getItem("assets_filters") || "{}"); } catch { return {}; } })();

  const [assets, setAssets] = useState([]);
  const [clients, setClients] = useState([]);
  const [products, setProducts] = useState([]);
  const [rmmNodes, setRmmNodes] = useState([]);
  const [search, setSearch] = useState(_sf.search || "");
  const [typeFilter, setTypeFilter] = useState(_sf.typeFilter || "All");
  const [statusFilter, setStatusFilter] = useState(_sf.statusFilter || "All");
  const [rmmFilter, setRmmFilter] = useState(_sf.rmmFilter || "All");
  const [securityFilter, setSecurityFilter] = useState(_sf.securityFilter || "All");
  const [groupBy, setGroupBy] = useState(_sf.groupBy || "None");
  const [sortField, setSortField] = useState(_sf.sortField || "name");
  const [sortDir, setSortDir] = useState(_sf.sortDir || "asc");
  const [showModal, setShowModal] = useState(false);
  const [editAsset, setEditAsset] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showImport, setShowImport] = useState(false);
  const [importKey, setImportKey] = useState(0);
  const [openRmmDevice, setOpenRmmDevice] = useState(null);
  const [donorPartAsset, setDonorPartAsset] = useState(null);
  const [printingAsset, setPrintingAsset] = useState(null);
  const [selected, setSelected] = useState([]);
  const [showRetired, setShowRetired] = useState(_sf.showRetired || false);

  // Persist asset filters
  useEffect(() => {
    sessionStorage.setItem("assets_filters", JSON.stringify({ search, typeFilter, statusFilter, rmmFilter, securityFilter, groupBy, sortField, sortDir, showRetired }));
  }, [search, typeFilter, statusFilter, rmmFilter, securityFilter, groupBy, sortField, sortDir, showRetired]);
  const clientIdParam = searchParams.get("client_id") || "";

  const toggleSelect = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const toggleAll = () => setSelected(s => s.length === filtered.length ? [] : filtered.map(a => a.id));

  const bulkDelete = async () => {
    if (!confirm(`Delete ${selected.length} assets?`)) return;
    await Promise.all(selected.map(id => base44.entities.Asset.delete(id)));
    setSelected([]); load();
  };

  const bulkSetStatus = async (status) => {
    await Promise.all(selected.map(id => base44.entities.Asset.update(id, { status })));
    setSelected([]); load();
  };

  const ASSET_FIELD_MAP = {
    "Asset Tag": "asset_tag", "Name": "name", "Type": "asset_type",
    "Serial Number": "serial_number", "Barcode": "barcode",
    "Manufacturer": "manufacturer", "Model": "model",
    "Status": "status", "IP Address": "ip_address", "MAC Address": "mac_address",
    "OS": "os", "OS Version": "os_version",
    "Location": "location", "Purchase Date": "purchase_date",
    "Warranty Expiry": "warranty_expiry", "Notes": "notes",
    "RMM Node ID": "rmm_node_id", "Tags": "tags",
    "Security Software": "security_software"
  };

  // Apply default view on mount
  useEffect(() => {
    const def = getDefaultView();
    if (def) applyView(def);
  }, [savedViews.length]);

  const applyView = (v) => {
    const c = v.config;
    if (c.sortField) setSortField(c.sortField);
    if (c.sortDir) setSortDir(c.sortDir);
    if (c.typeFilter !== undefined) setTypeFilter(c.typeFilter);
    if (c.statusFilter !== undefined) setStatusFilter(c.statusFilter);
    if (c.rmmFilter !== undefined) setRmmFilter(c.rmmFilter);
    if (c.securityFilter !== undefined) setSecurityFilter(c.securityFilter);
    if (c.groupBy !== undefined) setGroupBy(c.groupBy);
    if (c.showRetired !== undefined) setShowRetired(c.showRetired);
  };

  const handleSaveView = async (name) => {
    await saveView(name, { sortField, sortDir, typeFilter, statusFilter, rmmFilter, securityFilter, groupBy, showRetired });
  };

  const load = () => {
    Promise.all([
      base44.entities.Asset.list(),
      base44.entities.Client.list(),
      base44.entities.Product.list(),
      base44.entities.RMMNode.list(),
    ]).then(([a, c, p, r]) => {
      setAssets(a);
      setClients(c);
      setProducts(p);
      setRmmNodes(r);
      setLoading(false);
      
      // Check for edit param and open asset if found
      const editId = searchParams.get("edit");
      if (editId) {
        const assetToEdit = a.find(asset => asset.id === editId);
        if (assetToEdit) {
          setEditAsset(assetToEdit);
          setShowModal(true);
        }
      }
      
      // Check for rmm param and find asset by rmm_node_id
      const rmmId = searchParams.get("rmm");
      if (rmmId) {
        const assetToEdit = a.find(asset => asset.rmm_node_id === rmmId);
        if (assetToEdit) {
          setEditAsset(assetToEdit);
          setShowModal(true);
        }
      }

      // Check for asset_id param (from global search) and open the asset
      const assetId = searchParams.get("asset_id");
      if (assetId) {
        const assetToEdit = a.find(asset => asset.id === assetId);
        if (assetToEdit) {
          setEditAsset(assetToEdit);
          setShowModal(true);
        }
      }
    });
  };
  useEffect(load, [searchParams]);

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "—";
  const getRmmNode = (nodeId) => rmmNodes.find(n => n.node_id === nodeId);

  const handlePrintAssetLabel = async (asset) => {
    setPrintingAsset(asset.id);
    try {
      const client = clients.find(c => c.id === asset.client_id);
      const html = await generateAssetLabel(asset, client);
      await printLabel(html);
    } catch (e) {
      console.error('Asset label print failed:', e);
    }
    setPrintingAsset(null);
  };

  const handleSort = (f) => {
    if (sortField === f) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(f); setSortDir("asc"); }
  };

  const SortIcon = ({ field }) => sortField === field
    ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)
    : <ChevronUp className="h-3 w-3 opacity-20" />;

  const filtered = assets
    .filter(a => !clientIdParam || a.client_id === clientIdParam)
    .filter(a => {
      const q = search.toLowerCase();
      return a.name?.toLowerCase().includes(q) || a.serial_number?.toLowerCase().includes(q) || a.asset_tag?.toLowerCase().includes(q) || getClientName(a.client_id).toLowerCase().includes(q);
    })
    .filter(a => typeFilter === "All" || a.asset_type === typeFilter)
    .filter(a => statusFilter === "All" || a.status === statusFilter)
    .filter(a => {
      if (rmmFilter === "All") return true;
      const node = a.rmm_node_id ? getRmmNode(a.rmm_node_id) : null;
      if (rmmFilter === "No RMM") return !node;
      if (rmmFilter === "All RMM") return !!node;
      if (!node) return false;
      if (rmmFilter === "Online") return node.status === "Online" && !(node.alerts_count > 0);
      if (rmmFilter === "Warning") return node.status === "Warning" || (node.status === "Online" && node.alerts_count > 0);
      if (rmmFilter === "Critical") return node.status === "Critical" || node.status === "Offline";
      return true;
    })
    .filter(a => {
      if (securityFilter === "All") return true;
      if (securityFilter === "Managed") return !!a.managed_security;
      if (securityFilter === "Not Managed") return !a.managed_security;
      if (securityFilter === "None") return !a.security_software || a.security_software === "None";
      return a.security_software === securityFilter;
    })
    .filter(a => showRetired || a.status !== "Retired")
    .sort((a, b) => {
      let av = a[sortField] || ""; let bv = b[sortField] || "";
      if (sortField === "client_id") { av = getClientName(a.client_id); bv = getClientName(b.client_id); }
      return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });

  // Grouping
  const grouped = {};
  if (groupBy === "None") {
    grouped["All"] = filtered;
  } else if (groupBy === "Client") {
    filtered.forEach(a => {
      const key = getClientName(a.client_id);
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(a);
    });
  } else if (groupBy === "Type") {
    filtered.forEach(a => {
      const key = a.asset_type || "Unknown";
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(a);
    });
  } else if (groupBy === "Location") {
    filtered.forEach(a => {
      const key = a.location || "No Location";
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(a);
    });
  }

  const exportCSV = () => {
    const headers = ["asset_tag", "name", "asset_type", "serial_number", "barcode",
      "manufacturer", "model", "status", "ip_address", "mac_address",
      "os", "os_version", "location", "purchase_date", "warranty_expiry",
      "is_monitored", "managed_security", "security_software", "managed_backup", "auto_patching", "managed_scripts", "managed_policies",
      "rmm_node_id", "notes", "tags"];
    const escape = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filtered.map(a => headers.map(h => escape(Array.isArray(a[h]) ? a[h].join("|") : a[h])).join(","));
    const blob = new Blob([headers.map(escape).join(",") + "\n" + rows.join("\n")], { type: "text/csv" });
    const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "assets.csv"; link.click();
  };

  const handleImport = async (rows) => {
    await base44.entities.Asset.bulkCreate(rows.map(r => ({ ...r, status: r.status || "Active", asset_type: r.asset_type || "Other" })));
    load();
  };

  const AssetRow = ({ a }) => {
    const node = a.rmm_node_id ? getRmmNode(a.rmm_node_id) : null;
    const hasRmmIssue = node && (node.alerts_count > 0 || node.status === "Critical" || node.status === "Warning");
    return (
      <tr key={a.id}
        onDoubleClick={() => { setEditAsset(a); setShowModal(true); }}
        className={`border-b border-border hover:bg-muted/50 transition-colors cursor-pointer ${selected.includes(a.id) ? "bg-primary/5" : ""} ${hasRmmIssue ? "bg-orange-50/30 dark:bg-orange-950/10" : ""}`}>
        <td className={`px-4 ${py}`} onClick={e => e.stopPropagation()}>
          <input type="checkbox" checked={selected.includes(a.id)} onChange={() => toggleSelect(a.id)} className="rounded" />
        </td>
        <td className={`px-4 ${py} font-mono text-xs text-muted-foreground`}>{a.asset_tag}</td>
        <td className={`px-4 ${py} font-medium text-foreground`}>{a.name}</td>
        <td className={`px-4 ${py}`}><span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{a.asset_type}</span></td>
        <td className={`px-4 ${py} text-muted-foreground text-xs`}>{groupBy !== "Client" ? getClientName(a.client_id) : null}</td>
        <td className={`px-4 ${py} font-mono text-xs text-muted-foreground`}>{a.ip_address || "—"}</td>
        <td className={`px-4 ${py}`}>
          <span className={`px-2 py-0.5 rounded text-xs bg-${statusColors[a.status] || "slate"}-500/20 text-${statusColors[a.status] || "slate"}-600`}>{a.status}</span>
        </td>
        <td className={`px-4 ${py}`}>
          <RmmStatusBadge
            node={node}
            onDoubleClick={(e) => { e.stopPropagation(); if (node) setOpenRmmDevice(node); }}
          />
        </td>
        <td className={`px-4 ${py}`}>
          {a.managed_security ? (
            <span title={`Security: ${a.security_software || "Managed"}`} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs border whitespace-nowrap ${a.security_software && a.security_software !== "None" ? "bg-red-500/10 text-red-600 border-red-500/20" : "bg-muted text-muted-foreground border-border"}`}>
              <Lock className="h-3 w-3" />
              {a.security_software && a.security_software !== "None" ? (
                a.security_software === "Threatdown EP" ? "TD-EP" :
                a.security_software === "Threatdown EDR" ? "TD-EDR" :
                a.security_software === "Threatdown MDR" ? "TD-MDR" :
                a.security_software === "Huntress" ? "Hunt" :
                a.security_software === "Webroot" ? "WR" :
                a.security_software === "Robo Shadow" ? "RS" : a.security_software
              ) : "Managed"}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </td>
        <td className={`px-4 ${py}`}>
          <div className="flex items-center gap-1">
            <div className="flex gap-0.5">
              <ServiceDot enabled={a.is_monitored} label="Monitored" color="blue" />
              <ServiceDot enabled={a.managed_security} label="Security" color="red" />
              <ServiceDot enabled={a.managed_backup} label="Backup" color="green" />
              <ServiceDot enabled={a.auto_patching} label="Patching" color="orange" />
              <ServiceDot enabled={a.managed_scripts} label="Scripts" color="purple" />
            </div>
            {(a.remote_attended || a.remote_unattended) && (
              <span title={`Remote access ${a.remote_unattended ? "without asking (unattended)" : "with permission (attended)"} authorised by ${a.remote_authorised_by || "?"}${a.remote_billing === "payg" ? " · PAYG" : ""}`}
                className="ml-1 px-1.5 py-0.5 rounded text-[10px] border bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20 whitespace-nowrap">
                {a.remote_unattended ? "Remote U" : "Remote A"}{a.remote_billing === "payg" ? " · PAYG" : ""}
              </span>
            )}
          </div>
        </td>
        <td className={`px-4 ${py} text-xs text-muted-foreground`}>
          {a.warranty_expiry ? (
            <span className={new Date(a.warranty_expiry) < new Date() ? "text-red-500" : ""}>
              {new Date(a.warranty_expiry).toLocaleDateString("en-GB")}
            </span>
          ) : "—"}
        </td>
        <td className={`px-4 ${py}`} onClick={e => e.stopPropagation()}>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => { setEditAsset(a); setShowModal(true); }} className="text-xs h-7">Edit</Button>
            <Button variant="ghost" size="sm" title="Strip a donor part from this asset" onClick={() => setDonorPartAsset(a)} className="text-xs h-7 text-blue-600 hover:text-blue-700">
              <Recycle className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="sm" title="Print asset label" onClick={() => handlePrintAssetLabel(a)} disabled={printingAsset === a.id} className="text-xs h-7 text-green-600 hover:text-green-700">
              <Tag className="h-3.5 w-3.5" />
            </Button>
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-shrink-0 px-6 pt-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Monitor className="h-6 w-6 text-primary" /> Assets
          <span className="ml-1 text-sm font-normal text-muted-foreground">({filtered.length})</span>
        </h1>
        <div className="flex gap-2">
           <Button variant="outline" size="sm" onClick={exportCSV}><Download className="h-4 w-4 mr-1" /> Export</Button>
           <Button variant="outline" size="sm" onClick={() => { setImportKey(k => k + 1); setShowImport(true); }}><Upload className="h-4 w-4 mr-1" /> Import</Button>
           <ListViewManager
             currentConfig={{ sortField, sortDir, typeFilter, statusFilter, rmmFilter, securityFilter, groupBy, showRetired }}
             savedViews={savedViews}
             onApplyView={applyView}
             onSaveView={handleSaveView}
             onDeleteView={deleteView}
             onSetDefault={setDefault}
             defaultViewId={defaultViewId}
           />
           <Button size="sm" className="bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => { setEditAsset(null); setShowModal(true); }}>
             <Plus className="h-4 w-4 mr-1" /> Add Asset
           </Button>
        </div>
      </div>

      {clientIdParam && (
        <div className="flex items-center gap-2 px-3 py-1.5 bg-primary/10 border border-primary/20 rounded-lg text-xs text-primary">
          <span>Filtered by client: <strong>{clients.find(c => c.id === clientIdParam)?.company_name || clientIdParam}</strong></span>
          <button onClick={() => window.history.back()} className="ml-auto text-primary hover:text-primary/80 font-medium">← Back to Client</button>
        </div>
      )}
      <BulkActionBar count={selected.length} onClear={() => setSelected([])} actions={[
        { label: "Set Active", onClick: () => bulkSetStatus("Active") },
        { label: "Set Retired", onClick: () => bulkSetStatus("Retired") },
        { label: "Set In Repair", onClick: () => bulkSetStatus("In Repair") },
        { label: "Delete", icon: Trash2, onClick: bulkDelete, className: "text-red-500 border-red-300 hover:bg-red-50" },
      ]} />

      {/* Legend */}
      <div className="flex items-center gap-3 text-xs text-muted-foreground bg-muted/30 rounded-lg px-3 py-2">
        <span className="font-medium">Services:</span>
        <span className="text-primary flex items-center gap-1"><Monitor className="h-3 w-3" /> Monitored</span>
        <span className="text-red-600 flex items-center gap-1"><Lock className="h-3 w-3" /> Security</span>
        <span className="text-green-600 flex items-center gap-1"><Vault className="h-3 w-3" /> Backup</span>
        <span className="text-orange-600 flex items-center gap-1"><Bandage className="h-3 w-3" /> Patching</span>
        <span className="text-purple-600 flex items-center gap-1"><Scroll className="h-3 w-3" /> Scripts</span>
        <span className="ml-2 text-muted-foreground">• Double-click RMM badge to open device • Double-click row to edit</span>
      </div>

      <div className="flex gap-3 flex-wrap">
         <div className="relative flex-1 min-w-48">
           <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
           <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, serial, tag, client..." className="pl-9" />
         </div>
         <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
           <option value="All">All Types</option>
           {["Desktop", "Laptop", "Server", "Network Device", "Printer", "Mobile", "Tablet", "Monitor", "Phone System", "Other"].map(t => <option key={t}>{t}</option>)}
         </select>
         <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
           {["All", "Active", "Inactive", "In Repair", "Retired", "Lost/Stolen"].map(s => <option key={s}>{s}</option>)}
         </select>
         <select value={rmmFilter} onChange={e => setRmmFilter(e.target.value)} className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
           <option value="All">All</option>
           <option value="All RMM">Has RMM</option>
           <option value="Online">RMM: Online</option>
           <option value="Warning">RMM: Warning</option>
           <option value="Critical">RMM: Critical/Offline</option>
           <option value="No RMM">No RMM</option>
         </select>
         <select value={securityFilter} onChange={e => setSecurityFilter(e.target.value)} className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
           <option value="All">All Security</option>
           <option value="Managed">Security: Managed</option>
           <option value="Not Managed">Security: Not Managed</option>
           <option value="None">Security: None</option>
           <option value="Threatdown EP">Threatdown EP</option>
           <option value="Threatdown EDR">Threatdown EDR</option>
           <option value="Threatdown MDR">Threatdown MDR</option>
           <option value="Huntress">Huntress</option>
           <option value="Webroot">Webroot</option>
           <option value="Robo Shadow">Robo Shadow</option>
         </select>
         <select value={groupBy} onChange={e => setGroupBy(e.target.value)} className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
           {["None", "Client", "Type", "Location"].map(g => <option key={g}>Group by: {g}</option>)}
         </select>
         <label className="flex items-center gap-2 px-3 py-2 bg-background border border-input rounded-lg text-sm cursor-pointer hover:bg-muted transition-colors">
           <input type="checkbox" checked={showRetired} onChange={e => setShowRetired(e.target.checked)} className="rounded" />
           <span className="text-foreground">View Retired</span>
         </label>
       </div>
      </div>
      <div className="flex-1 overflow-auto px-6 pb-6 pt-4">
      <div className="bg-card border border-border rounded-xl">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-border bg-muted">
              <th className="px-4 py-3 w-10"><input type="checkbox" checked={filtered.length > 0 && selected.length === filtered.length} onChange={toggleAll} className="rounded" /></th>
              {[["asset_tag", "Tag"], ["name", "Name"], ["asset_type", "Type"], ["client_id", "Client"], ["ip_address", "IP"], ["status", "Status"], ["rmm_node_id", "RMM"], ["security", "Security"], [null, "Services"], ["warranty_expiry", "Warranty"]].map(([f, l]) => (
                <th key={l} className={`px-4 py-3 text-left text-xs font-medium text-muted-foreground ${f ? "cursor-pointer hover:text-foreground" : ""}`}
                  onClick={() => f && handleSort(f)}>
                  <span className="flex items-center gap-1">{l} {f && <SortIcon field={f} />}</span>
                </th>
              ))}
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={11} className="text-center py-12 text-muted-foreground">Loading...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={11} className="text-center py-12 text-muted-foreground">No assets found</td></tr>
            ) : Object.entries(grouped).map(([group, items]) => (
              <>
                {groupBy !== "None" && (
                  <tr key={`g-${group}`} className="bg-muted/50">
                    <td colSpan={11} className="px-4 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      {group} ({items.length})
                    </td>
                  </tr>
                )}
                {items.map(a => <AssetRow key={a.id} a={a} />)}
              </>
            ))}
          </tbody>
        </table>
      </div>
      </div>
      {showImport && (
        <ImportCSVModal key={importKey} title="Assets" fieldMap={ASSET_FIELD_MAP} requiredFields={["name"]}
          sampleRow={{ asset_tag: "AST-001", name: "Dell Laptop", asset_type: "Laptop", serial_number: "SN123456", manufacturer: "Dell", model: "Latitude 5520", status: "Active", ip_address: "192.168.1.10" }}
          onImport={handleImport} onClose={() => setShowImport(false)} />
      )}
      {showModal && <AssetFormModal asset={editAsset} clients={clients} products={products} onClose={() => setShowModal(false)} onSave={() => { setShowModal(false); load(); }} />}
      {donorPartAsset && (
        <DonorPartFormModal
          part={{
            source_asset_id: donorPartAsset.id,
            source_asset_name: donorPartAsset.name,
            source_client_id: donorPartAsset.client_id || "",
            source_client_name: getClientName(donorPartAsset.client_id),
            removed_date: new Date().toISOString().slice(0, 10),
            removed_by: user?.email || "",
            status: "Available",
            condition: "Untested",
          }}
          onClose={() => setDonorPartAsset(null)}
          onSave={() => setDonorPartAsset(null)}
        />
      )}
      {openRmmDevice && <NetLockDeviceDetail device={openRmmDevice} onClose={() => setOpenRmmDevice(null)} />}
    </div>
  );
}
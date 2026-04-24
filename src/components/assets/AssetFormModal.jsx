import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { X, Shield, Database, RefreshCw, Eye, Cpu } from "lucide-react";
import RMMDevicePicker from "@/components/assets/RMMDevicePicker";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import AssetCredentials from "@/components/assets/AssetCredentials";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const SERVICE_FLAGS = [
  { key: "is_monitored", label: "Monitored", desc: "Device is actively monitored via RMM", color: "blue" },
  { key: "managed_security", label: "Managed Security", desc: "Security software managed", color: "red" },
  { key: "managed_backup", label: "Managed Backup", desc: "Backup managed and monitored", color: "green" },
  { key: "auto_patching", label: "Auto Patching", desc: "OS & software patches auto-applied", color: "orange" },
  { key: "managed_scripts", label: "Managed Scripts", desc: "Automated scripts/tasks running", color: "purple" },
  { key: "managed_policies", label: "Managed Policies", desc: "Policies & compliance enforced", color: "cyan" },
];

export default function AssetFormModal({ asset, clients, products = [], onClose, onSave }) {
  const getClientNetlockId = (clientId) => clients.find(c => c.id === clientId)?.netlock_tenant_id || null;
  const [form, setForm] = useState(asset || {
    name: "", asset_type: "Desktop", status: "Active", client_id: "", contact_id: "",
    is_monitored: false, managed_security: false, managed_backup: false,
    auto_patching: false, managed_scripts: false, managed_policies: false
  });
  const [tab, setTab] = useState("details");
  const [saving, setSaving] = useState(false);
  const [contacts, setContacts] = useState([]);
  const [selectedClient, setSelectedClient] = useState(() => clients.find(c => c.id === asset?.client_id) || null);
  const originalClientId = useRef(asset?.client_id || "");
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleClientSelect = (client) => {
    setSelectedClient(client);
    // Reset contact when client changes; auto-pick first contact after contacts load
    setForm(f => ({ ...f, client_id: client?.id || "", contact_id: "" }));
  };

  useEffect(() => {
    if (form.client_id) {
      base44.entities.ClientContact.filter({ client_id: form.client_id }).then(loaded => {
        setContacts(loaded);
        // Auto-select first contact when client changes and no contact is set
        if (!form.contact_id && loaded.length > 0) {
          set("contact_id", loaded[0].id);
        }
      });
    } else {
      setContacts([]);
    }
  }, [form.client_id]);

  const save = async () => {
    setSaving(true);
    let savedAsset;
    if (asset?.id) {
      await base44.entities.Asset.update(asset.id, form);
      savedAsset = { ...asset, ...form };
    } else {
      savedAsset = await base44.entities.Asset.create(form);
    }

    // Sync to NetLock if client changed and asset has an RMM node linked
    const clientChanged = form.client_id && form.client_id !== originalClientId.current;
    if (clientChanged && (savedAsset?.rmm_node_id || asset?.rmm_node_id)) {
      base44.functions.invoke("syncAssetTenant", {
        asset_id: savedAsset?.id || asset?.id,
        client_id: form.client_id,
        contact_id: form.contact_id || "",
      }).catch(err => console.warn("NetLock tenant sync failed:", err));
    }

    setSaving(false);
    onSave();
  };

  const TABS = [["details", "Details"], ["rmm", "RMM & Services"], ["more", "More Info"], ["credentials", "Passwords"]];

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-slate-800 flex-shrink-0">
          <h2 className="text-lg font-semibold text-white">{asset ? "Edit Asset" : "Add Asset"}</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex gap-0 px-2 border-b border-slate-800 flex-shrink-0">
          {TABS.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-4 py-2.5 text-sm whitespace-nowrap border-b-2 transition-colors ${tab === k ? "border-blue-500 text-blue-400" : "border-transparent text-slate-400 hover:text-white"}`}>
              {l}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          {tab === "details" && (
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              {[["asset_tag", "Asset Tag"], ["name", "Asset Name *"], ["manufacturer", "Manufacturer"], ["model", "Model"], ["serial_number", "Serial Number"], ["barcode", "Barcode"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-slate-400 mb-1 block">{l}</label>
                  <Input value={form[k] || ""} onChange={e => set(k, e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
                </div>
              ))}
              <div className="md:col-span-2">
                <label className="text-xs text-slate-400 mb-1 block">Client</label>
                <div className="[&_input]:bg-slate-800 [&_input]:border-slate-700 [&_input]:text-white [&_input]:placeholder:text-slate-400 [&_.bg-card]:bg-slate-800 [&_.border-border]:border-slate-700 [&_.text-foreground]:text-white [&_.text-muted-foreground]:text-slate-400 [&_.hover\:bg-muted]:hover:bg-slate-700 [&_.bg-primary\/10]:bg-blue-500/20 [&_.bg-muted]:bg-slate-700">
                  <ClientSearchPicker
                    selectedClient={selectedClient}
                    onSelect={handleClientSelect}
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Contact</label>
                <select value={form.contact_id || ""} onChange={e => set("contact_id", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2" disabled={!form.client_id}>
                  <option value="">None</option>
                  {contacts.map(c => <option key={c.id} value={c.id}>{c.first_name} {c.last_name}{c.job_title ? ` (${c.job_title})` : ""}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Linked Product</label>
                <select value={form.product_id || ""} onChange={e => set("product_id", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                  <option value="">None</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.name}{p.sku ? ` (${p.sku})` : ""}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Type</label>
                <select value={form.asset_type || ""} onChange={e => set("asset_type", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                  {["Desktop", "Laptop", "Server", "Network Device", "Printer", "Mobile", "Tablet", "Monitor", "Phone System", "Other"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Status</label>
                <select value={form.status || ""} onChange={e => set("status", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                  {["Active", "Inactive", "In Repair", "Retired", "Lost/Stolen"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-slate-400 mb-1 block">Location</label>
                <Input value={form.location || ""} onChange={e => set("location", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-slate-400 mb-1 block">Notes</label>
                <textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={2} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2 resize-none" />
              </div>
            </div>
          )}

          {tab === "rmm" && (
            <div className="p-4 space-y-5">
              <div>
                <label className="text-xs text-slate-400 mb-2 block">RMM Device (NetLock)</label>
                <p className="text-xs text-slate-500 mb-2">Devices for the same client and location are shown first. Double-click the badge on the asset list to open the device.</p>
                <RMMDevicePicker
                  value={form.rmm_node_id || ""}
                  onChange={v => set("rmm_node_id", v)}
                  asset={asset}
                  clientNetlockTenantId={getClientNetlockId(form.client_id)}
                />
              </div>

              <div>
                <p className="text-xs text-slate-400 mb-3 font-medium uppercase tracking-wide">Managed Services</p>
                <div className="grid grid-cols-1 gap-2">
                  {SERVICE_FLAGS.map(({ key, label, desc }) => (
                    <label key={key} className="flex items-center gap-3 p-3 bg-slate-800 border border-slate-700 rounded-lg cursor-pointer hover:bg-slate-700/50">
                      <input type="checkbox" checked={!!form[key]} onChange={e => set(key, e.target.checked)} className="rounded w-4 h-4 flex-shrink-0" />
                      <div>
                        <p className="text-sm text-white font-medium">{label}</p>
                        <p className="text-xs text-slate-400">{desc}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "credentials" && (
            <div className="p-4">
              <AssetCredentials assetId={asset?.id} clientId={form.client_id} />
            </div>
          )}

          {tab === "more" && (
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              {[["ip_address", "IP Address"], ["mac_address", "MAC Address"], ["os", "Operating System"], ["os_version", "OS Version"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-slate-400 mb-1 block">{l}</label>
                  <Input value={form[k] || ""} onChange={e => set(k, e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
                </div>
              ))}
              {[["purchase_date", "Purchase Date"], ["warranty_expiry", "Warranty Expiry"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-slate-400 mb-1 block">{l}</label>
                  <Input type="date" value={form[k] || ""} onChange={e => set(k, e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
                </div>
              ))}
              <div className="md:col-span-2">
                <label className="text-xs text-slate-400 mb-1 block">Photo URL</label>
                <Input value={form.photo_url || ""} onChange={e => set("photo_url", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-slate-800 flex-shrink-0">
          <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
          <Button onClick={save} disabled={saving || !form.name} className="bg-blue-600 hover:bg-blue-700">
            {saving ? "Saving..." : "Save Asset"}
          </Button>
        </div>
      </div>
    </div>
  );
}
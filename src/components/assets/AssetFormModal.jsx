import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Shield, Database, RefreshCw, Eye, Cpu, Package, Trash2 } from "lucide-react";
import RMMDevicePicker from "@/components/assets/RMMDevicePicker";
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
  const [attachedProducts, setAttachedProducts] = useState([]);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    if (form.client_id) {
      base44.entities.ClientContact.filter({ client_id: form.client_id }).then(setContacts);
    } else {
      setContacts([]);
    }
  }, [form.client_id]);

  useEffect(() => {
    if (asset?.id) {
      base44.entities.Product.filter({ asset_id: asset.id }).then(setAttachedProducts);
    } else {
      setAttachedProducts([]);
    }
  }, [asset?.id]);

  const save = async () => {
    setSaving(true);
    if (asset?.id) await base44.entities.Asset.update(asset.id, form);
    else await base44.entities.Asset.create(form);
    if (asset?.id) {
      base44.entities.Product.filter({ asset_id: asset.id }).then(setAttachedProducts);
    }
    setSaving(false);
    onSave();
  };

  const TABS = [["details", "Details"], ["rmm", "RMM & Services"], ["products", "Products"], ["more", "More Info"]];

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
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Client</label>
                <select value={form.client_id || ""} onChange={e => set("client_id", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                  <option value="">None</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                </select>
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

          {tab === "products" && (
            <div className="p-4 space-y-4">
              {!asset?.id ? (
                <p className="text-sm text-slate-400">Save the asset first to manage attached products.</p>
              ) : (
                <>
                  <div>
                    <p className="text-xs text-slate-400 mb-3 font-medium uppercase tracking-wide">Attached Products</p>
                    {attachedProducts.length === 0 ? (
                      <p className="text-sm text-slate-500">No products attached to this asset.</p>
                    ) : (
                      <div className="space-y-2">
                        {attachedProducts.map(p => (
                          <div key={p.id} className="flex items-center justify-between p-3 bg-slate-800 border border-slate-700 rounded-lg">
                            <div className="min-w-0">
                              <p className="text-sm text-white font-medium">{p.name}</p>
                              {p.sku && <p className="text-xs text-slate-400">SKU: {p.sku}</p>}
                            </div>
                            <button
                              onClick={async () => {
                                await base44.entities.Product.update(p.id, { asset_id: null });
                                setAttachedProducts(attachedProducts.filter(pr => pr.id !== p.id));
                              }}
                              className="text-slate-400 hover:text-red-400 transition-colors flex-shrink-0"
                              title="Remove from asset"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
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
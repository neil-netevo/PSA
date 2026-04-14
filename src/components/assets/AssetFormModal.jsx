import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Shield, Database, RefreshCw, Eye, Cpu, Edit2, Save, Plus, Trash2 } from "lucide-react";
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
  const [associatedParts, setAssociatedParts] = useState([]);
  const [loadingParts, setLoadingParts] = useState(false);
  const [associatedProducts, setAssociatedProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [editingPartIdx, setEditingPartIdx] = useState(null);
  const [editingPartData, setEditingPartData] = useState({});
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
      setLoadingParts(true);
      setLoadingProducts(true);
      Promise.all([
        base44.entities.Ticket.filter({ client_id: asset.client_id }),
        base44.entities.Invoice.filter({ client_id: asset.client_id }),
        base44.entities.Product.filter({ asset_id: asset.id })
      ]).then(([tickets, invoices, products]) => {
        const parts = [];
        tickets.forEach(t => {
          if (t.parts && Array.isArray(t.parts)) {
            t.parts.forEach(p => {
              if (p.asset_id === asset.id || p.name === asset.name) {
                parts.push({ type: "Ticket", id: t.id, number: t.ticket_number, name: p.name, qty: p.qty, product_id: p.product_id });
              }
            });
          }
        });
        invoices.forEach(inv => {
          if (inv.items && Array.isArray(inv.items)) {
            inv.items.forEach(item => {
              if (item.asset_id === asset.id || item.description === asset.name) {
                parts.push({ type: "Invoice", id: inv.id, number: inv.invoice_number, name: item.description, qty: item.quantity, product_id: item.product_id });
              }
            });
          }
        });
        setAssociatedParts(parts);
        // Filter products to only those with asset_id matching current asset, or referenced in parts
        const linkedProducts = products.filter(p => p.asset_id === asset.id);
        setAssociatedProducts(linkedProducts);
        setLoadingParts(false);
        setLoadingProducts(false);
      });
    }
  }, [asset?.id, asset?.name, asset?.client_id]);

  const save = async () => {
    setSaving(true);
    if (asset?.id) await base44.entities.Asset.update(asset.id, form);
    else await base44.entities.Asset.create(form);
    setSaving(false);
    onSave();
  };

  const TABS = [["details", "Details"], ["rmm", "RMM & Services"], ["parts", "Associated Parts"], ["products", "Linked Products"], ["more", "More Info"]];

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

          {tab === "parts" && (
            <div className="p-4">
              {loadingParts ? (
                <p className="text-xs text-slate-400">Loading associated parts...</p>
              ) : associatedParts.length === 0 ? (
                <p className="text-xs text-slate-400">No associated parts found in tickets or invoices.</p>
              ) : (
                <div className="space-y-2">
                  {associatedParts.map((part, idx) => (
                    <div key={idx} className="p-3 bg-slate-800 border border-slate-700 rounded-lg text-sm">
                      {editingPartIdx === idx ? (
                        <div className="space-y-2">
                          <div>
                            <label className="text-xs text-slate-400 mb-1 block">Name</label>
                            <Input value={editingPartData.name} onChange={e => setEditingPartData({...editingPartData, name: e.target.value})} className="bg-slate-700 border-slate-600 text-white text-xs" />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-xs text-slate-400 mb-1 block">Qty</label>
                              <Input type="number" min="1" value={editingPartData.qty} onChange={e => setEditingPartData({...editingPartData, qty: parseFloat(e.target.value) || 1})} className="bg-slate-700 border-slate-600 text-white text-xs" />
                            </div>
                            <div>
                              <label className="text-xs text-slate-400 mb-1 block">Unit Price</label>
                              <Input type="number" min="0" step="0.01" value={editingPartData.unit_price} onChange={e => setEditingPartData({...editingPartData, unit_price: parseFloat(e.target.value) || 0})} className="bg-slate-700 border-slate-600 text-white text-xs" />
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <Button size="sm" className="h-7 text-xs bg-blue-600 hover:bg-blue-700 flex-1" onClick={() => {
                              const updated = associatedParts.map((p, i) => i === idx ? editingPartData : p);
                              setAssociatedParts(updated);
                              setEditingPartIdx(null);
                              setEditingPartData({});
                            }}>Save</Button>
                            <Button size="sm" variant="outline" className="h-7 text-xs flex-1" onClick={() => {
                              setEditingPartIdx(null);
                              setEditingPartData({});
                            }}>Cancel</Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex justify-between items-start">
                          <div className="flex-1">
                            <p className="text-white font-medium">{part.name}</p>
                            <p className="text-xs text-slate-400 mt-1">
                              {part.type === "Ticket" ? "Ticket" : "Invoice"} #{part.number}
                            </p>
                            {part.unit_price && <p className="text-xs text-slate-400 mt-1">£{part.unit_price}</p>}
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <span className="text-xs bg-slate-700 text-slate-200 px-2 py-1 rounded">x{part.qty || 1}</span>
                            <button onClick={() => {
                              setEditingPartIdx(idx);
                              setEditingPartData({...part});
                            }} className="text-slate-400 hover:text-white transition-colors">
                              <Edit2 className="h-3 w-3" />
                            </button>
                            <button onClick={() => setAssociatedParts(associatedParts.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-red-400 transition-colors">
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "products" && (
            <div className="p-4">
              {loadingProducts ? (
                <p className="text-xs text-slate-400">Loading linked products...</p>
              ) : associatedProducts.length === 0 ? (
                <p className="text-xs text-slate-400">No products linked to this asset.</p>
              ) : (
                <div className="space-y-2">
                  {associatedProducts.map((prod) => (
                    <div key={prod.id} className="p-3 bg-slate-800 border border-slate-700 rounded-lg">
                      <div className="flex justify-between items-start">
                        <div className="flex-1">
                          <p className="text-white font-medium">{prod.name}</p>
                          <p className="text-xs text-slate-400 mt-1">{prod.sku && `SKU: ${prod.sku}`}</p>
                          {prod.sell_price && <p className="text-xs text-slate-400">£{prod.sell_price}</p>}
                        </div>
                        <span className={`text-xs px-2 py-1 rounded ${prod.is_active ? "bg-green-900/30 text-green-400" : "bg-red-900/30 text-red-400"}`}>
                          {prod.is_active ? "Active" : "Inactive"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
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
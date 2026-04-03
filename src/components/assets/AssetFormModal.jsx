import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X } from "lucide-react";
import RMMDevicePicker from "@/components/assets/RMMDevicePicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function AssetFormModal({ asset, clients, products = [], onClose, onSave }) {
  // Find the client's netlock_tenant_id for filtering RMM devices
  const getClientNetlockId = (clientId) => clients.find(c => c.id === clientId)?.netlock_tenant_id || null;
  const [form, setForm] = useState(asset || {
    name: "", asset_type: "Desktop", status: "Active", client_id: "", contact_id: ""
  });
  const [saving, setSaving] = useState(false);
  const [contacts, setContacts] = useState([]);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    if (form.client_id) {
      base44.entities.ClientContact.filter({ client_id: form.client_id }).then(setContacts);
    } else {
      setContacts([]);
    }
  }, [form.client_id]);

  const save = async () => {
    setSaving(true);
    if (asset?.id) await base44.entities.Asset.update(asset.id, form);
    else await base44.entities.Asset.create(form);
    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-4 border-b border-slate-800">
          <h2 className="text-lg font-semibold text-white">{asset ? "Edit Asset" : "Add Asset"}</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {[["asset_tag", "Asset Tag"], ["name", "Asset Name *"], ["manufacturer", "Manufacturer"], ["model", "Model"], ["serial_number", "Serial Number"], ["barcode", "Barcode"], ["ip_address", "IP Address"], ["mac_address", "MAC Address"]].map(([k, l]) => (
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
          {[["os", "Operating System"], ["os_version", "OS Version"]].map(([k, l]) => (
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
            <label className="text-xs text-slate-400 mb-1 block">RMM Device (NetLock)</label>
            <RMMDevicePicker
              value={form.rmm_node_id || ""}
              onChange={v => set("rmm_node_id", v)}
              asset={asset}
              clientNetlockTenantId={getClientNetlockId(form.client_id)}
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Location</label>
            <Input value={form.location || ""} onChange={e => set("location", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-400 mb-1 block">Notes</label>
            <textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={2} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2 resize-none" />
          </div>
        </div>
        <div className="flex justify-end gap-2 p-4 border-t border-slate-800">
          <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
          <Button onClick={save} disabled={saving || !form.name} className="bg-blue-600 hover:bg-blue-700">
            {saving ? "Saving..." : "Save Asset"}
          </Button>
        </div>
      </div>
    </div>
  );
}
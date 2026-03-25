import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { X, Upload, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ProductFormModal({ product, categories, onClose, onSave }) {
  const [form, setForm] = useState(product || {
    name: "", sku: "", barcode: "", description: "", product_type: "Physical",
    cost_price: 0, sell_price: 0, vat_rate: 20, stock_quantity: 0,
    min_stock_level: 0, supplier: "", is_active: true, can_be_asset: false, can_be_rmm: false
  });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [newSerial, setNewSerial] = useState("");

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const uploadPhoto = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    setUploading(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    set("photo_url", file_url);
    setUploading(false);
  };

  const addSerial = () => {
    if (!newSerial.trim()) return;
    set("serial_numbers", [...(form.serial_numbers || []), newSerial.trim()]);
    setNewSerial("");
  };

  const save = async () => {
    setSaving(true);
    if (product?.id) await base44.entities.Product.update(product.id, form);
    else await base44.entities.Product.create(form);
    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-4 border-b border-slate-800">
          <h2 className="text-lg font-semibold text-white">{product ? "Edit Product" : "Add Product"}</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Photo */}
          <div className="md:col-span-2 flex items-center gap-4">
            <div className="w-20 h-20 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center overflow-hidden">
              {form.photo_url ? <img src={form.photo_url} className="w-full h-full object-cover" alt="" /> : <Upload className="h-6 w-6 text-slate-500" />}
            </div>
            <div>
              <label className="cursor-pointer">
                <input type="file" accept="image/*" className="hidden" onChange={uploadPhoto} />
                <span className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-300 hover:bg-slate-700 cursor-pointer">
                  {uploading ? "Uploading..." : "Upload Photo"}
                </span>
              </label>
            </div>
          </div>

          {[["name", "Product Name *"], ["sku", "SKU"], ["barcode", "Barcode"], ["supplier", "Supplier"]].map(([k, l]) => (
            <div key={k}>
              <label className="text-xs text-slate-400 mb-1 block">{l}</label>
              <Input value={form[k] || ""} onChange={e => set(k, e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
          ))}

          <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Level 1 */}
            {(() => {
              const l1 = categories.filter(c => !c.parent_id);
              const selL1 = categories.find(c => c.id === form.category_id);
              // Determine what level the current selection is
              const selL1direct = l1.find(c => c.id === form.category_id);
              const selAsL2 = !selL1direct && categories.find(c => c.id === form.category_id && c.parent_id && l1.some(l => l.id === c.parent_id));
              const selAsL3 = !selL1direct && !selAsL2 && categories.find(c => c.id === form.category_id);
              const currentL1Id = selL1direct?.id || selAsL2?.parent_id || (selAsL3 ? categories.find(c => c.id === selAsL3?.parent_id)?.parent_id : null);
              const l2 = categories.filter(c => c.parent_id === currentL1Id);
              const currentL2Id = selAsL2?.id || (selAsL3 ? selAsL3.parent_id : null);
              const l3 = categories.filter(c => c.parent_id === currentL2Id);
              return (
                <>
                  <div>
                    <label className="text-xs text-slate-400 mb-1 block">Category</label>
                    <select
                      value={currentL1Id || ""}
                      onChange={e => set("category_id", e.target.value || "")}
                      className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2"
                    >
                      <option value="">None</option>
                      {l1.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 mb-1 block">Sub-category</label>
                    <select
                      value={currentL2Id || ""}
                      onChange={e => set("category_id", e.target.value || currentL1Id || "")}
                      disabled={!currentL1Id || l2.length === 0}
                      className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2 disabled:opacity-40"
                    >
                      <option value="">{l2.length === 0 ? "No sub-categories" : "None"}</option>
                      {l2.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 mb-1 block">Sub-sub-category</label>
                    <select
                      value={(selAsL3 ? selAsL3.id : "")}
                      onChange={e => set("category_id", e.target.value || currentL2Id || currentL1Id || "")}
                      disabled={!currentL2Id || l3.length === 0}
                      className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2 disabled:opacity-40"
                    >
                      <option value="">{l3.length === 0 ? "No sub-sub-categories" : "None"}</option>
                      {l3.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                </>
              );
            })()}
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Type</label>
            <select value={form.product_type || ""} onChange={e => set("product_type", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
              {["Physical", "Service", "Software", "Part", "Consumable"].map(v => <option key={v}>{v}</option>)}
            </select>
          </div>

          {[["cost_price", "Cost Price (£)"], ["sell_price", "Sell Price (£)"], ["vat_rate", "VAT Rate %"], ["stock_quantity", "Stock Qty"], ["min_stock_level", "Min Stock Level"]].map(([k, l]) => (
            <div key={k}>
              <label className="text-xs text-slate-400 mb-1 block">{l}</label>
              <Input type="number" value={form[k] ?? 0} onChange={e => set(k, parseFloat(e.target.value))} className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
          ))}

          <div className="md:col-span-2">
            <label className="text-xs text-slate-400 mb-1 block">Description</label>
            <textarea value={form.description || ""} onChange={e => set("description", e.target.value)} rows={2} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2 resize-none" />
          </div>

          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.can_be_asset || false} onChange={e => set("can_be_asset", e.target.checked)} className="rounded" />
              <span className="text-sm text-slate-300">Can be added as Asset</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.can_be_rmm || false} onChange={e => set("can_be_rmm", e.target.checked)} className="rounded" />
              <span className="text-sm text-slate-300">Can be added as RMM Device</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.is_active !== false} onChange={e => set("is_active", e.target.checked)} className="rounded" />
              <span className="text-sm text-slate-300">Active</span>
            </label>
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1 block">Serial Numbers</label>
            <div className="flex gap-2 mb-2">
              <Input value={newSerial} onChange={e => setNewSerial(e.target.value)} placeholder="Add serial number" className="bg-slate-800 border-slate-700 text-white text-sm" onKeyDown={e => e.key === "Enter" && addSerial()} />
              <Button variant="outline" size="icon" onClick={addSerial} className="border-slate-700 flex-shrink-0"><Plus className="h-4 w-4" /></Button>
            </div>
            <div className="flex flex-wrap gap-1">
              {(form.serial_numbers || []).map((s, i) => (
                <span key={i} className="px-2 py-0.5 rounded bg-slate-700 text-xs text-slate-300 flex items-center gap-1">
                  {s}
                  <button onClick={() => set("serial_numbers", form.serial_numbers.filter((_, j) => j !== i))} className="text-slate-500 hover:text-red-400 ml-1">×</button>
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 p-4 border-t border-slate-800">
          <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
          <Button onClick={save} disabled={saving || !form.name} className="bg-blue-600 hover:bg-blue-700">
            {saving ? "Saving..." : "Save Product"}
          </Button>
        </div>
      </div>
    </div>
  );
}
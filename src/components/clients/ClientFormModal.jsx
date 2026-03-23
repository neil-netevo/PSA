import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ClientFormModal({ client, onClose, onSave }) {
  const [form, setForm] = useState(client || {
    company_name: "", contact_name: "", email: "", phone: "", mobile: "",
    address_line1: "", city: "", postcode: "", country: "UK",
    client_type: "Break/Fix", status: "Active", payment_terms: "30 Days"
  });
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    if (client?.id) await base44.entities.Client.update(client.id, form);
    else await base44.entities.Client.create(form);
    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-4 border-b border-slate-800">
          <h2 className="text-lg font-semibold text-white">{client ? "Edit Client" : "Add Client"}</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {[["company_name", "Company Name *"], ["contact_name", "Contact Name"], ["email", "Email"], ["phone", "Phone"], ["mobile", "Mobile"], ["website", "Website"], ["vat_number", "VAT Number"], ["account_number", "Account Number"]].map(([k, l]) => (
            <div key={k}>
              <label className="text-xs text-slate-400 mb-1 block">{l}</label>
              <Input value={form[k] || ""} onChange={e => set(k, e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
          ))}
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Client Type</label>
            <select value={form.client_type || ""} onChange={e => set("client_type", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
              {["Managed Services", "Break/Fix", "Retail", "Internal", "Prospect"].map(v => <option key={v}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Status</label>
            <select value={form.status || ""} onChange={e => set("status", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
              {["Active", "Inactive", "Prospect", "On Hold"].map(v => <option key={v}>{v}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-400 mb-1 block">Address</label>
            <Input value={form.address_line1 || ""} onChange={e => set("address_line1", e.target.value)} placeholder="Address line 1" className="bg-slate-800 border-slate-700 text-white text-sm mb-2" />
            <Input value={form.address_line2 || ""} onChange={e => set("address_line2", e.target.value)} placeholder="Address line 2" className="bg-slate-800 border-slate-700 text-white text-sm" />
          </div>
          {[["city", "City"], ["county", "County"], ["postcode", "Postcode"]].map(([k, l]) => (
            <div key={k}>
              <label className="text-xs text-slate-400 mb-1 block">{l}</label>
              <Input value={form[k] || ""} onChange={e => set(k, e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
          ))}
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Payment Terms</label>
            <select value={form.payment_terms || ""} onChange={e => set("payment_terms", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
              {["Immediate", "7 Days", "14 Days", "30 Days", "60 Days"].map(v => <option key={v}>{v}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-400 mb-1 block">Notes</label>
            <textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={3} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2 resize-none" />
          </div>
        </div>
        <div className="flex justify-end gap-2 p-4 border-t border-slate-800">
          <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
          <Button onClick={save} disabled={saving || !form.company_name} className="bg-blue-600 hover:bg-blue-700">
            {saving ? "Saving..." : "Save Client"}
          </Button>
        </div>
      </div>
    </div>
  );
}
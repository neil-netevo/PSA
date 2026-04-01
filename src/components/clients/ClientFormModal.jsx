import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Plus, Trash2, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ClientFormModal({ client, onClose, onSave }) {
  const [tab, setTab] = useState("details");
  const [form, setForm] = useState(client || {
    company_name: "", first_name: "", last_name: "", email: "", phone: "", mobile: "",
    address_line1: "", city: "", postcode: "", country: "UK",
    client_type: "Break/Fix", status: "Active", payment_terms: "30 Days"
  });
  const [saving, setSaving] = useState(false);
  const [contacts, setContacts] = useState([]);
  const [newContact, setNewContact] = useState({ first_name: "", last_name: "", job_title: "", email: "", phone: "", mobile: "" });
  const [addingContact, setAddingContact] = useState(false);

  useEffect(() => {
    if (client?.id) {
      base44.entities.ClientContact.filter({ client_id: client.id }).then(setContacts);
    }
  }, [client?.id]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    if (client?.id) await base44.entities.Client.update(client.id, form);
    else await base44.entities.Client.create(form);
    setSaving(false);
    onSave();
  };

  const saveContact = async () => {
    if (!newContact.first_name) return;
    const created = await base44.entities.ClientContact.create({ ...newContact, client_id: client?.id || "" });
    setContacts(prev => [...prev, created]);
    setNewContact({ first_name: "", last_name: "", job_title: "", email: "", phone: "", mobile: "" });
    setAddingContact(false);
  };

  const deleteContact = async (id) => {
    await base44.entities.ClientContact.delete(id);
    setContacts(prev => prev.filter(c => c.id !== id));
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-slate-800 flex-shrink-0">
          <h2 className="text-lg font-semibold text-white">{client ? "Edit Client" : "Add Client"}</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex gap-1 px-4 border-b border-slate-800 flex-shrink-0">
          {[["details", "Details"], ["contacts", "Contacts"]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-4 py-2 text-sm border-b-2 transition-colors ${tab === k ? "border-blue-500 text-blue-400" : "border-transparent text-slate-400 hover:text-white"}`}>
              {l}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          {tab === "details" && (
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="text-xs text-slate-400 mb-1 block">Company Name *</label>
                <Input value={form.company_name || ""} onChange={e => set("company_name", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
              </div>
              {[["first_name", "First Name"], ["last_name", "Last Name"], ["email", "Email"], ["phone", "Phone"], ["mobile", "Mobile"], ["website", "Website"], ["vat_number", "VAT Number"], ["account_number", "Account Number"]].map(([k, l]) => (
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
          )}

          {tab === "contacts" && (
            <div className="p-4 space-y-3">
              {!client?.id && (
                <p className="text-sm text-slate-400 bg-slate-800 rounded-lg p-3">Save the client first before adding contacts.</p>
              )}
              {contacts.map(c => (
                <div key={c.id} className="flex items-center gap-3 p-3 bg-slate-800 border border-slate-700 rounded-lg">
                  <div className="w-8 h-8 rounded-full bg-blue-600/20 flex items-center justify-center flex-shrink-0">
                    <User className="h-4 w-4 text-blue-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white">{c.first_name} {c.last_name}</p>
                    <p className="text-xs text-slate-400">{[c.job_title, c.email, c.phone].filter(Boolean).join(" • ")}</p>
                  </div>
                  <button onClick={() => deleteContact(c.id)} className="text-slate-500 hover:text-red-400 flex-shrink-0">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}

              {addingContact ? (
                <div className="bg-slate-800 border border-slate-700 rounded-lg p-4 space-y-3">
                  <p className="text-sm font-medium text-white">New Contact</p>
                  <div className="grid grid-cols-2 gap-3">
                    {[["first_name", "First Name *"], ["last_name", "Last Name"], ["job_title", "Job Title"], ["email", "Email"], ["phone", "Phone"], ["mobile", "Mobile"]].map(([k, l]) => (
                      <div key={k}>
                        <label className="text-xs text-slate-400 mb-1 block">{l}</label>
                        <Input value={newContact[k] || ""} onChange={e => setNewContact(n => ({ ...n, [k]: e.target.value }))} className="bg-slate-900 border-slate-600 text-white text-sm h-8" />
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2 justify-end">
                    <Button variant="outline" size="sm" onClick={() => setAddingContact(false)} className="border-slate-600 text-slate-300">Cancel</Button>
                    <Button size="sm" onClick={saveContact} disabled={!newContact.first_name} className="bg-blue-600 hover:bg-blue-700">Save Contact</Button>
                  </div>
                </div>
              ) : (
                client?.id && (
                  <Button variant="outline" size="sm" onClick={() => setAddingContact(true)} className="border-slate-600 text-slate-300 w-full">
                    <Plus className="h-4 w-4 mr-1" /> Add Contact
                  </Button>
                )
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-slate-800 flex-shrink-0">
          <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
          <Button onClick={save} disabled={saving || !form.company_name} className="bg-blue-600 hover:bg-blue-700">
            {saving ? "Saving..." : "Save Client"}
          </Button>
        </div>
      </div>
    </div>
  );
}
import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { ShieldCheck, Plus, Eye, EyeOff, Lock, Search, X, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function Security() {
  const [credentials, setCredentials] = useState([]);
  const [clients, setClients] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [showPasswordId, setShowPasswordId] = useState(null);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ name: "", credential_type: "Login", client_id: "", contact_id: "", username: "", encrypted_password: "", url: "", notes: "" });
  const [loading, setLoading] = useState(true);
  const [editCred, setEditCred] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = () =>
    Promise.all([
      base44.entities.SecureCredential.list(),
      base44.entities.Client.list(),
    ]).then(([c, cl]) => { setCredentials(c); setClients(cl); setLoading(false); });

  useEffect(() => { load(); }, []);

  const BLANK = { name: "", credential_type: "Login", client_id: "", contact_id: "", username: "", encrypted_password: "", url: "", notes: "" };

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "-";

  const openAdd = () => { setForm(BLANK); setEditCred(null); setContacts([]); setShowModal(true); };
  const openEdit = async (c) => {
    setForm({ name: c.name, credential_type: c.credential_type, client_id: c.client_id || "", contact_id: c.contact_id || "", username: c.username || "", encrypted_password: c.encrypted_password || "", url: c.url || "", notes: c.notes || "" });
    setEditCred(c);
    if (c.client_id) {
      const ct = await base44.entities.ClientContact.filter({ client_id: c.client_id });
      setContacts(ct);
    } else {
      setContacts([]);
    }
    setShowModal(true);
  };

  const loadContactsForClient = async (clientId) => {
    if (clientId) {
      const c = await base44.entities.ClientContact.filter({ client_id: clientId });
      setContacts(c);
    } else {
      setContacts([]);
    }
  };

  const saveCredential = async () => {
    setSaving(true);
    if (editCred?.id) {
      await base44.entities.SecureCredential.update(editCred.id, form);
    } else {
      await base44.entities.SecureCredential.create(form);
    }
    await load();
    setSaving(false);
    setShowModal(false);
    setEditCred(null);
    setForm(BLANK);
    setContacts([]);
  };

  const deleteCred = async (id) => {
    if (!confirm("Delete this credential?")) return;
    await base44.entities.SecureCredential.delete(id);
    await load();
  };

  const filteredCreds = credentials.filter(c =>
    c.name?.toLowerCase().includes(search.toLowerCase()) ||
    c.username?.toLowerCase().includes(search.toLowerCase()) ||
    getClientName(c.client_id).toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6 space-y-4 pb-[38px]">
      <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
        <ShieldCheck className="h-6 w-6 text-blue-500" /> Credential Vault
      </h1>

      <div className="flex gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search credentials..." className="pl-9" />
        </div>
        <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={openAdd}>
          <Plus className="h-4 w-4 mr-1" /> Add Credential
        </Button>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              <th className="px-4 py-3 text-left text-xs text-muted-foreground">Name</th>
              <th className="px-4 py-3 text-left text-xs text-muted-foreground">Client</th>
              <th className="px-4 py-3 text-left text-xs text-muted-foreground">Type</th>
              <th className="px-4 py-3 text-left text-xs text-muted-foreground">Username</th>
              <th className="px-4 py-3 text-left text-xs text-muted-foreground">URL/Host</th>
              <th className="px-4 py-3 text-left text-xs text-muted-foreground">Password</th>
              <th className="px-4 py-3 text-right text-xs text-muted-foreground">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading
              ? <tr><td colSpan={7} className="text-center py-12 text-muted-foreground">Loading...</td></tr>
              : filteredCreds.length === 0
                ? <tr><td colSpan={7} className="text-center py-12 text-muted-foreground">No credentials found</td></tr>
                : filteredCreds.map(c => (
                  <tr key={c.id} className="border-b border-border hover:bg-muted/50 cursor-pointer" onDoubleClick={() => openEdit(c)}>
                    <td className="px-4 py-3 font-medium text-foreground">{c.name}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{getClientName(c.client_id)}</td>
                    <td className="px-4 py-3"><span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{c.credential_type}</span></td>
                    <td className="px-4 py-3 text-muted-foreground font-mono text-xs">{c.username}</td>
                    <td className="px-4 py-3 text-muted-foreground text-xs">{c.url}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">
                          {showPasswordId === c.id ? c.encrypted_password : "••••••••••••"}
                        </span>
                        <button onClick={() => setShowPasswordId(showPasswordId === c.id ? null : c.id)} className="text-muted-foreground hover:text-foreground">
                          {showPasswordId === c.id ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 justify-end">
                        <button title="Copy password" onClick={() => navigator.clipboard.writeText(c.encrypted_password)}
                          className="h-7 w-7 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => openEdit(c)}
                          className="h-7 w-7 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => deleteCred(c.id)}
                          className="h-7 w-7 flex items-center justify-center rounded text-red-400 hover:text-red-600 hover:bg-red-50 transition-colors">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-border rounded-xl w-full max-w-lg shadow-xl">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h2 className="text-lg font-semibold text-foreground flex items-center gap-2"><Lock className="h-5 w-5 text-blue-500" /> {editCred ? "Edit Credential" : "Add Credential"}</h2>
              <button onClick={() => setShowModal(false)}><X className="h-5 w-5 text-muted-foreground" /></button>
            </div>
            <div className="p-4 space-y-3">
              {[["name", "Credential Name *"], ["username", "Username"], ["encrypted_password", "Password"], ["url", "URL / Host"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-muted-foreground mb-1 block">{l}</label>
                  <Input type={k === "encrypted_password" ? "password" : "text"} value={form[k] || ""} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} className="text-sm" />
                </div>
              ))}
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Type</label>
                <select value={form.credential_type} onChange={e => setForm(f => ({ ...f, credential_type: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {["Login", "Windows Login", "BIOS/PIN", "Bitlocker Key", "API Key", "Certificate", "SSH Key", "Router/Switch", "WiFi", "Other"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Client</label>
                <select value={form.client_id || ""} onChange={e => { setForm(f => ({ ...f, client_id: e.target.value, contact_id: "" })); loadContactsForClient(e.target.value); }} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="">None</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                </select>
              </div>
              {contacts.length > 0 && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Contact</label>
                  <select value={form.contact_id || ""} onChange={e => setForm(f => ({ ...f, contact_id: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                    <option value="">None</option>
                    {contacts.map(c => <option key={c.id} value={c.id}>{c.first_name} {c.last_name}{c.job_title ? ` (${c.job_title})` : ""}</option>)}
                  </select>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 p-4 border-t border-border">
              <Button variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
              <Button onClick={saveCredential} disabled={!form.name || saving} className="bg-blue-600 hover:bg-blue-700 text-white">{saving ? "Saving..." : "Save"}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
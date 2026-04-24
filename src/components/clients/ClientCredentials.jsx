import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Eye, EyeOff, Lock, Trash2, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ALL_CRED_TYPES = ["Login", "Windows Login", "BIOS/PIN", "Bitlocker Key", "API Key", "Certificate", "SSH Key", "Router/Switch", "WiFi", "Other"];
const BLANK = { name: "", credential_type: "Login", username: "", encrypted_password: "", url: "", notes: "" };

export default function ClientCredentials({ clientId, credentials, onRefresh }) {
  const [showModal, setShowModal] = useState(false);
  const [editCred, setEditCred] = useState(null);
  const [form, setForm] = useState(BLANK);
  const [showPassIds, setShowPassIds] = useState({});
  const [saving, setSaving] = useState(false);

  const openAdd = () => { setForm(BLANK); setEditCred(null); setShowModal(true); };
  const openEdit = (c) => { setForm({ name: c.name, credential_type: c.credential_type, username: c.username || "", encrypted_password: c.encrypted_password || "", url: c.url || "", notes: c.notes || "" }); setEditCred(c); setShowModal(true); };

  const save = async () => {
    setSaving(true);
    const data = { ...form, client_id: clientId };
    if (editCred?.id) {
      await base44.entities.SecureCredential.update(editCred.id, data);
    } else {
      await base44.entities.SecureCredential.create(data);
    }
    setSaving(false);
    setShowModal(false);
    onRefresh();
  };

  const deleteCred = async (id) => {
    if (!confirm("Delete this credential?")) return;
    await base44.entities.SecureCredential.delete(id);
    onRefresh();
  };

  const togglePass = (id) => setShowPassIds(p => ({ ...p, [id]: !p[id] }));

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={openAdd}>
          <Plus className="h-4 w-4 mr-1" /> Add Credential
        </Button>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              {["Name", "Type", "Username", "URL / Host", "Password", ""].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {credentials.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-12">
                  <Lock className="h-8 w-8 text-muted-foreground mx-auto mb-2 opacity-40" />
                  <p className="text-muted-foreground text-sm">No credentials stored</p>
                </td>
              </tr>
            ) : credentials.map(c => (
              <tr key={c.id} className="border-b border-border hover:bg-muted/50 cursor-pointer" onDoubleClick={() => openEdit(c)}>
                <td className="px-4 py-3 font-medium text-foreground">{c.name}</td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{c.credential_type}</span>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{c.username || "—"}</td>
                <td className="px-4 py-3 text-xs text-muted-foreground truncate max-w-32">{c.url || "—"}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-muted-foreground">
                      {showPassIds[c.id] ? c.encrypted_password : "••••••••"}
                    </span>
                    <button onClick={() => togglePass(c.id)} className="text-muted-foreground hover:text-foreground">
                      {showPassIds[c.id] ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-1 justify-end">
                    <button title="Copy password" onClick={() => { navigator.clipboard.writeText(c.encrypted_password); }}
                      className="h-7 w-7 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => openEdit(c)}
                      className="px-2 py-1 rounded text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors h-7">
                      Edit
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
          <div className="bg-card border border-border rounded-xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
                <Lock className="h-5 w-5 text-blue-500" />
                {editCred ? "Edit Credential" : "Add Credential"}
              </h2>
              <Button variant="ghost" size="icon" onClick={() => setShowModal(false)}>×</Button>
            </div>
            <div className="p-4 space-y-3">
              {[["name", "Credential Name *"], ["username", "Username"], ["url", "URL / Host"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-muted-foreground mb-1 block">{l}</label>
                  <Input value={form[k] || ""} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} />
                </div>
              ))}
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Password</label>
                <Input type="text" value={form.encrypted_password || ""} onChange={e => setForm(f => ({ ...f, encrypted_password: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Type</label>
                <select value={form.credential_type} onChange={e => setForm(f => ({ ...f, credential_type: e.target.value }))}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {ALL_CRED_TYPES.map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
                <Input value={form.notes || ""} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
              </div>
            </div>
            <div className="flex justify-end gap-2 p-4 border-t border-border">
              <Button variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
              <Button onClick={save} disabled={saving || !form.name} className="bg-blue-600 hover:bg-blue-700 text-white">
                {saving ? "Saving..." : "Save"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
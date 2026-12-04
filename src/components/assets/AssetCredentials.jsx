import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Eye, EyeOff, Lock, Trash2, Copy, ClipboardCheck, Pencil, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useVaultUnlock } from "@/hooks/useVaultUnlock";
import { useAuth } from "@/lib/AuthContext";
import VaultUnlockBar from "@/components/vault/VaultUnlockBar";

const ASSET_CRED_TYPES = ["Windows Login", "BIOS/PIN", "Bitlocker Key", "Login", "SSH Key", "Other"];
const BLANK = { name: "", credential_type: "Windows Login", username: "", encrypted_password: "", notes: "" };

export default function AssetCredentials({ assetId, clientId }) {
  const vault = useVaultUnlock();
  const { user } = useAuth();
  // Deleting a credential is admin-only (SecureCredential.jsonc rls).
  const canDelete = user?.role === "admin";
  const [credentials, setCredentials] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [editCred, setEditCred] = useState(null);
  const [form, setForm] = useState(BLANK);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revealed, setRevealed] = useState({});
  const [revealing, setRevealing] = useState({});
  const [copiedId, setCopiedId] = useState(null);

  // Clear any revealed passwords when the vault re-locks
  useEffect(() => {
    if (!vault.unlocked) { setRevealed({}); setRevealing({}); }
  }, [vault.unlocked]);

  const load = () => {
    if (!assetId) { setLoading(false); return; }
    base44.entities.SecureCredential.filter({ asset_id: assetId })
      .then(r => { setCredentials(r); setLoading(false); });
  };

  useEffect(() => { load(); }, [assetId]);

  const openAdd = () => { setForm(BLANK); setEditCred(null); setPasswordTouched(false); setShowModal(true); };
  const openEdit = (c) => {
    setForm({ name: c.name, credential_type: c.credential_type, username: c.username || "", encrypted_password: "", notes: c.notes || "" });
    setEditCred(c);
    setPasswordTouched(false);
    setShowModal(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = { ...form, asset_id: assetId, client_id: clientId };
      if (passwordTouched && form.encrypted_password) {
        const encRes = await base44.functions.invoke("vaultAccess", {
          action: "encrypt",
          plaintext: form.encrypted_password,
        });
        payload.encrypted_password = encRes.data?.ciphertext || form.encrypted_password;
      } else if (!passwordTouched && editCred?.id) {
        delete payload.encrypted_password;
      }
      if (editCred?.id) {
        await base44.entities.SecureCredential.update(editCred.id, payload);
      } else {
        await base44.entities.SecureCredential.create(payload);
      }
      setShowModal(false);
      load();
    } catch (err) {
      alert("Error saving credential: " + (err.message || "Unknown error"));
    } finally {
      setSaving(false);
    }
  };

  const deleteCred = async (id) => {
    if (!confirm("Delete this credential?")) return;
    await base44.entities.SecureCredential.delete(id);
    load();
  };

  const handleReveal = async (c) => {
    if (!vault.unlocked) { vault.setShowUnlockForm(true); return; }
    if (revealed[c.id]) {
      setRevealed(prev => { const n = { ...prev }; delete n[c.id]; return n; });
      return;
    }
    setRevealing(r => ({ ...r, [c.id]: true }));
    try {
      const plaintext = await vault.reveal(c);
      setRevealed(prev => ({ ...prev, [c.id]: plaintext || "" }));
    } catch (err) {
      alert("Failed to decrypt: " + (err.message || "Unknown error"));
    } finally {
      setRevealing(r => ({ ...r, [c.id]: false }));
    }
  };

  const handleCopy = async (c) => {
    if (!vault.unlocked) { vault.setShowUnlockForm(true); return; }
    let value = revealed[c.id];
    if (!value) {
      setRevealing(r => ({ ...r, [c.id]: true }));
      try {
        value = await vault.reveal(c);
        setRevealed(prev => ({ ...prev, [c.id]: value || "" }));
      } catch (err) {
        alert("Failed to decrypt: " + (err.message || "Unknown error"));
        setRevealing(r => ({ ...r, [c.id]: false }));
        return;
      }
      setRevealing(r => ({ ...r, [c.id]: false }));
    }
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedId(c.id);
    vault.logCopy(c);
    setTimeout(() => { navigator.clipboard.writeText("").catch(() => {}); setCopiedId(null); }, 30000);
  };

  if (!assetId) return (
    <div className="p-4 text-center text-slate-400 text-sm">Save the asset first to manage credentials.</div>
  );

  return (
    <div className="space-y-3">
      <VaultUnlockBar
        unlocked={vault.unlocked}
        showUnlockForm={vault.showUnlockForm}
        setShowUnlockForm={vault.setShowUnlockForm}
        passwordInput={vault.passwordInput}
        setPasswordInput={vault.setPasswordInput}
        unlock={vault.unlock}
        cancelUnlock={vault.cancelUnlock}
        unlocking={vault.unlocking}
        unlockError={vault.unlockError}
      />

      <div className="flex justify-end">
        <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={openAdd}>
          <Plus className="h-4 w-4 mr-1" /> Add Password
        </Button>
      </div>

      {loading ? (
        <p className="text-center text-slate-400 text-sm py-4">Loading...</p>
      ) : credentials.length === 0 ? (
        <div className="text-center py-8">
          <Lock className="h-8 w-8 text-slate-600 mx-auto mb-2" />
          <p className="text-slate-400 text-sm">No passwords stored for this device</p>
        </div>
      ) : (
        <div className="space-y-2">
          {credentials.map(c => (
            <div key={c.id} className="bg-slate-800 border border-slate-700 rounded-lg p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-white">{c.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 text-xs">{c.credential_type}</span>
                  </div>
                  {c.username && <p className="text-xs text-slate-400 mt-1 font-mono">User: {c.username}</p>}
                  <div className="flex items-center gap-2 mt-1">
                    <span className="font-mono text-xs text-slate-300">
                      {!vault.unlocked ? "🔒 Locked" : revealing[c.id] ? "..." : (revealed[c.id] || "••••••••••••")}
                    </span>
                    <button onClick={() => handleReveal(c)} disabled={revealing[c.id]}
                      title={vault.unlocked ? (revealed[c.id] ? "Hide" : "Show") : "Unlock vault first"}
                      className="text-slate-500 hover:text-slate-300 disabled:opacity-50">
                      {revealing[c.id] ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : revealed[c.id] ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                    <button onClick={() => handleCopy(c)} disabled={!vault.unlocked}
                      title={vault.unlocked ? "Copy" : "Unlock vault first"}
                      className="text-slate-500 hover:text-slate-300 disabled:opacity-50">
                      {copiedId === c.id ? <ClipboardCheck className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  {c.notes && <p className="text-xs text-slate-500 mt-1">{c.notes}</p>}
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <button onClick={() => openEdit(c)} className="h-7 w-7 flex items-center justify-center rounded text-slate-400 hover:text-white hover:bg-slate-700">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  {canDelete && (
                  <button onClick={() => deleteCred(c.id)} className="h-7 w-7 flex items-center justify-center rounded text-red-400 hover:text-red-300 hover:bg-red-900/20">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between p-4 border-b border-slate-700">
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Lock className="h-4 w-4 text-blue-400" />
                {editCred ? "Edit Password" : "Add Password"}
              </h2>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Name *</label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Admin Login" className="bg-slate-800 border-slate-700 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Type</label>
                <select value={form.credential_type} onChange={e => setForm(f => ({ ...f, credential_type: e.target.value }))}
                  className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                  {ASSET_CRED_TYPES.map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Username</label>
                <Input value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} placeholder="e.g. Administrator" className="bg-slate-800 border-slate-700 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Password / Key</label>
                <Input type="password" value={passwordTouched ? form.encrypted_password : ""}
                  onChange={e => { setForm(f => ({ ...f, encrypted_password: e.target.value })); setPasswordTouched(true); }}
                  placeholder={editCred?.id ? "Leave blank to keep unchanged" : "Password or recovery key"}
                  className="bg-slate-800 border-slate-700 text-white" />
                <p className="text-[10px] text-slate-500 mt-1">🔐 Encrypted at rest with AES-256 (server-side).</p>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Notes</label>
                <Input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Optional notes" className="bg-slate-800 border-slate-700 text-white" />
              </div>
            </div>
            <div className="flex justify-end gap-2 p-4 border-t border-slate-700">
              <Button variant="outline" onClick={() => setShowModal(false)} className="border-slate-700 text-slate-300">Cancel</Button>
              <Button onClick={save} disabled={saving || !form.name} className="bg-blue-600 hover:bg-blue-700">
                {saving ? "Saving..." : "Save"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
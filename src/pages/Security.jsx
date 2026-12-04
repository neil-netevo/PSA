import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { ShieldCheck, Plus, Eye, EyeOff, Lock, Search, X, Pencil, Trash2, Unlock, Loader2, Copy, ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import UnifiedSecurityAlertsPanel from "@/components/security/UnifiedSecurityAlertsPanel";

const UNLOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes

export default function Security() {
  const { user } = useAuth();
  const [credentials, setCredentials] = useState([]);
  const [clients, setClients] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ name: "", credential_type: "Login", client_id: "", contact_id: "", username: "", encrypted_password: "", url: "", notes: "" });
  const [loading, setLoading] = useState(true);
  const [editCred, setEditCred] = useState(null);
  const [saving, setSaving] = useState(false);

  // Vault lock state
  const [unlocked, setUnlocked] = useState(false);
  const [unlockExpiry, setUnlockExpiry] = useState(null);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [showUnlockForm, setShowUnlockForm] = useState(false);
  const [revealed, setRevealed] = useState({});
  const [revealing, setRevealing] = useState({});
  const [copiedId, setCopiedId] = useState(null);
  const tokenRef = useRef(null);

  // Auto-lock after expiry
  useEffect(() => {
    if (!unlockExpiry) return;
    const ms = unlockExpiry - Date.now();
    if (ms <= 0) {
      setUnlocked(false);
      setUnlockExpiry(null);
      setRevealed({});
      tokenRef.current = null;
      return;
    }
    const t = setTimeout(() => {
      setUnlocked(false);
      setUnlockExpiry(null);
      setRevealed({});
      tokenRef.current = null;
    }, ms);
    return () => clearTimeout(t);
  }, [unlockExpiry]);

  const handleUnlock = async () => {
    setUnlocking(true);
    setUnlockError("");
    try {
      const res = await base44.functions.invoke("vaultAccess", {
        action: "unlock",
        email: user?.email,
        password: passwordInput,
      });
      if (res.data?.verified && res.data?.token) {
        tokenRef.current = res.data.token;
        setUnlocked(true);
        setUnlockExpiry(Date.now() + UNLOCK_DURATION_MS);
        setShowUnlockForm(false);
        setPasswordInput("");
      } else {
        setUnlockError(res.data?.error || "Invalid credentials");
      }
    } catch (err) {
      setUnlockError(err.response?.data?.error || "Unlock failed");
    } finally {
      setUnlocking(false);
    }
  };

  const handleReveal = async (cred) => {
    if (!unlocked) {
      setShowUnlockForm(true);
      return;
    }
    if (revealed[cred.id]) {
      setRevealed(prev => { const n = { ...prev }; delete n[cred.id]; return n; });
      return;
    }
    setRevealing(r => ({ ...r, [cred.id]: true }));
    try {
      const res = await base44.functions.invoke("vaultAccess", {
        action: "decrypt",
        ciphertext: cred.encrypted_password,
        credentialId: cred.id,
        credentialName: cred.name,
        vault_token: tokenRef.current,
      });
      setRevealed(prev => ({ ...prev, [cred.id]: res.data?.plaintext || "" }));
    } catch (err) {
      setUnlockError("Failed to decrypt: " + (err.message || "Unknown error"));
    } finally {
      setRevealing(r => ({ ...r, [cred.id]: false }));
    }
  };

  const copyPassword = async (cred) => {
    if (!unlocked) {
      setShowUnlockForm(true);
      return;
    }
    let value = revealed[cred.id];
    if (!value) {
      setRevealing(r => ({ ...r, [cred.id]: true }));
      try {
        const res = await base44.functions.invoke("vaultAccess", {
          action: "decrypt",
          ciphertext: cred.encrypted_password,
          credentialId: cred.id,
          credentialName: cred.name,
          vault_token: tokenRef.current,
        });
        value = res.data?.plaintext || "";
        setRevealed(prev => ({ ...prev, [cred.id]: value }));
      } catch (err) {
        setUnlockError("Failed to decrypt: " + (err.message || "Unknown error"));
        setRevealing(r => ({ ...r, [cred.id]: false }));
        return;
      }
      setRevealing(r => ({ ...r, [cred.id]: false }));
    }
    navigator.clipboard.writeText(value);
    setCopiedId(cred.id);
    base44.functions.invoke("vaultAccess", {
      action: "copy",
      credentialId: cred.id,
      credentialName: cred.name,
      vault_token: tokenRef.current,
    }).catch(() => {});
    setTimeout(() => { navigator.clipboard.writeText("").catch(() => {}); setCopiedId(null); }, 30000);
  };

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
    try {
      const payload = { ...form };
      const passwordChanged = !editCred || payload.encrypted_password !== editCred.encrypted_password;
      if (passwordChanged && payload.encrypted_password) {
        const encRes = await base44.functions.invoke("vaultAccess", {
          action: "encrypt",
          plaintext: payload.encrypted_password,
        });
        payload.encrypted_password = encRes.data?.ciphertext || payload.encrypted_password;
      } else if (!passwordChanged && editCred?.id) {
        // Password unchanged on edit — keep the stored ciphertext
        delete payload.encrypted_password;
      }
      if (editCred?.id) {
        await base44.entities.SecureCredential.update(editCred.id, payload);
      } else {
        await base44.entities.SecureCredential.create(payload);
      }
      await load();
      setShowModal(false);
      setEditCred(null);
      setForm(BLANK);
      setContacts([]);
    } catch (err) {
      alert("Error saving credential: " + (err.message || "Unknown error"));
    } finally {
      setSaving(false);
    }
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
      <UnifiedSecurityAlertsPanel />
      <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
        <ShieldCheck className="h-6 w-6 text-primary" /> Credential Vault
      </h1>

      <div className="flex gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search credentials..." className="pl-9" />
        </div>
        <Button size="sm" className="bg-primary hover:bg-primary/90" onClick={openAdd}>
          <Plus className="h-4 w-4 mr-1" /> Add Credential
        </Button>
      </div>

      {/* Unlock bar */}
      {!unlocked && !showUnlockForm && (
        <div className="flex items-center gap-2 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-lg p-2">
          <Lock className="h-4 w-4 text-amber-600 flex-shrink-0" />
          <p className="text-xs text-amber-700 dark:text-amber-400 flex-1">Vault is locked. Re-authenticate to reveal passwords.</p>
          <Button size="sm" variant="outline" onClick={() => setShowUnlockForm(true)} className="h-7 text-xs border-amber-300 text-amber-700 dark:text-amber-400">
            <Unlock className="h-3 w-3 mr-1" /> Unlock
          </Button>
        </div>
      )}

      {/* Unlock form */}
      {showUnlockForm && !unlocked && (
        <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-lg p-3 space-y-2">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">Re-authenticate to unlock vault</p>
          <Input
            type="password"
            value={passwordInput}
            onChange={e => setPasswordInput(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleUnlock()}
            placeholder="Enter your password"
            className="h-8 text-sm"
            autoFocus
          />
          {unlockError && <p className="text-xs text-red-500">{unlockError}</p>}
          <div className="flex gap-2">
            <Button size="sm" onClick={handleUnlock} disabled={unlocking || !passwordInput} className="h-7 text-xs">
              {unlocking ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Unlock className="h-3 w-3 mr-1" />}
              {unlocking ? "Verifying..." : "Unlock"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => { setShowUnlockForm(false); setPasswordInput(""); setUnlockError(""); }} className="h-7 text-xs">
              Cancel
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground">Vault auto-locks after 15 minutes. Reveals are audit-logged.</p>
        </div>
      )}

      {unlocked && (
        <div className="flex items-center gap-2 bg-green-50 dark:bg-green-900/10 border border-green-200 dark:border-green-800 rounded-lg p-2">
          <ShieldCheck className="h-4 w-4 text-green-600 flex-shrink-0" />
          <p className="text-xs text-green-700 dark:text-green-400 flex-1">Vault unlocked. Passwords can be revealed and copied.</p>
        </div>
      )}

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
                          {!unlocked ? "🔒 Locked" : revealing[c.id] ? "..." : (revealed[c.id] || "••••••••••••")}
                        </span>
                        <button
                          onClick={() => handleReveal(c)}
                          disabled={revealing[c.id]}
                          title={unlocked ? (revealed[c.id] ? "Hide" : "Show") : "Unlock vault first"}
                          className="text-muted-foreground hover:text-foreground disabled:opacity-50"
                        >
                          {revealing[c.id] ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : revealed[c.id] ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 justify-end">
                        <button title={unlocked ? "Copy password" : "Unlock vault first"} onClick={() => copyPassword(c)}
                          className="h-7 w-7 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50" disabled={!unlocked}>
                          {copiedId === c.id ? <ClipboardCheck className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                        <button onClick={() => openEdit(c)}
                          className="h-7 w-7 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {user?.role === "admin" && (
                        <button onClick={() => deleteCred(c.id)}
                          className="h-7 w-7 flex items-center justify-center rounded text-red-400 hover:text-red-600 hover:bg-red-50 transition-colors">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        )}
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
              <h2 className="text-lg font-semibold text-foreground flex items-center gap-2"><Lock className="h-5 w-5 text-primary" /> {editCred ? "Edit Credential" : "Add Credential"}</h2>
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
                  {["Login", "Windows Login", "Microsoft 365", "BIOS/PIN", "Bitlocker Key", "API Key", "Certificate", "SSH Key", "Router/Switch", "WiFi", "Other"].map(v => <option key={v}>{v}</option>)}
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
              <Button onClick={saveCredential} disabled={!form.name || saving} className="bg-primary hover:bg-primary/90">{saving ? "Saving..." : "Save"}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
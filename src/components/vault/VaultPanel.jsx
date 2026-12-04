import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { Lock, Eye, EyeOff, Copy, Trash2, Plus, Unlock, ShieldCheck, Loader2, ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import SecureCredentialFormModal from "@/components/vault/SecureCredentialFormModal";

const UNLOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const CLIPBOARD_CLEAR_MS = 30 * 1000; // 30 seconds

export default function VaultPanel({ clientId, ticketId, embedded = false }) {
  const { user } = useAuth();
  const [credentials, setCredentials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingCred, setEditingCred] = useState(null);

  // Vault lock state
  const [unlocked, setUnlocked] = useState(false);
  const [unlockExpiry, setUnlockExpiry] = useState(null);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [showUnlockForm, setShowUnlockForm] = useState(false);

  // Per-credential decrypted plaintext (revealed)
  const [revealed, setRevealed] = useState({});
  const [revealing, setRevealing] = useState({});
  const [copiedId, setCopiedId] = useState(null);
  const clipboardTimer = useRef(null);
  const tokenRef = useRef(null);

  useEffect(() => {
    load();
  }, [clientId, ticketId]);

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

  const load = async () => {
    setLoading(true);
    try {
      const creds = [];
      const seen = new Set();
      if (ticketId) {
        const ticketCreds = await base44.entities.SecureCredential.filter({ ticket_id: ticketId });
        ticketCreds.forEach(c => { creds.push(c); seen.add(c.id); });
      }
      if (clientId) {
        const clientCreds = await base44.entities.SecureCredential.filter({ client_id: clientId });
        clientCreds.forEach(c => { if (!seen.has(c.id)) creds.push(c); });
      }
      setCredentials(creds);
    } catch (err) {
      console.error("Vault load error:", err);
    } finally {
      setLoading(false);
    }
  };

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
    if (!unlocked) return;
    if (revealed[cred.id]) {
      // Toggle hide
      setRevealed(prev => {
        const next = { ...prev };
        delete next[cred.id];
        return next;
      });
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
      alert("Failed to decrypt: " + (err.message || "Unknown error"));
    } finally {
      setRevealing(r => ({ ...r, [cred.id]: false }));
    }
  };

  const copyToClipboard = async (cred, value) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedId(cred.id);
    // Audit log the copy
    base44.functions.invoke("vaultAccess", {
      action: "copy",
      credentialId: cred.id,
      credentialName: cred.name,
      vault_token: tokenRef.current,
    }).catch(() => {});
    // Auto-clear clipboard after timeout
    if (clipboardTimer.current) clearTimeout(clipboardTimer.current);
    clipboardTimer.current = setTimeout(() => {
      navigator.clipboard.writeText("").catch(() => {});
      setCopiedId(null);
    }, CLIPBOARD_CLEAR_MS);
  };

  const handleDelete = async (id) => {
    if (window.confirm("Delete this credential?")) {
      await base44.entities.SecureCredential.delete(id);
      load();
    }
  };

  const handleOpenForm = (cred = null) => {
    setEditingCred(cred);
    setShowForm(true);
  };

  if (loading) return <div className="text-xs text-muted-foreground">Loading vault...</div>;

  const content = (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Lock className="h-4 w-4 text-amber-600" />
          Vault ({credentials.length})
          {unlocked ? (
            <span className="inline-flex items-center gap-1 text-[10px] text-green-600 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-full px-1.5 py-0.5">
              <ShieldCheck className="h-3 w-3" /> Unlocked
            </span>
          ) : (
            <span className="text-[10px] text-muted-foreground bg-muted rounded-full px-1.5 py-0.5">Locked</span>
          )}
        </h4>
        <Button size="sm" variant="outline" onClick={() => handleOpenForm()} className="h-7 text-xs">
          <Plus className="h-3 w-3 mr-1" /> Add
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

      {credentials.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">No credentials stored</p>
      ) : (
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {credentials.map(cred => (
            <div key={cred.id} className="bg-muted rounded-lg p-2.5 border border-border">
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-foreground truncate">{cred.name}</p>
                  <p className="text-xs text-muted-foreground">{cred.credential_type}</p>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6 text-muted-foreground hover:text-foreground"
                    onClick={() => handleOpenForm(cred)}
                    title="Edit"
                  >
                    <Eye className="h-3 w-3" />
                  </Button>
                  {user?.role === "admin" && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6 text-muted-foreground hover:text-red-500"
                    onClick={() => handleDelete(cred.id)}
                    title="Delete"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                  )}
                </div>
              </div>

              {cred.username && (
                <div className="flex items-center justify-between gap-2 text-xs mb-1">
                  <span className="text-muted-foreground">User:</span>
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-foreground truncate max-w-xs">{cred.username}</span>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-4 w-4 p-0"
                      onClick={() => copyToClipboard(cred, cred.username)}
                      title="Copy"
                    >
                      <Copy className="h-2.5 w-2.5" />
                    </Button>
                  </div>
                </div>
              )}

              {cred.encrypted_password && (
                <div className="flex items-center justify-between gap-2 text-xs mb-1">
                  <span className="text-muted-foreground">Pass:</span>
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-foreground">
                      {!unlocked ? "🔒 Locked" : revealing[cred.id] ? "..." : (revealed[cred.id] || "••••••••")}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-4 w-4 p-0"
                      disabled={!unlocked || revealing[cred.id]}
                      onClick={() => handleReveal(cred)}
                      title={unlocked ? (revealed[cred.id] ? "Hide" : "Show") : "Unlock vault first"}
                    >
                      {revealing[cred.id] ? (
                        <Loader2 className="h-2.5 w-2.5 animate-spin" />
                      ) : revealed[cred.id] ? (
                        <EyeOff className="h-2.5 w-2.5" />
                      ) : (
                        <Eye className="h-2.5 w-2.5" />
                      )}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-4 w-4 p-0"
                      disabled={!unlocked || !revealed[cred.id]}
                      onClick={() => copyToClipboard(cred, revealed[cred.id])}
                      title={unlocked ? "Copy" : "Unlock & reveal first"}
                    >
                      {copiedId === cred.id ? <ClipboardCheck className="h-2.5 w-2.5 text-green-500" /> : <Copy className="h-2.5 w-2.5" />}
                    </Button>
                  </div>
                </div>
              )}

              {cred.url && (
                <p className="text-xs text-muted-foreground truncate">
                  <span className="text-muted-foreground">URL: </span>
                  <a href={cred.url} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline truncate">
                    {cred.url}
                  </a>
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <SecureCredentialFormModal
          credential={editingCred}
          clientId={clientId}
          ticketId={ticketId}
          onClose={() => { setShowForm(false); setEditingCred(null); }}
          onSave={() => { setShowForm(false); setEditingCred(null); load(); }}
        />
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <div className="bg-card border border-border rounded-lg p-3">
      {content}
    </div>
  );
}
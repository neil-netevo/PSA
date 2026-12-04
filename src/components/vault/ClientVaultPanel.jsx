import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Eye, EyeOff, Lock, Trash2, Copy, ClipboardCheck, Pencil, Loader2, ShieldCheck, Monitor, User, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVaultUnlock } from "@/hooks/useVaultUnlock";
import VaultUnlockBar from "@/components/vault/VaultUnlockBar";
import SecureCredentialFormModal from "@/components/vault/SecureCredentialFormModal";

const CLIPBOARD_CLEAR_MS = 30 * 1000;

/**
 * Client-level password vault for the client page. Uses the same SecureCredential
 * store, server-side AES encryption, re-auth unlock, reveal/copy audit logging
 * and role rules as asset passwords (AssetCredentials).
 * Shows client-wide entries first, then asset-linked ones labelled with their asset.
 */
export default function ClientVaultPanel({ clientId, contacts = [], assets = [], user, onCountChange }) {
  const vault = useVaultUnlock();
  const [credentials, setCredentials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingCred, setEditingCred] = useState(null);
  const [revealed, setRevealed] = useState({});
  const [revealing, setRevealing] = useState({});
  const [copiedId, setCopiedId] = useState(null);
  const clipboardTimer = useRef(null);

  // Delete follows the entity rule (admin only); reveal/copy follow vaultAccess (admin, technician).
  const canDelete = user?.role === "admin";
  const canReveal = ["admin", "technician"].includes(user?.role);

  useEffect(() => {
    if (!vault.unlocked) { setRevealed({}); setRevealing({}); }
  }, [vault.unlocked]);

  useEffect(() => () => clipboardTimer.current && clearTimeout(clipboardTimer.current), []);

  const load = async () => {
    if (!clientId) return;
    setLoading(true);
    try {
      const creds = await base44.entities.SecureCredential.filter({ client_id: clientId }, "name", 1000);
      setCredentials(creds);
      onCountChange?.(creds.length);
    } catch (err) {
      console.error("Client vault load error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [clientId]);

  const assetName = (id) => assets.find(a => a.id === id)?.name || "Asset";
  const contactName = (id) => {
    const c = contacts.find(x => x.id === id);
    return c ? ([c.first_name, c.last_name].filter(Boolean).join(" ") || c.email) : null;
  };

  const handleReveal = async (c) => {
    if (!vault.unlocked) { vault.setShowUnlockForm(true); return; }
    if (revealed[c.id] !== undefined) {
      setRevealed(prev => { const n = { ...prev }; delete n[c.id]; return n; });
      return;
    }
    setRevealing(r => ({ ...r, [c.id]: true }));
    try {
      const plaintext = await vault.reveal(c);
      setRevealed(prev => ({ ...prev, [c.id]: plaintext || "" }));
    } catch (err) {
      alert("Failed to decrypt: " + (err.response?.data?.error || err.message || "Unknown error"));
    } finally {
      setRevealing(r => ({ ...r, [c.id]: false }));
    }
  };

  const writeClipboard = (c, value) => {
    navigator.clipboard.writeText(value);
    setCopiedId(c.id);
    if (clipboardTimer.current) clearTimeout(clipboardTimer.current);
    clipboardTimer.current = setTimeout(() => {
      navigator.clipboard.writeText("").catch(() => {});
      setCopiedId(null);
    }, CLIPBOARD_CLEAR_MS);
  };

  const handleCopyPassword = async (c) => {
    if (!vault.unlocked) { vault.setShowUnlockForm(true); return; }
    let value = revealed[c.id];
    if (value === undefined) {
      setRevealing(r => ({ ...r, [c.id]: true }));
      try {
        value = await vault.reveal(c);
      } catch (err) {
        alert("Failed to decrypt: " + (err.response?.data?.error || err.message || "Unknown error"));
        return;
      } finally {
        setRevealing(r => ({ ...r, [c.id]: false }));
      }
    }
    if (!value) return;
    writeClipboard(c, value);
    vault.logCopy(c);
  };

  const handleDelete = async (c) => {
    if (!window.confirm(`Delete "${c.name}"?`)) return;
    try {
      await base44.entities.SecureCredential.delete(c.id);
      load();
    } catch (err) {
      alert("Failed to delete: " + (err.response?.data?.error || err.message || "Unknown error"));
    }
  };

  const clientWide = credentials.filter(c => !c.asset_id);
  const assetLinked = credentials.filter(c => c.asset_id);

  const renderCred = (c) => {
    const isRevealed = revealed[c.id] !== undefined;
    const linkedContact = c.contact_id ? contactName(c.contact_id) : null;
    return (
      <div key={c.id} className="bg-muted/50 border border-border rounded-lg p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-medium text-foreground">{c.name}</span>
              <span className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground text-xs border border-border">{c.credential_type}</span>
              {c.asset_id && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-400 text-xs">
                  <Monitor className="h-3 w-3" /> {assetName(c.asset_id)}
                </span>
              )}
              {linkedContact && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 text-xs">
                  <User className="h-3 w-3" /> {linkedContact}
                </span>
              )}
            </div>
            {c.username && (
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-muted-foreground w-10 flex-shrink-0">User</span>
                <span className="font-mono text-foreground truncate">{c.username}</span>
                <button onClick={() => writeClipboard(c, c.username)} title="Copy username" className="text-muted-foreground hover:text-foreground">
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {c.encrypted_password && (
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-muted-foreground w-10 flex-shrink-0">Pass</span>
                <span className="font-mono text-foreground break-all">
                  {!vault.unlocked ? "🔒 Locked" : revealing[c.id] ? "..." : isRevealed ? revealed[c.id] : "••••••••••••"}
                </span>
                {canReveal && (
                  <>
                    <button onClick={() => handleReveal(c)} disabled={revealing[c.id]}
                      title={vault.unlocked ? (isRevealed ? "Hide" : "Show") : "Unlock vault first"}
                      className="text-muted-foreground hover:text-foreground disabled:opacity-50">
                      {revealing[c.id] ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                    <button onClick={() => handleCopyPassword(c)} disabled={revealing[c.id]}
                      title={vault.unlocked ? "Copy password" : "Unlock vault first"}
                      className="text-muted-foreground hover:text-foreground disabled:opacity-50">
                      {copiedId === c.id ? <ClipboardCheck className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </>
                )}
              </div>
            )}
            {c.url && (
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-muted-foreground w-10 flex-shrink-0">URL</span>
                {/^https?:\/\//i.test(c.url) ? (
                  <a href={c.url} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline truncate inline-flex items-center gap-1">
                    {c.url} <ExternalLink className="h-3 w-3 flex-shrink-0" />
                  </a>
                ) : (
                  <span className="font-mono text-foreground truncate">{c.url}</span>
                )}
              </div>
            )}
            {c.notes && <p className="text-xs text-muted-foreground whitespace-pre-wrap">{c.notes}</p>}
          </div>
          <div className="flex gap-1 flex-shrink-0">
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => { setEditingCred(c); setShowForm(true); }} title="Edit">
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            {canDelete && (
              <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500 hover:text-red-600" onClick={() => handleDelete(c)} title="Delete">
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs text-muted-foreground flex items-center gap-2">
          {vault.unlocked ? (
            <span className="inline-flex items-center gap-1 text-green-600 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-full px-2 py-0.5">
              <ShieldCheck className="h-3 w-3" /> Unlocked
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 bg-muted rounded-full px-2 py-0.5"><Lock className="h-3 w-3" /> Locked</span>
          )}
          <span>Email accounts, portals, Wi-Fi and supplier logins for this client.</span>
        </div>
        <Button size="sm" variant="outline" onClick={() => { setEditingCred(null); setShowForm(true); }}>
          <Plus className="h-4 w-4 mr-1" /> Add Password
        </Button>
      </div>

      {canReveal && (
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
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground text-center py-4">Loading vault...</p>
      ) : credentials.length === 0 ? (
        <div className="text-center py-6">
          <Lock className="h-8 w-8 text-muted-foreground/50 mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">No passwords stored for this client.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {clientWide.length > 0 && (
            <div className="space-y-2">
              {assetLinked.length > 0 && <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Client-wide</p>}
              {clientWide.map(renderCred)}
            </div>
          )}
          {assetLinked.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Linked to assets</p>
              {assetLinked.map(renderCred)}
            </div>
          )}
        </div>
      )}

      {showForm && (
        <SecureCredentialFormModal
          credential={editingCred}
          clientId={clientId}
          contacts={contacts}
          assets={assets}
          defaultType="Email"
          onClose={() => { setShowForm(false); setEditingCred(null); }}
          onSave={() => { setShowForm(false); setEditingCred(null); load(); }}
        />
      )}
    </div>
  );
}

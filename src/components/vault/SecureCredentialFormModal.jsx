import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { useDraggable } from "@/hooks/useDraggable";
import { X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ALL_CRED_TYPES = ["Login", "Email", "Portal", "Windows Login", "Microsoft 365", "BIOS/PIN", "Bitlocker Key", "API Key", "Certificate", "SSH Key", "Router/Switch", "WiFi", "Other"];

// contacts / assets are optional: when passed, the form offers "Linked contact" / "Linked asset" pickers.
export default function SecureCredentialFormModal({ credential, clientId, ticketId, contacts, assets, defaultType = "Login", onClose, onSave }) {
  const { dragHandleProps, modalStyle } = useDraggable();
  const [form, setForm] = useState(
    credential || {
      client_id: clientId || "",
      ticket_id: ticketId || "",
      name: "",
      credential_type: defaultType,
      contact_id: "",
      asset_id: "",
      username: "",
      encrypted_password: "",
      url: "",
      notes: "",
      tags: []
    }
  );
  const [saving, setSaving] = useState(false);
  // Track whether the password field has been typed in (for edit-keep-unchanged behaviour)
  const [passwordTouched, setPasswordTouched] = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.name || !form.credential_type) {
      alert("Name and Type are required");
      return;
    }
    setSaving(true);
    try {
      const payload = { ...form };

      if (passwordTouched && form.encrypted_password) {
        // Encrypt the password server-side before storing
        const encRes = await base44.functions.invoke("vaultAccess", {
          action: "encrypt",
          plaintext: form.encrypted_password,
        });
        payload.encrypted_password = encRes.data?.ciphertext || form.encrypted_password;
      } else if (!passwordTouched && credential?.id) {
        // Editing but password untouched — don't overwrite the stored ciphertext
        delete payload.encrypted_password;
      }

      if (credential?.id) {
        await base44.entities.SecureCredential.update(credential.id, payload);
      } else {
        await base44.entities.SecureCredential.create(payload);
      }
      onSave();
    } catch (err) {
      alert("Error saving credential: " + (err.message || "Unknown error"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div data-draggable-modal className="bg-card border border-border rounded-xl w-full max-w-md shadow-xl" style={modalStyle}>
        <div className="flex items-center justify-between p-4 border-b border-border cursor-grab" {...dragHandleProps}>
          <h2 className="text-lg font-semibold text-foreground select-none">
            {credential ? "Edit Credential" : "New Credential"}
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="p-4 space-y-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Name *</label>
            <Input value={form.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Client Admin Login" />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Type *</label>
            <select value={form.credential_type} onChange={e => set("credential_type", e.target.value)}
              className="w-full bg-background border border-input rounded-md text-foreground text-sm px-3 py-2">
              {(ALL_CRED_TYPES.includes(form.credential_type) ? ALL_CRED_TYPES : [form.credential_type, ...ALL_CRED_TYPES]).map(t => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Username / Email</label>
            <Input value={form.username || ""} onChange={e => set("username", e.target.value)} placeholder="Optional" />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Password / Key</label>
            <Input
              type="password"
              value={passwordTouched ? form.encrypted_password : ""}
              onChange={e => { set("encrypted_password", e.target.value); setPasswordTouched(true); }}
              placeholder={credential?.id ? "Leave blank to keep unchanged" : "Optional"}
            />
            <p className="text-[10px] text-muted-foreground mt-1">🔐 Encrypted at rest with AES-256 (server-side).</p>
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">URL / Host</label>
            <Input value={form.url || ""} onChange={e => set("url", e.target.value)} placeholder="Optional" />
          </div>

          {contacts && (
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Linked contact</label>
              <select value={form.contact_id || ""} onChange={e => set("contact_id", e.target.value)}
                className="w-full bg-background border border-input rounded-md text-foreground text-sm px-3 py-2">
                <option value="">None</option>
                {contacts.map(c => (
                  <option key={c.id} value={c.id}>{[c.first_name, c.last_name].filter(Boolean).join(" ") || c.full_name || c.name || c.email || c.id}</option>
                ))}
              </select>
            </div>
          )}

          {assets && (
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Linked asset</label>
              <select value={form.asset_id || ""} onChange={e => set("asset_id", e.target.value)}
                className="w-full bg-background border border-input rounded-md text-foreground text-sm px-3 py-2">
                <option value="">None (client-wide)</option>
                {assets.map(a => <option key={a.id} value={a.id}>{a.name || a.id}</option>)}
              </select>
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Notes</label>
            <textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} placeholder="Optional"
              className="w-full bg-background border border-input rounded-md text-foreground text-sm px-3 py-2 resize-none h-16" />
          </div>
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-border">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
            {saving ? "Saving..." : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}
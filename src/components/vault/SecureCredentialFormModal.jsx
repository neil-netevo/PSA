import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useDraggable } from "@/hooks/useDraggable";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function SecureCredentialFormModal({ credential, clientId, ticketId, onClose, onSave }) {
  const { dragHandleProps, modalStyle } = useDraggable();
  const [form, setForm] = useState(
    credential || {
      client_id: clientId || "",
      ticket_id: ticketId || "",
      name: "",
      credential_type: "Login",
      username: "",
      encrypted_password: "",
      url: "",
      notes: "",
      tags: []
    }
  );
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.name || !form.credential_type) {
      alert("Name and Type are required");
      return;
    }
    setSaving(true);
    try {
      if (credential?.id) {
        await base44.entities.SecureCredential.update(credential.id, form);
      } else {
        await base44.entities.SecureCredential.create(form);
      }
      onSave();
    } catch (err) {
      alert("Error saving credential: " + err.message);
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
              {["Login", "Windows Login", "BIOS/PIN", "Bitlocker Key", "API Key", "Certificate", "SSH Key", "Router/Switch", "WiFi", "Other"].map(t => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Username</label>
            <Input value={form.username} onChange={e => set("username", e.target.value)} placeholder="Optional" />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Password / Key</label>
            <Input type="password" value={form.encrypted_password} onChange={e => set("encrypted_password", e.target.value)} placeholder="Optional" />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">URL / Host</label>
            <Input value={form.url} onChange={e => set("url", e.target.value)} placeholder="Optional" />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Notes</label>
            <textarea value={form.notes} onChange={e => set("notes", e.target.value)} placeholder="Optional"
              className="w-full bg-background border border-input rounded-md text-foreground text-sm px-3 py-2 resize-none h-16" />
          </div>
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-border">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}
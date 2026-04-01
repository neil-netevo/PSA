import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { X, Monitor, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function AddNodeModal({ clients, onClose, onSave }) {
  const [form, setForm] = useState({ name: "", ip_address: "", os: "", client_id: "" });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    await base44.entities.RMMNode.create({ ...form, status: "Offline" });
    setSaving(false);
    onSave();
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-md flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Monitor className="h-5 w-5 text-blue-500" /> Add RMM Node
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="p-4 space-y-4">
          {[["name", "Node Name *"], ["ip_address", "IP Address"], ["os", "Operating System"]].map(([k, l]) => (
            <div key={k}>
              <label className="text-xs text-muted-foreground mb-1 block">{l}</label>
              <Input value={form[k] || ""} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} />
            </div>
          ))}
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Client</label>
            <select value={form.client_id || ""} onChange={e => setForm(f => ({ ...f, client_id: e.target.value }))}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              <option value="">None</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={!form.name || saving} className="bg-blue-600 hover:bg-blue-700 text-white">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Plus className="h-4 w-4 mr-1" /> Add Node</>}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
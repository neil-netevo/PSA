import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const COMPONENT_TYPES = [
  "RAM", "HDD", "SSD", "GPU", "CPU", "PSU", "Motherboard", "Optical Drive",
  "Screen", "Battery", "Charger/Adapter", "Network Card", "Cooling", "Case", "Cable", "Other"
];

const STATUS_OPTIONS = ["Available", "Used", "Binned", "Sold"];
const CONDITION_OPTIONS = ["Working", "Faulty", "Untested"];

export default function DonorPartFormModal({ part, onClose, onSave }) {
  const [form, setForm] = useState(part || {
    component_name: "",
    component_type: "RAM",
    source_asset_id: "",
    source_asset_name: "",
    source_client_id: "",
    source_client_name: "",
    serial_number: "",
    condition: "Untested",
    removed_date: new Date().toISOString().slice(0, 10),
    removed_by: "",
    status: "Available",
    destination_asset_id: "",
    destination_asset_name: "",
    destination_ticket_id: "",
    destination_client_id: "",
    destination_client_name: "",
    installed_date: "",
    installed_by: "",
    notes: "",
  });
  const [assets, setAssets] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [saving, setSaving] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    base44.auth.me().then(u => {
      if (u) {
        setCurrentUser(u);
        if (!part) set("removed_by", u.email);
      }
    }).catch(() => {});
    base44.entities.Asset.list("-updated_date", 500).then(setAssets).catch(() => {});
    base44.entities.Ticket.list("-updated_date", 200).then(setTickets).catch(() => {});
  }, []);

  const sourceAsset = assets.find(a => a.id === form.source_asset_id);
  const destAsset = assets.find(a => a.id === form.destination_asset_id);

  const handleSourceAssetChange = (assetId) => {
    const asset = assets.find(a => a.id === assetId);
    setForm(f => ({
      ...f,
      source_asset_id: assetId,
      source_asset_name: asset?.name || "",
      source_client_id: asset?.client_id || "",
      source_client_name: "",
    }));
    if (asset?.client_id) {
      base44.entities.Client.get(asset.client_id)
        .then(c => set("source_client_name", c?.company_name || ""))
        .catch(() => {});
    }
  };

  const handleDestAssetChange = (assetId) => {
    const asset = assets.find(a => a.id === assetId);
    setForm(f => ({
      ...f,
      destination_asset_id: assetId,
      destination_asset_name: asset?.name || "",
      destination_client_id: asset?.client_id || "",
      destination_client_name: "",
    }));
    if (asset?.client_id) {
      base44.entities.Client.get(asset.client_id)
        .then(c => set("destination_client_name", c?.company_name || ""))
        .catch(() => {});
    }
  };

  const handleStatusChange = (status) => {
    const updates = { status };
    if (status === "Used") {
      if (!form.installed_date) updates.installed_date = new Date().toISOString().slice(0, 10);
      if (!form.installed_by && currentUser) updates.installed_by = currentUser.email;
    }
    setForm(f => ({ ...f, ...updates }));
  };

  const save = async () => {
    setSaving(true);
    try {
      if (part?.id) {
        await base44.entities.DonorPart.update(part.id, form);
      } else {
        await base44.entities.DonorPart.create(form);
      }
      setSaving(false);
      onSave();
    } catch (e) {
      setSaving(false);
      console.error(e);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground">{part ? "Edit Donor Part" : "Add Donor Part"}</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="text-xs text-muted-foreground mb-1 block">Component Name *</label>
            <Input value={form.component_name || ""} onChange={e => set("component_name", e.target.value)} placeholder="e.g. 16GB DDR4 RAM" className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Component Type *</label>
            <select value={form.component_type || "RAM"} onChange={e => set("component_type", e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              {COMPONENT_TYPES.map(v => <option key={v}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Serial Number</label>
            <Input value={form.serial_number || ""} onChange={e => set("serial_number", e.target.value)} className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Condition</label>
            <select value={form.condition || "Untested"} onChange={e => set("condition", e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              {CONDITION_OPTIONS.map(v => <option key={v}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Status *</label>
            <select value={form.status || "Available"} onChange={e => handleStatusChange(e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              {STATUS_OPTIONS.map(v => <option key={v}>{v}</option>)}
            </select>
          </div>

          <div className="md:col-span-2 pt-2 border-t border-border">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Source (Donor Asset)</p>
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-muted-foreground mb-1 block">Donor Asset</label>
            <select value={form.source_asset_id || ""} onChange={e => handleSourceAssetChange(e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              <option value="">— None —</option>
              {assets.map(a => <option key={a.id} value={a.id}>{a.name}{a.asset_tag ? ` [${a.asset_tag}]` : ""}{a.status === "Donor" ? " (Donor)" : ""}</option>)}
            </select>
            {sourceAsset && (
              <p className="text-xs text-muted-foreground mt-1">
                {sourceAsset.manufacturer} {sourceAsset.model}{sourceAsset.serial_number ? ` · SN: ${sourceAsset.serial_number}` : ""}
              </p>
            )}
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Removed Date</label>
            <Input type="date" value={form.removed_date || ""} onChange={e => set("removed_date", e.target.value)} className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Removed By</label>
            <Input value={form.removed_by || ""} onChange={e => set("removed_by", e.target.value)} className="text-sm" />
          </div>

          {form.status === "Used" && (
            <>
              <div className="md:col-span-2 pt-2 border-t border-border">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Destination (Installed Into)</p>
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Installed Into Asset</label>
                <select value={form.destination_asset_id || ""} onChange={e => handleDestAssetChange(e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="">— None —</option>
                  {assets.map(a => <option key={a.id} value={a.id}>{a.name}{a.asset_tag ? ` [${a.asset_tag}]` : ""}</option>)}
                </select>
                {destAsset && (
                  <p className="text-xs text-muted-foreground mt-1">
                    {destAsset.manufacturer} {destAsset.model}{destAsset.serial_number ? ` · SN: ${destAsset.serial_number}` : ""}
                  </p>
                )}
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Installed On Ticket</label>
                <select value={form.destination_ticket_id || ""} onChange={e => set("destination_ticket_id", e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="">— None —</option>
                  {tickets.map(t => <option key={t.id} value={t.id}>{t.ticket_number ? `#${t.ticket_number} ` : ""}{t.title}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Installed Date</label>
                <Input type="date" value={form.installed_date || ""} onChange={e => set("installed_date", e.target.value)} className="text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Installed By</label>
                <Input value={form.installed_by || ""} onChange={e => set("installed_by", e.target.value)} className="text-sm" />
              </div>
            </>
          )}

          <div className="md:col-span-2">
            <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
            <textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={2} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
          </div>
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-border">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !form.component_name} className="bg-blue-600 hover:bg-blue-700">
            {saving ? "Saving..." : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}
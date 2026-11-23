import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { useDraggable } from "@/hooks/useDraggable";
import { X } from "lucide-react";
import RMMDevicePicker from "@/components/assets/RMMDevicePicker";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import AssetCredentials from "@/components/assets/AssetCredentials";
import AssetRemoteAccess from "@/components/assets/AssetRemoteAccess";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const SERVICE_FLAGS = [
  { key: "is_monitored", label: "Monitored", desc: "Device is actively monitored via RMM", color: "blue" },
  { key: "managed_security", label: "Managed Security", desc: "Security software managed", color: "red" },
  { key: "managed_backup", label: "Managed Backup", desc: "Backup managed and monitored", color: "green" },
  { key: "auto_patching", label: "Auto Patching", desc: "OS & software patches auto-applied", color: "orange" },
  { key: "managed_scripts", label: "Managed Scripts", desc: "Automated scripts/tasks running", color: "purple" },
  { key: "managed_policies", label: "Managed Policies", desc: "Policies & compliance enforced", color: "cyan" },
];

export default function AssetFormModal({ asset, clients, products = [], onClose, onSave, embedded = false }) {
  const { dragHandleProps, modalStyle } = useDraggable();
  const getClientNetlockId = (clientId) => clients.find(c => c.id === clientId)?.netlock_tenant_id || null;
  const [form, setForm] = useState(asset || {
    name: "", asset_type: "Desktop", status: "Active", client_id: "", contact_id: "",
    is_monitored: false, managed_security: false, security_software: "None", managed_backup: false,
    auto_patching: false, managed_scripts: false, managed_policies: false
  });
  const [tab, setTab] = useState("details");
  const [saving, setSaving] = useState(false);
  const [contacts, setContacts] = useState([]);
  const [selectedClient, setSelectedClient] = useState(() => clients.find(c => c.id === asset?.client_id) || null);
  const originalClientId = useRef(asset?.client_id || "");
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleClientSelect = (client) => {
    setSelectedClient(client);
    // Reset contact when client changes; auto-pick first contact after contacts load
    setForm(f => ({ ...f, client_id: client?.id || "", contact_id: "" }));
  };

  useEffect(() => {
    if (form.client_id) {
      base44.entities.ClientContact.filter({ client_id: form.client_id }).then(loaded => {
        setContacts(loaded);
        // Auto-select first contact when client changes and no contact is set
        if (!form.contact_id && loaded.length > 0) {
          set("contact_id", loaded[0].id);
        }
      });
    } else {
      setContacts([]);
    }
  }, [form.client_id]);

  const save = async () => {
    setSaving(true);
    let savedAsset;
    if (asset?.id) {
      // The Remote Access tab saves its own fields (and may link the NetLock device), so don't
      // write back the copies this form loaded with; the device link only if it was changed here.
      const changes = Object.fromEntries(Object.entries(form).filter(([k, v]) =>
        !k.startsWith("remote_") && !(k === "rmm_node_id" && (v || "") === (asset.rmm_node_id || ""))));
      await base44.entities.Asset.update(asset.id, changes);
      savedAsset = { ...asset, ...changes };
    } else {
      savedAsset = await base44.entities.Asset.create(form);
    }

    // Sync to NetLock if client changed and asset has an RMM node linked
    const clientChanged = form.client_id && form.client_id !== originalClientId.current;
    if (clientChanged && (savedAsset?.rmm_node_id || asset?.rmm_node_id)) {
      base44.functions.invoke("syncAssetTenant", {
        asset_id: savedAsset?.id || asset?.id,
        client_id: form.client_id,
        contact_id: form.contact_id || "",
      }).catch(err => console.warn("NetLock tenant sync failed:", err));
    }

    setSaving(false);
    onSave();
  };

  const TABS = [["details", "Details"], ["rmm", "RMM & Services"], ["remote", "Remote Access"], ["more", "More Info"], ["credentials", "Passwords"]];

  const content = (
      <div className={embedded ? "flex flex-col h-full bg-card" : "bg-card border border-border rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col"} data-draggable-modal={!embedded || undefined} style={embedded ? {} : modalStyle}>
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0" {...(embedded ? {} : dragHandleProps)}>
          <h2 className="text-lg font-semibold text-foreground select-none">{asset ? "Edit Asset" : "Add Asset"}</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex gap-0 px-2 border-b border-border flex-shrink-0 overflow-x-auto">
          {TABS.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-4 py-2.5 text-sm whitespace-nowrap border-b-2 transition-colors ${tab === k ? "border-blue-500 text-blue-600" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {l}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          {tab === "details" && (
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              {[["name", "Asset Name *"], ["manufacturer", "Manufacturer"], ["model", "Model"], ["serial_number", "Serial Number"], ["barcode", "Barcode"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-muted-foreground mb-1 block">{l}</label>
                  <Input value={form[k] || ""} onChange={e => set(k, e.target.value)} className="text-sm" />
                </div>
              ))}
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Asset Tag</label>
                <Input value={form.asset_tag || ""} onChange={e => set("asset_tag", e.target.value)} className="text-sm" placeholder={asset?.id ? asset.id.slice(-6).toUpperCase() : ""} />
                {!form.asset_tag && asset?.id && (
                  <p className="text-[11px] text-amber-600 mt-1">Label will use <span className="font-mono font-semibold">{asset.id.slice(-6).toUpperCase()}</span> (last 6 of ID) since tag is empty</p>
                )}
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Client</label>
                <div>
                  <ClientSearchPicker
                    selectedClient={selectedClient}
                    onSelect={handleClientSelect}
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Contact</label>
                <select value={form.contact_id || ""} onChange={e => set("contact_id", e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2" disabled={!form.client_id}>
                  <option value="">None</option>
                  {contacts.map(c => <option key={c.id} value={c.id}>{c.first_name} {c.last_name}{c.job_title ? ` (${c.job_title})` : ""}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Linked Product</label>
                <select value={form.product_id || ""} onChange={e => set("product_id", e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="">None</option>
                  {products.map(p => <option key={p.id} value={p.id}>{p.name}{p.sku ? ` (${p.sku})` : ""}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Type</label>
                <select value={form.asset_type || ""} onChange={e => set("asset_type", e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {["Desktop", "Laptop", "Server", "Network Device", "Printer", "Mobile", "Tablet", "Monitor", "Phone System", "Other"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Status</label>
                <select value={form.status || ""} onChange={e => set("status", e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {["Active", "Inactive", "In Repair", "Retired", "Lost/Stolen", "Donor"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Location</label>
                <Input value={form.location || ""} onChange={e => set("location", e.target.value)} className="text-sm" />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
                <textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={2} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
              </div>
            </div>
          )}

          {tab === "rmm" && (
            <div className="p-4 space-y-5">
              <div>
                <label className="text-xs text-muted-foreground mb-2 block">RMM Device (NetLock)</label>
                <p className="text-xs text-muted-foreground mb-2">Devices for the same client and location are shown first. Double-click the badge on the asset list to open the device.</p>
                <RMMDevicePicker
                  value={form.rmm_node_id || ""}
                  onChange={v => set("rmm_node_id", v)}
                  asset={asset}
                  clientNetlockTenantId={getClientNetlockId(form.client_id)}
                />
              </div>

              <div>
                <p className="text-xs text-muted-foreground mb-3 font-medium uppercase tracking-wide">Managed Services</p>
                <div className="grid grid-cols-1 gap-2">
                  {SERVICE_FLAGS.map(({ key, label, desc }) => (
                    <label key={key} className="flex items-center gap-3 p-3 bg-muted border border-border rounded-lg cursor-pointer hover:bg-accent">
                      <input type="checkbox" checked={!!form[key]} onChange={e => set(key, e.target.checked)} className="rounded w-4 h-4 flex-shrink-0" />
                      <div>
                        <p className="text-sm text-foreground font-medium">{label}</p>
                        <p className="text-xs text-muted-foreground">{desc}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs text-muted-foreground mb-2 block font-medium uppercase tracking-wide">Security Software</label>
                <select
                  value={form.security_software || "None"}
                  onChange={e => {
                    const val = e.target.value;
                    set("security_software", val);
                    // Auto-toggle managed_security flag when a security product is selected
                    if (val !== "None") set("managed_security", true);
                  }}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  {["None", "Threatdown EP", "Threatdown EDR", "Threatdown MDR", "Huntress", "Robo Shadow", ...(form.security_software === "Webroot" ? ["Webroot"] : [])].map(v => (
                    <option key={v} value={v}>{v === "None" ? "— None —" : v}</option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground mt-1">Select the endpoint protection software deployed on this device.</p>
              </div>
            </div>
          )}

          {tab === "remote" && <AssetRemoteAccess asset={asset} />}

          {tab === "credentials" && (
            <div className="p-4">
              <AssetCredentials assetId={asset?.id} clientId={form.client_id} />
            </div>
          )}

          {tab === "more" && (
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              {[["ip_address", "IP Address"], ["mac_address", "MAC Address"], ["os", "Operating System"], ["os_version", "OS Version"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-muted-foreground mb-1 block">{l}</label>
                  <Input value={form[k] || ""} onChange={e => set(k, e.target.value)} className="text-sm" />
                </div>
              ))}
              {[["purchase_date", "Purchase Date"], ["warranty_expiry", "Warranty Expiry"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-muted-foreground mb-1 block">{l}</label>
                  <Input type="date" value={form[k] || ""} onChange={e => set(k, e.target.value)} className="text-sm" />
                </div>
              ))}
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Problems / Faults</label>
                <textarea value={form.problems || ""} onChange={e => set("problems", e.target.value)} rows={3} placeholder="Known issues or faults with this asset..." className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Components Removed</label>
                <textarea value={form.removed_components || ""} onChange={e => set("removed_components", e.target.value)} rows={3} placeholder="Parts removed from this asset (e.g. RAM, HDD, GPU, PSU)..." className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Photo URL</label>
                <Input value={form.photo_url || ""} onChange={e => set("photo_url", e.target.value)} className="text-sm" />
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-border flex-shrink-0">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !form.name} className="bg-blue-600 hover:bg-blue-700">
            {saving ? "Saving..." : "Save Asset"}
          </Button>
        </div>
      </div>
  );

  if (embedded) return content;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      {content}
    </div>
  );
}
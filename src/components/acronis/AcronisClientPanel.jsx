import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Shield, RefreshCw, Link2, CheckCircle2, HardDrive, Cpu, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const PROVIDER_COLORS = {
  Acronis: "bg-blue-100 text-blue-700 border-blue-200",
  Webroot: "bg-green-100 text-green-700 border-green-200",
  None: "bg-slate-100 text-slate-500 border-slate-200"
};

const PROVIDER_ICONS = {
  Acronis: "🔵",
  Webroot: "🟢",
  None: "⚪"
};

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(2)} TB`;
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(2)} MB`;
  return `${bytes} B`;
}

export default function AcronisClientPanel({ clientId, clientName }) {
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [listingTenants, setListingTenants] = useState(false);
  const [availableTenants, setAvailableTenants] = useState([]);
  const [showTenantPicker, setShowTenantPicker] = useState(false);
  const [showCreateTenant, setShowCreateTenant] = useState(false);
  const [newTenantName, setNewTenantName] = useState("");
  const [creatingTenant, setCreatingTenant] = useState(false);
  const [form, setForm] = useState({
    security_provider: "None",
    acronis_tenant_id: "",
    acronis_tenant_name: "",
    notes: ""
  });

  const load = async () => {
    setLoading(true);
    const records = await base44.entities.AcronisClient.filter({ client_id: clientId });
    if (records[0]) {
      setRecord(records[0]);
      setForm({
        security_provider: records[0].security_provider || "None",
        acronis_tenant_id: records[0].acronis_tenant_id || "",
        acronis_tenant_name: records[0].acronis_tenant_name || "",
        notes: records[0].notes || ""
      });
    }
    setLoading(false);
  };

  useEffect(() => { if (clientId) load(); }, [clientId]);

  const save = async () => {
    setSaving(true);
    const data = { ...form, client_id: clientId };
    if (record?.id) {
      await base44.entities.AcronisClient.update(record.id, data);
    } else {
      const created = await base44.entities.AcronisClient.create(data);
      setRecord(created);
    }
    setSaving(false);
    await load();
  };

  const syncNow = async () => {
    if (!record?.id) return;
    setSyncing(true);
    const res = await base44.functions.invoke("acronisSync", { action: "syncClient", client_record_id: record.id });
    setSyncing(false);
    if (res.data?.success) await load();
    else alert("Sync failed: " + (res.data?.error || "Unknown error"));
  };

  const listTenants = async () => {
    setListingTenants(true);
    setShowTenantPicker(true);
    const res = await base44.functions.invoke("acronisSync", { action: "listTenants" });
    setListingTenants(false);
    if (res.data?.tenants) {
      setAvailableTenants(res.data.tenants);
    } else {
      alert("Failed to list tenants: " + (res.data?.error || "Check Acronis API credentials in Settings"));
      setShowTenantPicker(false);
    }
  };

  const selectTenant = (tenant) => {
    setForm(f => ({ ...f, acronis_tenant_id: tenant.id, acronis_tenant_name: tenant.name || tenant.id }));
    setShowTenantPicker(false);
  };

  const createNewTenant = async () => {
    if (!newTenantName.trim()) return;
    setCreatingTenant(true);
    const res = await base44.functions.invoke("acronisSync", { action: "createTenant", tenant_name: newTenantName.trim() });
    setCreatingTenant(false);
    if (res.data?.tenant?.id) {
      setForm(f => ({ ...f, acronis_tenant_id: res.data.tenant.id, acronis_tenant_name: res.data.tenant.name || newTenantName.trim() }));
      setShowCreateTenant(false);
      setNewTenantName("");
    } else {
      alert("Failed to create tenant: " + (res.data?.error || "Unknown error"));
    }
  };

  if (loading) return <div className="flex items-center gap-2 text-xs text-muted-foreground p-3"><Loader2 className="h-4 w-4 animate-spin" /> Loading...</div>;

  const statusColor = {
    ok: "text-green-600", warning: "text-amber-500", error: "text-red-500", unknown: "text-slate-400"
  };

  return (
    <div className="space-y-4">
      {/* Provider selector */}
      <div>
        <label className="text-xs font-medium text-muted-foreground block mb-2">Security / Backup Provider</label>
        <div className="flex gap-2">
          {["Acronis", "Webroot", "None"].map(p => (
            <button key={p} onClick={() => setForm(f => ({ ...f, security_provider: p }))}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${form.security_provider === p ? PROVIDER_COLORS[p] + " border" : "border-border bg-background text-muted-foreground hover:bg-muted"}`}>
              {PROVIDER_ICONS[p]} {p}
            </button>
          ))}
        </div>
      </div>

      {/* Acronis-specific fields */}
      {form.security_provider === "Acronis" && (
        <div className="space-y-3 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700/30 rounded-lg">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-blue-500" />
            <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">Acronis Tenant Link</span>
          </div>

          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <label className="text-xs text-muted-foreground mb-1 block">Tenant UUID</label>
              <Input value={form.acronis_tenant_id} onChange={e => setForm(f => ({ ...f, acronis_tenant_id: e.target.value }))}
                placeholder="e.g. ede9f834-70b3-476c-83d9-736f9f8c7dae" className="text-xs h-8 font-mono" />
            </div>
            <Button size="sm" variant="outline" onClick={listTenants} disabled={listingTenants} className="h-8 text-xs gap-1.5">
              {listingTenants ? <Loader2 className="h-3 w-3 animate-spin" /> : <Link2 className="h-3 w-3" />}
              Browse
            </Button>
            <Button size="sm" variant="outline" onClick={() => { setShowCreateTenant(v => !v); setShowTenantPicker(false); }} className="h-8 text-xs gap-1.5 border-green-500 text-green-600 hover:bg-green-50">
              <Plus className="h-3 w-3" /> New Tenant
            </Button>
          </div>

          {/* Create new tenant inline form */}
          {showCreateTenant && (
            <div className="flex gap-2 items-center p-2 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/30 rounded-lg">
              <Input
                value={newTenantName}
                onChange={e => setNewTenantName(e.target.value)}
                placeholder={`e.g. ${clientName || "Client Name"}`}
                className="text-xs h-8 flex-1"
                onKeyDown={e => e.key === "Enter" && createNewTenant()}
              />
              <Button size="sm" onClick={createNewTenant} disabled={creatingTenant || !newTenantName.trim()} className="h-8 text-xs bg-green-600 hover:bg-green-700 gap-1.5">
                {creatingTenant ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                {creatingTenant ? "Creating..." : "Create"}
              </Button>
              <button onClick={() => { setShowCreateTenant(false); setNewTenantName(""); }} className="text-muted-foreground hover:text-foreground text-xs">✕</button>
            </div>
          )}

          {form.acronis_tenant_name && (
            <p className="text-xs text-blue-700 dark:text-blue-300 flex items-center gap-1">
              <CheckCircle2 className="h-3 w-3" /> Tenant: {form.acronis_tenant_name}
            </p>
          )}

          {/* Tenant picker dropdown */}
          {showTenantPicker && (
            <div className="bg-card border border-border rounded-lg max-h-48 overflow-y-auto">
              {listingTenants ? (
                <div className="p-3 text-xs text-muted-foreground flex items-center gap-2"><Loader2 className="h-3 w-3 animate-spin" /> Loading tenants from Acronis...</div>
              ) : availableTenants.length === 0 ? (
                <div className="p-3 text-xs text-muted-foreground">No tenants found</div>
              ) : (
                availableTenants.map(t => (
                  <button key={t.id} onClick={() => selectTenant(t)}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-muted transition-colors border-b border-border last:border-0">
                    <p className="font-medium text-foreground">{t.name || "Unnamed"}</p>
                    <p className="text-muted-foreground font-mono text-[10px]">{t.id}</p>
                  </button>
                ))
              )}
            </div>
          )}

          {/* Live data from last sync */}
          {record?.last_synced && (
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-blue-200 dark:border-blue-700/30">
              <div className="bg-white dark:bg-blue-900/30 rounded-lg p-2 text-center">
                <HardDrive className="h-3.5 w-3.5 text-blue-400 mx-auto mb-1" />
                <p className="text-xs font-bold text-foreground">{formatBytes(record.backup_storage_bytes)}</p>
                <p className="text-[10px] text-muted-foreground">Backup Storage</p>
              </div>
              <div className="bg-white dark:bg-blue-900/30 rounded-lg p-2 text-center">
                <Cpu className="h-3.5 w-3.5 text-blue-400 mx-auto mb-1" />
                <p className="text-xs font-bold text-foreground">{record.devices_protected || 0}</p>
                <p className="text-[10px] text-muted-foreground">Devices</p>
              </div>
              <div className="bg-white dark:bg-blue-900/30 rounded-lg p-2 text-center">
                <Shield className="h-3.5 w-3.5 text-blue-400 mx-auto mb-1" />
                <p className={`text-xs font-bold ${statusColor[record.last_backup_status || "unknown"]}`}>
                  {(record.last_backup_status || "unknown").toUpperCase()}
                </p>
                <p className="text-[10px] text-muted-foreground">Backup Status</p>
              </div>
            </div>
          )}

          {record?.last_synced && (
            <p className="text-[10px] text-muted-foreground">Last synced: {new Date(record.last_synced).toLocaleString("en-GB")}</p>
          )}
        </div>
      )}

      {/* Notes */}
      <div>
        <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
        <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
          rows={2} placeholder="Any notes about this client's security setup..."
          className="w-full rounded-md bg-background border border-input text-foreground text-xs px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
      </div>

      {/* Actions */}
      <div className="flex gap-2 flex-wrap">
        <Button size="sm" onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700 gap-1.5 text-xs">
          {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
          {saving ? "Saving..." : "Save"}
        </Button>
        {form.security_provider === "Acronis" && record?.acronis_tenant_id && (
          <Button size="sm" variant="outline" onClick={syncNow} disabled={syncing} className="gap-1.5 text-xs">
            {syncing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
            {syncing ? "Syncing..." : "Sync Now"}
          </Button>
        )}
      </div>
    </div>
  );
}
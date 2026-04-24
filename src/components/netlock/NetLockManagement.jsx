import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Edit2, ChevronDown, ChevronRight, MapPin, Users, AlertTriangle, Check, X, Search } from "lucide-react";

export default function NetLockManagement({ tenants, locations, devices, clients = [], onRefresh }) {
  const [expandedTenant, setExpandedTenant] = useState(null);
  const [addingTenant, setAddingTenant] = useState(false);
  const [addingLocation, setAddingLocation] = useState(null); // tenant_id
  const [editingTenant, setEditingTenant] = useState(null);
  const [linkingTenant, setLinkingTenant] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const getLinkedClient = (tenantId) => clients.find(c => c.netlock_tenant_id === String(tenantId));

  const handleLinkClient = async (tenant, clientId) => {
    setLoading(true);
    // Unlink any previous client linked to this tenant
    const prev = clients.find(c => c.netlock_tenant_id === String(tenant.id));
    if (prev) await base44.entities.Client.update(prev.id, { netlock_tenant_id: "", netlock_tenant_guid: "", netlock_location: "" });
    if (clientId) {
      await base44.entities.Client.update(clientId, { netlock_tenant_id: String(tenant.id), netlock_tenant_guid: tenant.guid || "" });
    }
    setLinkingTenant(null);
    setLoading(false);
    onRefresh();
  };

  const handleCreateAndLink = async (tenant) => {
    setLoading(true);
    const newClient = await base44.entities.Client.create({
      company_name: tenant.name_decoded || tenant.name,
      status: "Active",
      client_type: "Managed Services",
      netlock_tenant_id: String(tenant.id),
      netlock_tenant_guid: tenant.guid || "",
    });
    setLinkingTenant(null);
    setLoading(false);
    onRefresh();
  };

  const deviceCountForTenant = (tenantId) =>
    devices.filter(d => d.tenant_id === tenantId).length;

  const deviceCountForLocation = (locationId) =>
    devices.filter(d => d.location_id === locationId).length;

  const locationCountForTenant = (tenantId) =>
    locations.filter(l => l.tenant_id === tenantId).length;

  const handleDeleteTenant = async (tenant) => {
    if (!confirm(`Delete tenant "${tenant.name_decoded}"? This cannot be undone.`)) return;
    setError("");
    setLoading(true);
    try {
      await base44.functions.invoke("netlockMySQL", { action: "delete_tenant", tenant_id: tenant.id });
      setLoading(false);
      onRefresh();
    } catch (err) {
      const errMsg = err?.response?.data?.error || err.message || "Delete failed";
      setLoading(false);
      if (errMsg.includes("location")) {
        if (confirm(`${errMsg}\n\nDo you want to delete all locations and the tenant?`)) {
          setLoading(true);
          try {
            await base44.functions.invoke("netlockMySQL", { action: "force_delete_tenant", tenant_id: tenant.id });
            setLoading(false);
            onRefresh();
          } catch (err2) {
            setLoading(false);
            setError(err2?.response?.data?.error || err2.message || "Force delete failed");
          }
        }
      } else {
        setError(errMsg);
      }
    }
  };

  const handleDeleteLocation = async (location) => {
    if (!confirm(`Delete location "${location.name}"?`)) return;
    setError("");
    setLoading(true);
    try {
      await base44.functions.invoke("netlockMySQL", { action: "delete_location", location_id: location.id });
      setLoading(false);
      onRefresh();
    } catch (err) {
      setLoading(false);
      setError(err?.response?.data?.error || err.message || "Delete failed");
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-2 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
          {error}
          <button onClick={() => setError("")} className="ml-auto"><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm">Tenants & Locations ({tenants.length} tenants)</h3>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="gap-2 text-orange-600 border-orange-300 hover:bg-orange-50" onClick={async () => {
            setLoading(true);
            const res = await base44.functions.invoke("netlockMySQL", { action: "fix_tenants" });
            setLoading(false);
            if (res.data?.success) { alert(`Fixed ${res.data.fixed} tenant record(s).`); onRefresh(); }
            else setError(res.data?.error || "Fix failed");
          }} disabled={loading}>
            <AlertTriangle className="h-3.5 w-3.5" /> Fix Existing
          </Button>
          <Button size="sm" className="gap-2" onClick={() => setAddingTenant(true)} disabled={addingTenant}>
            <Plus className="h-3.5 w-3.5" /> Add Tenant
          </Button>
        </div>
      </div>

      {/* Add Tenant Form */}
      {addingTenant && (
        <AddTenantForm
          clients={clients}
          onSave={async (data) => {
            setLoading(true);
            setError("");
            // 1. Create tenant in NetLock
            const res = await base44.functions.invoke("netlockMySQL", { action: "create_tenant", ...data });
            if (res.data?.error) { setError(res.data.error); setLoading(false); return; }
            const tenantId = res.data?.id;
            const tenantGuid = res.data?.guid;
            // 2. Create default "Office" location
            await base44.functions.invoke("netlockMySQL", { action: "create_location", tenant_id: tenantId, name: "Office", description: "" });
            // 3. Link or create the client as Managed Services
            if (data.client_id) {
              await base44.entities.Client.update(data.client_id, {
                netlock_tenant_id: String(tenantId),
                netlock_tenant_guid: tenantGuid || "",
                client_type: "Managed Services",
                status: "Active",
              });
            } else if (data.company_name) {
              await base44.entities.Client.create({
                company_name: data.company_name,
                status: "Active",
                client_type: "Managed Services",
                netlock_tenant_id: String(tenantId),
                netlock_tenant_guid: tenantGuid || "",
              });
            }
            setLoading(false);
            setAddingTenant(false);
            onRefresh();
          }}
          onCancel={() => setAddingTenant(false)}
          loading={loading}
        />
      )}

      {/* Tenant List */}
      <div className="space-y-2">
        {tenants.map(tenant => {
          const tenantLocations = locations.filter(l => l.tenant_id === tenant.id);
          const isExpanded = expandedTenant === tenant.id;
          const devCount = deviceCountForTenant(tenant.id);
          const locCount = locationCountForTenant(tenant.id);

          return (
            <div key={tenant.id} className="border border-border rounded-xl overflow-hidden">
              {/* Tenant Row */}
              <div className="flex items-center gap-2 p-3 bg-card">
                <button
                  onClick={() => setExpandedTenant(isExpanded ? null : tenant.id)}
                  className="flex items-center gap-2 flex-1 min-w-0 text-left"
                >
                  {isExpanded ? <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
                  <Users className="h-4 w-4 text-blue-500 flex-shrink-0" />
                  <span className="font-medium text-sm truncate">{tenant.name_decoded || tenant.name}</span>
                  {tenant.description && <span className="text-xs text-muted-foreground truncate hidden sm:block">— {tenant.description}</span>}
                </button>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {(() => {
                    const linked = getLinkedClient(tenant.id);
                    return linked ? (
                      <Badge className="text-xs bg-green-100 text-green-700 border-green-300 cursor-pointer hover:bg-green-200" onClick={() => setLinkingTenant(tenant.id)}>{linked.company_name}</Badge>
                    ) : (
                      <Badge variant="outline" className="text-xs text-amber-600 border-amber-300 cursor-pointer hover:bg-amber-50" onClick={() => setLinkingTenant(tenant.id)}>Not linked</Badge>
                    );
                  })()}
                  <Badge variant="outline" className="text-xs">{locCount} loc</Badge>
                  <Badge variant="outline" className={`text-xs ${devCount > 0 ? "text-green-600 border-green-300" : ""}`}>{devCount} dev</Badge>
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0"
                    onClick={() => setEditingTenant(tenant)}>
                    <Edit2 className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                    onClick={() => handleDeleteTenant(tenant)} disabled={loading}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {/* Locations */}
              {isExpanded && (
                <div className="border-t border-border bg-muted/30 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Locations</span>
                    <Button size="sm" variant="outline" className="h-7 gap-1 text-xs"
                      onClick={() => setAddingLocation(tenant.id)}>
                      <Plus className="h-3 w-3" /> Add Location
                    </Button>
                  </div>

                  {addingLocation === tenant.id && (
                    <AddLocationForm
                      tenantId={tenant.id}
                      onSave={async (data) => {
                        setLoading(true);
                        const res = await base44.functions.invoke("netlockMySQL", { action: "create_location", ...data });
                        setLoading(false);
                        if (res.data?.error) { setError(res.data.error); return; }
                        setAddingLocation(null);
                        onRefresh();
                      }}
                      onCancel={() => setAddingLocation(null)}
                      loading={loading}
                    />
                  )}

                  {tenantLocations.length === 0 && addingLocation !== tenant.id && (
                    <p className="text-xs text-muted-foreground py-2">No locations. Add one above.</p>
                  )}

                  {tenantLocations.map(loc => {
                    const locDevCount = deviceCountForLocation(loc.id);
                    return (
                      <div key={loc.id} className="flex items-center gap-2 bg-card rounded-lg px-3 py-2">
                        <MapPin className="h-3.5 w-3.5 text-purple-500 flex-shrink-0" />
                        <span className="text-sm flex-1 truncate">{loc.name}</span>
                        {loc.description && <span className="text-xs text-muted-foreground truncate hidden sm:block">{loc.description}</span>}
                        <Badge variant="outline" className={`text-xs flex-shrink-0 ${locDevCount > 0 ? "text-green-600 border-green-300" : ""}`}>
                          {locDevCount} dev
                        </Badge>
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:text-destructive flex-shrink-0"
                          onClick={(e) => { e.stopPropagation(); handleDeleteLocation(loc); }} disabled={loading}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {tenants.length === 0 && (
          <div className="text-center py-10 text-muted-foreground text-sm">
            No tenants found. Add one to get started.
          </div>
        )}
      </div>

      {/* Link Client Modal */}
      {linkingTenant && (
        <LinkClientModal
          tenant={tenants.find(t => t.id === linkingTenant)}
          linked={getLinkedClient(linkingTenant)}
          clients={clients}
          loading={loading}
          onLink={(tenant, clientId) => handleLinkClient(tenant, clientId)}
          onCreate={handleCreateAndLink}
          onClose={() => setLinkingTenant(null)}
        />
      )}

      {/* Edit Tenant Modal */}
      {editingTenant && (
        <EditTenantModal
          tenant={editingTenant}
          onSave={async (data) => {
            setLoading(true);
            const res = await base44.functions.invoke("netlockMySQL", { action: "update_tenant", tenant_id: editingTenant.id, ...data });
            setLoading(false);
            if (res.data?.error) { setError(res.data.error); return; }
            setEditingTenant(null);
            onRefresh();
          }}
          onClose={() => setEditingTenant(null)}
          loading={loading}
        />
      )}
    </div>
  );
}

function AddTenantForm({ onSave, onCancel, loading, clients }) {
  const [companyName, setCompanyName] = useState("");
  const [description, setDescription] = useState("");
  const [clientId, setClientId] = useState("");
  const [search, setSearch] = useState("");

  const availableClients = clients.filter(c => !c.netlock_tenant_id);
  const filtered = availableClients.filter(c =>
    c.company_name?.toLowerCase().includes(search.toLowerCase())
  );

  const handleCompanyChange = (val) => {
    setCompanyName(val);
    setDescription(val ? `${val} Agent` : "");
  };

  const handleClientSelect = (c) => {
    setClientId(c.id);
    setSearch(c.company_name);
    handleCompanyChange(c.company_name);
  };

  // The tenant "name" in NetLock = description (e.g. "Acme Agent"), company = client name
  const tenantName = description || companyName;

  return (
    <div className="border border-primary/40 rounded-xl p-4 bg-primary/5 space-y-3">
      <p className="text-sm font-medium">New Tenant</p>

      <div className="space-y-1">
        <label className="text-xs font-medium text-muted-foreground">Link to Existing Client (optional)</label>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <input
            className="w-full border border-border rounded-lg pl-8 pr-3 py-2 text-sm bg-background"
            placeholder="Search clients..."
            value={search}
            onChange={e => { setSearch(e.target.value); setClientId(""); handleCompanyChange(e.target.value); }}
          />
        </div>
        {search && !clientId && filtered.length > 0 && (
          <div className="border border-border rounded-lg divide-y divide-border max-h-36 overflow-y-auto bg-background">
            {filtered.map(c => (
              <button key={c.id} className="w-full text-left px-3 py-2 text-sm hover:bg-muted" onClick={() => handleClientSelect(c)}>
                {c.company_name}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-1">
        <label className="text-xs font-medium text-muted-foreground">Company Name *</label>
        <input className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" placeholder="e.g. Acme Ltd" value={companyName} onChange={e => handleCompanyChange(e.target.value)} />
      </div>

      <div className="space-y-1">
        <label className="text-xs font-medium text-muted-foreground">Tenant Name / Description (auto-filled)</label>
        <input className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" placeholder="e.g. Acme Ltd Agent" value={description} onChange={e => setDescription(e.target.value)} />
        <p className="text-xs text-muted-foreground">This is used as the identifier in NetLock. Default: "[Company] Agent"</p>
      </div>

      <p className="text-xs text-blue-600 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
        ✓ An "Office" location will be created automatically. The client will be set to Managed Services.
      </p>

      <div className="flex gap-2">
        <Button size="sm" onClick={() => onSave({ name: tenantName, description: tenantName, company_name: companyName, client_id: clientId })} disabled={!companyName || loading} className="gap-1">
          <Check className="h-3.5 w-3.5" /> Create Tenant
        </Button>
        <Button size="sm" variant="outline" onClick={onCancel}><X className="h-3.5 w-3.5" /></Button>
      </div>
    </div>
  );
}

function AddLocationForm({ tenantId, onSave, onCancel, loading }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  return (
    <div className="border border-purple-200 rounded-lg p-3 bg-purple-50 dark:bg-purple-900/10 space-y-2">
      <input className="w-full border border-border rounded-lg px-3 py-1.5 text-sm bg-background" placeholder="Location name *" value={name} onChange={e => setName(e.target.value)} />
      <input className="w-full border border-border rounded-lg px-3 py-1.5 text-sm bg-background" placeholder="Description (optional)" value={description} onChange={e => setDescription(e.target.value)} />
      <div className="flex gap-2">
        <Button size="sm" onClick={() => onSave({ tenant_id: tenantId, name, description })} disabled={!name || loading} className="gap-1 h-7 text-xs"><Check className="h-3 w-3" /> Save</Button>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onCancel}><X className="h-3 w-3" /></Button>
      </div>
    </div>
  );
}

function LinkClientModal({ tenant, linked, clients, loading, onLink, onCreate, onClose }) {
  const [search, setSearch] = useState("");
  // Only Managed Services clients that are either unlinked OR already linked to this tenant
  const availableClients = clients.filter(c =>
    c.client_type === "Managed Services" &&
    (!c.netlock_tenant_id || c.id === linked?.id)
  );
  const filtered = availableClients.filter(c =>
    c.company_name?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-card rounded-xl border border-border p-6 w-full max-w-md space-y-4">
        <h3 className="font-semibold">Link Tenant to Client</h3>
        <p className="text-sm text-muted-foreground">Tenant: <strong>{tenant?.name_decoded || tenant?.name}</strong></p>
        {linked && (
          <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-lg p-3">
            <span className="text-sm text-green-700">Currently linked to: <strong>{linked.company_name}</strong></span>
            <Button size="sm" variant="outline" className="text-red-600 border-red-300 h-7 text-xs" onClick={() => onLink(tenant, null)} disabled={loading}>Unlink</Button>
          </div>
        )}
        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">Link to existing client</label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              className="w-full border border-border rounded-lg pl-8 pr-3 py-2 text-sm bg-background"
              placeholder="Search clients..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              autoFocus
            />
          </div>
          <div className="max-h-48 overflow-y-auto border border-border rounded-lg divide-y divide-border">
            {filtered.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">No clients found</p>
            )}
            {filtered.map(c => (
              <button
                key={c.id}
                className="w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors flex items-center justify-between gap-2"
                onClick={() => onLink(tenant, c.id)}
                disabled={loading}
              >
                <span className="truncate">{c.company_name}</span>
                {linked?.id === c.id && <Badge className="text-xs bg-green-100 text-green-700 border-green-300 flex-shrink-0">Linked</Badge>}
              </button>
            ))}
          </div>
        </div>
        <div className="border-t border-border pt-3 flex items-center justify-between">
          <Button size="sm" variant="outline" className="gap-1 text-blue-600 border-blue-300 hover:bg-blue-50" onClick={() => onCreate(tenant)} disabled={loading}>
            <Plus className="h-3.5 w-3.5" /> Create New Client & Link
          </Button>
          <Button variant="outline" onClick={onClose}>Close</Button>
        </div>
      </div>
    </div>
  );
}

function EditTenantModal({ tenant, onSave, onClose, loading }) {
  const [companyName, setCompanyName] = useState(tenant.company || tenant.name_decoded || "");
  const [description, setDescription] = useState(tenant.description || "");

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-card rounded-xl border border-border p-6 w-full max-w-md space-y-4">
        <h3 className="font-semibold">Edit Tenant</h3>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Company Name *</label>
          <input
            className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background"
            placeholder="Company name"
            value={companyName}
            onChange={e => setCompanyName(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Tenant Name / Description</label>
          <input
            className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background"
            placeholder="e.g. Acme Ltd Agent"
            value={description}
            onChange={e => setDescription(e.target.value)}
          />
        </div>
        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onSave({ name: description || companyName, description: description || companyName, company_name: companyName })} disabled={!companyName || loading}>Save</Button>
        </div>
      </div>
    </div>
  );
}
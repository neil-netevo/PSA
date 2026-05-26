import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";

export default function AssignTenantModal({ client, tenants: initialTenants, onClose, onSave }) {
  const [selectedTenantId, setSelectedTenantId] = useState(client?.netlock_tenant_id || "");
  const [loading, setLoading] = useState(false);
  const [tenants, setTenants] = useState(initialTenants || []);

  useEffect(() => {
    // If tenants were passed in, use them; otherwise fetch from database
    if (initialTenants && initialTenants.length > 0) {
      setTenants(initialTenants);
    } else {
      base44.entities.Client.filter({ netlock_tenant_id: { $exists: true, $ne: "" } })
        .then(clients => {
          const uniqueTenants = clients
            .filter(c => c.netlock_tenant_id && c.company_name)
            .map(c => ({ id: c.netlock_tenant_id, name: c.company_name }))
            .reduce((acc, t) => {
              if (!acc.find(x => x.id === t.id)) acc.push(t);
              return acc;
            }, []);
          setTenants(uniqueTenants);
        })
        .catch(() => setTenants([]));
    }
  }, [initialTenants]);

  const handleSave = async () => {
    setLoading(true);
    try {
      await base44.entities.Client.update(client.id, { netlock_tenant_id: selectedTenantId });
      onSave?.();
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const selectedTenant = tenants.find(t => t.id === selectedTenantId);

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
      <div className="bg-card border border-border rounded-xl p-6 w-full max-w-md">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Assign NetLock Tenant</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium text-muted-foreground mb-1">Client</p>
            <p className="text-sm font-semibold text-foreground">{client?.company_name}</p>
          </div>

          <div>
            <label className="text-sm font-medium text-muted-foreground mb-2 block">NetLock Tenant</label>
            <select
              value={selectedTenantId}
              onChange={(e) => setSelectedTenantId(e.target.value)}
              className="w-full border border-input bg-background rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">— Select a tenant —</option>
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {selectedTenant && (
            <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
              <p className="text-xs text-blue-700 dark:text-blue-300">
                <strong>Selected:</strong> {selectedTenant.name}
              </p>
            </div>
          )}

          <div className="flex gap-2 pt-4">
            <Button variant="outline" onClick={onClose} disabled={loading} className="flex-1">
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={!selectedTenantId || loading}
              className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
            >
              {loading ? "Saving..." : "Assign"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
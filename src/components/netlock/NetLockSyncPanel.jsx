import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { RefreshCw, Users, Monitor, CheckCircle, AlertCircle } from "lucide-react";

export default function NetLockSyncPanel({ onSynced }) {
  const [syncing, setSyncing] = useState(null);
  const [results, setResults] = useState({});

  const runSync = async (action) => {
    setSyncing(action);
    try {
      const res = await base44.functions.invoke("netlockSync", { action });
      setResults(prev => ({ ...prev, [action]: res.data }));
      if (onSynced) onSynced();
    } catch (e) {
      setResults(prev => ({ ...prev, [action]: { error: e.message || "Sync failed" } }));
    }
    setSyncing(null);
  };

  const SyncResult = ({ action }) => {
    const r = results[action];
    if (!r) return null;
    if (r.error) return (
      <div className="flex items-center gap-1 text-xs text-red-500 mt-1">
        <AlertCircle className="h-3 w-3" /> {r.error}
      </div>
    );
    const { created = [], updated = [], skipped = [] } = r.results || {};
    return (
      <div className="flex items-center gap-1 text-xs text-green-600 mt-1">
        <CheckCircle className="h-3 w-3" />
        {created.length} created, {updated.length} updated, {skipped.length} skipped
      </div>
    );
  };

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3">
      <h3 className="font-semibold text-sm text-foreground">NetLock Sync</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="border border-border rounded-lg p-3">
          <div className="flex items-center gap-2 mb-2">
            <Users className="h-4 w-4 text-blue-500" />
            <span className="text-sm font-medium">Tenants → Clients</span>
          </div>
          <p className="text-xs text-muted-foreground mb-2">Sync NetLock tenants to your Clients database</p>
          <Button size="sm" variant="outline" className="w-full gap-2"
            disabled={syncing === "sync_tenants"}
            onClick={() => runSync("sync_tenants", "Tenants")}>
            <RefreshCw className={`h-3 w-3 ${syncing === "sync_tenants" ? "animate-spin" : ""}`} />
            {syncing === "sync_tenants" ? "Syncing..." : "Sync Now"}
          </Button>
          <SyncResult action="sync_tenants" />
        </div>

        <div className="border border-border rounded-lg p-3">
          <div className="flex items-center gap-2 mb-2">
            <Monitor className="h-4 w-4 text-green-500" />
            <span className="text-sm font-medium">Devices → Assets</span>
          </div>
          <p className="text-xs text-muted-foreground mb-2">Sync NetLock devices to your Assets database</p>
          <Button size="sm" variant="outline" className="w-full gap-2"
            disabled={syncing === "sync_devices"}
            onClick={() => runSync("sync_devices", "Devices")}>
            <RefreshCw className={`h-3 w-3 ${syncing === "sync_devices" ? "animate-spin" : ""}`} />
            {syncing === "sync_devices" ? "Syncing..." : "Sync Now"}
          </Button>
          <SyncResult action="sync_devices" />
        </div>
      </div>
    </div>
  );
}
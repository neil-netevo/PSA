import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";

export default function SyncroClientSyncPanel() {
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    setResult(null);

    try {
      const response = await base44.functions.invoke('syncroImportPhoneNumbers', {});
      setResult(response.data);
    } catch (err) {
      setError(err.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="text-sm font-medium text-foreground">Syncro Full Client Sync</p>
          <p className="text-xs text-muted-foreground mt-1">Sync all clients and phone numbers from Syncro. Updates existing clients and creates new ones without duplicating.</p>
        </div>
      </div>

      <Button 
        onClick={handleSync} 
        disabled={syncing}
        className="bg-blue-600 hover:bg-blue-700 text-white gap-2"
      >
        <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
        {syncing ? 'Syncing...' : 'Start Full Sync'}
      </Button>

      {result && (
        <div className="mt-4 p-3 bg-green-500/10 border border-green-500/30 rounded-lg">
          <div className="flex gap-2 items-start">
            <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
            <div className="text-sm text-green-700">
              <p className="font-medium">{result.message}</p>
              <ul className="text-xs mt-2 space-y-1">
                <li>From Syncro: <span className="font-semibold">{result.synced_from_syncro}</span></li>
                <li>Updated: <span className="font-semibold">{result.updated}</span></li>
                <li>Created: <span className="font-semibold">{result.created}</span></li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg">
          <div className="flex gap-2 items-start">
            <AlertCircle className="h-4 w-4 text-red-600 mt-0.5 flex-shrink-0" />
            <div className="text-sm text-red-700">
              <p className="font-medium">Sync failed</p>
              <p className="text-xs mt-1">{error}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
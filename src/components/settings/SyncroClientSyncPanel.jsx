import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";

export default function SyncroClientSyncPanel() {
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [progress, setProgress] = useState(0);
  const [startTime, setStartTime] = useState(null);
  const [forceFullSync, setForceFullSync] = useState(false);
  const [currentPosition, setCurrentPosition] = useState(0);
  const [statusCheckInterval, setStatusCheckInterval] = useState(null);

  // Poll for status every 5 seconds while syncing
  useEffect(() => {
    if (!syncing) return;
    
    const interval = setInterval(async () => {
      try {
        const status = await base44.functions.invoke('syncroImportStatus', {});
        setCurrentPosition(status.data.current_position);
      } catch (err) {
        console.error('Status check failed:', err);
      }
    }, 5000);
    
    return () => clearInterval(interval);
  }, [syncing]);

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    setResult(null);
    setProgress(0);
    setCurrentPosition(0);
    setStartTime(Date.now());

    let totalUpdated = 0, totalCreated = 0, totalSkipped = 0, grandTotal = 0, withPhone = 0;
    let isForce = forceFullSync;

    try {
      while (true) {
        const response = await base44.functions.invoke('syncroImportPhoneNumbers', { force_full_sync: isForce });
        const data = response.data;
        isForce = false; // only force on first call

        totalUpdated += data.updated || 0;
        totalCreated += data.created || 0;
        totalSkipped += data.skipped || 0;
        grandTotal = data.total || grandTotal;
        withPhone = data.with_phone_data || withPhone;

        setCurrentPosition(data.nextIndex || data.processed || 0);
        if (grandTotal > 0) {
          setProgress(Math.round(((data.nextIndex || grandTotal) / grandTotal) * 100));
        }

        if (!data.hasMore) break;
      }

      setProgress(100);
      setResult({
        synced_from_syncro: grandTotal,
        with_phone_data: withPhone,
        updated: totalUpdated,
        created: totalCreated,
        skipped: totalSkipped,
        processed: totalUpdated + totalCreated + totalSkipped,
        total: grandTotal,
        message: `Completed: ${grandTotal} processed, ${totalUpdated} updated, ${totalCreated} created`,
      });
      setForceFullSync(false);
      setCurrentPosition(0);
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

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <input 
            type="checkbox" 
            id="forceSync"
            checked={forceFullSync} 
            onChange={(e) => setForceFullSync(e.target.checked)}
            disabled={syncing}
            className="w-4 h-4 rounded border-border"
          />
          <label htmlFor="forceSync" className="text-xs text-muted-foreground cursor-pointer">
            Force full sync (re-check all clients)
          </label>
        </div>

        <Button 
          onClick={handleSync} 
          disabled={syncing}
          className="bg-blue-600 hover:bg-blue-700 text-white gap-2"
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing...' : 'Start Full Sync'}
        </Button>
      </div>

      {syncing && (
        <div className="mt-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 border-2 border-slate-200 border-t-blue-600 rounded-full animate-spin" />
            <p className="text-xs text-muted-foreground">Processing... If interrupted, sync will resume from where it left off</p>
          </div>
          {currentPosition > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <p className="text-xs font-medium text-foreground mb-1">Progress</p>
              <div className="w-full bg-slate-200 rounded-full h-2 mb-1">
                <div className="bg-blue-600 h-2 rounded-full transition-all" style={{ width: `${progress}%` }} />
              </div>
              <p className="text-xs text-muted-foreground">{currentPosition} clients processed ({progress}%)</p>
            </div>
          )}
        </div>
      )}

      {result && (
        <div className="mt-4 p-3 bg-green-500/10 border border-green-500/30 rounded-lg">
          <div className="flex gap-2 items-start">
            <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
            <div className="text-sm text-green-700 flex-1">
              <p className="font-medium">{result.message}</p>
              <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
                <div className="bg-white/50 rounded p-2">
                  <p className="text-green-600 font-semibold">{result.synced_from_syncro}</p>
                  <p className="text-green-700/70">Records from Syncro</p>
                </div>
                <div className="bg-white/50 rounded p-2">
                  <p className="text-green-600 font-semibold">{result.updated}</p>
                  <p className="text-green-700/70">Updated</p>
                </div>
                <div className="bg-white/50 rounded p-2">
                  <p className="text-green-600 font-semibold">{result.created}</p>
                  <p className="text-green-700/70">Created</p>
                </div>
                <div className="bg-white/50 rounded p-2">
                  <p className="text-green-600 font-semibold">{result.processed}/{result.total}</p>
                  <p className="text-green-700/70">Processed</p>
                </div>
              </div>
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
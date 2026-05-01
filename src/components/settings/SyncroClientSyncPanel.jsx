import { useState } from "react";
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

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    setResult(null);
    setProgress(0);
    setStartTime(Date.now());
    
    // Simulate progress while syncing
    const progressInterval = setInterval(() => {
      setProgress(prev => Math.min(prev + Math.random() * 15, 90));
    }, 800);

    try {
      const response = await base44.functions.invoke('syncroImportPhoneNumbers', { force_full_sync: forceFullSync });
      clearInterval(progressInterval);
      setProgress(100);
      setResult(response.data);
      setForceFullSync(false);
    } catch (err) {
      clearInterval(progressInterval);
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
        <div className="mt-4 space-y-2">
          <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
            <div 
              className="bg-blue-600 h-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-xs text-muted-foreground">{Math.round(progress)}% Complete</p>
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
                  <p className="text-green-700/70">Syncro Records</p>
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
                  <p className="text-green-600 font-semibold">{result.with_phone_data || 0}</p>
                  <p className="text-green-700/70">With Phone Data</p>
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
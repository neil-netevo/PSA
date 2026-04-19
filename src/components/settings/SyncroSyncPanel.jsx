import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { RefreshCw, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";

function SyncProgress({ progress }) {
  const percent = progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-sm text-muted-foreground">
        <span>Page {progress.current} of {progress.total || '?'}</span>
        <span>{percent}%</span>
      </div>
      <div className="w-full bg-muted rounded-full h-2">
        <div className="bg-blue-600 h-2 rounded-full transition-all duration-300" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">
        {progress.created} created · {progress.updated} updated · {progress.notes} notes
      </p>
    </div>
  );
}

export default function SyncroSyncPanel() {
  const [status, setStatus] = useState(null);
  const [progress, setProgress] = useState({ current: 0, total: 0, created: 0, updated: 0, notes: 0, errors: [] });

  const runSync = async () => {
    setStatus('running');
    setProgress({ current: 0, total: 0, created: 0, updated: 0, notes: 0, errors: [] });

    let page = 1;
    let totalPages = null;
    let totalCreated = 0, totalUpdated = 0, totalNotes = 0;
    let allErrors = [];

    while (true) {
      try {
        const res = await base44.functions.invoke('syncroSync', { mode: 'tickets', page });
        const data = res.data;

        totalCreated += data.ticketsCreated || 0;
        totalUpdated += data.ticketsUpdated || 0;
        totalNotes += data.notesCreated || 0;
        allErrors = allErrors.concat(data.errors || []);
        if (totalPages === null) totalPages = data.totalPages || 1;

        setProgress({ current: page, total: totalPages, created: totalCreated, updated: totalUpdated, notes: totalNotes, errors: allErrors });

        if (!data.hasMore) break;
        page++;
      } catch (e) {
        allErrors.push(e.message);
        setProgress(p => ({ ...p, errors: [...p.errors, e.message] }));
        break;
      }
    }

    setStatus(allErrors.length > 0 ? 'error' : 'done');
  };

  return (
    <div className="bg-card border border-border rounded-xl p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-foreground">Syncro Full Sync</h3>
          <p className="text-sm text-muted-foreground mt-0.5">
            Import tickets and all communications / notes from Syncro.
          </p>
        </div>
        <Button
          onClick={runSync}
          disabled={status === 'running'}
          className="bg-blue-600 hover:bg-blue-700 text-white gap-2"
        >
          {status === 'running'
            ? <><Loader2 className="h-4 w-4 animate-spin" /> Syncing...</>
            : <><RefreshCw className="h-4 w-4" /> Sync Now</>}
        </Button>
      </div>

      {status === 'running' && <SyncProgress progress={progress} />}

      {status === 'done' && (
        <div className="flex items-start gap-3 bg-green-50 dark:bg-green-900/10 border border-green-200 dark:border-green-800 rounded-lg px-4 py-3">
          <CheckCircle2 className="h-5 w-5 text-green-600 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-green-700 dark:text-green-400">
            <p className="font-medium">Sync complete!</p>
            <p>{progress.created} tickets created · {progress.updated} updated · {progress.notes} notes imported</p>
          </div>
        </div>
      )}

      {status === 'error' && progress.errors.length > 0 && (
        <div className="flex items-start gap-3 bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800 rounded-lg px-4 py-3">
          <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-red-700 dark:text-red-400">
            <p className="font-medium">Sync finished with errors ({progress.errors.length})</p>
            <p>{progress.created} created · {progress.updated} updated · {progress.notes} notes</p>
            <div className="mt-2 max-h-32 overflow-y-auto space-y-0.5">
              {progress.errors.map((e, i) => <p key={i} className="font-mono text-xs">{e}</p>)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
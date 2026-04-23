import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { RefreshCw, CheckCircle2, AlertCircle, Loader2, PoundSterling, Wrench } from "lucide-react";

export default function SyncroInvoiceSyncPanel() {
  const [status, setStatus] = useState(null);
  const [progress, setProgress] = useState({ current: 0, total: 0, created: 0, updated: 0, errors: [] });
  const [fixStatus, setFixStatus] = useState(null);
  const [fixProgress, setFixProgress] = useState({ fixed: 0, total: 0, current: 0, errors: [] });

  const runFixPaymentMethods = async () => {
    setFixStatus('running');
    setFixProgress({ fixed: 0, total: 0, current: 0, errors: [] });
    let page = 1;
    let totalPages = null;
    let totalFixed = 0;
    let allErrors = [];
    while (true) {
      try {
        const res = await base44.functions.invoke('fixPaymentMethods', { page });
        const data = res.data;
        if (data.error) { allErrors.push(data.error); break; }
        totalFixed += data.fixed || 0;
        allErrors = allErrors.concat(data.errors || []);
        if (totalPages === null) totalPages = data.totalPages || 1;
        setFixProgress({ fixed: totalFixed, total: data.total || 0, current: page, totalPages: data.totalPages || 1, batchStart: data.batchStart, batchEnd: data.batchEnd, errors: allErrors });
        if (!data.hasMore) break;
        page++;
        await new Promise(r => setTimeout(r, 3000));
      } catch (e) {
        allErrors.push(e.message);
        break;
      }
    }
    setFixStatus(allErrors.length > 0 ? 'error' : 'done');
  };

  const runSync = async () => {
    setStatus('running');
    setProgress({ current: 0, total: 0, created: 0, updated: 0, errors: [] });

    let page = 1;
    let totalPages = null;
    let totalCreated = 0;
    let totalUpdated = 0;
    let allErrors = [];

    while (true) {
      try {
        const res = await base44.functions.invoke('syncroInvoices', { page });
        const data = res.data;

        if (data.error) { allErrors.push(data.error); break; }

        totalCreated += data.created || 0;
        totalUpdated += data.updated || 0;
        allErrors = allErrors.concat(data.errors || []);
        if (totalPages === null) totalPages = data.totalPages || 1;

        setProgress({ current: page, total: totalPages, created: totalCreated, updated: totalUpdated, errors: allErrors });

        if (!data.hasMore) break;
        page++;
        // Small pause between pages to respect rate limits
        await new Promise(r => setTimeout(r, 1000));
      } catch (e) {
        allErrors.push(e.message);
        setProgress(p => ({ ...p, errors: [...p.errors, e.message] }));
        break;
      }
    }

    setStatus(allErrors.length > 0 ? 'error' : 'done');
  };

  const percent = progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;

  return (
    <div className="bg-card border border-border rounded-xl p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <PoundSterling className="h-4 w-4 text-green-500" />
            <h3 className="font-semibold text-foreground">Sync Invoices & Payments from Syncro</h3>
          </div>
          <p className="text-sm text-muted-foreground">
            Import all invoices and payment records from Syncro, match to clients, and preserve payment history including method, reference, and amounts.
          </p>
        </div>
        <Button
          onClick={runSync}
          disabled={status === 'running'}
          className="bg-green-600 hover:bg-green-700 text-white gap-2 flex-shrink-0"
        >
          {status === 'running'
            ? <><Loader2 className="h-4 w-4 animate-spin" /> Syncing...</>
            : <><RefreshCw className="h-4 w-4" /> Sync Invoices</>}
        </Button>
      </div>

      {status === 'running' && (
        <div className="space-y-2">
          <div className="flex justify-between text-sm text-muted-foreground">
            <span>Page {progress.current} of {progress.total || '?'}</span>
            <span>{percent}%</span>
          </div>
          <div className="w-full bg-muted rounded-full h-2">
            <div className="bg-green-600 h-2 rounded-full transition-all duration-300" style={{ width: `${percent}%` }} />
          </div>
          <p className="text-xs text-muted-foreground">
            {progress.created} created · {progress.updated} updated
          </p>
        </div>
      )}

      {/* Fix Payment Methods section */}
      <div className="border-t border-border pt-4 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Wrench className="h-4 w-4 text-orange-500" />
              <h3 className="font-semibold text-foreground">Fix Payment Method Names</h3>
            </div>
            <p className="text-sm text-muted-foreground">
              Re-fetches Syncro payment methods for all synced invoices and stores the original names (e.g. BACS, Square) instead of generic labels.
            </p>
          </div>
          <Button
            onClick={runFixPaymentMethods}
            disabled={fixStatus === 'running'}
            variant="outline"
            className="border-orange-400 text-orange-600 hover:bg-orange-50 gap-2 flex-shrink-0"
          >
            {fixStatus === 'running'
              ? <><Loader2 className="h-4 w-4 animate-spin" /> Fixing...</>
              : <><Wrench className="h-4 w-4" /> Fix Payment Methods</>}
          </Button>
        </div>
        {fixStatus === 'running' && (
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Page {fixProgress.current} of {fixProgress.totalPages || '?'} · invoices {fixProgress.batchStart}–{fixProgress.batchEnd} of {fixProgress.total}</span>
              <span>{fixProgress.fixed} fixed</span>
            </div>
            <div className="w-full bg-muted rounded-full h-1.5">
              <div className="bg-orange-500 h-1.5 rounded-full transition-all duration-300" style={{ width: `${fixProgress.totalPages ? Math.round((fixProgress.current / fixProgress.totalPages) * 100) : 0}%` }} />
            </div>
          </div>
        )}
        {(fixStatus === 'done' || fixStatus === 'error') && (
          <div className={`flex items-start gap-3 rounded-lg px-4 py-3 border ${fixStatus === 'done' ? 'bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-800' : 'bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-800'}`}>
            {fixStatus === 'done'
              ? <CheckCircle2 className="h-5 w-5 text-green-600 flex-shrink-0 mt-0.5" />
              : <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />}
            <div className="text-sm">
              <p className="font-medium">{fixStatus === 'done' ? `Fixed ${fixProgress.fixed} invoices` : `Finished with ${fixProgress.errors.length} error(s)`}</p>
              {fixProgress.errors.length > 0 && (
                <div className="mt-1 max-h-24 overflow-y-auto space-y-0.5">
                  {fixProgress.errors.map((e, i) => <p key={i} className="font-mono text-xs text-red-600">{e}</p>)}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {(status === 'done' || status === 'error') && (
        <div className={`flex items-start gap-3 rounded-lg px-4 py-3 border ${status === 'done'
          ? 'bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-800'
          : 'bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-800'}`}>
          {status === 'done'
            ? <CheckCircle2 className="h-5 w-5 text-green-600 flex-shrink-0 mt-0.5" />
            : <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />}
          <div className={`text-sm ${status === 'done' ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
            <p className="font-medium">{status === 'done' ? 'Invoice sync complete!' : `Sync finished with ${progress.errors.length} error(s)`}</p>
            <p>{progress.created} invoices created · {progress.updated} updated</p>
            {progress.errors.length > 0 && (
              <div className="mt-2 max-h-32 overflow-y-auto space-y-0.5">
                {progress.errors.map((e, i) => <p key={i} className="font-mono text-xs">{e}</p>)}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
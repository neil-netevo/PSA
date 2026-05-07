import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { RefreshCw, CheckCircle2, AlertCircle, Loader2, RotateCcw, Calendar, Link2, Barcode, FileText } from "lucide-react";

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
  const [barcodeResult, setBarcodeResult] = useState(null);
  const [estimateResult, setEstimateResult] = useState(null);
  const [status, setStatus] = useState(null); // null | 'running' | 'fixing' | 'linking' | 'syncing_barcodes' | 'syncing_estimates' | 'done' | 'fixed' | 'linked' | 'barcodes_done' | 'estimates_done' | 'error'
  const [progress, setProgress] = useState({ current: 0, total: 0, created: 0, updated: 0, notes: 0, errors: [] });
  const [savedProgress, setSavedProgress] = useState(null); // { lastCompletedPage, totalPages }
  const [fixResult, setFixResult] = useState(null);
  const [linkResult, setLinkResult] = useState(null);

  // Load saved sync progress on mount
  useEffect(() => {
    base44.functions.invoke('syncroSync', { mode: 'getProgress' })
      .then(res => setSavedProgress(res.data))
      .catch(() => {});
  }, []);

  const isPartiallyComplete = savedProgress && savedProgress.lastCompletedPage > 0 && 
    savedProgress.totalPages && savedProgress.lastCompletedPage < savedProgress.totalPages;
  const isFullyComplete = savedProgress && savedProgress.totalPages &&
    savedProgress.lastCompletedPage >= savedProgress.totalPages;

  const resetAndSync = async () => {
    await base44.functions.invoke('syncroSync', { mode: 'resetProgress' });
    setSavedProgress({ lastCompletedPage: 0, totalPages: null });
    runSync(1);
  };

  const runSync = async (startPage) => {
    setStatus('running');
    setProgress({ current: startPage || 1, total: savedProgress?.totalPages || 0, created: 0, updated: 0, notes: 0, errors: [] });

    let page = startPage || ((savedProgress?.lastCompletedPage || 0) + 1);
    let totalPages = savedProgress?.totalPages || null;
    let totalCreated = 0, totalUpdated = 0, totalNotes = 0;
    let allErrors = [];

    while (true) {
      try {
        const res = await base44.functions.invoke('syncroSync', { mode: 'tickets', page: page });
        const data = res.data;

        totalCreated += data.ticketsCreated || 0;
        totalUpdated += data.ticketsUpdated || 0;
        totalNotes += data.notesCreated || 0;
        allErrors = allErrors.concat(data.errors || []);
        if (totalPages === null) totalPages = data.totalPages || 1;

        setProgress({ current: page, total: totalPages, created: totalCreated, updated: totalUpdated, notes: totalNotes, errors: allErrors });
        setSavedProgress({ lastCompletedPage: page, totalPages });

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

  const fixDates = async () => {
    setStatus('fixing');
    setFixResult(null);
    let totalFixed = 0;
    let remaining = Infinity;

    while (remaining > 0) {
      try {
        const res = await base44.functions.invoke('syncroSync', { mode: 'fixDates' });
        const data = res.data;
        totalFixed += data.fixed || 0;
        remaining = data.remaining || 0;
        setFixResult({ fixed: totalFixed, remaining, errors: data.errors || [] });
        if (remaining === 0) break;
        await new Promise(r => setTimeout(r, 500));
      } catch (e) {
        setFixResult(r => ({ ...(r || {}), errors: [e.message] }));
        break;
      }
    }

    setStatus('fixed');
  };

  return (
    <div className="bg-card border border-border rounded-xl p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-semibold text-foreground">Syncro Full Sync</h3>
          <p className="text-sm text-muted-foreground mt-0.5">
            Import tickets and all communications from Syncro. Resumes automatically from where it last stopped.
          </p>
          {isPartiallyComplete && (
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
              ⚡ Resume from page {savedProgress.lastCompletedPage + 1} of {savedProgress.totalPages}
            </p>
          )}
          {isFullyComplete && (
            <p className="text-xs text-green-600 dark:text-green-400 mt-1">
              ✓ Last sync completed all {savedProgress.totalPages} pages
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2 flex-shrink-0">
          <Button
            onClick={() => runSync()}
            disabled={status === 'running' || status === 'fixing'}
            className="bg-blue-600 hover:bg-blue-700 text-white gap-2"
          >
            {status === 'running'
              ? <><Loader2 className="h-4 w-4 animate-spin" /> Syncing...</>
              : isPartiallyComplete
                ? <><RefreshCw className="h-4 w-4" /> Resume Sync</>
                : <><RefreshCw className="h-4 w-4" /> Sync Now</>}
          </Button>
          {(isPartiallyComplete || isFullyComplete) && (
            <Button
              onClick={resetAndSync}
              disabled={status === 'running' || status === 'fixing'}
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Start From Beginning
            </Button>
          )}
        </div>
      </div>

      {status === 'running' && <SyncProgress progress={progress} />}

      {(status === 'done' || status === 'error') && (
        <div className={`flex items-start gap-3 rounded-lg px-4 py-3 border ${status === 'done'
          ? 'bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-800'
          : 'bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-800'}`}>
          {status === 'done'
            ? <CheckCircle2 className="h-5 w-5 text-green-600 flex-shrink-0 mt-0.5" />
            : <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />}
          <div className={`text-sm ${status === 'done' ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
            <p className="font-medium">{status === 'done' ? 'Sync complete!' : `Sync finished with ${progress.errors.length} error(s)`}</p>
            <p>{progress.created} tickets created · {progress.updated} updated · {progress.notes} notes imported</p>
            {progress.errors.length > 0 && (
              <div className="mt-2 max-h-32 overflow-y-auto space-y-0.5">
                {progress.errors.map((e, i) => <p key={i} className="font-mono text-xs">{e}</p>)}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sync Invoice Links section */}
      <div className="border-t border-border pt-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-foreground">Sync Invoice Links</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Re-link already-imported invoices to their tickets using Syncro's ticket_id field. Run this after a full invoice sync.
            </p>
          </div>
          <Button
            onClick={async () => {
              setStatus('linking');
              setLinkResult(null);
              let offset = 0;
              let totalLinked = 0;
              let totalSkipped = 0;
              let allErrors = [];
              while (true) {
                const res = await base44.functions.invoke('syncroTicketInvoiceLinks', { offset });
                const d = res.data;
                totalLinked += d.linked || 0;
                totalSkipped += d.skipped || 0;
                allErrors = allErrors.concat(d.errors || []);
                setLinkResult({ linked: totalLinked, skipped: totalSkipped, total: d.total, processed: d.offset, errors: allErrors });
                if (d.done) break;
                offset = d.offset;
              }
              setStatus('linked');
            }}
            disabled={status === 'running' || status === 'fixing' || status === 'linking'}
            variant="outline"
            size="sm"
            className="gap-1.5 flex-shrink-0"
          >
            {status === 'linking'
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Linking...</>
              : <><Link2 className="h-3.5 w-3.5" /> Sync Invoice Links</>}
          </Button>
        </div>
        {linkResult && (
          <div className="mt-2 text-xs text-muted-foreground">
            {status === 'linking'
              ? `Processed ${linkResult.processed} of ${linkResult.total} · ${linkResult.linked} linked so far...`
              : `Done: ${linkResult.linked} invoices linked to tickets · ${linkResult.skipped} skipped`}
            {linkResult.errors?.length > 0 && <span className="text-red-500 ml-2">({linkResult.errors.length} errors)</span>}
          </div>
        )}
      </div>

      {/* Sync Barcodes from Syncro UPC */}
      <div className="border-t border-border pt-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-foreground">Sync Product Barcodes</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Populate product barcodes from Syncro's UPC code field. Matches by part number or name.
            </p>
          </div>
          <Button
            onClick={async () => {
              setStatus('syncing_barcodes');
              setBarcodeResult(null);
              let page = 1;
              let totalPages = 1;
              let totalUpdated = 0;
              let totalNotFound = 0;
              let allErrors = [];
              do {
                const res = await base44.functions.invoke('syncroImportBarcodes', { page });
                const d = res.data;
                totalUpdated += d.updated || 0;
                totalNotFound += d.notFound || 0;
                allErrors = allErrors.concat(d.errors || []);
                totalPages = d.totalPages || 1;
                setBarcodeResult({ updated: totalUpdated, notFound: totalNotFound, page, totalPages, errors: allErrors });
                if (!d.hasMore) break;
                page++;
                await new Promise(r => setTimeout(r, 300));
              } while (page <= totalPages);
              setStatus('barcodes_done');
            }}
            disabled={['running', 'fixing', 'linking', 'syncing_barcodes'].includes(status)}
            variant="outline"
            size="sm"
            className="gap-1.5 flex-shrink-0"
          >
            {status === 'syncing_barcodes'
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Syncing...</>
              : <><Barcode className="h-3.5 w-3.5" /> Sync Barcodes</>}
          </Button>
        </div>
        {barcodeResult && (
          <div className="mt-2 text-xs text-muted-foreground">
            {status === 'syncing_barcodes'
              ? `Page ${barcodeResult.page} of ${barcodeResult.totalPages} · ${barcodeResult.updated} updated so far...`
              : `Done: ${barcodeResult.updated} barcodes updated · ${barcodeResult.notFound} products not matched`}
            {barcodeResult.errors?.length > 0 && <span className="text-red-500 ml-2">({barcodeResult.errors.length} errors)</span>}
          </div>
        )}
      </div>

      {/* Sync Estimates / Quotes from Syncro */}
      <div className="border-t border-border pt-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-foreground">Sync Estimates (Quotes)</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Import all Syncro estimates as Quotes, including line items, status, approval info and ticket links.
            </p>
          </div>
          <Button
            onClick={async () => {
              setStatus('syncing_estimates');
              setEstimateResult(null);
              let page = 1;
              let totalPages = 1;
              let totalCreated = 0;
              let totalUpdated = 0;
              let allErrors = [];
              do {
                try {
                  const res = await base44.functions.invoke('syncroImportEstimates', { page });
                  const d = res.data;
                  totalCreated += d.created || 0;
                  totalUpdated += d.updated || 0;
                  allErrors = allErrors.concat(d.errors || []);
                  totalPages = d.totalPages || 1;
                  setEstimateResult({ created: totalCreated, updated: totalUpdated, page, totalPages, errors: allErrors });
                  if (!d.hasMore) break;
                  page++;
                  await new Promise(r => setTimeout(r, 400));
                } catch (e) {
                  allErrors.push(e.message);
                  break;
                }
              } while (page <= totalPages);
              setStatus('estimates_done');
            }}
            disabled={['running', 'fixing', 'linking', 'syncing_barcodes', 'syncing_estimates'].includes(status)}
            variant="outline"
            size="sm"
            className="gap-1.5 flex-shrink-0"
          >
            {status === 'syncing_estimates'
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Syncing...</>
              : <><FileText className="h-3.5 w-3.5" /> Sync Estimates</>}
          </Button>
        </div>
        {estimateResult && (
          <div className="mt-2 text-xs text-muted-foreground">
            {status === 'syncing_estimates'
              ? `Page ${estimateResult.page} of ${estimateResult.totalPages} · ${estimateResult.created} created · ${estimateResult.updated} updated...`
              : `Done: ${estimateResult.created} quotes created · ${estimateResult.updated} updated`}
            {estimateResult.errors?.length > 0 && <span className="text-red-500 ml-2">({estimateResult.errors.length} errors)</span>}
          </div>
        )}
      </div>

      {/* Fix Dates section */}
      <div className="border-t border-border pt-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-foreground">Fix Original Dates</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Backfill original Syncro created/updated dates on already-imported tickets.
            </p>
          </div>
          <Button
            onClick={fixDates}
            disabled={status === 'running' || status === 'fixing'}
            variant="outline"
            size="sm"
            className="gap-1.5 flex-shrink-0"
          >
            {status === 'fixing'
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Fixing...</>
              : <><Calendar className="h-3.5 w-3.5" /> Fix Dates</>}
          </Button>
        </div>
        {fixResult && (
          <div className="mt-2 text-xs text-muted-foreground">
            {status === 'fixing'
              ? `Fixed ${fixResult.fixed} so far · ${fixResult.remaining} remaining...`
              : `Done: ${fixResult.fixed} tickets updated · ${fixResult.remaining} remaining`}
            {fixResult.errors?.length > 0 && <span className="text-red-500 ml-2">({fixResult.errors.length} errors)</span>}
          </div>
        )}
      </div>
    </div>
  );
}
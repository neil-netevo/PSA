import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Download, Upload, Loader2, CheckCircle2, AlertTriangle, FileSpreadsheet, RefreshCw } from "lucide-react";

const RECOVERY_ENTITIES = ['Ticket', 'Invoice', 'Client', 'Asset', 'Product', 'Quote', 'ClientContact', 'TimeLog', 'TicketNote', 'PartsOrder'];

const ENTITY_DESCRIPTIONS = {
  Ticket: 'Support tickets & repairs',
  Invoice: 'Customer invoices',
  Client: 'Client records',
  Asset: 'Assets & devices',
  Product: 'Products & services',
  Quote: 'Quotes',
  ClientContact: 'Client contacts',
  TimeLog: 'Time logs',
  TicketNote: 'Ticket notes',
  PartsOrder: 'Parts orders',
};

export default function BackupRecovery() {
  const [exporting, setExporting] = useState(null);
  const [exportResults, setExportResults] = useState({});
  const [importing, setImporting] = useState(null);
  const [importResults, setImportResults] = useState({});
  const [selectedFiles, setSelectedFiles] = useState({});
  const [importMode, setImportMode] = useState('update_only');

  const handleExport = async (entity) => {
    setExporting(entity);
    setExportResults(r => ({ ...r, [entity]: null }));
    try {
      const res = await base44.functions.invoke('exportEntityCSV', { entity });
      setExportResults(r => ({ ...r, [entity]: { success: true, ...res.data } }));
      if (res.data?.file_url) window.open(res.data.file_url, '_blank');
    } catch (e) {
      setExportResults(r => ({ ...r, [entity]: { error: e.message } }));
    }
    setExporting(null);
  };

  const handleFileSelect = (entity, file) => {
    setSelectedFiles(f => ({ ...f, [entity]: file }));
    setImportResults(r => ({ ...r, [entity]: null }));
  };

  const handleImport = async (entity) => {
    const file = selectedFiles[entity];
    if (!file) return;

    setImporting(entity);
    setImportResults(r => ({ ...r, [entity]: null }));

    try {
      // Upload the CSV file first
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      // Then call import function
      const res = await base44.functions.invoke('importEntityCSV', { entity, file_url, mode: importMode });
      setImportResults(r => ({ ...r, [entity]: { success: true, ...res.data } }));
      setSelectedFiles(f => ({ ...f, [entity]: null }));
    } catch (e) {
      setImportResults(r => ({ ...r, [entity]: { error: e.message } }));
    }
    setImporting(null);
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2 mb-1">
          <FileSpreadsheet className="h-5 w-5 text-blue-600" /> CSV Recovery Files
        </h2>
        <p className="text-sm text-muted-foreground">
          Download any entity as a spreadsheet (CSV), edit it offline, then re-import to update records. Use this during system recovery to manage repairs and support without full app access.
        </p>
      </div>

      {/* Import Mode */}
      <div className="bg-card border border-border rounded-xl p-4">
        <p className="text-sm font-medium text-foreground mb-2">Import Mode</p>
        <div className="flex gap-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" name="mode" value="update_only" checked={importMode === 'update_only'} onChange={() => setImportMode('update_only')} />
            <span className="text-sm text-foreground">Update existing only</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" name="mode" value="upsert" checked={importMode === 'upsert'} onChange={() => setImportMode('upsert')} />
            <span className="text-sm text-foreground">Update + create new rows</span>
          </label>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          "Update existing only" is safest — matches by the <strong>id</strong> column. "Update + create" will also insert rows that have no id.
        </p>
      </div>

      {/* Entity rows */}
      <div className="space-y-2">
        {RECOVERY_ENTITIES.map(entity => {
          const expRes = exportResults[entity];
          const impRes = importResults[entity];
          const isExporting = exporting === entity;
          const isImporting = importing === entity;
          const file = selectedFiles[entity];

          return (
            <div key={entity} className="bg-card border border-border rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">{entity}</p>
                  <p className="text-xs text-muted-foreground">{ENTITY_DESCRIPTIONS[entity]}</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleExport(entity)}
                  disabled={isExporting || isImporting}
                  className="gap-1.5 flex-shrink-0"
                >
                  {isExporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  Export CSV
                </Button>
              </div>

              {expRes?.success && (
                <p className="text-xs text-green-600 flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> {expRes.count} records exported —{' '}
                  <a href={expRes.file_url} target="_blank" rel="noreferrer" className="underline">download again</a>
                </p>
              )}
              {expRes?.error && (
                <p className="text-xs text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5" /> {expRes.error}
                </p>
              )}

              {/* Import section */}
              <div className="border-t border-border pt-3 flex items-center gap-3">
                <label className="flex-1 cursor-pointer">
                  <div className="flex items-center gap-2 px-3 py-2 border border-dashed border-border rounded-lg hover:border-primary transition-colors">
                    <Upload className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                    <span className="text-xs text-muted-foreground truncate">
                      {file ? file.name : 'Choose edited CSV to import…'}
                    </span>
                  </div>
                  <input
                    type="file"
                    accept=".csv"
                    className="hidden"
                    onChange={e => handleFileSelect(entity, e.target.files?.[0] || null)}
                  />
                </label>
                {file && (
                  <Button
                    size="sm"
                    onClick={() => handleImport(entity)}
                    disabled={isImporting || isExporting}
                    className="gap-1.5 flex-shrink-0"
                  >
                    {isImporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                    Import
                  </Button>
                )}
              </div>

              {impRes?.success && (
                <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-3 text-xs space-y-0.5">
                  <p className="text-green-700 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Import complete
                  </p>
                  <p className="text-muted-foreground">
                    {impRes.updated} updated · {impRes.created} created · {impRes.skipped} skipped
                    {impRes.errors?.length > 0 && ` · ${impRes.errors.length} errors`}
                  </p>
                  {impRes.errors?.length > 0 && (
                    <details className="mt-1">
                      <summary className="text-orange-600 cursor-pointer">Show errors</summary>
                      <ul className="mt-1 space-y-0.5 text-orange-600 pl-2">
                        {impRes.errors.map((e, i) => <li key={i}>{e}</li>)}
                      </ul>
                    </details>
                  )}
                </div>
              )}
              {impRes?.error && (
                <p className="text-xs text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5" /> {impRes.error}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4">
        <p className="text-sm font-semibold text-amber-700 mb-1">Recovery Instructions</p>
        <ol className="text-xs text-amber-700 space-y-1 list-decimal list-inside">
          <li>Export the entities you need (Ticket, Invoice, Client are most critical).</li>
          <li>Open the CSV in Excel or Google Sheets and make your edits.</li>
          <li>Save as CSV (do not change column headers or the id column).</li>
          <li>Use "Import" above to push changes back into the app.</li>
          <li>Keep a local copy of the CSV as your offline backup.</li>
        </ol>
      </div>
    </div>
  );
}
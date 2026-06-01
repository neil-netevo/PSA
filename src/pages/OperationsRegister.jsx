import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  FileSpreadsheet, Download, RefreshCw, Upload, Loader2,
  CheckCircle2, AlertTriangle, Clock, Plus, History
} from "lucide-react";

function formatDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

const ACTION_COLORS = {
  NEW_TICKET: "bg-blue-100 text-blue-700",
  UPDATE_TICKET: "bg-cyan-100 text-cyan-700",
  NEW_INVOICE: "bg-green-100 text-green-700",
  PAYMENT: "bg-emerald-100 text-emerald-700",
  NEW_CLIENT: "bg-purple-100 text-purple-700",
  NOTE: "bg-amber-100 text-amber-700",
};

export default function OperationsRegister() {
  const [dateFrom, setDateFrom] = useState(new Date().toISOString().slice(0, 10));
  const [dateTo, setDateTo] = useState(new Date().toISOString().slice(0, 10));
  const [generating, setGenerating] = useState(false);
  const [genResult, setGenResult] = useState(null);
  const [registers, setRegisters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [syncFile, setSyncFile] = useState(null);

  const loadRegisters = async () => {
    try {
      const settings = await base44.entities.AppSetting.filter({ category: "operations_register" });
      settings.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      setRegisters(settings);
    } catch (_) {}
    setLoading(false);
  };

  useEffect(() => { loadRegisters(); }, []);

  const generate = async () => {
    setGenerating(true);
    setGenResult(null);
    try {
      const res = await base44.functions.invoke("operationsRegister", { date_from: dateFrom, date_to: dateTo });
      setGenResult(res.data);
      if (res.data?.file_url) window.open(res.data.file_url, "_blank");
      await loadRegisters();
    } catch (e) {
      setGenResult({ error: e.message });
    }
    setGenerating(false);
  };

  const handleSyncFile = (e) => {
    setSyncFile(e.target.files?.[0] || null);
    setSyncResult(null);
  };

  const syncBack = async () => {
    if (!syncFile) return;
    if (!confirm("This will create new records in the app for any new rows added to the spreadsheet. Existing records (with a source_id) are not changed. Continue?")) return;
    setSyncing(true);
    setSyncResult(null);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file: syncFile });
      const res = await base44.functions.invoke("syncRegister", { file_url });
      setSyncResult(res.data);
      setSyncFile(null);
    } catch (e) {
      setSyncResult({ error: e.message });
    }
    setSyncing(false);
  };

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-3xl mx-auto space-y-6">

        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <FileSpreadsheet className="h-6 w-6 text-primary" /> Operations Register
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            A daily spreadsheet of all tickets, invoices and payments. Download it, work offline, add new rows for any jobs done during downtime — then sync back when the system is restored.
          </p>
        </div>

        {/* How it works */}
        <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4 space-y-2">
          <p className="text-sm font-semibold text-blue-700">How it works</p>
          <ol className="text-xs text-blue-700 space-y-1 list-decimal list-inside">
            <li>Click <strong>Generate &amp; Download</strong> to get today's register as a CSV spreadsheet.</li>
            <li>Open it in Excel or Google Sheets — all today's transactions are listed.</li>
            <li>During downtime, add new rows at the bottom: set the <strong>action</strong> (NEW_TICKET, NEW_INVOICE, PAYMENT, NOTE), fill in client_name, title_description, status, amount etc. Leave <strong>source_id blank</strong> on new rows.</li>
            <li>When the system is back, use <strong>Sync Register Back</strong> to import your new rows — tickets and invoices will be created automatically.</li>
          </ol>
        </div>

        {/* Generate */}
        <div className="bg-card border border-border rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 mb-1">
            <Clock className="h-4 w-4 text-primary" />
            <p className="text-sm font-semibold text-foreground">Generate Register</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[130px]">
              <label className="text-xs text-muted-foreground mb-1 block">From</label>
              <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
            </div>
            <div className="flex-1 min-w-[130px]">
              <label className="text-xs text-muted-foreground mb-1 block">To</label>
              <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} />
            </div>
            <Button onClick={generate} disabled={generating} className="gap-2 flex-shrink-0">
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {generating ? "Generating…" : "Generate & Download"}
            </Button>
          </div>

          {genResult && !genResult.error && (
            <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-3 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-green-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-foreground">Register generated — {genResult.row_count} transactions</p>
                <a href={genResult.file_url} target="_blank" rel="noreferrer" className="text-xs text-primary underline">
                  {genResult.filename}
                </a>
              </div>
            </div>
          )}
          {genResult?.error && (
            <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-sm text-destructive">
              <AlertTriangle className="h-4 w-4 flex-shrink-0" /> {genResult.error}
            </div>
          )}
        </div>

        {/* Sync back */}
        <div className="bg-card border border-border rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 mb-1">
            <RefreshCw className="h-4 w-4 text-primary" />
            <p className="text-sm font-semibold text-foreground">Sync Register Back</p>
          </div>
          <p className="text-xs text-muted-foreground">
            Upload the spreadsheet after adding offline entries. Only rows with a <strong>blank source_id</strong> and a valid <strong>action</strong> + <strong>client_name</strong> will be imported as new records. Existing rows are untouched.
          </p>
          <div className="flex items-center gap-3">
            <label className="flex-1 cursor-pointer">
              <div className="flex items-center gap-2 px-3 py-2.5 border border-dashed border-border rounded-lg hover:border-primary transition-colors">
                <Upload className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                <span className="text-xs text-muted-foreground truncate">
                  {syncFile ? syncFile.name : "Choose amended register CSV…"}
                </span>
              </div>
              <input type="file" accept=".csv" className="hidden" onChange={handleSyncFile} />
            </label>
            {syncFile && (
              <Button onClick={syncBack} disabled={syncing} className="gap-2 flex-shrink-0">
                {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {syncing ? "Syncing…" : "Sync Back"}
              </Button>
            )}
          </div>

          {syncResult && !syncResult.error && (
            <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-3 text-xs space-y-1">
              <p className="text-green-700 font-semibold flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" /> Sync complete — {syncResult.new_rows_found} new rows found
              </p>
              <p className="text-muted-foreground">
                Tickets/notes created: {syncResult.created_tickets} · Invoices created: {syncResult.created_invoices} · Skipped: {syncResult.skipped}
              </p>
              {syncResult.errors?.length > 0 && (
                <details>
                  <summary className="text-orange-600 cursor-pointer">{syncResult.errors.length} errors</summary>
                  <ul className="mt-1 space-y-0.5 text-orange-600 pl-2">
                    {syncResult.errors.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                </details>
              )}
            </div>
          )}
          {syncResult?.error && (
            <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-sm text-destructive">
              <AlertTriangle className="h-4 w-4 flex-shrink-0" /> {syncResult.error}
            </div>
          )}
        </div>

        {/* Stored registers */}
        <div>
          <p className="text-sm font-semibold text-foreground flex items-center gap-2 mb-3">
            <History className="h-4 w-4 text-muted-foreground" /> Stored Registers ({registers.length})
          </p>
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : registers.length === 0 ? (
            <div className="text-center py-10 border border-dashed border-border rounded-xl">
              <FileSpreadsheet className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">No registers yet. Generate one above.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {registers.map((r, i) => {
                let data = null;
                try { data = JSON.parse(r.value); } catch {}
                return (
                  <div key={r.id} className="bg-card border border-border rounded-xl flex items-center gap-4 px-4 py-3">
                    <FileSpreadsheet className="h-5 w-5 text-primary flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {i === 0 && <span className="text-xs bg-primary/10 text-primary px-1.5 py-0.5 rounded mr-2 font-semibold">Latest</span>}
                        Register — {data?.date || r.key.replace('register_', '').slice(0, 10)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {data?.count != null ? `${data.count} transactions` : ''} · Generated {formatDate(r.created_date)}
                      </p>
                    </div>
                    {data?.url && (
                      <Button size="sm" variant="outline" onClick={() => window.open(data.url, "_blank")} className="gap-1.5 flex-shrink-0">
                        <Download className="h-3.5 w-3.5" /> Download
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
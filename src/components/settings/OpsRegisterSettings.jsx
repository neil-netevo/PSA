import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  FileSpreadsheet, Download, RefreshCw, Upload, Loader2,
  CheckCircle2, AlertTriangle, Clock, Plus, History, Zap, Save
} from "lucide-react";

function formatDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function formatHour(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

const DEFAULT_EMAIL = "backup@clickiservice.co.uk";
const SETTING_KEY = "ops_register_email";

export default function OpsRegisterSettings() {
  const [notifyEmail, setNotifyEmail] = useState(DEFAULT_EMAIL);
  const [savingEmail, setSavingEmail] = useState(false);
  const [emailSettingId, setEmailSettingId] = useState(null);

  const [dateFrom, setDateFrom] = useState(new Date().toISOString().slice(0, 10));
  const [dateTo, setDateTo] = useState(new Date().toISOString().slice(0, 10));
  const [generating, setGenerating] = useState(false);
  const [genResult, setGenResult] = useState(null);
  const [merging, setMerging] = useState(false);
  const [mergeResult, setMergeResult] = useState(null);
  const [registers, setRegisters] = useState([]);
  const [eodSnapshots, setEodSnapshots] = useState([]);
  const [hourlySnapshots, setHourlySnapshots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [syncFile, setSyncFile] = useState(null);

  const loadAll = async () => {
    try {
      const [regs, eods, hourly, emailSettings] = await Promise.all([
        base44.entities.AppSetting.filter({ category: "operations_register" }),
        base44.entities.AppSetting.filter({ category: "eod_snapshot" }),
        base44.entities.AppSetting.filter({ category: "hourly_snapshot" }),
        base44.entities.AppSetting.filter({ key: SETTING_KEY }),
      ]);
      regs.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      eods.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      hourly.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      setRegisters(regs);
      setEodSnapshots(eods);
      setHourlySnapshots(hourly);
      if (emailSettings.length > 0) {
        setNotifyEmail(emailSettings[0].value || DEFAULT_EMAIL);
        setEmailSettingId(emailSettings[0].id);
      }
    } catch (_) {}
    setLoading(false);
  };

  useEffect(() => { loadAll(); }, []);

  const saveEmail = async () => {
    setSavingEmail(true);
    try {
      if (emailSettingId) {
        await base44.entities.AppSetting.update(emailSettingId, { value: notifyEmail });
      } else {
        const rec = await base44.entities.AppSetting.create({ key: SETTING_KEY, value: notifyEmail, category: "ops_register_config" });
        setEmailSettingId(rec.id);
      }
    } catch (_) {}
    setSavingEmail(false);
  };

  const generate = async () => {
    setGenerating(true);
    setGenResult(null);
    try {
      const res = await base44.functions.invoke("operationsRegister", { date_from: dateFrom, date_to: dateTo, mode: "manual", notify_email: notifyEmail });
      setGenResult(res.data);
      if (res.data?.file_url) window.open(res.data.file_url, "_blank");
      await loadAll();
    } catch (e) {
      setGenResult({ error: e.message });
    }
    setGenerating(false);
  };

  const runMerge = async () => {
    setMerging(true);
    setMergeResult(null);
    try {
      const res = await base44.functions.invoke("operationsRegister", { mode: "merge", notify_email: notifyEmail });
      setMergeResult(res.data);
      if (res.data?.file_url) window.open(res.data.file_url, "_blank");
    } catch (e) {
      setMergeResult({ error: e.message });
    }
    setMerging(false);
  };

  const handleSyncFile = (e) => {
    setSyncFile(e.target.files?.[0] || null);
    setSyncResult(null);
  };

  const syncBack = async () => {
    if (!syncFile) return;
    if (!confirm("This will create new records for any new rows added to the spreadsheet. Rows with a source_id are unchanged. Continue?")) return;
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

  const latestEOD = eodSnapshots[0] ? (() => { try { return JSON.parse(eodSnapshots[0].value); } catch { return null; } })() : null;
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayHourly = hourlySnapshots.filter(h => {
    try { return JSON.parse(h.value).date === todayStr; } catch { return false; }
  });

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Operations Register</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Automated daily snapshots keep a complete offline record of all activity. EOD runs at 6pm, hourly change snapshots run 8am–5pm (Mon–Fri).
        </p>
      </div>

      {/* Email setting */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <p className="text-sm font-semibold text-foreground">Notification Email</p>
        <p className="text-xs text-muted-foreground">EOD and hourly snapshots will be emailed to this address automatically.</p>
        <div className="flex gap-2 items-center max-w-sm">
          <Input value={notifyEmail} onChange={e => setNotifyEmail(e.target.value)} placeholder={DEFAULT_EMAIL} className="text-sm" />
          <Button size="sm" onClick={saveEmail} disabled={savingEmail} className="gap-1.5 flex-shrink-0">
            {savingEmail ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save
          </Button>
        </div>
      </div>

      {/* Schedule info */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <Clock className="h-4 w-4 text-blue-600" />
            <p className="text-xs font-semibold text-blue-700">Hourly (8am–5pm)</p>
          </div>
          <p className="text-xs text-blue-600">Changes since last EOD — fast &amp; small.</p>
          {todayHourly.length > 0 && <p className="text-xs text-blue-500 mt-1 font-medium">{todayHourly.length} taken today</p>}
        </div>
        <div className="bg-orange-500/10 border border-orange-500/20 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <Zap className="h-4 w-4 text-orange-600" />
            <p className="text-xs font-semibold text-orange-700">EOD Snapshot (6pm)</p>
          </div>
          <p className="text-xs text-orange-600">Full daily register — all transactions.</p>
          {latestEOD && <p className="text-xs text-orange-500 mt-1 font-medium">Last: {formatDate(latestEOD.generated_at)}</p>}
        </div>
        <div className="bg-purple-500/10 border border-purple-500/20 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <RefreshCw className="h-4 w-4 text-purple-600" />
            <p className="text-xs font-semibold text-purple-700">Merge</p>
          </div>
          <p className="text-xs text-purple-600">EOD + all hourly changes → one CSV.</p>
        </div>
      </div>

      {/* Merge */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <p className="text-sm font-semibold text-foreground flex items-center gap-2">
          <RefreshCw className="h-4 w-4 text-purple-500" /> Merge &amp; Download (Internet Down?)
        </p>
        <p className="text-xs text-muted-foreground">Combines the last 6pm EOD + all subsequent hourly changes into a single up-to-date CSV.</p>
        <Button onClick={runMerge} disabled={merging} variant="outline" className="gap-2 border-purple-300 text-purple-700 hover:bg-purple-50">
          {merging ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {merging ? "Merging…" : "Merge EOD + Hourly → Download"}
        </Button>
        {mergeResult && !mergeResult.error && (
          <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-3 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-green-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-foreground">{mergeResult.hourly_snapshots_merged} hourly snapshots merged, {mergeResult.new_rows_added} new rows added</p>
              <a href={mergeResult.file_url} target="_blank" rel="noreferrer" className="text-xs text-primary underline">{mergeResult.filename}</a>
            </div>
          </div>
        )}
        {mergeResult?.error && (
          <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-sm text-destructive">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" /> {mergeResult.error}
          </div>
        )}
      </div>

      {/* Manual generate */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <p className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Clock className="h-4 w-4 text-primary" /> Manual Generate
        </p>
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
              <p className="text-sm font-semibold text-foreground">Generated — {genResult.row_count} transactions</p>
              <a href={genResult.file_url} target="_blank" rel="noreferrer" className="text-xs text-primary underline">{genResult.filename}</a>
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
        <p className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Upload className="h-4 w-4 text-primary" /> Sync Offline Work Back
        </p>
        <p className="text-xs text-muted-foreground">
          Upload an amended register CSV. Only rows with a <strong>blank source_id</strong> and valid <strong>action</strong> + <strong>client_name</strong> are imported.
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
            <p className="text-muted-foreground">Tickets: {syncResult.created_tickets} · Invoices: {syncResult.created_invoices} · Skipped: {syncResult.skipped}</p>
            {syncResult.errors?.length > 0 && (
              <details>
                <summary className="text-orange-600 cursor-pointer">{syncResult.errors.length} errors</summary>
                <ul className="mt-1 space-y-0.5 text-orange-600 pl-2">{syncResult.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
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

      {/* History */}
      {loading ? (
        <div className="flex items-center justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="space-y-4">
          <div>
            <p className="text-sm font-semibold text-foreground flex items-center gap-2 mb-2">
              <Zap className="h-4 w-4 text-orange-500" /> EOD Snapshots ({eodSnapshots.length})
            </p>
            <div className="space-y-1.5">
              {eodSnapshots.slice(0, 7).map((r, i) => {
                let data = null;
                try { data = JSON.parse(r.value); } catch {}
                return (
                  <div key={r.id} className="bg-card border border-border rounded-lg flex items-center gap-3 px-4 py-2.5">
                    <Zap className="h-4 w-4 text-orange-400 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-foreground">
                        {i === 0 && <span className="text-xs bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded mr-2">Latest</span>}
                        EOD — {data?.date || r.key.replace('eod_', '')}
                      </p>
                      <p className="text-xs text-muted-foreground">{data?.count ?? '?'} rows · {formatDate(data?.generated_at || r.created_date)}</p>
                    </div>
                    {data?.url && (
                      <Button size="sm" variant="outline" onClick={() => window.open(data.url, "_blank")} className="gap-1 text-xs flex-shrink-0">
                        <Download className="h-3 w-3" /> CSV
                      </Button>
                    )}
                  </div>
                );
              })}
              {eodSnapshots.length === 0 && <p className="text-xs text-muted-foreground">No EOD snapshots yet — first runs at 6pm.</p>}
            </div>
          </div>

          {todayHourly.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-foreground flex items-center gap-2 mb-2">
                <Clock className="h-4 w-4 text-blue-500" /> Today's Hourly Snapshots ({todayHourly.length})
              </p>
              <div className="space-y-1.5">
                {todayHourly.map((r) => {
                  let data = null;
                  try { data = JSON.parse(r.value); } catch {}
                  return (
                    <div key={r.id} className="bg-card border border-border rounded-lg flex items-center gap-3 px-4 py-2.5">
                      <Clock className="h-4 w-4 text-blue-400 flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-foreground">{formatHour(data?.generated_at)} snapshot</p>
                        <p className="text-xs text-muted-foreground">
                          {data?.counts ? `${data.counts.changed_tickets} tickets · ${data.counts.changed_invoices} invoices · ${data.counts.new_payments} payments` : 'Changes captured'}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {registers.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-foreground flex items-center gap-2 mb-2">
                <History className="h-4 w-4 text-muted-foreground" /> Manual Registers ({registers.length})
              </p>
              <div className="space-y-1.5">
                {registers.slice(0, 5).map((r, i) => {
                  let data = null;
                  try { data = JSON.parse(r.value); } catch {}
                  return (
                    <div key={r.id} className="bg-card border border-border rounded-lg flex items-center gap-3 px-4 py-2.5">
                      <FileSpreadsheet className="h-4 w-4 text-primary flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-foreground">
                          {i === 0 && <span className="text-xs bg-primary/10 text-primary px-1.5 py-0.5 rounded mr-2">Latest</span>}
                          Register — {data?.date || r.key.replace('register_', '').slice(0, 10)}
                        </p>
                        <p className="text-xs text-muted-foreground">{data?.count ?? '?'} rows · {formatDate(r.created_date)}</p>
                      </div>
                      {data?.url && (
                        <Button size="sm" variant="outline" onClick={() => window.open(data.url, "_blank")} className="gap-1 text-xs flex-shrink-0">
                          <Download className="h-3 w-3" /> CSV
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
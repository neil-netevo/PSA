import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Database, Download, Play, Loader2, CheckCircle2, AlertTriangle, Clock, FileJson, FileSpreadsheet, RefreshCw } from "lucide-react";
import BackupRecovery from "@/components/settings/BackupRecovery";

const ENTITIES = [
  'Client', 'ClientContact', 'ClientNote', 'ClientCommsLog', 'ClientCredit',
  'Ticket', 'TicketNote', 'TimeLog', 'ThirdPartyRepair',
  'Invoice', 'Quote', 'Contract', 'RecurringSchedule',
  'Asset', 'Product', 'ProductCategory', 'Vendor',
  'CRMTask', 'Appointment', 'CampaignTemplate', 'CampaignSend',
  'RMMAlert', 'RMMNode', 'RMMTemplate',
  'NetLockAlertRule', 'NetLockAlertFired',
  'AcronisClient', 'SecureCredential',
  'PartsOrder', 'PartsOrderLine',
  'SLAPolicy', 'StatusConfig', 'WorkflowTemplate', 'TicketTemplate',
  'WorkingHours', 'Holiday', 'EmailTemplate', 'SMSTemplate',
  'AppSetting', 'UserPermission', 'AuditLog',
  'Sale', 'Expense', 'IntakeForm',
  'DeviceManufacturer', 'DeviceModel',
  'ContractTemplate', 'ReportTemplate',
  'Notification', 'ChatMessage',
];

const CHUNK_SIZE = 10;
const TOTAL_CHUNKS = Math.ceil(ENTITIES.length / CHUNK_SIZE);

function formatDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
  });
}

function ServerBackupStatus() {
  // The nightly psa-backup to Netevo-RS001 (deploy/psa-backup.sh). The JSON exports below
  // are the older Base44-era backups and don't cover everything; this one is the full backup.
  const [d, setD] = useState(null);
  useEffect(() => { base44.functions.invoke("backupStatus", {}).then(r => setD(r.data)).catch(() => setD({ error: true })); }, []);
  if (!d || d.error || !d.self_hosted) return null;
  const s = d.status;
  const when = s ? new Date(s.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : null;
  const tone = d.problem ? (d.problem.severity === "critical" ? "border-red-300 bg-red-50 dark:bg-red-950/30" : "border-amber-300 bg-amber-50 dark:bg-amber-950/30") : "border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30";
  return (
    <div className={`border rounded-xl p-4 ${tone}`}>
      <div className="flex items-center gap-2 font-semibold text-sm text-foreground">
        {d.problem ? <AlertTriangle className="h-4 w-4 text-amber-600" /> : <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
        Server backup to NAS (Netevo-RS001 → PSA)
      </div>
      {d.problem
        ? <p className="text-sm mt-1 text-foreground">{d.problem.title}. <span className="text-muted-foreground">{d.problem.detail}</span></p>
        : <p className="text-sm mt-1 text-foreground">Last backup {when} · {s.size_mb} MB · <span className="text-muted-foreground">{s.message}</span></p>}
      <p className="text-xs text-muted-foreground mt-1.5">Database, uploaded files and server settings, every night at 02:30. Keeps 14 daily, 8 weekly and 12 monthly copies. Check a restore with <code>sudo psa-restore-test</code> on netevo-psa.</p>
    </div>
  );
}

export default function BackupManager() {
  const [backups, setBackups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [worklogs, setWorklogs] = useState([]);
  const [worklogsLoading, setWorklogsLoading] = useState(true);
  const [runningWorklog, setRunningWorklog] = useState(false);
  const [worklogResult, setWorklogResult] = useState(null);
  const [snapshots, setSnapshots] = useState([]);
  const [snapshotsLoading, setSnapshotsLoading] = useState(true);
  const [runningSnapshot, setRunningSnapshot] = useState(false);
  const [snapshotResult, setSnapshotResult] = useState(null);
  const [progress, setProgress] = useState(null); // { chunk, total }
  const [lastResult, setLastResult] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [error, setError] = useState(null);

  const loadBackups = async () => {
    try {
      const settings = await base44.entities.AppSetting.filter({ category: "backup" });
      settings.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      setBackups(settings);
    } catch (e) {
      setError(e.message);
    }
    setLoading(false);
  };

  const loadWorklogs = async () => {
    try {
      const settings = await base44.entities.AppSetting.filter({ category: "worklog" });
      settings.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      setWorklogs(settings);
    } catch (_) {}
    setWorklogsLoading(false);
  };

  const loadSnapshots = async () => {
    try {
      const settings = await base44.entities.AppSetting.filter({ category: "weekly_snapshot" });
      settings.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      setSnapshots(settings);
    } catch (_) {}
    setSnapshotsLoading(false);
  };

  useEffect(() => { loadBackups(); loadWorklogs(); loadSnapshots(); }, []);

  const runWorklog = async () => {
    setRunningWorklog(true);
    setWorklogResult(null);
    try {
      const res = await base44.functions.invoke("dailyWorkLog", {});
      setWorklogResult(res.data);
      await loadWorklogs();
    } catch (e) {
      setWorklogResult({ error: e.message });
    }
    setRunningWorklog(false);
  };

  const runSnapshot = async () => {
    setRunningSnapshot(true);
    setSnapshotResult(null);
    try {
      const res = await base44.functions.invoke("weeklySnapshot", {});
      setSnapshotResult(res.data);
      await loadSnapshots();
    } catch (e) {
      setSnapshotResult({ error: e.message });
    }
    setRunningSnapshot(false);
  };

  const runBackup = async () => {
    if (!confirm("Run a full database backup now? This may take a few minutes.")) return;
    setRunning(true);
    setError(null);
    setLastResult(null);
    setProgress({ chunk: 0, total: TOTAL_CHUNKS });

    try {
      // Fetch entities in chunks to avoid timeout
      const allEntities = {};
      const allSummary = {};
      const allErrors = [];

      for (let i = 0; i < TOTAL_CHUNKS; i++) {
        setProgress({ chunk: i + 1, total: TOTAL_CHUNKS });
        const res = await base44.functions.invoke("nightlyBackup", { chunk: i });
        const data = res.data;
        if (data?.entities) {
          Object.assign(allEntities, data.entities);
          Object.assign(allSummary, data.summary || {});
          if (data.errors?.length) allErrors.push(...data.errors);
        }
      }

      // Now upload the assembled backup via a final call (no chunk = upload mode)
      // We'll do this client-side: create the JSON blob and upload directly
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const backup = {
        created_at: new Date().toISOString(),
        version: '1.0',
        source: 'manual',
        entities: allEntities,
        summary: allSummary,
        errors: allErrors,
        total_records: Object.values(allSummary).reduce((a, b) => a + b, 0),
      };

      setProgress({ chunk: TOTAL_CHUNKS, total: TOTAL_CHUNKS, uploading: true });

      // Upload via UploadFile integration (public, but that's fine for admin downloads)
      const jsonBlob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const file = new File([jsonBlob], `backup-${timestamp}.json`, { type: "application/json" });
      const { file_url } = await base44.integrations.Core.UploadFile({ file });

      // Store metadata in AppSetting
      await base44.entities.AppSetting.create({
        key: `backup_${timestamp}`,
        value: file_url,
        category: "backup",
      });

      // Keep last 14
      const all = await base44.entities.AppSetting.filter({ category: "backup" });
      all.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
      for (const old of all.slice(14)) {
        await base44.entities.AppSetting.delete(old.id);
      }

      setLastResult({
        total_records: backup.total_records,
        errors: allErrors,
        file_url,
      });

      await loadBackups();
    } catch (e) {
      setError(e.message);
    }

    setRunning(false);
    setProgress(null);
  };

  const downloadBackup = (backup) => {
    // value is either a file_url (public) or file_uri (private)
    if (backup.value?.startsWith("http")) {
      window.open(backup.value, "_blank");
    } else {
      // legacy private file — use signed URL function
      setDownloadingId(backup.id);
      base44.functions.invoke("getBackupDownloadUrl", { file_uri: backup.value })
        .then(res => { if (res.data?.signed_url) window.open(res.data.signed_url, "_blank"); })
        .catch(e => alert("Failed: " + e.message))
        .finally(() => setDownloadingId(null));
    }
  };

  const parseBackupDate = (key) => {
    return key.replace("backup_", "").replace(/T(\d{2})-(\d{2})-(\d{2})$/, "T$1:$2:$3");
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <ServerBackupStatus />
      <div>
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2 mb-1">
          <Database className="h-5 w-5 text-primary" /> Database Backups
        </h2>
        <p className="text-sm text-muted-foreground">JSON exports of the main records, kept 14 days — handy for looking things up. The server backup above is the complete one for restoring.</p>
      </div>

      <div className="bg-card border border-border rounded-xl p-4 flex items-start gap-3">
        <Clock className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="text-sm font-medium text-foreground">Nightly Schedule</p>
          <p className="text-xs text-muted-foreground mt-0.5">Runs automatically every night at <strong>2:00 AM</strong>. Keeps the last 14 backups. Each backup exports all entities to a downloadable JSON file.</p>
        </div>
        <Button onClick={runBackup} disabled={running} size="sm" className="gap-2 flex-shrink-0">
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {running ? "Running..." : "Run Now"}
        </Button>
      </div>

      {running && progress && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 p-3 bg-blue-500/10 border border-blue-500/30 rounded-lg text-sm text-blue-600">
            <Loader2 className="h-4 w-4 animate-spin flex-shrink-0" />
            {progress.uploading
              ? "Uploading backup file…"
              : `Fetching entities… batch ${progress.chunk} of ${progress.total}`}
          </div>
          <div className="w-full bg-muted rounded-full h-2">
            <div
              className="bg-primary h-2 rounded-full transition-all duration-300"
              style={{ width: `${Math.round((progress.chunk / progress.total) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 flex-shrink-0" /> {error}
        </div>
      )}

      {lastResult && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <CheckCircle2 className="h-4 w-4 text-green-500" />
            <span className="text-sm font-semibold text-foreground">Backup Complete</span>
          </div>
          <p className="text-xs text-muted-foreground">{lastResult.total_records?.toLocaleString()} total records backed up.</p>
          {lastResult.errors?.length > 0 && (
            <p className="text-xs text-orange-500 mt-1">{lastResult.errors.length} entities skipped (may not exist).</p>
          )}
        </div>
      )}

      <div>
        <p className="text-sm font-semibold text-foreground mb-3">Stored Backups ({backups.length})</p>
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : backups.length === 0 ? (
          <div className="text-center py-8 border border-dashed border-border rounded-xl">
            <Database className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">No backups yet. Run one now or wait for tonight's schedule.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {backups.map((b, i) => (
              <div key={b.id} className="bg-card border border-border rounded-xl flex items-center gap-4 px-4 py-3">
                <FileJson className="h-5 w-5 text-primary flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    {i === 0 && <span className="text-xs bg-green-500/20 text-green-600 px-1.5 py-0.5 rounded mr-2 font-semibold">Latest</span>}
                    Backup {formatDate(parseBackupDate(b.key))}
                  </p>
                  <p className="text-xs text-muted-foreground font-mono truncate">{b.key}</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => downloadBackup(b)}
                  disabled={downloadingId === b.id}
                  className="gap-1.5 flex-shrink-0"
                >
                  {downloadingId === b.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  Download
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
      {/* Weekly Snapshots Section */}
      <div className="border-t border-border pt-5 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2 mb-1">
            <FileSpreadsheet className="h-5 w-5 text-purple-600" /> Weekly Ticket Snapshots
          </h2>
          <p className="text-sm text-muted-foreground">Every <strong>Monday at 7:00 AM</strong> a snapshot of all open tickets is taken. Daily work logs then show exactly what changed during the week. Reports are plain-text — readable in any browser or text editor offline.</p>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 flex items-start gap-3">
          <Clock className="h-5 w-5 text-purple-600 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">Monday Morning Baseline</p>
            <p className="text-xs text-muted-foreground mt-0.5">Captures all open tickets by tech, status and type. Each daily log this week will show new, resolved and status-changed tickets versus this baseline.</p>
          </div>
          <Button onClick={runSnapshot} disabled={runningSnapshot} size="sm" variant="outline" className="gap-2 flex-shrink-0 border-purple-600 text-purple-700 hover:bg-purple-50">
            {runningSnapshot ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {runningSnapshot ? "Taking Snapshot..." : "Run Now"}
          </Button>
        </div>

        {snapshotResult && !snapshotResult.error && (
          <div className="bg-purple-500/10 border border-purple-500/30 rounded-xl p-4 space-y-1">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-purple-500" />
              <span className="text-sm font-semibold text-foreground">Snapshot Taken</span>
            </div>
            <p className="text-xs text-muted-foreground">{snapshotResult.open_tickets} open tickets captured.</p>
            {snapshotResult.file_url && (
              <a href={snapshotResult.file_url} target="_blank" rel="noreferrer" className="text-xs text-primary underline">Download Plain-Text Report</a>
            )}
          </div>
        )}
        {snapshotResult?.error && (
          <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-sm text-destructive">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" /> {snapshotResult.error}
          </div>
        )}

        <div>
          <p className="text-sm font-semibold text-foreground mb-3">Stored Snapshots ({snapshots.length})</p>
          {snapshotsLoading ? (
            <div className="flex items-center justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : snapshots.length === 0 ? (
            <div className="text-center py-8 border border-dashed border-border rounded-xl">
              <FileSpreadsheet className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">No snapshots yet. Run one now or wait until Monday at 7am.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {snapshots.map((s, i) => {
                let data = null;
                try { data = JSON.parse(s.value); } catch {}
                return (
                  <div key={s.id} className="bg-card border border-border rounded-xl flex items-center gap-4 px-4 py-3">
                    <FileSpreadsheet className="h-5 w-5 text-purple-600 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {i === 0 && <span className="text-xs bg-purple-500/20 text-purple-600 px-1.5 py-0.5 rounded mr-2 font-semibold">Current</span>}
                        Snapshot — {data?.date || s.key.replace('snapshot_', '')}
                      </p>
                      {data?.open_count != null && (
                        <p className="text-xs text-muted-foreground">{data.open_count} open tickets</p>
                      )}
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

      {/* CSV Recovery Section */}
      <div className="border-t border-border pt-5">
        <BackupRecovery />
      </div>

      {/* Work Logs Section */}
      <div className="border-t border-border pt-5 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2 mb-1">
            <FileSpreadsheet className="h-5 w-5 text-green-600" /> Daily Work Logs
          </h2>
          <p className="text-sm text-muted-foreground">CSV spreadsheet of each day's tickets, invoices and payments. Generated at <strong>5:30 PM</strong> Mon–Fri and emailed to admins. Stored for 30 days.</p>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 flex items-start gap-3">
          <Clock className="h-5 w-5 text-green-600 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">Weekday Schedule</p>
            <p className="text-xs text-muted-foreground mt-0.5">Runs automatically Monday–Friday at <strong>5:30 PM</strong>. Emailed to all admin users with a download link.</p>
          </div>
          <Button onClick={runWorklog} disabled={runningWorklog} size="sm" variant="outline" className="gap-2 flex-shrink-0 border-green-600 text-green-700 hover:bg-green-50">
            {runningWorklog ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {runningWorklog ? "Generating..." : "Run Now"}
          </Button>
        </div>

        {worklogResult && !worklogResult.error && (
          <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-4 space-y-1">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span className="text-sm font-semibold text-foreground">Work Log Generated</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Tickets: {worklogResult.summary?.tickets_created} new, {worklogResult.summary?.tickets_updated} updated &nbsp;·&nbsp;
              Invoices: {worklogResult.summary?.invoices} &nbsp;·&nbsp;
              Payments: {worklogResult.summary?.payments} &nbsp;·&nbsp;
              Revenue: {worklogResult.summary?.revenue}
            </p>
            {worklogResult.csv_url && (
              <a href={worklogResult.csv_url} target="_blank" rel="noreferrer" className="text-xs text-primary underline">Download CSV</a>
            )}
          </div>
        )}
        {worklogResult?.error && (
          <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-sm text-destructive">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" /> {worklogResult.error}
          </div>
        )}

        <div>
          <p className="text-sm font-semibold text-foreground mb-3">Stored Work Logs ({worklogs.length})</p>
          {worklogsLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : worklogs.length === 0 ? (
            <div className="text-center py-8 border border-dashed border-border rounded-xl">
              <FileSpreadsheet className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">No work logs yet. Run one now or wait for today at 5:30 PM.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {worklogs.map((w, i) => {
                let summary = null;
                let csvUrl = null;
                try { const parsed = JSON.parse(w.value); summary = parsed.summary; csvUrl = parsed.url; } catch {}
                return (
                  <div key={w.id} className="bg-card border border-border rounded-xl flex items-center gap-4 px-4 py-3">
                    <FileSpreadsheet className="h-5 w-5 text-green-600 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {i === 0 && <span className="text-xs bg-green-500/20 text-green-600 px-1.5 py-0.5 rounded mr-2 font-semibold">Latest</span>}
                        Work Log — {w.key.replace("worklog_", "")}
                      </p>
                      {summary && (
                        <p className="text-xs text-muted-foreground">
                          {summary.tickets_created} tickets · {summary.invoices} invoices · {summary.payments} payments · £{summary.revenue}
                        </p>
                      )}
                    </div>
                    {csvUrl && (
                      <Button size="sm" variant="outline" onClick={() => window.open(csvUrl, "_blank")} className="gap-1.5 flex-shrink-0">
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
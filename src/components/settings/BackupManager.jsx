import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Database, Download, Play, Loader2, CheckCircle2, AlertTriangle, Clock, FileJson } from "lucide-react";

function formatBytes(bytes) {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function BackupManager() {
  const [backups, setBackups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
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

  useEffect(() => { loadBackups(); }, []);

  const runBackup = async () => {
    if (!confirm("Run a full database backup now? This may take 1–2 minutes.")) return;
    setRunning(true);
    setError(null);
    setLastResult(null);
    try {
      const res = await base44.functions.invoke("nightlyBackup", {});
      if (res.data?.success) {
        setLastResult(res.data);
        await loadBackups();
      } else {
        setError(res.data?.error || "Backup failed");
      }
    } catch (e) {
      setError(e.message);
    }
    setRunning(false);
  };

  const downloadBackup = async (backup) => {
    setDownloadingId(backup.id);
    try {
      const res = await base44.functions.invoke("getBackupDownloadUrl", { file_uri: backup.value });
      if (res.data?.signed_url) {
        window.open(res.data.signed_url, "_blank");
      }
    } catch (e) {
      alert("Failed to get download link: " + e.message);
    }
    setDownloadingId(null);
  };

  // Parse timestamp from key like "backup_2024-01-15T22-00-00"
  const parseBackupDate = (key) => {
    const ts = key.replace("backup_", "").replace(/T(\d{2})-(\d{2})-(\d{2})$/, "T$1:$2:$3");
    return ts;
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2 mb-1">
          <Database className="h-5 w-5 text-primary" /> Database Backups
        </h2>
        <p className="text-sm text-muted-foreground">Full nightly backups of all data. Stored for 14 days. Run manually anytime.</p>
      </div>

      {/* Schedule info */}
      <div className="bg-card border border-border rounded-xl p-4 flex items-start gap-3">
        <Clock className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="text-sm font-medium text-foreground">Nightly Schedule</p>
          <p className="text-xs text-muted-foreground mt-0.5">Runs automatically every night at <span className="font-semibold text-foreground">2:00 AM</span>. Keeps the last 14 backups. Each backup exports all entities to a JSON file stored privately.</p>
        </div>
        <Button onClick={runBackup} disabled={running} size="sm" className="gap-2 flex-shrink-0">
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {running ? "Running..." : "Run Now"}
        </Button>
      </div>

      {running && (
        <div className="flex items-center gap-2 p-3 bg-blue-500/10 border border-blue-500/30 rounded-lg text-sm text-blue-600">
          <Loader2 className="h-4 w-4 animate-spin flex-shrink-0" />
          Backing up all entities… this may take 1–2 minutes.
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 flex-shrink-0" /> {error}
        </div>
      )}

      {lastResult && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <CheckCircle2 className="h-4 w-4 text-green-500" />
            <span className="text-sm font-semibold text-foreground">Backup Complete</span>
          </div>
          <p className="text-xs text-muted-foreground">{lastResult.total_records?.toLocaleString()} total records backed up.</p>
          {lastResult.errors?.length > 0 && (
            <p className="text-xs text-orange-500 mt-1">{lastResult.errors.length} entities had errors (may not exist in this app).</p>
          )}
        </div>
      )}

      {/* Backup list */}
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
    </div>
  );
}
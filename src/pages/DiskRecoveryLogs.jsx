// Disk Recovery USB logs: "Getting logs into the PSA ticket".
// The Send-DiskRecoveryLogs.ps1 script sends each session from the recovery stick to function
// diskRecoveryLogs, which adds a note to the ticket named in the file. Sessions it can't place
// (NOTICKET, name and summary disagree, no summary, unknown ticket) wait here to be matched by hand.
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { openLogViewer } from "@/lib/logViewer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, RefreshCw, HardDriveDownload, FileText, Download, Check, X, Undo2, Ticket, AlertTriangle, ChevronDown, ChevronRight } from "lucide-react";

const fmt = (iso) => iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
const errText = (e) => e?.response?.data?.error || e?.data?.error || e?.message || "Something went wrong";

const SESSION = {
  fixed: { label: "Fixed", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40" },
  "partly-fixed": { label: "Partly fixed", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40" },
  escalated: { label: "Escalated", tone: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40" },
  aborted: { label: "Aborted", tone: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/40" },
  "in-progress": { label: "Did not finish", tone: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/40" },
};

async function call(action, extra = {}) {
  const r = await base44.functions.invoke("diskRecoveryLogs", { action, ...extra });
  if (r?.data?.error) throw new Error(r.data.error);
  return r.data;
}

function SessionBadge({ status }) {
  const s = SESSION[status];
  if (!s) return null;
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${s.tone}`}>{s.label}</span>;
}

function openFile(log, which) {
  const uri = which === "summary" ? log.summary_file_uri : log.log_file_uri;
  if (!uri) return alert("File not found");
  openLogViewer({ file_uri: uri, name: which === "summary" ? `${log.base_name}.json` : (log.log_file_name || `${log.base_name}.md`) });
}

function LogDetails({ log }) {
  const s = log.summary || {};
  return (
    <div className="space-y-1 text-sm">
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {log.pc_name && <span>PC: <span className="text-foreground">{log.pc_name}</span></span>}
        {log.serial && <span>Serial: <span className="text-foreground">{log.serial}</span></span>}
        {log.technician && <span>Technician: <span className="text-foreground">{log.technician}</span></span>}
        {log.started && <span>{fmt(log.started)}</span>}
        {log.windows && <span>{log.windows}</span>}
      </div>
      {s.summary && <p className="text-sm">{s.summary}</p>}
    </div>
  );
}

function MatchRow({ log, highlight, onDone }) {
  const [ticket, setTicket] = useState(log.ref_in_summary && log.ref_in_summary !== "NOTICKET" ? log.ref_in_summary : (log.ref_from_name && log.ref_from_name !== "NOTICKET" ? log.ref_from_name : ""));
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const run = async (action, extra) => {
    setBusy(action); setError("");
    try { await call(action, { id: log.id, ...extra }); onDone(); }
    catch (e) { setError(errText(e)); }
    finally { setBusy(""); }
  };

  return (
    <div className={`rounded-lg border p-3 space-y-2 bg-card ${highlight ? "ring-2 ring-blue-500" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-medium break-all">{log.base_name}</span>
        <SessionBadge status={log.session_status} />
        <span className="text-xs text-muted-foreground">received {fmt(log.created_date)}{log.source_computer ? ` from ${log.source_computer}` : ""}</span>
      </div>
      <div className="flex items-start gap-1.5 text-sm text-amber-700 dark:text-amber-300">
        <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
        <span>Not added to a ticket because {log.reason || "it needs checking"}.</span>
      </div>
      <LogDetails log={log} />
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => openFile(log, "log")}>
          <FileText className="h-3.5 w-3.5" /> Full log
        </Button>
        {log.summary_file_uri && (
          <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => openFile(log, "summary")}>
            <FileText className="h-3.5 w-3.5" /> Summary
          </Button>
        )}
        <div className="flex items-center gap-1.5 ml-auto">
          <Input value={ticket} onChange={(e) => setTicket(e.target.value)} placeholder="Ticket #" className="h-8 w-28 text-sm"
            onKeyDown={(e) => { if (e.key === "Enter" && ticket.trim()) run("match", { ticket_number: ticket.trim() }); }} />
          <Button size="sm" className="gap-1.5 text-xs" disabled={!ticket.trim() || !!busy} onClick={() => run("match", { ticket_number: ticket.trim() })}>
            {busy === "match" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Add to ticket
          </Button>
          <Button size="sm" variant="ghost" className="gap-1.5 text-xs" disabled={!!busy} onClick={() => run("dismiss")} title="Not needed on any ticket">
            {busy === "dismiss" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />} Dismiss
          </Button>
        </div>
      </div>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}

function SetupPanel({ isAdmin, tokenConfigured }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const download = async () => {
    setBusy(true); setError("");
    try {
      const { filename, content } = await call("script");
      const blob = new Blob([content.replace(/\r?\n/g, "\r\n")], { type: "text/plain" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = filename; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) { setError(errText(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="rounded-lg border bg-card">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center gap-2 p-3 text-left">
        {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        <span className="font-medium text-sm">Getting logs into the PSA ticket</span>
        <span className="text-xs text-muted-foreground">how it works and setting up a PC</span>
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3 text-sm">
          <ol className="list-decimal pl-5 space-y-1.5">
            <li>Each Disk Recovery session writes two files on the stick: <code className="text-xs">&lt;Ticket Ref&gt;_&lt;date&gt;_&lt;time&gt;_&lt;serial&gt;.json</code> (summary) and the matching <code className="text-xs">.md</code> (full log).</li>
            <li>When the stick is plugged into a set-up PC, the script reads every summary in <code className="text-xs">DiskRecovery\Logs</code> (and the <code className="text-xs">Outbox</code> folders). The Ticket Ref is everything before the first <code className="text-xs">_</code> in the file name.</li>
            <li>The PSA adds a private note with status <strong>DiskRecovery</strong> to that ticket's Communications &amp; Notes, with the full log attached.</li>
            <li>Sent files move to a <code className="text-xs">Sent</code> folder beside them. Anything that fails stays put and is retried next time (when the stick is plugged in, at logon and every 30 minutes).</li>
            <li>Sessions marked <code className="text-xs">NOTICKET</code>, where the file name and the summary give different refs, with no summary, or naming a ticket that doesn't exist, are listed on this page to match by hand.</li>
            <li>Or do it from the ticket: in Communications &amp; Notes choose the <strong>DiskRecovery</strong> stage on a Public or Private note and click <strong>Upload logfile</strong>. It finds that ticket's session on the stick plugged into your PC (Chrome or Edge remember the stick's folder after the first time) and only asks you to pick a file when there isn't one. A public note shows the customer the plain-English summary; the log file stays staff-only.</li>
            <li>A session still marked <em>in-progress</em> is left on the stick, unless nothing has changed for 6 hours; then it's sent with a note that it didn't finish.</li>
          </ol>
          <div className="rounded-md bg-muted/50 p-3 space-y-2">
            <p className="font-medium">Set up a PC (once)</p>
            {!tokenConfigured && <p className="text-xs text-red-500">DISKRECOVERY_INGEST_TOKEN isn't set on the server yet.</p>}
            {isAdmin ? (
              <Button size="sm" className="gap-1.5 text-xs" onClick={download} disabled={busy || !tokenConfigured}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Download Send-DiskRecoveryLogs.ps1
              </Button>
            ) : <p className="text-xs text-muted-foreground">An admin can download the script here (it contains the upload token).</p>}
            {error && <p className="text-xs text-red-500">{error}</p>}
            <p className="text-xs text-muted-foreground">Then, signed in as the person who uses that PC, open PowerShell as administrator in the download folder and run:</p>
            <pre className="text-xs bg-background border rounded p-2 overflow-x-auto">powershell -ExecutionPolicy Bypass -File .\Send-DiskRecoveryLogs.ps1 -Install</pre>
            <p className="text-xs text-muted-foreground">It installs to C:\ProgramData\Netevo\DiskRecoveryUpload and logs to upload.log there. Run it with <code>-Uninstall</code> to remove it.</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DiskRecoveryLogs() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [logs, setLogs] = useState([]);
  const [tokenConfigured, setTokenConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showDismissed, setShowDismissed] = useState(false);
  const highlight = params.get("log");

  const load = () => call("list")
    .then((d) => { setLogs(d.logs || []); setTokenConfigured(!!d.token_configured); setError(""); })
    .catch((e) => setError(errText(e)))
    .finally(() => setLoading(false));

  useEffect(() => {
    load();
    const unsub = base44.entities.DiskRecoveryLog.subscribe(() => load());
    return () => { try { unsub?.(); } catch {} };
  }, []);

  const { waiting, posted, dismissed } = useMemo(() => ({
    waiting: logs.filter((l) => l.state === "needs_matching"),
    posted: logs.filter((l) => l.state === "posted").sort((a, b) => String(b.posted_at || b.created_date).localeCompare(String(a.posted_at || a.created_date))),
    dismissed: logs.filter((l) => l.state === "dismissed"),
  }), [logs]);

  const restore = (id) => call("restore", { id }).then(load).catch((e) => alert(errText(e)));

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-5xl">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><HardDriveDownload className="h-6 w-6" /> Disk Recovery Logs</h1>
          <p className="text-sm text-muted-foreground">Session logs from the Disk Recovery USB stick, added to the ticket named in each file.</p>
        </div>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { setLoading(true); load(); }}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      <SetupPanel isAdmin={user?.role === "admin"} tokenConfigured={tokenConfigured} />
      {error && <p className="text-sm text-red-500">{error}</p>}

      <section className="space-y-2">
        <h2 className="font-semibold">To match by hand {waiting.length > 0 && <span className="ml-1 text-xs rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 px-2 py-0.5">{waiting.length}</span>}</h2>
        {loading && logs.length === 0 ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          : waiting.length === 0 ? <p className="text-sm text-muted-foreground">Nothing waiting. Every log sent in so far is on a ticket.</p>
          : waiting.map((l) => <MatchRow key={l.id} log={l} highlight={highlight === l.id} onDone={load} />)}
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Added to tickets</h2>
        {posted.length === 0 ? <p className="text-sm text-muted-foreground">None yet.</p> : (
          <div className="rounded-lg border divide-y bg-card">
            {posted.slice(0, 100).map((l) => (
              <div key={l.id} className="p-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <Link to={`/tickets/${l.ticket_id}`} className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline">
                  <Ticket className="h-3.5 w-3.5" /> #{l.ticket_number}
                </Link>
                <span className="font-mono text-xs break-all">{l.base_name}</span>
                <SessionBadge status={l.session_status} />
                {l.pc_name && <span className="text-xs text-muted-foreground">{l.pc_name}</span>}
                <span className="text-xs text-muted-foreground ml-auto">{fmt(l.posted_at || l.created_date)}{l.matched_by ? ` · matched by ${l.matched_by}` : ""}</span>
                <button type="button" onClick={() => openFile(l, "log")} className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1"><FileText className="h-3 w-3" /> Log</button>
              </div>
            ))}
          </div>
        )}
      </section>

      {dismissed.length > 0 && (
        <section className="space-y-2">
          <button type="button" onClick={() => setShowDismissed(!showDismissed)} className="font-semibold text-sm flex items-center gap-1 text-muted-foreground">
            {showDismissed ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />} Dismissed ({dismissed.length})
          </button>
          {showDismissed && (
            <div className="rounded-lg border divide-y bg-card">
              {dismissed.map((l) => (
                <div key={l.id} className="p-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="font-mono text-xs break-all">{l.base_name}</span>
                  <span className="text-xs text-muted-foreground">{l.reason}</span>
                  <button type="button" onClick={() => openFile(l, "log")} className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1 ml-auto"><FileText className="h-3 w-3" /> Log</button>
                  <button type="button" onClick={() => restore(l.id)} className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1"><Undo2 className="h-3 w-3" /> Back to matching</button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

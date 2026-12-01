// "Upload logfile" in the ticket composer (shown when the stage is DiskRecovery on a Public or
// Private note). It finds this ticket's Disk Recovery sessions on the USB stick by itself (the
// stick's folder is chosen once and remembered) and only shows a file picker when none match.
// The files are uploaded straight away; the composer attaches them when the note is saved.
import { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { HardDriveUpload, Loader2, FileText, X, FolderOpen, AlertTriangle } from "lucide-react";
import {
  supportsFolderAccess, getSavedFolder, chooseFolder, ensurePermission, scanFolder, groupSessions,
  sessionsForTicket, refFromName, fileOf, sessionNoteText,
} from "@/lib/diskRecoveryLocal";
import { openLogViewer } from "@/lib/logViewer";

const errText = (e) => e?.response?.data?.error || e?.message || String(e);

async function readSummary(entry) {
  if (!entry) return { summary: null };
  const f = await fileOf(entry);
  try {
    const obj = JSON.parse((await f.text()).replace(/^﻿/, ""));
    return obj && typeof obj === "object" && !Array.isArray(obj) ? { summary: obj, file: f } : { summary: null, file: f, bad: true };
  } catch { return { summary: null, file: f, bad: true }; }
}

export default function DiskRecoveryLogButton({ ticket, isPublic, sessions, onSessionsChange, content, onContentChange }) {
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState(null); // { tone, text, actions: [] }
  const fileInputRef = useRef(null);
  const scanned = useRef([]);     // files found on the stick this time (to pair a picked .md with its .json)
  const lastAuto = useRef("");    // the note text we filled in, so we can refresh it but never overwrite typing
  const ticketRef = String(ticket?.ticket_number || "").toUpperCase();

  // Put the session summary in the note, below anything already typed (or a stage template), and keep
  // it in step with the sessions and Public/Private. Text the user typed is never replaced.
  useEffect(() => {
    const auto = sessions.map((s) => sessionNoteText(s, isPublic)).join("\n\n");
    const prev = lastAuto.current;
    let next;
    if (prev && content.includes(prev)) next = content.replace(prev, auto).trimEnd();
    else if (!auto) next = content;
    else next = content.trim() ? `${content.trimEnd()}\n\n${auto}` : auto;
    if (next !== content) onContentChange(next);
    lastAuto.current = auto;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions, isPublic]);

  /** Upload one session's files and add it to the note. */
  const addSessions = async (found, { picked = false } = {}) => {
    const have = new Set(sessions.map((s) => s.base_name));
    const fresh = found.filter((s) => !have.has(s.base));
    if (!fresh.length) return 0;
    // Skip what the PSA already has on a ticket.
    const { data } = await base44.functions.invoke("diskRecoveryLogs", { action: "check", base_names: fresh.map((s) => s.base) });
    const known = data?.known || {};
    const already = fresh.filter((s) => known[s.base]?.state === "posted");
    const todo = fresh.filter((s) => known[s.base]?.state !== "posted");
    const added = [];
    for (const s of todo) {
      if (!s.log) continue;
      const logFile = await fileOf(s.log);
      const { summary, file: summaryFile, bad } = await readSummary(s.summary);
      const [logUp, sumUp] = await Promise.all([
        base44.integrations.Core.UploadPrivateFile({ file: new File([logFile], s.log.name || logFile.name, { type: "text/markdown" }) }),
        summaryFile ? base44.integrations.Core.UploadPrivateFile({ file: new File([summaryFile], s.summary.name || summaryFile.name, { type: "application/json" }) }) : null,
      ]);
      const warnings = [];
      const nameRef = refFromName(s.base);
      const sumRef = summary ? String(summary.ticket_ref || "").replace(/^#/, "").trim().toUpperCase() : "";
      if (nameRef !== ticketRef) warnings.push(nameRef ? `file name says ${nameRef}` : "no Ticket Ref in the file name");
      if (sumRef && sumRef !== ticketRef && sumRef !== nameRef) warnings.push(`summary says ${sumRef}`);
      if (!s.summary) warnings.push("no summary file");
      if (bad) warnings.push("summary isn't valid JSON");
      if (String(summary?.status || "").toLowerCase() === "in-progress") warnings.push("session didn't finish");
      added.push({
        base_name: s.base, summary,
        log_file_uri: logUp.file_uri, log_file_name: s.log.name || logFile.name, log_size: logFile.size,
        summary_file_uri: sumUp?.file_uri || null,
        entries: [s.log, s.summary].filter((e) => e?.handle), // for moving to Sent afterwards
        warnings, picked,
      });
    }
    if (added.length) onSessionsChange([...sessions, ...added]);
    if (already.length) {
      setMessage({ tone: "info", text: `Already on a ticket: ${already.map((s) => `${s.base} (#${known[s.base].ticket_number})`).join(", ")}` });
    }
    return added.length;
  };

  /** Picked files (fallback): group, and find a picked .md's summary among the files on the stick. */
  const usePicked = async (files) => {
    const entries = files.map((f) => ({ name: f.name, base: f.name.replace(/\.(json|md)$/i, ""), ext: f.name.split(".").pop().toLowerCase(), file: f.file || f, handle: f.handle }))
      .filter((e) => e.ext === "md" || e.ext === "json");
    const groups = groupSessions(entries);
    for (const g of groups) {
      const onStick = scanned.current.filter((x) => x.base === g.base);
      // Prefer the stick's own entries (they can be moved to Sent afterwards).
      for (const x of onStick) {
        if (x.ext === "md" && (!g.log || (g.log.handle && await x.handle.isSameEntry(g.log.handle)))) g.log = x;
        if (x.ext === "json" && (!g.summary || (g.summary.handle && await x.handle.isSameEntry(g.summary.handle)))) g.summary = x;
      }
    }
    const noLog = groups.filter((g) => !g.log);
    const n = await addSessions(groups.filter((g) => g.log), { picked: true });
    if (noLog.length) setMessage({ tone: "warn", text: `Pick the .md log too (only the summary was chosen for ${noLog.map((g) => g.base).join(", ")}).` });
    else if (!n && !message) setMessage({ tone: "info", text: "Nothing new to add." });
  };

  const openPicker = async (startIn) => {
    if ("showOpenFilePicker" in window) {
      try {
        const handles = await window.showOpenFilePicker({
          multiple: true, id: "disk-recovery-logs", ...(startIn ? { startIn } : {}),
          types: [{ description: "Disk Recovery logs", accept: { "text/plain": [".md", ".json"] } }],
        });
        const files = await Promise.all(handles.map(async (h) => ({ name: h.name, file: await h.getFile(), handle: h })));
        return await usePicked(files);
      } catch (e) {
        if (e?.name === "AbortError") return;
        if (e?.name !== "SecurityError") throw e;
        // The browser wants a fresh click before opening another window: offer a button.
        setMessage((m) => ({ ...(m || { tone: "warn", text: "" }), actions: [...(m?.actions || []).filter((a) => a.key !== "file"), { key: "file", label: "Choose log file…", run: () => openPicker(startIn) }] }));
        return;
      }
    }
    fileInputRef.current?.click();
  };

  const run = async (opts = {}) => {
    setMessage(null);
    if (!supportsFolderAccess()) { fileInputRef.current?.click(); return; } // Firefox/Safari
    setBusy("find");
    let dir = null;
    try {
      dir = opts.chooseAgain ? null : await getSavedFolder();
      if (dir && !(await ensurePermission(dir))) dir = null;
      if (!dir) dir = await chooseFolder();
      let files;
      try { files = await scanFolder(dir); }
      catch (e) {
        if (e?.code !== "missing") throw e;
        setMessage({
          tone: "error",
          text: "Can't find the Disk Recovery logs folder. Is the USB stick plugged in? If it now has a different drive letter, choose the folder again.",
          actions: [
            { key: "again", label: "Choose folder…", run: () => run({ chooseAgain: true }) },
            { key: "file", label: "Choose log file…", run: () => openPicker() },
          ],
        });
        return;
      }
      scanned.current = files;
      const mine = sessionsForTicket(groupSessions(files), ticketRef);
      const n = mine.length ? await addSessions(mine) : 0;
      if (!n) {
        setMessage((m) => m || { tone: "warn", text: `No new log for ticket ${ticketRef} on the stick (looking for files named ${ticketRef}_….md). Choose the file instead.` });
        await openPicker(dir);
      }
    } catch (e) {
      if (e?.name === "AbortError") return; // closed the folder/file window
      setMessage({ tone: "error", text: errText(e) });
    } finally { setBusy(""); }
  };

  const remove = (base) => onSessionsChange(sessions.filter((s) => s.base_name !== base));

  const tone = { error: "text-red-600 dark:text-red-400", warn: "text-amber-700 dark:text-amber-300", info: "text-muted-foreground" };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <input ref={fileInputRef} type="file" accept=".md,.json" multiple className="hidden"
          onChange={async (e) => {
            const files = [...(e.target.files || [])]; e.target.value = "";
            if (!files.length) return;
            setBusy("find");
            try { await usePicked(files); } catch (err) { setMessage({ tone: "error", text: errText(err) }); } finally { setBusy(""); }
          }} />
        <Button type="button" size="sm" variant="outline" onClick={() => run()} disabled={!!busy}
          className="gap-1.5 text-xs h-7 border-teal-500/50 text-teal-700 dark:text-teal-300"
          title={`Find ticket ${ticketRef}'s Disk Recovery log on the USB stick`}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <HardDriveUpload className="h-3.5 w-3.5" />} Upload logfile
        </Button>
        {sessions.map((s) => (
          <span key={s.base_name} className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/50 px-2 py-0.5 text-xs">
            <FileText className="h-3.5 w-3.5 text-muted-foreground" />
            <button type="button" onClick={() => openLogViewer({ file_uri: s.log_file_uri, name: s.log_file_name })}
              className="font-medium text-blue-600 dark:text-blue-400 hover:underline" title="Read the log (opens a new tab)">
              {s.log_file_name}
            </button>
            {s.summary_file_uri && (
              <button type="button" onClick={() => openLogViewer({ file_uri: s.summary_file_uri, name: `${s.base_name}.json` })}
                className="text-muted-foreground hover:underline" title="Read the summary">+ summary</button>
            )}
            {s.warnings.length > 0 && (
              <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-300" title={s.warnings.join("; ")}>
                <AlertTriangle className="h-3 w-3" /> {s.warnings.join("; ")}
              </span>
            )}
            <button type="button" onClick={() => remove(s.base_name)} className="text-muted-foreground hover:text-red-500" title="Don't attach">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
      {message && (
        <div className={`flex flex-wrap items-center gap-2 text-xs ${tone[message.tone] || ""}`}>
          {message.text && <span>{message.text}</span>}
          {(message.actions || []).map((a) => (
            <Button key={a.key} type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs gap-1"
              onClick={async () => { setBusy("find"); try { await a.run(); } catch (e) { if (e?.name !== "AbortError") setMessage({ tone: "error", text: errText(e) }); } finally { setBusy(""); } }}>
              <FolderOpen className="h-3 w-3" /> {a.label}
            </Button>
          ))}
        </div>
      )}
      {sessions.length > 0 && isPublic && (
        <p className="text-[11px] text-muted-foreground">The customer sees the text above; the log file itself stays staff-only.</p>
      )}
    </div>
  );
}

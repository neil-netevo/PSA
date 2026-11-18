import { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckCircle2, Loader2, PhoneCall, Undo2, PlayCircle, RefreshCw, Upload, Voicemail as VoicemailIcon } from "lucide-react";
import { startCall } from "@/lib/clickToCall";

// Voicemails added by hand: an "Add voicemail" button + dialog for clients and tickets, and a
// player that fetches a short-lived link to the private audio when pressed.

const errMsg = (e) => e?.response?.data?.error || e?.message || "Something went wrong";
const localNow = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

export function AddVoicemailButton({ clientId, client, ticketId, onAdded, className = "" }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [caller, setCaller] = useState("");
  const [receivedAt, setReceivedAt] = useState(localNow());
  const [note, setNote] = useState("");
  const [ticketChoice, setTicketChoice] = useState("");
  const [openTickets, setOpenTickets] = useState([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setFile(null); setNote(""); setError(""); setResult(null); setReceivedAt(localNow()); setTicketChoice("");
    setCaller(client?.mobile || client?.phone || "");
    // On a client, offer their open tickets so the voicemail can go on one too.
    if (!ticketId && clientId) {
      base44.entities.Ticket.filter({ client_id: clientId }, "-created_date", 50)
        .then((ts) => setOpenTickets(ts.filter((t) => !["Closed", "Resolved", "Cancelled", "Collected", "Invoiced"].includes(t.status))))
        .catch(() => setOpenTickets([]));
    }
  }, [open]);

  const save = async () => {
    if (!file) { setError("Choose the voicemail audio file."); return; }
    setError("");
    try {
      setBusy("Uploading…");
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      setBusy("Transcribing…");
      const r = await base44.functions.invoke("voicemail", {
        action: "add", client_id: clientId || undefined, ticket_id: ticketId || ticketChoice || undefined,
        file_uri, file_name: file.name, caller, note,
        received_at: receivedAt ? new Date(receivedAt).toISOString() : undefined,
      });
      if (!r.data?.success) throw new Error(r.data?.error || "Could not add the voicemail");
      onAdded?.();
      if (r.data.transcript_status === "done") { setOpen(false); return; }
      setResult(r.data);   // saved, but say why there's no transcript
    } catch (e) { setError(errMsg(e)); }
    finally { setBusy(""); }
  };

  return (
    <>
      <Button type="button" size="sm" variant="outline" className={`gap-1 ${className}`} onClick={() => setOpen(true)}>
        <VoicemailIcon className="h-3.5 w-3.5" /> Add voicemail
      </Button>
      <Dialog open={open} onOpenChange={(v) => !busy && setOpen(v)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add a voicemail</DialogTitle>
            <DialogDescription>Upload the recording. It's kept private, logged to the client{ticketId ? " and this ticket" : ""}, and transcribed.</DialogDescription>
          </DialogHeader>
          {result ? (
            <div className="space-y-3">
              <p className="text-sm text-foreground">Voicemail saved, but it hasn't been transcribed:</p>
              <p className="text-sm text-amber-700 dark:text-amber-300">{result.transcript_error || "Transcription failed."}</p>
              <p className="text-xs text-muted-foreground">You can still play it, and press Transcribe on it later.</p>
              <div className="flex justify-end"><Button onClick={() => setOpen(false)}>Close</Button></div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <input ref={fileRef} type="file" accept="audio/*,.amr,.m4a,.mp3,.wav,.ogg,.opus" className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] || null)} />
                <Button type="button" variant="outline" className="w-full gap-2 justify-start" onClick={() => fileRef.current?.click()}>
                  <Upload className="h-4 w-4" /> <span className="truncate">{file ? file.name : "Choose audio file…"}</span>
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-muted-foreground space-y-1">Caller number
                  <Input value={caller} onChange={(e) => setCaller(e.target.value)} placeholder="07…" />
                </label>
                <label className="text-xs text-muted-foreground space-y-1">Received
                  <Input type="datetime-local" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
                </label>
              </div>
              {!ticketId && openTickets.length > 0 && (
                <label className="text-xs text-muted-foreground space-y-1 block">Also add to ticket
                  <select value={ticketChoice} onChange={(e) => setTicketChoice(e.target.value)} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground">
                    <option value="">No ticket – client log only</option>
                    {openTickets.map((t) => <option key={t.id} value={t.id}>#{t.ticket_number} {t.title}</option>)}
                  </select>
                </label>
              )}
              <label className="text-xs text-muted-foreground space-y-1 block">Note (optional)
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Wants a call back after 3pm" />
              </label>
              {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setOpen(false)} disabled={!!busy}>Cancel</Button>
                <Button onClick={save} disabled={!!busy || !file}>
                  {busy ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" />{busy}</> : "Add voicemail"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

// "Listen" for network voicemail alerts: rings the short code from the alert ("call 22203")
// on the business mobile. Renders nothing when the text has no such code.
export const listenCode = (text) => String(text || "").match(/\bcall\s+(\d{3,6})\b/i)?.[1] || null;

// Once the message has been heard and deleted on the phone, "Mark cleared" hides Listen (on the
// comms entry and its ticket note together); Undo brings it back.
export function VoicemailListenButton({ text, logId, noteId, clearedAt, clearedBy, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const code = listenCode(text);
  if (!code) return null;

  const setCleared = async (undo) => {
    setBusy(true); setError("");
    try {
      const r = await base44.functions.invoke("voicemail", { action: "clear", log_id: logId, note_id: noteId, undo });
      if (!r.data?.success) throw new Error(r.data?.error || "Couldn't update the voicemail");
      onChange?.({ voicemail_cleared_at: r.data.voicemail_cleared_at, voicemail_cleared_by: r.data.voicemail_cleared_by });
    } catch (e) { setError(errMsg(e)); }
    finally { setBusy(false); }
  };

  if (clearedAt) {
    return (
      <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
          Cleared{clearedBy ? ` by ${clearedBy}` : ""}, {new Date(clearedAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
        <button type="button" onClick={() => setCleared(true)} disabled={busy} className="inline-flex items-center gap-1 hover:text-foreground">
          {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Undo2 className="h-3 w-3" />} Undo
        </button>
        {error && <span className="text-red-600 dark:text-red-400">{error}</span>}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 mt-2">
      <button type="button" onClick={() => startCall(code, { voicemail: true })}
        title="Rings the voicemail service from the business mobile. Pick up the mobile to listen."
        className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 hover:text-rose-900 bg-rose-50 border border-rose-200 rounded-md px-2.5 py-1 hover:bg-rose-100 transition-colors dark:bg-rose-900/20 dark:border-rose-700/40 dark:text-rose-300">
        <PhoneCall className="h-3.5 w-3.5" /> Listen (call {code})
      </button>
      {(logId || noteId) && (
        <button type="button" onClick={() => setCleared(false)} disabled={busy}
          title="Heard it and deleted it on the phone: hide the Listen button"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3" />} Mark cleared
        </button>
      )}
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </div>
  );
}

// Play button (and Transcribe retry) for a voicemail, by comms log id or ticket note id.
export function VoicemailPlayer({ logId, noteId, transcriptStatus, onTranscribed }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const call = async (action) => {
    setBusy(action); setError("");
    try {
      const r = await base44.functions.invoke("voicemail", { action, log_id: logId, note_id: noteId });
      if (action === "play") {
        if (!r.data?.success) throw new Error(r.data?.error || "Could not load the audio");
        setUrl(r.data.url);
      } else {
        if (!r.data?.success) throw new Error(r.data?.error || "Transcription failed");
        onTranscribed?.(r.data.transcript);
      }
    } catch (e) { setError(errMsg(e)); }
    finally { setBusy(""); }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 mt-2">
      {url ? (
        <audio src={url} controls autoPlay className="h-9 max-w-full" />
      ) : (
        <button type="button" onClick={() => call("play")} disabled={!!busy}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-800 bg-blue-50 border border-blue-200 rounded-md px-2.5 py-1 hover:bg-blue-100 transition-colors dark:bg-blue-900/20 dark:border-blue-700/40 dark:text-blue-300">
          {busy === "play" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlayCircle className="h-3.5 w-3.5" />} Play voicemail
        </button>
      )}
      {transcriptStatus && transcriptStatus !== "done" && (
        <button type="button" onClick={() => call("transcribe")} disabled={!!busy}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          {busy === "transcribe" ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />} Transcribe
        </button>
      )}
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </div>
  );
}

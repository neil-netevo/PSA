import { useState, useEffect, useRef } from "react";
import { vatFor } from "@/lib/vat";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Play, Pause, Square, Plus, Clock, Trash2, FileText } from "lucide-react";

const LABOUR_TYPES = [
  { label: "Remote Support", rate: 60 },
  { label: "On-Site Visit", rate: 80 },
  { label: "Phone Call", rate: 60 },
  { label: "Workshop Repair", rate: 55 },
  { label: "Project Work", rate: 75 },
  { label: "Custom", rate: 0 },
];

function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
  return `${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

function minutesToDecimal(mins) {
  return Math.ceil(mins / 15) * 0.25; // round up to nearest 15 mins
}

/* ── Single timer session ── */
function TimerSession({ session, onDelete, onAddToParts }) {
  const durationMins = Math.ceil(session.duration_seconds / 60);
  const hours = minutesToDecimal(durationMins);
  const charge = (hours * (session.rate || 0)).toFixed(2);

  return (
    <div className="flex items-center gap-3 bg-muted/60 rounded-lg px-3 py-2 border border-border">
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-foreground">{session.label}</p>
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          <span className="text-xs text-muted-foreground">{formatDuration(session.duration_seconds)}</span>
          <span className="text-xs text-muted-foreground">·</span>
          <span className="text-xs text-muted-foreground">{hours.toFixed(2)} hrs @ £{session.rate}/hr</span>
          <span className="text-xs font-semibold text-green-600">= £{charge}</span>
        </div>
        {session.note && <p className="text-xs text-muted-foreground mt-0.5 italic">{session.note}</p>}
      </div>
      <div className="flex items-center gap-1 flex-shrink-0">
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs gap-1 border-green-500 text-green-600 hover:bg-green-50"
          onClick={() => onAddToParts(session)}
          title="Add as labour charge to Parts & Services"
        >
          <FileText className="h-3 w-3" /> Add to Invoice
        </Button>
        <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-red-500" onClick={() => onDelete(session.id)}>
          <Trash2 className="h-3 w-3" />
        </Button>
      </div>
    </div>
  );
}

export default function TicketTimer({ ticket, onPartsChange }) {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [startTime, setStartTime] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [selectedType, setSelectedType] = useState(LABOUR_TYPES[0].label);
  const [customRate, setCustomRate] = useState("");
  const [note, setNote] = useState("");
  const [addingManual, setAddingManual] = useState(false);
  const [manualMins, setManualMins] = useState("");
  const [manualLabel, setManualLabel] = useState(LABOUR_TYPES[0].label);
  const [manualRate, setManualRate] = useState(String(LABOUR_TYPES[0].rate));
  const [manualNote, setManualNote] = useState("");
  const intervalRef = useRef(null);

  const currentType = LABOUR_TYPES.find(t => t.label === selectedType) || LABOUR_TYPES[0];
  const effectiveRate = selectedType === "Custom" ? (parseFloat(customRate) || 0) : currentType.rate;

  // Load sessions from ticket custom_fields
  useEffect(() => {
    const saved = ticket?.custom_fields?.timer_sessions || [];
    setSessions(saved);
  }, [ticket?.id]);

  useEffect(() => {
    if (running) {
      intervalRef.current = setInterval(() => {
        setElapsed(Math.floor((Date.now() - startTime) / 1000));
      }, 1000);
    } else {
      clearInterval(intervalRef.current);
    }
    return () => clearInterval(intervalRef.current);
  }, [running, startTime]);

  const handleStart = () => {
    setStartTime(Date.now() - elapsed * 1000);
    setRunning(true);
  };

  const handlePause = () => {
    setRunning(false);
  };

  const handleStop = async () => {
    setRunning(false);
    if (elapsed < 5) { setElapsed(0); return; } // ignore tiny accidental starts

    const session = {
      id: `ts_${Date.now()}`,
      label: selectedType,
      duration_seconds: elapsed,
      rate: effectiveRate,
      note: note.trim(),
      created_at: new Date().toISOString(),
    };

    const updated = [...sessions, session];
    setSessions(updated);
    setElapsed(0);
    setNote("");
    await persistSessions(updated);
  };

  const handleDelete = async (sessionId) => {
    const updated = sessions.filter(s => s.id !== sessionId);
    setSessions(updated);
    await persistSessions(updated);
  };

  const handleAddManual = async () => {
    const mins = parseInt(manualMins);
    if (!mins || mins <= 0) return;
    const session = {
      id: `ts_${Date.now()}`,
      label: manualLabel,
      duration_seconds: mins * 60,
      rate: parseFloat(manualRate) || 0,
      note: manualNote.trim(),
      created_at: new Date().toISOString(),
    };
    const updated = [...sessions, session];
    setSessions(updated);
    setManualMins("");
    setManualNote("");
    setAddingManual(false);
    await persistSessions(updated);
  };

  const persistSessions = async (updatedSessions) => {
    // Also update time_spent_minutes on the ticket
    const totalMins = Math.ceil(updatedSessions.reduce((s, sess) => s + sess.duration_seconds, 0) / 60);
    await base44.entities.Ticket.update(ticket.id, {
      custom_fields: { ...(ticket.custom_fields || {}), timer_sessions: updatedSessions },
      time_spent_minutes: totalMins,
    });
  };

  const handleAddToParts = async (session) => {
    const durationMins = Math.ceil(session.duration_seconds / 60);
    const hours = minutesToDecimal(durationMins);
    const unitPrice = parseFloat((hours * session.rate).toFixed(2));
    const vatRate = vatFor().rate; // 0 unless VAT registered
    const newPart = {
      id: `labour_${session.id}`,
      name: `Labour: ${session.label}`,
      description: session.note ? `${formatDuration(session.duration_seconds)} – ${session.note}` : `${formatDuration(session.duration_seconds)} (${hours.toFixed(2)} hrs @ £${session.rate}/hr)`,
      qty: 1,
      unit_price: unitPrice,
      vat_rate: vatRate,
      type: "Labour",
      is_labour: true,
    };
    const currentParts = ticket.parts || [];
    const updatedParts = [...currentParts, newPart];
    await base44.entities.Ticket.update(ticket.id, { parts: updatedParts });
    if (onPartsChange) onPartsChange(updatedParts);
  };

  const totalSeconds = sessions.reduce((s, sess) => s + sess.duration_seconds, 0);
  const totalMins = Math.ceil(totalSeconds / 60);
  const totalHours = minutesToDecimal(totalMins);
  const totalCharge = sessions.reduce((s, sess) => s + (minutesToDecimal(Math.ceil(sess.duration_seconds / 60)) * sess.rate), 0);

  return (
    <div className="space-y-4">

      {/* Active timer */}
      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Type selector */}
          <select
            value={selectedType}
            onChange={e => setSelectedType(e.target.value)}
            disabled={running}
            className="flex-1 min-w-32 rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50"
          >
            {LABOUR_TYPES.map(t => (
              <option key={t.label} value={t.label}>{t.label} {t.rate > 0 ? `(£${t.rate}/hr)` : ""}</option>
            ))}
          </select>

          {/* Custom rate input */}
          {selectedType === "Custom" && (
            <div className="flex items-center gap-1">
              <span className="text-xs text-muted-foreground">£</span>
              <Input
                type="number"
                placeholder="Rate/hr"
                value={customRate}
                onChange={e => setCustomRate(e.target.value)}
                disabled={running}
                className="w-24 h-8 text-sm"
              />
              <span className="text-xs text-muted-foreground">/hr</span>
            </div>
          )}

          {/* Timer display */}
          <div className={`font-mono text-2xl font-bold px-4 py-1.5 rounded-lg border ${running ? "text-green-600 border-green-300 bg-green-50 dark:bg-green-900/20 dark:border-green-700" : "text-foreground border-border bg-muted"}`}>
            {formatDuration(elapsed)}
          </div>

          {/* Controls */}
          <div className="flex items-center gap-1">
            {!running ? (
              <Button size="sm" className="bg-green-600 hover:bg-green-700 gap-1.5 h-8" onClick={handleStart}>
                <Play className="h-3.5 w-3.5" /> {elapsed > 0 ? "Resume" : "Start"}
              </Button>
            ) : (
              <Button size="sm" variant="outline" className="gap-1.5 h-8 border-amber-500 text-amber-600 hover:bg-amber-50" onClick={handlePause}>
                <Pause className="h-3.5 w-3.5" /> Pause
              </Button>
            )}
            {elapsed > 0 && (
              <Button size="sm" className="bg-blue-600 hover:bg-blue-700 gap-1.5 h-8" onClick={handleStop}>
                <Square className="h-3.5 w-3.5" /> Save Session
              </Button>
            )}
          </div>
        </div>

        {/* Note for current session */}
        <Input
          placeholder="Add a note for this session (optional)..."
          value={note}
          onChange={e => setNote(e.target.value)}
          className="h-8 text-sm"
        />

        {/* Rate preview */}
        {elapsed > 0 && effectiveRate > 0 && (
          <p className="text-xs text-muted-foreground">
            Current charge: <span className="font-semibold text-green-600">
              £{(minutesToDecimal(Math.ceil(elapsed / 60)) * effectiveRate).toFixed(2)}
            </span>
            {" "}({minutesToDecimal(Math.ceil(elapsed / 60)).toFixed(2)} hrs billed @ £{effectiveRate}/hr)
          </p>
        )}
      </div>

      {/* Sessions list */}
      {sessions.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Logged Sessions</p>
            <div className="flex items-center gap-3 text-xs">
              <span className="text-muted-foreground">{formatDuration(totalSeconds)} total</span>
              <span className="font-semibold text-green-600">£{totalCharge.toFixed(2)} total</span>
            </div>
          </div>
          {sessions.map(session => (
            <TimerSession
              key={session.id}
              session={session}
              onDelete={handleDelete}
              onAddToParts={handleAddToParts}
            />
          ))}
        </div>
      )}

      {/* Manual entry */}
      <div>
        {!addingManual ? (
          <Button size="sm" variant="outline" className="gap-1.5 text-xs h-7" onClick={() => setAddingManual(true)}>
            <Plus className="h-3 w-3" /> Add Time Manually
          </Button>
        ) : (
          <div className="bg-muted/40 border border-border rounded-lg p-3 space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">Manual Time Entry</p>
            <div className="flex flex-wrap gap-2 items-end">
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Minutes</label>
                <Input type="number" min={1} value={manualMins} onChange={e => setManualMins(e.target.value)} placeholder="e.g. 30" className="w-24 h-8 text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Type</label>
                <select value={manualLabel} onChange={e => { setManualLabel(e.target.value); const t = LABOUR_TYPES.find(lt => lt.label === e.target.value); setManualRate(String(t?.rate || 0)); }}
                  className="rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8 focus:outline-none">
                  {LABOUR_TYPES.map(t => <option key={t.label}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Rate £/hr</label>
                <Input type="number" value={manualRate} onChange={e => setManualRate(e.target.value)} className="w-20 h-8 text-sm" />
              </div>
              <div className="flex-1 min-w-28">
                <label className="text-xs text-muted-foreground block mb-1">Note (optional)</label>
                <Input value={manualNote} onChange={e => setManualNote(e.target.value)} placeholder="e.g. Phone call with client" className="h-8 text-sm" />
              </div>
            </div>
            {manualMins && parseFloat(manualRate) > 0 && (
              <p className="text-xs text-muted-foreground">
                Charge: <span className="font-semibold text-green-600">
                  £{(minutesToDecimal(parseInt(manualMins)) * parseFloat(manualRate)).toFixed(2)}
                </span>
                {" "}({minutesToDecimal(parseInt(manualMins)).toFixed(2)} hrs @ £{manualRate}/hr)
              </p>
            )}
            <div className="flex gap-2">
              <Button size="sm" className="bg-blue-600 hover:bg-blue-700 h-7 text-xs" onClick={handleAddManual} disabled={!manualMins}>Save</Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setAddingManual(false); setManualMins(""); setManualNote(""); }}>Cancel</Button>
            </div>
          </div>
        )}
      </div>

      {sessions.length === 0 && (
        <p className="text-xs text-muted-foreground italic text-center py-2">
          Start the timer to log time for calls, repairs, or remote sessions. Time is billed in 15-minute increments.
        </p>
      )}
    </div>
  );
}
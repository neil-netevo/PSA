import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { ShieldAlert, Users, Ticket, FileText, Play, CheckCircle2, AlertTriangle, Loader2, ChevronDown, ChevronUp } from "lucide-react";

const MODES = [
  { key: "clients", label: "Clients", icon: Users, color: "text-blue-500", desc: "Finds duplicates by name, email, and phone. Merges data keeping most complete record, reassigns all tickets/invoices/assets to the surviving client." },
  { key: "tickets", label: "Tickets", icon: Ticket, color: "text-orange-500", desc: "Groups by ticket number. Keeps the ticket with the most data (description, parts, attachments). Migrates notes from duplicates." },
  { key: "invoices", label: "Invoices", icon: FileText, color: "text-green-500", desc: "Groups by invoice number. Keeps the invoice with the most items/payments. Merges payments and removes true duplicates." },
];

export default function DeduplicateManager() {
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState("all");
  const [expanded, setExpanded] = useState({});

  const [runningMode, setRunningMode] = useState(null); // which sub-mode is currently running

  const run = async () => {
    if (!confirm(`Run deduplication for: ${mode === 'all' ? 'Clients, Tickets & Invoices' : mode}?\n\nThis will permanently merge and delete duplicate records. Make sure you have a recent backup.`)) return;
    setRunning(true);
    setResults(null);
    setError(null);

    const modesToRun = mode === 'all' ? ['clients', 'tickets', 'invoices'] : [mode];
    const combined = {};

    for (const m of modesToRun) {
      setRunningMode(m);
      try {
        const res = await base44.functions.invoke('smartDeduplicate', { mode: m });
        if (res.data?.success) {
          Object.assign(combined, res.data.results);
        } else {
          setError(`${m}: ${res.data?.error || 'Unknown error'}`);
        }
      } catch (e) {
        setError(`${m}: ${e.message}`);
        break;
      }
    }

    setResults(combined);
    setRunningMode(null);
    setRunning(false);
  };

  const toggleExpand = (key) => setExpanded(prev => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2 mb-1">
          <ShieldAlert className="h-5 w-5 text-primary" /> Deduplication
        </h2>
        <p className="text-sm text-muted-foreground">Find and merge duplicate records, keeping the most complete data.</p>
      </div>

      {/* Mode selector */}
      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <p className="text-sm font-medium text-foreground">What to deduplicate:</p>
        <div className="flex flex-wrap gap-2">
          {[{ key: "all", label: "All (Recommended)" }, ...MODES.map(m => ({ key: m.key, label: m.label }))].map(opt => (
            <button
              key={opt.key}
              onClick={() => setMode(opt.key)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${mode === opt.key ? "bg-primary text-primary-foreground border-primary" : "bg-muted text-muted-foreground border-border hover:border-primary/50"}`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Info boxes */}
        <div className="space-y-2 mt-2">
          {MODES.filter(m => mode === 'all' || mode === m.key).map(m => (
            <div key={m.key} className="flex gap-2.5 p-3 bg-muted rounded-lg">
              <m.icon className={`h-4 w-4 flex-shrink-0 mt-0.5 ${m.color}`} />
              <div>
                <p className="text-xs font-semibold text-foreground">{m.label}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{m.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-3 pt-1">
          <Button onClick={run} disabled={running} className="gap-2">
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {running ? `Processing ${runningMode}…` : "Run Deduplication"}
          </Button>
          {running && <p className="text-xs text-muted-foreground">Running {runningMode} deduplication — please wait…</p>}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 flex-shrink-0" /> {error}
        </div>
      )}

      {/* Results */}
      {results && (
        <div className="space-y-3">
          <p className="text-sm font-semibold text-foreground flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-green-500" /> Deduplication Complete
          </p>
          {Object.entries(results).map(([key, data]) => {
            const m = MODES.find(x => x.key === key);
            if (!m || !data) return null;
            const hasErrors = data.errors?.length > 0;
            return (
              <div key={key} className="bg-card border border-border rounded-xl overflow-hidden">
                <div className="flex items-center gap-3 p-4">
                  <m.icon className={`h-4 w-4 ${m.color}`} />
                  <span className="font-medium text-foreground text-sm">{m.label}</span>
                  <div className="flex gap-3 ml-auto text-xs text-muted-foreground">
                    <span className="text-orange-500 font-medium">{data.duplicateGroups} dup groups</span>
                    <span className="text-red-500 font-medium">{data.deleted || data.merged} removed</span>
                    {data.paymentsDeduped > 0 && <span className="text-blue-500 font-medium">{data.paymentsDeduped} payments deduped</span>}
                  </div>
                  {hasErrors && (
                    <button onClick={() => toggleExpand(key)} className="text-muted-foreground hover:text-foreground ml-2">
                      {expanded[key] ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  )}
                </div>
                {hasErrors && expanded[key] && (
                  <div className="border-t border-border px-4 pb-3">
                    <p className="text-xs font-semibold text-muted-foreground uppercase mt-3 mb-2">Errors ({data.errors.length})</p>
                    <div className="space-y-1 max-h-32 overflow-y-auto">
                      {data.errors.map((e, i) => (
                        <p key={i} className="text-xs text-destructive font-mono">{e}</p>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
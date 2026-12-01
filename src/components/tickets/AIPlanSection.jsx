// AI Recommendations: a resolution plan from everything on the ticket, including what is written
// and attached in Communications & Notes (function ticketAIPlan). The latest plan is kept, and the
// section says when notes have been added since, so it can be re-analysed.
import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import {
  Zap, Loader2, ClipboardList, Clock, AlertTriangle, CheckCircle2, HelpCircle, Package, ShieldAlert,
  MessageSquare, Copy, Check, FileText, StickyNote, RefreshCw, History,
} from "lucide-react";

const errText = (e) => e?.response?.data?.error || e?.data?.error || e?.message || "Something went wrong";
const fmt = (iso) => iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const LIKELY = {
  high: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/40",
  medium: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40",
  low: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/40",
};
const WHO = { technician: "Technician", customer: "Customer", third_party: "Third party" };

/** The plan as plain text, for saving to the ticket's notes. */
function planText(p) {
  const L = ["AI resolution plan", ""];
  if (p.situation) L.push(`Where it stands: ${p.situation}`, "");
  if (p.diagnosis) L.push(`Diagnosis: ${p.diagnosis}`, "");
  if (p.backup_first) L.push("Back up the customer's data (or clone the drive) before starting.", "");
  (p.plan || []).forEach((s, i) => {
    const tags = [s.needs_customer_ok ? "needs customer OK" : "", s.risk === "high" ? "HIGH RISK" : "", s.who && s.who !== "technician" ? WHO[s.who] : "", s.est_minutes ? `~${s.est_minutes} min` : ""].filter(Boolean).join(", ");
    L.push(`${i + 1}. ${s.step}${tags ? ` (${tags})` : ""}`);
    if (s.details) L.push(`   ${s.details}`);
    if (s.verify) L.push(`   Check: ${s.verify}`);
  });
  if (p.questions_for_customer?.length) L.push("", "Ask the customer:", ...p.questions_for_customer.map((q) => `• ${q}`));
  if (p.parts_needed?.length) L.push("", "Parts needed:", ...p.parts_needed.map((q) => `• ${q}`));
  if (p.estimated_time) L.push("", `Estimated time: ${p.estimated_time}`);
  if (p.escalate) L.push(`Escalate: ${p.escalation_reason || "yes"}`);
  return L.join("\n").trim();
}

function List({ icon: Icon, title, items, tone = "text-blue-500" }) {
  if (!items?.length) return null;
  return (
    <div className="border border-border rounded-lg p-3">
      <p className="text-xs font-semibold mb-1.5 flex items-center gap-1.5"><Icon className={`h-3.5 w-3.5 ${tone}`} />{title}</p>
      <ul className="space-y-1 ml-4 list-disc">{items.map((x, i) => <li key={i} className="text-sm">{x}</li>)}</ul>
    </div>
  );
}

export default function AIPlanSection({ ticket }) {
  const [rec, setRec] = useState(null);
  const [stale, setStale] = useState(false);
  const [loading, setLoading] = useState(true);
  const [analysing, setAnalysing] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);

  const load = () => base44.functions.invoke("ticketAIPlan", { action: "get", ticket_id: ticket.id })
    .then((r) => { setRec(r.data?.plan || null); setStale(!!r.data?.stale); })
    .catch(() => {})
    .finally(() => setLoading(false));

  useEffect(() => { if (ticket?.id) load(); }, [ticket?.id]);

  const analyse = async () => {
    setAnalysing(true); setError(""); setNoteSaved(false);
    try {
      const r = await base44.functions.invoke("ticketAIPlan", { action: "analyse", ticket_id: ticket.id });
      if (r.data?.error) throw new Error(r.data.error);
      setRec(r.data.plan); setStale(false);
    } catch (e) { setError(errText(e)); }
    finally { setAnalysing(false); }
  };

  const copyUpdate = async () => {
    try { await navigator.clipboard.writeText(rec.plan.customer_update); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {}
  };

  const saveAsNote = async () => {
    setSavingNote(true);
    try {
      const me = await base44.auth.me().catch(() => null);
      await base44.entities.TicketNote.create({
        ticket_id: ticket.id, content: planText(rec.plan), note_type: "private", is_public: false, is_rich_text: false,
        author_name: me?.full_name || me?.email || "AI plan", send_status: "sent", send_notification: "none",
      });
      setNoteSaved(true);
    } catch (e) { setError(errText(e)); }
    finally { setSavingNote(false); }
  };

  if (loading) return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />;

  if (analysing) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-3">
        <Loader2 className="h-4 w-4 animate-spin text-purple-500" /> Reading the ticket, notes and attached files… this can take up to a minute.
      </div>
    );
  }

  if (!rec) {
    return (
      <div className="space-y-2">
        <Button size="sm" onClick={analyse} className="bg-purple-600 hover:bg-purple-700 gap-1.5 text-xs">
          <Zap className="h-3.5 w-3.5" /> Analyse with AI
        </Button>
        <p className="text-xs text-muted-foreground">Reads the ticket, everything in Communications &amp; Notes and the attached logs, photos and PDFs, then writes a plan to resolve it.</p>
        {error && <p className="text-xs text-red-500">{error}</p>}
      </div>
    );
  }

  const p = rec.plan || {};
  const src = rec.sources || {};
  const totalMin = (p.plan || []).reduce((n, s) => n + (Number(s.est_minutes) || 0), 0);

  return (
    <div className="space-y-3">
      {/* What it was based on */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><History className="h-3.5 w-3.5" /> {fmt(rec.created_date)}{rec.requested_by ? ` · ${rec.requested_by}` : ""}</span>
        <span>Based on {src.notes ?? 0} note{src.notes === 1 ? "" : "s"}{src.files?.length ? ` and ${src.files.length} file${src.files.length === 1 ? "" : "s"}` : ""}</span>
        {src.files?.length > 0 && (
          <span className="flex flex-wrap gap-1">{src.files.map((f, i) => (
            <span key={i} className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-0.5" title={f.where}><FileText className="h-3 w-3" />{f.name}</span>
          ))}</span>
        )}
        {src.skipped?.length > 0 && <span title={src.skipped.join("\n")} className="underline decoration-dotted cursor-help">{src.skipped.length} not read</span>}
      </div>
      {stale && (
        <div className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> Notes or the status have changed since this plan was made.
          <Button size="sm" variant="outline" className="h-6 text-xs ml-auto gap-1" onClick={analyse}><RefreshCw className="h-3 w-3" /> Re-analyse</Button>
        </div>
      )}

      {p.situation && (
        <div className="border border-border rounded-lg p-3">
          <p className="text-xs font-semibold mb-1 flex items-center gap-1.5"><MessageSquare className="h-3.5 w-3.5 text-teal-500" />Where it stands</p>
          <p className="text-sm">{p.situation}</p>
        </div>
      )}
      <div className="bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-500/30 rounded-lg p-3">
        <p className="text-xs font-semibold text-purple-600 dark:text-purple-300 mb-1 flex items-center gap-1.5"><Zap className="h-3.5 w-3.5" />Diagnosis</p>
        <p className="text-sm">{p.diagnosis}</p>
        {p.likely_causes?.length > 0 && (
          <div className="mt-2 space-y-1">
            {p.likely_causes.map((c, i) => (
              <div key={i} className="flex items-start gap-2 text-sm">
                <span className={`shrink-0 mt-0.5 rounded-full border px-1.5 text-[10px] font-medium uppercase ${LIKELY[c.likelihood] || LIKELY.low}`}>{c.likelihood}</span>
                <span>{c.cause}{c.evidence && <span className="text-muted-foreground"> — {c.evidence}</span>}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <List icon={CheckCircle2} title="Already done" items={p.already_done} tone="text-emerald-500" />

      {p.backup_first && (
        <div className="flex items-center gap-2 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          <ShieldAlert className="h-4 w-4 shrink-0" /> Back up the customer's data (or clone the drive) before starting.
        </div>
      )}

      {p.plan?.length > 0 && (
        <div className="border border-border rounded-lg p-3">
          <p className="text-xs font-semibold mb-2 flex items-center gap-1.5"><ClipboardList className="h-3.5 w-3.5 text-blue-500" />Plan to resolve</p>
          <ol className="space-y-2.5">
            {p.plan.map((s, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="shrink-0 h-5 w-5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center justify-center">{i + 1}</span>
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium">{s.step}</span>
                    {s.needs_customer_ok && <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">Needs customer OK</span>}
                    {s.risk === "high" && <span className="rounded border border-red-500/40 bg-red-500/10 px-1.5 text-[10px] font-medium text-red-700 dark:text-red-300">High risk</span>}
                    {s.who && s.who !== "technician" && <span className="rounded bg-muted px-1.5 text-[10px] font-medium">{WHO[s.who]}</span>}
                    {s.est_minutes > 0 && <span className="text-[11px] text-muted-foreground">~{s.est_minutes} min</span>}
                  </div>
                  {s.details && <p className="text-sm text-muted-foreground whitespace-pre-wrap break-words">{s.details}</p>}
                  {s.verify && <p className="text-xs text-muted-foreground"><span className="font-medium text-foreground">Check:</span> {s.verify}</p>}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <List icon={HelpCircle} title="Ask the customer" items={p.questions_for_customer} tone="text-sky-500" />
        <List icon={Package} title="Parts needed" items={p.parts_needed} tone="text-orange-500" />
      </div>

      {p.customer_update && (
        <div className="border border-border rounded-lg p-3">
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className="text-xs font-semibold flex items-center gap-1.5"><MessageSquare className="h-3.5 w-3.5 text-blue-500" />Suggested customer update</p>
            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs gap-1" onClick={copyUpdate}>
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <p className="text-sm whitespace-pre-wrap">{p.customer_update}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        {(p.estimated_time || totalMin > 0) && <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Est. {p.estimated_time || `${totalMin} min`}</span>}
        {p.escalate && (
          <span className="flex items-center gap-1 text-red-500 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 rounded px-2 py-1">
            <AlertTriangle className="h-3.5 w-3.5" /> Escalation recommended: {p.escalation_reason}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={analyse} className="h-7 text-xs gap-1"><RefreshCw className="h-3 w-3" /> Re-analyse</Button>
        <Button size="sm" variant="outline" onClick={saveAsNote} disabled={savingNote || noteSaved} className="h-7 text-xs gap-1">
          {savingNote ? <Loader2 className="h-3 w-3 animate-spin" /> : noteSaved ? <Check className="h-3 w-3" /> : <StickyNote className="h-3 w-3" />}
          {noteSaved ? "Added to notes" : "Add plan to notes (private)"}
        </Button>
      </div>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}

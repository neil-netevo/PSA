import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { ArrowLeft, ExternalLink, FileText, Loader2, ClipboardList, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vatFor } from "@/lib/vat";

const BAND = { "Likely to pass": "bg-green-500/10 border-green-500/30 text-green-500", Close: "bg-amber-500/10 border-amber-500/30 text-amber-500", "Not ready yet": "bg-red-500/10 border-red-500/30 text-red-500" };
const STATUS = { ok: ["✓", "text-green-500"], partly: ["!", "text-amber-500"], gaps: ["✕", "text-red-500"] };
const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";
const money = (n) => `£${Number(n || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A Cyber Essentials Readiness Check submission: result by area, the business, and the draft quote. */
export default function CeSubmissionDetail({ submission, onBack }) {
  const s = submission;
  const a = s.about || {};
  const [includePrep, setIncludePrep] = useState(false);
  const [lines, setLines] = useState(null);
  const [quoteId, setQuoteId] = useState(s.linked_quote_id || null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (quoteId) return;
    base44.functions.invoke("healthCheckAdmin", { action: "ce_quote_preview", id: s.id, include_prep: includePrep })
      .then(r => setLines(r.data.lines)).catch(e => setMsg({ type: "error", text: errOf(e) }));
  }, [s.id, includePrep, quoteId]);

  const createQuote = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await base44.functions.invoke("healthCheckAdmin", { action: "ce_create_quote", id: s.id, include_prep: includePrep });
      setQuoteId(r.data.quote_id);
      setMsg({ type: "success", text: "Draft quote created. Check it over before sending." });
    } catch (e) { setMsg({ type: "error", text: errOf(e) }); }
    setBusy(false);
  };

  const monthly = (lines || []).filter(l => l.monthly);
  const oneOff = (lines || []).filter(l => !l.monthly && !l.optional);
  const optional = (lines || []).filter(l => l.optional);
  const exVat = vatFor().on ? " ex VAT" : "";

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <button onClick={onBack} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6"><ArrowLeft className="h-4 w-4" /> Back to submissions</button>
      <div className="space-y-5">
        <div className="bg-card border border-border rounded-xl p-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs text-cyan-600 font-semibold mb-1">Cyber Essentials Readiness Check</p>
            <h2 className="text-xl font-bold text-foreground">{s.company_name}</h2>
            <p className="text-muted-foreground text-sm">{s.contact_name} · {s.email}{s.phone ? ` · ${s.phone}` : ""}</p>
            <p className="text-xs text-muted-foreground mt-1">{s.submitted_at ? new Date(s.submitted_at).toLocaleString("en-GB") : ""}</p>
          </div>
          <div className="text-right">
            <span className={`text-sm px-3 py-1 rounded-full border font-semibold ${BAND[s.rating] || ""}`}>{s.rating}</span>
            <p className="text-xs text-muted-foreground mt-2">{s.score}/{s.max_score || 26}</p>
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-5 grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
          {[["Staff", a.staff_count], ["Computers", a.computer_count ?? "—"], ["Company type", a.company_type], ["Asked for Cyber Essentials", a.asked_for_ce],
            ["IT today", a.it_provider || "—"], ["Postcode", a.postcode || "—"], ["Marketing opt-in", s.marketing_opt_in ? "Yes" : "No"]].map(([k, v]) => (
            <div key={k}><p className="text-xs text-muted-foreground">{k}</p><p className={`font-medium ${k === "Asked for Cyber Essentials" && v === "Yes" ? "text-red-500" : "text-foreground"}`}>{v}</p></div>
          ))}
          <div className="flex flex-col gap-1">
            {s.linked_client_id ? <Link to={`/clients/${s.linked_client_id}`} className="text-xs text-primary hover:underline inline-flex items-center gap-1"><UserPlus className="h-3 w-3" /> Client →</Link> : <span className="text-xs text-muted-foreground">No client</span>}
            {s.linked_crm_id && <Link to="/crm" className="text-xs text-primary hover:underline inline-flex items-center gap-1"><ClipboardList className="h-3 w-3" /> Follow-up task →</Link>}
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl divide-y divide-border">
          {(s.area_results || []).map(r => {
            const [icon, cls] = STATUS[r.status] || STATUS.partly;
            return (
              <div key={r.id} className="p-4 flex gap-3">
                <span className={`font-bold ${cls}`}>{icon}</span>
                <div className="flex-1"><p className="text-sm font-semibold text-foreground">{r.title} <span className="text-xs text-muted-foreground font-normal">{r.score}/{r.max}</span></p><p className="text-sm text-muted-foreground">{r.line}</p></div>
              </div>
            );
          })}
        </div>

        <div className="bg-card border border-border rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2"><FileText className="h-4 w-4 text-blue-500" /> Draft quote</h3>
          {msg && <p className={`text-sm ${msg.type === "error" ? "text-red-500" : "text-green-600"}`}>{msg.text}</p>}
          {quoteId ? (
            <Link to={`/quote/${quoteId}`} className="inline-flex items-center gap-1 text-sm text-primary hover:underline"><ExternalLink className="h-3.5 w-3.5" /> Open the quote →</Link>
          ) : !lines ? <Loader2 className="h-4 w-4 animate-spin" /> : (
            <>
              <div className="text-sm space-y-1">
                {monthly.map(l => <div key={l.key} className="flex justify-between"><span>{l.name} × {l.quantity}</span><span>{money(l.unit_price * l.quantity)} / month{exVat}</span></div>)}
                {oneOff.length > 0 && <p className="text-xs text-muted-foreground pt-2">One-off, for the areas answered "No":</p>}
                {oneOff.map(l => <div key={l.key} className="flex justify-between"><span>{l.name}</span><span>{money(l.unit_price)}{exVat}</span></div>)}
                {oneOff.length === 0 && <p className="text-xs text-muted-foreground pt-2">No "No" answers, so no one-off lines.</p>}
                {optional.map(l => <div key={l.key} className="flex justify-between text-muted-foreground"><span>{l.name} (optional)</span><span>{money(l.unit_price)}{exVat}</span></div>)}
              </div>
              <label className="flex items-start gap-2 text-sm text-muted-foreground">
                <input type="checkbox" className="mt-0.5" checked={includePrep} onChange={e => setIncludePrep(e.target.checked)} />
                <span>Add optional "Cyber Essentials preparation support" (only if we have capacity). The certification fee is never quoted.</span>
              </label>
              <Button size="sm" onClick={createQuote} disabled={busy || !s.linked_client_id}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}Create Quote from Health Check</Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

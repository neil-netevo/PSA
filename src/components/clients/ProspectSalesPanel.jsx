import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Trophy, XCircle, Loader2, MapPin, History, Save, Undo2, AlertTriangle, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  SALES_STAGES, OPEN_STAGES, LOST_REASONS, LEGAL_FORMS, SEGMENTS, LEAD_SOURCES,
  isProspect, scoreBand, bandClass, stageClass,
} from "@/lib/prospects";

const fmt = (d) => d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
const sinceDays = (d) => d ? Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 86400000)) : null;
const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";

const Field = ({ label, children, hint }) => (
  <div>
    <label className="text-xs text-muted-foreground mb-1 block">{label}{hint && <span className="opacity-70"> · {hint}</span>}</label>
    {children}
  </div>
);
const Select = ({ value, onChange, options, blank = "—" }) => (
  <select value={value ?? ""} onChange={e => onChange(e.target.value)}
    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 h-9">
    <option value="">{blank}</option>
    {options.map(o => <option key={o}>{o}</option>)}
  </select>
);

const EDITABLE = ["legal_form", "company_number", "sic_codes", "segment", "staff_count", "distance_miles", "lead_score", "lead_source", "last_trigger", "last_trigger_at", "current_it_provider", "provider_renewal_month", "sales_owner", "meeting_at"];
// <input type="datetime-local"> works in local time; the record holds ISO.
const toLocal = (iso) => { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? "" : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const fromLocal = (v) => (v ? new Date(v).toISOString() : "");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const toForm = (c) => Object.fromEntries(EDITABLE.map(k => [k, k === "sic_codes" ? (c[k] || []).join(", ") : k === "meeting_at" ? toLocal(c[k]) : (c[k] ?? "")]));

/** Sales fields, stage, Mark as won / Lost and the stage history for a prospect. */
export default function ProspectSalesPanel({ client, onChanged }) {
  const [form, setForm] = useState(() => toForm(client));
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [losing, setLosing] = useState(false);
  const [lostReason, setLostReason] = useState("");
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(client));

  useEffect(() => { setForm(toForm(client)); }, [client.id, client.updated_date]);
  const loadHistory = () => base44.functions.invoke("prospects", { action: "history", client_id: client.id })
    .then(r => setHistory(r.data?.history || [])).catch(() => {});
  useEffect(() => { loadHistory(); }, [client.id, client.sales_stage]);

  const call = async (key, payload) => {
    setBusy(key); setError("");
    try {
      const r = await base44.functions.invoke("prospects", { client_id: client.id, ...payload });
      onChanged?.(r.data?.client);
      setTimeout(loadHistory, 800); // the history row is written by the Client trigger
      return true;
    } catch (e) { setError(errOf(e)); return false; }
    finally { setBusy(null); }
  };

  const save = () => call("save", {
    action: "update_sales",
    fields: { ...form, sic_codes: String(form.sic_codes || "").split(/[,;\s]+/).filter(Boolean), meeting_at: fromLocal(form.meeting_at) },
  });
  const setStage = (stage) => {
    if (stage === "Lost") { setLosing(true); return; }
    if (stage === "Won") { markWon(); return; }
    call("stage", { action: "set_stage", stage });
  };
  const markWon = () => {
    if (!window.confirm(`Mark ${client.company_name} as won? They become an active client and show in billing and client counts.`)) return;
    call("won", { action: "mark_won" });
  };
  const markLost = async () => {
    if (!lostReason) { setError("Choose why it was lost."); return; }
    if (await call("lost", { action: "set_stage", stage: "Lost", lost_reason: lostReason })) { setLosing(false); setLostReason(""); }
  };
  const distance = () => call("distance", { action: "distance" });
  const setLegalForm = (v) => v && call("legal", { action: "update_sales", fields: { legal_form: v } });
  const lookupLegalForm = () => call("ch", { action: "legal_form_lookup", company_number: form.company_number || undefined });
  const needsForm = isProspect(client) && ["", "Unknown", "Other"].includes(client.legal_form || "");

  const band = scoreBand(form.lead_score === "" ? null : form.lead_score);
  const stage = client.sales_stage || (isProspect(client) ? "Targeted" : "");
  const days = sinceDays(client.stage_changed_at);
  const open = isProspect(client) && stage !== "Lost";

  return (
    <div className="space-y-4">
      {/* Stage bar */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className={`text-xs font-medium rounded px-2 py-1 ${stageClass[stage] || "bg-muted text-muted-foreground"}`}>{stage || "No stage"}</span>
        {days != null && <span className="text-xs text-muted-foreground">for {days} day{days === 1 ? "" : "s"}</span>}
        {stage === "Lost" && client.lost_reason && <span className="text-xs text-red-700">· {client.lost_reason}</span>}
        {client.won_at && <span className="text-xs text-green-700">· won {fmt(client.won_at)}</span>}
        {band && <span className={`text-xs border rounded px-2 py-0.5 ${bandClass[band]}`}>{band} lead</span>}
        <div className="ml-auto flex items-center gap-2 flex-wrap">
          {(isProspect(client) || stage === "Lost") && (
            <select value="" onChange={e => e.target.value && setStage(e.target.value)} disabled={!!busy}
              className="rounded-md bg-background border border-input text-foreground text-xs px-2 py-1.5 h-8">
              <option value="">Move to stage…</option>
              {SALES_STAGES.filter(s => s !== stage).map(s => <option key={s}>{s}</option>)}
            </select>
          )}
          {open && (
            <Button size="sm" variant="outline" className="h-8 text-xs text-red-600 border-red-200 hover:bg-red-50" onClick={() => setLosing(true)} disabled={!!busy}>
              <XCircle className="h-3.5 w-3.5 mr-1" /> Lost
            </Button>
          )}
          {(isProspect(client) || stage === "Lost") && (
            <Button size="sm" className="h-8 text-xs bg-green-600 hover:bg-green-700 text-white" onClick={markWon} disabled={!!busy}>
              {busy === "won" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Trophy className="h-3.5 w-3.5 mr-1" />} Mark as won
            </Button>
          )}
        </div>
      </div>

      {losing && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 flex items-end gap-2 flex-wrap">
          <div className="flex-1 min-w-48">
            <label className="text-xs font-medium text-red-700 mb-1 block">Why was it lost? *</label>
            <Select value={lostReason} onChange={setLostReason} options={LOST_REASONS} blank="Choose a reason…" />
          </div>
          <Button size="sm" className="h-9 bg-red-600 hover:bg-red-700 text-white" onClick={markLost} disabled={!lostReason || !!busy}>
            {busy === "lost" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Mark as lost"}
          </Button>
          <Button size="sm" variant="ghost" className="h-9" onClick={() => { setLosing(false); setLostReason(""); }}><Undo2 className="h-3.5 w-3.5" /></Button>
        </div>
      )}

      {needsForm && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
          <p className="text-sm text-amber-900 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
            <span><b>Set the legal form.</b> Until it's set, this prospect can't be sent marketing email or enrolled in a sequence.
              Ltd, LLP, PLC, charities and other corporate bodies can be emailed until they opt out; sole traders and partnerships need an opt-in.</span>
          </p>
          <div className="flex items-center gap-2 flex-wrap pl-6">
            <select value="" onChange={e => setLegalForm(e.target.value)} disabled={!!busy}
              className="rounded-md bg-background border border-input text-foreground text-xs px-2 h-8">
              <option value="">Choose legal form…</option>
              {LEGAL_FORMS.filter(f => !["Unknown", "Other"].includes(f)).map(f => <option key={f}>{f}</option>)}
            </select>
            {(form.company_number || client.company_number) && (
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={lookupLegalForm} disabled={!!busy}>
                {busy === "ch" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Building2 className="h-3.5 w-3.5 mr-1" />} Fill from Companies House
              </Button>
            )}
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {/* Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Field label="Legal form"><Select value={form.legal_form} onChange={v => set("legal_form", v)} options={LEGAL_FORMS} blank="Unknown" /></Field>
        <Field label="Company number"><Input className="h-9" value={form.company_number} onChange={e => set("company_number", e.target.value)} placeholder="e.g. 01234567" /></Field>
        <Field label="Segment"><Select value={form.segment} onChange={v => set("segment", v)} options={SEGMENTS} /></Field>
        <Field label="Lead source"><Select value={form.lead_source} onChange={v => set("lead_source", v)} options={LEAD_SOURCES} /></Field>
        <Field label="Lead score" hint="0 to 100"><Input className="h-9" type="number" min={0} max={100} value={form.lead_score} onChange={e => set("lead_score", e.target.value)} /></Field>
        <Field label="Staff" hint="best estimate"><Input className="h-9" type="number" min={0} value={form.staff_count} onChange={e => set("staff_count", e.target.value)} /></Field>
        <Field label="Miles from Hixon">
          <div className="flex gap-1.5">
            <Input className="h-9" type="number" min={0} step="0.1" value={form.distance_miles} onChange={e => set("distance_miles", e.target.value)} />
            <Button size="sm" variant="outline" className="h-9 px-2" title={client.postcode ? `Work out from ${client.postcode}` : "Add a postcode first"} onClick={distance} disabled={!client.postcode || !!busy}>
              {busy === "distance" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
            </Button>
          </div>
        </Field>
        <Field label="Current IT provider"><Input className="h-9" value={form.current_it_provider} onChange={e => set("current_it_provider", e.target.value)} /></Field>
        <Field label="Provider renewal month" hint="renewal-window call 90 days before">
          <select className="h-9 w-full rounded-md bg-background border border-input text-sm px-2" value={form.provider_renewal_month} onChange={e => set("provider_renewal_month", e.target.value === "" ? "" : Number(e.target.value))}>
            <option value="">Not known</option>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        </Field>
        <Field label="Sales owner" hint="email; gets the pipeline tasks"><Input className="h-9" type="email" value={form.sales_owner} onChange={e => set("sales_owner", e.target.value)} placeholder="default from Settings" /></Field>
        <Field label="Meeting" hint="prep task the working day before"><Input className="h-9" type="datetime-local" value={form.meeting_at} onChange={e => set("meeting_at", e.target.value)} /></Field>
        <Field label="SIC codes" hint="comma separated"><Input className="h-9" value={form.sic_codes} onChange={e => set("sic_codes", e.target.value)} placeholder="e.g. 69201, 70229" /></Field>
        <Field label="Last trigger"><Input className="h-9" value={form.last_trigger} onChange={e => set("last_trigger", e.target.value)} placeholder="e.g. New director" /></Field>
        <Field label="Trigger date"><Input className="h-9" type="date" value={String(form.last_trigger_at || "").slice(0, 10)} onChange={e => set("last_trigger_at", e.target.value)} /></Field>
        <div className="flex items-end">
          <Button size="sm" onClick={save} disabled={!dirty || !!busy} className="h-9 w-full">
            {busy === "save" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Save className="h-3.5 w-3.5 mr-1" />} Save sales details
          </Button>
        </div>
      </div>

      {/* History */}
      {history.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-1.5 flex items-center gap-1"><History className="h-3.5 w-3.5" /> Stage history</p>
          <ul className="text-xs space-y-1">
            {history.map(h => (
              <li key={h.id} className="flex items-center gap-2 flex-wrap">
                <span className="text-muted-foreground w-36">{fmt(h.changed_at)}</span>
                <span>{h.from_stage || "—"} → <span className={`rounded px-1.5 py-0.5 ${stageClass[h.to_stage] || ""}`}>{h.to_stage}</span></span>
                {h.lost_reason && <span className="text-red-700">({h.lost_reason})</span>}
                <span className="text-muted-foreground">by {h.changed_by || "system"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!OPEN_STAGES.includes(stage) && !isProspect(client) && stage !== "Lost" && stage !== "Won" && (
        <p className="text-xs text-muted-foreground">Set the client's status to Prospect to track them in the sales pipeline.</p>
      )}
    </div>
  );
}

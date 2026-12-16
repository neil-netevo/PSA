import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { ChevronDown, ChevronRight, Loader2, Phone, Printer, RefreshCw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";

const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";
const call = (action, extra = {}) => base44.functions.invoke("salesAssistant", { action, ...extra }).then(r => r.data);
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const OUTCOMES = ["Booked", "Call back", "Not now", "Not interested", "Wrong person", "No answer", "Voicemail left"];
const OUTCOME_CLS = { Booked: "bg-green-100 text-green-800", "Call back": "bg-blue-100 text-blue-800", "Not now": "bg-amber-100 text-amber-800", "Not interested": "bg-gray-100 text-gray-700", "Wrong person": "bg-violet-100 text-violet-800", "No answer": "bg-orange-100 text-orange-800", "Voicemail left": "bg-orange-100 text-orange-800" };
const REASON_CLS = { health_check: "bg-emerald-100 text-emerald-800", interested: "bg-green-100 text-green-800", engagement: "bg-blue-100 text-blue-800", proposal: "bg-amber-100 text-amber-800", stale: "bg-slate-100 text-slate-700", hot_trigger: "bg-red-100 text-red-700" };

function Brief({ b }) {
  if (!b) return <p className="text-xs text-muted-foreground">Brief not written yet.</p>;
  const row = (label, v) => v ? <p><span className="text-muted-foreground">{label}:</span> {v}</p> : null;
  return (
    <div className="text-sm space-y-1 bg-muted/30 border border-border rounded-md p-3">
      {row("Why now", b.why_now)}
      {row("What they've seen", b.what_they_have_seen)}
      {b.opener && <p className="italic">"{b.opener}"</p>}
      {(b.questions || []).length > 0 && <div><span className="text-muted-foreground">Ask:</span><ul className="list-disc ml-5">{b.questions.map((q, i) => <li key={i}>{q}</li>)}</ul></div>}
      {row("Likely objection", b.likely_objection)}
      {row("Goal", b.goal)}
      {b.source === "rules" && <p className="text-[11px] text-muted-foreground">Written from the call scripts without Claude{b.ai_error ? ` (${b.ai_error})` : ""}.</p>}
    </div>
  );
}

function CallRow({ it, i, onSaved }) {
  const [open, setOpen] = useState(i === 0 && !it.outcome);
  const [pending, setPending] = useState(null); // outcome needing a date
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [vm, setVm] = useState(it.outcome === "Voicemail left" && !it.voicemail_sent_at ? it.voicemail_email : null);
  const save = async (outcome, extra = {}) => {
    setBusy(true); setErr(null);
    try {
      const r = await call("outcome", { item_id: it.id, outcome, note, ...extra });
      setPending(null); setValue("");
      if (r.voicemail_email) setVm(r.voicemail_email);
      onSaved(r.item);
    } catch (e) { setErr(errOf(e)); }
    setBusy(false);
  };
  const pick = (o) => {
    if (o === "Booked" || o === "Call back") { setPending(o); setValue(""); return; }
    save(o);
  };
  const sendVm = async () => {
    setBusy(true); setErr(null);
    try { await call("send_voicemail_email", { item_id: it.id, text: vm.text, subject: vm.subject }); setVm(null); onSaved({ ...it, voicemail_sent_at: new Date().toISOString() }); }
    catch (e) { setErr(errOf(e)); }
    setBusy(false);
  };
  return (
    <div className={`bg-card border rounded-xl p-4 space-y-2 ${it.outcome ? "border-border opacity-80" : "border-border"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold w-6">{i + 1}</span>
        <button onClick={() => setOpen(o => !o)} className="text-muted-foreground">{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button>
        <Link to={`/clients/${it.client_id}`} className="font-medium text-foreground hover:underline">{it.client_name}</Link>
        <span className={`text-xs rounded px-2 py-0.5 ${REASON_CLS[it.reason] || ""}`}>{it.reason_label}</span>
        {it.attempts > 0 && <span className="text-xs text-orange-700">tried {it.attempts}x</span>}
        <a href={`tel:${String(it.phone || "").replace(/\s+/g, "")}`} className="ml-auto inline-flex items-center gap-1 rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-sm"><Phone className="h-4 w-4" />{it.phone}</a>
      </div>
      <p className="text-xs text-muted-foreground pl-14">{it.why}</p>
      {open && <div className="pl-14"><Brief b={it.brief} /></div>}
      {it.outcome ? (
        <p className="pl-14 text-sm"><span className={`text-xs rounded px-2 py-0.5 ${OUTCOME_CLS[it.outcome]}`}>{it.outcome}</span>
          {it.meeting_at ? ` ${new Date(it.meeting_at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
          {it.call_back_on ? ` on ${it.call_back_on}` : ""}{it.outcome_note ? ` · ${it.outcome_note}` : ""}{it.voicemail_sent_at ? " · follow-up email sent" : ""}</p>
      ) : (
        <div className="pl-14 space-y-2 print:hidden">
          <input className="w-full rounded-md border border-input bg-background px-2 py-1 text-sm" placeholder="Note (optional)" value={note} onChange={e => setNote(e.target.value)} />
          <div className="flex flex-wrap gap-1.5">
            {OUTCOMES.map(o => <Button key={o} size="sm" variant={o === "Booked" ? "default" : "outline"} disabled={busy} onClick={() => pick(o)}>{o}</Button>)}
          </div>
          {pending && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>{pending === "Booked" ? "Meeting date and time:" : "Call back on:"}</span>
              <input type={pending === "Booked" ? "datetime-local" : "date"} className="rounded-md border border-input bg-background px-2 py-1 text-sm" value={value} onChange={e => setValue(e.target.value)} />
              <Button size="sm" disabled={!value || busy} onClick={() => save(pending, pending === "Booked" ? { meeting_at: new Date(value).toISOString() } : { date: value })}>Save</Button>
              <Button size="sm" variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
            </div>
          )}
        </div>
      )}
      {vm && (
        <div className="pl-14 space-y-2 print:hidden">
          <p className="text-xs text-muted-foreground">Voicemail follow-up email to {vm.to}, sent only when you press Send ("{vm.greeting}," and your signature are added):</p>
          <input className="w-full rounded-md border border-input bg-background px-2 py-1 text-sm" value={vm.subject} onChange={e => setVm({ ...vm, subject: e.target.value })} />
          <textarea rows={3} className="w-full rounded-md border border-input bg-background px-2 py-1 text-sm" value={vm.text} onChange={e => setVm({ ...vm, text: e.target.value })} />
          <div className="flex gap-2">
            <Button size="sm" onClick={sendVm} disabled={busy || !vm.text.trim()}><Send className="h-4 w-4 mr-1" />Send</Button>
            <Button size="sm" variant="ghost" onClick={() => setVm(null)}>Don't send</Button>
          </div>
        </div>
      )}
      {err && <p className="pl-14 text-sm text-red-600">{err}</p>}
    </div>
  );
}

/** CRM → Call list: today's ranked calls with a brief for each and one-click outcomes. */
export default function CallListTab({ onCount }) {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const load = () => call("call_list").then(x => { setD(x); onCount?.(x.items.filter(i => !i.outcome).length); }).catch(e => setErr(errOf(e)));
  useEffect(() => { load(); }, []);
  const build = async (force) => {
    if (force && !window.confirm("Rebuild today's list? Calls with an outcome are kept.")) return;
    setBusy(true); setErr(null);
    try { const x = await call("build_call_list", { force }); setD(dd => ({ ...dd, items: x.items, date: x.date })); onCount?.(x.items.filter(i => !i.outcome).length); }
    catch (e) { setErr(errOf(e)); }
    setBusy(false);
  };
  if (!d) return err ? <p className="text-sm text-red-600">{err}</p> : <Loader2 className="h-5 w-5 animate-spin" />;
  const done = d.items.filter(i => i.outcome).length;
  const days = (d.call_days || []).map(n => DAYS[n]).join(" and ") || "no days";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground flex-1">
          {d.items.length ? `${d.items.length} call${d.items.length === 1 ? "" : "s"} for ${d.date}, ${done} done. Health Check follow-ups first, then replies, opens and clicks, proposals, follow-ups due and Hot prospects with a recent trigger.`
            : d.call_day ? "No list yet today. It's built at 06:30 on call-block days." : `Call blocks are on ${days} (Settings → Sales assistant). You can still build a list now.`}
        </p>
        <Button size="sm" variant="outline" onClick={() => build(!!d.items.length)} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <RefreshCw className="h-4 w-4 mr-1" />}{d.items.length ? "Rebuild" : "Build today's list"}</Button>
        {d.items.length > 0 && <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4 mr-1" />Print</Button>}
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      {d.items.map((it, i) => <CallRow key={it.id} it={it} i={i} onSaved={(n) => { setD(dd => { const items = dd.items.map(x => x.id === n.id ? { ...x, ...n } : x); onCount?.(items.filter(x => !x.outcome).length); return { ...dd, items }; }); }} />)}
    </div>
  );
}

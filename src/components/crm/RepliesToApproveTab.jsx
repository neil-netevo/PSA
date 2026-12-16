import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Check, Loader2, RefreshCw, Send, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";
const call = (action, extra = {}) => base44.functions.invoke("salesAssistant", { action, ...extra }).then(r => r.data);
const CAT = {
  interested: ["Interested", "bg-green-100 text-green-800"], question: ["Question", "bg-blue-100 text-blue-800"], not_now: ["Not now", "bg-amber-100 text-amber-800"],
  not_interested: ["Not interested", "bg-gray-100 text-gray-700"], wrong_person: ["Wrong person", "bg-violet-100 text-violet-800"], referral: ["Referral", "bg-violet-100 text-violet-800"],
  other: ["Other", "bg-gray-100 text-gray-700"],
};
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

function ReplyCard({ r, onDone }) {
  const [text, setText] = useState(r.draft || "");
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);
  const act = async (action, extra = {}) => {
    if (action === "send_reply" && !window.confirm(`Send this reply to ${r.from}?`)) return;
    setBusy(action); setErr(null);
    try { await call(action, { reply_id: r.id, ...extra }); onDone(); } catch (e) { setErr(errOf(e)); }
    setBusy(null);
  };
  const [label, cls] = CAT[r.category] || CAT.other;
  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`text-xs rounded px-2 py-0.5 ${cls}`}>{label}</span>
        <Link to={`/clients/${r.client_id}`} className="font-medium text-foreground hover:underline">{r.client_name}</Link>
        <span className="text-xs text-muted-foreground">{r.from} · {when(r.received_at)}{r.template_name ? ` · replied to "${r.template_name}"` : ""}</span>
      </div>
      {r.summary && <p className="text-sm text-muted-foreground">{r.summary}{r.actions?.length ? ` Done: ${r.actions.join(", ")}.` : ""}</p>}
      <div className="grid md:grid-cols-2 gap-3">
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-1">Their email: {r.subject}</p>
          <div className="text-sm whitespace-pre-wrap bg-muted/40 border border-border rounded-md p-2 max-h-64 overflow-auto">{r.text || "(no text)"}</div>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-1">Your reply (Claude's draft; "Hi name" and your signature are added)</p>
          <textarea rows={8} className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm" value={text} onChange={e => setText(e.target.value)} />
        </div>
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => act("send_reply", { text })} disabled={!!busy || !text.trim()}>{busy === "send_reply" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Send className="h-4 w-4 mr-1" />}Send</Button>
        <Button size="sm" variant="outline" onClick={() => act("discard_reply")} disabled={!!busy}><Trash2 className="h-4 w-4 mr-1" />Discard</Button>
        <Button size="sm" variant="ghost" onClick={() => act("retriage")} disabled={!!busy} title="Ask Claude to read it again">{busy === "retriage" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <RefreshCw className="h-4 w-4 mr-1" />}Read again</Button>
      </div>
    </div>
  );
}

function LineRow({ x, onDone }) {
  const [line, setLine] = useState(x.line);
  const [busy, setBusy] = useState(false);
  const act = async (action) => { setBusy(true); try { await call(action, { client_id: x.client_id, line }); onDone(); } catch (e) { alert(errOf(e)); } setBusy(false); };
  return (
    <div className="bg-card border border-border rounded-xl p-3 space-y-2">
      <div className="text-sm"><Link to={`/clients/${x.client_id}`} className="font-medium hover:underline">{x.company}</Link> <span className="text-xs text-muted-foreground">{[x.town, x.segment].filter(Boolean).join(" · ")}</span></div>
      <p className="text-xs text-violet-700">Trigger: {x.trigger}</p>
      <input className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm" value={line} onChange={e => setLine(e.target.value)} />
      <div className="flex gap-2">
        <Button size="sm" onClick={() => act("approve_line")} disabled={busy || !line.trim()}><Check className="h-4 w-4 mr-1" />Approve</Button>
        <Button size="sm" variant="outline" onClick={() => act("discard_line")} disabled={busy}>Use the normal opening</Button>
      </div>
    </div>
  );
}

/** CRM → Replies to approve: Claude's drafted answers to prospect replies, opening lines, and replies it couldn't read. */
export default function RepliesToApproveTab({ onCount }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const load = () => call("approvals").then(x => { setD(x); onCount?.(x.replies.length + x.opening_lines.length); }).catch(e => setErr(errOf(e)));
  useEffect(() => { load(); }, []);
  if (err) return <p className="text-sm text-red-600">{err}</p>;
  if (!d) return <Loader2 className="h-5 w-5 animate-spin" />;
  const markRead = async (id) => { await call("mark_read", { reply_id: id }).catch(() => {}); load(); };
  const reread = async (id) => { await call("retriage", { reply_id: id }).catch(e => alert(errOf(e))); load(); };
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground flex items-center gap-1"><Sparkles className="h-4 w-4" />Claude reads each reply to your prospect emails, does the routine step (stage, call task, re-contact date) and drafts an answer. Nothing is sent until you press Send.</p>
      <section className="space-y-3">
        <h2 className="font-semibold text-foreground">Replies ({d.replies.length})</h2>
        {d.replies.length === 0 && <p className="text-sm text-muted-foreground">No replies waiting.</p>}
        {d.replies.map(r => <ReplyCard key={r.id} r={r} onDone={load} />)}
      </section>
      {d.unclassified.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold text-foreground">Read these yourself ({d.unclassified.length})</h2>
          {d.unclassified.map(r => (
            <div key={r.id} className="bg-card border border-border rounded-xl p-3 text-sm flex flex-wrap items-center gap-2">
              <Link to={`/clients/${r.client_id}`} className="font-medium hover:underline">{r.client_name || r.from}</Link>
              <span className="text-muted-foreground flex-1 min-w-[200px]">{r.subject}: {r.snippet}{r.ai_error ? ` (${r.ai_error})` : ""}</span>
              <Button size="sm" variant="ghost" onClick={() => reread(r.id)}>Read again</Button>
              <Button size="sm" variant="outline" onClick={() => markRead(r.id)}>Done</Button>
            </div>
          ))}
        </section>
      )}
      <section className="space-y-2">
        <h2 className="font-semibold text-foreground">Opening lines ({d.opening_lines.length})</h2>
        <p className="text-xs text-muted-foreground">For prospects added by CSV import. Until you approve one, their first email uses the normal opening.</p>
        {d.opening_lines.length === 0 && <p className="text-sm text-muted-foreground">None waiting.</p>}
        <div className="grid md:grid-cols-2 gap-3">{d.opening_lines.map(x => <LineRow key={x.client_id} x={x} onDone={load} />)}</div>
      </section>
    </div>
  );
}

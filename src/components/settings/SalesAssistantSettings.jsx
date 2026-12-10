import { Fragment, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { AlertTriangle, FilePlus2, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";
const call = (action, extra = {}) => base44.functions.invoke("salesAssistant", { action, ...extra }).then(r => r.data);
const DAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"]];
const JOBS = { opening_line: "Opening lines", reply_triage: "Reading replies", call_brief: "Call briefs", weekly_learning: "Weekly learning" };
const gbp = (n) => `£${Number(n || 0).toFixed(2)}`;

/** Settings → Sales Assistant (Spec 7): call blocks, the Claude monthly cap, call scripts, and what Claude has cost. */
export default function SalesAssistantSettings() {
  const [s, setS] = useState(null);
  const [info, setInfo] = useState(null);
  const [logs, setLogs] = useState([]);
  const [perf, setPerf] = useState(null);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = () => {
    call("settings").then(d => { setS(d.settings); setInfo(d); }).catch(e => setMsg({ error: true, text: errOf(e) }));
    call("usage", { limit: 30 }).then(d => setLogs(d.logs)).catch(() => {});
    call("template_performance").then(d => setPerf(d.rows)).catch(() => setPerf([]));
  };
  useEffect(load, []);
  const save = async () => {
    setBusy("save"); setMsg(null);
    try { const r = await call("save_settings", { settings: s }); setS(r.settings); setMsg({ text: "Saved." }); }
    catch (e) { setMsg({ error: true, text: errOf(e) }); }
    setBusy(null);
  };
  const starter = async () => {
    if (!window.confirm("Add the starter prospect emails (4 sequences and the partner email) as templates, switched off for review?")) return;
    setBusy("starter"); setMsg(null);
    try { const r = await call("load_starter"); setMsg({ text: `${r.created.length} templates added${r.skipped.length ? `, ${r.skipped.length} already there` : ""}. Review them in Campaigns → Templates, switch them on and add them to the sequences.` }); }
    catch (e) { setMsg({ error: true, text: errOf(e) }); }
    setBusy(null);
  };
  const showLog = async (id) => { if (open?.id === id) { setOpen(null); return; } const d = await call("usage_log", { id }).catch(() => null); setOpen(d?.log || null); };
  if (!s) return msg ? <p className="text-sm text-red-600">{msg.text}</p> : <Loader2 className="h-4 w-4 animate-spin" />;
  const spend = info?.spend || { gbp: 0, calls: 0, by_job: {} };
  const field = (label, hint, el) => (
    <div className="grid grid-cols-[1fr_220px] gap-3 items-center">
      <div><p className="text-sm font-medium text-foreground">{label}</p>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>{el}
    </div>
  );
  return (
    <div className="space-y-5 max-w-3xl">
      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div>
          <h2 className="font-semibold text-foreground">Sales assistant</h2>
          <p className="text-sm text-muted-foreground">Claude writes opening lines, reads prospect replies and drafts answers, and prepares a call list with a brief per call. You approve anything that goes out under your name.</p>
          {info && !info.ai_configured && <p className="text-xs text-amber-600 mt-1 flex items-center gap-1"><AlertTriangle className="h-3 w-3" />ANTHROPIC_API_KEY isn't set on the server, so Claude is off. Call lists still work, with briefs from the scripts.</p>}
        </div>
        {field("Call-block days", "The call list is built at 06:30 and emailed at 07:30", (
          <div className="flex gap-1">{DAYS.map(([n, l]) => (
            <button key={n} type="button" onClick={() => setS({ ...s, call_days: s.call_days.includes(n) ? s.call_days.filter(x => x !== n) : [...s.call_days, n].sort() })}
              className={`px-2 py-1 rounded border text-xs ${s.call_days.includes(n) ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"}`}>{l}</button>
          ))}</div>
        ))}
        {field("Calls per block", "About 10 minutes each", <Input type="number" min="1" max="40" value={s.call_cap} onChange={e => setS({ ...s, call_cap: e.target.value })} />)}
        {field("Monthly Claude cap (£)", "When reached, opening lines and the weekly paragraph pause until next month. Reading replies and call briefs carry on.", <Input type="number" min="0" step="1" value={s.monthly_cap_gbp} onChange={e => setS({ ...s, monthly_cap_gbp: e.target.value })} />)}
        {field("Morning summary to", "Blank: the default task owner (Sales Targets), else admins", <Input placeholder="neil@…" value={s.summary_to || ""} onChange={e => setS({ ...s, summary_to: e.target.value })} />)}
        {field("Voicemail email subject", null, <Input value={s.voicemail_subject} onChange={e => setS({ ...s, voicemail_subject: e.target.value })} />)}
        <div>
          <p className="text-sm font-medium text-foreground">Voicemail email</p>
          <p className="text-xs text-muted-foreground">{"{topic}"} becomes "the email I sent", "your readiness check", "the proposal" or "your IT".</p>
          <textarea rows={2} className="w-full mt-1 rounded-md border border-input bg-background px-2 py-1.5 text-sm" value={s.voicemail_body} onChange={e => setS({ ...s, voicemail_body: e.target.value })} />
        </div>
        <div>
          <p className="text-sm font-medium text-foreground">Call script library</p>
          <p className="text-xs text-muted-foreground">Claude adapts these for each call brief.</p>
          <textarea rows={14} className="w-full mt-1 rounded-md border border-input bg-background px-2 py-1.5 text-xs font-mono" value={s.call_scripts} onChange={e => setS({ ...s, call_scripts: e.target.value })} />
          <button type="button" className="text-xs text-primary hover:underline" onClick={() => setS({ ...s, call_scripts: info.defaults.call_scripts })}>Reset to the starter scripts</button>
        </div>
        {msg && <p className={`text-sm ${msg.error ? "text-red-600" : "text-green-600"}`}>{msg.text}</p>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={save} disabled={!!busy}>{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}Save</Button>
          <Button variant="outline" onClick={starter} disabled={!!busy}>{busy === "starter" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <FilePlus2 className="h-4 w-4 mr-1" />}Add starter email templates</Button>
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <h2 className="font-semibold text-foreground">Sequence emails by segment (last 6 months)</h2>
        {!perf ? <Loader2 className="h-4 w-4 animate-spin" /> : !perf.length ? <p className="text-xs text-muted-foreground">No sequence emails sent yet.</p> : (
          <table className="w-full text-xs">
            <thead><tr className="text-left text-muted-foreground border-b border-border"><th className="py-1">Template</th><th>Segment</th><th>Sent</th><th>Opened</th><th>Clicked</th><th>Replied</th></tr></thead>
            <tbody>{perf.map(r => {
              const p = (n) => (r.sent ? `${n} (${Math.round((n / r.sent) * 100)}%)` : n);
              return <tr key={`${r.template}|${r.segment}`} className="border-b border-border"><td className="py-1">{r.template}</td><td>{r.segment}</td><td>{r.sent}</td><td>{p(r.opened)}</td><td>{p(r.clicked)}</td><td>{p(r.replied)}</td></tr>;
            })}</tbody>
          </table>
        )}
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <h2 className="font-semibold text-foreground">Claude this month</h2>
        <p className="text-sm">{gbp(spend.gbp)} of {gbp(s.monthly_cap_gbp)} · {spend.calls} call{spend.calls === 1 ? "" : "s"}</p>
        <div className="h-2 bg-muted rounded"><div className={`h-2 rounded ${spend.gbp >= s.monthly_cap_gbp ? "bg-red-500" : "bg-primary"}`} style={{ width: `${Math.min(100, s.monthly_cap_gbp ? (spend.gbp / s.monthly_cap_gbp) * 100 : 0)}%` }} /></div>
        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">{Object.entries(spend.by_job || {}).map(([k, v]) => <span key={k}>{JOBS[k] || k}: {v.calls} · {gbp(v.gbp)}</span>)}</div>
        <table className="w-full text-xs">
          <thead><tr className="text-left text-muted-foreground border-b border-border"><th className="py-1">When</th><th>Job</th><th>Tokens in / out</th><th>Cost</th><th>Result</th></tr></thead>
          <tbody>
            {logs.map(l => (
              <Fragment key={l.id}>
                <tr className="border-b border-border cursor-pointer hover:bg-muted/40" onClick={() => showLog(l.id)}>
                  <td className="py-1">{new Date(l.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                  <td>{JOBS[l.job] || l.job}</td><td>{l.input_tokens} / {l.output_tokens}</td><td>{gbp(l.cost_gbp)}</td>
                  <td className={l.error ? "text-red-600" : ""}>{l.error || l.stop_reason}</td>
                </tr>
                {open?.id === l.id && (
                  <tr><td colSpan={5} className="p-2">
                    <p className="font-medium">Prompt</p><pre className="whitespace-pre-wrap bg-muted/40 p-2 rounded max-h-64 overflow-auto">{open.prompt}</pre>
                    <p className="font-medium mt-2">Response</p><pre className="whitespace-pre-wrap bg-muted/40 p-2 rounded max-h-64 overflow-auto">{open.response || "—"}</pre>
                  </td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
        {!logs.length && <p className="text-xs text-muted-foreground">No Claude calls yet.</p>}
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Wrench, Loader2, ShieldCheck, Undo2, CheckCircle2, SkipForward, Clock, Pencil, Plus, RefreshCw, Download, AlertTriangle, Hand, Play, Flag,
} from "lucide-react";

const call = async (payload) => {
  const r = await base44.functions.invoke("networkTools", payload);
  if (r.data?.error) throw new Error(r.data.error);
  return r.data;
};
const msg = (e) => e?.response?.data?.error || e?.message || String(e);
const fmt = (iso) => iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const val = (v) => v === undefined || v === null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);
const TERMINAL = ["cleared", "kept", "skipped", "rolled_back", "failed"];
const ST = {
  proposed: ["Waiting", "bg-slate-50 text-slate-600 border-slate-200"],
  in_progress: ["Technician working", "bg-blue-50 text-blue-700 border-blue-200"],
  applying: ["Applying", "bg-blue-50 text-blue-700 border-blue-200"],
  verifying: ["Checking", "bg-amber-50 text-amber-800 border-amber-300"],
  cleared: ["Cleared", "bg-emerald-50 text-emerald-700 border-emerald-200"],
  kept: ["Kept (not cleared)", "bg-teal-50 text-teal-700 border-teal-200"],
  skipped: ["Skipped", "bg-slate-50 text-slate-500 border-slate-200"],
  rolled_back: ["Undone", "bg-violet-50 text-violet-700 border-violet-200"],
  failed: ["Failed", "bg-red-50 text-red-700 border-red-200"],
};
const RISK = { low: "text-emerald-700", medium: "text-amber-700", high: "text-red-700" };
const KIND = { config: "Settings change (undoable)", action: "Device action (no undo)", manual: "Manual work by technician" };
const Pill = ({ s }) => <span className={`px-1.5 py-0.5 rounded border text-[11px] whitespace-nowrap ${ST[s]?.[1] || ""}`}>{ST[s]?.[0] || s}</span>;

function Countdown({ until }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const ms = new Date(until).getTime() - now;
  if (ms <= 0) return <span className="font-semibold text-red-700">undoing now…</span>;
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
  return <span className={`font-semibold tabular-nums ${ms < 120000 ? "text-red-700" : "text-amber-800"}`}>{m}:{String(s).padStart(2, "0")}</span>;
}

function StartDialog({ session, open, onClose, onCreated, onOpenSession }) {
  const [where, setWhere] = useState("on_site");
  const [contact, setContact] = useState("");
  const [minutes, setMinutes] = useState(10);
  const [refresh, setRefresh] = useState(!session.ai_analysis);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const active = session.status === "active";
  const go = async () => {
    setBusy(true); setErr("");
    try { const r = await call({ action: "fix_create", session_id: session.id, presence: { where, contact, confirm }, auto_undo_minutes: minutes, refresh_analysis: refresh }); onCreated(r.plan); }
    catch (e) { setErr(msg(e)); }
    setBusy(false);
  };
  const startFixSession = async () => {
    setBusy(true); setErr("");
    try {
      const r = await call({ action: "start", connection_id: session.connection_id, hours: 2, interval_minutes: 1, allow_actions: false, title: `${session.connection_name} — fixes ${new Date().toLocaleDateString("en-GB")}`, notes: `Fix session following "${session.title}".\n${session.notes || ""}`.slice(0, 3900) });
      onOpenSession(r.session.id);
    } catch (e) { setErr(msg(e)); }
    setBusy(false);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Wrench className="h-5 w-5" /> Fix issues one at a time</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <ol className="list-decimal pl-5 space-y-1 text-muted-foreground">
            <li>The whole site configuration is backed up first (passwords left out).</li>
            <li>The AI proposes one step per problem, lowest risk first.</li>
            <li>You approve each step. Before a settings change, the values it replaces are saved.</li>
            <li>You watch the result and confirm the problem has cleared, or undo it. <span className="text-foreground">A change you don't confirm in time is undone automatically.</span></li>
            <li>Only then does the next step unlock.</li>
          </ol>
          {!active ? (
            <div className="border rounded-lg p-3 bg-amber-50 text-amber-900 space-y-2">
              <p>Monitoring has finished for this session, so changes couldn't be watched. Start a 2-hour fix session for this site (checks every minute), then start the fixes from there.</p>
              <Button size="sm" disabled={busy} onClick={startFixSession}>{busy ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Play className="h-4 w-4 mr-1" />} Start fix session</Button>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Technician</p>
                <label className="flex gap-2 items-center"><input type="radio" checked={where === "on_site"} onChange={() => setWhere("on_site")} /> On site</label>
                <label className="flex gap-2 items-center"><input type="radio" checked={where === "remote"} onChange={() => setWhere("remote")} /> Remote, with someone on site</label>
                {where === "remote" && <Input placeholder="Name of the person on site" value={contact} onChange={(e) => setContact(e.target.value)} />}
              </div>
              <label className="flex gap-2 items-center">Undo a settings change automatically if not confirmed within
                <select className="h-8 rounded-md border border-input bg-background px-2" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
                  {[5, 10, 15, 20, 30].map((m) => <option key={m} value={m}>{m} min</option>)}
                </select>
              </label>
              {session.ai_analysis && <label className="flex gap-2 items-center"><input type="checkbox" checked={refresh} onChange={(e) => setRefresh(e.target.checked)} /> Re-run the AI analysis first (last run {fmt(session.ai_analysis.at)})</label>}
              <label className="flex gap-2 items-start border rounded-md p-2"><input type="checkbox" className="mt-1" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> <span>I'm the technician for this work. I'll stay present, approve each change, and watch it until it's confirmed or undone.</span></label>
              {err && <p className="text-red-600">{err}</p>}
              <div className="flex justify-end gap-2">
                <Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
                <Button disabled={busy || !confirm || (where === "remote" && !contact.trim())} onClick={go}>{busy ? <><Loader2 className="h-4 w-4 animate-spin mr-1" /> Backing up and planning…</> : <><ShieldCheck className="h-4 w-4 mr-1" /> Back up and make plan</>}</Button>
              </div>
            </>
          )}
          {!active && err && <p className="text-red-600">{err}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function StepEditor({ step, doc, onClose, onSave }) {
  const init = step?.id
    ? { title: step.title, problem: step.problem, kind: step.kind, change: step.change, action: step.action ? { type: step.action.type, device: step.action.device_id, port_idx: step.action.port_idx, mac: step.action.mac } : undefined, instructions: step.instructions, why: step.why, risk: step.risk, disruption: step.disruption, verify: step.verify, issue_keys: step.issue_keys }
    : { title: "", problem: "", kind: "manual", instructions: "", why: "", risk: "low", disruption: "", verify: "", issue_keys: [] };
  const [txt, setTxt] = useState(JSON.stringify(init, null, 2));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!step) return null;
  const save = async () => {
    let v; try { v = JSON.parse(txt); } catch { setErr("Not valid JSON"); return; }
    setBusy(true); setErr("");
    try { await onSave(v); } catch (e) { setErr(msg(e)); }
    setBusy(false);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{step.id ? `Edit step ${step.n}` : "Add a step"}</DialogTitle></DialogHeader>
        <div className="space-y-2 text-sm">
          <Textarea rows={16} className="font-mono text-xs" value={txt} onChange={(e) => setTxt(e.target.value)} />
          <details><summary className="cursor-pointer text-xs text-muted-foreground">What can be changed</summary><pre className="text-[11px] whitespace-pre-wrap bg-muted p-2 rounded">{doc}</pre></details>
          <p className="text-xs text-muted-foreground">It's checked against the live settings when saved; anything that can't be done automatically becomes a manual step.</p>
          {err && <p className="text-red-600">{err}</p>}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy} onClick={save}>{busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />} Save</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function StepCard({ step, current, issues, autoMin, busy, run }) {
  const targets = (step.issue_keys || []).map((k) => issues.find((i) => i.key === k) || { key: k, title: k, gone: true });
  const isBusy = (k) => busy === `${k}:${step.id}`;
  const B = ({ k, children, ...p }) => <Button size="sm" disabled={!!busy} {...p}>{isBusy(k) ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}{children}</Button>;
  const waiting = step.status === "proposed" && !current;
  return (
    <div className={`border rounded-lg p-3 space-y-2 ${current ? "border-primary ring-1 ring-primary/30" : ""} ${waiting ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap gap-2 items-start">
        <span className="h-6 w-6 shrink-0 rounded-full bg-muted text-xs font-semibold flex items-center justify-center">{step.n}</span>
        <div className="flex-1 min-w-[200px]">
          <p className="font-semibold">{step.title}</p>
          <p className="text-xs text-muted-foreground">{KIND[step.kind]} · risk <span className={RISK[step.risk]}>{step.risk}</span>{step.target?.label ? ` · ${step.target.label}` : ""}{step.proposed_by ? ` · proposed by ${step.proposed_by}` : ""}</p>
        </div>
        <Pill s={step.status} />
      </div>
      {step.problem && <p className="text-sm"><span className="text-muted-foreground">Problem: </span>{step.problem}</p>}
      {step.why && <p className="text-sm"><span className="text-muted-foreground">Why this fix: </span>{step.why}</p>}
      {step.disruption && <p className="text-sm"><span className="text-muted-foreground">Users will notice: </span>{step.disruption}</p>}
      {step.instructions && <p className="text-sm whitespace-pre-wrap bg-muted/40 rounded p-2"><Hand className="h-3.5 w-3.5 inline mr-1" />{step.instructions}</p>}
      {step.note && <p className="text-xs text-amber-800 flex gap-1"><AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {step.note}</p>}
      {(step.backup?.diff || step.diff)?.length > 0 && (
        <table className="text-xs w-full max-w-xl">
          <thead><tr className="text-muted-foreground text-left"><th className="font-normal pr-2">Setting</th><th className="font-normal pr-2">Now / before</th><th className="font-normal">Change to</th></tr></thead>
          <tbody>{(step.backup?.diff || step.diff).map((d, i) => <tr key={i}><td className="pr-2">{d.field}</td><td className="pr-2 font-mono">{val(d.from)}</td><td className="font-mono font-semibold">{val(d.to)}</td></tr>)}</tbody>
        </table>
      )}
      {step.kind === "action" && step.action && <p className="text-xs font-mono">{step.action.label}{step.action.type === "upgrade_device" ? " — firmware can't be rolled back from here" : ""}</p>}
      {targets.length > 0 && (
        <div className="flex flex-wrap gap-1 text-[11px]">
          <span className="text-muted-foreground">Should clear:</span>
          {targets.map((i) => <span key={i.key} className={`px-1.5 py-0.5 rounded border ${i.gone || i.resolved_at ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-amber-50 text-amber-800 border-amber-200"}`}>{i.title}: {i.gone || i.resolved_at ? "clear" : "still showing"}</span>)}
        </div>
      )}
      {step.verify && <p className="text-xs text-muted-foreground">How to check: {step.verify}</p>}

      {step.status === "verifying" && (
        <div className="rounded-md bg-amber-50 border border-amber-200 p-2 space-y-2 text-sm text-amber-900">
          {step.kind === "config" && step.applied_confirmed === false && <p className="text-red-700 font-medium">The console doesn't show the new values: {(step.applied_mismatches || []).join("; ")}. Undo is recommended.</p>}
          {step.revert_at ? <p>Applied {fmt(step.applied_at)}. Watch the site, then confirm. Undoes itself in <Countdown until={step.revert_at} /> if not confirmed.</p>
            : <p>Done {fmt(step.applied_at)}. Watch the site, then confirm the result.{step.kind !== "config" ? " This step can't be undone from here." : ""}</p>}
          <div className="flex flex-wrap gap-1.5">
            <B k="cleared" onClick={() => run("cleared", step, { action: "fix_confirm", outcome: "cleared", note: prompt("Note (optional): what you checked", "") ?? "" })}><CheckCircle2 className="h-4 w-4 mr-1" /> Problem cleared — keep</B>
            <B k="kept" variant="outline" onClick={() => { const n = prompt("Keep the change although the problem hasn't cleared. Why?"); if (n) run("kept", step, { action: "fix_confirm", outcome: "kept", note: n }); }}>Keep, not cleared…</B>
            {step.kind === "config" && <B k="undo" variant="destructive" onClick={() => { const r = prompt("Undo this change. Reason:", "Made things worse"); if (r !== null) run("undo", step, { action: "fix_undo", reason: r }); }}><Undo2 className="h-4 w-4 mr-1" /> Undo</B>}
            {step.revert_at && <B k="extend" variant="ghost" onClick={() => run("extend", step, { action: "fix_extend", minutes: autoMin })}><Clock className="h-4 w-4 mr-1" /> +{autoMin} min</B>}
          </div>
        </div>
      )}
      {step.status === "in_progress" && (
        <div className="flex flex-wrap gap-1.5">
          <B k="done" onClick={() => run("done", step, { action: "fix_manual_done", note: prompt("What was done?", "") ?? "" })}><CheckCircle2 className="h-4 w-4 mr-1" /> Done — check it</B>
          <B k="skip" variant="ghost" onClick={() => { const r = prompt("Skip this step. Reason:"); if (r !== null) run("skip", step, { action: "fix_skip", reason: r }); }}><SkipForward className="h-4 w-4 mr-1" /> Skip</B>
        </div>
      )}
      {step.status === "proposed" && current && (
        <div className="flex flex-wrap gap-1.5">
          <B k="approve" onClick={() => {
            const what = step.kind === "config" ? `Change ${step.target?.label}:\n${(step.diff || []).map((d) => `  ${d.field}: ${val(d.from)} → ${val(d.to)}`).join("\n")}\n\nThe current values are saved first. It undoes itself in ${autoMin} minutes unless you confirm it.`
              : step.kind === "action" ? `${step.action?.label}\n\nThis can't be undone from here.${step.disruption ? `\nUsers will notice: ${step.disruption}` : ""}` : "Start this manual step now?";
            if (confirm(`Approve step ${step.n}: ${step.title}\n\n${what}`)) run("approve", step, { action: "fix_approve" });
          }}><ShieldCheck className="h-4 w-4 mr-1" /> {step.kind === "manual" ? "Approve and start" : "Approve and apply"}</B>
          <B k="edit" variant="outline" onClick={() => run("edit", step, null)}><Pencil className="h-4 w-4 mr-1" /> Edit</B>
          <B k="skip" variant="ghost" onClick={() => { const r = prompt("Skip this step. Reason:"); if (r !== null) run("skip", step, { action: "fix_skip", reason: r }); }}><SkipForward className="h-4 w-4 mr-1" /> Skip</B>
        </div>
      )}
      {(["cleared", "kept"].includes(step.status)) && step.kind === "config" && (
        <div className="flex flex-wrap gap-1.5 items-center text-xs text-muted-foreground">
          <span>{ST[step.status][0]} by {step.confirmed_by_name || step.confirmed_by} {fmt(step.confirmed_at)}{step.confirm_note ? ` — ${step.confirm_note}` : ""}</span>
          <B k="undo" variant="ghost" className="h-7 text-xs" onClick={() => { const r = prompt("Put this change back to how it was. Reason:"); if (r) run("undo", step, { action: "fix_undo", reason: r }); }}><Undo2 className="h-3.5 w-3.5 mr-1" /> Undo later</B>
        </div>
      )}
      {(["cleared", "kept"].includes(step.status)) && step.kind !== "config" && <p className="text-xs text-muted-foreground">{ST[step.status][0]} by {step.confirmed_by_name || step.confirmed_by} {fmt(step.confirmed_at)}{step.confirm_note ? ` — ${step.confirm_note}` : ""}</p>}
      {step.status === "rolled_back" && <p className="text-xs text-violet-700">Undone {fmt(step.rolled_back_at)} by {step.rolled_back_by}: {step.undo_reason}{step.undo_confirmed === false ? ` (console check: ${(step.undo_mismatches || []).join("; ")})` : ""}</p>}
      {step.status === "failed" && <p className="text-xs text-red-700">{step.error}</p>}
      {step.undo_error && <p className="text-xs text-red-700 font-medium">Undo failed: {step.undo_error}. Values to restore: <span className="font-mono">{JSON.stringify(step.backup?.undo)}</span></p>}
    </div>
  );
}

/** Guided, one-at-a-time fixes for a monitoring session. */
export default function FixPlanPanel({ session, onOpenSession, onChanged }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [starting, setStarting] = useState(false);
  const [editing, setEditing] = useState(null);
  const [showLog, setShowLog] = useState(false);

  const load = useCallback(() => call({ action: "fix_get", session_id: session.id, connection_id: session.connection_id }).then(setD).catch((e) => setErr(msg(e))), [session.id, session.connection_id]);
  const plan = d?.plan;
  const live = plan?.steps?.some((s) => ["verifying", "in_progress", "applying"].includes(s.status));
  useEffect(() => { load(); const t = setInterval(load, live ? 10_000 : 60_000); return () => clearInterval(t); }, [load, live]);

  const act = async (key, payload) => {
    setBusy(key); setErr("");
    try { const r = await call({ plan_id: plan?.id, ...payload }); if (r.errors?.length) setErr(r.errors.join("; ")); await load(); onChanged?.(); }
    catch (e) { setErr(msg(e)); await load(); }
    setBusy("");
  };
  const run = (k, step, payload) => {
    if (!payload) { setEditing(step); return; }
    act(`${k}:${step.id}`, { step_id: step.id, ...payload });
  };
  const backup = async () => {
    try { const r = await call({ action: "fix_backup", plan_id: plan.id }); window.open(r.url, "_blank"); } catch (e) { setErr(msg(e)); }
  };

  if (!d) return null;
  if (!plan || (plan.status !== "active" && !plan.steps?.length)) {
    return (
      <div className="bg-card border border-border rounded-xl p-4 flex flex-wrap gap-3 items-center">
        <Wrench className="h-5 w-5 text-primary" />
        <div className="flex-1 min-w-[220px]">
          <p className="font-semibold">Fix issues one at a time</p>
          <p className="text-xs text-muted-foreground">Full backup first, then one AI-proposed step per problem. You approve each change, confirm it's cleared or undo it, before the next. Unconfirmed changes undo themselves.</p>
          {d.other_active && <p className="text-xs text-amber-700 mt-1">Another fix plan is open for this site in a different session.</p>}
        </div>
        <Button onClick={() => setStarting(true)}><Wrench className="h-4 w-4 mr-1" /> Fix issues</Button>
        {err && <p className="text-sm text-red-600 w-full">{err}</p>}
        <StartDialog session={session} open={starting} onClose={() => setStarting(false)} onCreated={() => { setStarting(false); load(); onChanged?.(); }} onOpenSession={(id) => { setStarting(false); onOpenSession(id); }} />
      </div>
    );
  }

  const steps = plan.steps || [];
  const current = steps.find((s) => !TERMINAL.includes(s.status));
  const done = steps.filter((s) => TERMINAL.includes(s.status)).length;
  const issues = session.issues || [];
  const open = plan.status === "active";
  const autoMin = plan.auto_undo_minutes || 10;
  const changed = steps.filter((s) => s.kind === "config" && ["verifying", "cleared", "kept"].includes(s.status)).length;

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap gap-2 items-start">
        <Wrench className="h-5 w-5 text-primary mt-0.5" />
        <div className="flex-1 min-w-[220px]">
          <h3 className="font-semibold">Guided fixes <span className="text-sm font-normal text-muted-foreground">· {done} of {steps.length} steps done · {plan.status}</span></h3>
          <p className="text-xs text-muted-foreground">
            Technician {plan.technician_name || plan.technician} ({plan.presence?.where === "on_site" ? "on site" : `remote, with ${plan.presence?.contact} on site`}) · backup {fmt(plan.backup_at)} ({plan.backup_counts?.devices} devices, {plan.backup_counts?.wlans} Wi-Fi networks) · auto-undo after {autoMin} min
          </p>
          {session.status !== "active" && open && <p className="text-xs text-amber-700 mt-1">Monitoring has stopped: extend the session to carry on approving steps.</p>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" onClick={backup}><Download className="h-4 w-4 mr-1" /> Backup</Button>
          {open && <Button size="sm" variant="outline" disabled={!!busy || live} onClick={() => act("replan", { action: "fix_replan", refresh_analysis: confirm("Re-run the AI analysis on the latest data as well?") })}>{busy === "replan" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <RefreshCw className="h-4 w-4 mr-1" />} Re-plan remaining</Button>}
          {open && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => setEditing({ n: steps.length + 1 })}><Plus className="h-4 w-4 mr-1" /> Step</Button>}
          {changed > 0 && <Button size="sm" variant="destructive" disabled={!!busy} onClick={() => { const r = prompt(`Undo all ${changed} settings changes, newest first? Reason:`); if (r) act("undoall", { action: "fix_undo_all", reason: r }); }}>{busy === "undoall" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Undo2 className="h-4 w-4 mr-1" />} Undo all</Button>}
          {open && <Button size="sm" disabled={!!busy || live} onClick={() => { const left = steps.filter((s) => s.status === "proposed").length; if (confirm(left ? `${left} steps haven't been done. Finish the plan anyway?` : "Finish the fix plan?")) act("finish", { action: "fix_finish", status: "completed", summary: prompt("Summary (optional):", "") || "" }); }}><Flag className="h-4 w-4 mr-1" /> Finish</Button>}
          {!open && <Button size="sm" onClick={() => setStarting(true)}><Wrench className="h-4 w-4 mr-1" /> New plan</Button>}
        </div>
      </div>
      {plan.plan_notes && <p className="text-sm bg-muted/40 rounded p-2">{plan.plan_notes}</p>}
      {plan.summary && <p className="text-sm"><span className="text-muted-foreground">Outcome: </span>{plan.summary}</p>}
      {err && <p className="text-sm text-red-600">{err}</p>}
      {!steps.length && <p className="text-sm text-muted-foreground">The AI didn't propose any steps. Add one, or re-plan.</p>}
      <div className="space-y-2">
        {steps.map((s) => <StepCard key={s.id} step={s} current={open && current?.id === s.id} issues={issues} autoMin={autoMin} busy={busy} run={run} />)}
      </div>
      <button className="text-xs text-muted-foreground underline" onClick={() => setShowLog((v) => !v)}>{showLog ? "Hide" : "Show"} log ({(plan.log || []).length})</button>
      {showLog && <div className="text-xs space-y-0.5 max-h-64 overflow-y-auto font-mono">{(plan.log || []).slice().reverse().map((l, i) => <p key={i}><span className="text-muted-foreground">{fmt(l.at)}</span> {l.step ? `[${l.step}] ` : ""}{l.by}: {l.text}</p>)}</div>}
      {editing && <StepEditor step={editing} doc={d.change_doc} onClose={() => setEditing(null)} onSave={async (v) => {
        await call(editing.id ? { action: "fix_edit", plan_id: plan.id, step_id: editing.id, step: v } : { action: "fix_add", plan_id: plan.id, step: v });
        setEditing(null); await load();
      }} />}
      <StartDialog session={session} open={starting} onClose={() => setStarting(false)} onCreated={() => { setStarting(false); load(); }} onOpenSession={(id) => { setStarting(false); onOpenSession(id); }} />
    </div>
  );
}

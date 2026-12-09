import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Plus, Pencil, Trash2, Mail, Phone, Video, Linkedin, Loader2, Users, X, ArrowUp, ArrowDown, Pause, Play, Square, Reply, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";
const fmt = (d) => d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const call = async (action, payload = {}) => (await base44.functions.invoke("sequences", { action, ...payload })).data;
const STATUS = { Active: "bg-green-100 text-green-700", Paused: "bg-amber-100 text-amber-800", Completed: "bg-slate-100 text-slate-700", Stopped: "bg-red-100 text-red-700" };
const stepIcon = (s) => s.kind === "email" ? <Mail className="h-3.5 w-3.5" /> : s.task_method === "LinkedIn" ? <Linkedin className="h-3.5 w-3.5" /> : s.task_method === "Video Call" ? <Video className="h-3.5 w-3.5" /> : <Phone className="h-3.5 w-3.5" />;

/** Pause / Resume / Stop / Replied for one enrolment. Shared with the client record. */
export function EnrollmentActions({ e, onDone, compact = false }) {
  const [busy, setBusy] = useState(null);
  const run = async (action, payload) => {
    if (action === "stop" && !confirm(`Stop ${e.client_name} in "${e.sequence_name}"?`)) return;
    if (action === "replied" && !confirm(`Mark ${e.client_name} as replied? This stops the sequence, moves a prospect to Engaged and makes a follow-up task.`)) return;
    setBusy(action);
    try { await call(action, payload); onDone?.(); } catch (err) { alert(errOf(err)); }
    setBusy(null);
  };
  if (!["Active", "Paused"].includes(e.status)) return null;
  const B = ({ k, icon: I, label, payload, cls = "" }) => (
    <Button size="sm" variant="outline" className={`h-7 text-xs ${cls}`} disabled={!!busy} onClick={() => run(k, payload)} title={label}>
      {busy === k ? <Loader2 className="h-3 w-3 animate-spin" /> : <I className="h-3 w-3" />}{!compact && <span className="ml-1">{label}</span>}
    </Button>
  );
  return (
    <div className="flex gap-1.5">
      {e.status === "Active" ? <B k="pause" icon={Pause} label="Pause" payload={{ enrollment_id: e.id }} /> : <B k="resume" icon={Play} label="Resume" payload={{ enrollment_id: e.id }} />}
      <B k="stop" icon={Square} label="Stop" payload={{ enrollment_id: e.id }} cls="text-red-600 border-red-200" />
      <B k="replied" icon={Reply} label="Replied" payload={{ client_id: e.client_id }} cls="text-emerald-700 border-emerald-200" />
    </div>
  );
}

function SequenceModal({ sequence, templates, users, onClose, onSaved }) {
  const [s, setS] = useState(() => ({
    name: "", description: "", is_active: true, enrol_tag: "", window_days: [1, 2, 3, 4, 5], window_from: "08:00", window_until: "17:00", task_assignee: "",
    steps: [{ kind: "email", delay_days: 0, template_id: "" }], ...(sequence || {}),
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k, v) => setS(x => ({ ...x, [k]: v }));
  const setStep = (i, patch) => setS(x => ({ ...x, steps: x.steps.map((st, j) => j === i ? { ...st, ...patch } : st) }));
  const move = (i, d) => setS(x => { const a = [...x.steps]; const [it] = a.splice(i, 1); a.splice(i + d, 0, it); return { ...x, steps: a }; });
  const marketing = templates.filter(t => t.is_marketing === true && t.is_active !== false);
  let day = 0;

  const save = async () => {
    setSaving(true); setError("");
    try { await call("save", { sequence: s }); onSaved(); } catch (e) { setError(errOf(e)); }
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="font-semibold text-lg">{sequence?.id ? "Edit sequence" : "New sequence"}</h2>
          <div className="flex gap-2 items-center">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={saving || !s.name.trim()}>{saving ? "Saving…" : "Save"}</Button>
            <button onClick={onClose}><X className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
          {error && <p className="text-red-600">{error}</p>}
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className="text-xs text-muted-foreground">Name *</label><Input value={s.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Professional services intro" /></div>
            <div><label className="text-xs text-muted-foreground">Enrolment tag <span className="opacity-70">· adding it to a client enrols them</span></label><Input value={s.enrol_tag || ""} onChange={e => set("enrol_tag", e.target.value)} placeholder="e.g. seq-prof-services" /></div>
            <div className="sm:col-span-2"><label className="text-xs text-muted-foreground">Description</label><Input value={s.description || ""} onChange={e => set("description", e.target.value)} /></div>
            <div>
              <label className="text-xs text-muted-foreground">Sending window (UK time)</label>
              <div className="flex items-center gap-1.5 flex-wrap mt-1">
                {DAYS.map((d, i) => (
                  <button key={d} type="button" onClick={() => set("window_days", s.window_days.includes(i) ? s.window_days.filter(x => x !== i) : [...s.window_days, i].sort())}
                    className={`text-xs px-2 py-1 rounded border ${s.window_days.includes(i) ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"}`}>{d}</button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 mt-1.5">
                <Input type="time" className="w-28 h-8" value={s.window_from} onChange={e => set("window_from", e.target.value)} /> to
                <Input type="time" className="w-28 h-8" value={s.window_until} onChange={e => set("window_until", e.target.value)} />
              </div>
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Call tasks go to</label>
              <select value={s.task_assignee || ""} onChange={e => set("task_assignee", e.target.value)} className="w-full rounded-md bg-background border border-input text-sm px-3 py-2">
                <option value="">— me —</option>
                {users.map(u => <option key={u.id} value={u.email}>{u.full_name || u.email}</option>)}
              </select>
              <label className="flex items-center gap-2 mt-3 text-sm"><input type="checkbox" checked={s.is_active !== false} onChange={e => set("is_active", e.target.checked)} /> Active (off: everyone in it waits)</label>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold mb-2">Steps</p>
            <div className="space-y-2">
              {s.steps.map((st, i) => {
                day += i === 0 ? 0 : Number(st.delay_days) || 0;
                return (
                  <div key={i} className="rounded-lg border border-border p-3 flex gap-3 items-start">
                    <div className="text-xs text-muted-foreground w-14 pt-2">Day {day}</div>
                    <div className="flex-1 grid sm:grid-cols-[110px_90px_1fr] gap-2 items-start">
                      <select value={st.kind} onChange={e => setStep(i, { kind: e.target.value })} className="rounded-md bg-background border border-input text-sm px-2 py-1.5">
                        <option value="email">Email</option><option value="task">Task</option>
                      </select>
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        {i === 0 ? <span className="pt-2">at once</span> : <><Input type="number" min={0} className="h-8 w-14" value={st.delay_days ?? 0} onChange={e => setStep(i, { delay_days: e.target.value })} /> days</>}
                      </div>
                      {st.kind === "email" ? (
                        <select value={st.template_id || ""} onChange={e => setStep(i, { template_id: e.target.value, template_name: marketing.find(t => t.id === e.target.value)?.name })} className="rounded-md bg-background border border-input text-sm px-2 py-1.5">
                          <option value="">Pick a marketing template…</option>
                          {marketing.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="flex gap-2">
                            <select value={st.task_method || "Phone Call"} onChange={e => setStep(i, { task_method: e.target.value })} className="rounded-md bg-background border border-input text-sm px-2 py-1.5">
                              <option>Phone Call</option><option>Video Call</option><option>LinkedIn</option>
                            </select>
                            <Input className="h-8" value={st.task_title || ""} onChange={e => setStep(i, { task_title: e.target.value })} placeholder="Task title, e.g. Intro call" />
                          </div>
                          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={st.task_condition === "engaged_or_hot"} onChange={e => setStep(i, { task_condition: e.target.checked ? "engaged_or_hot" : null })} />
                            Only if they opened 2+ times or clicked, or score band Hot</label>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1">
                      <button disabled={i === 0} onClick={() => move(i, -1)} className="disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                      <button disabled={i === s.steps.length - 1} onClick={() => move(i, 1)} className="disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                      <button onClick={() => setS(x => ({ ...x, steps: x.steps.filter((_, j) => j !== i) }))} className="text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex gap-2 mt-2">
              <Button size="sm" variant="outline" onClick={() => set("steps", [...s.steps, { kind: "email", delay_days: 3, template_id: "" }])}><Mail className="h-3.5 w-3.5 mr-1" /> Add email</Button>
              <Button size="sm" variant="outline" onClick={() => set("steps", [...s.steps, { kind: "task", delay_days: 1, task_method: "Phone Call", task_title: "Follow-up call" }])}><Phone className="h-3.5 w-3.5 mr-1" /> Add task</Button>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Delays count from when the previous email actually went. Emails still follow Settings → Timing: the daily cap and the minimum gap between
              marketing emails can push a step later. Only marketing templates (with the unsubscribe footer) can be used.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function EnrolAudienceModal({ sequence, audiences, onClose, onDone }) {
  const [audienceId, setAudienceId] = useState("");
  const [check, setCheck] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!audienceId) { setCheck(null); return; }
    setBusy(true); setError("");
    call("enrol_audience", { sequence_id: sequence.id, audience_id: audienceId, dry_run: true }).then(setCheck).catch(e => setError(errOf(e))).finally(() => setBusy(false));
  }, [audienceId]);
  const go = async () => {
    setBusy(true); setError("");
    try { setResult(await call("enrol_audience", { sequence_id: sequence.id, audience_id: audienceId })); onDone(); } catch (e) { setError(errOf(e)); }
    setBusy(false);
  };
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg p-5 space-y-4 text-sm">
        <div className="flex justify-between items-center"><h2 className="font-semibold">Enrol an audience in "{sequence.name}"</h2><button onClick={onClose}><X className="h-4 w-4" /></button></div>
        <select value={audienceId} onChange={e => setAudienceId(e.target.value)} className="w-full rounded-md bg-background border border-input px-3 py-2">
          <option value="">Pick an audience…</option>
          {audiences.map(a => <option key={a.id} value={a.id}>{a.name}{a.last_count != null ? ` (${a.last_count})` : ""}</option>)}
        </select>
        {busy && <p className="text-muted-foreground flex items-center gap-1"><Loader2 className="h-4 w-4 animate-spin" /> Checking…</p>}
        {error && <p className="text-red-600">{error}</p>}
        {result ? (
          <p className="text-green-700 font-medium">Enrolled {result.enrolled} of {result.total}.{result.errors?.length ? ` ${result.errors.length} couldn't be: ${result.errors.slice(0, 3).map(x => `${x.name} (${x.error})`).join("; ")}` : ""}</p>
        ) : check && (
          <div className="space-y-2">
            <p><b>{check.ready}</b> of {check.total} can be enrolled.</p>
            {Object.keys(check.skipped || {}).length > 0 && (
              <div className="text-xs">
                <p className="font-semibold text-muted-foreground mb-1">Skipped</p>
                {Object.entries(check.skipped).map(([k, n]) => <div key={k} className="flex justify-between"><span>{k}</span><span>{n}</span></div>)}
              </div>
            )}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>{result ? "Close" : "Cancel"}</Button>
          {!result && <Button onClick={go} disabled={!check?.ready || busy}>Enrol {check?.ready || 0}</Button>}
        </div>
      </div>
    </div>
  );
}

function SequenceDetail({ sequence, reload }) {
  const [res, setRes] = useState(null);
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState("Active");
  const load = () => {
    call("results", { sequence_id: sequence.id }).then(r => setRes(r.results)).catch(() => {});
    call("enrollments", { sequence_id: sequence.id }).then(r => setRows(r.enrollments)).catch(() => {});
  };
  useEffect(load, [sequence.id]);
  const done = () => { load(); reload(); };
  const shown = (rows || []).filter(e => filter === "All" || e.status === filter);
  return (
    <div className="px-4 pb-4 space-y-4">
      {res && (
        <>
          <div className="grid grid-cols-3 md:grid-cols-7 gap-2 text-center">
            {[["Enrolled", res.enrolled], ["Active", res.active], ["Completed", res.completed], ["Stopped", res.stopped], ["Replies", res.replies], ["Health Checks", res.health_checks], ["Meetings", res.meetings]].map(([l, v]) => (
              <div key={l} className="rounded-lg border border-border p-2"><div className="text-lg font-bold">{v}</div><div className="text-xs text-muted-foreground">{l}</div></div>
            ))}
          </div>
          {Object.keys(res.stopped_by_reason || {}).length > 0 && (
            <p className="text-xs text-muted-foreground">Stopped: {Object.entries(res.stopped_by_reason).map(([k, n]) => `${k} ${n}`).join(" · ")}</p>
          )}
          <table className="w-full text-xs">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1">Step</th><th>What</th><th>Sent / done</th><th>Opened</th><th>Clicked</th><th>Replies</th></tr></thead>
            <tbody>{res.steps.map(st => (
              <tr key={st.index} className="border-t border-border">
                <td className="py-1">{st.index + 1}</td><td>{st.kind === "email" ? "Email" : "Task"}: {st.label}</td>
                <td>{st.kind === "email" ? st.sent : `${st.tasks}${st.skipped ? ` (+${st.skipped} skipped)` : ""}`}</td>
                <td>{st.kind === "email" ? st.opened : "—"}</td><td>{st.kind === "email" ? st.clicked : "—"}</td><td>{st.kind === "email" ? st.replies : "—"}</td>
              </tr>
            ))}</tbody>
          </table>
        </>
      )}
      <div>
        <div className="flex gap-1 mb-2">
          {["Active", "Paused", "Completed", "Stopped", "All"].map(f => (
            <button key={f} onClick={() => setFilter(f)} className={`text-xs px-2 py-1 rounded ${filter === f ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{f}</button>
          ))}
        </div>
        {!rows ? <p className="text-xs text-muted-foreground">Loading…</p> : shown.length === 0 ? <p className="text-xs text-muted-foreground">Nobody here.</p> : (
          <div className="space-y-1 max-h-96 overflow-y-auto">
            {shown.map(e => (
              <div key={e.id} className="flex items-center gap-3 text-xs border-b border-border py-1.5">
                <Link to={`/clients/${e.client_id}`} className="font-medium w-48 truncate hover:underline">{e.client_name}</Link>
                <span className={`px-1.5 py-0.5 rounded ${STATUS[e.status]}`}>{e.status}{e.stop_reason ? `: ${e.stop_reason}` : ""}</span>
                <span className="text-muted-foreground flex-1 truncate">
                  {e.status === "Active" || e.status === "Paused"
                    ? (e.waiting ? `Step ${e.waiting.step_index + 1} email queued for ${fmt(e.waiting.send_after)}` : `Step ${e.step_index + 1}/${e.steps_total}: ${e.next_step || ""} · ${fmt(e.next_due_at)}`)
                    : `${fmt(e.ended_at)}${e.stop_note ? ` · ${e.stop_note}` : ""}`}
                  {e.status === "Paused" && e.stop_note ? ` · ${e.stop_note}` : ""}
                </span>
                <EnrollmentActions e={e} onDone={done} compact />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function SequencesTab({ templates, audiences }) {
  const [seqs, setSeqs] = useState(null);
  const [users, setUsers] = useState([]);
  const [edit, setEdit] = useState(null);
  const [enrol, setEnrol] = useState(null);
  const [open, setOpen] = useState(null);
  const load = () => call("list").then(r => setSeqs(r.sequences)).catch(() => setSeqs([]));
  useEffect(() => { load(); base44.functions.invoke("getUsers", {}).then(r => setUsers(r.data?.users || [])).catch(() => {}); }, []);
  const del = async (s) => {
    if (!confirm(`Delete the sequence "${s.name}"?`)) return;
    try { await call("delete", { sequence_id: s.id }); load(); } catch (e) { alert(errOf(e)); }
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">A series of emails and call tasks over a few weeks. Stops on a reply, unsubscribe, bounce, Health Check or stage change.</p>
        <Button size="sm" onClick={() => setEdit({})}><Plus className="h-4 w-4 mr-1" /> New sequence</Button>
      </div>
      {!seqs ? <p className="text-sm text-muted-foreground">Loading…</p> : seqs.length === 0 ? <div className="text-center py-12 text-muted-foreground">No sequences yet.</div> : (
        <div className="bg-card border border-border rounded-xl divide-y divide-border">
          {seqs.map(s => (
            <div key={s.id}>
              <div className="flex items-center gap-3 p-3 cursor-pointer hover:bg-muted/30" onClick={() => setOpen(open === s.id ? null : s.id)}>
                {open === s.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{s.name}</span>
                    {!s.is_active && <span className="text-xs bg-muted px-1.5 rounded">off</span>}
                    {s.enrol_tag && <span className="text-xs bg-violet-100 text-violet-700 px-1.5 rounded">#{s.enrol_tag}</span>}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-1">
                    {(s.steps || []).map((st, i) => <span key={i} className="flex items-center gap-0.5" title={st.kind === "email" ? st.template_name : st.task_title}>{i > 0 && <span className="mx-0.5">+{st.delay_days}d</span>}{stepIcon(st)}</span>)}
                  </div>
                </div>
                <div className="text-xs text-muted-foreground text-right">{s.counts.active} active · {s.counts.completed} done · {s.counts.stopped} stopped</div>
                <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEnrol(s)} disabled={!s.is_active}><Users className="h-3.5 w-3.5 mr-1" /> Enrol audience</Button>
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => setEdit(s)}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button size="sm" variant="ghost" className="h-7 text-red-500" onClick={() => del(s)}><Trash2 className="h-3.5 w-3.5" /></Button>
                </div>
              </div>
              {open === s.id && <SequenceDetail sequence={s} reload={load} />}
            </div>
          ))}
        </div>
      )}
      {edit && <SequenceModal sequence={edit.id ? edit : null} templates={templates} users={users} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
      {enrol && <EnrolAudienceModal sequence={enrol} audiences={audiences} onClose={() => setEnrol(null)} onDone={load} />}
    </div>
  );
}

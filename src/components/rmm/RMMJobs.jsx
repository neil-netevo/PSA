import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PageHeader, Table, Loading, ErrorNote, SearchBox, Modal, Field, Result, ConfirmButton, Pill, Select, useLoad } from "./rmmUi";
import { RunModal } from "./RMMScripts";
import { nlAll, nlGet, nlPost, nlPatch, nlDelete, platformLabel } from "@/lib/netlock";

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const SCHEDULE_TYPES = [
  [0, "At system start-up"], [1, "Once, at a date and time"],
  [2, "Every x seconds"], [3, "Every x minutes"], [4, "Every x hours"],
  [5, "Every x seconds, from a date"], [6, "Every x minutes, from a date"], [7, "Every x hours, from a date"],
  [8, "On chosen weekdays, at a time"],
  [9, "On chosen weekdays, every x seconds"], [10, "On chosen weekdays, every x minutes"], [11, "On chosen weekdays, every x hours"],
];
const unitOf = (t) => ({ 2: "seconds", 3: "minutes", 4: "hours", 5: "seconds", 6: "minutes", 7: "hours", 9: "seconds", 10: "minutes", 11: "hours" })[t];

export function describeSchedule(s) {
  if (!s) return "—";
  const t = Number(s.type);
  const days = (s.days || []).map((d) => String(d).slice(0, 3)).join(", ");
  const unit = unitOf(t);
  const every = unit ? `every ${s[unit] ?? "?"} ${unit}` : "";
  if (t === 0) return "At start-up";
  if (t === 1) return `Once on ${s.date || "?"} at ${s.time || "?"}`;
  if (t >= 2 && t <= 4) return every[0].toUpperCase() + every.slice(1);
  if (t >= 5 && t <= 7) return `${every[0].toUpperCase() + every.slice(1)} from ${s.date || "?"} ${s.time || ""}`;
  if (t === 8) return `${days || "No days"} at ${s.time || "?"}`;
  if (t >= 9) return `${days || "No days"}, ${every}`;
  return JSON.stringify(s);
}

function JobModal({ job, scripts, onClose, onSaved }) {
  const [f, setF] = useState({
    name: "", description: "", label: "", scriptId: "", timeoutMinutes: 10, hidden: false, noLog: false,
    schedule: { type: 8, time: "09:00", days: ["monday", "tuesday", "wednesday", "thursday", "friday"], minutes: 60, hours: 1, seconds: 300, date: "", timezone: "Europe/London" },
    ...job, ...(job?.schedule ? { schedule: { timezone: "Europe/London", days: [], ...job.schedule } } : {}),
  });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const setS = (k, v) => setF((x) => ({ ...x, schedule: { ...x.schedule, [k]: v } }));
  const script = scripts.find((s) => String(s.id) === String(f.scriptId));
  const t = Number(f.schedule.type);
  const unit = unitOf(t);

  useEffect(() => {
    if (!job?.id) return;
    nlGet(`/v1/jobs/${job.id}`).then((j) => setF((x) => ({ ...x, ...j, schedule: { timezone: "Europe/London", days: [], ...(j.schedule || {}) } }))).catch(() => {});
  }, [job?.id]);

  const save = async () => {
    setBusy(true); setResult(null);
    const sc = f.schedule;
    const schedule = { type: t, timezone: sc.timezone || "Europe/London" };
    if ([1, 5, 6, 7].includes(t)) { schedule.date = sc.date; schedule.time = sc.time; }
    if (t === 8) { schedule.time = sc.time; schedule.days = sc.days; }
    if (t >= 9) schedule.days = sc.days;
    if (unit) schedule[unit] = Number(sc[unit]) || 1;
    const body = {
      name: f.name.trim(), description: f.description || "", label: f.label || null, scriptId: Number(f.scriptId),
      platform: script?.platform || f.platform, shell: script?.shell || f.shell, timeoutMinutes: Number(f.timeoutMinutes) || 10,
      hidden: !!f.hidden, noLog: !!f.noLog, schedule,
    };
    try {
      if (job?.id) await nlPatch(`/v1/jobs/${job.id}`, body); else await nlPost("/v1/jobs", body);
      onSaved();
    } catch (e) { setResult({ ok: false, text: e.message }); setBusy(false); }
  };
  const needDays = t === 8 || t >= 9;
  const valid = f.name.trim() && f.scriptId && (!needDays || f.schedule.days?.length) && (![1, 5, 6, 7].includes(t) || f.schedule.date);

  return (
    <Modal wide title={job?.id ? `Edit ${job.name}` : "New job"} onClose={onClose}
      footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" disabled={!valid || busy} onClick={save}>{busy ? "Saving…" : "Save"}</Button></>}>
      <div className="grid md:grid-cols-2 gap-3">
        <Field label="Name"><Input value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Script" hint="The script's contents are copied into the job when saved.">
          <Select className="w-full" value={f.scriptId} onChange={(v) => set("scriptId", v)}
            options={[["", "Choose a script…"], ...scripts.map((s) => [s.id, `${s.name} (${platformLabel(s.platform)})`])]} />
        </Field>
        <Field label="Description"><Input value={f.description || ""} onChange={(e) => set("description", e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Label"><Input value={f.label || ""} onChange={(e) => set("label", e.target.value)} /></Field>
          <Field label="Timeout (min)"><Input type="number" min={1} value={f.timeoutMinutes ?? 10} onChange={(e) => set("timeoutMinutes", e.target.value)} /></Field>
        </div>
      </div>
      <div className="border border-border rounded-lg p-3 space-y-3">
        <Field label="When it runs"><Select className="w-full" value={t} onChange={(v) => setS("type", Number(v))} options={SCHEDULE_TYPES} /></Field>
        <div className="grid md:grid-cols-3 gap-3">
          {[1, 5, 6, 7].includes(t) && <Field label="Date"><Input type="date" value={f.schedule.date || ""} onChange={(e) => setS("date", e.target.value)} /></Field>}
          {[1, 5, 6, 7, 8].includes(t) && <Field label="Time"><Input type="time" value={f.schedule.time || ""} onChange={(e) => setS("time", e.target.value)} /></Field>}
          {unit && <Field label={`Every (${unit})`}><Input type="number" min={1} value={f.schedule[unit] ?? ""} onChange={(e) => setS(unit, e.target.value)} /></Field>}
          {t !== 0 && <Field label="Time zone"><Input value={f.schedule.timezone || ""} onChange={(e) => setS("timezone", e.target.value)} /></Field>}
        </div>
        {needDays && (
          <Field label="Days">
            <div className="flex flex-wrap gap-1">
              {DAYS.map((d) => {
                const on = (f.schedule.days || []).includes(d);
                return <button key={d} type="button" onClick={() => setS("days", on ? f.schedule.days.filter((x) => x !== d) : DAYS.filter((x) => x === d || f.schedule.days.includes(x)))}
                  className={`text-xs px-2 py-1 rounded border ${on ? "bg-blue-600 text-white border-blue-600" : "border-border text-muted-foreground"}`}>{d.slice(0, 3)}</button>;
              })}
            </div>
          </Field>
        )}
      </div>
      <div className="flex gap-6 text-sm">
        <label className="flex items-center gap-2"><Switch checked={!!f.hidden} onCheckedChange={(v) => set("hidden", v)} /> Hide its events</label>
        <label className="flex items-center gap-2"><Switch checked={!!f.noLog} onCheckedChange={(v) => set("noLog", v)} /> Don't log runs (very frequent jobs)</label>
      </div>
      <p className="text-xs text-muted-foreground">A job runs on the devices whose policy or automation includes it: add it to an automation under RMM → Automations.</p>
      <Result result={result} />
    </Modal>
  );
}

export default function RMMJobs({ devices, tenants }) {
  const jobs = useLoad(() => nlAll("/v1/jobs"), []);
  const scripts = useLoad(() => nlAll("/v1/scripts"), []);
  const autos = useLoad(() => nlAll("/v1/automations"), []);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(null);
  const [runNow, setRunNow] = useState(null);
  const [result, setResult] = useState(null);
  const usedBy = (id) => (autos.data || []).filter((a) => (a.jobIds || []).includes(id));
  const rows = (jobs.data || []).filter((j) => !q || [j.name, j.description, j.label].some((v) => String(v || "").toLowerCase().includes(q.toLowerCase())));
  const del = async (j) => {
    setResult(null);
    try { await nlDelete(`/v1/jobs/${j.id}`); jobs.reload(); } catch (e) { setResult({ ok: false, text: e.message }); }
  };
  return (
    <div>
      <PageHeader title="Jobs" subtitle="Scripts that run on a schedule on the devices their automation targets.">
        <Button size="sm" disabled={!scripts.data?.length} onClick={() => setEdit({})}><Plus className="h-3.5 w-3.5 mr-1" /> New job</Button>
      </PageHeader>
      {scripts.data && !scripts.data.length && <p className="text-sm text-muted-foreground mb-3">A job needs a script: add one under RMM → Scripts first.</p>}
      <SearchBox value={q} onChange={setQ} className="w-64 mb-3" />
      <Result result={result} />
      <ErrorNote error={jobs.error} onRetry={jobs.reload} />
      <div className="bg-card border border-border rounded-xl">
        {jobs.loading ? <Loading /> : (
          <Table rows={rows} empty="No jobs yet." columns={[
            { key: "n", label: "Job", render: (j) => <div><div className="font-medium">{j.name}</div><div className="text-xs text-muted-foreground">{j.description}</div></div> },
            { key: "s", label: "Script", render: (j) => (scripts.data || []).find((s) => s.id === j.scriptId)?.name || `#${j.scriptId}` },
            { key: "p", label: "OS", render: (j) => platformLabel(j.platform) },
            { key: "w", label: "Schedule", render: (j) => <span className="text-xs">{describeSchedule(j.schedule)}</span> },
            { key: "u", label: "Used by", render: (j) => { const u = usedBy(j.id); return u.length ? u.map((a) => <Pill key={a.id}>{a.name}</Pill>) : <span className="text-xs text-amber-600">No automation</span>; } },
            { key: "x", label: "", render: (j) => (
              <div className="flex gap-1 justify-end">
                <Button size="sm" variant="outline" title="Run the job's script on chosen devices now" onClick={() => setRunNow(j)}><Play className="h-3.5 w-3.5 mr-1" /> Run now</Button>
                <Button size="sm" variant="ghost" onClick={() => setEdit(j)}><Pencil className="h-3.5 w-3.5" /></Button>
                <ConfirmButton variant="ghost" confirmText="Delete?" onConfirm={() => del(j)}><Trash2 className="h-3.5 w-3.5" /></ConfirmButton>
              </div>) },
          ]} />
        )}
      </div>
      {edit && <JobModal job={edit.id ? edit : null} scripts={scripts.data || []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); jobs.reload(); }} />}
      {runNow && (
        <RunModal script={{ id: runNow.scriptId, name: `${runNow.name} (script ${(scripts.data || []).find((s) => s.id === runNow.scriptId)?.name || runNow.scriptId})`, platform: String(runNow.platform).toLowerCase() }}
          devices={devices} tenants={tenants} onClose={() => setRunNow(null)} />
      )}
    </div>
  );
}

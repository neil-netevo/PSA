import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Briefcase, Plus, Pencil, Trash2, RefreshCw, Search, X, Save, Loader2,
  AlertTriangle, Play, Clock, CheckCircle2, XCircle, Pause, ChevronDown,
  Terminal, Monitor, Calendar, RotateCcw
} from "lucide-react";

const JOB_TYPES = ["Script", "Patch Install", "Backup", "Restart", "Shutdown", "Antivirus Scan", "Custom Command", "File Transfer"];
const JOB_STATUS_COLORS = {
  pending: "text-yellow-500 bg-yellow-500/10",
  running: "text-blue-500 bg-blue-500/10",
  completed: "text-green-500 bg-green-500/10",
  failed: "text-red-500 bg-red-500/10",
  cancelled: "text-slate-400 bg-muted",
  queued: "text-purple-500 bg-purple-500/10",
};

const DEFAULT_JOB = {
  name: "",
  type: "Script",
  command: "",
  script_id: "",
  target_type: "all",
  target_nodes: [],
  target_groups: [],
  schedule_type: "immediate",
  schedule_time: "",
  timeout_minutes: 30,
  retry_on_failure: false,
  retry_count: 3,
  notify_on_complete: false,
  notify_email: "",
  parameters: "",
};

function JobModal({ job, devices, groups, scripts, onSave, onClose }) {
  const [form, setForm] = useState(job || DEFAULT_JOB);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("general");
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    const action = form.id ? "update_job" : "create_job";
    await base44.functions.invoke("netlockJobs", { action, jobId: form.id, data: form });
    setSaving(false);
    onSave();
  };

  const TABS = [["general", "General"], ["target", "Targets"], ["schedule", "Schedule"], ["options", "Options"]];

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="font-semibold flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-blue-500" />
            {form.id ? "Edit Job" : "New Job"}
          </h2>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex border-b border-border px-2 flex-shrink-0">
          {TABS.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${tab === k ? "border-blue-500 text-blue-500" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {l}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === "general" && (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Job Name *</label>
                <Input value={form.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Deploy Security Update" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Job Type</label>
                <select value={form.type} onChange={e => set("type", e.target.value)}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {JOB_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              {form.type === "Script" && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Script</label>
                  <select value={form.script_id} onChange={e => set("script_id", e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                    <option value="">-- Select Script --</option>
                    {scripts.map(s => <option key={s.id || s._id} value={s.id || s._id}>{s.name}</option>)}
                  </select>
                </div>
              )}
              {form.type === "Custom Command" && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Command</label>
                  <textarea value={form.command} onChange={e => set("command", e.target.value)}
                    rows={3} placeholder="e.g. powershell.exe -Command ..."
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none font-mono" />
                </div>
              )}
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Parameters (optional)</label>
                <Input value={form.parameters} onChange={e => set("parameters", e.target.value)} placeholder="-Verbose -Force" />
              </div>
            </>
          )}

          {tab === "target" && (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Target</label>
                <select value={form.target_type} onChange={e => set("target_type", e.target.value)}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="all">All Devices</option>
                  <option value="groups">Specific Groups</option>
                  <option value="nodes">Specific Devices</option>
                </select>
              </div>
              {form.target_type === "groups" && groups.length > 0 && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Select Groups</label>
                  <div className="space-y-1 max-h-48 overflow-y-auto border border-border rounded-lg p-2">
                    {groups.map(g => (
                      <label key={g.id || g._id} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input type="checkbox"
                          checked={(form.target_groups || []).includes(g.id || g._id)}
                          onChange={e => {
                            const id = g.id || g._id;
                            set("target_groups", e.target.checked ? [...(form.target_groups || []), id] : (form.target_groups || []).filter(x => x !== id));
                          }} />
                        {g.name || g.meshname}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {form.target_type === "nodes" && devices.length > 0 && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Select Devices</label>
                  <div className="space-y-1 max-h-48 overflow-y-auto border border-border rounded-lg p-2">
                    {devices.map(d => (
                      <label key={d.nodeid || d.id} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input type="checkbox"
                          checked={(form.target_nodes || []).includes(d.nodeid || d.id)}
                          onChange={e => {
                            const id = d.nodeid || d.id;
                            set("target_nodes", e.target.checked ? [...(form.target_nodes || []), id] : (form.target_nodes || []).filter(x => x !== id));
                          }} />
                        {d.name || d.hostname} <span className="text-muted-foreground">({d.ip || ""})</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "schedule" && (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Run</label>
                <select value={form.schedule_type} onChange={e => set("schedule_type", e.target.value)}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="immediate">Run Immediately</option>
                  <option value="scheduled">At Specific Time</option>
                  <option value="recurring">Recurring</option>
                </select>
              </div>
              {(form.schedule_type === "scheduled" || form.schedule_type === "recurring") && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Date & Time</label>
                  <Input type="datetime-local" value={form.schedule_time} onChange={e => set("schedule_time", e.target.value)} />
                </div>
              )}
              {form.schedule_type === "recurring" && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Recurrence</label>
                  <select value={form.recurrence || "daily"} onChange={e => set("recurrence", e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                    <option value="hourly">Hourly</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>
              )}
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Timeout (minutes)</label>
                <Input type="number" min={1} value={form.timeout_minutes} onChange={e => set("timeout_minutes", Number(e.target.value))} />
              </div>
            </>
          )}

          {tab === "options" && (
            <>
              <div className="space-y-3">
                {[
                  ["retry_on_failure", "Retry on Failure"],
                ].map(([key, label]) => (
                  <div key={key} className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                    <input type="checkbox" id={key} checked={form[key]} onChange={e => set(key, e.target.checked)} />
                    <label htmlFor={key} className="text-sm">{label}</label>
                  </div>
                ))}
                {form.retry_on_failure && (
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Retry Count</label>
                    <Input type="number" min={1} max={10} value={form.retry_count} onChange={e => set("retry_count", Number(e.target.value))} />
                  </div>
                )}
                <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                  <input type="checkbox" id="notify" checked={form.notify_on_complete} onChange={e => set("notify_on_complete", e.target.checked)} />
                  <label htmlFor="notify" className="text-sm">Notify on Completion</label>
                </div>
                {form.notify_on_complete && (
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Notification Email</label>
                    <Input type="email" value={form.notify_email} onChange={e => set("notify_email", e.target.value)} placeholder="admin@company.com" />
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-border flex-shrink-0">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !form.name} className="bg-blue-600 hover:bg-blue-700 gap-1.5">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving..." : "Save Job"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function RMMJobs({ devices = [] }) {
  const [jobs, setJobs] = useState([]);
  const [scripts, setScripts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showModal, setShowModal] = useState(false);
  const [editJob, setEditJob] = useState(null);
  const [runningId, setRunningId] = useState(null);
  const [apiError, setApiError] = useState(null);

  const load = async () => {
    setLoading(true);
    setApiError(null);
    try {
      const [jRes, sRes, gRes] = await Promise.all([
        base44.functions.invoke("netlockJobs", { action: "list_jobs" }),
        base44.functions.invoke("netlockJobs", { action: "list_scripts" }),
        base44.functions.invoke("netlockJobs", { action: "list_groups" }),
      ]);
      setJobs(jRes.data?.jobs || []);
      setScripts(sRes.data?.scripts || []);
      setGroups(gRes.data?.groups || []);
    } catch (e) {
      setApiError(e.message);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const runJob = async (id) => {
    setRunningId(id);
    await base44.functions.invoke("netlockJobs", { action: "run_job", jobId: id });
    setRunningId(null);
    setTimeout(load, 1500);
  };

  const cancelJob = async (id) => {
    await base44.functions.invoke("netlockJobs", { action: "cancel_job", jobId: id });
    load();
  };

  const deleteJob = async (id) => {
    await base44.functions.invoke("netlockJobs", { action: "delete_job", jobId: id });
    load();
  };

  const filtered = jobs.filter(j => {
    const q = search.toLowerCase();
    const matchSearch = (j.name || "").toLowerCase().includes(q) || (j.type || "").toLowerCase().includes(q);
    const matchStatus = statusFilter === "all" || j.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const statusIcon = (s) => {
    if (s === "running") return <Loader2 className="h-3.5 w-3.5 animate-spin" />;
    if (s === "completed") return <CheckCircle2 className="h-3.5 w-3.5" />;
    if (s === "failed") return <XCircle className="h-3.5 w-3.5" />;
    if (s === "cancelled") return <Pause className="h-3.5 w-3.5" />;
    return <Clock className="h-3.5 w-3.5" />;
  };

  const counts = { all: jobs.length };
  ["pending", "running", "completed", "failed"].forEach(s => { counts[s] = jobs.filter(j => j.status === s).length; });

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-blue-500" /> RMM Jobs
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">Create, schedule and monitor jobs across devices on the NetLock server</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
          <Button size="sm" onClick={() => { setEditJob(null); setShowModal(true); }} className="bg-blue-600 hover:bg-blue-700 gap-1.5">
            <Plus className="h-4 w-4" /> New Job
          </Button>
        </div>
      </div>

      {apiError && (
        <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-xs dark:bg-amber-900/20 dark:border-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Could not load jobs from NetLock server</p>
            <p className="opacity-70 mt-0.5">{apiError}</p>
          </div>
        </div>
      )}

      {/* Status filter pills */}
      <div className="flex gap-2 flex-wrap">
        {[["all", "All"], ["pending", "Pending"], ["running", "Running"], ["completed", "Completed"], ["failed", "Failed"]].map(([s, l]) => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${statusFilter === s ? "bg-blue-600 text-white" : "bg-muted text-muted-foreground hover:bg-accent"}`}>
            {l} {counts[s] > 0 && <span className="ml-1 opacity-70">({counts[s]})</span>}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search jobs..." className="pl-9" />
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-blue-500" /></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <Briefcase className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No jobs found</p>
          <p className="text-sm mt-1">Create a job to run scripts and tasks on your devices</p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                {["Job Name", "Type", "Status", "Target", "Scheduled", ""].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map(j => {
                const sc = JOB_STATUS_COLORS[j.status] || "text-muted-foreground bg-muted";
                return (
                  <tr key={j.id || j._id} className="border-b border-border hover:bg-muted/50 transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{j.name}</p>
                      {j.parameters && <p className="text-xs text-muted-foreground font-mono">{j.parameters}</p>}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{j.type}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${sc}`}>
                        {statusIcon(j.status)} {j.status || "pending"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground capitalize">
                      {j.target_type === "all" ? "All Devices" : j.target_type === "groups" ? `${(j.target_groups || []).length} group(s)` : `${(j.target_nodes || []).length} device(s)`}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {j.schedule_type === "immediate" ? "Immediate" : j.schedule_time ? new Date(j.schedule_time).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        {j.status !== "running" && (
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" title="Run Now"
                            disabled={runningId === (j.id || j._id)}
                            onClick={() => runJob(j.id || j._id)}>
                            {runningId === (j.id || j._id) ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 text-green-500" />}
                          </Button>
                        )}
                        {j.status === "running" && (
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-yellow-500" title="Cancel"
                            onClick={() => cancelJob(j.id || j._id)}>
                            <Pause className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0"
                          onClick={() => { setEditJob(j); setShowModal(true); }}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                          onClick={() => deleteJob(j.id || j._id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <JobModal job={editJob} devices={devices} groups={groups} scripts={scripts}
          onSave={() => { setShowModal(false); load(); }}
          onClose={() => setShowModal(false)} />
      )}
    </div>
  );
}
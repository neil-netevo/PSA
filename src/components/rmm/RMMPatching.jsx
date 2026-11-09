import { useMemo, useState } from "react";
import { Download, Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  PageHeader, Tabs, Panel, Stat, Table, Loading, ErrorNote, Empty, SearchBox, Select, SevBadge, Pill, Modal, Field, Result,
  ConfirmButton, OnlineDot, useLoad,
} from "./rmmUi";
import { nlGet, nlAll, nlPost, nlPatch, nlDelete, nlPatchUpdate, platformLabel, fmtDate, timeAgo } from "@/lib/netlock";

const SEVERITIES = ["Critical", "Important", "High", "Moderate", "Medium", "Low", "Unspecified", "Recommended", "Optional", "None"];
const TYPES = ["Security", "Regular", "Rollup", "ServicePack", "Feature", "Driver", "Bugfix", "Enhancement", "Newpackage", "Recommended", "Other"];
const SOURCES = ["OS-Mandatory", "Winget", "Chocolatey", "Apt", "Dnf", "Yum", "MacOS", "Docker"];
const PLATFORMS = ["Windows", "Linux", "MacOS", "Docker"];
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const SEV_ORDER = ["critical", "important", "high", "moderate", "medium", "low", "unspecified", "none"];

function Overview({ compliance, devices, onSelectDevice }) {
  const c = useLoad(() => (compliance ? Promise.resolve(compliance) : nlGet("/v1/patch-compliance")), [compliance]);
  const x = c.data;
  const pending = devices.filter((d) => d.updatePending || d.rebootRequired)
    .sort((a, b) => (b.rebootRequired - a.rebootRequired) || String(a.deviceName).localeCompare(String(b.deviceName)));
  return (
    <div className="space-y-4">
      <ErrorNote error={c.error} />
      {x && (
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
          <Stat label="Compliant devices" value={`${x.compliancePct}%`} tone={x.compliancePct < 90 ? "warn" : "good"} hint={`${x.devicesCompliant} of ${x.devicesTotal}`} />
          <Stat label="Security compliant" value={`${x.securityCompliancePct}%`} tone={x.securityCompliancePct < 100 ? "warn" : "good"} hint={`${x.devicesSecurityCompliant} of ${x.devicesTotal}`} />
          <Stat label="Missing critical" value={x.devicesMissingCritical} tone={x.devicesMissingCritical ? "bad" : "good"} hint="devices" />
          <Stat label="Missing security" value={x.devicesMissingSecurity} tone={x.devicesMissingSecurity ? "warn" : "good"} hint="devices" />
          <Stat label="Overdue critical" value={x.overdueCritical} tone={x.overdueCritical ? "bad" : "good"} hint="device-update pairs" />
          <Stat label="Overdue security" value={x.overdueSecurity} tone={x.overdueSecurity ? "warn" : "good"} hint="device-update pairs" />
        </div>
      )}
      {x?.scope && (
        <p className="text-xs text-muted-foreground">
          Counted under NetLock's compliance scope: {x.scope.approval} updates from {(x.scope.sources || []).join(", ")}, grace {x.scope.graceDays} days. As of {fmtDate(x.asOf)}.
        </p>
      )}
      <Panel title={`Devices with updates waiting or a reboot pending (${pending.length})`} bodyClass="p-0">
        <Table rows={pending} onRowClick={onSelectDevice} empty="Every device is up to date." columns={[
          { key: "n", label: "Device", render: (d) => <span className="flex items-center gap-2"><OnlineDot online={d.online} />{d.deviceName}</span> },
          { key: "t", label: "Tenant", render: (d) => d.tenantName },
          { key: "o", label: "OS", render: (d) => d.operatingSystem },
          { key: "f", label: "", render: (d) => <span className="space-x-1">{d.updatePending && <Pill tone="info">Updates</Pill>}{d.rebootRequired && <Pill tone="warn">Reboot{d.rebootRequiredSince ? ` since ${fmtDate(d.rebootRequiredSince, false)}` : ""}</Pill>}</span> },
        ]} />
      </Panel>
    </div>
  );
}

function Updates() {
  const [status, setStatus] = useState("available");
  const list = useLoad(() => nlAll("/v1/updates", { status }), [status]);
  const [q, setQ] = useState("");
  const [sev, setSev] = useState("all");
  const [plat, setPlat] = useState("all");
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [rebootMode, setRebootMode] = useState("policy");

  const rows = useMemo(() => (list.data || [])
    .filter((u) => sev === "all" || String(u.severity).toLowerCase() === sev)
    .filter((u) => plat === "all" || String(u.platform).toLowerCase() === plat)
    .filter((u) => !q || [u.name, u.updateId].some((v) => String(v || "").toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (SEV_ORDER.indexOf(String(a.severity).toLowerCase()) - SEV_ORDER.indexOf(String(b.severity).toLowerCase())) || (b.deviceCount - a.deviceCount)),
  [list.data, q, sev, plat]);

  const install = async () => {
    const chosen = rows.filter((u) => selected.has(u.id)).map((u) => u.updateId);
    setBusy(true); setResult(null);
    try {
      const r = await nlPatchUpdate(chosen, undefined, rebootMode);
      const failures = (r.results || []).filter((x) => !x.ok);
      setResult({ ok: !failures.length, text: `Installation started on ${r.started} device${r.started === 1 ? "" : "s"}${failures.length ? `; ${failures.length} couldn't start (${failures.slice(0, 3).map((f) => `${f.deviceName}: ${f.error}`).join("; ")})` : ""}. Offline devices are skipped — they'll get approved updates in their maintenance window.` });
      setSelected(new Set());
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <Select value={status} onChange={(v) => { setStatus(v); setSelected(new Set()); }} options={[["available", "Waiting to install"], ["installed", "Installed"], ["failed", "Failed"]]} />
        <SearchBox value={q} onChange={setQ} placeholder="Name or KB…" className="w-56" />
        <Select value={sev} onChange={setSev} options={[["all", "Any severity"], ...SEV_ORDER.map((s) => [s, s[0].toUpperCase() + s.slice(1)])]} />
        <Select value={plat} onChange={setPlat} options={[["all", "Any OS"], ["windows", "Windows"], ["linux", "Linux"], ["macos", "macOS"]]} />
      </div>
      {status === "available" && (
        <div className="flex flex-wrap gap-2 items-center">
          <Select value={rebootMode} onChange={setRebootMode} options={[["policy", "Reboot: as policy says"], ["force", "Reboot if needed"], ["none", "Never reboot"]]} />
          <Button size="sm" disabled={!selected.size || busy} onClick={install}><Download className="h-3.5 w-3.5 mr-1" /> {busy ? "Starting…" : `Install now on every online device that needs it (${selected.size})`}</Button>
          <span className="text-xs text-muted-foreground">Installs straight away, whatever the approval status — like Patch Now in the console.</span>
        </div>
      )}
      <Result result={result} />
      <ErrorNote error={list.error} onRetry={list.reload} />
      {list.loading ? <Loading /> : (
        <div className="bg-card border border-border rounded-xl">
          <Table rows={rows} selectable={status === "available"} selected={selected} onSelect={setSelected} empty="No updates." columns={[
            { key: "name", label: "Update", render: (u) => <div><div>{u.name}</div><div className="text-xs text-muted-foreground">{u.updateId}{u.version ? ` · ${u.version}` : ""}</div></div> },
            { key: "sev", label: "Severity", render: (u) => <SevBadge severity={u.severity} /> },
            { key: "type", label: "Type / source", render: (u) => <span className="text-xs">{u.updateType} · {u.updateSource}</span> },
            { key: "plat", label: "OS", render: (u) => platformLabel(u.platform) },
            { key: "dev", label: "Devices", render: (u) => u.deviceCount },
            { key: "appr", label: "Approval", render: (u) => <Pill tone={u.approvalStatus === "approved" ? "good" : u.approvalStatus === "declined" ? "bad" : "muted"}>{u.approvalStatus}</Pill> },
            { key: "scope", label: "Scored", render: (u) => (u.inComplianceScope ? "Yes" : <span className="text-muted-foreground">No</span>) },
          ]} />
        </div>
      )}
    </div>
  );
}

const EMPTY_RULE = { name: "", enabled: true, priority: 100, severities: [], updateTypes: [], updateSources: [], platforms: [], maturityDays: 0, excludedUpdateIds: [], maxApprovalsPerRun: "" };

function Chips({ options, value, onChange }) {
  const set = new Set(value || []);
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => (
        <button key={o} type="button" onClick={() => { const n = new Set(set); n.has(o) ? n.delete(o) : n.add(o); onChange([...n]); }}
          className={`text-xs px-2 py-1 rounded border ${set.has(o) ? "bg-blue-600 text-white border-blue-600" : "border-border text-muted-foreground hover:text-foreground"}`}>{o}</button>
      ))}
    </div>
  );
}

function RuleModal({ rule, onClose, onSaved }) {
  const [f, setF] = useState({ ...EMPTY_RULE, ...rule, excludedUpdateIds: rule?.excludedUpdateIds || [] });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true); setResult(null);
    const body = {
      name: f.name.trim(), enabled: !!f.enabled, priority: Number(f.priority) || 100,
      severities: f.severities, updateTypes: f.updateTypes, updateSources: f.updateSources, platforms: f.platforms,
      maturityDays: Number(f.maturityDays) || 0,
      excludedUpdateIds: (Array.isArray(f.excludedUpdateIds) ? f.excludedUpdateIds : String(f.excludedUpdateIds).split(/[\s,]+/)).filter(Boolean),
      ...(f.maxApprovalsPerRun !== "" && f.maxApprovalsPerRun != null ? { maxApprovalsPerRun: Number(f.maxApprovalsPerRun) } : {}),
    };
    try {
      if (rule?.id) await nlPatch(`/v1/patch-auto-approval-rules/${rule.id}`, body);
      else await nlPost("/v1/patch-auto-approval-rules", body);
      onSaved();
    } catch (e) { setResult({ ok: false, text: e.message }); setBusy(false); }
  };
  return (
    <Modal title={rule?.id ? "Edit auto-approval rule" : "New auto-approval rule"} onClose={onClose} wide
      footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" disabled={!f.name.trim() || busy} onClick={save}>{busy ? "Saving…" : "Save"}</Button></>}>
      <p className="text-xs text-muted-foreground">Approved updates are installed by each device's policy in its maintenance window. Leave a list empty to match anything.</p>
      <div className="grid md:grid-cols-3 gap-3">
        <Field label="Name"><Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Windows security after 3 days" /></Field>
        <Field label="Priority" hint="Lower runs first"><Input type="number" value={f.priority} onChange={(e) => set("priority", e.target.value)} /></Field>
        <Field label="Enabled"><div className="pt-1.5"><Switch checked={!!f.enabled} onCheckedChange={(v) => set("enabled", v)} /></div></Field>
      </div>
      <Field label="Operating systems"><Chips options={PLATFORMS} value={f.platforms} onChange={(v) => set("platforms", v)} /></Field>
      <Field label="Severities"><Chips options={SEVERITIES} value={f.severities} onChange={(v) => set("severities", v)} /></Field>
      <Field label="Update types"><Chips options={TYPES} value={f.updateTypes} onChange={(v) => set("updateTypes", v)} /></Field>
      <Field label="Sources"><Chips options={SOURCES} value={f.updateSources} onChange={(v) => set("updateSources", v)} /></Field>
      <div className="grid md:grid-cols-3 gap-3">
        <Field label="Wait (days)" hint="Hold new updates back this long"><Input type="number" min={0} value={f.maturityDays} onChange={(e) => set("maturityDays", e.target.value)} /></Field>
        <Field label="Max approvals per run" hint="Blank = no limit"><Input type="number" min={1} value={f.maxApprovalsPerRun ?? ""} onChange={(e) => set("maxApprovalsPerRun", e.target.value)} /></Field>
        <Field label="Never approve" hint="Update IDs, comma separated"><Input value={Array.isArray(f.excludedUpdateIds) ? f.excludedUpdateIds.join(", ") : f.excludedUpdateIds} onChange={(e) => set("excludedUpdateIds", e.target.value)} placeholder="KB5000001, …" /></Field>
      </div>
      <Result result={result} />
    </Modal>
  );
}

function Approval() {
  const rules = useLoad(() => nlAll("/v1/patch-auto-approval-rules"), []);
  const log = useLoad(() => nlGet("/v1/patch-auto-approval-log", { pageSize: 50 }).then((r) => r?.items || []), []);
  const [edit, setEdit] = useState(null);
  const [result, setResult] = useState(null);
  const toggle = async (r) => {
    try { await nlPatch(`/v1/patch-auto-approval-rules/${r.id}`, { enabled: !r.enabled }); rules.reload(); }
    catch (e) { setResult({ ok: false, text: e.message }); }
  };
  const del = async (r) => {
    try { await nlDelete(`/v1/patch-auto-approval-rules/${r.id}`); rules.reload(); }
    catch (e) { setResult({ ok: false, text: e.message }); }
  };
  const list = (a) => (a?.length ? a.join(", ") : "any");
  return (
    <div className="space-y-4">
      <Panel title="Auto-approval rules" actions={<Button size="sm" onClick={() => setEdit({})}><Plus className="h-3.5 w-3.5 mr-1" /> New rule</Button>} bodyClass="p-0">
        <div className="px-4 py-2 text-xs text-muted-foreground border-b border-border">
          NetLock approves updates through these rules; devices then install approved updates on their policy's schedule (see Maintenance windows). To install something straight away, use the Updates tab.
        </div>
        <ErrorNote error={rules.error} onRetry={rules.reload} />
        {rules.loading ? <Loading /> : (
          <Table rows={(rules.data || []).sort((a, b) => a.priority - b.priority)} empty="No rules yet: nothing is approved automatically." columns={[
            { key: "on", label: "On", render: (r) => <Switch checked={!!r.enabled} onCheckedChange={() => toggle(r)} /> },
            { key: "name", label: "Rule", render: (r) => <div><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">Priority {r.priority}{r.maturityDays ? ` · waits ${r.maturityDays} days` : ""}{r.maxApprovalsPerRun ? ` · max ${r.maxApprovalsPerRun}/run` : ""}</div></div> },
            { key: "match", label: "Matches", render: (r) => <div className="text-xs space-y-0.5"><div>OS: {list(r.platforms)}</div><div>Severity: {list(r.severities)}</div><div>Type: {list(r.updateTypes)} · Source: {list(r.updateSources)}</div></div> },
            { key: "x", label: "", render: (r) => <div className="flex gap-1 justify-end"><Button size="sm" variant="ghost" onClick={() => setEdit(r)}><Pencil className="h-3.5 w-3.5" /></Button><ConfirmButton variant="ghost" confirmText="Delete?" onConfirm={() => del(r)}><Trash2 className="h-3.5 w-3.5" /></ConfirmButton></div> },
          ]} />
        )}
      </Panel>
      <Result result={result} />
      <Panel title="Recent auto-approvals" bodyClass="p-0">
        {log.loading ? <Loading /> : (
          <Table rows={log.data || []} rowKey={(r) => r.id ?? `${r.updateId}-${r.decidedAt}`} empty="No decisions logged yet." columns={[
            { key: "w", label: "When", render: (r) => fmtDate(r.decidedAt || r.createdAt || r.date) },
            { key: "u", label: "Update", render: (r) => <div><div>{r.updateName || r.name}</div><div className="text-xs text-muted-foreground">{r.updateId}</div></div> },
            { key: "r", label: "Rule", render: (r) => r.ruleName || r.ruleId || "—" },
            { key: "d", label: "Decision", render: (r) => <Pill tone={/approv/i.test(r.decision || r.outcome || "") ? "good" : "muted"}>{r.decision || r.outcome || "—"}</Pill> },
          ]} />
        )}
      </Panel>
      {edit && <RuleModal rule={edit.id ? edit : null} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); rules.reload(); }} />}
    </div>
  );
}

function Windows() {
  const list = useLoad(() => nlAll("/v1/maintenance-windows"), []);
  const [edit, setEdit] = useState(null);
  const [result, setResult] = useState(null);
  const save = async () => {
    setResult(null);
    try {
      await nlPatch(`/v1/maintenance-windows/${edit.policyId}/${edit.platform}`, { start: edit.start, end: edit.end, allowedDays: edit.allowedDays });
      setEdit(null); list.reload();
    } catch (e) { setResult({ ok: false, text: e.message }); }
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">When each policy lets devices install approved updates (device local time). Turning patching on or off for a policy is done in the NetLock console's policy editor.</p>
      <ErrorNote error={list.error} onRetry={list.reload} />
      {list.loading ? <Loading /> : (
        <div className="bg-card border border-border rounded-xl">
          <Table rows={list.data || []} rowKey={(w) => `${w.policyId}-${w.platform}`} empty="No maintenance windows." columns={[
            { key: "p", label: "Policy", render: (w) => w.policyName },
            { key: "os", label: "OS", render: (w) => platformLabel(w.platform) },
            { key: "m", label: "Patching", render: (w) => <Pill tone={w.mode === "disabled" ? "muted" : "good"}>{w.mode}</Pill> },
            { key: "t", label: "Window", render: (w) => `${w.start}–${w.end}` },
            { key: "d", label: "Days", render: (w) => <span className="text-xs">{(w.allowedDays || []).map((d) => d.slice(0, 3)).join(", ") || "none"}</span> },
            { key: "x", label: "", render: (w) => <Button size="sm" variant="ghost" onClick={() => setEdit({ ...w, allowedDays: [...(w.allowedDays || [])] })}><Pencil className="h-3.5 w-3.5" /></Button> },
          ]} />
        </div>
      )}
      {edit && (
        <Modal title={`${edit.policyName} — ${platformLabel(edit.platform)} window`} onClose={() => setEdit(null)}
          footer={<><Button variant="outline" size="sm" onClick={() => setEdit(null)}>Cancel</Button><Button size="sm" onClick={save}>Save</Button></>}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start"><Input type="time" value={edit.start} onChange={(e) => setEdit({ ...edit, start: e.target.value })} /></Field>
            <Field label="End"><Input type="time" value={edit.end} onChange={(e) => setEdit({ ...edit, end: e.target.value })} /></Field>
          </div>
          <Field label="Days"><Chips options={DAYS} value={edit.allowedDays} onChange={(v) => setEdit({ ...edit, allowedDays: DAYS.filter((d) => v.includes(d)) })} /></Field>
          <Result result={result} />
        </Modal>
      )}
    </div>
  );
}

function History({ devices }) {
  const jobs = useLoad(() => nlGet("/v1/patch-jobs", { pageSize: 50 }).then((r) => r?.items || []), []);
  const runs = useLoad(() => nlGet("/v1/patch-runs", { pageSize: 50 }).then((r) => r?.items || []), []);
  const name = (id) => devices.find((d) => d.id === id)?.deviceName || `Device ${id}`;
  return (
    <div className="grid xl:grid-cols-2 gap-4">
      <Panel title="Installs started by hand (Patch Now)" bodyClass="p-0">
        <ErrorNote error={jobs.error} />
        {jobs.loading ? <Loading /> : (
          <Table rows={jobs.data || []} empty="None yet." columns={[
            { key: "w", label: "When", render: (j) => fmtDate(j.createdAt || j.startedAt || j.requestedAt) },
            { key: "d", label: "Device", render: (j) => j.deviceName || name(j.deviceId) },
            { key: "s", label: "Status", render: (j) => <Pill tone={/fail/i.test(j.status) ? "bad" : /complete|success|done/i.test(j.status) ? "good" : "info"}>{j.status}</Pill> },
            { key: "c", label: "Result", render: (j) => <span className="text-xs">{j.installedCount ?? j.succeededCount ?? 0} ok · {j.failedCount ?? 0} failed</span> },
          ]} />
        )}
      </Panel>
      <Panel title="Scheduled runs (maintenance windows)" bodyClass="p-0">
        <ErrorNote error={runs.error} />
        {runs.loading ? <Loading /> : (
          <Table rows={runs.data || []} empty="None yet." columns={[
            { key: "w", label: "When", render: (r) => <span title={fmtDate(r.runAt)}>{timeAgo(r.runAt)}</span> },
            { key: "d", label: "Device", render: (r) => r.deviceName || name(r.deviceId) },
            { key: "o", label: "Outcome", render: (r) => <Pill tone={r.kind === "skip" ? "muted" : r.failedCount ? "bad" : "good"}>{r.outcome}</Pill> },
            { key: "c", label: "Detail", render: (r) => <span className="text-xs">{r.kind === "skip" ? r.note : `${r.installedCount} installed, ${r.failedCount} failed${r.rebootRequired ? ", reboot needed" : ""}`}</span> },
          ]} />
        )}
      </Panel>
    </div>
  );
}

export default function RMMPatching({ devices, compliance, onSelectDevice }) {
  const [tab, setTab] = useState("overview");
  return (
    <div>
      <PageHeader title="Patching" subtitle="Windows, Linux and macOS updates through NetLock" />
      <Tabs value={tab} onChange={setTab} tabs={[["overview", "Overview"], ["updates", "Updates"], ["approval", "Auto-approval"], ["windows", "Maintenance windows"], ["history", "History"]]} />
      {tab === "overview" && <Overview compliance={compliance} devices={devices} onSelectDevice={onSelectDevice} />}
      {tab === "updates" && <Updates />}
      {tab === "approval" && <Approval />}
      {tab === "windows" && <Windows />}
      {tab === "history" && <History devices={devices} />}
      {!devices && <Empty />}
    </div>
  );
}

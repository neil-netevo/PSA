// Device panel (RMM → Devices, Assets → RMM status): everything NetLock knows about one
// device, plus the actions that can be taken on it.
import { useEffect, useMemo, useState } from "react";
import { X, RefreshCw, RotateCcw, Power, Zap, Terminal, ExternalLink, MoveRight, Download, Play, Loader2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Tabs, Loading, ErrorNote, Empty, Table, SevBadge, OnlineDot, Pill, ConfirmButton, Result, Select, SearchBox, JsonView, useLoad,
} from "@/components/rmm/rmmUi";
import { RunScriptModal, MoveModal } from "@/components/rmm/RMMDevicesView";
import {
  nlGet, nlAll, nlPatch, runDeviceAction, actionIdOf, waitForAction, actionOutput, platformLabel, timeAgo, fmtDate, EVENT_TYPES,
  DEFAULT_CONSOLE_URL, nlPost,
} from "@/lib/netlock";

function deviceIdOf(device) {
  if (typeof device?.id === "number") return device.id;
  const raw = String(device?.node_id || device?.rmm_node_id || device?.id || "");
  const n = parseInt(raw.replace(/^nl_/, ""), 10);
  return Number.isNaN(n) ? null : n;
}

function Facts({ rows }) {
  return (
    <dl className="grid grid-cols-[140px_1fr] gap-x-3 gap-y-1.5 text-sm">
      {rows.filter(([, v]) => v !== undefined).map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="break-words">{v === null || v === "" ? "—" : v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Meter({ label, value }) {
  const v = Number(value);
  const ok = Number.isFinite(v);
  const tone = !ok ? "bg-muted" : v > 90 ? "bg-red-500" : v > 75 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div>
      <div className="flex justify-between text-xs mb-1"><span className="text-muted-foreground">{label}</span><span>{ok ? `${v}%` : "—"}</span></div>
      <div className="h-1.5 rounded bg-muted overflow-hidden"><div className={`h-full ${tone}`} style={{ width: `${ok ? Math.min(v, 100) : 0}%` }} /></div>
    </div>
  );
}

function History({ id }) {
  const h = useLoad(() => base44.entities.DeviceMetricHistory.filter({ device_id: `nl_${id}` }, "-recorded_at", 288)
    .then((rows) => rows.slice().reverse().map((r) => ({ t: new Date(r.recorded_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }), cpu: r.cpu_percent, ram: r.ram_percent, disk: Math.max(0, ...(r.disk_usages || []).map((x) => x.percent || 0)) || null }))), [id]);
  if (h.loading || !h.data?.length) return null;
  return (
    <div>
      <div className="text-xs font-medium text-muted-foreground mb-1">Recent load (PSA poll)</div>
      <div className="h-32">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={h.data} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
            <XAxis dataKey="t" tick={{ fontSize: 10 }} minTickGap={40} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
            <Tooltip formatter={(v, n) => [`${v ?? "—"}%`, n.toUpperCase()]} />
            <Line type="monotone" dataKey="cpu" stroke="#2563eb" dot={false} strokeWidth={1.5} />
            <Line type="monotone" dataKey="ram" stroke="#16a34a" dot={false} strokeWidth={1.5} />
            <Line type="monotone" dataKey="disk" stroke="#d97706" dot={false} strokeWidth={1.5} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function Overview({ d, onSaved }) {
  const [label, setLabel] = useState(d.label || "");
  const [notes, setNotes] = useState(d.notes || "");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const disks = useLoad(() => nlAll(`/v1/devices/${d.id}/inventory/disks`), [d.id]);
  const save = async () => {
    setSaving(true); setResult(null);
    try { await nlPatch(`/v1/devices/${d.id}`, { label, notes }); setResult({ ok: true, text: "Saved to NetLock." }); onSaved?.(); }
    catch (e) { setResult({ ok: false, text: e.message }); }
    setSaving(false);
  };
  const a = d.automationState || {};
  return (
    <div className="grid lg:grid-cols-2 gap-5">
      <div className="space-y-4">
        <Facts rows={[
          ["Operating system", d.operatingSystem], ["Platform", `${platformLabel(d.platform)} · ${d.architecture || ""}`],
          ["Last user", d.lastActiveUser], ["Last boot", d.lastBoot], ["Last seen", d.online ? "Online now" : `${fmtDate(d.lastAccess)} (${timeAgo(d.lastAccess)})`],
          ["Internal IP", d.ipAddressInternal], ["External IP", d.ipAddressExternal], ["MAC", d.macAddress], ["Domain", d.domain],
          ["Time zone", d.timezone], ["Agent", d.agentVersion],
          ["Policy", a.policyName ? `${a.policyName} (${a.policySource || "—"})` : "None"],
          ["Authorised", d.authorized ? "Yes" : "No"],
        ]} />
      </div>
      <div className="space-y-4">
        {d.online && (
          <div className="space-y-2">
            <Meter label="CPU" value={d.cpuUsage} />
            <Meter label="Memory" value={d.ramUsage} />
          </div>
        )}
        <History id={d.id} />
        <Facts rows={[
          ["CPU", d.cpu ? `${d.cpu}${d.cpuCores ? ` (${d.cpuCores} cores / ${d.cpuLogicalProcessors} threads)` : ""}` : null],
          ["Memory", d.ram ? `${d.ram} GB` : null], ["GPU", d.gpu], ["Mainboard", d.mainboard],
          ["Manufacturer", [d.manufacturer, d.model].filter(Boolean).join(" ") || null], ["Serial", d.serialNumber],
          ["TPM", d.tpm === "True" ? "Present" : d.tpm], ["Antivirus", d.antivirusSolution], ["Firewall", d.firewallStatus === "True" ? "On" : d.firewallStatus === "False" ? "Off" : d.firewallStatus],
          ["Battery", d.batteryLevel != null ? `${d.batteryLevel}%` : undefined],
        ]} />
        <div>
          <div className="text-xs font-medium text-muted-foreground mb-1">Disks</div>
          {disks.loading ? <Loading text="Loading disks…" /> : !disks.data?.length ? <p className="text-sm text-muted-foreground">No disk inventory.</p> : (
            <div className="space-y-2">
              {disks.data.map((k, i) => (
                <div key={i}>
                  <Meter label={[k.letter || k.label || k.model, k.capacity ? `${Math.round(parseFloat(k.capacity))} GB` : "", k.driveFormat].filter(Boolean).join(" · ")} value={Math.round(parseFloat(k.usage))} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="lg:col-span-2 grid md:grid-cols-[220px_1fr_auto] gap-2 items-start border-t border-border pt-4">
        <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label" />
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (stored in NetLock)" rows={2} />
        <Button size="sm" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        <div className="md:col-span-3"><Result result={result} /></div>
      </div>
    </div>
  );
}

function Updates({ d }) {
  const [status, setStatus] = useState("available");
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [rebootMode, setRebootMode] = useState("policy");
  const list = useLoad(() => status === "history"
    ? nlAll(`/v1/devices/${d.id}/update-history`, null, 300)
    : nlAll(`/v1/devices/${d.id}/updates`, { status }), [d.id, status]);
  const jobs = useLoad(() => nlGet("/v1/patch-jobs", { deviceId: d.id, pageSize: 5 }).then((r) => r?.items || []), [d.id]);

  const install = async (ids) => {
    setBusy(true); setResult(null);
    try {
      const r = await runDeviceAction(d.id, "patch-now", { ...(ids ? { updateIds: ids } : {}), rebootMode });
      setResult({ ok: true, text: `Installation started${r?.patchJobId || r?.jobId || r?.id ? ` (job ${r.patchJobId || r.jobId || r.id})` : ""}. Progress shows under “Recent installs”.` });
      setSelected(new Set()); jobs.reload();
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };
  const uninstall = async (u) => {
    setBusy(true); setResult(null);
    try { await nlPost(`/v1/devices/${d.id}/actions/patch-uninstall`, { updateId: u.updateId, updateSource: u.updateSource }); setResult({ ok: true, text: `Removing ${u.updateId}…` }); jobs.reload(); }
    catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };

  const cols = status === "history" ? [
    { key: "actionDate", label: "When", render: (u) => fmtDate(u.actionDate) },
    { key: "action", label: "What", render: (u) => <Pill tone={u.action === "installed" ? "good" : u.action === "failed" ? "bad" : "muted"}>{u.action}</Pill> },
    { key: "updateName", label: "Update", render: (u) => <div><div>{u.updateName}</div><div className="text-xs text-muted-foreground">{u.updateId} · {u.details}</div></div> },
  ] : [
    { key: "name", label: "Update", render: (u) => <div><div>{u.name}</div><div className="text-xs text-muted-foreground">{u.updateId}{u.version ? ` · ${u.version}` : ""} · {u.updateSource}</div></div> },
    { key: "type", label: "Type", render: (u) => <span className="text-xs">{u.updateType}</span> },
    { key: "severity", label: "Severity", render: (u) => <SevBadge severity={u.severity} /> },
    { key: "approval", label: "Approval", render: (u) => <Pill tone={u.approvalStatus === "approved" ? "good" : u.approvalStatus === "declined" ? "bad" : "muted"}>{u.approvalStatus || "—"}</Pill> },
    { key: "date", label: status === "installed" ? "Installed" : "Released", render: (u) => <span className="text-xs">{fmtDate(status === "installed" ? u.installedDate : u.releaseDate, false)}</span> },
    ...(status === "installed" ? [{ key: "x", label: "", render: (u) => <ConfirmButton size="sm" variant="ghost" confirmText="Remove?" onConfirm={() => uninstall(u)}>Remove</ConfirmButton> }] : []),
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={status} onChange={(v) => { setStatus(v); setSelected(new Set()); }} options={[["available", "Available"], ["installed", "Installed"], ["failed", "Failed"], ["history", "History"]]} />
        {status === "available" && (
          <>
            <Select value={rebootMode} onChange={setRebootMode} options={[["policy", "Reboot: as policy says"], ["force", "Reboot if needed"], ["none", "Never reboot"]]} />
            <Button size="sm" disabled={busy || !d.online || !selected.size} onClick={() => install((list.data || []).filter((u) => selected.has(u.id ?? `${u.updateId}-${u.actionDate}`)).map((u) => u.updateId))}><Download className="h-3.5 w-3.5 mr-1" /> Install selected ({selected.size})</Button>
            <ConfirmButton disabled={busy || !d.online || !list.data?.length} confirmText="Install every update?" onConfirm={() => install(null)}>Install all</ConfirmButton>
            {!d.online && <span className="text-xs text-amber-600">The device is offline: updates can be installed when it's back.</span>}
          </>
        )}
      </div>
      <Result result={result} />
      <ErrorNote error={list.error} onRetry={list.reload} />
      {list.loading ? <Loading /> : (
        <Table columns={cols} rows={list.data || []} rowKey={(u) => u.id ?? `${u.updateId}-${u.actionDate}`}
          selectable={status === "available"} selected={selected} onSelect={setSelected}
          empty={status === "available" ? "No updates waiting." : "Nothing to show."} />
      )}
      {jobs.data?.length > 0 && (
        <div>
          <div className="text-xs font-medium text-muted-foreground mb-1 mt-3">Recent installs</div>
          <div className="space-y-1">
            {jobs.data.map((j) => (
              <div key={j.id} className="text-xs flex gap-3 border border-border rounded px-2 py-1">
                <span>{fmtDate(j.createdAt || j.startedAt || j.requestedAt)}</span>
                <Pill tone={/fail/i.test(j.status) ? "bad" : /complete|success|done/i.test(j.status) ? "good" : "info"}>{j.status}</Pill>
                <span className="text-muted-foreground">{j.action || j.mode} · {j.installedCount ?? j.succeededCount ?? 0} ok, {j.failedCount ?? 0} failed of {j.itemCount ?? j.totalCount ?? "?"}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function InventoryList({ d, section, columns, searchKeys }) {
  const [q, setQ] = useState("");
  const list = useLoad(() => nlAll(`/v1/devices/${d.id}/inventory/${section}`), [d.id, section]);
  const rows = useMemo(() => (list.data || []).filter((r) => !q || searchKeys.some((k) => String(r[k] || "").toLowerCase().includes(q.toLowerCase()))), [list.data, q, searchKeys]);
  return (
    <div className="space-y-2">
      <SearchBox value={q} onChange={setQ} className="w-64" />
      <ErrorNote error={list.error} onRetry={list.reload} />
      {list.loading ? <Loading /> : <Table columns={columns} rows={rows} rowKey={(r) => `${r.name || r.displayName}-${r.pid || r.version || ""}-${r.path || ""}`} empty="No inventory reported." />}
      {!list.loading && <div className="text-xs text-muted-foreground">{rows.length} of {list.data?.length || 0}</div>}
    </div>
  );
}

function Events({ d }) {
  const list = useLoad(() => nlGet(`/v1/devices/${d.id}/events`, { pageSize: 100 }).then((r) => r?.items || []), [d.id]);
  const [open, setOpen] = useState(null);
  return list.loading ? <Loading /> : (
    <div className="space-y-1">
      <ErrorNote error={list.error} onRetry={list.reload} />
      {!list.data?.length ? <Empty>No events for this device.</Empty> : list.data.map((e) => (
        <div key={e.id} className="border border-border rounded-lg">
          <button className="w-full text-left px-3 py-2 flex items-start gap-3" onClick={() => setOpen(open === e.id ? null : e.id)}>
            <SevBadge severity={e.severity} />
            <div className="flex-1 min-w-0"><div className="text-sm truncate">{e.title}</div><div className="text-xs text-muted-foreground">{EVENT_TYPES[e.type] || e.reportedBy}</div></div>
            <span className="text-xs text-muted-foreground whitespace-nowrap">{fmtDate(e.date)}</span>
          </button>
          {open === e.id && <pre className="text-xs whitespace-pre-wrap px-3 pb-3 text-muted-foreground">{e.description}</pre>}
        </div>
      ))}
    </div>
  );
}

function Sensors({ d }) {
  const list = useLoad(() => nlAll(`/v1/devices/${d.id}/sensors`), [d.id]);
  const [testing, setTesting] = useState(null);
  const [out, setOut] = useState({});
  const test = async (s) => {
    setTesting(s.id);
    try {
      const r = await nlPost(`/v1/sensors/${s.id}/test`, { deviceId: d.id });
      const res = await waitForAction(actionIdOf(r), { timeoutMs: 60000 });
      setOut((o) => ({ ...o, [s.id]: res ? (res.result ?? res.output ?? res) : "No answer yet" }));
    } catch (e) { setOut((o) => ({ ...o, [s.id]: e.message })); }
    setTesting(null);
  };
  return list.loading ? <Loading /> : (
    <div className="space-y-2">
      <ErrorNote error={list.error} onRetry={list.reload} />
      <p className="text-xs text-muted-foreground">Sensors this device runs (from its policy and automations). What they find shows up as events.</p>
      {!list.data?.length ? <Empty>No sensors.</Empty> : list.data.map((s) => (
        <div key={s.id} className="border border-border rounded-lg px-3 py-2">
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0"><div className="text-sm font-medium">{s.name}</div><div className="text-xs text-muted-foreground">{s.description}</div></div>
            <Pill>{s.source}</Pill>
            <Button size="sm" variant="outline" disabled={!d.online || testing === s.id} onClick={() => test(s)}>
              {testing === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} Test
            </Button>
          </div>
          {out[s.id] != null && <div className="mt-2"><JsonView value={out[s.id]} /></div>}
        </div>
      ))}
    </div>
  );
}

function CommandRunner({ d }) {
  const win = String(d.platform).toLowerCase() === "windows";
  const [command, setCommand] = useState("");
  const [language, setLanguage] = useState(win ? "powershell" : "bash");
  const [runAsUser, setRunAsUser] = useState("");
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState([]);
  const run = async () => {
    setRunning(true);
    const key = Date.now();
    setHistory((h) => [{ key, command, status: "sending…", output: "" }, ...h]);
    const update = (patch) => setHistory((h) => h.map((x) => (x.key === key ? { ...x, ...patch } : x)));
    try {
      const r = await runDeviceAction(d.id, "run-command", { command, language, ...(runAsUser ? { runAsUser } : {}) });
      const id = actionIdOf(r);
      update({ status: id ? "waiting for the device…" : "sent", id });
      if (id) {
        const res = await waitForAction(id, { onUpdate: (a) => update({ status: a?.status || "running" }) });
        update({ status: res?.status || "no answer yet", output: actionOutput(res) || (res ? "" : "The device hasn't answered within 2 minutes. Check again under its events.") });
      }
    } catch (e) { update({ status: "failed", output: e.message }); }
    setRunning(false);
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Select value={language} onChange={setLanguage} options={win ? [["powershell", "PowerShell"], ["cmd", "cmd"], ["python3", "Python 3"]] : [["bash", "bash"], ["zsh", "zsh"], ["python3", "Python 3"]]} />
        <Input value={runAsUser} onChange={(e) => setRunAsUser(e.target.value)} placeholder="Run as user (optional)" className="w-56 h-9" />
      </div>
      <Textarea value={command} onChange={(e) => setCommand(e.target.value)} rows={4} className="font-mono text-xs"
        placeholder={win ? "Get-Service | Where-Object Status -eq 'Stopped'" : "df -h"} />
      <div className="flex items-center gap-2">
        <Button size="sm" disabled={!command.trim() || running || !d.online} onClick={run}><Terminal className="h-3.5 w-3.5 mr-1" /> {running ? "Running…" : "Run"}</Button>
        {!d.online && <span className="text-xs text-amber-600">The device is offline.</span>}
        <span className="text-xs text-muted-foreground">Runs as the NetLock agent (SYSTEM / root) unless a user is named.</span>
      </div>
      {history.map((h) => (
        <div key={h.key} className="border border-border rounded-lg">
          <div className="px-3 py-1.5 text-xs flex gap-2 border-b border-border"><span className="font-mono truncate flex-1">{h.command}</span><span className="text-muted-foreground">{h.status}</span></div>
          {h.output && <pre className="text-xs whitespace-pre-wrap p-3 max-h-80 overflow-auto">{h.output}</pre>}
        </div>
      ))}
    </div>
  );
}

export default function NetLockDeviceDetail({ device, onClose, onChanged, consoleUrl = DEFAULT_CONSOLE_URL, tenants, locations }) {
  // NetLock has no API or link that starts a remote session (it runs only in its console or
  // Relay App), so get as close as possible: open the console's Devices page in one reused
  // tab — where you stay signed in — with the device name on the clipboard to paste into search.
  const [remoteHint, setRemoteHint] = useState("");
  const openRemote = async (name) => {
    window.open(`${String(consoleUrl).replace(/\/$/, "")}/devices`, "netlock-console");
    let copied = false;
    try { await navigator.clipboard.writeText(name || ""); copied = true; } catch { /* not allowed */ }
    setRemoteHint(copied ? `"${name}" copied: paste it into the console search, open the device, then Remote Control.` : `In the console, search for "${name}", open it, then Remote Control.`);
    setTimeout(() => setRemoteHint(""), 12000);
  };
  const id = deviceIdOf(device);
  const [tab, setTab] = useState("overview");
  const [modal, setModal] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(null);
  const dev = useLoad(() => (id ? nlGet(`/v1/devices/${id}`) : Promise.reject(new Error("This asset isn't linked to a NetLock device."))), [id]);
  const extra = useLoad(() => (tenants && locations ? Promise.resolve({ tenants, locations }) : Promise.all([nlAll("/v1/tenants"), nlAll("/v1/locations")]).then(([t, l]) => ({ tenants: t, locations: l }))), [id]);
  const d = dev.data;

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !modal && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, modal]);

  const act = async (verb, label) => {
    setBusy(verb); setResult(null);
    try { await runDeviceAction(id, verb); setResult({ ok: true, text: `${label} sent to ${d.deviceName}.` }); }
    catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(null);
  };

  const TABS = [["overview", "Overview"], ["updates", "Updates"], ["software", "Software"], ["services", "Services"], ["processes", "Processes"],
    ["network", "Network"], ["events", "Events"], ["sensors", "Sensors"], ["command", "Run command"]];

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-5xl h-full bg-background border-l border-border shadow-2xl flex flex-col">
        <div className="px-5 py-3 border-b border-border flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              {d && <OnlineDot online={d.online} />}
              <h2 className="font-semibold text-lg truncate">{d?.deviceName || device?.deviceName || device?.device_name || device?.name || "Device"}</h2>
              {d?.rebootRequired && <Pill tone="warn">Reboot needed</Pill>}
              {d && !d.authorized && <Pill tone="bad">Not authorised</Pill>}
            </div>
            {d && <div className="text-xs text-muted-foreground">{d.tenantName} · {d.locationName}{d.groupName && d.groupName !== "-" ? ` · ${d.groupName}` : ""} · {d.online ? "online" : `last seen ${timeAgo(d.lastAccess)}`}</div>}
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-5 w-5" /></button>
        </div>
        {d && (
          <div className="px-5 py-2 border-b border-border flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => openRemote(d.deviceName)} title="Opens the NetLock console on Devices (reusing its tab) and copies this device's name to paste into its search"><ExternalLink className="h-3.5 w-3.5 mr-1" /> Remote control</Button>
            <Button size="sm" variant="outline" disabled={!!busy || !d.online} onClick={() => act("sync", "Policy refresh")}><RefreshCw className="h-3.5 w-3.5 mr-1" /> Refresh policy</Button>
            <Button size="sm" variant="outline" disabled={!d.online} onClick={() => setModal("script")}><Terminal className="h-3.5 w-3.5 mr-1" /> Run script</Button>
            <ConfirmButton disabled={!!busy || !d.online} confirmText="Reboot now?" onConfirm={() => act("reboot", "Reboot")}><RotateCcw className="h-3.5 w-3.5 mr-1" /> Reboot</ConfirmButton>
            <ConfirmButton disabled={!!busy || !d.online} confirmText="Shut down now?" onConfirm={() => act("shutdown", "Shut down")}><Power className="h-3.5 w-3.5 mr-1" /> Shut down</ConfirmButton>
            {!d.online && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act("wake-on-lan", "Wake-on-LAN")}><Zap className="h-3.5 w-3.5 mr-1" /> Wake</Button>}
            <Button size="sm" variant="outline" disabled={!extra.data} onClick={() => setModal("move")}><MoveRight className="h-3.5 w-3.5 mr-1" /> Move</Button>
            {remoteHint && <p className="w-full text-xs text-blue-700 dark:text-blue-400">{remoteHint}</p>}
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {result && <div className="mb-3"><Result result={result} /></div>}
          <ErrorNote error={dev.error} onRetry={dev.reload} />
          {dev.loading && !d ? <Loading /> : d && (
            <>
              <Tabs tabs={TABS} value={tab} onChange={setTab} />
              {tab === "overview" && <Overview d={d} onSaved={() => { dev.reload(); onChanged?.(); }} />}
              {tab === "updates" && <Updates d={d} />}
              {tab === "software" && <InventoryList d={d} section="software" searchKeys={["name", "vendor"]} columns={[
                { key: "name", label: "Name" }, { key: "version", label: "Version" }, { key: "vendor", label: "Publisher" },
                { key: "installedDate", label: "Installed", render: (r) => /^\d{8}$/.test(r.installedDate || "") ? `${r.installedDate.slice(6)}/${r.installedDate.slice(4, 6)}/${r.installedDate.slice(0, 4)}` : (r.installedDate || "—") },
              ]} />}
              {tab === "services" && <InventoryList d={d} section="services" searchKeys={["name", "displayName"]} columns={[
                { key: "displayName", label: "Service", render: (r) => <div><div>{r.displayName || r.name}</div><div className="text-xs text-muted-foreground">{r.name}</div></div> },
                { key: "status", label: "Status", render: (r) => <Pill tone={/run|active/i.test(r.status) ? "good" : "muted"}>{r.status}</Pill> },
                { key: "startType", label: "Start" }, { key: "loginAs", label: "Runs as" },
              ]} />}
              {tab === "processes" && <InventoryList d={d} section="processes" searchKeys={["name", "user", "path"]} columns={[
                { key: "name", label: "Process" }, { key: "pid", label: "PID" }, { key: "cpu", label: "CPU %" }, { key: "ram", label: "RAM %" }, { key: "user", label: "User" },
              ]} />}
              {tab === "network" && <InventoryList d={d} section="network-adapters" searchKeys={["name", "description", "ipAddress"]} columns={[
                { key: "name", label: "Adapter", render: (r) => <div><div>{r.name || r.description}</div><div className="text-xs text-muted-foreground">{r.description}</div></div> },
                { key: "ipAddress", label: "IP", render: (r) => r.ipAddress || r.ipv4 || r.ipAddresses || "—" },
                { key: "macAddress", label: "MAC", render: (r) => r.macAddress || r.mac || "—" },
                { key: "status", label: "Status", render: (r) => r.status || r.operationalStatus || "—" },
              ]} />}
              {tab === "events" && <Events d={d} />}
              {tab === "sensors" && <Sensors d={d} />}
              {tab === "command" && <CommandRunner d={d} />}
            </>
          )}
        </div>
      </div>
      {modal === "script" && d && <RunScriptModal ids={[d.id]} devices={[d]} onClose={() => setModal(null)} />}
      {modal === "move" && d && extra.data && (
        <MoveModal ids={[d.id]} tenants={extra.data.tenants} locations={extra.data.locations} onClose={() => setModal(null)}
          onDone={() => { dev.reload(); onChanged?.(); }} />
      )}
    </div>
  );
}

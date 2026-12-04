import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { nlAll, nlPost, runDeviceAction, actionIdOf, waitForAction, actionOutput } from "@/lib/netlock";
import {
  Loader2, RefreshCw, ExternalLink, Megaphone, Copy, Check, Undo2, Monitor, Settings2, ChevronDown, ChevronRight,
  ShieldCheck, Sparkles, Wrench, AlertTriangle, MinusCircle, Pencil, Play,
} from "lucide-react";

const errMsg = (e) => e?.response?.data?.error || e?.message || String(e);
const fmtDay = (d) => d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
const fmtWhen = (d) => d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

const TYPE = {
  B: { label: "Security update", tone: "bg-blue-500/10 text-blue-700 border-blue-500/30" },
  D: { label: "Optional preview", tone: "bg-slate-500/10 text-slate-700 border-slate-500/30" },
  OOB: { label: "Urgent fix", tone: "bg-red-500/10 text-red-700 border-red-500/30" },
  hotpatch: { label: "Hotpatch", tone: "bg-slate-500/10 text-slate-700 border-slate-500/30" },
  feature: { label: "New Office version", tone: "bg-orange-500/10 text-orange-700 border-orange-500/30" },
  fixes: { label: "Office fixes", tone: "bg-slate-500/10 text-slate-700 border-slate-500/30" },
  service: { label: "365 services (weekly)", tone: "bg-violet-500/10 text-violet-700 border-violet-500/30" },
};
const KIND = {
  new_feature: { label: "New", icon: Sparkles, tone: "text-emerald-700" },
  change: { label: "Changed", icon: Pencil, tone: "text-amber-700" },
  removed: { label: "Removed", icon: MinusCircle, tone: "text-red-700" },
  fix: { label: "Fixed", icon: Wrench, tone: "text-slate-600" },
  security: { label: "Security", icon: ShieldCheck, tone: "text-blue-700" },
  known_issue: { label: "Known issue", icon: AlertTriangle, tone: "text-red-700" },
};
const ORDER = ["new_feature", "change", "removed", "known_issue", "fix", "security"];
const UNDO = {
  setting: { label: "Can be switched off", tone: "bg-emerald-500/10 text-emerald-700 border-emerald-500/30" },
  remove_update: { label: "Only by removing the update", tone: "bg-amber-500/10 text-amber-700 border-amber-500/30" },
  not_possible: { label: "Can't be undone", tone: "bg-red-500/10 text-red-700 border-red-500/30" },
  not_needed: { label: "No need", tone: "bg-muted text-muted-foreground border-border" },
};
const WHO = { everyone: "Everyone will notice", some: "Some people will notice", admins: "Mainly admins", hardly_anyone: "Hardly anyone will notice" };
const IMPORTANCE = { high: "bg-red-500/10 text-red-700 border-red-500/30", medium: "bg-amber-500/10 text-amber-700 border-amber-500/30", low: "bg-muted text-muted-foreground border-border" };

const Pill = ({ tone, children }) => <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${tone}`}>{children}</span>;

function CopyBtn({ text }) {
  const [ok, setOk] = useState(false);
  return (
    <button className="text-muted-foreground hover:text-foreground" title="Copy" onClick={async () => { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1200); }}>
      {ok ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

function Command({ c }) {
  return (
    <div className="rounded-md border border-border bg-muted/40">
      <div className="flex items-center gap-2 px-2.5 py-1 border-b border-border text-xs text-muted-foreground"><span className="flex-1">{c.label}</span><CopyBtn text={c.command} /></div>
      <pre className="px-2.5 py-2 text-[11px] font-mono whitespace-pre-wrap break-all">{c.command}</pre>
    </div>
  );
}

function Change({ c }) {
  const [open, setOpen] = useState(false);
  const K = KIND[c.kind] || KIND.change;
  const U = UNDO[c.undo?.possible] || UNDO.not_needed;
  const more = c.undo?.tech_steps || c.undo?.command || (c.undo?.client_steps && c.undo?.possible === "setting");
  return (
    <div className="py-2.5 border-b border-border last:border-0">
      <div className="flex items-start gap-2">
        <K.icon className={`h-4 w-4 mt-0.5 shrink-0 ${K.tone}`} />
        <div className="flex-1 min-w-0">
          <p className="text-sm"><span className="font-medium">{c.area}: {c.title}.</span> {c.what_changed}</p>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <Pill tone={U.tone}>{U.label}</Pill>
            {c.for_clients === false && <Pill tone="bg-muted text-muted-foreground border-border">Admins only, not in the client post</Pill>}
            {c.action_by && <Pill tone="bg-amber-500/10 text-amber-700 border-amber-500/30">Action by {fmtDay(c.action_by)}</Pill>}
            <span className="text-[11px] text-muted-foreground">{WHO[c.who_notices] || ""}{c.gradual ? " · rolling out gradually" : ""}</span>
            {c.mc_id && (c.link ? <a href={c.link} target="_blank" rel="noreferrer" className="text-[11px] text-primary inline-flex items-center gap-0.5">{c.mc_id} <ExternalLink className="h-3 w-3" /></a> : <span className="text-[11px] text-muted-foreground">{c.mc_id}</span>)}
            {more && <button className="text-[11px] text-primary inline-flex items-center gap-0.5" onClick={() => setOpen(!open)}>{open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />} How to undo</button>}
          </div>
          {open && (
            <div className="mt-2 space-y-2 text-xs">
              {c.undo?.client_steps && <p><span className="font-medium">Client:</span> {c.undo.client_steps}</p>}
              {c.undo?.tech_steps && <p><span className="font-medium">Technician (whole business):</span> {c.undo.tech_steps}</p>}
              {c.undo?.command && <><Command c={{ label: "PowerShell (written by AI: check it before running)", command: c.undo.command }} /></>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Managed devices with the KB, by client, with "remove from this device" for admins. */
function Devices({ u, onRefresh, refreshing }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState({});
  const d = u.devices;
  if (u.kind !== "windows") return null;
  const remove = async (row) => {
    if (!window.confirm(`Remove ${u.kb} from ${row.device_name}${row.client_name ? ` (${row.client_name})` : ""}?\n\nThe device will need a restart.${["B", "OOB"].includes(u.update_type) ? " This update has security fixes, so the device will be less protected until it's updated again." : ""}\n\nTo stop it reinstalling, decline ${u.kb} in the NetLock patch policy.`)) return;
    setBusy(row.device_id);
    try { await nlPost(`/v1/devices/${row.device_id}/actions/patch-uninstall`, { updateId: row.update_id, updateSource: row.update_source }); setDone((x) => ({ ...x, [row.device_id]: "Removal started" })); }
    catch (e) { setDone((x) => ({ ...x, [row.device_id]: `Failed: ${errMsg(e)}` })); }
    setBusy("");
  };
  const Group = ({ rows, removable }) => {
    const by = rows.reduce((m, r) => { (m[r.client_name || "Not linked to a client"] ||= []).push(r); return m; }, {});
    return Object.entries(by).map(([client, list]) => (
      <div key={client} className="py-1.5">
        <p className="text-xs font-medium text-muted-foreground">{client}</p>
        {list.map((r) => (
          <div key={r.device_id} className="flex items-center gap-2 text-sm py-0.5">
            <Monitor className={`h-3.5 w-3.5 ${r.online ? "text-emerald-600" : "text-muted-foreground"}`} />
            <span className="flex-1 truncate">{r.device_name} <span className="text-xs text-muted-foreground">{r.os}{r.installed_at ? ` · installed ${fmtDay(r.installed_at)}` : ""}</span></span>
            {done[r.device_id] ? <span className="text-xs text-muted-foreground">{done[r.device_id]}</span>
              : removable && user?.role === "admin" && <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" disabled={!!busy || !r.online} title={r.online ? "" : "The device is offline"} onClick={() => remove(r)}>{busy === r.device_id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Undo2 className="h-3 w-3" />} Remove from this device</Button>}
          </div>
        ))}
      </div>
    ));
  };
  return (
    <section className="rounded-xl border border-border p-4 space-y-2">
      <div className="flex items-center gap-2">
        <h3 className="font-semibold text-sm flex-1">Our managed devices</h3>
        <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" disabled={refreshing} onClick={onRefresh}>{refreshing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />} Check again</Button>
      </div>
      {!d ? <p className="text-sm text-muted-foreground">Not checked yet.</p> : <>
        <p className="text-xs text-muted-foreground">Installed on {d.installed.length}, waiting to install on {d.waiting.length}, of {d.checked} devices on these Windows versions (checked {fmtWhen(d.checked_at)}).{user?.role !== "admin" && d.installed.length ? " Only admins can remove updates." : ""}</p>
        {d.installed.length > 0 && <div><p className="text-xs font-semibold mt-1">Installed</p><Group rows={d.installed} removable /></div>}
        {d.waiting.length > 0 && <div><p className="text-xs font-semibold mt-1">Waiting to install</p><Group rows={d.waiting} /></div>}
      </>}
    </section>
  );
}

/** Office: run the rollback (or pause/resume) on one device through NetLock. */
function RunOnDevice({ commands }) {
  const { user } = useAuth();
  const [devices, setDevices] = useState(null);
  const [dev, setDev] = useState("");
  const [cmd, setCmd] = useState(0);
  const [out, setOut] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!["admin", "manager", "technician"].includes(user?.role)) return null;
  const load = async () => { try { setDevices((await nlAll("/v1/devices", null, 2000)).filter((d) => String(d.platform).toLowerCase() === "windows").sort((a, b) => String(a.tenantName).localeCompare(String(b.tenantName)) || a.deviceName.localeCompare(b.deviceName))); } catch (e) { setOut(errMsg(e)); } };
  const run = async () => {
    const d = devices.find((x) => String(x.id) === dev);
    const c = commands[cmd];
    if (!d || !window.confirm(`Run "${c.label}" on ${d.deviceName} (${d.tenantName})?${c.rollback ? "\n\nOffice apps on that computer will close without warning. Make sure the user has saved their work." : ""}`)) return;
    setBusy(true); setOut("Sending…");
    try {
      const r = await runDeviceAction(d.id, "run-command", { command: c.command, language: "powershell" });
      const id = actionIdOf(r);
      if (id) { const res = await waitForAction(id, { onUpdate: (a) => setOut(a?.status || "running") }); setOut(`${res?.status || "no answer yet"}\n${actionOutput(res) || ""}`); }
      else setOut("Sent.");
    } catch (e) { setOut(`Failed: ${errMsg(e)}`); }
    setBusy(false);
  };
  if (!devices) return <Button size="sm" variant="outline" className="gap-1.5" onClick={load}><Play className="h-3.5 w-3.5" /> Run on a device…</Button>;
  return (
    <div className="space-y-2 rounded-md border border-border p-2.5">
      <div className="flex flex-wrap gap-2">
        <select className="h-9 rounded-md border border-input bg-background text-sm px-2" value={cmd} onChange={(e) => setCmd(Number(e.target.value))}>
          {commands.map((c, i) => <option key={i} value={i}>{c.label}</option>)}
        </select>
        <select className="h-9 rounded-md border border-input bg-background text-sm px-2 min-w-56" value={dev} onChange={(e) => setDev(e.target.value)}>
          <option value="">Choose a device…</option>
          {devices.map((d) => <option key={d.id} value={d.id} disabled={!d.online}>{d.tenantName} · {d.deviceName}{d.online ? "" : " (offline)"}</option>)}
        </select>
        <Button size="sm" disabled={!dev || busy} onClick={run} className="gap-1.5">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} Run</Button>
      </div>
      {out && <pre className="text-[11px] font-mono whitespace-pre-wrap bg-muted/40 rounded p-2">{out}</pre>}
    </div>
  );
}

function Detail({ u, onChanged }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const b = u.brief || {};
  const act = async (k, payload) => {
    setBusy(k); setErr("");
    try {
      const r = await base44.functions.invoke("msUpdates", { ...payload, id: u.id });
      if (r.data?.error) throw new Error(r.data.error);
      if (k === "post" && r.data.post_id) navigate(`/campaigns/posts/${r.data.post_id}`);
      await onChanged();
    } catch (e) { setErr(errMsg(e)); }
    setBusy("");
  };
  const changes = useMemo(() => [...(b.changes || [])].sort((x, y) => ORDER.indexOf(x.kind) - ORDER.indexOf(y.kind)), [b.changes]);
  const counts = changes.reduce((m, c) => { m[c.kind] = (m[c.kind] || 0) + 1; return m; }, {});
  const canRun = ["admin", "manager", "technician"].includes(user?.role);
  const canPost = ["admin", "manager", "sales"].includes(user?.role);
  const T = TYPE[u.update_type] || { label: u.update_type, tone: IMPORTANCE.low };

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-1.5 mb-1">
          <Pill tone={T.tone}>{T.label}</Pill>
          {b.importance && <Pill tone={IMPORTANCE[b.importance]}>{b.importance} importance</Pill>}
          <span className="text-xs text-muted-foreground">{u.kind === "m365svc" ? `${u.messages?.length || 0} Message Center posts${u.complete ? "" : " so far (this week isn't over)"}` : `Released ${fmtDay(u.release_date)} · ${(u.versions || []).join(", ")}`}</span>
        </div>
        <h2 className="text-lg font-semibold">{u.headline || u.title}</h2>
        <p className="text-xs text-muted-foreground">{u.title} · <a href={u.url} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-0.5">Microsoft's notes <ExternalLink className="h-3 w-3" /></a></p>
      </div>

      <div className="flex flex-wrap gap-2">
        {canPost && u.status === "ready" && (u.post_id
          ? <Button size="sm" variant="outline" className="gap-1.5" onClick={() => navigate(`/campaigns/posts/${u.post_id}`)}><Megaphone className="h-3.5 w-3.5" /> Open client post</Button>
          : <Button size="sm" className="gap-1.5" disabled={!!busy} onClick={() => act("post", { action: "post" })}>{busy === "post" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Megaphone className="h-3.5 w-3.5" />} Make client post</Button>)}
        {canRun && <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy || u.status === "writing"} onClick={() => act("brief", { action: "brief", auto_post: false })}>{busy === "brief" || u.status === "writing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} {u.briefed_at ? "Write the brief again" : "Write the brief"}</Button>}
      </div>
      {busy === "brief" && <p className="text-xs text-muted-foreground">Reading Microsoft's notes and checking the undo steps. This takes a minute or two.</p>}
      {busy === "post" && <p className="text-xs text-muted-foreground">Writing the email, social posts and article…</p>}
      {(err || u.error) && <p className="text-sm text-red-600">{err || u.error}</p>}

      {u.status !== "ready" ? (
        <p className="text-sm text-muted-foreground">{u.status === "skipped" ? "None of our managed devices run this Windows version, so no brief was written. You can still write one." : u.status === "writing" ? "The brief is being written." : "No brief yet."}</p>
      ) : <>
        <section className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-border p-4"><p className="text-xs font-semibold text-muted-foreground mb-1">For our technicians</p><p className="text-sm">{b.summary_tech}</p></div>
          <div className="rounded-xl border border-border p-4"><p className="text-xs font-semibold text-muted-foreground mb-1">For clients</p><p className="text-sm">{b.summary_client}</p><p className="text-sm mt-2"><span className="font-medium">Our advice:</span> {b.install_advice}</p></div>
        </section>
        {u.security && <p className="text-xs text-muted-foreground">Patch Tuesday {u.security.month}: {u.security.total} {u.security.scope === "office" ? "Office" : "Windows"} vulnerabilities fixed, {u.security.critical} critical, {u.security.exploited} already being exploited. <a href={u.security.url} target="_blank" rel="noreferrer" className="text-primary">Security update guide</a></p>}

        <section className="rounded-xl border border-border p-4">
          <div className="flex flex-wrap items-baseline gap-2 mb-1">
            <h3 className="font-semibold text-sm">Every change ({changes.length})</h3>
            <span className="text-xs text-muted-foreground">{ORDER.filter((k) => counts[k]).map((k) => `${counts[k]} ${KIND[k].label.toLowerCase()}`).join(" · ")}</span>
          </div>
          {changes.map((c, i) => <Change key={i} c={c} />)}
        </section>

        {b.known_issues?.length > 0 && (
          <section className="rounded-xl border border-red-300 bg-red-50/50 p-4 space-y-2">
            <h3 className="font-semibold text-sm text-red-800">Known problems</h3>
            {b.known_issues.map((k, i) => <p key={i} className="text-sm"><span className="font-medium">{k.title}.</span> {k.detail}{k.workaround ? <><br /><span className="text-xs"><span className="font-medium">Workaround:</span> {k.workaround}</span></> : null}</p>)}
          </section>
        )}

        {u.undo && (
          <section className="rounded-xl border border-border p-4 space-y-2">
            <h3 className="font-semibold text-sm flex items-center gap-1.5"><Undo2 className="h-4 w-4" /> {u.kind === "m365svc" ? "Switching changes off" : "Undo the whole update"}</h3>
            <p className="text-sm"><span className="font-medium">What we tell clients:</span> {u.undo.client}</p>
            <p className="text-sm"><span className="font-medium">Technicians:</span> {u.undo.tech}</p>
            {(u.undo.commands || []).map((c, i) => <Command key={i} c={c} />)}
            {u.kind === "m365" && <RunOnDevice commands={u.undo.commands || []} />}
          </section>
        )}
        <Devices u={u} refreshing={busy === "devices"} onRefresh={() => act("devices", { action: "devices" })} />
        {b.sources?.length > 0 && <p className="text-xs text-muted-foreground">Sources: {b.sources.map((s, i) => <a key={i} href={s.url} target="_blank" rel="noreferrer" className="text-primary mr-2">{s.title}</a>)}</p>}
      </>}
    </div>
  );
}

/** Microsoft 365 Message Center: an app registration in our tenant with read-only ServiceMessage.Read.All. */
function M365Connection({ status, isAdmin, onChange }) {
  const [form, setForm] = useState({ tenant_id: "", client_id: "", client_secret: "" });
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [guide, setGuide] = useState(!status?.connected);
  const go = async (k, payload) => {
    setBusy(k); setMsg("");
    try {
      const r = await base44.functions.invoke("msUpdates", payload);
      if (r.data?.error) throw new Error(r.data.error);
      if (r.data.m365) onChange(r.data.m365);
      setMsg(k === "disconnect" ? "Disconnected." : `Connected: ${r.data.messages_last_week} Message Center posts in the last week. Press Check for updates to write the weekly brief.`);
      if (k === "connect") setForm({ tenant_id: "", client_id: "", client_secret: "" });
    } catch (e) { setMsg(errMsg(e)); }
    setBusy("");
  };
  const field = (k, label, ph, type = "text") => <label key={k} className="block text-xs text-muted-foreground">{label}<input type={type} autoComplete="off" className="mt-0.5 w-full h-9 rounded-md border border-input bg-background text-sm px-2 text-foreground" placeholder={ph} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>;
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <p className="text-sm font-medium">Microsoft 365 services (Message Center)</p>
      {status?.connected
        ? <p className="text-sm">Connected to tenant <span className="font-mono text-xs">{status.tenant_id}</span>{status.source === "env" ? " (from .env)" : ""}.{status.last_ok ? ` Last read ${fmtWhen(status.last_ok)}.` : ""}{status.last_error ? <span className="text-red-600"> Last problem: {status.last_error}</span> : null}</p>
        : <p className="text-sm text-muted-foreground">Not connected. Connect it to get a weekly brief of changes to Teams, Outlook, Exchange, SharePoint and OneDrive.</p>}
      <button className="text-xs text-primary inline-flex items-center gap-0.5" onClick={() => setGuide(!guide)}>{guide ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />} How to set it up (about 5 minutes)</button>
      {guide && (
        <ol className="list-decimal pl-5 text-xs space-y-1 text-muted-foreground">
          <li>Sign in to <a className="text-primary" href="https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" target="_blank" rel="noreferrer">entra.microsoft.com → App registrations</a> as a Global Administrator of your own tenant, and press <b>New registration</b>. Name it "Netevo PSA Message Center", single tenant, no redirect URI.</li>
          <li>On the new app's <b>Overview</b>, copy the <b>Application (client) ID</b> and <b>Directory (tenant) ID</b>.</li>
          <li><b>API permissions → Add a permission → Microsoft Graph → Application permissions</b>, tick <b>ServiceMessage.Read.All</b>, add it, then press <b>Grant admin consent</b>. It can only read Message Center posts.</li>
          <li><b>Certificates &amp; secrets → New client secret</b> (24 months), and copy its <b>Value</b> (not the Secret ID). Put a reminder in the calendar to renew it.</li>
          <li>Paste the three values below and press Connect. The secret is checked with Microsoft first, then stored encrypted and never shown again.</li>
        </ol>
      )}
      {isAdmin ? (
        <div className="grid gap-2 sm:grid-cols-3">
          {field("tenant_id", "Directory (tenant) ID", "00000000-0000-…")}
          {field("client_id", "Application (client) ID", "00000000-0000-…")}
          {field("client_secret", "Client secret value", "••••••••", "password")}
          <div className="sm:col-span-3 flex flex-wrap gap-2">
            <Button size="sm" disabled={!!busy || !form.tenant_id || !form.client_id || !form.client_secret} onClick={() => go("connect", { action: "m365_connect", ...form })}>{busy === "connect" ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}{status?.connected ? "Replace connection" : "Connect"}</Button>
            {status?.connected && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => go("test", { action: "m365_test" })}>Test</Button>}
            {status?.connected && status.source === "settings" && <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => window.confirm("Disconnect Microsoft 365? Weekly service briefs will stop.") && go("disconnect", { action: "m365_disconnect" })}>Disconnect</Button>}
          </div>
        </div>
      ) : <p className="text-xs text-muted-foreground">Only an admin can connect it.</p>}
      {msg && <p className="text-xs">{msg}</p>}
    </div>
  );
}

function SettingsPanel({ onClose }) {
  const [s, setS] = useState(null);
  const [canEdit, setCanEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [m365, setM365] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => { base44.functions.invoke("msUpdates", { action: "settings" }).then((r) => { setS(r.data.settings); setCanEdit(r.data.can_edit); setM365(r.data.m365); setIsAdmin(r.data.is_admin); }); }, []);
  if (!s) return <div className="rounded-xl border border-border p-4"><Loader2 className="h-4 w-4 animate-spin" /></div>;
  const toggle = (k, v) => setS({ ...s, [k]: s[k].includes(v) ? s[k].filter((x) => x !== v) : [...s[k], v] });
  const save = async () => { setSaving(true); await base44.functions.invoke("msUpdates", { action: "settings", save: s }); setSaving(false); onClose(); };
  const Box = ({ on, onChange, children }) => <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={on} disabled={!canEdit} onChange={onChange} /> {children}</label>;
  return (
    <div className="rounded-xl border border-border p-4 space-y-3">
      <Box on={s.enabled} onChange={() => setS({ ...s, enabled: !s.enabled })}>Check for new updates at 7am and 8pm</Box>
      <Box on={s.only_our_versions} onChange={() => setS({ ...s, only_our_versions: !s.only_our_versions })}>Only brief Windows versions our managed devices run</Box>
      <Box on={s.auto_post} onChange={() => setS({ ...s, auto_post: !s.auto_post })}>Draft a client post automatically (it still needs approving before it's sent) for:</Box>
      <div className="flex flex-wrap gap-3 pl-6">
        {["B", "OOB", "D", "feature", "fixes", "service"].map((t) => <Box key={t} on={s.post_types.includes(t)} onChange={() => toggle("post_types", t)}>{TYPE[t].label}</Box>)}
      </div>
      <p className="text-sm">Office channels:</p>
      <div className="flex flex-wrap gap-3 pl-6">
        {[["Current", "Current"], ["MonthlyEnterprise", "Monthly Enterprise"], ["SemiAnnual", "Semi-Annual Enterprise"]].map(([k, l]) => <Box key={k} on={s.office_channels.includes(k)} onChange={() => toggle("office_channels", k)}>{l}</Box>)}
      </div>
      <div className="flex gap-2">{canEdit && <Button size="sm" disabled={saving} onClick={save}>Save</Button>}<Button size="sm" variant="ghost" onClick={onClose}>Close</Button></div>
      <M365Connection status={m365} isAdmin={isAdmin} onChange={setM365} />
    </div>
  );
}

export default function MsUpdates() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState(null);
  const [checking, setChecking] = useState("");
  const [msg, setMsg] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [settings, setSettings] = useState(false);
  const id = params.get("id");
  const load = async () => setList(await base44.entities.MsUpdate.list("-release_date", 300));
  useEffect(() => { load(); }, []);
  const shown = (list || []).filter((u) => showAll || u.status !== "skipped");
  const sel = (list || []).find((u) => u.id === id) || shown[0];
  useEffect(() => {
    if (sel && user?.email && !(sel.seen_by || []).includes(user.email)) base44.functions.invoke("msUpdates", { action: "seen", id: sel.id }).catch(() => {});
  }, [sel?.id]);

  // Look for new updates, then write each new brief one at a time so progress shows.
  const check = async () => {
    setChecking("Looking for new updates…"); setMsg("");
    try {
      const r = await base44.functions.invoke("msUpdates", { action: "check", force: true });
      if (r.data?.error) throw new Error(r.data.error);
      await load();
      const todo = (await base44.entities.MsUpdate.filter({ status: "new" }, "release_date", 20));
      let n = 0;
      for (const u of todo) {
        n++; setChecking(`Writing brief ${n} of ${todo.length}: ${u.title}`);
        await base44.functions.invoke("msUpdates", { action: "brief", id: u.id }).catch(() => {});
        await load();
      }
      setMsg(`${r.data.added} new update${r.data.added === 1 ? "" : "s"} found${todo.length ? `, ${todo.length} brief${todo.length === 1 ? "" : "s"} written` : ""}. Our devices run ${(r.data.our_versions || []).join(", ") || "no Windows versions NetLock knows"}.${r.data.service ? ` Microsoft 365 services: ${r.data.service.weeks.join(", ")}.` : " Microsoft 365 services aren't connected (Settings)."}${r.data.errors?.length ? ` Problems: ${r.data.errors.join("; ")}` : ""}`);
    } catch (e) { setMsg(errMsg(e)); }
    setChecking("");
  };

  const skipped = (list || []).filter((u) => u.status === "skipped").length;
  return (
    <div className="p-4 md:p-6 space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-64">
          <h1 className="text-2xl font-bold">Microsoft Updates</h1>
          <p className="text-sm text-muted-foreground">Every new Windows and Microsoft 365 update (and a weekly round-up of Microsoft 365 service changes), with each change in plain English, how to undo it, and which of our clients' devices have it.</p>
        </div>
        <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setSettings(!settings)}><Settings2 className="h-4 w-4" /> Settings</Button>
        {["admin", "manager", "technician"].includes(user?.role) && <Button size="sm" className="gap-1.5" disabled={!!checking} onClick={check}>{checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Check for updates</Button>}
      </div>
      {settings && <SettingsPanel onClose={() => setSettings(false)} />}
      {checking && <p className="text-sm text-muted-foreground">{checking}</p>}
      {msg && <p className="text-sm">{msg}</p>}

      {!list ? <Loader2 className="h-5 w-5 animate-spin" /> : !list.length ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No updates yet. Press <span className="font-medium">Check for updates</span> to look at the last five weeks.</div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <div className="space-y-1.5">
            {shown.map((u) => {
              const T = TYPE[u.update_type] || { label: u.update_type, tone: IMPORTANCE.low };
              const unread = user?.email && u.status === "ready" && !(u.seen_by || []).includes(user.email);
              return (
                <button key={u.id} onClick={() => setParams({ id: u.id })} className={`w-full text-left rounded-lg border p-3 transition-colors ${sel?.id === u.id ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"}`}>
                  <div className="flex items-center gap-1.5 mb-1">
                    <Pill tone={T.tone}>{T.label}</Pill>
                    <span className="text-[11px] text-muted-foreground flex-1">{fmtDay(u.release_date)}</span>
                    {unread && <span className="h-2 w-2 rounded-full bg-primary" />}
                  </div>
                  <p className={`text-sm leading-snug ${unread ? "font-semibold" : "font-medium"}`}>{u.headline || u.title}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {u.kind === "m365svc" ? `${u.messages?.length || 0} posts${u.complete ? "" : " so far"}` : (u.kb || u.versions?.[0])}
                    {u.status === "writing" && " · writing…"}{u.status === "new" && " · brief not written yet"}{u.status === "error" && " · brief failed"}{u.status === "skipped" && " · not on our devices"}
                    {u.devices ? ` · on ${u.devices.installed.length} of our devices` : ""}{u.post_id ? " · post drafted" : ""}
                  </p>
                </button>
              );
            })}
            {skipped > 0 && <button className="text-xs text-primary px-1" onClick={() => setShowAll(!showAll)}>{showAll ? "Hide" : "Show"} {skipped} update{skipped === 1 ? "" : "s"} for Windows versions we don't manage</button>}
          </div>
          <div className="min-w-0">{sel && <Detail key={sel.id} u={sel} onChanged={load} />}</div>
        </div>
      )}
    </div>
  );
}

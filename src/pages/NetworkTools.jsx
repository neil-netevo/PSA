import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { fetchAllClients } from "@/lib/fetchAllClients";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import {
  Network, Plus, Loader2, Play, Square, RefreshCw, Activity, AlertTriangle, CheckCircle2, Copy, Download, Brain,
  KeyRound, Trash2, Pencil, Wifi, Server, Router, Clock, ArrowLeft, Power, MapPin, ChevronDown, ChevronRight, FileText,
} from "lucide-react";
import ClientDocumentDialog from "@/components/clients/ClientDocumentDialog";
import FixPlanPanel from "@/components/network/FixPlanPanel";

const call = async (payload) => {
  const r = await base44.functions.invoke("networkTools", payload);
  if (r.data?.error) throw new Error(r.data.error);
  return r.data;
};
const msg = (e) => e?.response?.data?.error || e?.message || String(e);
const fmt = (iso) => iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const hm = (iso) => iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
const left = (iso) => {
  const ms = new Date(iso) - new Date();
  if (ms <= 0) return "finishing";
  const h = Math.floor(ms / 3600e3), m = Math.round((ms % 3600e3) / 60e3);
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h left` : h ? `${h}h ${m}m left` : `${m}m left`;
};
const copy = (t) => navigator.clipboard?.writeText(t);

const SEV = {
  critical: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/30",
  warning: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30",
  info: "bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/30",
};
const STATUS = {
  active: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
  completed: "bg-muted text-muted-foreground border-border",
  stopped: "bg-muted text-muted-foreground border-border",
  failed: "bg-red-500/10 text-red-700 border-red-500/30",
};
const TYPE_ICON = { gateway: Router, switch: Server, access_point: Wifi };
const Pill = ({ cls, children }) => <span className={`px-1.5 py-0.5 rounded border text-[11px] whitespace-nowrap ${cls}`}>{children}</span>;
const selectCls = "w-full h-9 rounded-md border border-input bg-background px-2 text-sm";

function Stat({ label, value, tone = "" }) {
  return (
    <div className="bg-card border border-border rounded-xl p-3">
      <p className={`text-2xl font-bold ${tone || "text-foreground"}`}>{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

// ---------------------------------------------------------------- connection editor

function ConnectionDialog({ open, onClose, initial, clients, onSaved }) {
  const blank = { name: "", client_id: "", mode: "site_manager", api_key: "", base_url: "", console_id: "", console_name: "", site_id: "", site_ref: "default", site_name: "", ca_pem: "", notes: "" };
  const [c, setC] = useState(blank);
  const [consoles, setConsoles] = useState(null);
  const [sites, setSites] = useState(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { if (open) { setC({ ...blank, ...(initial || {}), api_key: "" }); setConsoles(null); setSites(null); setErr(""); } }, [open, initial]);
  const set = (k, v) => setC((x) => ({ ...x, [k]: v }));
  const keyArgs = () => (c.api_key ? { api_key: c.api_key, mode: c.mode, base_url: c.base_url, ca_pem: c.ca_pem } : { connection_id: c.id, base_url: c.base_url });

  const findConsoles = async () => {
    setBusy("consoles"); setErr("");
    try { const r = await call({ action: "discover", ...keyArgs() }); setConsoles(r.consoles || []); if (c.mode === "local") setSites(r.consoles?.[0]?.sites || []); }
    catch (e) { setErr(msg(e)); }
    setBusy("");
  };
  const pickConsole = async (id) => {
    const con = consoles.find((x) => x.id === id);
    setC((x) => ({ ...x, console_id: id, console_name: con?.name || "", name: x.name || con?.name || "", site_id: "", site_name: "" }));
    setSites(null);
    if (!id) return;
    setBusy("sites"); setErr("");
    try { const r = await call({ action: "sites", ...keyArgs(), console_id: id }); setSites(r.sites || []); if (r.sites?.length === 1) pickSite(r.sites[0]); }
    catch (e) { setErr(`Found the console, but couldn't open its Network application through the cloud: ${msg(e)}`); }
    setBusy("");
  };
  const pickSite = (s) => setC((x) => ({ ...x, site_id: s?.id || "", site_ref: s?.ref || "default", site_name: s?.name || "" }));
  const save = async () => {
    setBusy("save"); setErr("");
    try { const r = await call({ action: "save_connection", connection: c }); onSaved(r.connection); onClose(); }
    catch (e) { setErr(msg(e)); }
    setBusy("");
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{c.id ? "Edit UniFi connection" : "Add UniFi site"}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-2">
            {[["site_manager", "Site Manager (cloud)", "API key from unifi.ui.com → API. Works anywhere, no firewall changes."], ["local", "Direct to console", "Console address reachable from the PSA, with a Network API key."]].map(([k, t, d]) => (
              <button key={k} type="button" onClick={() => { set("mode", k); setConsoles(null); setSites(null); }} className={`text-left p-2 rounded-lg border ${c.mode === k ? "border-primary bg-primary/5" : "border-border"}`}>
                <p className="font-medium">{t}</p><p className="text-xs text-muted-foreground">{d}</p>
              </button>
            ))}
          </div>
          {c.mode === "local" && (
            <div>
              <label className="text-xs text-muted-foreground">Console address</label>
              <Input value={c.base_url} onChange={(e) => set("base_url", e.target.value)} placeholder="https://unifi.clientname.co.uk or https://10.0.0.1" />
            </div>
          )}
          <div>
            <label className="text-xs text-muted-foreground">API key {c.id && c.has_key && <span>(saved, ends …{c.api_key_hint}; leave blank to keep)</span>}</label>
            <div className="flex gap-2">
              <Input type="password" autoComplete="off" value={c.api_key} onChange={(e) => set("api_key", e.target.value)} placeholder={c.mode === "local" ? "UniFi Network → Settings → Control Plane → Integrations" : "unifi.ui.com → API → Create API key"} />
              <Button variant="outline" onClick={findConsoles} disabled={!!busy || (!c.api_key && !c.id)}>{busy === "consoles" ? <Loader2 className="h-4 w-4 animate-spin" /> : c.mode === "local" ? "Find sites" : "Find consoles"}</Button>
            </div>
          </div>
          {c.mode === "local" && (
            <details className="text-xs">
              <summary className="cursor-pointer text-muted-foreground">Self-signed certificate?</summary>
              <textarea value={c.ca_pem} onChange={(e) => set("ca_pem", e.target.value)} rows={4} className="mt-1 w-full rounded-md border border-input bg-background p-2 font-mono text-[11px]" placeholder="-----BEGIN CERTIFICATE----- (the console's certificate, so the PSA trusts it)" />
            </details>
          )}
          {c.mode === "site_manager" && consoles && (
            <div>
              <label className="text-xs text-muted-foreground">Console</label>
              <select className={selectCls} value={c.console_id} onChange={(e) => pickConsole(e.target.value)}>
                <option value="">Choose… ({consoles.length} found)</option>
                {consoles.map((x) => <option key={x.id} value={x.id}>{x.name} {x.model ? `· ${x.model}` : ""} {x.ip ? `· ${x.ip}` : ""}{x.online === false ? " · OFFLINE" : ""}</option>)}
              </select>
            </div>
          )}
          {c.mode === "site_manager" && !consoles && c.console_name && <p className="text-xs text-muted-foreground">Console: {c.console_name}</p>}
          {busy === "sites" && <p className="text-xs text-muted-foreground flex gap-1 items-center"><Loader2 className="h-3 w-3 animate-spin" /> Opening the console's Network application…</p>}
          {sites && (
            <div>
              <label className="text-xs text-muted-foreground">Network site</label>
              <select className={selectCls} value={c.site_id} onChange={(e) => pickSite(sites.find((s) => s.id === e.target.value))}>
                <option value="">Choose…</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.ref})</option>)}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-muted-foreground">Name</label>
              <Input value={c.name} onChange={(e) => set("name", e.target.value)} placeholder="Client – Head office" />
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Client</label>
              <select className={selectCls} value={c.client_id || ""} onChange={(e) => set("client_id", e.target.value)}>
                <option value="">None</option>
                {clients.map((x) => <option key={x.id} value={x.id}>{x.company_name || `${x.first_name || ""} ${x.last_name || ""}`.trim()}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Notes</label>
            <Input value={c.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Optional" />
          </div>
          {err && <p className="text-xs text-red-600">{err}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={!!busy}>{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- start session

const DURATIONS = [[1, "1 hour"], [4, "4 hours"], [8, "8 hours"], [24, "24 hours"], [48, "2 days"], [72, "3 days"], [168, "7 days"]];

function StartDialog({ conn, onClose, onStarted }) {
  const [f, setF] = useState({ title: "", hours: 24, interval_minutes: 5, allow_actions: false, notes: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { if (conn) { setF({ title: `${conn.name} — ${new Date().toLocaleDateString("en-GB")}`, hours: 24, interval_minutes: 5, allow_actions: false, notes: "" }); setErr(""); } }, [conn]);
  const start = async () => {
    setBusy(true); setErr("");
    try { const r = await call({ action: "start", connection_id: conn.id, ...f }); onStarted(r); }
    catch (e) { setErr(msg(e)); }
    setBusy(false);
  };
  return (
    <Dialog open={!!conn} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Monitor {conn?.name}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <div><label className="text-xs text-muted-foreground">Title</label><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-muted-foreground">Monitor for</label>
              <select className={selectCls} value={f.hours} onChange={(e) => setF({ ...f, hours: Number(e.target.value) })}>{DURATIONS.map(([h, t]) => <option key={h} value={h}>{t}</option>)}</select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Check every</label>
              <select className={selectCls} value={f.interval_minutes} onChange={(e) => setF({ ...f, interval_minutes: Number(e.target.value) })}>{[1, 2, 5, 10, 15, 30].map((m) => <option key={m} value={m}>{m} min</option>)}</select>
            </div>
          </div>
          <div><label className="text-xs text-muted-foreground">What's the problem? (helps the AI)</label>
            <textarea rows={3} className="w-full rounded-md border border-input bg-background p-2 text-sm" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="e.g. Wi-Fi drops in the meeting room most afternoons; VoIP phones lose registration" />
          </div>
          <label className="flex gap-2 items-start">
            <input type="checkbox" className="mt-1" checked={f.allow_actions} onChange={(e) => setF({ ...f, allow_actions: e.target.checked })} />
            <span><span className="font-medium">Allow fix actions from AI tools</span><br /><span className="text-xs text-muted-foreground">Restart a device, power-cycle a PoE port, flash a locate LED, reconnect a Wi-Fi client. Every action is logged with its reason and you're notified. Leave off to have the AI recommend only.</span></span>
          </label>
          {err && <p className="text-xs text-red-600">{err}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={start} disabled={busy}>{busy ? <><Loader2 className="h-4 w-4 animate-spin mr-1" /> First check…</> : <><Play className="h-4 w-4 mr-1" /> Start monitoring</>}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TokenDialog({ data, onClose }) {
  const [copied, setCopied] = useState("");
  const c = (k, t) => { copy(t); setCopied(k); setTimeout(() => setCopied(""), 1500); };
  return (
    <Dialog open={!!data} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5" /> AI access for this session</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">Give these to Claude (Claude Code, a Claude routine) or any AI tool that can make web requests. The token opens only this session's data, and stops working {data?.ai_access_until ? `on ${fmt(data.ai_access_until)}` : "48 hours after the session ends"}. <span className="font-medium text-foreground">It's shown once</span>; you can make a new one later, which cancels this one.</p>
          <div>
            <div className="flex justify-between items-center"><label className="text-xs text-muted-foreground">Token</label><Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => c("t", data.ai_token)}><Copy className="h-3 w-3 mr-1" />{copied === "t" ? "Copied" : "Copy"}</Button></div>
            <code className="block p-2 rounded bg-muted text-xs break-all">{data?.ai_token}</code>
          </div>
          <div>
            <div className="flex justify-between items-center"><label className="text-xs text-muted-foreground">Instructions to paste into the AI (include the token)</label><Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => c("i", data.ai_instructions)}><Copy className="h-3 w-3 mr-1" />{copied === "i" ? "Copied" : "Copy"}</Button></div>
            <pre className="p-2 rounded bg-muted text-[11px] whitespace-pre-wrap max-h-72 overflow-y-auto">{data?.ai_instructions}</pre>
          </div>
          <div className="flex justify-end"><Button onClick={onClose}>Done</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- live check

function DeviceTable({ devices, onAction }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-muted-foreground border-b border-border">
          <th className="py-1.5 pr-2">Device</th><th className="pr-2">State</th><th className="pr-2">CPU</th><th className="pr-2">Mem</th><th className="pr-2">Wi-Fi retries</th><th className="pr-2">Clients</th><th className="pr-2">Uptime</th><th className="pr-2">Firmware</th>{onAction && <th />}
        </tr></thead>
        <tbody>
          {(devices || []).map((d) => {
            const Icon = TYPE_ICON[d.type] || Network;
            const bad = d.state !== "ONLINE";
            return (
              <tr key={d.id} className="border-b border-border/60 last:border-0">
                <td className="py-1.5 pr-2"><div className="flex items-center gap-2"><Icon className="h-4 w-4 text-muted-foreground shrink-0" /><div><p className="font-medium">{d.name}</p><p className="text-[11px] text-muted-foreground">{d.model} · {d.ip || d.mac}</p></div></div></td>
                <td className="pr-2"><Pill cls={bad ? SEV.critical : STATUS.active}>{d.state.toLowerCase().replace(/_/g, " ")}</Pill></td>
                <td className={`pr-2 ${d.cpu_pct >= 80 ? "text-red-600 font-medium" : ""}`}>{d.cpu_pct ?? "—"}{d.cpu_pct != null && "%"}</td>
                <td className={`pr-2 ${d.mem_pct >= 90 ? "text-red-600 font-medium" : ""}`}>{d.mem_pct ?? "—"}{d.mem_pct != null && "%"}</td>
                <td className={`pr-2 ${d.tx_retries_pct >= 20 ? "text-amber-600 font-medium" : ""}`}>{d.tx_retries_pct ?? "—"}{d.tx_retries_pct != null && "%"}</td>
                <td className="pr-2">{d.clients ?? "—"}</td>
                <td className="pr-2 whitespace-nowrap">{d.uptime_sec != null ? (d.uptime_sec > 86400 ? `${Math.round(d.uptime_sec / 86400)}d` : `${Math.round(d.uptime_sec / 3600)}h`) : "—"}</td>
                <td className="pr-2 text-xs">{d.firmware}{d.firmware_update && <Pill cls={SEV.info}>update</Pill>}</td>
                {onAction && <td className="text-right whitespace-nowrap">
                  <Button size="icon" variant="ghost" className="h-7 w-7" title="Flash locate LED" onClick={() => onAction("locate_device", d)}><MapPin className="h-3.5 w-3.5" /></Button>
                  {d.type === "switch" && <Button size="icon" variant="ghost" className="h-7 w-7" title="Power-cycle a PoE port" onClick={() => onAction("power_cycle_port", d)}><Power className="h-3.5 w-3.5" /></Button>}
                  <Button size="icon" variant="ghost" className="h-7 w-7" title="Restart device" onClick={() => onAction("restart_device", d)}><RefreshCw className="h-3.5 w-3.5" /></Button>
                </td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function IssueRow({ i, onAck }) {
  return (
    <div className={`py-2 border-b border-border last:border-0 flex gap-2 items-start ${i.acknowledged ? "opacity-60" : ""}`}>
      <Pill cls={SEV[i.severity] || SEV.info}>{i.severity}</Pill>
      <div className="flex-1 min-w-0">
        <p className="font-medium text-sm">{i.title}</p>
        <p className="text-xs text-muted-foreground">{i.detail}</p>
        {i.first_seen && <p className="text-[11px] text-muted-foreground mt-0.5">
          First {fmt(i.first_seen)} · last {fmt(i.last_seen)} · seen {i.occurrences}×{i.recurrences ? ` · came back ${i.recurrences}×` : ""}{i.peak != null ? ` · peak ${i.peak}` : ""}{i.resolved_at ? ` · cleared ${fmt(i.resolved_at)}` : ""}
        </p>}
      </div>
      {onAck && !i.resolved_at && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => onAck(i)}>{i.acknowledged ? "Un-ack" : "Ack"}</Button>}
    </div>
  );
}

function LiveCheckDialog({ conn, onClose }) {
  const [r, setR] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!conn) return;
    setR(null); setErr("");
    call({ action: "check", connection_id: conn.id }).then(setR).catch((e) => setErr(msg(e)));
  }, [conn]);
  const s = r?.snapshot;
  return (
    <Dialog open={!!conn} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Live check: {conn?.name}</DialogTitle></DialogHeader>
        {!r && !err && <p className="text-sm text-muted-foreground flex gap-2 items-center"><Loader2 className="h-4 w-4 animate-spin" /> Talking to the console…</p>}
        {err && <p className="text-sm text-red-600">{err}</p>}
        {s && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <Stat label="Devices" value={s.devices.length} />
              <Stat label="Offline" value={s.devices.filter((d) => d.state !== "ONLINE").length} tone={s.devices.some((d) => d.state !== "ONLINE") ? "text-red-600" : ""} />
              <Stat label="Clients" value={s.clients.total} />
              <Stat label="Internet latency" value={s.wan?.latency_ms != null ? `${s.wan.latency_ms} ms` : s.isp?.avg_latency_ms != null ? `${s.isp.avg_latency_ms} ms` : "—"} />
            </div>
            <div>
              <h3 className="font-semibold mb-1">Found {r.findings.length ? `${r.findings.length} issue(s)` : "no issues"}</h3>
              {r.findings.map((i) => <IssueRow key={i.key} i={i} />)}
            </div>
            <DeviceTable devices={s.devices} />
            <p className="text-[11px] text-muted-foreground">Data: Network API{s.capabilities.classic ? " + classic health API" : ""}{s.capabilities.isp_metrics ? " + Site Manager ISP metrics" : ""}. {s.errors.join(" ")}</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- session view

function Chart({ data, k, label, unit = "" }) {
  if (!data.some((d) => d[k] != null)) return null;
  return (
    <div className="bg-card border border-border rounded-xl p-3">
      <p className="text-xs text-muted-foreground mb-1">{label}</p>
      <ResponsiveContainer width="100%" height={110}>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis dataKey="t" tick={{ fontSize: 10 }} minTickGap={40} />
          <YAxis tick={{ fontSize: 10 }} width={32} allowDecimals={false} />
          <Tooltip formatter={(v) => `${v}${unit}`} contentStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey={k} stroke="hsl(var(--primary))" dot={false} strokeWidth={1.5} isAnimationActive={false} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function ClientReportDialog({ session, clients, onClose, onMade }) {
  const [clientId, setClientId] = useState("");
  const [refresh, setRefresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { setClientId(session?.client_id || ""); setRefresh(false); setErr(""); }, [session]);
  if (!session) return null;
  const make = async () => {
    setBusy(true); setErr("");
    try { const r = await call({ action: "client_report", session_id: session.id, client_id: clientId, refresh_analysis: refresh }); onMade(r.document); }
    catch (e) { setErr(msg(e)); }
    setBusy(false);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Client report</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">Writes a plain-English network health report for the client from this session's data{session.ai_analysis ? " and the AI analysis" : " (running the AI analysis first)"}. It's saved as a draft in the client's <span className="font-medium text-foreground">Documents</span>, where you can check and edit it, then print, download or email it.</p>
          {session.client_id ? <p>Client: <span className="font-medium">{session.client_name}</span></p> : (
            <label className="block space-y-1"><span className="text-xs text-muted-foreground">This site isn't linked to a client yet. Which client is it for? (The site is linked to them too.)</span>
              <select className={selectCls} value={clientId} onChange={(e) => setClientId(e.target.value)}>
                <option value="">Choose a client…</option>
                {clients.map((x) => <option key={x.id} value={x.id}>{x.company_name || `${x.first_name || ""} ${x.last_name || ""}`.trim()}</option>)}
              </select>
            </label>
          )}
          {session.ai_analysis && <label className="flex gap-2 items-center"><input type="checkbox" checked={refresh} onChange={(e) => setRefresh(e.target.checked)} /> Re-run the AI analysis first (last run {fmt(session.ai_analysis.at)}, after {session.ai_analysis.checks} checks)</label>}
          {err && <p className="text-red-600">{err}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button disabled={busy || !clientId} onClick={make}>{busy ? <><Loader2 className="h-4 w-4 animate-spin mr-1" /> Writing report… (up to a minute)</> : <><FileText className="h-4 w-4 mr-1" /> Make report</>}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SessionView({ id, onBack, onToken, clients, onOpenSession }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [showResolved, setShowResolved] = useState(false);
  const [notes, setNotes] = useState("");
  const [reporting, setReporting] = useState(false);
  const [docId, setDocId] = useState(null);

  const load = useCallback(() => call({ action: "session", session_id: id }).then((r) => { setD(r); setNotes(r.session.notes || ""); }).catch((e) => setErr(msg(e))), [id]);
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);

  const run = async (key, payload, after) => {
    setBusy(key); setErr("");
    try { const r = await call({ session_id: id, ...payload }); if (after) after(r); await load(); }
    catch (e) { setErr(msg(e)); }
    setBusy("");
  };
  const act = (type, dev) => {
    let port_idx;
    if (type === "power_cycle_port") {
      const p = prompt(`Power-cycle which PoE port on ${dev.name}? (port number)\nWhatever is plugged into it will restart.`);
      if (!p) return;
      port_idx = Number(p);
    } else if (type === "restart_device") {
      if (!confirm(`Restart ${dev.name}? ${dev.type === "gateway" ? "The site will lose internet for a few minutes." : "Anything connected through it will drop for a few minutes."}`)) return;
    }
    const reason = type === "locate_device" ? "Locate on site" : prompt("Reason (for the log):", "") ?? null;
    if (reason === null) return;
    run(`act:${dev.id}`, { action: "act", type, device_id: dev.id, device_name: dev.name, mac: dev.mac, port_idx, reason });
  };
  const downloadReport = async () => {
    setBusy("report");
    try {
      const r = await call({ action: "report", session_id: id });
      const blob = new Blob([r.markdown], { type: "text/markdown" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `network-report-${id}.md`; a.click();
    } catch (e) { setErr(msg(e)); }
    setBusy("");
  };
  const copyReport = async () => {
    setBusy("copy");
    try { const r = await call({ action: "report", session_id: id }); await copy(r.markdown); setBusy("copied"); setTimeout(() => setBusy(""), 1500); return; }
    catch (e) { setErr(msg(e)); }
    setBusy("");
  };

  if (!d) return <div className="p-6">{err ? <p className="text-red-600 text-sm">{err}</p> : <Loader2 className="h-5 w-5 animate-spin" />}</div>;
  const s = d.session;
  const issues = s.issues || [];
  const open = issues.filter((i) => !i.resolved_at);
  const resolved = issues.filter((i) => i.resolved_at);
  const chart = d.samples.map((x) => ({ t: hm(x.at), clients: x.clients, latency: x.latency, loss: x.loss, open: x.open, offline: x.offline }));
  const a = s.ai_analysis;
  const active = s.status === "active";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="h-4 w-4 mr-1" /> All</Button>
        <div className="flex-1 min-w-[200px]">
          <h2 className="text-lg font-semibold flex items-center gap-2">{s.title} <Pill cls={STATUS[s.status]}>{s.status}</Pill></h2>
          <p className="text-xs text-muted-foreground">{s.connection_name}{s.client_name ? ` · ${s.client_name}` : ""} · started {fmt(s.started_at)} by {s.started_by} · every {s.interval_minutes} min · {active ? left(s.ends_at) : `ended ${fmt(s.ended_at)}`}{s.allow_actions ? " · AI fix actions allowed" : ""}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {active && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run("poll", { action: "poll_now" })}>{busy === "poll" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-1" />} Check now</Button>}
          {active && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => { const h = prompt("Extend by how many hours?", "24"); if (h) run("extend", { action: "extend", hours: Number(h) }); }}><Clock className="h-4 w-4 mr-1" /> Extend</Button>}
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run("analyse", { action: "analyse" })}>{busy === "analyse" ? <><Loader2 className="h-4 w-4 animate-spin mr-1" /> Analysing…</> : <><Brain className="h-4 w-4 mr-1" /> AI analysis</>}</Button>
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => setReporting(true)}><FileText className="h-4 w-4 mr-1" /> Client report</Button>
          <Button size="sm" variant="outline" disabled={!!busy && busy !== "copied"} onClick={copyReport}><Copy className="h-4 w-4 mr-1" /> {busy === "copied" ? "Copied" : "Copy report"}</Button>
          <Button size="sm" variant="outline" disabled={!!busy} onClick={downloadReport}><Download className="h-4 w-4 mr-1" /> .md</Button>
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => { if (confirm("Make a new AI access token? The old one stops working.")) run("token", { action: "new_token" }, onToken); }}><KeyRound className="h-4 w-4 mr-1" /> AI access</Button>
          {active && <Button size="sm" variant="destructive" disabled={!!busy} onClick={() => { if (confirm("Stop monitoring?")) run("stop", { action: "stop" }); }}><Square className="h-4 w-4 mr-1" /> Stop</Button>}
        </div>
      </div>
      <ClientReportDialog session={reporting ? s : null} clients={clients || []} onClose={() => setReporting(false)} onMade={(doc) => { setReporting(false); setDocId(doc.id); load(); }} />
      <ClientDocumentDialog id={docId} onClose={() => setDocId(null)} />
      {err && <p className="text-sm text-red-600">{err}</p>}
      {s.last_error && <p className="text-sm text-amber-700 flex gap-1"><AlertTriangle className="h-4 w-4" /> Last check failed: {s.last_error}</p>}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        <Stat label="Open issues" value={open.length} tone={open.length ? "text-amber-600" : "text-emerald-600"} />
        <Stat label="Critical" value={s.critical_count || 0} tone={s.critical_count ? "text-red-600" : ""} />
        <Stat label="Checks" value={`${s.poll_count || 0}${s.error_count ? ` (${s.error_count} failed)` : ""}`} />
        <Stat label="Devices" value={s.latest?.devices?.length ?? "—"} />
        <Stat label="Clients now" value={s.latest?.clients?.total ?? "—"} />
      </div>
      <FixPlanPanel session={s} onOpenSession={onOpenSession} onChanged={load} />

      {a && (
        <div className="bg-card border border-border rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2"><Brain className="h-4 w-4 text-primary" /><h3 className="font-semibold">AI analysis</h3><Pill cls={a.health === "good" ? STATUS.active : a.health === "fair" ? SEV.info : a.health === "poor" ? SEV.warning : SEV.critical}>{a.health}</Pill><span className="text-[11px] text-muted-foreground ml-auto">{fmt(a.at)} · after {a.checks} checks</span></div>
          <p className="text-sm">{a.summary}</p>
          {a.root_causes?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground mt-2">Likely causes</p>{a.root_causes.map((r, k) => <div key={k} className="text-sm mt-1"><span className="font-medium">{r.title}</span>{r.confidence && <span className="text-[11px] text-muted-foreground"> ({r.confidence} confidence)</span>}<p className="text-muted-foreground text-xs">{r.explanation}{r.evidence ? ` Evidence: ${r.evidence}` : ""}</p></div>)}</div>}
          {a.actions?.length > 0 && <div><p className="text-xs font-medium text-muted-foreground mt-2">What to do</p><ol className="list-decimal ml-5 text-sm space-y-0.5">{a.actions.map((x, k) => <li key={k}><Pill cls={x.priority === "now" ? SEV.critical : x.priority === "soon" ? SEV.warning : SEV.info}>{x.priority}</Pill> {x.step}{x.impact ? <span className="text-xs text-muted-foreground"> — {x.impact}</span> : ""}{x.where ? <span className="text-xs text-muted-foreground"> ({x.where})</span> : ""}</li>)}</ol></div>}
          {a.further_checks?.length > 0 && <p className="text-xs text-muted-foreground">Also check: {a.further_checks.join("; ")}</p>}
        </div>
      )}

      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-2">
        <Chart data={chart} k="open" label="Open issues" />
        <Chart data={chart} k="offline" label="Devices offline" />
        <Chart data={chart} k="clients" label="Connected clients" />
        <Chart data={chart} k="latency" label="Internet latency" unit=" ms" />
        <Chart data={chart} k="loss" label="Packet loss" unit="%" />
      </div>

      <div className="bg-card border border-border rounded-xl p-4">
        <h3 className="font-semibold mb-1">Open issues ({open.length})</h3>
        {open.length ? open.map((i) => <IssueRow key={i.key} i={i} onAck={(x) => run("ack", { action: "ack_issue", key: x.key, acknowledged: !x.acknowledged })} />) : <p className="text-sm text-muted-foreground flex gap-1 items-center"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> Nothing open.</p>}
        {resolved.length > 0 && (
          <>
            <button className="mt-2 text-xs text-muted-foreground flex items-center gap-1" onClick={() => setShowResolved(!showResolved)}>{showResolved ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />} {resolved.length} cleared during the session</button>
            {showResolved && resolved.map((i) => <IssueRow key={i.key} i={i} />)}
          </>
        )}
      </div>

      <div className="bg-card border border-border rounded-xl p-4">
        <h3 className="font-semibold mb-1">Devices</h3>
        <DeviceTable devices={s.latest?.devices} onAction={act} />
      </div>

      {s.latest?.clients?.poor?.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="font-semibold mb-1">Wi-Fi clients with poor connections ({s.latest.clients.poor.length})</h3>
          <div className="text-sm divide-y divide-border">
            {s.latest.clients.poor.map((c) => (
              <div key={c.mac} className="py-1.5 flex gap-2 items-center">
                <span className="flex-1">{c.name} <span className="text-xs text-muted-foreground">{c.mac} · {c.essid} · ch {c.channel}</span></span>
                <span className="text-xs">{c.signal ?? "?"} dBm · {c.satisfaction ?? "?"}%</span>
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => run(`kick:${c.mac}`, { action: "act", type: "reconnect_client", mac: c.mac, reason: "Reconnect from Network Tools" })}>Reconnect</Button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="font-semibold mb-1">AI findings ({(s.ai_findings || []).length})</h3>
          {(s.ai_findings || []).length ? s.ai_findings.slice().reverse().map((f, k) => <div key={k} className="py-1.5 border-b border-border last:border-0 text-sm"><Pill cls={SEV[f.severity] || SEV.info}>{f.severity}</Pill> <span className="text-[11px] text-muted-foreground">{fmt(f.at)} · {f.by}</span><p className="whitespace-pre-line mt-0.5">{f.text}</p></div>) : <p className="text-xs text-muted-foreground">AI tools using this session's token can post what they find here.</p>}
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="font-semibold mb-1">Actions taken ({(s.actions_log || []).length})</h3>
          {(s.actions_log || []).length ? s.actions_log.slice().reverse().map((x, k) => <div key={k} className="py-1.5 border-b border-border last:border-0 text-sm"><span className={x.ok ? "" : "text-red-600"}>{x.label}</span><p className="text-[11px] text-muted-foreground">{fmt(x.at)} · {x.by}{x.reason ? ` · ${x.reason}` : ""}{x.ok ? "" : ` · failed: ${x.error}`}</p></div>) : <p className="text-xs text-muted-foreground">None yet.</p>}
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-4">
        <h3 className="font-semibold mb-1">Notes</h3>
        <textarea rows={3} className="w-full rounded-md border border-input bg-background p-2 text-sm" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <div className="flex justify-end"><Button size="sm" variant="outline" disabled={notes === (s.notes || "") || !!busy} onClick={() => run("note", { action: "note", notes })}>Save notes</Button></div>
      </div>

      {d.samples.some((x) => !x.ok || x.new?.length || x.cleared?.length) && (
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="font-semibold mb-1">Timeline</h3>
          <div className="text-xs space-y-0.5 max-h-80 overflow-y-auto">
            {d.samples.filter((x) => !x.ok || x.new?.length || x.cleared?.length).slice().reverse().map((x, k) => (
              <p key={k}><span className="text-muted-foreground">{fmt(x.at)}</span> {!x.ok ? <span className="text-red-600">check failed: {x.error}</span> : <>{(x.new || []).map((n) => <span key={n.key} className="mr-2">＋ {n.title}</span>)}{(x.cleared || []).map((n) => <span key={n.key} className="mr-2 text-emerald-600">✓ {n.title}</span>)}</>}</p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- page

export default function NetworkTools() {
  const [params, setParams] = useSearchParams();
  const sessionId = params.get("session");
  const [conns, setConns] = useState(null);
  const [canManage, setCanManage] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [clients, setClients] = useState([]);
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState(null);
  const [starting, setStarting] = useState(null);
  const [checking, setChecking] = useState(null);
  const [token, setToken] = useState(null);

  const load = useCallback(async () => {
    try {
      const [c, s] = await Promise.all([call({ action: "connections" }), call({ action: "sessions" })]);
      setConns(c.connections); setCanManage(c.can_manage); setSessions(s.sessions);
    } catch (e) { setErr(msg(e)); setConns([]); }
  }, []);
  useEffect(() => { load(); fetchAllClients().then(setClients).catch(() => {}); }, [load]);
  const openSession = (id) => setParams(id ? { session: id } : {});
  const active = useMemo(() => sessions.filter((s) => s.status === "active"), [sessions]);

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-4">
      <div className="flex items-center gap-3">
        <Network className="h-6 w-6 text-primary" />
        <div className="flex-1">
          <h1 className="text-xl font-bold">Network Tools</h1>
          <p className="text-sm text-muted-foreground">UniFi sites: live checks, timed monitoring, and AI-assisted diagnosis.</p>
        </div>
        {!sessionId && canManage && <Button onClick={() => setEditing({})}><Plus className="h-4 w-4 mr-1" /> Add UniFi site</Button>}
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}

      {sessionId ? (
        <SessionView key={sessionId} id={sessionId} onBack={() => { openSession(null); load(); }} onToken={setToken} clients={clients} onOpenSession={(id) => { load(); openSession(id); }} />
      ) : (
        <>
          <section>
            <h2 className="font-semibold mb-2">Sites</h2>
            {!conns ? <Loader2 className="h-5 w-5 animate-spin" /> : !conns.length ? (
              <div className="bg-card border border-dashed border-border rounded-xl p-6 text-sm text-muted-foreground">
                <p className="font-medium text-foreground mb-1">No UniFi sites yet</p>
                <p>Add one with a <span className="font-medium">Site Manager API key</span> (unifi.ui.com → API → Create API key) — the PSA then reaches each console through Ubiquiti's cloud, with no ports opened at the client. Or connect straight to a console the PSA can reach, using a Network API key made on the console.</p>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
                {conns.map((c) => (
                  <div key={c.id} className="bg-card border border-border rounded-xl p-4 flex flex-col gap-2">
                    <div className="flex items-start gap-2">
                      <Router className="h-5 w-5 text-muted-foreground mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold truncate">{c.name}</p>
                        <p className="text-xs text-muted-foreground truncate">{c.client_name || "No client"} · {c.mode === "local" ? c.base_url : c.console_name || "Site Manager"}{c.site_name ? ` · ${c.site_name}` : ""}</p>
                      </div>
                      {c.last_status && <Pill cls={c.last_status === "ok" ? STATUS.active : SEV.critical}>{c.last_status}</Pill>}
                    </div>
                    <p className="text-xs text-muted-foreground">{c.device_count != null ? `${c.device_count} devices · ` : ""}{c.last_checked_at ? `checked ${fmt(c.last_checked_at)}` : "not checked yet"}{c.capabilities?.classic ? " · full health data" : c.capabilities ? " · basic data" : ""}</p>
                    {c.last_error && <p className="text-xs text-red-600 line-clamp-2">{c.last_error}</p>}
                    <div className="flex flex-wrap gap-1.5 mt-auto">
                      <Button size="sm" variant="outline" onClick={() => setChecking(c)}><Activity className="h-4 w-4 mr-1" /> Live check</Button>
                      {c.active_session_id
                        ? <Button size="sm" onClick={() => openSession(c.active_session_id)}><Activity className="h-4 w-4 mr-1" /> View monitoring</Button>
                        : <Button size="sm" onClick={() => setStarting(c)}><Play className="h-4 w-4 mr-1" /> Monitor</Button>}
                      {canManage && <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setEditing(c)}><Pencil className="h-4 w-4" /></Button>}
                      {canManage && <Button size="icon" variant="ghost" className="h-8 w-8" onClick={async () => { if (confirm(`Delete ${c.name}? Past sessions stay.`)) { try { await call({ action: "delete_connection", connection_id: c.id }); load(); } catch (e) { alert(msg(e)); } } }}><Trash2 className="h-4 w-4" /></Button>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="font-semibold mb-2">Monitoring sessions {active.length > 0 && <span className="text-sm text-emerald-600 font-normal">· {active.length} running</span>}</h2>
            {!sessions.length ? <p className="text-sm text-muted-foreground">None yet. Press <span className="font-medium">Monitor</span> on a site to watch it for a few hours or days.</p> : (
              <div className="bg-card border border-border rounded-xl divide-y divide-border">
                {sessions.map((s) => (
                  <button key={s.id} onClick={() => openSession(s.id)} className="w-full text-left p-3 hover:bg-muted/50 flex flex-wrap gap-2 items-center">
                    <Pill cls={STATUS[s.status]}>{s.status}</Pill>
                    <span className="font-medium flex-1 min-w-[200px]">{s.title}<span className="block text-xs text-muted-foreground font-normal">{s.connection_name}{s.client_name ? ` · ${s.client_name}` : ""} · {fmt(s.started_at)} · {s.poll_count || 0} checks</span></span>
                    {s.critical_count > 0 && <Pill cls={SEV.critical}>{s.critical_count} critical</Pill>}
                    <Pill cls={s.open_issue_count ? SEV.warning : STATUS.active}>{s.open_issue_count || 0} open</Pill>
                    <span className="text-xs text-muted-foreground w-28 text-right">{s.status === "active" ? left(s.ends_at) : `ended ${fmt(s.ended_at)}`}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <ConnectionDialog open={!!editing} initial={editing?.id ? editing : null} clients={clients} onClose={() => setEditing(null)} onSaved={() => load()} />
      <StartDialog conn={starting} onClose={() => setStarting(null)} onStarted={(r) => { setStarting(null); setToken(r); load(); openSession(r.session.id); }} />
      <LiveCheckDialog conn={checking} onClose={() => { setChecking(null); load(); }} />
      <TokenDialog data={token} onClose={() => setToken(null)} />
    </div>
  );
}

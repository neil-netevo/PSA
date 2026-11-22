import { useEffect, useMemo, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { AlertTriangle, CheckCircle2, Clock, CreditCard, Link2, Play, PlugZap, RefreshCw, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";

// Settings → Integrations: ThreatDown OneView connection, client ↔ site mapping and device
// review. Reads ThreatDown only; saves to the PSA's own Client / Asset fields (admin only).

const call = async (action, args = {}) => {
  try {
    const r = await base44.functions.invoke("threatdownConnect", { action, ...args });
    return r.data;
  } catch (e) {
    return { success: false, error: e?.response?.data?.error || e.message };
  }
};
const fmt = (iso) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");

function Card({ icon: Icon, title, right, children }) {
  return (
    <div className="bg-card border border-border rounded-xl p-5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-foreground flex items-center gap-2"><Icon className="h-4 w-4 text-primary" /> {title}</h3>
        {right}
      </div>
      {children}
    </div>
  );
}

function ErrorBox({ text, detail }) {
  if (!text) return null;
  return (
    <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/30 p-3 text-sm text-red-800 dark:text-red-300">
      <p className="flex items-start gap-2"><XCircle className="h-4 w-4 mt-0.5 flex-shrink-0" /> {text}</p>
      {detail && <pre className="mt-2 text-xs whitespace-pre-wrap opacity-80">{detail}</pre>}
    </div>
  );
}

// ---------------------------------------------------------------- connection

function Connection({ onConnected }) {
  const [status, setStatus] = useState(null);
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    const r = await call("test");
    setTest(r); setBusy(false);
    if (r.success) onConnected();
  };
  useEffect(() => { call("status").then((s) => { setStatus(s); if (s?.configured) run(); }); }, []);

  return (
    <Card icon={PlugZap} title="ThreatDown OneView"
      right={status?.configured && <Button size="sm" variant="outline" onClick={run} disabled={busy}>
        <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${busy ? "animate-spin" : ""}`} /> Test connection</Button>}>
      {!status ? <p className="text-sm text-muted-foreground">Checking…</p>
        : !status.configured ? (
          <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 text-sm text-amber-900 dark:text-amber-200">
            <p className="font-medium">Not configured</p>
            <p className="mt-1">Create an OAuth client in OneView under <b>Integrate</b>, add <code>THREATDOWN_CLIENT_ID</code> and{" "}
              <code>THREATDOWN_CLIENT_SECRET</code> to <code>/srv/netevo-psa/.env</code>, then run <code>docker compose up -d app</code>.</p>
          </div>
        ) : busy && !test ? <p className="text-sm text-muted-foreground">Connecting…</p>
        : test?.success ? (
          <p className="text-sm flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" /> Connected, {test.site_count} site{test.site_count === 1 ? "" : "s"} · {test.mapped_count} client{test.mapped_count === 1 ? "" : "s"} mapped
          </p>
        ) : <ErrorBox text={test?.error} detail={test?.detail} />}
      <p className="text-xs text-muted-foreground">Reads ThreatDown, apart from adding a plan's products to a client's site when you confirm it on their service.</p>
    </Card>
  );
}

// ---------------------------------------------------------------- client ↔ site mapping

function Mapping({ onReview }) {
  const [d, setD] = useState(null);
  const [choice, setChoice] = useState({});
  const [saving, setSaving] = useState(null);
  const [onlyUnmapped, setOnlyUnmapped] = useState(false);

  const load = async () => {
    const r = await call("sites");
    setD(r);
    if (r.success) {
      const c = {};
      for (const cl of r.clients) c[cl.id] = cl.threatdown_site_id || cl.suggestion?.site_id || "";
      setChoice(c);
    }
  };
  useEffect(() => { load(); }, []);

  const siteName = useMemo(() => Object.fromEntries((d?.sites || []).map((s) => [s.id, s.name])), [d]);
  const save = async (items, key) => {
    setSaving(key);
    const r = await call("saveMapping", { mappings: items.map(([client_id, site_id]) => ({ client_id, site_id, site_name: siteName[site_id] || "" })) });
    setSaving(null);
    if (!r.success) alert(r.error || "Save failed");
    await load();
  };

  if (!d) return <Card icon={Link2} title="Clients ↔ ThreatDown sites"><p className="text-sm text-muted-foreground">Loading sites…</p></Card>;
  if (!d.success) return <Card icon={Link2} title="Clients ↔ ThreatDown sites"><ErrorBox text={d.error} detail={d.detail} /></Card>;

  const highConf = d.clients.filter((c) => !c.threatdown_site_id && c.suggestion?.confidence === "high");
  const rows = d.clients.filter((c) => !onlyUnmapped || !c.threatdown_site_id);
  const takenBy = Object.fromEntries(d.clients.filter((c) => c.threatdown_site_id).map((c) => [c.threatdown_site_id, c.id]));
  const unusedSites = d.sites.filter((s) => !takenBy[s.id]);

  return (
    <Card icon={Link2} title="Clients ↔ ThreatDown sites"
      right={<div className="flex items-center gap-3">
        <label className="text-xs text-muted-foreground flex items-center gap-1.5">
          <input type="checkbox" checked={onlyUnmapped} onChange={(e) => setOnlyUnmapped(e.target.checked)} /> Unmapped only</label>
        {highConf.length > 0 && <Button size="sm" onClick={() => save(highConf.map((c) => [c.id, c.suggestion.site_id]), "bulk")} disabled={!!saving}>
          Save {highConf.length} high-confidence match{highConf.length === 1 ? "" : "es"}</Button>}
      </div>}>
      <p className="text-xs text-muted-foreground">Managed Services and Internal clients. Suggestions come from name matching and are never saved until you press Save.</p>
      <div className="border border-border rounded-lg divide-y divide-border">
        {rows.map((c) => {
          const cur = choice[c.id] ?? "";
          const dirty = cur !== (c.threatdown_site_id || "");
          return (
            <div key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <div className="w-56 min-w-0">
                <p className="font-medium text-foreground truncate">{c.company_name}</p>
                <p className="text-xs text-muted-foreground">{c.client_type}</p>
              </div>
              <select value={cur} onChange={(e) => setChoice({ ...choice, [c.id]: e.target.value })}
                className="flex-1 min-w-[12rem] px-2 py-1.5 rounded-md bg-background border border-input text-sm">
                <option value="">— Not mapped —</option>
                {d.sites.map((s) => (
                  <option key={s.id} value={s.id} disabled={!!takenBy[s.id] && takenBy[s.id] !== c.id}>
                    {s.name}{s.endpoint_count != null ? ` (${s.endpoint_count})` : ""}{takenBy[s.id] && takenBy[s.id] !== c.id ? " — mapped to another client" : ""}
                  </option>
                ))}
              </select>
              <div className="w-40 text-xs">
                {c.site_missing ? <span className="text-red-600 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> Site no longer in OneView</span>
                  : c.threatdown_site_id ? <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> Mapped</span>
                  : c.suggestion ? <span className={c.suggestion.confidence === "high" ? "text-blue-700 dark:text-blue-400" : "text-amber-700 dark:text-amber-400"}>
                      Suggested ({c.suggestion.confidence})</span>
                  : <span className="text-muted-foreground">No match found</span>}
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant={dirty ? "default" : "outline"} disabled={!dirty || !!saving} onClick={() => save([[c.id, cur]], c.id)}>
                  {saving === c.id ? "Saving…" : cur ? "Save" : "Clear"}</Button>
                {c.threatdown_site_id && <Button size="sm" variant="outline" onClick={() => onReview(c)}>Devices</Button>}
              </div>
            </div>
          );
        })}
        {rows.length === 0 && <p className="px-3 py-3 text-sm text-muted-foreground">Nothing to show.</p>}
      </div>
      {unusedSites.length > 0 && (
        <p className="text-xs text-muted-foreground">{unusedSites.length} OneView site{unusedSites.length === 1 ? " is" : "s are"} not mapped to any client: {unusedSites.map((s) => s.name).join(", ")}</p>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- device review

function Devices({ client, onClose }) {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = async () => { setD(null); setD(await call("matchDevices", { client_id: client.id })); };
  useEffect(() => { load(); }, [client.id]);

  const link = async (links) => {
    setBusy(true);
    const r = await call("linkDevices", { client_id: client.id, links });
    setBusy(false);
    if (!r.success) alert(r.error || "Link failed");
    await load();
  };

  const unlinked = d?.matched?.filter((m) => !m.linked) || [];
  const stale = d?.unprotected?.filter((a) => a.stale_link) || [];

  return (
    <Card icon={ShieldCheck} title={`Devices: ${client.company_name}`}
      right={<div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={load}><RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Refresh</Button>
        <Button size="sm" variant="ghost" onClick={onClose}>Close</Button></div>}>
      {!d ? <p className="text-sm text-muted-foreground">Comparing ThreatDown endpoints with PSA assets…</p>
        : !d.success ? <ErrorBox text={d.error} detail={d.detail} />
        : <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
            {[["ThreatDown endpoints", d.counts.endpoints], ["Matched to assets", d.counts.matched],
              ["Not in ThreatDown", d.counts.unprotected, d.counts.unprotected ? "text-red-600" : ""],
              ["Not in the PSA", d.counts.threatdown_only, d.counts.threatdown_only ? "text-amber-600" : ""]].map(([l, n, cls]) => (
              <div key={l} className="border border-border rounded-lg p-2.5"><p className="text-xs text-muted-foreground">{l}</p><p className={`text-lg font-semibold tabular-nums ${cls || ""}`}>{n}</p></div>
            ))}
          </div>

          <section className="space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium flex items-center gap-1.5"><ShieldAlert className="h-4 w-4 text-red-600" /> In the PSA but not in ThreatDown (possibly unprotected)</p>
              {stale.length > 0 && <Button size="sm" variant="outline" disabled={busy} onClick={() => link(stale.map((a) => ({ asset_id: a.id, endpoint_id: "" })))}>Clear {stale.length} stale link{stale.length === 1 ? "" : "s"}</Button>}
            </div>
            {d.unprotected.length === 0 ? <p className="text-xs text-muted-foreground">None. Every active computer asset has a ThreatDown endpoint.</p> : (
              <table className="w-full text-sm border border-border rounded-lg">
                <thead className="text-xs text-muted-foreground"><tr className="text-left"><th className="px-3 py-1.5">Asset</th><th>Type</th><th>Serial</th><th>NetLock</th></tr></thead>
                <tbody className="divide-y divide-border">{d.unprotected.map((a) => (
                  <tr key={a.id}><td className="px-3 py-1.5">{a.name}{a.stale_link && <span className="ml-2 text-xs text-amber-600">linked endpoint gone</span>}</td>
                    <td>{a.asset_type}</td><td className="font-mono text-xs">{a.serial_number || "—"}</td><td>{a.netlock ? "Yes" : "—"}</td></tr>))}</tbody>
              </table>)}
          </section>

          <section className="space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> Matched</p>
              {unlinked.length > 0 && <Button size="sm" disabled={busy} onClick={() => link(unlinked.map((m) => ({ asset_id: m.asset.id, endpoint_id: m.endpoint.id })))}>
                Link {unlinked.length} matched device{unlinked.length === 1 ? "" : "s"}</Button>}
            </div>
            {d.matched.length === 0 ? <p className="text-xs text-muted-foreground">No matches.</p> : (
              <table className="w-full text-sm border border-border rounded-lg">
                <thead className="text-xs text-muted-foreground"><tr className="text-left"><th className="px-3 py-1.5">ThreatDown endpoint</th><th>PSA asset</th><th>Matched by</th><th>Last seen</th><th></th></tr></thead>
                <tbody className="divide-y divide-border">{d.matched.map((m) => (
                  <tr key={m.endpoint.id}><td className="px-3 py-1.5">{m.endpoint.hostname}</td><td>{m.asset.name}</td><td>{m.matched_by}</td><td>{fmt(m.endpoint.last_seen)}</td>
                    <td className="text-right pr-3">{m.linked ? <span className="text-xs text-emerald-700 dark:text-emerald-400">Linked</span>
                      : <Button size="sm" variant="outline" disabled={busy} onClick={() => link([{ asset_id: m.asset.id, endpoint_id: m.endpoint.id }])}>Link</Button>}</td></tr>))}</tbody>
              </table>)}
          </section>

          <section className="space-y-1.5">
            <p className="text-sm font-medium flex items-center gap-1.5"><AlertTriangle className="h-4 w-4 text-amber-600" /> In ThreatDown but not in the PSA</p>
            {d.threatdown_only.length === 0 ? <p className="text-xs text-muted-foreground">None.</p> : (
              <table className="w-full text-sm border border-border rounded-lg">
                <thead className="text-xs text-muted-foreground"><tr className="text-left"><th className="px-3 py-1.5">Hostname</th><th>OS</th><th>Serial</th><th>Last seen</th></tr></thead>
                <tbody className="divide-y divide-border">{d.threatdown_only.map((e) => (
                  <tr key={e.id || e.hostname}><td className="px-3 py-1.5">{e.hostname}</td><td>{e.os || "—"}</td><td className="font-mono text-xs">{e.serial || "—"}</td><td>{fmt(e.last_seen)}</td></tr>))}</tbody>
              </table>)}
            <p className="text-xs text-muted-foreground">Add these as assets (or check their names) so they match next time.</p>
          </section>
        </>}
    </Card>
  );
}

// ---------------------------------------------------------------- sync jobs

const JOBS = [
  { key: "threatdown.sync", label: "ThreatDown nightly sync", when: "02:00 nightly", fn: "threatdownJobs", args: { action: "nightly" } },
  { key: "threatdown.detections", label: "ThreatDown detections", when: "every 15 minutes", fn: "threatdownJobs", args: { action: "detections" } },
  { key: "netlock.security", label: "NetLock security", when: "02:15 nightly", fn: "netlockSecurity", args: {} },
  { key: "security.score", label: "Security score", when: "02:30 nightly", fn: "securityScore", args: {} },
  { key: "security.reports", label: "Security report drafts", when: "06:00 on the 1st", fn: "securityReports", args: { action: "monthly" } },
];
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never");
const countsText = (c) => Object.entries(c || {}).filter(([, v]) => typeof v === "number" || typeof v === "string").map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join(" · ");

function Jobs() {
  const [runs, setRuns] = useState(null);
  const [busy, setBusy] = useState(null);
  const load = async () => { const r = await call("jobs"); setRuns(r.success ? r.runs : {}); };
  useEffect(() => { load(); }, []);
  const runNow = async (j) => {
    setBusy(j.key);
    try { await base44.functions.invoke(j.fn, { ...j.args, trigger: "manual" }); } catch (e) { /* shown via the run log */ }
    setBusy(null); load();
  };
  return (
    <Card icon={Clock} title="Sync jobs" right={<Button size="sm" variant="ghost" onClick={load}><RefreshCw className="h-3.5 w-3.5" /></Button>}>
      <div className="border border-border rounded-lg divide-y divide-border">
        {JOBS.map((j) => {
          const r = runs?.[j.key];
          return (
            <div key={j.key} className="flex flex-wrap items-start gap-3 px-3 py-2 text-sm">
              <div className="w-52"><p className="font-medium text-foreground">{j.label}</p><p className="text-xs text-muted-foreground">{j.when}</p></div>
              <div className="flex-1 min-w-[12rem] text-xs">
                {!runs ? "…" : !r ? <span className="text-muted-foreground">Not run yet</span> : <>
                  <p className={r.ok ? "text-emerald-700 dark:text-emerald-400" : r.finished_at ? "text-red-600" : "text-muted-foreground"}>
                    {r.ok ? "OK" : r.finished_at ? "Failed" : "Running"} · {when(r.started_at)} ({r.trigger})</p>
                  {r.error ? <p className="text-red-600 break-words">{r.error}</p> : <p className="text-muted-foreground break-words">{countsText(r.counts)}</p>}
                </>}
              </div>
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => runNow(j)}>
                {busy === j.key ? <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Play className="h-3.5 w-3.5 mr-1.5" />} Run now</Button>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">Only mapped clients are synced. Detections open a ticket only when ThreatDown didn't quarantine or remove the threat, or a device has 3+ detections in 24 hours; one open ticket per device.</p>
    </Card>
  );
}

// ---------------------------------------------------------------- monthly reports

const REPORT_TYPES = ["Managed Services", "Internal"];

function ReportSettings() {
  const [clients, setClients] = useState(null);
  const [pilot, setPilot] = useState([]);
  const [theme, setTheme] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    Promise.all([
      base44.functions.invoke("securityReports", { action: "settings" }).then((r) => r.data),
      base44.entities.Client.list("company_name", 5000),
    ]).then(([st, cl]) => {
      setPilot(st?.pilot_client_ids || []);
      setTheme(st?.theme || null);
      setClients(cl.filter((c) => c.status === "Active" && (REPORT_TYPES.includes(c.client_type) || (st?.pilot_client_ids || []).includes(c.id))));
    }).catch((e) => setMsg(e.message));
  }, []);
  const toggle = (id) => setPilot((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const save = async () => {
    setSaving(true); setMsg("");
    try {
      const r = await base44.functions.invoke("securityReports", { action: "saveSettings", pilot_client_ids: pilot, theme });
      setMsg(r.data?.success ? "Saved" : r.data?.error || "Could not save");
    } catch (e) { setMsg(e?.response?.data?.error || e.message); }
    setSaving(false);
  };
  if (!clients || !theme) return <Card icon={ShieldCheck} title="Monthly security reports"><p className="text-sm text-muted-foreground">{msg || "Loading…"}</p></Card>;
  return (
    <Card icon={ShieldCheck} title="Monthly security reports"
      right={<Button size="sm" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>}>
      <p className="text-sm text-muted-foreground">
        A draft is made for each pilot client at 06:00 on the 1st. Review and send them from Security Posture → Reports; nothing is sent automatically.
        Pilot clients are left out of the older automatic "Monthly Managed Client Reports" email.
      </p>
      <div>
        <div className="text-xs font-semibold text-muted-foreground mb-1.5">Pilot clients ({pilot.length})</div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-1 max-h-64 overflow-y-auto border border-border rounded-lg p-2">
          {clients.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-sm px-1.5 py-1 rounded hover:bg-muted cursor-pointer">
              <input type="checkbox" checked={pilot.includes(c.id)} onChange={() => toggle(c.id)} />
              <span className="truncate">{c.company_name}</span>
              {c.threatdown_site_id && <span className="text-[10px] text-primary">ThreatDown</span>}
            </label>
          ))}
        </div>
      </div>
      <div>
        <div className="text-xs font-semibold text-muted-foreground mb-1.5">Report colours (from the company logo; red/amber/green stay for risk)</div>
        <div className="flex flex-wrap gap-4">
          {[["primary", "Primary"], ["secondary", "Headings"], ["accent", "Accent"]].map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input type="color" value={theme[k]} onChange={(e) => setTheme({ ...theme, [k]: e.target.value.toUpperCase() })} className="h-8 w-10 rounded border border-border bg-transparent" />
              {label} <span className="text-xs text-muted-foreground font-mono">{theme[k]}</span>
            </label>
          ))}
        </div>
      </div>
      {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
    </Card>
  );
}

// ---------------------------------------------------------------- page

// ---------------------------------------------------------------- Square card payments

function SquareCard() {
  const [s, setS] = useState(null);
  const load = () => base44.functions.invoke("squarePayments", { action: "status" }).then((r) => setS(r.data)).catch((e) => setS({ error: e?.response?.data?.error || e.message }));
  useEffect(() => { load(); }, []);
  return (
    <Card icon={CreditCard} title="Square card payments" right={s?.configured && <Button size="sm" variant="outline" onClick={() => { setS(null); load(); }}><RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Test</Button>}>
      {!s ? <p className="text-sm text-muted-foreground">Checking…</p> : !s.configured ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 text-sm text-amber-900 dark:text-amber-200 space-y-1">
          <p className="font-medium">Not connected</p>
          <p>In the Square Developer dashboard, open your application → <b>Credentials</b> (Production) and copy the access token. Add to <code>/srv/netevo-psa/.env</code>:</p>
          <pre className="text-xs bg-background/60 rounded p-2 whitespace-pre-wrap">SQUARE_ACCESS_TOKEN=…{"\n"}SQUARE_ENVIRONMENT=production{"\n"}SQUARE_WEBHOOK_SIGNATURE_KEY=…   (from the webhook below)</pre>
          <p>then run <code>docker compose up -d app</code>.</p>
        </div>
      ) : s.error ? <ErrorBox text={s.error} /> : (
        <p className="text-sm flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4" /> Connected{s.sandbox ? " (sandbox)" : ""} · location {s.location?.name} ({s.location?.currency})
        </p>
      )}
      {s && !s.error && (
        <div className="text-xs text-muted-foreground space-y-1">
          <p>Webhook (Square → Webhooks → Add subscription, event <code>payment.updated</code>): <code className="select-all">{s.webhook_url}</code>{" "}
            {s.webhook_signed ? <span className="text-emerald-700">· signature key set</span> : <span className="text-amber-700">· add its signature key as SQUARE_WEBHOOK_SIGNATURE_KEY</span>}</p>
          <p>Without the webhook, payments are still picked up by a check every 10 minutes. Card links: invoice page → Card link, the client portal's Pay by card, and pay-as-you-go top-ups.</p>
        </div>
      )}
    </Card>
  );
}

export default function IntegrationsSettings() {
  const [me, setMe] = useState(null);
  const [connected, setConnected] = useState(false);
  const [review, setReview] = useState(null);
  useEffect(() => { base44.auth.me().then(setMe).catch(() => setMe({})); }, []);

  if (!me) return null;
  if (me.role !== "admin") return <p className="text-sm text-muted-foreground">Only admins can manage integrations.</p>;
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Integrations</h2>
        <p className="text-sm text-muted-foreground">Security tools the PSA reads from for dashboards and monthly reports.</p>
      </div>
      <Connection onConnected={() => setConnected(true)} />
      {connected && <Jobs />}
      {connected && <Mapping onReview={setReview} />}
      {connected && review && <Devices client={review} onClose={() => setReview(null)} />}
      <ReportSettings />
      <SquareCard />
    </div>
  );
}

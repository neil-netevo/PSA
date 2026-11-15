import { useEffect, useMemo, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { AlertTriangle, CheckCircle2, Link2, PlugZap, RefreshCw, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";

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
      <p className="text-xs text-muted-foreground">Read-only: the PSA never changes anything in ThreatDown.</p>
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

// ---------------------------------------------------------------- page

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
      {connected && <Mapping onReview={setReview} />}
      {connected && review && <Devices client={review} onClose={() => setReview(null)} />}
    </div>
  );
}

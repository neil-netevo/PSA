import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Pencil, Trash2, RefreshCw, Users, Monitor, Download, Link2, ChevronDown, ChevronRight, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, Panel, Modal, Field, Result, ConfirmButton, Pill, Select, SearchBox, Empty } from "./rmmUi";
import { nlGet, nlPost, nlPatch, nlDelete, nlAll, tenantName, fmtDate } from "@/lib/netlock";

const ARCHES = [["win-x64", "Windows (x64)"], ["win-arm64", "Windows (ARM)"], ["linux-x64", "Linux (x64)"], ["linux-arm64", "Linux (ARM)"], ["osx-arm64", "macOS (Apple silicon)"], ["osx-x64", "macOS (Intel)"]];

function SyncPanel({ onDone }) {
  const [busy, setBusy] = useState(null);
  const [res, setRes] = useState({});
  const run = async (action) => {
    setBusy(action);
    try {
      const r = await base44.functions.invoke("netlockSync", { action });
      const d = r.data || {};
      if (!d.success) throw new Error(d.error || "Sync failed");
      const { created = [], updated = [], skipped = [] } = d.results || {};
      setRes((x) => ({ ...x, [action]: { ok: true, text: `${created.length} created, ${updated.length} updated, ${skipped.length} unchanged${created.length ? `: new ${created.slice(0, 5).join(", ")}${created.length > 5 ? "…" : ""}` : ""}` } }));
      onDone?.();
    } catch (e) { setRes((x) => ({ ...x, [action]: { ok: false, text: e?.response?.data?.error || e.message } })); }
    setBusy(null);
  };
  return (
    <Panel title="Sync with the PSA">
      <div className="grid md:grid-cols-2 gap-3">
        <div className="border border-border rounded-lg p-3 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium"><Users className="h-4 w-4 text-blue-500" /> Tenants → Clients</div>
          <p className="text-xs text-muted-foreground">Links each NetLock tenant to a PSA client (matched by tenant ID, then by name) and creates clients for new tenants. Client details edited in the PSA are kept.</p>
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run("sync_tenants")}><RefreshCw className={`h-3.5 w-3.5 mr-1 ${busy === "sync_tenants" ? "animate-spin" : ""}`} /> Sync tenants</Button>
          <Result result={res.sync_tenants} />
        </div>
        <div className="border border-border rounded-lg p-3 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium"><Monitor className="h-4 w-4 text-emerald-500" /> Devices → Assets</div>
          <p className="text-xs text-muted-foreground">Creates or updates an Asset for every NetLock device, on the client linked to its tenant. Runs automatically on the schedule set in Settings → RMM.</p>
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run("sync_devices")}><RefreshCw className={`h-3.5 w-3.5 mr-1 ${busy === "sync_devices" ? "animate-spin" : ""}`} /> Sync devices</Button>
          <Result result={res.sync_devices} />
        </div>
      </div>
    </Panel>
  );
}

function TenantModal({ tenant, clients, onClose, onSaved }) {
  const [f, setF] = useState({ name: tenant?.name || "", company: tenant?.company || "", description: tenant?.description || "", contactPersonOne: tenant?.contactPersonOne || "" });
  const linked = tenant ? clients.find((c) => String(c.netlock_tenant_id) === String(tenant.id)) : null;
  const [clientId, setClientId] = useState(linked?.id || "");
  const [location, setLocation] = useState("Office");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const pickClient = (id) => {
    setClientId(id);
    const c = clients.find((x) => x.id === id);
    if (c && !tenant) setF((x) => ({ ...x, name: x.name || c.company_name, company: x.company || c.company_name }));
  };
  const save = async () => {
    setBusy(true); setResult(null);
    try {
      let t = tenant;
      if (tenant) await nlPatch(`/v1/tenants/${tenant.id}`, f);
      else {
        t = await nlPost("/v1/tenants", f);
        if (location.trim()) await nlPost("/v1/locations", { tenantId: t.id, name: location.trim() });
      }
      if (clientId && (!linked || linked.id !== clientId)) {
        if (linked) await base44.entities.Client.update(linked.id, { netlock_tenant_id: "", netlock_tenant_guid: "" });
        await base44.entities.Client.update(clientId, { netlock_tenant_id: String(t.id), netlock_tenant_guid: t.guid || "", client_type: "Managed Services" });
      } else if (!clientId && linked) {
        await base44.entities.Client.update(linked.id, { netlock_tenant_id: "", netlock_tenant_guid: "" });
      }
      onSaved();
    } catch (e) { setResult({ ok: false, text: e.message }); setBusy(false); }
  };
  return (
    <Modal title={tenant ? `Edit ${tenantName(tenant)}` : "New tenant"} onClose={onClose}
      footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" disabled={busy || !f.name.trim()} onClick={save}>{busy ? "Saving…" : "Save"}</Button></>}>
      <Field label="PSA client" hint="Devices in this tenant become assets of this client.">
        <Select className="w-full" value={clientId} onChange={pickClient}
          options={[["", "Not linked"], ...clients.slice().sort((a, b) => String(a.company_name || "").localeCompare(String(b.company_name || ""))).map((c) => [c.id, c.company_name || `${c.first_name || ""} ${c.last_name || ""}`.trim()])]} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name" hint="Unique in NetLock"><Input value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Company (shown name)"><Input value={f.company} onChange={(e) => set("company", e.target.value)} /></Field>
      </div>
      <Field label="Description"><Input value={f.description} onChange={(e) => set("description", e.target.value)} /></Field>
      <Field label="Main contact"><Input value={f.contactPersonOne} onChange={(e) => set("contactPersonOne", e.target.value)} /></Field>
      {!tenant && <Field label="First location" hint="Agents install into a location; NetLock builds an installer for it."><Input value={location} onChange={(e) => setLocation(e.target.value)} /></Field>}
      <Result result={result} />
    </Modal>
  );
}

function InstallerModal({ location, onClose }) {
  const [arch, setArch] = useState("win-x64");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const get = async () => {
    setBusy(true); setResult(null); setUrl("");
    try {
      const pk = (await nlAll("/v1/agent-packages", { locationId: location.id }))[0];
      if (!pk) throw new Error("NetLock hasn't built an installer package for this location yet: try again in a minute.");
      const r = await nlGet(`/v1/agent-packages/${pk.id}/installer-url`, { architecture: arch });
      setUrl(r?.url || r?.installerUrl || r?.downloadUrl || (typeof r === "string" ? r : JSON.stringify(r)));
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };
  return (
    <Modal title={`Agent installer — ${location.name}`} onClose={onClose} footer={<Button variant="outline" size="sm" onClick={onClose}>Close</Button>}>
      <p className="text-xs text-muted-foreground">Anyone with this link can enrol a computer into this tenant, and it doesn't expire. Send it only to the client's own staff, and don't post it publicly.</p>
      <div className="flex gap-2">
        <Select value={arch} onChange={setArch} options={ARCHES} className="flex-1" />
        <Button size="sm" onClick={get} disabled={busy}><Download className="h-3.5 w-3.5 mr-1" /> {busy ? "Getting link…" : "Get link"}</Button>
      </div>
      {url && (
        <div className="flex gap-2">
          <Input readOnly value={url} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
          <Button size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(url)}><Copy className="h-3.5 w-3.5" /></Button>
        </div>
      )}
      <Result result={result} />
    </Modal>
  );
}

export default function RMMTenants({ tenants, locations, groups, devices, clients, onRefresh }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(new Set());
  const [edit, setEdit] = useState(null);
  const [installer, setInstaller] = useState(null);
  const [newLoc, setNewLoc] = useState({});
  const [newGroup, setNewGroup] = useState({});
  const [result, setResult] = useState(null);
  const run = async (fn, ok) => {
    setResult(null);
    try { await fn(); if (ok) setResult({ ok: true, text: ok }); onRefresh(); } catch (e) { setResult({ ok: false, text: e.message }); }
  };
  const rows = tenants
    .filter((t) => !q || [t.name, t.company, t.description].some((v) => String(v || "").toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => tenantName(a).localeCompare(tenantName(b)));
  const toggle = (id) => { const n = new Set(open); n.has(id) ? n.delete(id) : n.add(id); setOpen(n); };

  return (
    <div className="space-y-4">
      <PageHeader title="Tenants & sync" subtitle="NetLock tenants are your clients; locations are their sites.">
        <Button size="sm" onClick={() => setEdit({})}><Plus className="h-3.5 w-3.5 mr-1" /> New tenant</Button>
      </PageHeader>
      <SyncPanel onDone={onRefresh} />
      <Result result={result} />
      <SearchBox value={q} onChange={setQ} className="w-64" />
      <div className="bg-card border border-border rounded-xl divide-y divide-border">
        {!rows.length ? <Empty>No tenants.</Empty> : rows.map((t) => {
          const client = clients.find((c) => String(c.netlock_tenant_id) === String(t.id));
          const locs = locations.filter((l) => l.tenantId === t.id);
          const devs = devices.filter((d) => d.tenantId === t.id);
          const isOpen = open.has(t.id);
          return (
            <div key={t.id}>
              <div className="flex items-center gap-3 px-3 py-2">
                <button onClick={() => toggle(t.id)} className="text-muted-foreground">{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button>
                <div className="flex-1 min-w-0 cursor-pointer" onClick={() => toggle(t.id)}>
                  <div className="text-sm font-medium">{tenantName(t)} {t.pendingDeletion && <Pill tone="bad">Being deleted</Pill>}</div>
                  <div className="text-xs text-muted-foreground">{t.name !== tenantName(t) ? `${t.name} · ` : ""}{locs.length} location{locs.length === 1 ? "" : "s"} · {devs.length} device{devs.length === 1 ? "" : "s"} ({devs.filter((d) => d.online).length} online)</div>
                </div>
                {client ? <Pill tone="good"><Link2 className="h-3 w-3 mr-1" />{client.company_name}</Pill> : <Pill tone="warn">No PSA client</Pill>}
                <Button size="sm" variant="ghost" onClick={() => setEdit(t)}><Pencil className="h-3.5 w-3.5" /></Button>
                {!t.pendingDeletion && (
                  <ConfirmButton variant="ghost" confirmText={`Delete and uninstall ${devs.length} agent(s)?`} onConfirm={() => run(() => nlDelete(`/v1/tenants/${t.id}`), `Tenant ${tenantName(t)} is being deleted: its agents uninstall at their next check-in.`)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </ConfirmButton>
                )}
              </div>
              {isOpen && (
                <div className="pl-10 pr-3 pb-3 space-y-2">
                  {t.description && <p className="text-xs text-muted-foreground">{t.description} · created {fmtDate(t.createdAt, false)}</p>}
                  {locs.map((l) => {
                    const lg = groups.filter((g) => g.locationId === l.id);
                    const ld = devs.filter((d) => d.locationId === l.id);
                    return (
                      <div key={l.id} className="border border-border rounded-lg p-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium flex-1">{l.name} <span className="text-xs text-muted-foreground font-normal">· {ld.length} devices</span></span>
                          <Button size="sm" variant="outline" onClick={() => setInstaller(l)}><Download className="h-3.5 w-3.5 mr-1" /> Installer</Button>
                          <ConfirmButton variant="ghost" confirmText={ld.length ? `Uninstalls ${ld.length} agent(s)!` : "Delete?"} onConfirm={() => run(() => nlDelete(`/v1/locations/${l.id}`), `Location ${l.name} deleted.`)}><Trash2 className="h-3.5 w-3.5" /></ConfirmButton>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 mt-1.5">
                          {lg.map((g) => (
                            <span key={g.id} className="inline-flex items-center gap-1 text-xs bg-muted rounded px-1.5 py-0.5">
                              {g.name}
                              <ConfirmButton variant="ghost" size="sm" className="h-5 px-1 text-xs" confirmText="Delete?" onConfirm={() => run(() => nlDelete(`/v1/groups/${g.id}`))}>×</ConfirmButton>
                            </span>
                          ))}
                          <Input value={newGroup[l.id] || ""} onChange={(e) => setNewGroup({ ...newGroup, [l.id]: e.target.value })} placeholder="New group" className="h-7 w-32 text-xs" />
                          <Button size="sm" variant="ghost" disabled={!newGroup[l.id]?.trim()} onClick={() => run(() => nlPost("/v1/groups", { tenantId: t.id, locationId: l.id, name: newGroup[l.id].trim() }).then(() => setNewGroup({ ...newGroup, [l.id]: "" })))}>Add group</Button>
                        </div>
                      </div>
                    );
                  })}
                  <div className="flex gap-2">
                    <Input value={newLoc[t.id] || ""} onChange={(e) => setNewLoc({ ...newLoc, [t.id]: e.target.value })} placeholder="New location name" className="h-8 w-56" />
                    <Button size="sm" variant="outline" disabled={!newLoc[t.id]?.trim()} onClick={() => run(() => nlPost("/v1/locations", { tenantId: t.id, name: newLoc[t.id].trim() }).then(() => setNewLoc({ ...newLoc, [t.id]: "" })), "Location added. NetLock builds its installer in a minute or so.")}>Add location</Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {edit && <TenantModal tenant={edit.id ? edit : null} clients={clients} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); onRefresh(); }} />}
      {installer && <InstallerModal location={installer} onClose={() => setInstaller(null)} />}
    </div>
  );
}

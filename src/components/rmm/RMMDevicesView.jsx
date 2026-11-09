import { useEffect, useMemo, useState } from "react";
import { Power, RefreshCw, Terminal, MoveRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader, SearchBox, Select, Table, OnlineDot, Pill, Modal, Field, Result, ConfirmButton, Loading } from "./rmmUi";
import { nlAll, nlPost, runBulkAction, platformLabel, timeAgo, tenantName } from "@/lib/netlock";

const useMatch = (q) => (d) => {
  if (!q) return true;
  const s = q.toLowerCase();
  return [d.deviceName, d.label, d.tenantName, d.locationName, d.ipAddressInternal, d.operatingSystem, d.lastActiveUser, d.serialNumber]
    .some((v) => String(v || "").toLowerCase().includes(s));
};

function summarise(res, verb) {
  const list = Array.isArray(res) ? res : res?.items || res?.results || [];
  if (!list.length) return { ok: true, text: `${verb} sent.` };
  const ok = list.filter((r) => r.ok !== false && !r.error && (r.status == null || r.status < 400)).length;
  const bad = list.length - ok;
  return { ok: bad === 0, text: `${verb}: ${ok} sent${bad ? `, ${bad} failed (${list.filter((r) => r.ok === false || r.error).map((r) => r.error?.detail || r.error?.code || r.error || r.code).filter(Boolean).slice(0, 3).join("; ")})` : ""}.` };
}

export function RunScriptModal({ ids, devices, onClose }) {
  const [scripts, setScripts] = useState(null);
  const [scriptId, setScriptId] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  useEffect(() => { nlAll("/v1/scripts").then(setScripts).catch((e) => { setScripts([]); setResult({ ok: false, text: e.message }); }); }, []);
  const platforms = new Set(devices.filter((d) => ids.includes(d.id)).map((d) => String(d.platform).toLowerCase()));
  const usable = (scripts || []).filter((s) => s.platform === "system" || platforms.has(String(s.platform).toLowerCase()));
  const run = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await runBulkAction(ids, "run-script", { scriptId: Number(scriptId) });
      setResult(summarise(r, "Script"));
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };
  return (
    <Modal title={`Run a script on ${ids.length} device${ids.length === 1 ? "" : "s"}`} onClose={onClose}
      footer={<><Button variant="outline" size="sm" onClick={onClose}>Close</Button><Button size="sm" disabled={!scriptId || busy} onClick={run}>{busy ? "Sending…" : "Run script"}</Button></>}>
      {!scripts ? <Loading text="Loading scripts…" /> : !usable.length ? (
        <p className="text-sm text-muted-foreground">No scripts for {[...platforms].map(platformLabel).join(" / ")} in the NetLock script library. Add one under RMM → Scripts.</p>
      ) : (
        <Field label="Script" hint="Scripts take no parameters. Offline devices get an error rather than a queued run.">
          <Select value={scriptId} onChange={setScriptId} className="w-full"
            options={[["", "Choose a script…"], ...usable.map((s) => [s.id, `${s.name} (${platformLabel(s.platform)}, ${s.shell})`])]} />
        </Field>
      )}
      <Result result={result} />
    </Modal>
  );
}

export function MoveModal({ ids, tenants, locations, groups = [], onClose, onDone }) {
  const [locationId, setLocationId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const tenantOf = (l) => tenants.find((t) => t.id === l.tenantId);
  const opts = locations
    .filter((l) => !tenantOf(l)?.pendingDeletion)
    .map((l) => [l.id, `${tenantName(tenantOf(l) || { id: l.tenantId })} — ${l.name}`])
    .sort((a, b) => a[1].localeCompare(b[1]));
  const gopts = groups.filter((g) => String(g.locationId) === String(locationId));
  const move = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await nlPost("/v1/devices/bulk/move", { ids, locationId: Number(locationId), ...(groupId ? { groupId: Number(groupId) } : {}) });
      setResult(summarise(r, "Move"));
      onDone?.();
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };
  return (
    <Modal title={`Move ${ids.length} device${ids.length === 1 ? "" : "s"}`} onClose={onClose}
      footer={<><Button variant="outline" size="sm" onClick={onClose}>Close</Button><Button size="sm" disabled={!locationId || busy} onClick={move}>{busy ? "Moving…" : "Move"}</Button></>}>
      <Field label="Tenant and location" hint="The device joins the tenant the location belongs to, and gets that tenant's policy.">
        <Select value={locationId} onChange={(v) => { setLocationId(v); setGroupId(""); }} className="w-full" options={[["", "Choose…"], ...opts]} />
      </Field>
      {gopts.length > 0 && (
        <Field label="Group (optional)">
          <Select value={groupId} onChange={setGroupId} className="w-full" options={[["", "No group"], ...gopts.map((g) => [g.id, g.name])]} />
        </Field>
      )}
      <Result result={result} />
    </Modal>
  );
}

export default function RMMDevicesView({ devices, tenants, locations, groups, loading, onSelectDevice, onRefresh }) {
  const [q, setQ] = useState("");
  const [tenant, setTenant] = useState("all");
  const [status, setStatus] = useState("all");
  const [platform, setPlatform] = useState("all");
  const [selected, setSelected] = useState(new Set());
  const [modal, setModal] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const match = useMatch(q);
  const rows = useMemo(() => devices
    .filter(match)
    .filter((d) => tenant === "all" || String(d.tenantId) === tenant)
    .filter((d) => platform === "all" || String(d.platform).toLowerCase() === platform)
    .filter((d) => status === "all"
      || (status === "online" && d.online) || (status === "offline" && !d.online)
      || (status === "reboot" && d.rebootRequired) || (status === "updates" && d.updatePending)
      || (status === "unauthorized" && !d.authorized))
    .sort((a, b) => (b.online - a.online) || String(a.deviceName).localeCompare(String(b.deviceName))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [devices, q, tenant, status, platform]);

  const ids = [...selected].filter((id) => rows.some((r) => r.id === id));
  const bulk = async (verb, label) => {
    setBusy(true); setResult(null);
    try { setResult(summarise(await runBulkAction(ids, verb), label)); } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };

  const tenantOpts = [["all", "All tenants"], ...tenants.filter((t) => devices.some((d) => d.tenantId === t.id)).map((t) => [String(t.id), tenantName(t)])];
  const platforms = [...new Set(devices.map((d) => String(d.platform).toLowerCase()))];

  const columns = [
    { key: "deviceName", label: "Device", render: (d) => (
      <div className="flex items-center gap-2 min-w-[180px]">
        <OnlineDot online={d.online} />
        <div>
          <div className="font-medium">{d.deviceName}{d.label ? <span className="text-muted-foreground font-normal"> · {d.label}</span> : null}</div>
          <div className="text-xs text-muted-foreground">{d.lastActiveUser || "—"}</div>
        </div>
      </div>) },
    { key: "tenant", label: "Tenant / location", render: (d) => <div><div>{d.tenantName}</div><div className="text-xs text-muted-foreground">{d.locationName}{d.groupName && d.groupName !== "-" ? ` · ${d.groupName}` : ""}</div></div> },
    { key: "os", label: "OS", render: (d) => <div><div>{d.operatingSystem || platformLabel(d.platform)}</div><div className="text-xs text-muted-foreground">{d.ipAddressInternal}</div></div> },
    { key: "load", label: "CPU / RAM", render: (d) => d.online ? <span className={(d.cpuUsage > 90 || d.ramUsage > 90) ? "text-red-600" : ""}>{d.cpuUsage ?? "—"}% / {d.ramUsage ?? "—"}%</span> : <span className="text-muted-foreground">—</span> },
    { key: "flags", label: "Status", render: (d) => (
      <div className="flex flex-wrap gap-1">
        {d.rebootRequired && <Pill tone="warn">Reboot</Pill>}
        {d.updatePending && <Pill tone="info">Updates</Pill>}
        {!d.authorized && <Pill tone="bad">Not authorised</Pill>}
        {d.automationState?.policyName && <Pill>{d.automationState.policyName}</Pill>}
      </div>) },
    { key: "seen", label: "Last seen", render: (d) => <span className="text-xs text-muted-foreground whitespace-nowrap">{d.online ? "now" : timeAgo(d.lastAccess)}</span> },
  ];

  return (
    <div>
      <PageHeader title="Devices" subtitle={`${rows.length} of ${devices.length} devices`} />
      <div className="flex flex-wrap gap-2 mb-3">
        <SearchBox value={q} onChange={setQ} placeholder="Name, user, IP, serial…" className="w-64" />
        <Select value={tenant} onChange={setTenant} options={tenantOpts} />
        <Select value={status} onChange={setStatus} options={[["all", "Any status"], ["online", "Online"], ["offline", "Offline"], ["updates", "Updates pending"], ["reboot", "Reboot needed"], ["unauthorized", "Not authorised"]]} />
        <Select value={platform} onChange={setPlatform} options={[["all", "Any OS"], ...platforms.map((p) => [p, platformLabel(p)])]} />
      </div>
      {ids.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-3 rounded-lg border border-blue-500/30 bg-blue-500/5 px-3 py-2">
          <span className="text-sm font-medium mr-2">{ids.length} selected</span>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setModal("script")}><Terminal className="h-3.5 w-3.5 mr-1" /> Run script</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => bulk("sync", "Policy refresh")}><RefreshCw className="h-3.5 w-3.5 mr-1" /> Refresh policy</Button>
          <ConfirmButton disabled={busy} onConfirm={() => bulk("reboot", "Reboot")}><RotateCcw className="h-3.5 w-3.5 mr-1" /> Reboot</ConfirmButton>
          <ConfirmButton disabled={busy} onConfirm={() => bulk("shutdown", "Shut down")}><Power className="h-3.5 w-3.5 mr-1" /> Shut down</ConfirmButton>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => bulk("wake-on-lan", "Wake-on-LAN")}>Wake</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setModal("move")}><MoveRight className="h-3.5 w-3.5 mr-1" /> Move</Button>
          <button className="text-xs text-muted-foreground ml-auto" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}
      {result && <div className="mb-3"><Result result={result} /></div>}
      <div className="bg-card border border-border rounded-xl">
        {loading && !devices.length ? <Loading /> : (
          <Table columns={columns} rows={rows} onRowClick={onSelectDevice} selectable selected={selected} onSelect={setSelected}
            empty={devices.length ? "No devices match these filters." : "No devices in NetLock yet."} />
        )}
      </div>
      {modal === "script" && <RunScriptModal ids={ids} devices={devices} onClose={() => setModal(null)} />}
      {modal === "move" && <MoveModal ids={ids} tenants={tenants} locations={locations} groups={groups} onClose={() => setModal(null)} onDone={onRefresh} />}
    </div>
  );
}

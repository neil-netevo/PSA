import { useEffect, useMemo, useState } from "react";
import { Plus, Pencil, Trash2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Table, Loading, ErrorNote, SearchBox, Select, Modal, Field, Result, ConfirmButton, Pill, OnlineDot, useLoad } from "./rmmUi";
import { nlAll, nlGet, nlPost, nlPatch, nlDelete, runBulkAction, platformLabel, fmtDate, tenantName } from "@/lib/netlock";

const SHELLS = { windows: ["powershell"], linux: ["bash"], macos: ["zsh", "bash"], system: ["mysql"] };

function ScriptModal({ script, onClose, onSaved }) {
  const [f, setF] = useState({ name: "", platform: "windows", shell: "powershell", description: "", label: "", timeoutMinutes: 10, body: "", ...script });
  const [loadingBody, setLoadingBody] = useState(!!script?.id);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => {
    if (!script?.id) return;
    nlGet(`/v1/scripts/${script.id}`).then((s) => setF((x) => ({ ...x, ...s }))).catch((e) => setResult({ ok: false, text: e.message })).finally(() => setLoadingBody(false));
  }, [script?.id]);
  const save = async () => {
    setBusy(true); setResult(null);
    const body = { name: f.name.trim(), platform: f.platform, shell: f.shell, description: f.description || "", label: f.label || null, timeoutMinutes: Number(f.timeoutMinutes) || 10, body: f.body };
    try {
      if (script?.id) await nlPatch(`/v1/scripts/${script.id}`, body); else await nlPost("/v1/scripts", body);
      onSaved();
    } catch (e) { setResult({ ok: false, text: e.message }); setBusy(false); }
  };
  return (
    <Modal wide title={script?.id ? `Edit ${script.name}` : "New script"} onClose={onClose}
      footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" disabled={busy || !f.name.trim() || !f.body.trim()} onClick={save}>{busy ? "Saving…" : "Save"}</Button></>}>
      <div className="grid md:grid-cols-4 gap-3">
        <div className="md:col-span-2"><Field label="Name"><Input value={f.name} onChange={(e) => set("name", e.target.value)} /></Field></div>
        <Field label="Operating system"><Select className="w-full" value={f.platform} onChange={(v) => setF((x) => ({ ...x, platform: v, shell: SHELLS[v][0] }))} options={[["windows", "Windows"], ["linux", "Linux"], ["macos", "macOS"]]} /></Field>
        <Field label="Shell"><Select className="w-full" value={f.shell} onChange={(v) => set("shell", v)} options={SHELLS[f.platform] || ["bash"]} /></Field>
      </div>
      <div className="grid md:grid-cols-4 gap-3">
        <div className="md:col-span-2"><Field label="Description"><Input value={f.description || ""} onChange={(e) => set("description", e.target.value)} /></Field></div>
        <Field label="Label (folder)"><Input value={f.label || ""} onChange={(e) => set("label", e.target.value)} /></Field>
        <Field label="Timeout (minutes)"><Input type="number" min={1} value={f.timeoutMinutes ?? 10} onChange={(e) => set("timeoutMinutes", e.target.value)} /></Field>
      </div>
      <Field label="Script" hint="Runs as the NetLock agent (SYSTEM / root) on every device it's sent to. Scripts take no parameters.">
        {loadingBody ? <Loading text="Loading script…" /> : <Textarea value={f.body || ""} onChange={(e) => set("body", e.target.value)} rows={16} className="font-mono text-xs" />}
      </Field>
      <Result result={result} />
    </Modal>
  );
}

export function RunModal({ script, devices, tenants, onClose }) {
  const [q, setQ] = useState("");
  const [tenant, setTenant] = useState("all");
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const eligible = useMemo(() => devices
    .filter((d) => script.platform === "system" || String(d.platform).toLowerCase() === script.platform)
    .filter((d) => tenant === "all" || String(d.tenantId) === tenant)
    .filter((d) => !q || String(d.deviceName).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.online - a.online) || String(a.deviceName).localeCompare(String(b.deviceName))), [devices, script, tenant, q]);
  const run = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await runBulkAction([...selected], "run-script", { scriptId: script.id });
      const list = Array.isArray(r) ? r : r?.items || r?.results || [];
      const bad = list.filter((x) => x.ok === false || x.error);
      setResult({ ok: !bad.length, text: `Sent to ${list.length - bad.length || selected.size} device(s)${bad.length ? `; ${bad.length} failed (${bad.slice(0, 3).map((b) => b.error?.detail || b.error?.code || b.error || b.code).join("; ")})` : ""}. Results arrive as job events under Alerts and on each device.` });
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };
  return (
    <Modal wide title={`Run “${script.name}”`} onClose={onClose}
      footer={<><Button variant="outline" size="sm" onClick={onClose}>Close</Button><Button size="sm" disabled={!selected.size || busy} onClick={run}><Play className="h-3.5 w-3.5 mr-1" /> {busy ? "Sending…" : `Run on ${selected.size}`}</Button></>}>
      <div className="flex gap-2">
        <SearchBox value={q} onChange={setQ} className="flex-1" />
        <Select value={tenant} onChange={setTenant} options={[["all", "All tenants"], ...tenants.map((t) => [String(t.id), tenantName(t)])]} />
      </div>
      <Table rows={eligible} selectable selected={selected} onSelect={setSelected} empty={`No ${platformLabel(script.platform)} devices.`} columns={[
        { key: "n", label: "Device", render: (d) => <span className="flex items-center gap-2"><OnlineDot online={d.online} />{d.deviceName}</span> },
        { key: "t", label: "Tenant", render: (d) => d.tenantName },
        { key: "o", label: "OS", render: (d) => <span className="text-xs">{d.operatingSystem}</span> },
      ]} />
      <p className="text-xs text-muted-foreground">Only online devices can take a script now; offline ones report an error.</p>
      <Result result={result} />
    </Modal>
  );
}

export default function RMMScripts({ devices, tenants }) {
  const list = useLoad(() => nlAll("/v1/scripts"), []);
  const [q, setQ] = useState("");
  const [plat, setPlat] = useState("all");
  const [edit, setEdit] = useState(null);
  const [run, setRun] = useState(null);
  const [result, setResult] = useState(null);
  const rows = (list.data || [])
    .filter((s) => plat === "all" || s.platform === plat)
    .filter((s) => !q || [s.name, s.description, s.label].some((v) => String(v || "").toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")) || a.name.localeCompare(b.name));
  const del = async (s) => {
    setResult(null);
    try { await nlDelete(`/v1/scripts/${s.id}`); list.reload(); } catch (e) { setResult({ ok: false, text: e.message }); }
  };
  return (
    <div>
      <PageHeader title="Scripts" subtitle="NetLock's script library. Run a script on devices now, or schedule it as a job.">
        <Button size="sm" onClick={() => setEdit({})}><Plus className="h-3.5 w-3.5 mr-1" /> New script</Button>
      </PageHeader>
      <div className="flex gap-2 mb-3">
        <SearchBox value={q} onChange={setQ} className="w-64" />
        <Select value={plat} onChange={setPlat} options={[["all", "Any OS"], ["windows", "Windows"], ["linux", "Linux"], ["macos", "macOS"]]} />
      </div>
      <Result result={result} />
      <ErrorNote error={list.error} onRetry={list.reload} />
      <div className="bg-card border border-border rounded-xl">
        {list.loading ? <Loading /> : (
          <Table rows={rows} empty="No scripts in NetLock yet. Create one here or in the console." columns={[
            { key: "n", label: "Script", render: (s) => <div><div className="font-medium">{s.name}</div><div className="text-xs text-muted-foreground">{s.description}</div></div> },
            { key: "l", label: "Label", render: (s) => (s.label ? <Pill>{s.label}</Pill> : "—") },
            { key: "p", label: "OS / shell", render: (s) => `${platformLabel(s.platform)} · ${s.shell}` },
            { key: "a", label: "Author", render: (s) => <span className="text-xs">{s.author} · {fmtDate(s.createdAt, false)}</span> },
            { key: "x", label: "", render: (s) => (
              <div className="flex gap-1 justify-end">
                <Button size="sm" variant="outline" onClick={() => setRun(s)}><Play className="h-3.5 w-3.5 mr-1" /> Run</Button>
                <Button size="sm" variant="ghost" onClick={() => setEdit(s)}><Pencil className="h-3.5 w-3.5" /></Button>
                <ConfirmButton variant="ghost" confirmText="Delete?" onConfirm={() => del(s)}><Trash2 className="h-3.5 w-3.5" /></ConfirmButton>
              </div>) },
          ]} />
        )}
      </div>
      {edit && <ScriptModal script={edit.id ? edit : null} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); list.reload(); }} />}
      {run && <RunModal script={run} devices={devices} tenants={tenants} onClose={() => setRun(null)} />}
    </div>
  );
}

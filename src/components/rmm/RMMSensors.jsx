import { useEffect, useState } from "react";
import { Pencil, Trash2, Play, Copy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Table, Loading, ErrorNote, SearchBox, Select, Modal, Field, Result, ConfirmButton, Pill, SevBadge, JsonView, useLoad } from "./rmmUi";
import { nlAll, nlGet, nlPost, nlPatch, nlDelete, waitForAction, actionIdOf, platformLabel } from "@/lib/netlock";

const SEV = ["low", "moderate", "high", "critical"];
const CATEGORY = { 0: "Utilisation", 7: "SNMP", 12: "Server" };
export const categoryName = (c) => CATEGORY[c] ?? `Category ${c}`;

function SensorModal({ sensor, devices, onClose, onSaved }) {
  const [full, setFull] = useState(null);
  const [name, setName] = useState(sensor.name);
  const [description, setDescription] = useState(sensor.description || "");
  const [label, setLabel] = useState(sensor.label || "");
  const [config, setConfig] = useState("");
  const [mode, setMode] = useState(sensor._copy ? "copy" : "edit");
  const [deviceId, setDeviceId] = useState("");
  const [testOut, setTestOut] = useState(null);
  const [testing, setTesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const server = sensor.category === 12;

  useEffect(() => {
    nlGet(`/v1/sensors/${sensor.id}`).then((s) => { setFull(s); setConfig(JSON.stringify(s.configuration ?? {}, null, 2)); })
      .catch((e) => setResult({ ok: false, text: e.message }));
  }, [sensor.id]);
  useEffect(() => { if (mode === "copy") setName(`${sensor.name} (copy)`); }, [mode, sensor.name]);

  const save = async () => {
    setBusy(true); setResult(null);
    let configuration;
    try { configuration = JSON.parse(config || "{}"); } catch { setResult({ ok: false, text: "The configuration isn't valid JSON." }); setBusy(false); return; }
    try {
      if (mode === "copy") await nlPost("/v1/sensors", { name, description, label: label || null, platform: full?.platform || sensor.platform, configuration });
      else await nlPatch(`/v1/sensors/${sensor.id}`, { name, description, label: label || null, ...(config !== JSON.stringify(full?.configuration ?? {}, null, 2) ? { configuration } : {}) });
      onSaved();
    } catch (e) { setResult({ ok: false, text: e.message }); setBusy(false); }
  };
  const test = async () => {
    setTesting(true); setTestOut(null);
    try {
      const r = await nlPost(`/v1/sensors/${sensor.id}/test`, { deviceId: Number(deviceId) });
      const a = await waitForAction(actionIdOf(r), { timeoutMs: 60000 });
      setTestOut(a ? (a.result ?? a.output ?? a) : "No answer within a minute.");
    } catch (e) { setTestOut(e.message); }
    setTesting(false);
  };
  const eligible = devices.filter((d) => d.online && String(d.platform).toLowerCase() === String(sensor.platform).toLowerCase());

  return (
    <Modal wide title={mode === "copy" ? `Copy of ${sensor.name}` : sensor.name} onClose={onClose}
      footer={server ? <Button size="sm" variant="outline" onClick={onClose}>Close</Button> : <>
        <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
        <Button size="sm" disabled={busy || !name.trim() || !full} onClick={save}>{busy ? "Saving…" : mode === "copy" ? "Create copy" : "Save"}</Button>
      </>}>
      {server && <p className="text-sm text-muted-foreground">Server sensors are managed in the NetLock web console.</p>}
      {!server && (
        <div className="flex gap-2">
          <Button size="sm" variant={mode === "edit" ? "default" : "outline"} onClick={() => setMode("edit")}>Edit this sensor</Button>
          <Button size="sm" variant={mode === "copy" ? "default" : "outline"} onClick={() => setMode("copy")}><Copy className="h-3.5 w-3.5 mr-1" /> Save as a copy</Button>
        </div>
      )}
      <div className="grid md:grid-cols-3 gap-3">
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} disabled={server} /></Field>
        <Field label="Label"><Input value={label} onChange={(e) => setLabel(e.target.value)} disabled={server} /></Field>
        <Field label="OS"><Input value={platformLabel(sensor.platform)} disabled /></Field>
      </div>
      <Field label="Description"><Input value={description} onChange={(e) => setDescription(e.target.value)} disabled={server} /></Field>
      <Field label="Configuration" hint="NetLock's sensor document. Change thresholds or intervals with care: every device running this sensor picks the change up.">
        {!full ? <Loading /> : server ? <JsonView value={full.serverSensor || full.configuration} /> :
          <Textarea value={config} onChange={(e) => setConfig(e.target.value)} rows={14} className="font-mono text-xs" />}
      </Field>
      {!server && (
        <div className="border border-border rounded-lg p-3 space-y-2">
          <div className="text-xs font-medium text-muted-foreground">Test on a device now</div>
          <div className="flex gap-2">
            <Select className="flex-1" value={deviceId} onChange={setDeviceId} options={[["", eligible.length ? "Choose an online device…" : `No online ${platformLabel(sensor.platform)} devices`], ...eligible.map((d) => [d.id, `${d.deviceName} (${d.tenantName})`])]} />
            <Button size="sm" variant="outline" disabled={!deviceId || testing} onClick={test}>{testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 mr-1" />} Test</Button>
          </div>
          {testOut != null && <JsonView value={testOut} />}
        </div>
      )}
      <Result result={result} />
    </Modal>
  );
}

export default function RMMSensors({ devices }) {
  const list = useLoad(() => nlAll("/v1/sensors"), []);
  const autos = useLoad(() => nlAll("/v1/automations"), []);
  const [q, setQ] = useState("");
  const [plat, setPlat] = useState("all");
  const [cat, setCat] = useState("all");
  const [open, setOpen] = useState(null);
  const [result, setResult] = useState(null);
  const rows = (list.data || [])
    .filter((s) => plat === "all" || String(s.platform) === plat)
    .filter((s) => cat === "all" || String(s.category) === cat)
    .filter((s) => !q || [s.name, s.description, s.label].some((v) => String(v || "").toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => a.name.localeCompare(b.name));
  const cats = [...new Set((list.data || []).map((s) => s.category))].sort((a, b) => a - b);
  const usedBy = (id) => (autos.data || []).filter((a) => (a.sensorIds || []).includes(id));
  const del = async (s) => {
    setResult(null);
    try { await nlDelete(`/v1/sensors/${s.id}`); list.reload(); } catch (e) { setResult({ ok: false, text: e.message }); }
  };
  return (
    <div>
      <PageHeader title="Sensors" subtitle="Checks devices run (disk space, services, SNMP, event log…). What they find appears under Alerts." />
      <div className="flex flex-wrap gap-2 mb-3">
        <SearchBox value={q} onChange={setQ} className="w-64" />
        <Select value={plat} onChange={setPlat} options={[["all", "Any OS"], ["windows", "Windows"], ["linux", "Linux"], ["macos", "macOS"]]} />
        <Select value={cat} onChange={setCat} options={[["all", "Any kind"], ...cats.map((c) => [String(c), categoryName(c)])]} />
      </div>
      <p className="text-xs text-muted-foreground mb-3">New sensors are designed in the NetLock console's sensor editor; here you can tune, copy, test and delete them. Sensors reach devices through their policy or an automation.</p>
      <Result result={result} />
      <ErrorNote error={list.error} onRetry={list.reload} />
      <div className="bg-card border border-border rounded-xl">
        {list.loading ? <Loading /> : (
          <Table rows={rows} onRowClick={setOpen} empty="No sensors." columns={[
            { key: "n", label: "Sensor", render: (s) => <div><div className="font-medium">{s.name}</div><div className="text-xs text-muted-foreground line-clamp-1">{s.description}</div></div> },
            { key: "k", label: "Kind", render: (s) => <span className="text-xs">{categoryName(s.category)}</span> },
            { key: "p", label: "OS", render: (s) => (s.category === 12 ? "Server" : platformLabel(s.platform)) },
            { key: "v", label: "Raises", render: (s) => <SevBadge severity={SEV[s.severity] || s.severity} /> },
            { key: "u", label: "Automations", render: (s) => usedBy(s.id).map((a) => <Pill key={a.id}>{a.name}</Pill>) },
            { key: "x", label: "", render: (s) => (
              <div className="flex gap-1 justify-end" onClick={(e) => e.stopPropagation()}>
                <Button size="sm" variant="ghost" onClick={() => setOpen(s)}><Pencil className="h-3.5 w-3.5" /></Button>
                {s.category !== 12 && <ConfirmButton variant="ghost" confirmText="Delete?" onConfirm={() => del(s)}><Trash2 className="h-3.5 w-3.5" /></ConfirmButton>}
              </div>) },
          ]} />
        )}
      </div>
      {open && <SensorModal sensor={open} devices={devices} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); list.reload(); }} />}
    </div>
  );
}

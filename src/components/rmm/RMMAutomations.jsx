import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PageHeader, Table, Loading, ErrorNote, Modal, Field, Result, ConfirmButton, Pill, Select, SearchBox, useLoad } from "./rmmUi";
import { ConditionsEditor, describeConditions, cleanConditions, conditionsValid } from "./rmmConditions";
import { nlAll, nlPost, nlPatch, nlDelete, platformLabel } from "@/lib/netlock";

function Picks({ items, value, onChange, label }) {
  const [q, setQ] = useState("");
  const set = new Set(value || []);
  const shown = items.filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="border border-border rounded-lg">
      <div className="flex items-center gap-2 px-2 py-1.5 border-b border-border">
        <span className="text-xs font-medium text-muted-foreground flex-1">{label} ({set.size})</span>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter" className="h-7 w-40 text-xs" />
      </div>
      <div className="max-h-48 overflow-y-auto p-1">
        {!shown.length && <p className="text-xs text-muted-foreground p-2">None.</p>}
        {shown.map((x) => (
          <label key={x.id} className="flex items-center gap-2 text-xs px-2 py-1 hover:bg-muted/50 rounded cursor-pointer">
            <input type="checkbox" checked={set.has(x.id)} onChange={(e) => { const n = new Set(set); e.target.checked ? n.add(x.id) : n.delete(x.id); onChange([...n]); }} />
            <span className="flex-1">{x.name}</span><span className="text-muted-foreground">{platformLabel(x.platform)}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function AutomationModal({ rule, policies, sensors, jobs, tenants, locations, groups, devices, onClose, onSaved }) {
  const [f, setF] = useState({ name: "", description: "", enabled: true, priority: 500, policyName: "", sensorIds: [], jobIds: [], conditions: [], ...rule });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true); setResult(null);
    const body = {
      name: f.name.trim(), description: f.description || "", enabled: !!f.enabled, priority: Number(f.priority) || 500,
      policyName: f.policyName || null, sensorIds: f.sensorIds || [], jobIds: f.jobIds || [], conditions: cleanConditions(f.conditions),
    };
    try {
      if (rule?.id) await nlPatch(`/v1/automations/${rule.id}`, body); else await nlPost("/v1/automations", body);
      onSaved();
    } catch (e) { setResult({ ok: false, text: e.message }); setBusy(false); }
  };
  return (
    <Modal wide title={rule?.id ? `Edit ${rule.name}` : "New automation"} onClose={onClose}
      footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" disabled={busy || !f.name.trim() || !conditionsValid(f.conditions)} onClick={save}>{busy ? "Saving…" : "Save"}</Button></>}>
      <div className="grid md:grid-cols-4 gap-3">
        <div className="md:col-span-2"><Field label="Name"><Input value={f.name} onChange={(e) => set("name", e.target.value)} /></Field></div>
        <Field label="Priority" hint="Lowest wins the policy"><Input type="number" value={f.priority} onChange={(e) => set("priority", e.target.value)} /></Field>
        <Field label="Enabled"><div className="pt-1.5"><Switch checked={!!f.enabled} onCheckedChange={(v) => set("enabled", v)} /></div></Field>
      </div>
      <Field label="Description"><Input value={f.description || ""} onChange={(e) => set("description", e.target.value)} /></Field>
      <Field label="Policy" hint="Among the matching rules, the one with the lowest priority that names a policy decides a device's policy.">
        <Select className="w-full" value={f.policyName || ""} onChange={(v) => set("policyName", v)} options={[["", "No policy (only adds sensors and jobs)"], ...policies.map((p) => [p.name, p.name])]} />
      </Field>
      <Field label="Applies to devices where…">
        <ConditionsEditor value={f.conditions} onChange={(v) => set("conditions", v)} tenants={tenants} locations={locations} groups={groups} devices={devices} />
      </Field>
      <div className="grid md:grid-cols-2 gap-3">
        <Picks label="Extra sensors" items={sensors.filter((s) => s.category !== 12)} value={f.sensorIds} onChange={(v) => set("sensorIds", v)} />
        <Picks label="Jobs" items={jobs} value={f.jobIds} onChange={(v) => set("jobIds", v)} />
      </div>
      <Result result={result} />
    </Modal>
  );
}

export default function RMMAutomations({ devices, tenants, locations, groups }) {
  const autos = useLoad(() => nlAll("/v1/automations"), []);
  const extras = useLoad(() => Promise.all([nlAll("/v1/policies"), nlAll("/v1/sensors"), nlAll("/v1/jobs")]).then(([p, s, j]) => ({ policies: p, sensors: s, jobs: j })), []);
  const [edit, setEdit] = useState(null);
  const [q, setQ] = useState("");
  const [result, setResult] = useState(null);
  const ctx = { tenants, locations, groups, devices };
  const matching = (a) => devices.filter((d) => (d.automationState?.matchedAutomationIds || []).includes(a.id)).length;
  const rows = (autos.data || []).filter((a) => !q || [a.name, a.policyName, a.description].some((v) => String(v || "").toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => a.priority - b.priority);
  const toggle = async (a) => {
    try { await nlPatch(`/v1/automations/${a.id}`, { enabled: !a.enabled }); autos.reload(); } catch (e) { setResult({ ok: false, text: e.message }); }
  };
  const del = async (a) => {
    try { await nlDelete(`/v1/automations/${a.id}`); autos.reload(); } catch (e) { setResult({ ok: false, text: e.message }); }
  };
  return (
    <div>
      <PageHeader title="Automations" subtitle="Rules that decide which policy, sensors and jobs each device gets.">
        <Button size="sm" disabled={!extras.data} onClick={() => setEdit({})}><Plus className="h-3.5 w-3.5 mr-1" /> New automation</Button>
      </PageHeader>
      <SearchBox value={q} onChange={setQ} className="w-64 mb-3" />
      <Result result={result} />
      <ErrorNote error={autos.error || extras.error} onRetry={() => { autos.reload(); extras.reload(); }} />
      <div className="bg-card border border-border rounded-xl">
        {autos.loading ? <Loading /> : (
          <Table rows={rows} empty="No automations yet." columns={[
            { key: "on", label: "On", render: (a) => <Switch checked={!!a.enabled} onCheckedChange={() => toggle(a)} /> },
            { key: "p", label: "Priority", render: (a) => a.priority },
            { key: "n", label: "Automation", render: (a) => <div><div className="font-medium">{a.name}</div><div className="text-xs text-muted-foreground">{describeConditions(a.conditions, ctx)}</div></div> },
            { key: "pol", label: "Policy", render: (a) => (a.policyName ? <Pill tone="info">{a.policyName}</Pill> : "—") },
            { key: "sj", label: "Sensors / jobs", render: (a) => `${(a.sensorIds || []).length} / ${(a.jobIds || []).length}` },
            { key: "m", label: "Devices", render: (a) => matching(a) },
            { key: "x", label: "", render: (a) => (
              <div className="flex gap-1 justify-end">
                <Button size="sm" variant="ghost" disabled={!extras.data} onClick={() => setEdit(a)}><Pencil className="h-3.5 w-3.5" /></Button>
                <ConfirmButton variant="ghost" confirmText="Delete?" onConfirm={() => del(a)}><Trash2 className="h-3.5 w-3.5" /></ConfirmButton>
              </div>) },
          ]} />
        )}
      </div>
      {edit && extras.data && (
        <AutomationModal rule={edit.id ? edit : null} {...extras.data} {...ctx} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); autos.reload(); }} />
      )}
    </div>
  );
}

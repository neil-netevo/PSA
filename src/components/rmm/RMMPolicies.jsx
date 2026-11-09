import { useState } from "react";
import { Plus, Pencil, Trash2, Link2, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, Table, Loading, ErrorNote, Modal, Field, Result, ConfirmButton, Pill, Panel, JsonView, Empty, useLoad } from "./rmmUi";
import { ConditionsEditor, describeConditions, cleanConditions, conditionsValid } from "./rmmConditions";
import { nlAll, nlGet, nlPost, nlPatch, nlDelete, platformLabel, fmtDate } from "@/lib/netlock";

function sectionSummary(settings) {
  if (!settings || typeof settings !== "object") return [];
  return Object.entries(settings).map(([k, v]) => {
    const enabled = v && typeof v === "object" ? (v.enabled ?? v.Enabled ?? null) : null;
    return { key: k, enabled };
  });
}

function AssignModal({ policy, tenants, locations, groups, devices, onClose, onSaved }) {
  const [name, setName] = useState(`${policy.name} – assignment`);
  const [conditions, setConditions] = useState([{ type: "tenant", negate: false }]);
  const [priority, setPriority] = useState(500);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const save = async () => {
    setBusy(true); setResult(null);
    try {
      await nlPost(`/v1/policies/${policy.id}/assign`, { name, conditions: cleanConditions(conditions), enabled: true, priority: Number(priority) || 500 });
      onSaved();
    } catch (e) { setResult({ ok: false, text: e.message }); setBusy(false); }
  };
  return (
    <Modal wide title={`Assign “${policy.name}”`} onClose={onClose}
      footer={<><Button variant="outline" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" disabled={busy || !name.trim() || !conditionsValid(conditions) || !conditions.length} onClick={save}>{busy ? "Saving…" : "Assign"}</Button></>}>
      <p className="text-xs text-muted-foreground">Creates an automation rule that gives this policy to every device matching all the conditions. Lower priority wins when several rules match.</p>
      <div className="grid md:grid-cols-3 gap-3">
        <div className="md:col-span-2"><Field label="Rule name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field></div>
        <Field label="Priority"><Input type="number" value={priority} onChange={(e) => setPriority(e.target.value)} /></Field>
      </div>
      <ConditionsEditor value={conditions} onChange={setConditions} tenants={tenants} locations={locations} groups={groups} devices={devices} />
      <Result result={result} />
    </Modal>
  );
}

function PolicyPanel({ policy, autos, devices, ctx, consoleUrl, onAssign, onChanged }) {
  const full = useLoad(() => nlGet(`/v1/policies/${policy.id}`), [policy.id]);
  const windows = useLoad(() => nlAll("/v1/maintenance-windows").then((w) => w.filter((x) => x.policyId === policy.id)), [policy.id]);
  const [name, setName] = useState(policy.name);
  const [description, setDescription] = useState(policy.description || "");
  const [result, setResult] = useState(null);
  const [raw, setRaw] = useState(false);
  const rules = autos.filter((a) => a.policyName === policy.name);
  const using = devices.filter((d) => d.automationState?.policyName === policy.name);
  const save = async () => {
    setResult(null);
    try { await nlPatch(`/v1/policies/${policy.id}`, { name, description }); setResult({ ok: true, text: "Saved." }); onChanged(); }
    catch (e) { setResult({ ok: false, text: e.message }); }
  };
  return (
    <div className="space-y-4">
      <Panel title="Details" actions={<Button size="sm" variant="outline" onClick={() => window.open(consoleUrl, "_blank")}><ExternalLink className="h-3.5 w-3.5 mr-1" /> Edit settings in console</Button>}>
        <div className="grid md:grid-cols-[1fr_2fr_auto] gap-2 items-end">
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Description"><Input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <Button size="sm" onClick={save} disabled={name === policy.name && description === (policy.description || "")}>Save</Button>
        </div>
        <div className="text-xs text-muted-foreground mt-2">By {policy.author} · created {fmtDate(policy.createdAt, false)}</div>
        <div className="mt-2"><Result result={result} /></div>
      </Panel>
      <Panel title="Settings sections" actions={<button className="text-xs text-blue-600" onClick={() => setRaw((r) => !r)}>{raw ? "Summary" : "Show raw"}</button>}>
        <ErrorNote error={full.error} />
        {full.loading ? <Loading /> : raw ? <JsonView value={full.data?.settings} /> : (
          <div className="flex flex-wrap gap-1.5">
            {sectionSummary(full.data?.settings).map((s) => <Pill key={s.key} tone={s.enabled === true ? "good" : s.enabled === false ? "muted" : "info"}>{s.key.replace(/_/g, " ")}{s.enabled === true ? " · on" : s.enabled === false ? " · off" : ""}</Pill>)}
          </div>
        )}
      </Panel>
      <Panel title="Patch maintenance windows" bodyClass="p-0">
        {windows.loading ? <Loading /> : !windows.data?.length ? <Empty>None.</Empty> : (
          <Table rows={windows.data} rowKey={(w) => w.platform} columns={[
            { key: "p", label: "OS", render: (w) => platformLabel(w.platform) }, { key: "m", label: "Patching", render: (w) => w.mode },
            { key: "t", label: "Window", render: (w) => `${w.start}–${w.end}` }, { key: "d", label: "Days", render: (w) => (w.allowedDays || []).map((d) => d.slice(0, 3)).join(", ") },
          ]} />
        )}
      </Panel>
      <Panel title={`Assigned by (${rules.length})`} actions={<Button size="sm" onClick={onAssign}><Link2 className="h-3.5 w-3.5 mr-1" /> Assign</Button>} bodyClass="p-0">
        <Table rows={rules} empty="No automation gives out this policy yet." columns={[
          { key: "n", label: "Rule", render: (a) => <div><div>{a.name}{!a.enabled && <span className="text-xs text-muted-foreground"> (off)</span>}</div><div className="text-xs text-muted-foreground">{describeConditions(a.conditions, ctx)}</div></div> },
          { key: "p", label: "Priority", render: (a) => a.priority },
        ]} />
      </Panel>
      <Panel title={`Devices on this policy (${using.length})`} bodyClass="p-0">
        <Table rows={using} empty="No devices." columns={[
          { key: "n", label: "Device", render: (d) => d.deviceName }, { key: "t", label: "Tenant", render: (d) => d.tenantName },
          { key: "s", label: "Via", render: (d) => d.automationState?.policySource },
        ]} />
      </Panel>
    </div>
  );
}

export default function RMMPolicies({ devices, tenants, locations, groups, consoleUrl }) {
  const policies = useLoad(() => nlAll("/v1/policies"), []);
  const autos = useLoad(() => nlAll("/v1/automations"), []);
  const [selected, setSelected] = useState(null);
  const [creating, setCreating] = useState(false);
  const [assign, setAssign] = useState(null);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [result, setResult] = useState(null);
  const ctx = { tenants, locations, groups, devices };
  const count = (p) => devices.filter((d) => d.automationState?.policyName === p.name).length;
  const create = async () => {
    setResult(null);
    try {
      const p = await nlPost("/v1/policies", { name: newName.trim(), description: newDesc });
      setCreating(false); setNewName(""); setNewDesc(""); await policies.reload();
      setResult({ ok: true, text: `Policy “${p?.name || newName}” created with the console's default settings. Assign it to devices, then tune its settings in the console.` });
    } catch (e) { setResult({ ok: false, text: e.message }); }
  };
  const del = async (p) => {
    setResult(null);
    try { await nlDelete(`/v1/policies/${p.id}`); if (selected?.id === p.id) setSelected(null); policies.reload(); }
    catch (e) { setResult({ ok: false, text: e.message }); }
  };
  const current = selected && (policies.data || []).find((p) => p.id === selected.id);
  return (
    <div>
      <PageHeader title="Policies" subtitle="What a device does: antivirus, patching, sensors, remote access. Automations decide who gets which policy.">
        <Button size="sm" onClick={() => setCreating(true)}><Plus className="h-3.5 w-3.5 mr-1" /> New policy</Button>
      </PageHeader>
      <Result result={result} />
      <ErrorNote error={policies.error} onRetry={policies.reload} />
      <div className="grid lg:grid-cols-[340px_1fr] gap-4 mt-2">
        <div className="bg-card border border-border rounded-xl divide-y divide-border self-start">
          {policies.loading ? <Loading /> : !(policies.data || []).length ? <Empty>No policies.</Empty> : policies.data.map((p) => (
            <div key={p.id} onClick={() => setSelected(p)}
              className={`px-3 py-2 cursor-pointer flex items-center gap-2 ${current?.id === p.id ? "bg-blue-500/10" : "hover:bg-muted/50"}`}>
              <div className="flex-1 min-w-0"><div className="text-sm font-medium truncate">{p.name}</div><div className="text-xs text-muted-foreground truncate">{p.description}</div></div>
              <Pill>{count(p)} devices</Pill>
              <span onClick={(e) => e.stopPropagation()}><ConfirmButton variant="ghost" confirmText="Delete?" onConfirm={() => del(p)}><Trash2 className="h-3.5 w-3.5" /></ConfirmButton></span>
            </div>
          ))}
        </div>
        <div>
          {current ? (
            <PolicyPanel key={current.id} policy={current} autos={autos.data || []} devices={devices} ctx={ctx} consoleUrl={consoleUrl}
              onAssign={() => setAssign(current)} onChanged={() => { policies.reload(); autos.reload(); }} />
          ) : <div className="text-sm text-muted-foreground border border-dashed border-border rounded-xl p-10 text-center"><Pencil className="h-5 w-5 mx-auto mb-2 opacity-50" />Choose a policy to see its settings, assignments and devices.</div>}
        </div>
      </div>
      {creating && (
        <Modal title="New policy" onClose={() => setCreating(false)}
          footer={<><Button variant="outline" size="sm" onClick={() => setCreating(false)}>Cancel</Button><Button size="sm" disabled={!newName.trim()} onClick={create}>Create</Button></>}>
          <Field label="Name"><Input value={newName} onChange={(e) => setNewName(e.target.value)} /></Field>
          <Field label="Description"><Input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} /></Field>
        </Modal>
      )}
      {assign && <AssignModal policy={assign} {...ctx} onClose={() => setAssign(null)} onSaved={() => { setAssign(null); autos.reload(); setResult({ ok: true, text: "Assigned. Devices pick the policy up at their next check-in." }); }} />}
    </div>
  );
}

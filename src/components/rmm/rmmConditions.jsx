// Condition builder for NetLock automation rules (also used by "assign policy").
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "./rmmUi";
import { tenantName } from "@/lib/netlock";

export const CONDITION_TYPES = [
  ["tenant", "Tenant is"], ["location", "Location is"], ["group", "Group is"], ["device", "Device is"],
  ["platform", "Operating system is"], ["domain", "Domain is"], ["internal_ip", "Internal IP matches"],
  ["device_attribute", "Device field…"],
];
const FIELDS = ["device_name", "operating_system", "label", "serial_number", "device_class", "architecture", "manufacturer", "model", "cpu", "agent_version", "last_active_user", "timezone", "antivirus_solution"];
const OPS = [["eq", "equals"], ["contains", "contains"], ["starts_with", "starts with"], ["wildcard", "matches (* ?)"], ["regex", "regex"]];
const PLATFORMS = ["Windows", "Linux", "MacOS", "Android", "iOS"];

export function newCondition(type = "tenant") {
  return { type, negate: false };
}

/** One-line description of a rule's conditions. */
export function describeConditions(conds, { tenants = [], locations = [], groups = [], devices = [] } = {}) {
  if (!conds?.length) return "Every device";
  return conds.map((c) => {
    const not = c.negate ? "not " : "";
    switch (c.type) {
      case "tenant": return `${not}tenant ${c.name || tenantName(tenants.find((t) => t.id === c.tenantId) || { id: c.tenantId })}`;
      case "location": {
        const ids = c.locationIds || (c.locationId != null ? [c.locationId] : []);
        return `${not}location ${ids.map((id) => locations.find((l) => l.id === id)?.name || id).join(" / ") || c.name || ""}`;
      }
      case "group": {
        const ids = c.groupIds || (c.groupId != null ? [c.groupId] : []);
        return `${not}group ${ids.map((id) => groups.find((g) => g.id === id)?.name || id).join(" / ") || c.name || ""}`;
      }
      case "device": return `${not}device ${devices.find((d) => d.id === c.deviceId)?.deviceName || c.name || c.deviceId}`;
      case "platform": return `${not}OS ${(c.values || []).join(" / ")}`;
      case "domain": return `${not}domain ${c.value}`;
      case "internal_ip": return `${not}IP ${c.value}`;
      case "device_attribute": return `${not}${c.field} ${c.op} “${c.value}”`;
      default: return `${not}${c.type}${c.name ? ` ${c.name}` : ""}`;
    }
  }).join(" AND ");
}

/** Strips display-only fields NetLock adds on read (name) before sending a condition back. */
export function cleanConditions(conds) {
  return (conds || []).map((c) => {
    const o = { type: c.type, negate: !!c.negate };
    if (c.type === "tenant") o.tenantId = Number(c.tenantId);
    else if (c.type === "location") o.locationIds = (c.locationIds || (c.locationId != null ? [c.locationId] : [])).map(Number);
    else if (c.type === "group") o.groupIds = (c.groupIds || (c.groupId != null ? [c.groupId] : [])).map(Number);
    else if (c.type === "device") o.deviceId = Number(c.deviceId);
    else if (c.type === "platform") o.values = c.values || [];
    else if (c.type === "domain" || c.type === "internal_ip") o.value = c.value || "";
    else if (c.type === "device_attribute") { o.field = c.field || "device_name"; o.op = c.op || "contains"; o.value = c.value || ""; }
    else return c; // inventory / custom field conditions made in the console: keep as they are
    return o;
  });
}

export function conditionsValid(conds) {
  return (conds || []).every((c) => {
    if (c.type === "tenant") return c.tenantId != null && c.tenantId !== "";
    if (c.type === "location") return (c.locationIds || (c.locationId != null ? [c.locationId] : [])).length > 0;
    if (c.type === "group") return (c.groupIds || (c.groupId != null ? [c.groupId] : [])).length > 0;
    if (c.type === "device") return c.deviceId != null && c.deviceId !== "";
    if (c.type === "platform") return (c.values || []).length > 0;
    if (["domain", "internal_ip", "device_attribute"].includes(c.type)) return !!String(c.value || "").trim();
    return true;
  });
}

function MultiPick({ options, value, onChange }) {
  const set = new Set((value || []).map(String));
  return (
    <div className="flex flex-wrap gap-1">
      {options.map(([id, label]) => (
        <button key={id} type="button" onClick={() => { const n = new Set(set); n.has(String(id)) ? n.delete(String(id)) : n.add(String(id)); onChange([...n].map((x) => (Number.isNaN(Number(x)) ? x : Number(x)))); }}
          className={`text-xs px-2 py-0.5 rounded border ${set.has(String(id)) ? "bg-blue-600 text-white border-blue-600" : "border-border text-muted-foreground"}`}>{label}</button>
      ))}
    </div>
  );
}

export function ConditionsEditor({ value, onChange, tenants, locations, groups, devices }) {
  const conds = value || [];
  const update = (i, patch) => onChange(conds.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const remove = (i) => onChange(conds.filter((_, j) => j !== i));
  const tenantOpts = tenants.filter((t) => !t.pendingDeletion).map((t) => [t.id, tenantName(t)]);
  const locLabel = (l) => `${tenantName(tenants.find((t) => t.id === l.tenantId) || { id: l.tenantId })} — ${l.name}`;
  return (
    <div className="space-y-2">
      {!conds.length && <p className="text-xs text-muted-foreground">No conditions: the rule applies to every device.</p>}
      {conds.map((c, i) => (
        <div key={i} className="flex flex-wrap items-start gap-2 border border-border rounded-lg p-2">
          <Select value={c.negate ? "not" : "is"} onChange={(v) => update(i, { negate: v === "not" })} options={[["is", "Must"], ["not", "Must not"]]} />
          <Select value={c.type} onChange={(v) => onChange(conds.map((x, j) => (j === i ? newCondition(v) : x)))}
            options={CONDITION_TYPES.some(([t]) => t === c.type) ? CONDITION_TYPES : [[c.type, c.type], ...CONDITION_TYPES]} />
          <div className="flex-1 min-w-[220px]">
            {c.type === "tenant" && <Select className="w-full" value={c.tenantId ?? ""} onChange={(v) => update(i, { tenantId: Number(v) })} options={[["", "Choose…"], ...tenantOpts]} />}
            {c.type === "location" && <MultiPick value={c.locationIds || (c.locationId != null ? [c.locationId] : [])} onChange={(v) => update(i, { locationIds: v, locationId: undefined })} options={locations.map((l) => [l.id, locLabel(l)])} />}
            {c.type === "group" && <MultiPick value={c.groupIds || (c.groupId != null ? [c.groupId] : [])} onChange={(v) => update(i, { groupIds: v, groupId: undefined })} options={groups.map((g) => [g.id, `${locations.find((l) => l.id === g.locationId)?.name || ""} / ${g.name}`])} />}
            {c.type === "device" && <Select className="w-full" value={c.deviceId ?? ""} onChange={(v) => update(i, { deviceId: Number(v) })} options={[["", "Choose…"], ...devices.map((d) => [d.id, `${d.deviceName} (${d.tenantName})`])]} />}
            {c.type === "platform" && <MultiPick value={c.values || []} onChange={(v) => update(i, { values: v })} options={PLATFORMS.map((p) => [p, p])} />}
            {(c.type === "domain" || c.type === "internal_ip") && <Input className="h-9" value={c.value || ""} onChange={(e) => update(i, { value: e.target.value })} placeholder={c.type === "domain" ? "WORKGROUP" : "192.168.1.*"} />}
            {c.type === "device_attribute" && (
              <div className="flex gap-2">
                <Select value={c.field || "device_name"} onChange={(v) => update(i, { field: v })} options={FIELDS} />
                <Select value={c.op || "contains"} onChange={(v) => update(i, { op: v })} options={OPS} />
                <Input className="h-9" value={c.value || ""} onChange={(e) => update(i, { value: e.target.value })} />
              </div>
            )}
            {!CONDITION_TYPES.some(([t]) => t === c.type) && <span className="text-xs text-muted-foreground">Set in the NetLock console: kept as it is.</span>}
          </div>
          <button type="button" onClick={() => remove(i)} className="text-muted-foreground hover:text-red-600 mt-2"><X className="h-4 w-4" /></button>
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" onClick={() => onChange([...conds, newCondition("tenant")])}><Plus className="h-3.5 w-3.5 mr-1" /> Add condition</Button>
    </div>
  );
}

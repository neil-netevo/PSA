import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import LegacyToolsPicker from "@/components/clients/LegacyToolsPicker";
import { Loader2, CheckCircle2, AlertTriangle } from "lucide-react";

const errMsg = (e) => e?.response?.data?.error || e?.message || String(e);
const SEVERITY = ["Low", "Medium", "High", "Critical"];

/** Sensors and scheduled jobs a managed plan adds in NetLock once the contract is agreed. */
function MonitoringPack({ plan, set }) {
  const [cat, setCat] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = () => base44.functions.invoke("managedServices", { action: "monitoring_catalogue" })
    .then(r => setCat(r.data || { sensors: [], jobs: [] })).catch(e => { setErr(errMsg(e)); setCat({ sensors: [], jobs: [] }); });
  useEffect(() => { load(); }, []);
  const sel = (plan.monitoring_sensor_ids || []).map(Number);
  const jobs = (plan.monitoring_job_ids || []).map(Number);
  const toggle = (key, list, id, on) => set({ [key]: on ? [...new Set([...list, id])] : list.filter(x => x !== id) });
  const label = cat?.starter_label || "Netevo";
  const starter = (cat?.sensors || []).filter(s => s.label === label);
  const others = (cat?.sensors || []).filter(s => s.label !== label);
  const addStarter = async () => {
    setBusy(true); setErr("");
    try {
      const r = await base44.functions.invoke("managedServices", { action: "starter_sensors" });
      if (r.data?.error) throw new Error(r.data.error);
      await load();
      set({ monitoring_sensor_ids: [...new Set([...sel, ...(r.data.ids || [])])] });
    } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  };
  const Row = ({ s, list, k }) => (
    <label className="flex items-start gap-2 text-sm cursor-pointer">
      <input type="checkbox" className="mt-0.5 h-4 w-4" checked={list.includes(s.id)} onChange={e => toggle(k, list, s.id, e.target.checked)} />
      <span>{s.name}
        <span className="block text-[11px] text-muted-foreground">{[s.description, s.severity != null && SEVERITY[s.severity] ? `${SEVERITY[s.severity]} alert` : "", s.platform].filter(Boolean).join(" · ")}</span>
      </span>
    </label>
  );
  return (
    <div className="space-y-2 border-t border-border pt-4">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Monitoring pack</p>
      <p className="text-[11px] text-muted-foreground">Added to the client's NetLock tenant on top of the policy once the contract is set to Active (straight away if the plan has no contract). Alerts arrive in RMM Alerts. The SLA starts at the same time.</p>
      {!cat ? <p className="text-xs text-muted-foreground flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading NetLock sensors…</p> : (
        <div className="grid md:grid-cols-2 gap-x-5 gap-y-2">
          <div className="space-y-2">
            <p className="text-xs font-medium text-foreground">{label} starter sensors</p>
            {starter.length ? starter.map(s => <Row key={s.id} s={s} list={sel} k="monitoring_sensor_ids" />) : (
              <div className="text-xs text-muted-foreground space-y-1.5">
                <p>Seven Windows checks: drive space, memory, processor, ThreatDown stopped, unexpected shutdowns, blue screens and disk errors.</p>
                <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy} onClick={addStarter}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Add them to NetLock"}</Button>
              </div>
            )}
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium text-foreground">Other sensors in NetLock</p>
            {others.length ? others.map(s => <Row key={s.id} s={s} list={sel} k="monitoring_sensor_ids" />) : <p className="text-xs text-muted-foreground">None.</p>}
            <p className="text-xs font-medium text-foreground pt-1">Scheduled scripts (NetLock jobs)</p>
            {cat.jobs.length ? cat.jobs.map(j => <Row key={j.id} s={j} list={jobs} k="monitoring_job_ids" />) : <p className="text-xs text-muted-foreground">No jobs in NetLock yet. Make a script and a job in NetLock and it appears here.</p>}
          </div>
        </div>
      )}
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}

/** The Netevo Essentials NetLock policy: branded tray icon and consent-only remote control. */
function EssentialsPolicyPanel({ onMade }) {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const call = async (apply) => {
    if (apply) setBusy(true);
    setErr("");
    try {
      const r = await base44.functions.invoke("managedServices", { action: "essentials_policy", apply });
      if (r.data?.error) throw new Error(r.data.error);
      setSt(r.data);
      if (apply) onMade?.(r.data);
    } catch (e) { setErr(errMsg(e)); if (!st) setSt({ exists: false }); }
    setBusy(false);
  };
  useEffect(() => { call(false); }, []);
  const Tick = ({ ok, children }) => <p className="flex items-center gap-1.5 text-xs">{ok ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />}{children}</p>;
  return (
    <div className="space-y-2 border-t border-border pt-4">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Netevo Essentials NetLock policy</p>
      {!st ? <p className="text-xs text-muted-foreground flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking NetLock…</p> : !st.exists ? (
        <p className="text-xs text-muted-foreground">Not in NetLock yet.</p>
      ) : (
        <div className="space-y-1">
          <Tick ok={st.branded && st.icon}>Netevo tray icon{st.branded ? "" : " (still NetLock's wording)"}{st.icon ? "" : ", no logo"}</Tick>
          <Tick ok={st.consent}>Remote control only after the user clicks Accept; no silent remote shell, files or registry</Tick>
          <Tick ok={(st.buttons || []).length > 0}>Tray buttons: {(st.buttons || []).join(", ") || "none"}</Tick>
          <p className="text-[11px] text-muted-foreground">Used by {st.tenants} client tenant{st.tenants !== 1 ? "s" : ""}. Clients moving to a paid plan switch policy automatically, with no reinstall.</p>
        </div>
      )}
      <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy || !st} onClick={() => call(true)}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : st?.exists ? "Update branding from Settings → Company" : "Create the policy in NetLock"}
      </Button>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}

const KINDS = [
  ["managed", "Managed service", "Paid plan: agents, monitoring, SLA, contract and recurring billing."],
  ["essentials", "Netevo Essentials", "Free bare-bones plan for new devices: NetLock agent with the tray icon, remote control only with the user's consent."],
  ["payg", "Pay-as-you-go remote", "Remote support paid from prepaid credit, or invoiced after each job."],
];

const Field = ({ label, hint, children }) => (
  <div>
    <label className="text-xs font-medium text-muted-foreground mb-1 block">{label}</label>
    {children}
    {hint && <p className="text-[11px] text-muted-foreground mt-1">{hint}</p>}
  </div>
);
const Check = ({ checked, onChange, label, hint }) => (
  <label className="flex items-start gap-2 text-sm cursor-pointer">
    <input type="checkbox" className="mt-0.5 h-4 w-4" checked={!!checked} onChange={e => onChange(e.target.checked)} />
    <span>{label}{hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}</span>
  </label>
);
const Select = ({ value, onChange, children }) => (
  <select value={value ?? ""} onChange={e => onChange(e.target.value)} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">{children}</select>
);

// Same rules as base44/shared/threatdownProducts.ts: MDR needs EDR, EDR includes EP, EP is the minimum.
function tidyTd(list) {
  const s = new Set(list);
  if (s.has("mdr")) s.add("edr");
  if (s.has("edr") || !s.size) s.add("ep");
  return [...s];
}
function ThreatDownProducts({ plan, set, products }) {
  const chosen = tidyTd(Array.isArray(plan.threatdown_products) ? plan.threatdown_products : ["ep"]);
  const toggle = (id, on) => {
    let next = on ? [...chosen, id] : chosen.filter(x => x !== id);
    if (!on && id === "edr") next = next.filter(x => x !== "mdr");
    if (!on && id === "ep") next = next.filter(x => !["edr", "mdr"].includes(x));
    set({ threatdown_products: tidyTd(next) });
  };
  if (!products) return <p className="text-xs text-muted-foreground ml-6"><Loader2 className="h-3 w-3 animate-spin inline mr-1" />Loading ThreatDown products…</p>;
  return (
    <div className="ml-6 space-y-1.5 border-l border-border pl-3">
      {products.map(p => {
        const implied = (p.id === "ep" && chosen.includes("edr")) || (p.id === "edr" && chosen.includes("mdr"));
        return (
          <label key={p.id} className={`flex items-start gap-2 text-sm ${implied ? "opacity-70" : "cursor-pointer"}`}>
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={chosen.includes(p.id)} disabled={implied} onChange={e => toggle(p.id, e.target.checked)} />
            <span>{p.label}
              {(p.note || p.needs || implied) && <span className="block text-[11px] text-muted-foreground">{implied ? (p.id === "ep" ? "Included with EDR" : "Needed for MDR") : p.needs ? "Needs EDR, which is ticked with it" : p.note}</span>}
            </span>
          </label>
        );
      })}
      <label className="flex items-start gap-2 text-sm cursor-pointer pt-1">
        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={!!plan.threatdown_servers} onChange={e => set({ threatdown_servers: e.target.checked })} />
        <span>Cover servers too<span className="block text-[11px] text-muted-foreground">Workstations and servers, not workstations only.</span></span>
      </label>
      <p className="text-[11px] text-muted-foreground">When a client is set up, the PSA checks their ThreatDown site has these and offers to add any that are missing. It never removes products from a site.</p>
    </div>
  );
}

/** Product page: what a client gets when they take this product as a service plan. */
export default function ServicePlanSection({ product, setProduct }) {
  const plan = product.service_plan || {};
  const [opts, setOpts] = useState(null);
  const set = (patch) => setProduct(p => ({ ...p, service_plan: { ...(p.service_plan || {}), ...patch } }));
  const kind = plan.kind || "managed";
  const paid = kind === "managed";

  useEffect(() => {
    if (!plan.enabled || opts) return;
    Promise.all([
      base44.functions.invoke("managedServices", { action: "options" }),
      base44.functions.invoke("managedServices", { action: "legacy_tools" }),
    ]).then(([a, b]) => setOpts({ ...(a.data || {}), legacy_tools: b.data?.tools || [] })).catch(() => setOpts({}));
  }, [plan.enabled]);

  // Defaults follow the kind, as the server does (shared/servicePlans.ts).
  const v = (k, dflt) => (plan[k] ?? dflt);
  const enable = (on) => set(on ? {
    enabled: true, kind: plan.kind || "managed",
  } : { enabled: false });

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Service plan</h3>
          <p className="text-xs text-muted-foreground">When a client takes this product, the PSA sets them up with these services. Clients → Managed services, or the Managed Services page.</p>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium cursor-pointer whitespace-nowrap">
          <input type="checkbox" className="h-4 w-4" checked={!!plan.enabled} onChange={e => enable(e.target.checked)} /> This is a service plan
        </label>
      </div>

      {plan.enabled && (
        <>
          <div className="grid sm:grid-cols-3 gap-2">
            {KINDS.map(([k, label, hint]) => (
              <button key={k} type="button" onClick={() => set({ kind: k })}
                className={`text-left rounded-lg border p-3 transition-colors ${kind === k ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"}`}>
                <p className="text-sm font-medium text-foreground">{label}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">{hint}</p>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-muted/30 p-3">
            <div>
              <label className="text-xs font-medium text-foreground mb-1 block">Maximum devices</label>
              <Input type="number" min={0} className="w-28 h-9" value={plan.max_devices || ""} placeholder="No limit"
                onChange={e => set({ max_devices: e.target.value === "" ? 0 : Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
            </div>
            <p className="text-[11px] text-muted-foreground flex-1 min-w-[200px] pb-1">Most devices the agents can be installed on for one client, e.g. 5 for Family Tech. Install links and USB packages stop at this number. Leave empty for no limit.{v("per", "device") === "device" && paid ? " Per-device plans are also limited to the number the client pays for." : ""}</p>
          </div>

          <div className="grid md:grid-cols-2 gap-5">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Agents and monitoring</p>
              <Check checked={v("netlock", true)} onChange={x => set({ netlock: x })} label="NetLock RMM agent" hint="Remote support, inventory and monitoring." />
              <Check checked={v("threatdown", paid)} onChange={x => set({ threatdown: x })} label="ThreatDown" hint="Security agent and the ThreatDown products below on the client's OneView site." />
              {v("threatdown", paid) && <ThreatDownProducts plan={plan} set={set} products={opts?.threatdown_products} />}
              <Field label="NetLock policy for new tenants" hint={kind === "managed" ? "Assigned when the PSA creates the client's NetLock tenant." : "Use a policy with the tray icon on and remote control set to ask the user first."}>
                <Select value={v("netlock_policy", kind === "managed" ? "" : "Netevo Essentials")} onChange={x => set({ netlock_policy: x })}>
                  <option value="">None</option>
                  {(opts?.netlock_policies || []).map(p => <option key={p} value={p}>{p}</option>)}
                  {plan.netlock_policy && !(opts?.netlock_policies || []).includes(plan.netlock_policy) && <option value={plan.netlock_policy}>{plan.netlock_policy} (not in NetLock yet)</option>}
                </Select>
              </Field>
              <Field label="SLA policy">
                <Select value={v("sla_policy_id", "")} onChange={x => set({ sla_policy_id: x })}>
                  <option value="">None</option>
                  {(opts?.sla_policies || []).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
              {paid && <Check checked={v("status_email", true)} onChange={x => set({ status_email: x })} label="Daily IT service status email" />}
              {paid && <Check checked={v("monthly_report", true)} onChange={x => set({ monthly_report: x })} label="Monthly managed report" />}
              <div className="grid grid-cols-2 gap-2">
                <Field label="Remote access" hint="How the contract describes it; set the NetLock policy to match.">
                  <Select value={v("remote_access", kind === "managed" ? "unattended" : "attended")} onChange={x => set({ remote_access: x })}>
                    <option value="unattended">Without asking (maintenance)</option>
                    <option value="attended">With permission each time</option>
                    <option value="none">No remote access</option>
                  </Select>
                </Field>
                <Field label="Service review" hint="A review meeting or call, written into the contract.">
                  <Select value={v("review_period", paid ? "annual" : "none")} onChange={x => set({ review_period: x })}>
                    <option value="none">None</option>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="six_monthly">Every 6 months</option>
                    <option value="annual">Yearly</option>
                  </Select>
                </Field>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{kind === "payg" ? "Charging" : "Billing and contract"}</p>
              {kind === "payg" ? (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <Field label="£ per hour (ex VAT)"><Input type="number" step="0.01" value={v("payg_rate", "")} onChange={e => set({ payg_rate: e.target.value === "" ? "" : Number(e.target.value) })} /></Field>
                    <Field label="Charged in blocks of (min)"><Input type="number" value={v("payg_block_minutes", 15)} onChange={e => set({ payg_block_minutes: Number(e.target.value) })} /></Field>
                    <Field label="Minimum (min)"><Input type="number" value={v("payg_min_minutes", 15)} onChange={e => set({ payg_min_minutes: Number(e.target.value) })} /></Field>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="New clients default to">
                      <Select value={v("payg_default_mode", "prepaid")} onChange={x => set({ payg_default_mode: x })}>
                        <option value="prepaid">Prepaid credit</option>
                        <option value="pay_after">Pay after each job</option>
                      </Select>
                    </Field>
                    <Field label="Warn when credit covers less than (min)"><Input type="number" value={v("payg_low_credit_minutes", 60)} onChange={e => set({ payg_low_credit_minutes: Number(e.target.value) })} /></Field>
                  </div>
                  <p className="text-[11px] text-muted-foreground">A ticket's recorded time is charged when it's resolved: from prepaid credit, or as a draft invoice to send.</p>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Price is per">
                      <Select value={v("per", "device")} onChange={x => set({ per: x })}>
                        <option value="device">Device / user</option>
                        <option value="client">Client</option>
                      </Select>
                    </Field>
                    <Field label="Billing">
                      <Select value={v("frequency", paid ? (product.billing_period === "Annually" ? "Annually" : "Monthly") : "None")} onChange={x => set({ frequency: x })}>
                        <option value="Monthly">Monthly</option>
                        <option value="Annually">Annually</option>
                        <option value="None">Not billed</option>
                      </Select>
                    </Field>
                    <Field label="Minimum term (months)" hint="0 = rolling"><Input type="number" value={v("term_months", paid ? 12 : 0)} onChange={e => set({ term_months: Number(e.target.value) })} /></Field>
                    <Field label="Renewal notice (days)"><Input type="number" value={v("renewal_notice_days", 30)} onChange={e => set({ renewal_notice_days: Number(e.target.value) })} /></Field>
                  </div>
                  <p className="text-[11px] text-muted-foreground">Price comes from this product's sell price (£{Number(product.sell_price || 0).toFixed(2)}) and can be changed per client.</p>
                </>
              )}
              <Field label="Contract template" hint="A draft contract is made from this. Monitoring and the SLA count as agreed once it's set to Active.">
                <Select value={v("contract_template_id", "")} onChange={x => set({ contract_template_id: x })}>
                  <option value="">No contract</option>
                  {(opts?.contract_templates || []).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
              </Field>
            </div>
          </div>
          {(v("netlock", true) || v("threatdown", paid)) && (
            <LegacyToolsPicker
              tools={opts?.legacy_tools || []}
              selected={plan.remove_tools ?? (paid ? (opts?.legacy_tools || []).filter(t => t.default_on).map(t => t.id) : [])}
              onSelected={ids => set({ remove_tools: ids })}
              mode={(plan.remove_tools ?? (paid ? ["x"] : [])).length === 0 ? "off" : v("remove_mode", "check")}
              onMode={m => m === "off" ? set({ remove_tools: [] }) : set({ remove_mode: m, remove_tools: (plan.remove_tools?.length ? plan.remove_tools : (opts?.legacy_tools || []).filter(t => t.default_on).map(t => t.id)) })}
            />
          )}
          {(v("netlock", true) || v("threatdown", paid)) && <p className="text-[11px] text-muted-foreground -mt-2">This is the default for new installs on this plan. You confirm the client's authorisation each time before anything is removed.</p>}
          {paid && v("netlock", true) && <MonitoringPack plan={plan} set={set} />}
          {paid && !v("netlock", true) && <p className="text-[11px] text-muted-foreground">Tick NetLock to add a monitoring pack.</p>}
          {kind === "essentials" && <EssentialsPolicyPanel onMade={() => setOpts(o => o && ({ ...o, netlock_policies: [...new Set([...(o.netlock_policies || []), "Netevo Essentials"])] }))} />}
          <p className="text-[11px] text-muted-foreground">Save the product to keep these settings.</p>
        </>
      )}
    </div>
  );
}

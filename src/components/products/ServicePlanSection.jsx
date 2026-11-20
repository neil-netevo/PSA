import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Input } from "@/components/ui/input";
import LegacyToolsPicker from "@/components/clients/LegacyToolsPicker";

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

          <div className="grid md:grid-cols-2 gap-5">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Agents and monitoring</p>
              <Check checked={v("netlock", true)} onChange={x => set({ netlock: x })} label="NetLock RMM agent" hint="Remote support, inventory and monitoring." />
              <Check checked={v("threatdown", paid)} onChange={x => set({ threatdown: x })} label="ThreatDown endpoint protection" />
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
                  <Field label="New clients default to">
                    <Select value={v("payg_default_mode", "prepaid")} onChange={x => set({ payg_default_mode: x })}>
                      <option value="prepaid">Prepaid credit</option>
                      <option value="pay_after">Pay after each job</option>
                    </Select>
                  </Field>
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
          <p className="text-[11px] text-muted-foreground">Save the product to keep these settings.</p>
        </>
      )}
    </div>
  );
}

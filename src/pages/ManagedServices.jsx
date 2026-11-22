import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Layers, Loader2, AlertTriangle, Search, Plus, CheckCircle2, Wand2, CalendarClock, RefreshCw } from "lucide-react";
import { AddServiceModal, KIND_LABEL, StatusBadge } from "@/components/clients/ManagedServicesPanel";
import { RenewalModal } from "@/components/clients/RenewalActions";
import { useAuth } from "@/lib/AuthContext";

const call = async (payload) => {
  const r = await base44.functions.invoke("managedServices", payload);
  if (r.data?.error) throw new Error(r.data.error);
  return r.data;
};
const fmtDate = (d) => d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
const money = (n) => `£${Number(n || 0).toFixed(2)}`;
const daysTo = (d) => d ? Math.ceil((new Date(`${d}T12:00:00`) - new Date()) / 86400000) : null;

function Stat({ label, value, tone = "" }) {
  return (
    <div className="bg-card border border-border rounded-xl p-3">
      <p className={`text-2xl font-bold ${tone || "text-foreground"}`}>{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

/** One managed client without a recorded plan: pick the plan (and the schedule that bills it) and record it. */
function TidyRow({ c, plans, onLinked, onMakePlan }) {
  const items = c.schedules.flatMap(s => s.items.map(i => ({ ...i, schedule: s })));
  const guess = items.find(i => plans.some(p => p.id === i.product_id));
  const [productId, setProductId] = useState(guess?.product_id || "");
  const [scheduleId, setScheduleId] = useState(guess?.schedule.id || c.schedules[0]?.id || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const candidates = items.filter(i => i.product_id && !plans.some(p => p.id === i.product_id));

  const link = async () => {
    setBusy(true); setErr("");
    try { await call({ action: "link_existing", client_id: c.id, product_id: productId, recurring_schedule_id: scheduleId || undefined }); onLinked(c.id); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div className="py-3 border-b border-border last:border-0 grid lg:grid-cols-[1fr_1.4fr] gap-3">
      <div>
        <Link to={`/clients/${c.id}`} className="font-medium text-foreground hover:underline">{c.name}</Link>
        <p className="text-xs text-muted-foreground">
          {c.status || ""} · NetLock {c.netlock ? "yes" : "no"} · ThreatDown {c.threatdown ? "yes" : "no"}
        </p>
        {c.schedules.length === 0 && <p className="text-xs text-amber-700 mt-1">No active billing schedule.</p>}
        {items.map((i, k) => (
          <p key={k} className="text-xs text-muted-foreground">
            Billed: {i.description} · {i.qty || 1} × {money(i.price)} {String(i.schedule.frequency || "").toLowerCase()}
            {candidates.includes(i) && <button className="ml-2 text-primary hover:underline" onClick={() => onMakePlan(i)}>Make this product a plan</button>}
          </p>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex-1 min-w-[180px]">
          <label className="text-[11px] text-muted-foreground">Plan</label>
          <select value={productId} onChange={e => setProductId(e.target.value)} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">
            <option value="">Choose a plan…</option>
            {plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="flex-1 min-w-[160px]">
          <label className="text-[11px] text-muted-foreground">Billed by</label>
          <select value={scheduleId} onChange={e => setScheduleId(e.target.value)} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">
            <option value="">No schedule</option>
            {c.schedules.map(s => <option key={s.id} value={s.id}>{s.name || "Schedule"} ({s.frequency})</option>)}
          </select>
        </div>
        <Button size="sm" disabled={!productId || busy} onClick={link}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Record plan"}</Button>
        {err && <p className="text-xs text-red-600 w-full">{err}</p>}
      </div>
    </div>
  );
}

export default function ManagedServices() {
  const [services, setServices] = useState(null);
  const [plans, setPlans] = useState([]);
  const [unplanned, setUnplanned] = useState(null);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  const [status, setStatus] = useState("live");
  const [adding, setAdding] = useState(null);
  const [clientSearch, setClientSearch] = useState("");
  const [clientHits, setClientHits] = useState([]);
  const [msg, setMsg] = useState("");
  const [renewal, setRenewal] = useState(null); // { service, tab }
  const [checking, setChecking] = useState(false);
  const { user } = useAuth();
  const canManage = ["admin", "manager"].includes(user?.role);

  const load = async () => {
    const [s, p, u] = await Promise.all([
      call({ action: "list", include_ended: true, refresh: true }).catch(() => ({ services: [] })),
      call({ action: "plans" }).catch(() => ({ plans: [] })),
      call({ action: "unplanned" }).catch(() => ({ clients: [] })),
    ]);
    setServices(s.services || []); setPlans(p.plans || []); setUnplanned(u.clients || []);
  };
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (clientSearch.trim().length < 2) { setClientHits([]); return; }
    const t = setTimeout(async () => {
      const all = await base44.entities.Client.filter({ archived: false }, "company_name", 5000).catch(() => []);
      const needle = clientSearch.toLowerCase();
      setClientHits(all.filter(c => `${c.company_name || ""} ${c.first_name || ""} ${c.last_name || ""} ${c.email || ""}`.toLowerCase().includes(needle)).slice(0, 8));
    }, 250);
    return () => clearTimeout(t);
  }, [clientSearch]);

  const makePlan = async (item) => {
    const freq = item.schedule.frequency === "Annually" ? "Annually" : "Monthly";
    if (!confirm(`Make "${item.description}" a managed service plan (${freq.toLowerCase()} billing, NetLock and ThreatDown included)?\n\nYou can adjust what it includes on the product page afterwards.`)) return;
    const [prod] = await base44.entities.Product.filter({ id: item.product_id });
    await base44.entities.Product.update(item.product_id, { service_plan: { ...(prod?.service_plan || {}), enabled: true, kind: "managed", frequency: freq } });
    setMsg(`"${item.description}" is now a plan. Check what it includes on its product page.`);
    const p = await call({ action: "plans" }); setPlans(p.plans || []);
  };

  const list = useMemo(() => (services || []).filter(s =>
    (kind === "all" || s.kind === kind) &&
    (status === "all" || (status === "live" ? s.status !== "ended" : s.status === status)) &&
    (!q || `${s.client_name} ${s.plan_name}`.toLowerCase().includes(q.toLowerCase()))
  ), [services, kind, status, q]);

  const live = (services || []).filter(s => s.status !== "ended");
  const attention = live.filter(s => (s.steps || []).some(st => ["action", "failed"].includes(st.status)));
  const renewing = live.filter(s => { const d = daysTo(s.renewal_date); return d !== null && d <= (s.renewal_notice_days ?? 30); });
  const renewalList = live.filter(s => renewing.includes(s) || s.status === "renewal_due" || s.end_at_renewal || s.change_at_renewal?.product_id)
    .sort((a, b) => String(a.renewal_date || "").localeCompare(String(b.renewal_date || "")));
  const checkRenewals = async () => {
    setChecking(true);
    try { await call({ action: "daily" }); await load(); } catch (e) { setMsg(e.message); }
    setChecking(false);
  };

  return (
    <div className="p-6 h-full overflow-auto">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex items-center gap-3 flex-wrap">
          <Layers className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold text-foreground">Managed Services</h1>
          <Link to="/products" className="ml-auto text-sm text-primary hover:underline">Edit plans in Products</Link>
        </div>

        {services === null ? <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div> : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <Stat label="Active" value={live.filter(s => s.status === "active").length} tone="text-emerald-700" />
              <Stat label="Setting up" value={live.filter(s => s.status === "setting_up").length} tone="text-amber-700" />
              <Stat label="Awaiting install" value={live.filter(s => s.status === "awaiting_install").length} tone="text-blue-700" />
              <Stat label="Renewing soon" value={renewing.length} tone="text-orange-700" />
              <Stat label="Managed clients with no plan" value={unplanned?.length ?? "…"} />
            </div>

            {/* Put any client on a plan */}
            <div className="bg-card border border-border rounded-xl p-4">
              <h2 className="text-sm font-semibold text-foreground mb-2">Add a service for a client</h2>
              <div className="relative max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input className="pl-9" placeholder="Search clients…" value={clientSearch} onChange={e => setClientSearch(e.target.value)} />
                {clientHits.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full bg-card border border-border rounded-lg shadow-lg overflow-hidden">
                    {clientHits.map(c => (
                      <button key={c.id} className="w-full text-left px-3 py-2 text-sm hover:bg-muted flex items-center gap-2" onClick={() => { setAdding(c); setClientSearch(""); setClientHits([]); }}>
                        <Plus className="h-3.5 w-3.5 text-muted-foreground" /> {c.company_name || `${c.first_name || ""} ${c.last_name || ""}`}
                        <span className="ml-auto text-xs text-muted-foreground">{c.client_type}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {plans.length === 0 && <p className="text-xs text-amber-700 mt-2">No plans yet: tick "This is a service plan" on a service product first.</p>}
            </div>

            {attention.length > 0 && (
              <div className="bg-card border border-amber-500/40 rounded-xl p-4">
                <h2 className="text-sm font-semibold text-foreground mb-2 flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /> Needs your attention</h2>
                {attention.map(s => (
                  <div key={s.id} className="py-2 border-b border-border last:border-0 text-sm">
                    <Link to={`/clients/${s.client_id}`} className="font-medium hover:underline">{s.client_name}</Link>
                    <span className="text-muted-foreground"> · {s.plan_name}</span>
                    {(s.steps || []).filter(st => ["action", "failed"].includes(st.status)).map(st => (
                      <p key={st.key} className="text-xs text-muted-foreground"><span className={st.status === "failed" ? "text-red-600" : "text-amber-700"}>{st.label}:</span> {st.detail}</p>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {/* Renewals: anything inside its notice period, or with an end / change booked */}
            <div className="bg-card border border-border rounded-xl p-4">
              <div className="flex items-center gap-2 mb-1">
                <h2 className="text-sm font-semibold text-foreground flex items-center gap-2 mr-auto"><CalendarClock className="h-4 w-4 text-orange-600" /> Renewals ({renewalList.length})</h2>
                {canManage && <button className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1" disabled={checking} onClick={checkRenewals}><RefreshCw className={`h-3 w-3 ${checking ? "animate-spin" : ""}`} /> Check now</button>}
              </div>
              <p className="text-xs text-muted-foreground mb-2">Plans within their renewal notice period. Checked every morning; admins and managers are told once per renewal. If nothing is done, billing simply carries on.</p>
              {renewalList.length === 0 ? <p className="text-sm text-muted-foreground">Nothing due for renewal.</p> : renewalList.map(s => {
                const d = daysTo(s.renewal_date);
                return (
                  <div key={s.id} className="py-2 border-b border-border last:border-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <div className="flex-1 min-w-[220px]">
                      <Link to={`/clients/${s.client_id}`} className="font-medium hover:underline">{s.client_name}</Link>
                      <span className="text-muted-foreground"> · {s.plan_name}</span>
                      <p className="text-xs text-muted-foreground">
                        {s.kind === "managed" ? `${s.quantity || 1} × ${money(s.unit_price)} ${(s.billing_frequency || "").toLowerCase()} · ` : ""}
                        <span className={d !== null && d < 0 ? "text-red-600 font-medium" : "text-orange-700"}>{fmtDate(s.renewal_date)} ({d < 0 ? `${-d} days ago` : d === 0 ? "today" : `in ${d} days`})</span>
                      </p>
                      {s.end_at_renewal && <p className="text-xs text-orange-700">Booked to end on this date</p>}
                      {s.change_at_renewal?.plan_name && <p className="text-xs text-orange-700">Booked to change to {s.change_at_renewal.plan_name}</p>}
                    </div>
                    {canManage && (
                      <div className="flex gap-1.5">
                        <Button size="sm" className="h-7 text-xs" onClick={() => setRenewal({ service: s, tab: "renew" })}>Renew</Button>
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setRenewal({ service: s, tab: "change" })}>Change plan</Button>
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setRenewal({ service: s, tab: "end" })}>End</Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="bg-card border border-border rounded-xl p-4">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <h2 className="text-sm font-semibold text-foreground mr-auto">All services ({list.length})</h2>
                <Input className="h-8 w-48" placeholder="Filter…" value={q} onChange={e => setQ(e.target.value)} />
                <select value={kind} onChange={e => setKind(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-sm">
                  <option value="all">All kinds</option>
                  {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <select value={status} onChange={e => setStatus(e.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-sm">
                  <option value="live">Current</option>
                  <option value="setting_up">Setting up</option>
                  <option value="awaiting_install">Awaiting install</option>
                  <option value="active">Active</option>
                  <option value="renewal_due">Renewal due</option>
                  <option value="ended">Ended</option>
                  <option value="all">All</option>
                </select>
              </div>
              {list.length === 0 ? <p className="text-sm text-muted-foreground">No services match.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-muted-foreground border-b border-border">
                      <th className="py-2 pr-3">Client</th><th className="py-2 pr-3">Plan</th><th className="py-2 pr-3">Charge</th><th className="py-2 pr-3">Renews</th><th className="py-2">Status</th>
                    </tr></thead>
                    <tbody>
                      {list.map(s => {
                        const d = daysTo(s.renewal_date);
                        return (
                          <tr key={s.id} className="border-b border-border last:border-0">
                            <td className="py-2 pr-3"><Link to={`/clients/${s.client_id}`} className="hover:underline">{s.client_name}</Link></td>
                            <td className="py-2 pr-3">{s.plan_name}<span className="block text-[11px] text-muted-foreground">{KIND_LABEL[s.kind]}</span></td>
                            <td className="py-2 pr-3 whitespace-nowrap">{s.kind === "payg" ? `Credit ${money(s.credit_balance)}` : `${s.quantity || 1} × ${money(s.unit_price)}`}<span className="block text-[11px] text-muted-foreground">{s.kind === "payg" ? (s.payg_mode === "pay_after" ? "pay after" : "prepaid") : (s.billing_frequency || "").toLowerCase()}</span></td>
                            <td className={`py-2 pr-3 whitespace-nowrap ${d !== null && d <= (s.renewal_notice_days ?? 30) ? "text-orange-700 font-medium" : ""}`}>{fmtDate(s.renewal_date) || "Rolling"}</td>
                            <td className="py-2"><StatusBadge status={s.status} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* One-off tidy-up of the managed clients set up before plans existed */}
            <div className="bg-card border border-border rounded-xl p-4">
              <h2 className="text-sm font-semibold text-foreground flex items-center gap-2"><Wand2 className="h-4 w-4 text-primary" /> Managed clients with no plan recorded</h2>
              <p className="text-xs text-muted-foreground mb-2">Record which plan each one is on. This only records it: nothing changes in NetLock, ThreatDown or billing. If the product they're billed for isn't a plan yet, use "Make this product a plan".</p>
              {msg && <p className="text-xs text-emerald-700 mb-2 flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> {msg}</p>}
              {unplanned === null ? <Loader2 className="h-4 w-4 animate-spin" /> : unplanned.length === 0 ? <p className="text-sm text-emerald-700">All managed clients have a plan recorded.</p> : (
                unplanned.map(c => <TidyRow key={c.id} c={c} plans={plans} onMakePlan={makePlan} onLinked={(id) => { setUnplanned(u => u.filter(x => x.id !== id)); load(); }} />)
              )}
            </div>
          </>
        )}
      </div>
      {renewal && <RenewalModal service={renewal.service} plans={plans} startTab={renewal.tab} onClose={() => setRenewal(null)} onDone={() => load()} />}
      {adding && <AddServiceModal client={adding} plans={plans} onClose={() => setAdding(null)} onAdded={() => { setAdding(null); load(); }} />}
    </div>
  );
}

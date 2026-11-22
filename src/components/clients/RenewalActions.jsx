import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, X, CalendarClock } from "lucide-react";

const call = async (payload) => {
  const r = await base44.functions.invoke("managedServices", payload);
  if (r.data?.error) throw new Error(r.data.error);
  return r.data;
};
const errMsg = (e) => e?.response?.data?.error || e?.message || String(e);
const fmtDate = (d) => d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
const addMonths = (d, m) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCMonth(x.getUTCMonth() + m); return x.toISOString().slice(0, 10); };
const todayStr = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/London" });

/** "Ends on …" / "Changes to … on …" with a Cancel link, for a service with something booked. */
export function ScheduledNote({ service, canManage, onDone }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const what = service.end_at_renewal ? `Ends on ${fmtDate(service.renewal_date)} (not renewing)`
    : service.change_at_renewal?.plan_name ? `Changes to ${service.change_at_renewal.plan_name} on ${fmtDate(service.renewal_date)}` : "";
  if (!what) return null;
  const cancel = async () => {
    setBusy(true); setErr("");
    try { onDone((await call({ action: "cancel_scheduled", service_id: service.id })).service); } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  };
  return (
    <p className="text-xs text-orange-700 flex items-center gap-1.5 flex-wrap">
      <CalendarClock className="h-3.5 w-3.5" /> {what}
      {canManage && <button className="text-primary hover:underline" disabled={busy} onClick={cancel}>{busy ? "Cancelling…" : "Cancel this"}</button>}
      {err && <span className="text-red-600">{err}</span>}
    </p>
  );
}

/** Renew, change plan, or end a service. `onDone(service, reload)`: reload when another service changed too. */
export function RenewalModal({ service, plans, startTab = "renew", onClose, onDone }) {
  const product = plans.find((p) => p.id === service.product_id);
  const plan = product?.plan || {};
  const [tab, setTab] = useState(startTab);
  const [months, setMonths] = useState(String(plan.term_months || 12));
  const [qty, setQty] = useState(String(service.quantity || 1));
  const [price, setPrice] = useState(String(service.unit_price ?? ""));
  const [toId, setToId] = useState("");
  const [when, setWhen] = useState(service.renewal_date ? "renewal" : "now");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const to = plans.find((p) => p.id === toId);
  const others = plans.filter((p) => p.id !== service.product_id);
  const from = service.renewal_date || todayStr();
  const perClient = to?.plan?.per === "client";

  const run = async (payload, reload = false) => {
    setBusy(true); setErr("");
    try { const r = await call(payload); onDone(r.service, reload); onClose(); } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  };

  const Tab = ({ k, children }) => (
    <button onClick={() => { setTab(k); setErr(""); }} className={`px-3 py-1.5 text-sm rounded-md ${tab === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{children}</button>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-xl w-full max-w-lg p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <h3 className="font-semibold text-foreground">{service.client_name}</h3>
            <p className="text-xs text-muted-foreground">{service.plan_name}{service.renewal_date ? ` · renews ${fmtDate(service.renewal_date)}` : " · rolling"}</p>
          </div>
          <button onClick={onClose}><X className="h-4 w-4 text-muted-foreground" /></button>
        </div>
        <div className="flex gap-1 bg-muted/50 rounded-lg p-1 w-fit">
          <Tab k="renew">Renew</Tab><Tab k="change">Change plan</Tab><Tab k="end">End</Tab>
        </div>

        {tab === "renew" && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div><label className="text-xs text-muted-foreground">For (months)</label><Input type="number" min={1} value={months} onChange={(e) => setMonths(e.target.value)} /></div>
              {service.kind === "managed" && <>
                <div><label className="text-xs text-muted-foreground">Devices / users</label><Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} /></div>
                <div><label className="text-xs text-muted-foreground">Price each (ex VAT)</label><Input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
              </>}
            </div>
            <p className="text-xs text-muted-foreground">
              New renewal date {fmtDate(addMonths(from, Math.max(1, Number(months) || 1)))}.
              {service.contract_id && " The contract's end date moves to match."}
              {service.recurring_schedule_id && " A new price or quantity updates the billing schedule from its next invoice."}
            </p>
            <Button disabled={busy} onClick={() => run({ action: "renew", service_id: service.id, months: Number(months), quantity: qty, unit_price: price })}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Renew"}
            </Button>
          </div>
        )}

        {tab === "change" && (
          <div className="space-y-3">
            <div>
              <label className="text-xs text-muted-foreground">Change to</label>
              <select value={toId} onChange={(e) => { setToId(e.target.value); const p = plans.find((x) => x.id === e.target.value); if (p) setPrice(String(p.price)); }} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">
                <option value="">Choose a plan…</option>
                {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            {to && <>
              <div className="grid grid-cols-2 gap-2">
                {!perClient && to.plan?.kind === "managed" && <div><label className="text-xs text-muted-foreground">Devices / users</label><Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} /></div>}
                {to.plan?.kind === "managed" && <div><label className="text-xs text-muted-foreground">Price each (ex VAT)</label><Input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></div>}
              </div>
              <div className="flex gap-4 text-sm">
                <label className="flex items-center gap-1.5"><input type="radio" checked={when === "now"} onChange={() => setWhen("now")} /> Now</label>
                <label className={`flex items-center gap-1.5 ${service.renewal_date ? "" : "opacity-50"}`}><input type="radio" disabled={!service.renewal_date} checked={when === "renewal"} onChange={() => setWhen("renewal")} /> On the renewal date{service.renewal_date ? ` (${fmtDate(service.renewal_date)})` : ""}</label>
              </div>
              <p className="text-xs text-muted-foreground">
                Agents stay on the devices and the NetLock tenant moves to the new plan's policy. The billing schedule is re-priced, not replaced
                {to.plan?.contract_template_id ? "; a new contract is made unless both plans use the same contract template" : ""}. The new plan's setup steps then run.
              </p>
            </>}
            <Button disabled={busy || !to} onClick={() => run({ action: "change_plan", service_id: service.id, product_id: toId, when, quantity: qty, unit_price: price }, when === "now")}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : when === "now" ? "Change plan now" : "Book the change"}
            </Button>
          </div>
        )}

        {tab === "end" && (
          <div className="space-y-3">
            <div><label className="text-xs text-muted-foreground">Reason (saved in the notes)</label><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Not renewing, moving supplier" /></div>
            <p className="text-xs text-muted-foreground">Ending stops billing, switches off install links and takes the plan's monitoring off. Agents stay on the devices. To uninstall them or cancel the contract, use Remove service on the client's page.</p>
            <div className="flex gap-2 flex-wrap">
              {service.renewal_date && <Button disabled={busy} onClick={() => run({ action: "end", service_id: service.id, at_renewal: true, reason })}>End on {fmtDate(service.renewal_date)}</Button>}
              <Button variant="outline" className="text-red-600" disabled={busy} onClick={() => run({ action: "end", service_id: service.id, reason })}>End now</Button>
            </div>
          </div>
        )}
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, PoundSterling, AlertTriangle, CheckCircle2 } from "lucide-react";
import CardPaymentModal from "@/components/payments/CardPaymentModal";

const errMsg = (e) => e?.response?.data?.error || e?.message || String(e);
const money = (n) => `£${Number(n || 0).toFixed(2)}`;
const mins = (m) => { const h = Math.floor(m / 60), r = m % 60; return [h ? `${h} hr` : "", r || !h ? `${r} min` : ""].filter(Boolean).join(" "); };
const call = async (payload) => {
  const r = await base44.functions.invoke("managedServices", payload);
  if (r.data?.error) throw new Error(r.data.error);
  return r.data;
};

/**
 * Ticket sidebar, for pay-as-you-go clients: what the time on this ticket costs, their credit,
 * and the charge. It's charged automatically when the ticket is resolved; "Charge now" does it early.
 */
export default function PaygTicketCard({ ticket, onTicketChange }) {
  const [p, setP] = useState(undefined);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [skipping, setSkipping] = useState(false);
  const [reason, setReason] = useState("");
  const [topup, setTopup] = useState(false);

  const load = async () => {
    const r = await call({ action: "payg_for_ticket", ticket_id: ticket.id }).catch(() => ({ payg: null }));
    setP(r.payg);
    // Charged in the background (ticket resolved): keep the page's copy in step, so saving the
    // ticket doesn't drop the record of the charge.
    const server = r.payg?.charge || null, local = ticket.custom_fields?.payg_charge || null;
    if (r.payg && JSON.stringify(server) !== JSON.stringify(local)) onTicketChange?.({ custom_fields: { ...(ticket.custom_fields || {}), payg_charge: server || undefined } });
    return r.payg;
  };
  useEffect(() => {
    if (!ticket.id || !ticket.client_id) return;
    let t;
    load().then((x) => { if (x?.resolved && !x.charge && x.minutes && !x.invoices?.length) t = setTimeout(load, 5000); });
    return () => clearTimeout(t);
  }, [ticket.id, ticket.client_id, ticket.time_spent_minutes, ticket.status, ticket.custom_fields?.payg_charge?.at]);

  const act = async (k, payload) => {
    setBusy(k); setErr("");
    try {
      const r = await call(payload);
      const charge = r.charge ?? null;
      onTicketChange?.({ custom_fields: { ...(ticket.custom_fields || {}), payg_charge: charge || undefined } });
      setSkipping(false); setReason("");
      await load();
    } catch (e) { setErr(errMsg(e)); }
    setBusy("");
  };

  if (!p) return null;
  const c = p.charge;
  return (
    <div className="p-4">
      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
        <PoundSterling className="h-3 w-3" /> Pay-as-you-go
      </p>
      <p className="text-xs text-muted-foreground">{money(p.rate)}/hour in {p.block}-minute blocks, {p.min}-minute minimum · {p.mode === "prepaid" ? "prepaid credit" : "pay after each job"}</p>

      {c?.invoice_id ? (
        <div className="mt-2 text-xs space-y-1">
          <p className="text-emerald-700 flex items-start gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            Charged {mins(c.charged_minutes)}, {money(c.total)} on <Link to={`/invoices/${c.invoice_id}`} className="text-primary hover:underline">{c.invoice_number}</Link></p>
          {c.from_credit > 0 && <p className="text-muted-foreground">{money(c.from_credit)} taken from credit{c.credit_left != null ? `, ${money(c.credit_left)} left` : ""}</p>}
          {c.owed > 0 && <p className="text-amber-700">{money(c.owed)} to pay: {c.mode === "pay_after" ? "the invoice is a draft, check it and send it" : "credit ran out, send the invoice"}</p>}
        </div>
      ) : c?.none ? (
        <p className="mt-2 text-xs text-muted-foreground">No charge{c.reason ? `: ${c.reason}` : ""} ({c.by}). <button className="text-primary hover:underline" disabled={!!busy} onClick={() => act("undo", { action: "payg_skip", ticket_id: ticket.id, undo: true })}>Undo</button></p>
      ) : (
        <div className="mt-2 space-y-2">
          <p className="text-sm">
            {p.minutes ? <>{mins(p.minutes)} recorded{p.charged !== p.minutes ? `, charged as ${mins(p.charged)}` : ""}: <span className="font-medium">{money(p.total)}</span>{p.vat > 0 && <span className="text-xs text-muted-foreground"> inc VAT</span>}</>
              : <span className="text-muted-foreground">No time recorded yet. Use the timer or Time Spent.</span>}
          </p>
          {p.mode === "prepaid" && (
            <p className={`text-xs flex items-start gap-1.5 ${p.short || p.low ? "text-amber-700" : "text-muted-foreground"}`}>
              {(p.short || p.low) && <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />}
              Credit {money(p.credit)}{p.short && p.minutes ? `: not enough for this ticket, the rest goes on the invoice` : p.low ? ": running low, ask them to top up" : ""}
              {(p.short || p.low) && <button className="text-primary hover:underline ml-1" onClick={() => setTopup(true)}>Card top-up link</button>}
            </p>
          )}
          {p.invoices?.length > 0 && <p className="text-xs text-amber-700">This ticket already has invoice {p.invoices.map((i) => i.invoice_number).join(", ")}, so it won't be charged automatically.</p>}
          {!p.invoices?.length && <p className="text-[11px] text-muted-foreground">Charged automatically when the ticket is resolved.</p>}
          <div className="flex gap-1.5 flex-wrap">
            <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!!busy || !p.minutes} onClick={() => act("charge", { action: "payg_charge", ticket_id: ticket.id })}>
              {busy === "charge" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : p.mode === "prepaid" ? "Charge now" : "Make the invoice now"}
            </Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={!!busy} onClick={() => setSkipping((v) => !v)}>No charge</Button>
          </div>
          {skipping && (
            <div className="flex gap-1.5">
              <Input className="h-8 text-xs" placeholder="Reason, e.g. our fault, goodwill" value={reason} onChange={(e) => setReason(e.target.value)} />
              <Button size="sm" className="h-8 text-xs" disabled={!!busy} onClick={() => act("skip", { action: "payg_skip", ticket_id: ticket.id, reason })}>Save</Button>
            </div>
          )}
        </div>
      )}
      {err && <p className="text-[11px] text-red-600 mt-1">{err}</p>}
      {topup && <CardPaymentModal client={{ id: ticket.client_id }} serviceId={p.service_id} onClose={() => setTopup(false)} onPaid={load} />}
    </div>
  );
}

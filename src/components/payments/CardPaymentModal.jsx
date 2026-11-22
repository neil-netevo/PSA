import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, X, Copy, Check, ExternalLink, RefreshCw, CreditCard } from "lucide-react";

const call = async (payload) => {
  const r = await base44.functions.invoke("squarePayments", payload);
  if (r.data?.error) throw new Error(r.data.error);
  return r.data;
};
const errMsg = (e) => e?.response?.data?.error || e?.message || String(e);
const money = (n) => `£${Number(n || 0).toFixed(2)}`;
const STATUS = { pending: "text-amber-700", paid: "text-emerald-700", cancelled: "text-muted-foreground", failed: "text-red-600" };

/**
 * Square card payment link: for what's left on an invoice, or a pay-as-you-go credit top-up.
 * Staff copy the link into an email or text, or open it to take the card over the phone.
 */
export default function CardPaymentModal({ invoice, client, serviceId, onClose, onPaid }) {
  const topup = !invoice;
  const [status, setStatus] = useState(null);
  const [list, setList] = useState([]);
  const [amount, setAmount] = useState("50");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");

  const load = async () => {
    const [s, l] = await Promise.all([
      call({ action: "status" }).catch((e) => ({ error: errMsg(e) })),
      call({ action: "list", ...(invoice ? { invoice_id: invoice.id } : { client_id: client.id }) }).catch(() => ({ payments: [] })),
    ]);
    setStatus(s);
    setList((l.payments || []).filter((p) => (topup ? p.kind === "topup" : p.kind === "invoice")));
  };
  useEffect(() => { load(); }, []);

  const run = async (k, payload) => {
    setBusy(k); setErr("");
    try {
      const r = await call(payload);
      await load();
      if (r.status === "paid" || r.payment?.status === "paid") onPaid?.();
    } catch (e) { setErr(errMsg(e)); }
    setBusy("");
  };
  const copy = (p) => { navigator.clipboard?.writeText(p.url); setCopied(p.id); setTimeout(() => setCopied(""), 1500); };
  const pending = list.filter((p) => p.status === "pending");
  const balance = invoice ? Math.max(0, (invoice.total || 0) - (invoice.amount_paid || 0)) : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-xl w-full max-w-lg p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-2">
          <CreditCard className="h-5 w-5 text-primary mt-0.5" />
          <div className="flex-1">
            <h3 className="font-semibold text-foreground">{topup ? "Card top-up link" : `Card payment link · ${invoice.invoice_number}`}</h3>
            <p className="text-xs text-muted-foreground">{topup ? "Adds pay-as-you-go credit when it's paid." : `Balance ${money(balance)}. Marked as paid automatically when the customer pays.`}</p>
          </div>
          <button onClick={onClose}><X className="h-4 w-4 text-muted-foreground" /></button>
        </div>

        {!status ? <Loader2 className="h-4 w-4 animate-spin" /> : !status.configured ? (
          <div className="text-sm text-muted-foreground space-y-1">
            <p>Square isn't connected yet. Add <code>SQUARE_ACCESS_TOKEN</code> to <code>/srv/netevo-psa/.env</code> and restart the app. Settings → Integrations → Square has the details.</p>
          </div>
        ) : status.error ? <p className="text-sm text-red-600">Square: {status.error}</p> : (
          <>
            {status.sandbox && <p className="text-xs text-amber-700">Square sandbox: test payments only.</p>}
            {pending.map((p) => (
              <div key={p.id} className="rounded-lg border border-border p-3 space-y-2">
                <p className="text-sm"><span className="font-medium">{money(p.amount)}</span> <span className="text-xs text-amber-700">waiting for payment</span></p>
                <div className="flex gap-1.5">
                  <input readOnly value={p.url} className="flex-1 min-w-0 h-8 rounded border border-input bg-muted/40 px-2 text-[11px]" onFocus={(e) => e.target.select()} />
                  <Button size="sm" variant="outline" className="h-8 px-2" onClick={() => copy(p)}>{copied === p.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}</Button>
                  <Button size="sm" variant="outline" className="h-8 px-2" onClick={() => window.open(p.url, "_blank", "noopener")}><ExternalLink className="h-3.5 w-3.5" /></Button>
                </div>
                <div className="flex gap-3 text-xs">
                  <button className="text-primary hover:underline flex items-center gap-1" disabled={!!busy} onClick={() => run(`c${p.id}`, { action: "check", id: p.id })}>
                    <RefreshCw className={`h-3 w-3 ${busy === `c${p.id}` ? "animate-spin" : ""}`} /> Check for payment
                  </button>
                  <button className="text-muted-foreground hover:text-red-600" disabled={!!busy} onClick={() => run(`x${p.id}`, { action: "cancel", id: p.id })}>Cancel link</button>
                </div>
              </div>
            ))}
            {topup ? (
              <div className="flex items-end gap-2">
                <div className="w-32"><label className="text-xs text-muted-foreground">Amount (£)</label><Input type="number" step="0.01" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
                <Button disabled={!!busy} onClick={() => run("make", { action: "topup_link", client_id: client.id, service_id: serviceId, amount: Number(amount) })}>
                  {busy === "make" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Make link"}
                </Button>
              </div>
            ) : !pending.length && balance >= 1 && (
              <Button disabled={!!busy} onClick={() => run("make", { action: "invoice_link", invoice_id: invoice.id })}>
                {busy === "make" ? <Loader2 className="h-4 w-4 animate-spin" /> : `Make a link for ${money(balance)}`}
              </Button>
            )}
            <p className="text-[11px] text-muted-foreground">Send the link by email or text, or open it to type in a card over the phone. {invoice ? "Customers can also pay from the client portal." : ""}</p>
          </>
        )}
        {list.filter((p) => p.status !== "pending").length > 0 && (
          <div className="text-xs space-y-0.5 border-t border-border pt-2">
            {list.filter((p) => p.status !== "pending").slice(0, 6).map((p) => (
              <p key={p.id} className="flex gap-2"><span className={STATUS[p.status]}>{p.status}</span><span>{money(p.paid_amount || p.amount)}</span>
                <span className="text-muted-foreground">{new Date(p.paid_at || p.created_date).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</span></p>
            ))}
          </div>
        )}
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </div>
  );
}

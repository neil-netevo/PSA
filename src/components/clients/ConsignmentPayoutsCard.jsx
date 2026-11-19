import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Landmark, CheckCircle2, Loader2, Clock, PoundSterling } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ConsignmentPayoutsCard({ client, controls = null, collapsed = false }) {
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [markingId, setMarkingId] = useState(null);
  const [payForm, setPayForm] = useState({});

  const load = () => {
    if (!client?.id) return;
    setLoading(true);
    base44.entities.ConsignmentPayout.filter({ client_id: client.id }, "-created_date", 200)
      .then(setPayouts)
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [client?.id]);

  const pending = payouts.filter(p => p.status === "Pending");
  const paid = payouts.filter(p => p.status === "Paid");
  const totalPending = pending.reduce((s, p) => s + (p.payout_amount || 0), 0);
  const totalPaid = paid.reduce((s, p) => s + (p.payout_amount || 0), 0);

  const startMark = (p) => {
    setMarkingId(p.id);
    setPayForm({
      paid_date: new Date().toISOString().split("T")[0],
      payment_method: "Bank Transfer",
      payment_reference: client?.consignment_payment_reference || "",
    });
  };

  const confirmMark = async (p) => {
    await base44.entities.ConsignmentPayout.update(p.id, {
      status: "Paid",
      paid_date: payForm.paid_date,
      payment_method: payForm.payment_method,
      payment_reference: payForm.payment_reference,
    });
    setMarkingId(null);
    setPayForm({});
    load();
  };

  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <div className={`flex items-center justify-between ${collapsed ? "" : "mb-3"}`}>
        <div className="flex items-center gap-2">
          {controls}
          <Landmark className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold text-foreground">Consignment Payouts</h3>
        </div>
        <div className="flex gap-3 text-xs">
          <span className="text-amber-600 font-medium">Pending: £{totalPending.toFixed(2)}</span>
          <span className="text-green-600 font-medium">Paid: £{totalPaid.toFixed(2)}</span>
        </div>
      </div>
      {!collapsed && (<>

      {loading ? (
        <div className="flex items-center justify-center py-6">
          <Loader2 className="h-5 w-5 text-muted-foreground animate-spin" />
        </div>
      ) : payouts.length === 0 ? (
        <p className="text-xs text-muted-foreground italic py-4 text-center">No consignment payouts recorded for this client.</p>
      ) : (
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {payouts.map(p => (
            <div key={p.id} className={`rounded-lg border p-3 ${p.status === "Pending" ? "bg-amber-50 border-amber-200" : "bg-green-50 border-green-200"}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-foreground truncate">{p.product_name || "—"}</span>
                    <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${p.status === "Pending" ? "bg-amber-200 text-amber-800" : "bg-green-200 text-green-800"}`}>
                      {p.status === "Pending" ? <Clock className="h-3 w-3 inline mr-0.5" /> : <CheckCircle2 className="h-3 w-3 inline mr-0.5" />}
                      {p.status}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Sale {p.sale_number || "—"} · Qty {p.quantity || 1} · Sell £{(p.sell_price || 0).toFixed(2)}
                    {p.fee_amount > 0 && <> · Fee £{p.fee_amount.toFixed(2)}</>}
                  </p>
                  {p.status === "Paid" && (
                    <p className="text-xs text-green-600 mt-0.5">
                      Paid {p.paid_date ? new Date(p.paid_date).toLocaleDateString("en-GB") : "—"}
                      {p.payment_method && <> · {p.payment_method}</>}
                      {p.payment_reference && <> · Ref: {p.payment_reference}</>}
                    </p>
                  )}
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-sm font-bold text-foreground flex items-center gap-0.5">
                    <PoundSterling className="h-3.5 w-3.5" />{(p.payout_amount || 0).toFixed(2)}
                  </p>
                </div>
              </div>
              {p.status === "Pending" && (
                <>
                  {markingId === p.id ? (
                    <div className="mt-2 pt-2 border-t border-amber-200 space-y-2">
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="text-[10px] text-muted-foreground block">Paid Date</label>
                          <Input type="date" value={payForm.paid_date || ""} onChange={e => setPayForm(f => ({ ...f, paid_date: e.target.value }))} className="h-7 text-xs" />
                        </div>
                        <div>
                          <label className="text-[10px] text-muted-foreground block">Method</label>
                          <select value={payForm.payment_method || ""} onChange={e => setPayForm(f => ({ ...f, payment_method: e.target.value }))} className="w-full h-7 text-xs bg-background border border-input rounded px-1">
                            {["Bank Transfer", "Cash", "Cheque", "Other"].map(m => <option key={m}>{m}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] text-muted-foreground block">Reference</label>
                          <Input value={payForm.payment_reference || ""} onChange={e => setPayForm(f => ({ ...f, payment_reference: e.target.value }))} className="h-7 text-xs" placeholder="Optional" />
                        </div>
                      </div>
                      <div className="flex gap-2 justify-end">
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setMarkingId(null); setPayForm({}); }}>Cancel</Button>
                        <Button size="sm" className="h-7 text-xs bg-green-600 hover:bg-green-700" onClick={() => confirmMark(p)}>Confirm Paid</Button>
                      </div>
                    </div>
                  ) : (
                    <Button size="sm" variant="outline" className="h-7 text-xs mt-2 w-full border-green-300 text-green-700 hover:bg-green-50" onClick={() => startMark(p)}>
                      <CheckCircle2 className="h-3 w-3 mr-1" /> Mark as Paid
                    </Button>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}
      </>)}
    </div>
  );
}
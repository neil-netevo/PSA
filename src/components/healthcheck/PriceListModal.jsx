import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";

function Row({ item, onChange, unit }) {
  return (
    <div className="grid grid-cols-[1fr_110px] gap-2 items-start border-b border-border pb-3">
      <div className="space-y-1.5">
        <Input className="h-8 text-sm font-medium" value={item.name} onChange={e => onChange({ ...item, name: e.target.value })} />
        <textarea className="w-full rounded-md bg-background border border-input text-xs px-2 py-1.5" rows={2} value={item.description} onChange={e => onChange({ ...item, description: e.target.value })} />
      </div>
      <div>
        <Input type="number" step="0.01" min="0" className="h-8 text-sm" value={item.price} onChange={e => onChange({ ...item, price: e.target.value })} />
        <p className="text-[11px] text-muted-foreground mt-1">{unit}</p>
      </div>
    </div>
  );
}

/** Admin / manager: prices the Cyber Essentials draft quote uses. */
export default function PriceListModal({ onClose }) {
  const [list, setList] = useState(null);
  const [bookingUrl, setBookingUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { base44.functions.invoke("healthCheckAdmin", { action: "price_list" }).then(r => { setList(r.data.price_list); setBookingUrl(r.data.booking_url || ""); }).catch(e => setError(errOf(e))); }, []);
  const save = async () => {
    setBusy(true); setError("");
    try { await base44.functions.invoke("healthCheckAdmin", { action: "save_price_list", price_list: list, booking_url: bookingUrl }); onClose(); } catch (e) { setError(errOf(e)); }
    setBusy(false);
  };
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="font-semibold">Cyber Essentials check: booking link and quote prices</h2>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!list ? <Loader2 className="h-4 w-4 animate-spin" /> : (
            <>
              <div className="border-b border-border pb-3">
                <p className="text-xs font-semibold text-muted-foreground mb-2">Booking link on the result page and email</p>
                <Input className="h-8 text-sm" placeholder="https://… (Calendly, Microsoft Bookings, etc.)" value={bookingUrl} onChange={e => setBookingUrl(e.target.value)} />
                <p className="text-[11px] text-muted-foreground mt-1">Shown as "Book your free call". Leave blank to show your company phone number instead.</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">Managed service (quantity = computers, or staff)</p>
                <Row item={list.managed} unit="per user per month" onChange={v => setList(l => ({ ...l, managed: { ...l.managed, ...v } }))} />
              </div>
              <div className="space-y-3">
                <p className="text-xs font-semibold text-muted-foreground">One-off work, added only when an area has a "No" answer</p>
                {Object.entries(list.gaps).map(([k, item]) => (
                  <Row key={k} item={item} unit="one-off" onChange={v => setList(l => ({ ...l, gaps: { ...l.gaps, [k]: v } }))} />
                ))}
              </div>
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">Optional, off by default (ticked per quote)</p>
                <Row item={list.ce_prep} unit="one-off" onChange={v => setList(l => ({ ...l, ce_prep: v }))} />
              </div>
            </>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
        <div className="p-4 border-t border-border flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={!list || busy}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}Save prices</Button>
        </div>
      </div>
    </div>
  );
}

import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { ClipboardList, CheckCircle2, Loader2, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function IntakeFormViewer({ ticketId, ticket, client, asset, onRequestSign }) {
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    if (!ticketId) { setLoading(false); return; }
    base44.entities.IntakeForm.filter({ ticket_id: ticketId }, "-created_date", 1)
      .then(results => { setForm(results[0] || null); setLoading(false); });
  };

  useEffect(() => { load(); }, [ticketId]);

  if (loading) return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
      <Loader2 className="h-4 w-4 animate-spin" /> Loading intake form...
    </div>
  );

  if (!form) return (
    <div className="rounded-lg border border-dashed border-border p-6 text-center space-y-3">
      <ClipboardList className="h-8 w-8 text-muted-foreground mx-auto" />
      <div>
        <p className="text-sm font-medium text-foreground">No intake form signed yet</p>
        <p className="text-xs text-muted-foreground mt-0.5">Collect the customer's signature for this Workshop Repair</p>
      </div>
      <Button size="sm" onClick={onRequestSign} className="bg-blue-600 hover:bg-blue-700 gap-1.5">
        <PenLine className="h-3.5 w-3.5" /> Get Customer Signature
      </Button>
    </div>
  );

  const accessories = form.accessories || {};
  const accList = [...(accessories.bags || []), ...(accessories.bag ? [accessories.bag] : []), ...(accessories.accessories || [])].filter(Boolean);

  return (
    <div className="space-y-4">
      {/* Signed banner */}
      <div className="flex items-center gap-2 px-3 py-2 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/30 rounded-lg">
        <CheckCircle2 className="h-4 w-4 text-green-600 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-green-700 dark:text-green-400">Intake form signed</p>
          <p className="text-xs text-green-600 dark:text-green-500">
            Signed by {form.customer_name || "customer"} · {form.staff_name ? `Staff: ${form.staff_name} · ` : ""}
            {form.signed_at ? new Date(form.signed_at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : ""}
          </p>
        </div>
        <Button size="sm" variant="outline" className="text-xs h-7 flex-shrink-0" onClick={onRequestSign}>
          Re-sign
        </Button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Customer Name</p>
          <p className="text-foreground">{form.customer_name || "—"}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Device</p>
          <p className="text-foreground">{form.device_description || "—"}</p>
        </div>
        {accList.length > 0 && (
          <div className="col-span-2">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Items Left</p>
            <div className="flex flex-wrap gap-1">
              {accList.map((a, i) => (
                <span key={i} className="text-xs px-2 py-0.5 rounded-full bg-muted border border-border text-foreground">{a}</span>
              ))}
            </div>
          </div>
        )}
        {form.reported_issue && (
          <div className="col-span-2">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Reported Issue</p>
            <p className="text-foreground text-xs bg-muted/50 rounded px-2 py-1.5">{form.reported_issue}</p>
          </div>
        )}
      </div>

      {/* Signature image */}
      {form.customer_signature && (
        <div>
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Signature</p>
          <div className="border border-border rounded-lg bg-white p-2 inline-block">
            <img src={form.customer_signature} alt="Customer signature" className="max-h-24 max-w-full" />
          </div>
        </div>
      )}
    </div>
  );
}
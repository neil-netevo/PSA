import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Activity } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PlanBadge({ plan }) {
  return plan === "included"
    ? <span className="px-1.5 py-0.5 rounded border text-[11px] whitespace-nowrap bg-primary/10 text-primary border-primary/30">Managed (included)</span>
    : <span className="px-1.5 py-0.5 rounded border text-[11px] whitespace-nowrap bg-violet-500/10 text-violet-700 border-violet-500/30">Add-on</span>;
}

/** Daily IT service status email for one client: included with managed services, otherwise an add-on. */
export default function ClientStatusEmailCard({ client, canEdit, controls = null, collapsed = false }) {
  const [sub, setSub] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const managed = client.status === "Active" && client.client_type === "Managed Services";

  const load = () => base44.entities.StatusReportSubscription.filter({ client_id: client.id }).then(r => setSub(r[0] || null)).catch(() => setSub(null));
  // The managed-services rule runs on the server when the client is saved, so look again shortly after.
  useEffect(() => { load(); const t = setTimeout(load, 2500); return () => clearTimeout(t); }, [client.id, client.client_type, client.status, client.email]);

  const turnOn = async () => {
    setBusy(true);
    try {
      const r = await base44.functions.invoke("serviceStatus", { action: "enable_for_client", client_id: client.id });
      if (r.data?.error) alert(r.data.error);
    } catch (e) { alert(e.message); }
    setBusy(false); load();
  };
  const pause = async () => {
    if (!confirm("Pause the daily status email for this client?")) return;
    await base44.entities.StatusReportSubscription.update(sub.id, { enabled: false, last_result: "Paused by staff" });
    load();
  };

  if (sub === undefined) return null;
  const on = sub && sub.enabled !== false;
  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <div className={`flex items-center gap-2 ${collapsed ? "" : "mb-3"}`}>
        {controls}
        <Activity className="h-4 w-4 text-muted-foreground" />
        <h3 className="text-sm font-semibold text-foreground">Service status email</h3>
        {collapsed && sub && <span className={`ml-auto text-xs ${on ? "text-emerald-700" : "text-muted-foreground"}`}>{on ? "On" : "Paused"}</span>}
      </div>
      {!collapsed && <div className="space-y-2 text-sm">
        {on ? (
          <>
            <p className="flex items-center gap-2 flex-wrap"><span className="text-emerald-700 font-medium">On</span><PlanBadge plan={sub.plan} /></p>
            <p className="text-xs text-muted-foreground">8am each working day to {(sub.recipients || []).join(", ") || "nobody yet"}</p>
          </>
        ) : (
          <>
            <p className="flex items-center gap-2 flex-wrap"><span className="text-muted-foreground font-medium">{sub ? "Paused" : "Off"}</span>{managed && <PlanBadge plan="included" />}</p>
            <p className="text-xs text-muted-foreground">
              {managed ? "Included with managed services." : "Daily Microsoft 365, Google, Xero, Sage and other outage summary. Available as an add-on."}
              {sub?.last_result && sub.last_result !== "Paused by staff" ? ` ${sub.last_result}` : ""}
            </p>
          </>
        )}
        <div className="flex items-center gap-2 pt-1 flex-wrap">
          {canEdit && !on && (
            <Button size="sm" variant="outline" disabled={busy || !client.email} title={client.email ? "" : "Add an email address first"} onClick={turnOn}>
              {busy ? "Turning on…" : managed ? "Turn on (included)" : "Add as add-on"}
            </Button>
          )}
          {canEdit && on && <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={pause}>Pause</Button>}
          <Link to="/service-status" className="text-xs text-primary hover:underline">Recipients and services</Link>
        </div>
      </div>}
    </div>
  );
}

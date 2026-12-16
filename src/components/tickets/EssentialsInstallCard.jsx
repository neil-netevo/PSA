import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Copy, Check, Loader2, MonitorSmartphone, CheckCircle2 } from "lucide-react";

const errMsg = (e) => e?.response?.data?.error || e?.message || String(e);

/**
 * Ticket sidebar: "Install Netevo Essentials" on the customer's device while it's with us.
 * Ticking it puts the client on Essentials (unless a plan they have already includes NetLock) and
 * makes a 7-day install link to open on the device. Results come back from the installer.
 */
export default function EssentialsInstallCard({ ticket, onTicketChange }) {
  const [dep, setDep] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");
  const on = !!ticket.install_essentials;

  const loadDep = async (id = ticket.essentials_deployment_id) => {
    if (!id) { setDep(null); return; }
    const r = await base44.functions.invoke("agentDeploy", { action: "status", client_id: ticket.client_id }).catch(() => null);
    setDep((r?.data?.links || []).find((l) => l.id === id) || null);
  };
  useEffect(() => { loadDep(); }, [ticket.essentials_deployment_id]);
  useEffect(() => {
    if (!dep || dep.devices?.some((d) => d.netlock === "installed" || d.netlock === "already_installed")) return;
    const t = setInterval(() => loadDep(), 20000);
    return () => clearInterval(t);
  }, [dep?.id, dep?.devices?.length]);

  const toggle = async (v) => {
    setErr("");
    await base44.entities.Ticket.update(ticket.id, { install_essentials: v }).catch(() => {});
    onTicketChange?.({ install_essentials: v });
  };

  // reinstall: a fresh link for a PC that already has it (failed or broken install). If the plan's
  // devices are all in use it still works, but only for the PCs already counted.
  const makeLink = async (reinstall = false) => {
    setBusy(true); setErr("");
    try {
      const r = await base44.functions.invoke("managedServices", { action: "essentials_for_ticket", ticket_id: ticket.id });
      if (r.data?.error) throw new Error(r.data.error);
      const made = await base44.functions.invoke("agentDeploy", {
        action: "create", client_id: ticket.client_id, service_id: r.data.service?.id, netlock: true, threatdown: !!r.data.plan?.threatdown,
        label: `${reinstall ? "Reinstall: " : ""}Ticket ${ticket.ticket_number || ""}`.trim(), expires_days: 7, max_uses: 3, reinstall: true,
      });
      if (made.data?.error || made.data?.success === false) throw new Error(made.data?.error || "Could not make the install link");
      await base44.functions.invoke("managedServices", { action: "attach_deployment", service_id: r.data.service.id, deployment_id: made.data.link.id });
      await base44.entities.Ticket.update(ticket.id, { install_essentials: true, essentials_deployment_id: made.data.link.id });
      onTicketChange?.({ install_essentials: true, essentials_deployment_id: made.data.link.id });
      setDep(made.data.link);
      if (made.data.warning) setErr(made.data.warning);
    } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  };

  const copy = (k, text) => { navigator.clipboard?.writeText(text); setCopied(k); setTimeout(() => setCopied(""), 1500); };
  const installed = (dep?.devices || []).filter((d) => d.netlock === "installed" || d.netlock === "already_installed");

  if (!ticket.client_id) return null;
  return (
    <div className="p-4">
      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
        <MonitorSmartphone className="h-3 w-3" /> Netevo Essentials
      </p>
      <label className="flex items-start gap-2 text-sm cursor-pointer">
        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={on} onChange={(e) => toggle(e.target.checked)} />
        <span>Install on this device<span className="block text-[11px] text-muted-foreground">Free remote support: our tray icon, help on request, remote control only with the customer's OK.</span></span>
      </label>
      {on && (
        <div className="mt-2 space-y-2">
          {!dep ? (
            <Button size="sm" variant="outline" className="w-full" disabled={busy} onClick={() => makeLink()}>
              {busy ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> Setting up…</> : "Get the installer link"}
            </Button>
          ) : (
            <>
              {installed.length > 0 ? (
                <p className="text-xs text-emerald-700 flex items-start gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  Installed on {installed.map((d) => d.hostname).join(", ")}</p>
              ) : (
                <p className="text-xs text-muted-foreground">Open this link on the customer's PC, download and run it. It works for 7 days. This updates when it's installed.</p>
              )}
              <div className="flex gap-1.5">
                <input readOnly value={dep.page} className="flex-1 min-w-0 h-8 rounded border border-input bg-muted/40 px-2 text-[11px]" onFocus={(e) => e.target.select()} />
                <Button size="sm" variant="outline" className="h-8 px-2" onClick={() => copy("link", dep.page)}>{copied === "link" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}</Button>
              </div>
              <button className="text-[11px] text-primary hover:underline" onClick={() => copy("cmd", dep.oneLiner)}>{copied === "cmd" ? "Copied" : "Copy PowerShell one-liner instead"}</button>
              {dep.problem && <p className="text-[11px] text-amber-700">{dep.problem}</p>}
              <Button size="sm" variant="outline" className="w-full h-7 text-xs" disabled={busy} onClick={() => makeLink(true)}>
                {busy ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> Making a new link…</> : dep.problem ? "Make a new link" : "Reinstall (new link)"}
              </Button>
            </>
          )}
          {err && <p className="text-[11px] text-red-600">{err}</p>}
        </div>
      )}
    </div>
  );
}

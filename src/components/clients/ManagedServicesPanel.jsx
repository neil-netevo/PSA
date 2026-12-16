import { useEffect, useState } from "react";
import { RenewalModal, ScheduledNote } from "@/components/clients/RenewalActions";
import CardPaymentModal from "@/components/payments/CardPaymentModal";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import LegacyToolsPicker from "@/components/clients/LegacyToolsPicker";
import QuietHoursNotice, { useQuietHours, sentText } from "@/components/shared/QuietHoursNotice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Plus, Loader2, CheckCircle2, Circle, AlertTriangle, XCircle, Clock, Mail, Usb, RefreshCw, X, MinusCircle,
} from "lucide-react";

export const KIND_LABEL = { managed: "Managed service", essentials: "Netevo Essentials", payg: "Pay-as-you-go remote" };
export const STATUS = {
  pending: ["Pending", "bg-muted text-muted-foreground border-border"],
  setting_up: ["Setting up", "bg-amber-500/10 text-amber-700 border-amber-500/30"],
  awaiting_install: ["Awaiting install", "bg-blue-500/10 text-blue-700 border-blue-500/30"],
  active: ["Active", "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"],
  renewal_due: ["Renewal due", "bg-orange-500/10 text-orange-700 border-orange-500/30"],
  ended: ["Ended", "bg-muted text-muted-foreground border-border"],
};
const STEP_ICON = {
  done: <CheckCircle2 className="h-4 w-4 text-emerald-600" />,
  waiting: <Clock className="h-4 w-4 text-blue-600" />,
  action: <AlertTriangle className="h-4 w-4 text-amber-600" />,
  failed: <XCircle className="h-4 w-4 text-red-600" />,
  skipped: <MinusCircle className="h-4 w-4 text-muted-foreground" />,
  pending: <Circle className="h-4 w-4 text-muted-foreground" />,
};
const fmtDate = (d) => d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
const money = (n) => `£${Number(n || 0).toFixed(2)}`;
export const StatusBadge = ({ status }) => {
  const [l, c] = STATUS[status] || STATUS.pending;
  return <span className={`px-1.5 py-0.5 rounded border text-[11px] whitespace-nowrap ${c}`}>{l}</span>;
};

const call = async (payload) => {
  const r = await base44.functions.invoke("managedServices", payload);
  if (r.data?.error) throw new Error(r.data.error);
  return r.data;
};
const deploy = async (payload) => {
  const r = await base44.functions.invoke("agentDeploy", payload);
  if (r.data?.error || r.data?.success === false) throw new Error(r.data?.error || "Could not make the install link");
  return r.data;
};
const useLegacy = (plan) => {
  const [mode, setMode] = useState(plan?.remove_tools?.length ? (plan.remove_mode || "check") : "off");
  const [selected, setSelected] = useState(plan?.remove_tools || []);
  const [authorised, setAuthorised] = useState(false);
  const payload = mode === "off" || !selected.length ? {} : { legacy_mode: mode, legacy_tools: selected, legacy_authorised: mode === "remove" ? authorised : undefined };
  const blocked = mode === "remove" && !authorised;
  return { mode, setMode, selected, setSelected, authorised, setAuthorised, payload, blocked };
};
const errMsg = (e) => e?.response?.data?.error || e?.message || String(e);

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-xl w-full max-w-lg max-h-[90vh] overflow-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <h3 className="font-semibold text-foreground">{title}</h3>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-4">{children}</div>
      </div>
    </div>
  );
}

/** Put the client on a plan. Shared by the client page and the Managed Services page. */
export function AddServiceModal({ client, plans, onClose, onAdded }) {
  const [productId, setProductId] = useState(plans[0]?.id || "");
  const p = plans.find(x => x.id === productId);
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState("");
  const [start, setStart] = useState(new Date().toLocaleDateString("sv-SE"));
  const [mode, setMode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { setPrice(p ? String(p.price) : ""); setMode(p?.plan?.payg_default_mode || ""); }, [productId]);

  const add = async () => {
    setBusy(true); setErr("");
    try {
      const r = await call({ action: "add", client_id: client.id, product_id: productId, quantity: qty, unit_price: price, start_date: start, payg_mode: mode || undefined });
      onAdded(r.service);
    } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  };

  if (!plans.length) {
    return (
      <Modal title="Add a service" onClose={onClose}>
        <p className="text-sm text-muted-foreground">No service plans yet. Open a service product, tick <b>This is a service plan</b> in its Service plan section, and save it.</p>
        <Link to="/products" className="text-sm text-primary hover:underline">Go to Products</Link>
      </Modal>
    );
  }
  const plan = p?.plan || {};
  return (
    <Modal title={`Add a service for ${client.company_name || client.first_name || "this client"}`} onClose={onClose}>
      <div>
        <label className="text-xs font-medium text-muted-foreground mb-1 block">Plan</label>
        <select value={productId} onChange={e => setProductId(e.target.value)} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">
          {plans.map(x => <option key={x.id} value={x.id}>{x.name} ({KIND_LABEL[x.plan.kind]})</option>)}
        </select>
        {p && (
          <p className="text-[11px] text-muted-foreground mt-1">
            Includes: {[plan.netlock && "NetLock RMM", plan.threatdown && "ThreatDown", plan.status_email && plan.kind === "managed" && "status email", plan.monthly_report && plan.kind === "managed" && "monthly report", plan.contract_template_id && "contract"].filter(Boolean).join(", ") || "nothing extra"}
            {plan.netlock_policy ? ` · NetLock policy ${plan.netlock_policy}` : ""}
          </p>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {plan.per !== "client" && plan.kind !== "payg" && (
          <div><label className="text-xs font-medium text-muted-foreground mb-1 block">Devices / users{plan.max_devices ? ` (max ${plan.max_devices})` : ""}</label><Input type="number" min={1} max={plan.max_devices || undefined} value={qty} onChange={e => setQty(e.target.value)} /></div>
        )}
        {plan.kind === "managed" && (
          <div><label className="text-xs font-medium text-muted-foreground mb-1 block">Price each (ex VAT)</label><Input type="number" step="0.01" value={price} onChange={e => setPrice(e.target.value)} /></div>
        )}
        <div><label className="text-xs font-medium text-muted-foreground mb-1 block">Start</label><Input type="date" value={start} onChange={e => setStart(e.target.value)} /></div>
      </div>
      {plan.kind === "payg" && (
        <div className="flex gap-2">
          {[["prepaid", "Prepaid credit"], ["pay_after", "Pay after each job"]].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setMode(k)} className={`flex-1 rounded-lg border p-2 text-sm ${mode === k ? "border-primary bg-primary/5" : "border-border"}`}>{l}</button>
          ))}
        </div>
      )}
      <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground space-y-1">
        <p className="font-medium text-foreground">What happens now</p>
        <p>{plan.kind === "managed" ? "The client becomes a Managed Services client, " : ""}{plan.netlock ? "their NetLock tenant is created or found, " : ""}{plan.threatdown ? "their ThreatDown site is found and linked (if they haven't got one, the checklist has a button to create it), " : ""}{plan.contract_template_id ? "a draft contract is made, " : ""}{plan.kind === "managed" && Number(price) > 0 && plan.frequency !== "None" ? "and a billing schedule is made but left switched off for you to check." : "and the setup checklist is shown."}</p>
        <p>Nothing is sent to the client until you choose to email the install link.</p>
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={add} disabled={busy || !productId}>{busy ? <><Loader2 className="h-4 w-4 animate-spin mr-1.5" /> Setting up…</> : "Add and set up"}</Button>
      </div>
    </Modal>
  );
}

/** Plan full? Then a new link is for reinstalling on the devices it already counts. */
const reinstallInfo = (service) => {
  const u = service?.device_usage;
  return u && u.allowed != null && u.used >= u.allowed && u.used > 0 ? u : null;
};
function ReinstallNote({ u }) {
  if (!u) return null;
  return <p className="text-xs rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-600/40 text-amber-800 dark:text-amber-300 p-2">
    The plan is full ({u.used} of {u.allowed}), so this is a <b>reinstall</b> for {u.devices.join(", ")}. It works on at most {u.used} PC{u.used === 1 ? "" : "s"}; a different PC would put the plan over its limit.
  </p>;
}

function EmailInstallModal({ client, service, plan, tools, onClose, onDone }) {
  const lg = useLegacy(plan);
  const [to, setTo] = useState(client.email || "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const qh = useQuietHours();
  const [sendNow, setSendNow] = useState(false);
  const re = reinstallInfo(service);
  const send = async () => {
    setBusy(true); setErr("");
    try {
      const made = await deploy({ action: "create", client_id: client.id, service_id: service.id, netlock: plan.netlock, threatdown: plan.threatdown, label: `${re ? "Reinstall: " : ""}${service.plan_name}`, ...(re ? { reinstall: true } : {}), ...lg.payload });
      const sent = await deploy({ action: "email", deployment_id: made.link.id, to, message, ...(qh?.quiet && sendNow ? { _skip_quiet_hours: true } : {}) });
      const r = await call({ action: "attach_deployment", service_id: service.id, deployment_id: made.link.id });
      onDone(r.service, [sent.queued ? sentText(sent) : "", made.warning].filter(Boolean).join(" "));
    } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  };
  return (
    <Modal title="Email the install link" onClose={onClose}>
      <p className="text-sm text-muted-foreground">The client gets a link to a page with one Download button. It installs {[plan.netlock && "NetLock RMM", plan.threatdown && "ThreatDown"].filter(Boolean).join(" and ")} and works for 14 days.</p>
      <ReinstallNote u={re} />
      <div><label className="text-xs font-medium text-muted-foreground mb-1 block">Send to (separate several with commas)</label><Input value={to} onChange={e => setTo(e.target.value)} /></div>
      <div><label className="text-xs font-medium text-muted-foreground mb-1 block">Message (optional)</label>
        <textarea value={message} onChange={e => setMessage(e.target.value)} rows={3} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" /></div>
      <LegacyToolsPicker tools={tools} selected={lg.selected} onSelected={lg.setSelected} mode={lg.mode} onMode={lg.setMode} authorised={lg.authorised} onAuthorised={lg.setAuthorised} compact />
      <QuietHoursNotice qh={qh} sendNow={sendNow} onSendNow={setSendNow} />
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={send} disabled={busy || !to.trim() || lg.blocked}>{busy ? <><Loader2 className="h-4 w-4 animate-spin mr-1.5" /> Sending…</> : qh?.quiet && !sendNow ? `Send at ${qh.until}` : qh?.quiet ? "Send now" : "Send"}</Button>
      </div>
    </Modal>
  );
}

/** Move this client's PCs from ClickIT's old NetLock server to ours (a transfer install link). */
function TransferModal({ client, service, plan, tools, onClose, onDone }) {
  const lg = useLegacy(plan);
  const [link, setLink] = useState(null);
  const [to, setTo] = useState(client.email || "");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState("");
  const qh = useQuietHours();
  const [sendNow, setSendNow] = useState(false);
  const make = async () => {
    setBusy("make"); setErr("");
    try {
      const made = await deploy({ action: "create", transfer: true, client_id: client.id, service_id: service.id, threatdown: !!plan.threatdown, label: `Move from ClickIT: ${service.plan_name}`, ...lg.payload });
      const r = await call({ action: "attach_deployment", service_id: service.id, deployment_id: made.link.id });
      setLink(made.link); onDone(r.service, made.warning);
    } catch (e) { setErr(errMsg(e)); }
    setBusy("");
  };
  const copy = async (k, text) => { await navigator.clipboard.writeText(text).catch(() => {}); setCopied(k); setTimeout(() => setCopied(""), 1500); };
  const email = async () => {
    setBusy("email"); setErr(""); setNote("");
    try { const r = await deploy({ action: "email", deployment_id: link.id, to, ...(qh?.quiet && sendNow ? { _skip_quiet_hours: true } : {}) }); setNote(sentText(r)); }
    catch (e) { setErr(errMsg(e)); }
    setBusy("");
  };
  return (
    <Modal title="Move PCs from ClickIT NetLock" onClose={onClose}>
      <p className="text-sm text-muted-foreground">
        On each PC that has ClickIT's NetLock agent, this removes it and installs ours in its place{plan.threatdown ? ", then adds ThreatDown" : ""}.
        PCs already on ours are left alone. Moved PCs are authorized automatically, and you get a notification if a move fails.
      </p>
      {!link ? (<>
        <LegacyToolsPicker tools={tools} selected={lg.selected} onSelected={lg.setSelected} mode={lg.mode} onMode={lg.setMode} authorised={lg.authorised} onAuthorised={lg.setAuthorised} compact />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={make} disabled={!!busy || lg.blocked}>{busy ? <><Loader2 className="h-4 w-4 animate-spin mr-1.5" /> Making link…</> : "Make transfer link"}</Button>
        </div>
      </>) : (
        <div className="space-y-3">
          <div className="rounded-lg border border-border p-3 space-y-2">
            <p className="text-sm font-medium">No one at the PCs: push it from ClickIT's console</p>
            <p className="text-xs text-muted-foreground">In ClickIT's NetLock console, select the PCs, open <b>Run Command</b>, choose PowerShell and paste this.</p>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => copy("script", link.script)}>{copied === "script" ? "Copied" : "Copy script for old console"}</Button>
          </div>
          <div className="rounded-lg border border-border p-3 space-y-2">
            <p className="text-sm font-medium">Someone at the PC: send the link</p>
            <div className="flex gap-1.5">
              <Input className="h-8 text-sm" value={to} onChange={e => setTo(e.target.value)} placeholder="customer@example.com" />
              <Button size="sm" className="h-8" disabled={!to.trim() || !!busy} onClick={email}>{busy === "email" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <><Mail className="h-3.5 w-3.5 mr-1" /> Email</>}</Button>
            </div>
            <QuietHoursNotice qh={qh} sendNow={sendNow} onSendNow={setSendNow} />
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => copy("link", link.page)}>{copied === "link" ? "Copied" : "Copy link"}</Button>
          </div>
          {note && <p className="text-sm text-emerald-700">{note}</p>}
          <p className="text-xs text-muted-foreground">The link works for 14 days. Progress for each PC shows under Security → Deploy agents.</p>
          <div className="flex justify-end"><Button variant="outline" onClick={onClose}>Done</Button></div>
        </div>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
    </Modal>
  );
}

function UsbModal({ client, service, plan, tools, onClose, onDone }) {
  const lg = useLegacy(plan);
  const [arm, setArm] = useState(false);
  const [busy, setBusy] = useState(false);
  const re = reinstallInfo(service);
  const [err, setErr] = useState("");
  const make = async () => {
    setBusy(true); setErr("");
    try {
      const made = await deploy({ action: "create", kind: "usb", client_id: client.id, service_id: service.id, netlock: plan.netlock, threatdown: plan.threatdown, label: `${re ? "Reinstall " : ""}USB: ${service.plan_name}`, ...(re ? { reinstall: true } : {}), ...lg.payload });
      const r = await call({ action: "attach_deployment", service_id: service.id, deployment_id: made.link.id });
      window.location.href = `${made.link.page}&f=usb${arm ? "&arm=1" : ""}`;
      onDone(r.service, made.warning);
    } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  };
  return (
    <Modal title="Save to USB" onClose={onClose}>
      <p className="text-sm text-muted-foreground">Downloads one zip with the installers and an <b>Install</b> file to double-click. Unzip it onto a USB stick and run it on each PC. The PC still needs internet for the agents to register.</p>
      <ReinstallNote u={re} />
      <ul className="text-xs text-muted-foreground list-disc pl-5 space-y-1">
        <li>Size: about {(plan.threatdown ? 90 : 0) + (plan.netlock ? 40 : 0)} MB{arm ? ", double with ARM" : ""}. It's built as it downloads, so give it a minute.</li>
        <li>New PCs from it are approved automatically for 7 days. After that they wait for approval in NetLock, so a lost stick can't quietly add devices.</li>
        <li>For staff only. Don't give the files to the client.</li>
      </ul>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={arm} onChange={e => setArm(e.target.checked)} /> Also include ARM PCs (Surface Pro X and similar)</label>
      <LegacyToolsPicker tools={tools} selected={lg.selected} onSelected={lg.setSelected} mode={lg.mode} onMode={lg.setMode} authorised={lg.authorised} onAuthorised={lg.setAuthorised} compact />
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={make} disabled={busy || lg.blocked}>{busy ? <><Loader2 className="h-4 w-4 animate-spin mr-1.5" /> Preparing…</> : <><Usb className="h-4 w-4 mr-1.5" /> Download package</>}</Button>
      </div>
    </Modal>
  );
}

function RemoveServiceModal({ service, isAdmin, onClose, onDone }) {
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [reason, setReason] = useState("");
  const [o, setO] = useState({ billing: true, contract: true, status_email: true, client_type: true, uninstall_netlock: false });
  const [confirmText, setConfirmText] = useState("");
  const [result, setResult] = useState(null);
  useEffect(() => { call({ action: "remove_preview", service_id: service.id }).then(setInfo).catch(e => setErr(errMsg(e))); }, [service.id]);
  const tick = (k) => (v) => setO(x => ({ ...x, [k]: v }));
  const remove = async () => {
    setBusy("remove"); setErr("");
    try { const r = await call({ action: "remove", service_id: service.id, reason, options: o }); setResult(r); onDone(r.service); }
    catch (e) { setErr(errMsg(e)); }
    setBusy("");
  };
  const del = async () => {
    if (!confirm(`Delete ${service.plan_name} for this client as added by mistake? Its draft contract and unused billing schedule go too.`)) return;
    setBusy("delete"); setErr("");
    try { await call({ action: "delete", service_id: service.id }); onDone(null, service.id); onClose(); }
    catch (e) { setErr(errMsg(e)); }
    setBusy("");
  };
  const Row = ({ k, label, hint, disabled }) => (
    <label className={`flex items-start gap-2 text-sm ${disabled ? "opacity-50" : "cursor-pointer"}`}>
      <input type="checkbox" className="mt-0.5 h-4 w-4" disabled={disabled} checked={!!o[k]} onChange={e => tick(k)(e.target.checked)} />
      <span>{label}{hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}</span>
    </label>
  );
  const nl = info?.netlock_devices || [];
  const needConfirm = o.uninstall_netlock && nl.length > 0;

  if (result) {
    return (
      <Modal title={`${service.plan_name} removed`} onClose={onClose}>
        {result.done?.length > 0 && <ul className="text-sm space-y-1">{result.done.map((d, i) => <li key={i} className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />{d}</li>)}</ul>}
        {result.todo?.length > 0 && (
          <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-3 text-sm">
            <p className="font-medium text-amber-800 mb-1">Still to do by hand</p>
            <ul className="space-y-1">{result.todo.map((t, i) => <li key={i} className="flex gap-2"><AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />{t}</li>)}</ul>
          </div>
        )}
        <p className="text-xs text-muted-foreground">This is also saved in the service's notes.</p>
        <div className="flex justify-end"><Button onClick={onClose}>Close</Button></div>
      </Modal>
    );
  }
  return (
    <Modal title={`Remove ${service.plan_name}`} onClose={onClose}>
      {!info && !err && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking what's set up…</div>}
      {info && (
        <>
          {info.other_services.length > 0 && <p className="text-xs text-muted-foreground">This client also has: {info.other_services.join(", ")}. Anything they share is left alone.</p>}
          <div className="space-y-2.5">
            {info.billing && <Row k="billing" label={info.billing.active ? `Stop billing (${info.billing.name})` : "Billing is already off"} disabled={!info.billing.active} />}
            {info.contract && <Row k="contract" label={`Cancel contract ${info.contract.number} (${info.contract.status})`} disabled={["Cancelled", "Expired"].includes(info.contract.status)} />}
            {info.links > 0 && <p className="text-sm flex gap-2"><CheckCircle2 className="h-4 w-4 text-muted-foreground mt-0.5" /> Switch off {info.links} install link{info.links > 1 ? "s" : ""}</p>}
            {info.status_email && <Row k="status_email" label="Pause the daily service status email" />}
            {info.client_type && <Row k="client_type" label="Change the client to Break/Fix" hint="Stops the monthly managed report and clears their SLA." />}
            {nl.length > 0 && (
              <Row k="uninstall_netlock" disabled={!isAdmin}
                label={`Uninstall the NetLock agent from ${nl.length} device${nl.length > 1 ? "s" : ""}`}
                hint={`${nl.slice(0, 6).map(d => d.name).join(", ")}${nl.length > 6 ? "…" : ""}. Offline devices uninstall when they next connect. ${isAdmin ? "" : "Admins only."}`} />
            )}
            {info.netlock_shared && <p className="text-xs text-muted-foreground">NetLock stays: another of this client's services uses it.</p>}
            {info.threatdown && <p className="text-xs text-amber-700 flex gap-1.5"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" /> ThreatDown can't be removed from here. You'll get a reminder to uninstall it in OneView and release the licences.</p>}
          </div>
          <div><label className="text-xs font-medium text-muted-foreground mb-1 block">Reason (saved in the notes)</label><Input value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Client cancelled, moving supplier" /></div>
          {needConfirm && (
            <div><label className="text-xs font-medium text-red-700 mb-1 block">Type UNINSTALL to confirm removing the agent</label><Input value={confirmText} onChange={e => setConfirmText(e.target.value)} /></div>
          )}
        </>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex items-center gap-2 pt-1">
        {info?.can_delete && <button className="text-xs text-muted-foreground hover:text-red-600 mr-auto" disabled={!!busy} onClick={del}>{busy === "delete" ? "Deleting…" : "Added by mistake? Delete it instead"}</button>}
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" disabled={!info || !!busy || (needConfirm && confirmText.trim().toUpperCase() !== "UNINSTALL")} onClick={remove}>
            {busy === "remove" ? <><Loader2 className="h-4 w-4 animate-spin mr-1.5" /> Removing…</> : "Remove service"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function LegacyNetlockModal({ service, plan, tools, startMode, onClose, onChange }) {
  const lg = useLegacy({ remove_tools: plan?.remove_tools?.length ? plan.remove_tools : tools.filter(t => t.default_on).map(t => t.id), remove_mode: startMode });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [run, setRun] = useState(null);
  const [waiting, setWaiting] = useState(0);
  const go = async () => {
    setBusy(true); setErr("");
    try {
      const r = await call({ action: "legacy_netlock", service_id: service.id, mode: lg.mode, tools: lg.selected, authorised: lg.authorised });
      onChange(r.service); setRun(r.run);
      // Results come back as each PC finishes; collect them for a few minutes.
      for (let i = 0; i < 24; i++) {
        await new Promise(res => setTimeout(res, i < 3 ? 5000 : 10000));
        const x = await call({ action: "legacy_netlock_results", service_id: service.id });
        onChange(x.service); setWaiting(x.pending);
        if (!x.pending) break;
      }
    } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  };
  const step = (service.steps || []).find(s => s.key === "legacy");
  return (
    <Modal title="Old tools: check or remove through NetLock" onClose={onClose}>
      <p className="text-sm text-muted-foreground">Runs on this client's Windows PCs that are online in NetLock now. Offline PCs are skipped; run it again later for those.</p>
      {!run && <LegacyToolsPicker tools={tools} selected={lg.selected} onSelected={lg.setSelected} mode={lg.mode} onMode={lg.setMode} authorised={lg.authorised} onAuthorised={lg.setAuthorised} allowOff={false} compact />}
      {run && (
        <div className="text-sm space-y-1">
          <p>Sent to {run.actions.length} PC{run.actions.length !== 1 ? "s" : ""}{run.offline ? ` (${run.offline} offline, skipped)` : ""}: {run.actions.map(a => a.name).join(", ")}</p>
          {busy ? <p className="text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Waiting for results{waiting ? ` from ${waiting} PC${waiting > 1 ? "s" : ""}` : ""}…</p>
            : <p className="text-muted-foreground">{waiting ? `${waiting} PC${waiting > 1 ? "s" : ""} still running: use Check again on the service later.` : "All PCs have reported."}</p>}
          {step?.detail && <p className="rounded-md bg-muted/50 p-2 text-xs">{step.detail}</p>}
        </div>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>{run ? "Close" : "Cancel"}</Button>
        {!run && <Button onClick={go} disabled={busy || !lg.selected.length || lg.blocked} variant={lg.mode === "remove" ? "destructive" : "default"}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : lg.mode === "remove" ? "Remove now" : "Check now"}</Button>}
      </div>
    </Modal>
  );
}

function ServiceCard({ client, service, plan, plans = [], tools = [], canManage, isAdmin, onChange, onDeleted, onReload }) {
  const [busy, setBusy] = useState("");
  const [modal, setModal] = useState(null);
  const [msg, setMsg] = useState("");
  // Show what will be added to the client's ThreatDown site, then add it.
  const addTdProducts = async () => {
    setBusy("threatdown"); setMsg("");
    try {
      const p = await call({ action: "threatdown_products", service_id: service.id, preview: true });
      const what = [...p.adds, ...(p.servers ? ["cover for servers"] : [])];
      if (!what.length) { setMsg("The site already has everything on this plan."); }
      else if (confirm(`Add to ThreatDown site "${p.site}":\n\n• ${what.join("\n• ")}\n\nFor ${p.seats} device${p.seats === 1 ? "" : "s"}, paid, usage-billed. This changes what ThreatDown bills you for this site. Nothing is removed.`)) {
        const r = await call({ action: "threatdown_products", service_id: service.id });
        onChange(r.service);
      }
    } catch (e) { setMsg(errMsg(e)); }
    setBusy("");
  };
  // Create the client's ThreatDown site (named after the client), link it and add the plan's products.
  const createTdSite = async () => {
    setBusy("threatdown"); setMsg("");
    try {
      const p = await call({ action: "threatdown_create_site", service_id: service.id, preview: true });
      const what = [...p.products, ...(p.servers ? ["cover for servers"] : [])];
      const lines = [
        `Create ThreatDown site "${p.name}"`,
        `Contact: ${p.contact} (${p.email})`,
        `Owner: ${p.owners.join(", ")}`,
        "",
        what.length ? `Then add: ${what.join(", ")} for ${p.seats} device${p.seats === 1 ? "" : "s"}, paid, usage-billed. ThreatDown bills you for this site.` : "No products are added (the plan has none ticked).",
        ...(p.similar.length ? ["", `Similar sites already in OneView: ${p.similar.join(", ")}. If one of these is this client, press Cancel and link it in Settings → Integrations → ThreatDown instead.`] : []),
      ];
      if (confirm(lines.join("\n"))) {
        const r = await call({ action: "threatdown_create_site", service_id: service.id });
        onChange(r.service);
        setMsg(r.product_error ? `Site "${r.site}" created and linked, but the products weren't added: ${r.product_error}` : `Site "${r.site}" created and linked${r.added.length ? `; added ${r.added.join(", ")}` : ""}.`);
      }
    } catch (e) { setMsg(errMsg(e)); }
    setBusy("");
  };
  const act = async (label, payload) => {
    setBusy(label); setMsg("");
    try { const r = await call(payload); onChange(r.service); } catch (e) { setMsg(errMsg(e)); }
    setBusy("");
  };
  const ended = service.status === "ended";

  return (
    <div className="border border-border rounded-xl p-4 bg-background">
      <div className="flex items-start gap-2 flex-wrap">
        <div className="flex-1 min-w-0">
          <p className="font-medium text-foreground">{service.plan_name}</p>
          <p className="text-xs text-muted-foreground">
            {KIND_LABEL[service.kind]}
            {service.kind === "managed" && ` · ${service.quantity || 1} × ${money(service.unit_price)}${service.billing_frequency && service.billing_frequency !== "None" ? ` ${service.billing_frequency.toLowerCase()}` : ""}`}
            {service.start_date && ` · from ${fmtDate(service.start_date)}`}
            {service.renewal_date && ` · renews ${fmtDate(service.renewal_date)}`}
          </p>
        </div>
        <StatusBadge status={service.status} />
      </div>
      {!ended && <div className="mt-1"><ScheduledNote service={service} canManage={canManage} onDone={onChange} /></div>}
      {!ended && service.device_usage && (plan?.netlock || plan?.threatdown) && (() => {
        const u = service.device_usage;
        const full = u.allowed != null && u.used >= u.allowed;
        return (
          <p className={`text-xs mt-1 ${u.allowed != null && u.used > u.allowed ? "text-red-600" : full ? "text-amber-700" : "text-muted-foreground"}`} title={u.devices?.join(", ")}>
            Devices: {u.used}{u.allowed != null ? ` of ${u.allowed}` : ""}
            {u.allowed != null && u.used > u.allowed ? " · over the plan's limit" : full ? " · plan is full, new installs are blocked" : u.allowed != null ? ` · ${u.left} left` : ""}
          </p>
        );
      })()}

      {service.kind === "payg" && !ended && (
        <div className="mt-2 flex items-center gap-2 flex-wrap text-xs">
          <span className="text-muted-foreground">Credit:</span>
          <span className={`font-medium ${Number(service.credit_balance) > 0 ? "text-emerald-700" : "text-amber-700"}`}>{money(service.credit_balance)}</span>
          <span className="text-muted-foreground ml-2">Pays by:</span>
          {[["prepaid", "Prepaid credit"], ["pay_after", "Pay after each job"]].map(([k, l]) => (
            <button key={k} disabled={!!busy} onClick={() => act("mode", { action: "set_payg_mode", service_id: service.id, payg_mode: k })}
              className={`px-2 py-0.5 rounded border ${service.payg_mode === k ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>{l}</button>
          ))}
          <button className="ml-auto text-primary hover:underline" onClick={() => setModal("topup")}>Card top-up link</button>
        </div>
      )}

      {!ended && (
        <ul className="mt-3 space-y-1.5">
          {(service.steps || []).map(st => (
            <li key={st.key} className="flex items-start gap-2 text-sm">
              <span className="mt-0.5">{busy === st.key ? <Loader2 className="h-4 w-4 animate-spin" /> : STEP_ICON[st.status] || STEP_ICON.pending}</span>
              <div className="flex-1 min-w-0">
                <span className="text-foreground">{st.label}</span>
                {st.detail && <span className="text-xs text-muted-foreground"> · {st.detail}</span>}
                <div className="flex flex-wrap gap-1.5 mt-1 empty:hidden">
                  {st.key === "install" && st.status !== "done" && (plan?.netlock || plan?.threatdown) && <>
                    <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setModal("email")}><Mail className="h-3.5 w-3.5" /> Email install link</Button>
                    <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setModal("usb")}><Usb className="h-3.5 w-3.5" /> Save to USB</Button>
                  </>}
                  {st.key === "install" && plan?.netlock && (
                    <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setModal("transfer")}><RefreshCw className="h-3.5 w-3.5" /> Move from ClickIT NetLock</Button>
                  )}
                  {st.key === "install" && st.status === "done" && (plan?.netlock || plan?.threatdown) && (
                    <>
                      <button className="text-xs text-primary hover:underline" onClick={() => setModal("email")}>{reinstallInfo(service) ? "Reinstall (email link)" : "Install on more devices or reinstall"}</button>
                      <button className="text-xs text-primary hover:underline ml-2" onClick={() => setModal("usb")}>{reinstallInfo(service) ? "Reinstall (USB)" : "Save to USB"}</button>
                    </>
                  )}
                  {st.key === "legacy" && <>
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setModal("legacy_check")}>Check via NetLock</Button>
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setModal("legacy_remove")}>Remove via NetLock</Button>
                  </>}
                  {st.key === "billing" && st.status === "action" && canManage && (
                    <Button size="sm" className="h-7 text-xs" disabled={!!busy} onClick={() => act("billing", { action: "activate_billing", service_id: service.id })}>Switch on billing</Button>
                  )}
                  {st.key === "billing" && service.recurring_schedule_id && <Link to="/recurring" className="text-xs text-primary hover:underline">Open billing</Link>}
                  {st.key === "contract" && service.contract_id && <Link to="/contracts" className="text-xs text-primary hover:underline">Open contracts</Link>}
                  {st.key === "threatdown" && st.status === "action" && st.td_create && canManage && (
                    <Button size="sm" className="h-7 text-xs" disabled={!!busy} onClick={createTdSite}>Create ThreatDown site</Button>
                  )}
                  {st.key === "threatdown" && st.status === "action" && !st.td_missing && <Link to="/settings" className="text-xs text-primary hover:underline">Settings → Integrations</Link>}
                  {st.key === "threatdown" && st.status === "action" && st.td_missing && canManage && (
                    <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!!busy} onClick={addTdProducts}>Add to ThreatDown site</Button>
                  )}
                  {st.key === "monitoring" && st.status === "skipped" && canManage && (
                    <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!!busy} onClick={() => act(st.key, { action: "run_step", service_id: service.id, step: "monitoring" })}>Apply</Button>
                  )}
                  {st.key === "monitoring" && st.status === "done" && (
                    <button className="text-xs text-primary hover:underline" disabled={!!busy} onClick={() => act(st.key, { action: "run_step", service_id: service.id, step: "monitoring" })}>Re-apply plan</button>
                  )}
                  {st.key === "netlock" && /keeps its policy/.test(st.detail || "") && canManage && (
                    <button className="text-xs text-primary hover:underline" disabled={!!busy} onClick={() => act(st.key, { action: "set_policy", service_id: service.id })}>Use the plan's policy</button>
                  )}
                  {["failed", "action"].includes(st.status) && !["billing", "legacy"].includes(st.key) && (
                    <button className="text-xs text-primary hover:underline" disabled={!!busy} onClick={() => act(st.key, { action: "run_step", service_id: service.id, step: st.key })}>Retry</button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {ended && service.notes && <p className="text-xs text-muted-foreground whitespace-pre-line mt-2">{service.notes}</p>}
      {msg && <p className="text-sm text-red-600 mt-2">{msg}</p>}
      {!ended && (
        <div className="flex gap-3 mt-3 pt-3 border-t border-border">
          <button className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1" disabled={!!busy} onClick={() => act("refresh", { action: "refresh", service_id: service.id })}>
            <RefreshCw className={`h-3 w-3 ${busy === "refresh" ? "animate-spin" : ""}`} /> Check again
          </button>
          {canManage && <button className="text-xs text-primary hover:underline flex items-center gap-1" disabled={!!busy} onClick={() => setModal("renewal")}>Renew, change or end</button>}
          {canManage && <button className="text-xs text-muted-foreground hover:text-red-600 ml-auto" disabled={!!busy} onClick={() => setModal("remove")}>Remove service</button>}
        </div>
      )}

      {(modal === "legacy_check" || modal === "legacy_remove") && <LegacyNetlockModal service={service} plan={plan || {}} tools={tools} startMode={modal === "legacy_remove" ? "remove" : "check"} onClose={() => setModal(null)} onChange={onChange} />}
      {modal === "email" && <EmailInstallModal client={client} service={service} plan={plan || {}} tools={tools} onClose={() => setModal(null)} onDone={(s, w) => { onChange(s); setModal(null); if (w) setMsg(w); }} />}
      {modal === "remove" && <RemoveServiceModal service={service} isAdmin={isAdmin} onClose={() => setModal(null)} onDone={(s, deletedId) => { if (deletedId) onDeleted?.(deletedId); else if (s) onChange(s); }} />}
      {modal === "topup" && <CardPaymentModal client={client} serviceId={service.id} onClose={() => setModal(null)} onPaid={() => act("payg", { action: "run_step", service_id: service.id, step: "payg" })} />}
      {modal === "renewal" && <RenewalModal service={service} plans={plans} onClose={() => setModal(null)} onDone={(s, reload) => { if (reload) onReload?.(); else if (s) onChange(s); }} />}
      {modal === "transfer" && <TransferModal client={client} service={service} plan={plan || {}} tools={tools} onClose={() => setModal(null)} onDone={(s, w) => { onChange(s); if (w) setMsg(w); }} />}
      {modal === "usb" && <UsbModal client={client} service={service} plan={plan || {}} tools={tools} onClose={() => setModal(null)} onDone={(s, w) => { onChange(s); setModal(null); if (w) setMsg(w); }} />}
    </div>
  );
}

/** Client page → Managed services: every plan this client has, its setup checklist and installs. */
export default function ManagedServicesPanel({ client, onServicesChange }) {
  const { user } = useAuth();
  const [services, setServices] = useState(null);
  const [plans, setPlans] = useState([]);
  const [tools, setTools] = useState([]);
  const [adding, setAdding] = useState(false);
  const [showEnded, setShowEnded] = useState(false);
  const canManage = ["admin", "manager"].includes(user?.role);

  const load = async () => {
    try {
      const [s, p, t] = await Promise.all([
        call({ action: "list", client_id: client.id, refresh: true, include_ended: true }),
        call({ action: "plans" }),
        call({ action: "legacy_tools" }).catch(() => ({ tools: [] })),
      ]);
      setServices(s.services || []); setPlans(p.plans || []); setTools(t.tools || []);
    } catch { setServices([]); }
  };
  useEffect(() => { load(); }, [client.id]);
  useEffect(() => { if (services) onServicesChange?.(services.filter(s => s.status !== "ended")); }, [services]);

  const replace = (svc) => setServices(list => {
    const i = list.findIndex(x => x.id === svc.id);
    return i < 0 ? [svc, ...list] : list.map(x => (x.id === svc.id ? { ...x, ...svc } : x));
  });
  const planFor = (svc) => plans.find(p => p.id === svc.product_id)?.plan;

  if (services === null) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>;
  const live = services.filter(s => s.status !== "ended");
  const ended = services.filter(s => s.status === "ended");

  return (
    <div className="space-y-3">
      {live.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No services yet. Add a managed plan, Netevo Essentials (free, for new devices) or pay-as-you-go remote support.
          {client.client_type === "Managed Services" && " This client is marked Managed Services but has no plan recorded; add it here, or link existing clients in bulk on the Managed Services page."}
        </p>
      )}
      {live.map(s => <ServiceCard key={s.id} client={client} service={s} plan={planFor(s)} plans={plans} tools={tools} canManage={canManage} isAdmin={user?.role === "admin"} onChange={replace} onReload={load} onDeleted={(id) => setServices(l => l.filter(x => x.id !== id))} />)}
      <div className="flex items-center gap-3">
        <Button size="sm" className="gap-1.5" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add service</Button>
        {ended.length > 0 && <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setShowEnded(v => !v)}>{showEnded ? "Hide" : "Show"} {ended.length} ended</button>}
      </div>
      {showEnded && ended.map(s => <ServiceCard key={s.id} client={client} service={s} plan={planFor(s)} canManage={false} onChange={replace} />)}
      {adding && <AddServiceModal client={client} plans={plans} onClose={() => setAdding(false)} onAdded={(svc) => { replace(svc); setAdding(false); }} />}
    </div>
  );
}

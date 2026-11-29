import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Copy, Check, Mail, Monitor, ShieldCheck, ShieldOff, Link2, Zap, RefreshCw } from "lucide-react";
import QuietHoursNotice, { useQuietHours, sentText } from "@/components/shared/QuietHoursNotice";

// Asset → Remote access: the customer's authorisation for remote access to this device,
// pay-as-you-go billing, the NetLock agent and its remote-control setting. functions/assetRemoteAccess.

const METHODS = ["Verbal", "Email", "Signed form", "Booking-in form", "Customer portal", "Other"];
const call = async (action, args) => {
  const r = await base44.functions.invoke("assetRemoteAccess", { action, ...args });
  const d = r.data || {};
  if (!d.success) throw new Error(d.error || "Something went wrong");
  return d;
};
const fmt = (s) => (s ? new Date(s).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

function Choice({ title, desc, value, onChange, disabled }) {
  return (
    <div className={`rounded-lg border border-border p-3 ${disabled ? "opacity-60" : ""}`}>
      <div className="text-sm font-medium">{title}</div>
      <div className="text-xs text-muted-foreground mb-2">{desc}</div>
      <div className="inline-flex rounded-md border border-input overflow-hidden text-sm">
        {[[true, "Authorised"], [false, "Not authorised"]].map(([v, l]) => (
          <button key={l} type="button" disabled={disabled} onClick={() => onChange(v)}
            className={`px-3 py-1.5 ${value === v ? (v ? "bg-emerald-600 text-white" : "bg-muted-foreground/80 text-white") : "bg-background hover:bg-accent"}`}>{l}</button>
        ))}
      </div>
    </div>
  );
}

export default function AssetRemoteAccess({ asset }) {
  const [st, setSt] = useState(null);
  const [f, setF] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState("");
  const [link, setLink] = useState(null);
  const [copied, setCopied] = useState(false);
  const [to, setTo] = useState("");
  const qh = useQuietHours();
  const [sendNow, setSendNow] = useState(false);

  const apply = (d) => {
    setSt(d);
    setF({
      remote_attended: d.asset.remote_attended, remote_unattended: d.asset.remote_unattended,
      remote_authorised_by: d.asset.remote_authorised_by, remote_authorised_method: d.asset.remote_authorised_method,
      remote_notes: d.asset.remote_notes, remote_billing: d.asset.remote_billing || (d.managed ? "plan" : "payg"),
    });
    setTo((t) => t || d.client?.email || "");
  };
  const load = () => call("get", { asset_id: asset.id }).then(apply).catch((e) => setErr(e.message));
  useEffect(() => { if (asset?.id) load(); }, [asset?.id]);

  if (!asset?.id) return <p className="p-4 text-sm text-muted-foreground">Save the asset first, then set up remote access.</p>;
  if (err) return <p className="p-4 text-sm text-red-600">{err}</p>;
  if (!st || !f) return <div className="p-4 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking…</div>;

  const any = f.remote_attended || f.remote_unattended;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const run = async (what, fn) => { setBusy(what); setMsg(null); try { await fn(); } catch (e) { setMsg({ ok: false, text: e.message }); } setBusy(""); };

  const save = () => run("save", async () => {
    const d = await call("save", { asset_id: asset.id, ...f });
    apply(d); setMsg({ ok: true, text: d.message });
  });
  const makeLink = () => run("link", async () => {
    const d = await call("install_link", { asset_id: asset.id });
    setLink(d.link); await navigator.clipboard.writeText(d.link.page).catch(() => {});
    setMsg({ ok: true, text: `Install link made and copied.${d.warning ? ` ${d.warning}` : ""}` });
    load();
  });
  const email = () => run("email", async () => {
    const r = await base44.functions.invoke("agentDeploy", { action: "email", deployment_id: link.id, to, message: `This sets up remote support on ${asset.name}.`, ...(qh?.quiet && sendNow ? { _skip_quiet_hours: true } : {}) });
    if (!r.data?.success) throw new Error(r.data?.error || "Could not send");
    setMsg({ ok: true, text: sentText(r.data) });
  });

  const powerRun = (action) => run(action, async () => {
    const d = await call(action, { asset_id: asset.id });
    apply(d);
    if (action === "power_run") setMsg({ ok: true, text: d.asset.remote_power?.status === "sent" ? "Power-settings job added to the PC in NetLock." : d.asset.remote_power?.detail || "Queued." });
  });

  const dev = st.device;
  const pw = st.asset.remote_power;
  const PW = {
    done: ["text-emerald-600", "Power saving off"], sent: ["text-blue-600", "Sending power settings…"],
    pending: ["text-amber-600", "Power settings waiting"], failed: ["text-red-600", "Power settings failed"], unsupported: ["text-muted-foreground", "Power settings not applied"],
  };
  return (
    <div className="p-4 space-y-5">
      {/* Authorisation */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Customer authorisation</h3>
        <div className="grid sm:grid-cols-2 gap-2">
          <Choice title="Attended access" desc="We connect only after the user clicks Accept on the screen."
            value={f.remote_attended || f.remote_unattended} disabled={f.remote_unattended}
            onChange={(v) => set("remote_attended", v)} />
          <Choice title="Unattended access" desc="We can connect without anyone at the device, e.g. out-of-hours maintenance."
            value={f.remote_unattended} onChange={(v) => setF((x) => ({ ...x, remote_unattended: v, remote_attended: v ? true : x.remote_attended }))} />
        </div>
        {any && (
          <div className="grid sm:grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Authorised by (customer name) *</label>
              <Input value={f.remote_authorised_by} onChange={(e) => set("remote_authorised_by", e.target.value)} placeholder="e.g. Avis Davies" className="text-sm" />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">How *</label>
              <select value={f.remote_authorised_method} onChange={(e) => set("remote_authorised_method", e.target.value)}
                className="w-full h-9 rounded-md bg-background border border-input text-sm px-2">
                <option value="">Choose…</option>
                {METHODS.map((m) => <option key={m}>{m}</option>)}
              </select>
            </div>
          </div>
        )}
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
          <Input value={f.remote_notes} onChange={(e) => set("remote_notes", e.target.value)} placeholder="e.g. Only weekdays; ring first" className="text-sm" />
        </div>
        {st.asset.remote_authorised_at && (
          <p className="text-xs text-muted-foreground">Last recorded {fmt(st.asset.remote_authorised_at)} by {st.asset.remote_recorded_by}
            {st.asset.remote_authorised_by ? ` · authorised by ${st.asset.remote_authorised_by} (${st.asset.remote_authorised_method})` : ""}</p>
        )}
      </div>

      {/* Billing */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Billing for remote support</h3>
        <div className="space-y-1.5 text-sm">
          <label className="flex items-start gap-2">
            <input type="radio" className="mt-1" checked={f.remote_billing === "payg"} onChange={() => set("remote_billing", "payg")} />
            <span>Pay as you go
              <span className="block text-xs text-muted-foreground">
                {st.payg ? `On ${st.payg.name} (£${st.payg.rate}/h, ${st.payg.mode === "pay_after" ? "invoiced after" : "prepaid"}). Time on tickets is charged when they're resolved.`
                  : st.payg_product ? `${st.payg_product.name} (£${st.payg_product.rate}/h) will be added to ${st.client?.name || "the client"}.`
                  : "No pay-as-you-go plan is set up yet."}
              </span></span>
          </label>
          {st.managed && (
            <label className="flex items-start gap-2">
              <input type="radio" className="mt-1" checked={f.remote_billing === "plan"} onChange={() => set("remote_billing", "plan")} />
              <span>Covered by {st.managed.name}
                <span className="block text-xs text-muted-foreground">Remote control follows that plan's NetLock policy{st.managed.policy ? ` (${st.managed.policy})` : ""}.</span></span>
            </label>
          )}
          <label className="flex items-start gap-2">
            <input type="radio" className="mt-1" checked={f.remote_billing === "none"} onChange={() => set("remote_billing", "none")} />
            <span>Not billed here <span className="block text-xs text-muted-foreground">e.g. warranty or goodwill.</span></span>
          </label>
        </div>
      </div>

      {/* Device */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Remote support agent (NetLock)</h3>
        {dev && !dev.missing ? (
          <div className="rounded-lg bg-muted/50 px-3 py-2 text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
            <Monitor className="h-4 w-4 text-muted-foreground" />
            <span className="font-medium">{dev.name}</span>
            <span className={dev.online ? "text-emerald-600" : "text-muted-foreground"}>{dev.online ? "online" : `offline${dev.last_seen ? ` since ${fmt(dev.last_seen)}` : ""}`}</span>
            <span className="text-xs text-muted-foreground ml-auto flex items-center gap-1">
              {st.asset.mode === "off" ? <ShieldOff className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
              {dev.rule_policy ? `Policy: ${dev.rule_policy}` : "Uses the client's policy"}
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">{dev?.missing ? "The linked NetLock device no longer exists." : "No NetLock agent is linked to this asset yet."}
              {" "}Send the customer a one-PC install link; the device links itself here once it's installed.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={!!busy || !st.client} onClick={makeLink}>
                {busy === "link" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Link2 className="h-3.5 w-3.5 mr-1" />}Make install link
              </Button>
              {link && <>
                <Button size="sm" variant="outline" onClick={async () => { await navigator.clipboard.writeText(link.page); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
                  {copied ? <Check className="h-3.5 w-3.5 mr-1" /> : <Copy className="h-3.5 w-3.5 mr-1" />}Copy link
                </Button>
                <Input className="h-8 w-56 text-sm" value={to} placeholder="customer@example.com" onChange={(e) => setTo(e.target.value)} />
                <Button size="sm" variant="outline" disabled={!to || !!busy} onClick={email}><Mail className="h-3.5 w-3.5 mr-1" />Email</Button>
              </>}
            </div>
            {link && <QuietHoursNotice qh={qh} sendNow={sendNow} onSendNow={setSendNow} />}
            {st.links.filter((l) => !l.revoked).map((l) => (
              <div key={l.id} className="text-xs text-muted-foreground">
                Link made {fmt(l.created_date)}{l.sent_to ? `, sent to ${l.sent_to}` : ""}: {l.devices.length ? l.devices.map((d) => `${d.hostname} ${d.stage === "finished" ? d.netlock : "installing…"}`).join(", ") : "not used yet"}
              </div>
            ))}
          </div>
        )}
        {st.asset.mode !== "off" && dev && !dev.missing && (
          <div className="rounded-lg border border-border px-3 py-2 text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
            <Zap className="h-4 w-4 text-muted-foreground" />
            <span className={`font-medium ${PW[pw?.status]?.[0] || "text-muted-foreground"}`}>{PW[pw?.status]?.[1] || "Power settings not run yet"}</span>
            <span className="text-xs text-muted-foreground flex-1 min-w-[12rem]">
              {pw?.detail || "Turns off sleep, hibernate and hard-disk turn-off on mains power so the PC stays reachable."}
              {pw?.done_at ? ` (${fmt(pw.done_at)})` : pw?.sent_at ? ` (sent ${fmt(pw.sent_at)})` : ""}
            </span>
            {pw?.status === "sent" && (
              <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => powerRun("power_check")}>
                {busy === "power_check" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5 mr-1" />}Check
              </Button>
            )}
            <Button size="sm" variant="outline" disabled={!!busy} title="Adds the NetLock power-settings job again; an offline PC runs it when it is next online." onClick={() => powerRun("power_run")}>
              {busy === "power_run" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Zap className="h-3.5 w-3.5 mr-1" />}{pw ? "Run again" : "Run now"}
            </Button>
          </div>
        )}
        {st.netlock_error && <p className="text-xs text-amber-600">NetLock: {st.netlock_error}</p>}
      </div>

      {msg && <div className={`text-sm rounded-lg px-3 py-2 ${msg.ok ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-red-500/10 text-red-700 dark:text-red-400"}`}>{msg.text}</div>}

      <div className="flex justify-end">
        <Button onClick={save} disabled={!!busy} className="bg-blue-600 hover:bg-blue-700">
          {busy === "save" && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Save remote access
        </Button>
      </div>

      {st.asset.remote_access_log.length > 0 && (
        <div className="space-y-1">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">History</h3>
          {st.asset.remote_access_log.map((h, i) => (
            <div key={i} className="text-xs border-t border-border pt-1">
              <span className="text-muted-foreground">{fmt(h.at)} · {h.by}:</span>{" "}
              {h.mode === "off" ? "Not authorised" : h.mode === "unattended" ? "Unattended authorised" : "Attended authorised"}
              {h.authorised_by ? ` by ${h.authorised_by} (${h.method})` : ""} · {h.billing === "payg" ? "PAYG" : h.billing === "plan" ? "plan" : "not billed"}
              {h.result ? <span className="text-muted-foreground"> · {h.result}</span> : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

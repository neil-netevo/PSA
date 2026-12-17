import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Copy, Check, Mail, Link2, Loader2, ShieldPlus, Ban, UserCheck } from "lucide-react";
import { Modal, Field, Result, Pill, Select, ConfirmButton } from "@/components/rmm/rmmUi";
import QuietHoursNotice, { useQuietHours, sentText } from "@/components/shared/QuietHoursNotice";

// Client page → Security → "Deploy agents". One link installs NetLock RMM + ThreatDown on a
// Windows PC; the PSA does the NetLock / ThreatDown side (see functions/agentDeploy).

const call = async (action, args) => {
  const r = await base44.functions.invoke("agentDeploy", { action, ...args });
  const d = r.data || {};
  if (!d.success) throw new Error(d.error || "Something went wrong");
  return d;
};

const STATE_TONE = { installed: "good", already_installed: "good", failed: "bad", skipped: "muted", unsupported_32bit: "warn", transferred: "good", already_ours: "good", transfer_pending: "warn" };
const STATE_TEXT = { installed: "installed", already_installed: "already there", failed: "failed", skipped: "—", unsupported_32bit: "32-bit, skipped", transferred: "moved", already_ours: "already ours", transfer_pending: "moving…" };
const fmt = (s) => (s ? new Date(s).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

function CopyButton({ text, label }) {
  const [done, setDone] = useState(false);
  return (
    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={async () => {
      await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500);
    }}>
      {done ? <Check className="h-3 w-3 mr-1" /> : <Copy className="h-3 w-3 mr-1" />}{label}
    </Button>
  );
}

function LinkCard({ link, contacts, onChanged, setResult }) {
  const [to, setTo] = useState(contacts[0] || "");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const qh = useQuietHours();
  const [sendNow, setSendNow] = useState(false);
  const live = !link.problem;
  const run = async (what, fn) => {
    setBusy(what); setResult(null);
    try { setResult({ ok: true, text: await fn() }); onChanged(); }
    catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy("");
  };
  const what = [link.include_netlock && "NetLock", link.include_threatdown && "ThreatDown"].filter(Boolean).join(" + ");
  return (
    <div className={`border border-border rounded-lg p-3 space-y-2 ${live ? "" : "opacity-60"}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link2 className="h-4 w-4 text-muted-foreground" />
        <span className="font-medium">{link.label || what}</span>
        {link.label && <Pill>{what}</Pill>}
        {link.transfer && <Pill tone="warn">moves from old NetLock</Pill>}
        {link.netlock_location_name && <Pill tone="info">{link.netlock_location_name}</Pill>}
        {live ? <Pill tone="good">active</Pill> : <Pill tone="bad">{link.revoked ? "revoked" : "expired / used up"}</Pill>}
        <span className="text-xs text-muted-foreground ml-auto">
          {link.use_count}{link.max_uses ? `/${link.max_uses}` : ""} installs{link.mac_downloads ? ` · ${link.mac_downloads} Mac download(s)` : ""}{link.mobile_codes ? ` · ${link.mobile_codes} mobile code(s)` : ""} · until {new Date(link.expires_at).toLocaleDateString("en-GB")}
        </span>
      </div>
      {live && (
        <>
          <div className="flex flex-wrap gap-1.5">
            <CopyButton text={link.page} label="Copy link" />
            <CopyButton text={link.oneLiner} label="Copy PowerShell" />
            {!link.transfer && link.kind !== "usb" && <Button size="sm" variant="outline" className="h-7 text-xs" asChild><a href={link.guide} target="_blank" rel="noreferrer">Client instructions</a></Button>}
            {link.transfer && <CopyButton text={link.script} label="Copy script for old console" />}
            <Button size="sm" variant="outline" className="h-7 text-xs" asChild><a href={link.cmd}>Download .cmd</a></Button>
            {link.include_netlock && link.devices.length > 0 && (
              <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!!busy}
                onClick={() => run("approve", async () => { const r = await call("approve", { deployment_id: link.id }); return r.approved.length ? `Authorized in NetLock: ${r.approved.join(", ")}` : "Nothing is waiting for approval in NetLock."; })}>
                {busy === "approve" ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <UserCheck className="h-3 w-3 mr-1" />}Authorize in NetLock
              </Button>
            )}
            <ConfirmButton className="h-7 text-xs ml-auto" onConfirm={() => run("revoke", async () => { await call("revoke", { deployment_id: link.id }); return "Link switched off."; })}>
              <Ban className="h-3 w-3 mr-1" />Revoke
            </ConfirmButton>
          </div>
          <div className="flex flex-col sm:flex-row gap-1.5">
            <Input className="h-8 text-sm" list={`contacts-${link.id}`} placeholder="customer@example.com" value={to} onChange={(e) => setTo(e.target.value)} />
            <datalist id={`contacts-${link.id}`}>{contacts.map((c) => <option key={c} value={c} />)}</datalist>
            <Input className="h-8 text-sm" placeholder="Optional note" value={msg} onChange={(e) => setMsg(e.target.value)} />
            <Button size="sm" className="h-8" disabled={!to || !!busy}
              onClick={() => run("email", async () => { const r = await call("email", { deployment_id: link.id, to, message: msg, ...(qh?.quiet && sendNow ? { _skip_quiet_hours: true } : {}) }); return sentText(r); })}>
              {busy === "email" ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Mail className="h-3 w-3 mr-1" />}Email
            </Button>
          </div>
          <QuietHoursNotice qh={qh} sendNow={sendNow} onSendNow={setSendNow} />
          {link.sent_to && <div className="text-xs text-muted-foreground">Sent to {link.sent_to}</div>}
        </>
      )}
      {link.devices.length > 0 && (
        <table className="w-full text-xs">
          <thead><tr className="text-muted-foreground text-left"><th className="font-normal py-1">Computer</th><th className="font-normal">NetLock</th><th className="font-normal">ThreatDown</th><th className="font-normal text-right">When</th></tr></thead>
          <tbody>
            {[...link.devices].reverse().map((d) => (
              <tr key={d.hostname} className="border-t border-border" title={(d.errors || []).join("\n")}>
                <td className="py-1">{d.hostname}{d.stage === "started" && <span className="text-muted-foreground"> (installing…)</span>}{d.stage === "transferring" && <span className="text-muted-foreground"> (moving…)</span>}</td>
                <td>{d.stage === "finished" || d.stage === "transferred" ? <Pill tone={STATE_TONE[d.netlock]}>{STATE_TEXT[d.netlock] || d.netlock}</Pill> : "…"}</td>
                <td>{d.stage === "finished" ? <Pill tone={STATE_TONE[d.threatdown]}>{STATE_TEXT[d.threatdown] || d.threatdown}</Pill> : "…"}</td>
                <td className="text-right text-muted-foreground">{fmt(d.at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default function DeployAgentsModal({ client, onClose }) {
  const [st, setSt] = useState(null);
  const [err, setErr] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState({ netlock: true, threatdown: true, transfer: false, location_id: "", expires_days: "14", max_uses: "0", label: "" });
  const [showAll, setShowAll] = useState(false);

  const load = () => call("status", { client_id: client.id }).then((d) => { setSt(d); setErr(""); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [client.id]);
  useEffect(() => { if (st && !st.threatdown.ready) setForm((f) => ({ ...f, threatdown: false })); }, [st?.threatdown?.ready]);

  const create = async () => {
    setBusy("create"); setResult(null);
    try {
      const r = await call("create", { client_id: client.id, ...form, expires_days: Number(form.expires_days), max_uses: Number(form.max_uses) });
      await navigator.clipboard.writeText(r.link.page).catch(() => {});
      setResult({ ok: true, text: `Link created and copied to the clipboard.${r.warning ? ` ${r.warning}` : ""}` });
      await load();
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy("");
  };

  const push = async () => {
    setBusy("push"); setResult(null);
    try {
      const r = await call("pushThreatdown", { client_id: client.id });
      setResult({ ok: true, text: r.queued ? `ThreatDown is being installed on ${r.queued} machine(s) through NetLock: ${r.devices.join(", ")}. Offline machines get it when they're next on.` : r.message });
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy("");
  };

  const links = (st?.links || []).filter((l) => showAll || !l.problem);
  const hidden = (st?.links || []).length - links.length;

  return (
    <Modal wide title={`Deploy agents — ${client.company_name}`} onClose={onClose}
      footer={<Button variant="outline" size="sm" onClick={onClose}>Close</Button>}>
      {!st && !err && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking NetLock and ThreatDown…</div>}
      {err && <Result result={{ ok: false, text: err }} />}
      {st && (
        <div className="space-y-5">
          <div className="grid sm:grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg bg-muted/50 px-3 py-2">
              <div className="text-xs text-muted-foreground">NetLock RMM</div>
              {st.netlock.tenant_id ? <>Tenant {st.netlock.tenant_id} · {st.netlock.windows_devices} Windows machine(s)</> : <>No tenant yet — one is made when you create a link</>}
            </div>
            <div className="rounded-lg bg-muted/50 px-3 py-2">
              <div className="text-xs text-muted-foreground">ThreatDown</div>
              {st.threatdown.ready ? <>Site: {st.threatdown.site_name}</> : <span className="text-amber-600 dark:text-amber-400">{st.threatdown.problem}</span>}
            </div>
          </div>

          {/* New link */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">New install link</h3>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.netlock || form.transfer} disabled={form.transfer} onChange={(e) => setForm({ ...form, netlock: e.target.checked })} /> NetLock RMM</label>
              <label className={`flex items-center gap-2 ${st.threatdown.ready ? "" : "opacity-50"}`}><input type="checkbox" disabled={!st.threatdown.ready} checked={form.threatdown} onChange={(e) => setForm({ ...form, threatdown: e.target.checked })} /> ThreatDown</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={form.transfer} onChange={(e) => setForm({ ...form, transfer: e.target.checked, netlock: e.target.checked || form.netlock })} /> Move PCs from ClickIT NetLock</label>
            </div>
            {form.transfer && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                On a PC that has ClickIT's NetLock agent, this removes it and installs ours in its place (PCs already on ours are left alone).
                Run it from the link, or use <b>Copy script for old console</b> and paste it into Run Command in ClickIT's NetLock console to move PCs without anyone at them.
                Each moved PC is authorized here automatically and you're told if a move fails.
              </p>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {st.netlock.locations.length > 1 && (
                <Field label="NetLock location">
                  <Select value={form.location_id} onChange={(v) => setForm({ ...form, location_id: v })}
                    options={[["", st.netlock.location_name || "Default"], ...st.netlock.locations.map((l) => [String(l.id), l.name])]} />
                </Field>
              )}
              <Field label="Works for">
                <Select value={form.expires_days} onChange={(v) => setForm({ ...form, expires_days: v })} options={[["1", "1 day"], ["7", "7 days"], ["14", "14 days"], ["30", "30 days"], ["90", "90 days"]]} />
              </Field>
              <Field label="Installs allowed">
                <Select value={form.max_uses} onChange={(v) => setForm({ ...form, max_uses: v })} options={[["1", "1 PC"], ["5", "5 PCs"], ["10", "10 PCs"], ["25", "25 PCs"], ["0", "No limit"]]} />
              </Field>
              <Field label="Label (optional)"><Input className="h-9" value={form.label} placeholder="e.g. New laptops" onChange={(e) => setForm({ ...form, label: e.target.value })} /></Field>
            </div>
            <Button size="sm" onClick={create} disabled={!!busy || (!form.netlock && !form.threatdown && !form.transfer)}>
              {busy === "create" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Link2 className="h-3.5 w-3.5 mr-1" />}Create link
            </Button>
            <p className="text-xs text-muted-foreground">
              The customer opens the link on each device. A Windows PC downloads one file and clicks Yes. If ThreatDown is included, a Mac gets the ThreatDown installer, and a phone, tablet or Chromebook gets an activation code for the ThreatDown Mobile Security app (only when the client has Mobile Security). <b>Client instructions</b> on a link opens a printable guide with a QR code. New machines are authorized in NetLock automatically and you get a notification for each one.
            </p>
          </div>

          {/* Push ThreatDown through NetLock */}
          {st.threatdown.ready && st.netlock.missing_threatdown.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 space-y-2">
              <div className="text-sm"><b>{st.netlock.missing_threatdown.length}</b> machine(s) have NetLock but not ThreatDown: {st.netlock.missing_threatdown.map((d) => d.name).join(", ")}</div>
              <ConfirmButton variant="default" className="h-8 text-xs" disabled={!!busy} onConfirm={push} confirmText="Click again to install on all of them">
                {busy === "push" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <ShieldPlus className="h-3.5 w-3.5 mr-1" />}Install ThreatDown on them now
              </ConfirmButton>
            </div>
          )}

          <Result result={result} />

          {/* Existing links */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Links</h3>
              {hidden > 0 && <button className="text-xs text-muted-foreground underline" onClick={() => setShowAll(!showAll)}>{showAll ? "Hide old links" : `Show ${hidden} old link(s)`}</button>}
            </div>
            {links.length === 0 && <div className="text-sm text-muted-foreground">No active links.</div>}
            {links.map((l) => <LinkCard key={l.id} link={l} contacts={st.contacts} onChanged={load} setResult={setResult} />)}
          </div>
        </div>
      )}
    </Modal>
  );
}

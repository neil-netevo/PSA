import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, RefreshCw, Save } from "lucide-react";

const n = (x) => (x === null || x === undefined ? "—" : Number(x).toLocaleString("en-GB"));
const errMsg = (e) => e?.response?.data?.error || e?.message || String(e);

/** Addresses that bounced or were rejected: every email to them is skipped until cleared or changed. */
function BouncedAddresses() {
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const load = async () => { const r = await base44.functions.invoke("emailSuppression", { action: "list" }); setRows(r.data?.rows || []); };
  useEffect(() => { load(); }, []);
  const clear = async (email) => {
    if (!window.confirm(`Start sending to ${email} again?`)) return;
    setBusy(email); await base44.functions.invoke("emailSuppression", { action: "clear", email }); await load(); setBusy("");
  };
  const KIND = { hard: "Bounced", soft: "Bounced 3+ times (temporary)", invalid: "Not a valid address", suppressed: "Suppressed by Resend", failed: "Couldn't be sent", complaint: "Marked as spam" };
  const list = (rows || []).filter((r) => !q || r.email.includes(q.toLowerCase()) || r.clients.some((c) => c.name.toLowerCase().includes(q.toLowerCase())));
  return (
    <section className="rounded-xl border border-border p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold flex-1">Bounced addresses {rows && <span className="text-muted-foreground font-normal">({rows.length})</span>}</h3>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an address or client" className="h-8 w-56" />
      </div>
      <p className="text-xs text-muted-foreground">No email of any kind (campaigns, invoices, tickets, quotes, reports) is sent to these. A hard bounce or a rejected address goes on straight away; temporary bounces (mailbox full, server busy) after 3. Changing a client's email address lets the new one be tried. Admins and managers get a notification when an invoice, ticket or quote email bounces.</p>
      {!rows ? <Loader2 className="h-4 w-4 animate-spin" /> : !list.length ? <p className="text-sm text-muted-foreground">None.</p> : (
        <div className="max-h-96 overflow-y-auto divide-y divide-border border border-border rounded-lg">
          {list.map((r) => (
            <div key={r.id} className="flex items-start gap-2 px-3 py-2 text-sm">
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{r.email}{r.clients.length > 0 && <span className="font-normal text-muted-foreground"> · {r.clients.map((c, i) => <a key={c.id} href={`/clients/${c.id}`} className="text-primary hover:underline">{i ? ", " : ""}{c.name}</a>)}</span>}</p>
                <p className="text-xs text-muted-foreground truncate" title={r.reason}>{KIND[r.kind] || r.kind} {r.last_at ? `on ${new Date(r.last_at).toLocaleDateString("en-GB")}` : ""}{r.last_subject ? ` · "${r.last_subject}"` : ""}{r.skipped_count ? ` · ${r.skipped_count} email${r.skipped_count === 1 ? "" : "s"} skipped since` : ""}</p>
              </div>
              <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={busy === r.email} onClick={() => clear(r.email)}>{busy === r.email ? <Loader2 className="h-3 w-3 animate-spin" /> : "Clear"}</Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Settings → Email Limits: the Resend plan, what's been used this month, and the caps on campaign email. */
export default function EmailLimitsSettings() {
  const [d, setD] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const load = async (refresh = false) => {
    setBusy(refresh ? "refresh" : "load");
    try {
      const r = await base44.functions.invoke("emailLimits", { action: "get", refresh });
      if (r.data?.error) throw new Error(r.data.error);
      setD(r.data);
      setForm({ ...r.data.limits, campaign_daily_cap: r.data.campaign_daily_cap });
    } catch (e) { setMsg(errMsg(e)); }
    setBusy("");
  };
  useEffect(() => { load(true); }, []);
  if (!d || !form) return <Loader2 className="h-5 w-5 animate-spin" />;

  const save = async () => {
    setBusy("save"); setMsg("");
    try {
      const { campaign_daily_cap, ...limits } = form;
      const r = await base44.functions.invoke("emailLimits", { action: "save", limits, campaign_daily_cap });
      if (r.data?.error) throw new Error(r.data.error);
      setD(r.data); setForm({ ...r.data.limits, campaign_daily_cap: r.data.campaign_daily_cap }); setMsg("Saved.");
    } catch (e) { setMsg(errMsg(e)); }
    setBusy("");
  };
  const l = form;
  const used = d.usage.count;
  const pct = Math.min(100, (used / l.monthly_allowance) * 100);
  const reservePct = Math.min(100, (l.transactional_reserve / l.monthly_allowance) * 100);
  const warnPct = l.warn_pct;
  const ro = !d.can_edit;
  const days = Object.entries(d.by_day || {}).sort().slice(-14);
  const maxDay = Math.max(1, ...days.map(([, c]) => c));
  const field = (k, label, hint, props = {}) => (
    <label className="block">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <Input disabled={ro} value={l[k]} onChange={(e) => setForm({ ...l, [k]: props.type === "text" ? e.target.value : Number(e.target.value) })} type={props.type || "number"} min={props.min ?? 0} max={props.max} className="h-9 mt-1 w-48" />
      {hint && <span className="block text-xs text-muted-foreground mt-1">{hint}</span>}
    </label>
  );

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border p-4 space-y-3">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold flex-1">This month</h3>
          <Button size="sm" variant="ghost" className="gap-1.5" disabled={!!busy} onClick={() => load(true)}>{busy === "refresh" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Count again</Button>
        </div>
        <p className="text-sm"><span className="text-2xl font-bold">{n(used)}</span> of {n(l.monthly_allowance)} emails sent ({pct.toFixed(1)}%), {n(d.usage.today)} today.</p>
        <div className="relative h-3 rounded-full bg-muted overflow-hidden">
          <div className={`h-full ${pct >= warnPct ? "bg-amber-500" : "bg-primary"}`} style={{ width: `${pct}%` }} />
          <div className="absolute top-0 h-full bg-slate-400/40 border-l-2 border-slate-500" style={{ left: `${100 - reservePct}%`, width: `${reservePct}%` }} title="Reserve for ticket and invoice emails" />
          <div className="absolute top-0 h-full border-l-2 border-dashed border-amber-600" style={{ left: `${warnPct}%` }} title="Warning level" />
        </div>
        <div className="grid gap-2 sm:grid-cols-3 text-sm">
          <div><p className="text-xs text-muted-foreground">Campaign emails this month</p><p className="font-semibold">{n(d.campaigns_this_month)}</p></div>
          <div><p className="text-xs text-muted-foreground">Campaign emails that can still go out</p><p className="font-semibold">{d.campaign_left === null ? "No limit" : n(d.campaign_left)}</p><p className="text-[11px] text-muted-foreground">limited by {d.reason}</p></div>
          <div><p className="text-xs text-muted-foreground">Left for ticket, invoice and quote emails</p><p className="font-semibold">{n(d.transactional_left ?? d.month_left)}</p></div>
        </div>
        {days.length > 0 && (
          <div className="flex items-end gap-1 h-16 pt-1" title="Emails a day, last 14 days">
            {days.map(([day, c]) => <div key={day} className="flex-1 flex flex-col items-center gap-0.5"><div className="w-full rounded-sm bg-primary/60" style={{ height: `${Math.max(2, (c / maxDay) * 48)}px` }} title={`${day}: ${c}`} /><span className="text-[9px] text-muted-foreground">{day.slice(8)}</span></div>)}
          </div>
        )}
        <p className="text-xs text-muted-foreground">Counted from Resend's own list of sent emails, so it includes every email the PSA sends (campaigns, tickets, invoices, quotes, contracts, reports). Each recipient counts as one email.{d.usage.error ? <span className="text-red-600"> Couldn't count just now: {d.usage.error}</span> : d.usage.checked_at ? ` Counted ${new Date(d.usage.checked_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.` : ""}</p>
      </section>

      <section className="rounded-xl border border-border p-4 space-y-4">
        <h3 className="font-semibold">Resend plan</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("plan", "Plan", "For your reference.", { type: "text" })}
          {field("monthly_allowance", "Emails a month", "Your plan's monthly allowance.", { min: 100 })}
          {field("daily_limit", "Daily limit", "The plan's daily limit. 0 means none (Pro has no daily limit).")}
          {field("rate_per_second", "Sending speed (emails a second)", "Campaign sending speed. Resend allows 10 requests a second for your whole account; keep this below it so ticket and invoice emails still go through.", { min: 1, max: 9 })}
        </div>
      </section>

      <section className="rounded-xl border border-border p-4 space-y-4">
        <h3 className="font-semibold">Limits</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("transactional_reserve", "Reserve for ticket and invoice emails", "Campaigns stop when only this much of the month's allowance is left, so tickets, invoices and quotes always go out.")}
          {field("campaign_monthly_cap", "Campaign emails a month", "0 means campaigns can use everything except the reserve.")}
          {field("campaign_daily_cap", "Campaign emails a day", "Big send-outs carry on the next day at the same time (also on Campaigns → Timing). Sending a few thousand a day keeps your domain's reputation healthy. 0 means no limit.")}
          {field("warn_pct", "Warn admins at (% of the month)", "Admins and managers get a notification once a month when usage passes this.", { min: 10, max: 100 })}
          {field("same_recipient_gap_minutes", "Space emails to the same person (minutes)", "When several emails go to one address at once (an invoice, a receipt, a ticket update), the first goes straight away and the rest arrive this many minutes apart. 0 sends them all at once. Sign-in codes, password resets and emails to staff are never delayed.", { max: 120 })}
          {field("same_recipient_max_delay_minutes", "Longest delay (minutes)", "No email is held back longer than this, however many are queued for the same person.", { min: 1, max: 1440 })}
        </div>
        {!ro && <Button disabled={!!busy} onClick={save} className="gap-1.5">{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save</Button>}
        {ro && <p className="text-xs text-muted-foreground">Only admins and managers can change these.</p>}
        {msg && <p className="text-sm">{msg}</p>}
      </section>

      <BouncedAddresses />
    </div>
  );
}

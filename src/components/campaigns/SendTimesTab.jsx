import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Plus, Trash2, Mail, Facebook, Briefcase, Home, Save, CheckCircle2 } from "lucide-react";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const pct = (x) => x == null ? "—" : `${Math.round(x * 100)}%`;
const hh = (h) => `${String(h).padStart(2, "0")}:00`;

function SlotEditor({ title, icon: Icon, hint, slots, onChange, disabled }) {
  const set = (i, v) => onChange(slots.map((s, j) => (j === i ? { ...s, ...v } : s)));
  return (
    <div className="rounded-lg border border-border p-3 space-y-2">
      <p className="text-sm font-medium flex items-center gap-1.5"><Icon className="h-4 w-4 text-primary" /> {title}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {slots.map((s, i) => (
        <div key={i} className="flex items-center gap-2 flex-wrap">
          <div className="flex gap-0.5">
            {ORDER.map((d) => (
              <button key={d} disabled={disabled} onClick={() => set(i, { days: s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d] })}
                className={`w-9 py-1 text-xs rounded border ${s.days.includes(d) ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"}`}>{DAYS[d]}</button>
            ))}
          </div>
          <Input type="time" value={s.time} disabled={disabled} onChange={(e) => set(i, { time: e.target.value })} className="h-8 w-28 text-sm" />
          {slots.length > 1 && !disabled && <button onClick={() => onChange(slots.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>}
        </div>
      ))}
      {!disabled && slots.length < 8 && (
        <button onClick={() => onChange([...slots, { days: [2, 3, 4], time: "10:00" }])} className="text-xs text-primary flex items-center gap-1"><Plus className="h-3 w-3" /> Add a time</button>
      )}
    </div>
  );
}

/** Campaigns → Timing: default send times, the daily email cap, and what the PSA has learned. */
export default function SendTimesTab() {
  const [d, setD] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    base44.functions.invoke("sendTimes", { action: "get" }).then((r) => { setD(r.data); setCfg(r.data.config); }).catch((e) => setMsg({ err: true, text: e?.response?.data?.error || e.message }));
  }, []);

  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await base44.functions.invoke("sendTimes", { action: "save", config: cfg });
      if (r.data?.error) throw new Error(r.data.error);
      setCfg(r.data.config); setMsg({ text: "Saved." });
    } catch (e) { setMsg({ err: true, text: e?.response?.data?.error || e.message }); }
    setBusy(false);
  };

  if (!d || !cfg) return msg ? <p className="text-sm text-red-600">{msg.text}</p> : <div className="py-10 text-center"><Loader2 className="h-5 w-5 animate-spin inline" /></div>;
  const ro = !d.can_edit;
  const up = (v) => setCfg({ ...cfg, ...v });
  const e = d.email, f = d.facebook;
  const emailRows = e.rows.filter((r) => r.sent >= 5).sort((a, b) => b.open_rate - a.open_rate).slice(0, 8);

  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <div className="space-y-4">
        <div className="bg-card border border-border rounded-xl p-4 space-y-3">
          <p className="font-semibold flex items-center gap-1.5"><Mail className="h-4 w-4" /> Campaign emails</p>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" disabled={ro} checked={cfg.personal} onChange={(ev) => up({ personal: ev.target.checked })} />
            <span>Send at each client's own reading time when we know it
              <span className="block text-xs text-muted-foreground">From 2 or more opens or clicks on different emails. {e.clients_with_own_time} client{e.clients_with_own_time !== 1 ? "s" : ""} so far.</span></span>
          </label>
          <div className="flex items-center gap-2 text-sm flex-wrap">
            <span>Keep their times between</span>
            <Input type="time" disabled={ro} value={cfg.window_from} onChange={(ev) => up({ window_from: ev.target.value })} className="h-8 w-28" />
            <span>and</span>
            <Input type="time" disabled={ro} value={cfg.window_until} onChange={(ev) => up({ window_until: ev.target.value })} className="h-8 w-28" />
          </div>
          <SlotEditor title="Business clients" icon={Briefcase} hint="Client category Business or Both, and managed services clients." slots={cfg.business} disabled={ro} onChange={(business) => up({ business })} />
          <SlotEditor title="Home clients" icon={Home} hint="Everyone else (Residential)." slots={cfg.home} disabled={ro} onChange={(home) => up({ home })} />
          <div className="rounded-lg border border-border p-3 space-y-1">
            <div className="flex items-center gap-2 text-sm">
              <span className="font-medium">Campaign emails a day</span>
              <Input type="number" min={0} disabled={ro} value={cfg.email_daily_cap} onChange={(ev) => up({ email_daily_cap: Number(ev.target.value) })} className="h-8 w-28" />
            </div>
            <p className="text-xs text-muted-foreground">Bigger send-outs carry on the next day at the same time. The monthly allowance, the reserve for ticket and invoice emails and the sending speed are in Settings → Email Limits. 0 means no limit.</p>
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 space-y-3">
          <p className="font-semibold flex items-center gap-1.5"><Facebook className="h-4 w-4" /> Facebook posts</p>
          <SlotEditor title="Default posting times" icon={Facebook} hint="Best time picks the next of these, unless our own posts show a better time, or the post's email is scheduled (then it goes up 30 minutes before)." slots={cfg.facebook} disabled={ro} onChange={(facebook) => up({ facebook })} />
        </div>

        {!ro && (
          <div className="flex items-center gap-3">
            <Button onClick={save} disabled={busy} className="gap-1.5">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save</Button>
            <button className="text-xs text-muted-foreground hover:underline" onClick={() => setCfg(d.defaults)}>Reset to defaults</button>
            {msg && <span className={`text-sm ${msg.err ? "text-red-600" : "text-emerald-700"} flex items-center gap-1`}>{!msg.err && <CheckCircle2 className="h-4 w-4" />}{msg.text}</span>}
          </div>
        )}
        {ro && <p className="text-xs text-muted-foreground">Only admins and managers can change these.</p>}
      </div>

      <div className="space-y-4">
        <div className="bg-card border border-border rounded-xl p-4 space-y-2">
          <p className="font-semibold">What we've learned: emails</p>
          <p className="text-xs text-muted-foreground">{e.total_sent} emails in the last year, {e.total_opened} opened and {e.total_clicked} clicked within 3 days. Opens in the first 3 minutes are left out, as they're often a mail app fetching the email rather than a person.</p>
          {emailRows.length === 0 ? <p className="text-sm text-muted-foreground">Not enough sends yet to compare times.</p> : (
            <table className="w-full text-xs">
              <thead><tr className="text-muted-foreground"><th className="text-left font-normal py-1">Sent on</th><th className="text-right font-normal">Emails</th><th className="text-right font-normal">Opened</th><th className="text-right font-normal">Clicked</th></tr></thead>
              <tbody>{emailRows.map((r) => (
                <tr key={`${r.dow}${r.hour}`} className="border-t border-border"><td className="py-1">{DAYS[r.dow]} {hh(r.hour)}</td><td className="text-right">{r.sent}</td><td className="text-right">{pct(r.open_rate)}</td><td className="text-right">{pct(r.click_rate)}</td></tr>
              ))}</tbody>
            </table>
          )}
          {e.rows.length < 4 && <p className="text-xs text-muted-foreground">Emails have only gone out at {e.rows.length} different time{e.rows.length !== 1 ? "s" : ""} so far, so this can't say much yet. Sending at the best time spreads them out, and this fills in.</p>}
        </div>

        <div className="bg-card border border-border rounded-xl p-4 space-y-2">
          <p className="font-semibold">What we've learned: Facebook</p>
          {f.posts === 0 ? <p className="text-sm text-muted-foreground">No posts published to Facebook from the PSA yet.</p> : (
            <>
              <p className="text-xs text-muted-foreground">{f.posts} post{f.posts !== 1 ? "s" : ""}. Engagement is reactions, comments (×2), shares (×3) and clicks, divided by reach. It starts steering the best time after 6 posts.</p>
              <table className="w-full text-xs">
                <thead><tr className="text-muted-foreground"><th className="text-left font-normal py-1">Posted on</th><th className="text-right font-normal">Posts</th><th className="text-right font-normal">Engagement</th></tr></thead>
                <tbody>{f.rows.slice(0, 8).map((r) => (
                  <tr key={`${r.dow}${r.hour}`} className="border-t border-border"><td className="py-1">{DAYS[r.dow]} {hh(r.hour)}</td><td className="text-right">{r.posts}</td><td className="text-right">{r.engagement == null ? "—" : `${(r.engagement * 100).toFixed(1)}%`}</td></tr>
                ))}</tbody>
              </table>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

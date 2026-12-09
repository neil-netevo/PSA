import { useEffect, useMemo, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronLeft, ChevronRight, Mail, Clock, Facebook, Linkedin, CalendarCheck, AlertTriangle, Loader2 } from "lucide-react";

// Campaign calendar: a month of campaign emails (sent and booked) and social posts, so newsletters,
// offers and posts are spread out and clients aren't flooded. The spacing rule itself is enforced
// when a send-out is planned: nobody gets two marketing emails within the gap.

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtWhen = (s) => s ? new Date(s).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const fmtDay = (s) => s ? new Date(s).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" }) : "—";
const short = (s, n = 34) => { const t = String(s || "").replace(/^Post:\s*/, ""); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

export default function CalendarTab() {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [gap, setGap] = useState("");
  const [saving, setSaving] = useState(false);
  const [picked, setPicked] = useState(null);

  // Whole weeks, Monday first.
  const grid = useMemo(() => {
    const first = new Date(month);
    const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
    const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    const end = new Date(last); end.setDate(last.getDate() + (6 - ((last.getDay() + 6) % 7)));
    const days = [];
    for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) days.push(new Date(d));
    return days;
  }, [month]);

  const load = () => {
    setErr("");
    base44.functions.invoke("sendTimes", { action: "calendar", from: iso(grid[0]), to: iso(grid[grid.length - 1]) })
      .then((r) => { setData(r.data); setGap(String(r.data?.rules?.gap_days ?? "")); })
      .catch((e) => setErr(e?.response?.data?.error || e.message));
  };
  useEffect(load, [grid]);

  const saveGap = async () => {
    setSaving(true);
    try { await base44.functions.invoke("sendTimes", { action: "set_gap", gap_days: Number(gap) }); load(); }
    catch (e) { setErr(e?.response?.data?.error || e.message); }
    setSaving(false);
  };

  const today = iso(new Date());
  const cap = data?.rules?.daily_cap || 0;
  const dayInfo = (d) => data?.days?.[iso(d)] || { emails: [], posts: [], marketing: 0 };
  // A busy day: two different newsletters, or more than the daily cap.
  const warnOf = (info) => {
    const campaigns = new Set(info.emails.filter((e) => e.marketing).map((e) => e.template_id));
    if (campaigns.size > 1) return "Two newsletters on one day";
    if (cap && info.marketing > cap) return `Over ${cap} emails`;
    return "";
  };
  const sel = picked ? dayInfo(picked) : null;

  return (
    <div className="space-y-4">
      {/* The rules and what's next */}
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4 space-y-2">
          <p className="text-sm font-semibold text-foreground">Spacing rule</p>
          <div className="flex items-center gap-2 text-sm text-foreground flex-wrap">
            <span>No client gets more than one newsletter every</span>
            <Input type="number" min={0} max={60} value={gap} onChange={(e) => setGap(e.target.value)} disabled={!data?.can_edit} className="h-8 w-16 text-sm" />
            <span>days</span>
            {data?.can_edit && String(data?.rules?.gap_days) !== gap && (
              <Button size="sm" className="h-8" onClick={saveGap} disabled={saving || gap === ""}>{saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}</Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">When you send a newsletter, anyone who had one more recently is moved to their next send day after the gap. Ticket follow-ups and feedback requests don't count. 0 turns it off.</p>
          {cap > 0 && <p className="text-xs text-muted-foreground">Up to {cap} campaign emails a day; bigger send-outs spread over several days.</p>}
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
          <p className="text-sm font-semibold text-foreground flex items-center gap-1.5"><CalendarCheck className="h-4 w-4 text-primary" /> Next good time for a newsletter</p>
          {data ? (
            <>
              <p className="text-sm text-foreground"><span className="text-muted-foreground">Business:</span> {fmtWhen(data.next_business)}</p>
              <p className="text-sm text-foreground"><span className="text-muted-foreground">Home:</span> {fmtWhen(data.next_home)}</p>
              <p className="text-xs text-muted-foreground">Last newsletter: {data.last_newsletter ? fmtWhen(data.last_newsletter) : "none yet"}. Sending "at the best time" picks these for you.</p>
            </>
          ) : <p className="text-sm text-muted-foreground">Loading…</p>}
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
          <p className="text-sm font-semibold text-foreground">Weekly rhythm</p>
          {data ? (
            <>
              <p className="text-xs text-foreground"><Mail className="inline h-3 w-3 mr-1 text-blue-600" />Business emails: {data.rules.business}</p>
              <p className="text-xs text-foreground"><Mail className="inline h-3 w-3 mr-1 text-blue-600" />Home emails: {data.rules.home}</p>
              <p className="text-xs text-foreground"><Facebook className="inline h-3 w-3 mr-1 text-indigo-600" />Facebook: {data.rules.facebook}</p>
              <p className="text-xs text-muted-foreground">Change these on the Timing tab.</p>
            </>
          ) : <p className="text-sm text-muted-foreground">Loading…</p>}
        </div>
      </div>

      {err && <p className="text-sm text-red-600">{err}</p>}

      {/* Month */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft className="h-4 w-4" /></Button>
          <div className="flex items-center gap-3">
            <p className="font-semibold text-foreground">{month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</p>
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Today</Button>
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <div className="grid grid-cols-7 text-xs font-medium text-muted-foreground border-b border-border">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="px-2 py-1.5">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {grid.map((d) => {
            const k = iso(d), info = dayInfo(d), warn = warnOf(info);
            const other = d.getMonth() !== month.getMonth();
            return (
              <button key={k} onClick={() => setPicked(d)}
                className={`min-h-[92px] text-left border-b border-r border-border p-1.5 align-top hover:bg-muted/50 transition-colors ${other ? "opacity-45" : ""} ${warn ? "bg-amber-500/10" : ""} ${picked && iso(picked) === k ? "ring-2 ring-inset ring-primary" : ""}`}>
                <div className="flex items-center justify-between mb-1">
                  <span className={`text-xs font-medium ${k === today ? "bg-primary text-primary-foreground rounded-full px-1.5" : "text-foreground"}`}>{d.getDate()}</span>
                  {warn && <AlertTriangle className="h-3 w-3 text-amber-600" title={warn} />}
                </div>
                <div className="space-y-0.5">
                  {info.emails.slice(0, 3).map((e) => (
                    <div key={`${e.template_id}${e.kind}`} title={`${e.name}: ${e.count} ${e.kind === "booked" ? "booked" : "sent"}`}
                      className={`text-[10px] leading-tight rounded px-1 py-0.5 truncate ${e.kind === "booked" ? "border border-dashed border-blue-400 text-blue-700 dark:text-blue-300" : e.marketing ? "bg-blue-500/15 text-blue-700 dark:text-blue-300" : "bg-slate-500/15 text-slate-600 dark:text-slate-300"}`}>
                      {e.kind === "booked" ? <Clock className="inline h-2.5 w-2.5 mr-0.5" /> : <Mail className="inline h-2.5 w-2.5 mr-0.5" />}{short(e.name, 22)} · {e.count}
                    </div>
                  ))}
                  {info.posts.slice(0, 2).map((p) => (
                    <div key={p.post_id + p.network} title={`${p.network} ${p.status}: ${p.title}`}
                      className={`text-[10px] leading-tight rounded px-1 py-0.5 truncate ${p.status === "scheduled" ? "border border-dashed border-indigo-400 text-indigo-700 dark:text-indigo-300" : "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"}`}>
                      {p.network === "linkedin" ? <Linkedin className="inline h-2.5 w-2.5 mr-0.5" /> : <Facebook className="inline h-2.5 w-2.5 mr-0.5" />}{short(p.title, 22)}
                    </div>
                  ))}
                  {info.emails.length + info.posts.length > 5 && <div className="text-[10px] text-muted-foreground">+{info.emails.length + info.posts.length - 5} more</div>}
                </div>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-2 text-[11px] text-muted-foreground border-t border-border">
          <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-blue-500/30 mr-1 align-middle" />Newsletter sent</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-sm border border-dashed border-blue-400 mr-1 align-middle" />Booked</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-slate-500/30 mr-1 align-middle" />Ticket follow-up</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-indigo-500/30 mr-1 align-middle" />Social post</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-amber-500/30 mr-1 align-middle" />Too busy</span>
        </div>
      </div>

      {/* The chosen day */}
      {picked && sel && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-2">
          <p className="font-semibold text-foreground">{fmtDay(picked)}</p>
          {warnOf(sel) && <p className="text-xs text-amber-700 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{warnOf(sel)}: consider moving one to another day.</p>}
          {!sel.emails.length && !sel.posts.length && <p className="text-sm text-muted-foreground">Nothing on this day.</p>}
          {sel.emails.map((e) => (
            <p key={`${e.template_id}${e.kind}`} className="text-sm text-foreground flex justify-between gap-3">
              <span>{e.kind === "booked" ? "🕑 " : "✉️ "}{e.name.replace(/^Post:\s*/, "")}{!e.marketing && <span className="text-xs text-muted-foreground"> (ticket follow-up)</span>}</span>
              <span className="tabular-nums text-muted-foreground">{e.count} {e.kind === "booked" ? "booked" : "sent"}{e.failed ? `, ${e.failed} failed` : ""}</span>
            </p>
          ))}
          {sel.posts.map((p) => (
            <p key={p.post_id + p.network} className="text-sm text-foreground flex justify-between gap-3">
              <span>{p.network === "linkedin" ? "LinkedIn" : "Facebook"}: {p.title}</span>
              <span className="text-muted-foreground text-xs">{p.status === "scheduled" ? "scheduled " : ""}{new Date(p.at).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" })}</span>
            </p>
          ))}
          {sel.emails.some((e) => e.kind === "booked") && <p className="text-xs text-muted-foreground">Booked send-outs can be cancelled on the Results tab under Scheduled.</p>}
        </div>
      )}

      {/* Approved posts waiting to go */}
      {data?.ready?.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-2">
          <p className="text-sm font-semibold text-foreground">Approved and ready to send ({data.ready.length})</p>
          <p className="text-xs text-muted-foreground">Send one at a time, on the next good day above, so they're spread out rather than all in the same week.</p>
          {data.ready.map((r) => <p key={r.post_id} className="text-sm text-foreground">• {r.title}</p>)}
        </div>
      )}
    </div>
  );
}

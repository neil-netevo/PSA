import { useEffect, useMemo, useState } from "react";
import { base44 } from "@/api/base44Client";
import { X, Send, CheckCircle, AlertCircle, Search, Loader2, Users, MousePointerClick, CalendarClock, Sparkles, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BLOCK_LABELS } from "@/lib/marketingConsent";
import { runCampaignSend } from "@/lib/campaignSend";

export default function SendCampaignModal({ templates, audiences = [], preSelectedTemplate, preSelectedAudienceId, onClose, onSent }) {
  const [templateId, setTemplateId] = useState(preSelectedTemplate?.id || "");
  const [mode, setMode] = useState(audiences.length ? "audience" : "pick");
  const [audienceId, setAudienceId] = useState(preSelectedAudienceId || "");
  const [members, setMembers] = useState(null);       // [{id,name,email,can_email,reason}]
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [selected, setSelected] = useState([]);
  const [search, setSearch] = useState("");
  const [progress, setProgress] = useState(null);     // {done,total}
  const [results, setResults] = useState(null);
  const [when, setWhen] = useState("best");          // now | at | best
  const [at, setAt] = useState("");                  // datetime-local, UK time
  const [plan, setPlan] = useState(null);            // preview from the server
  const [planErr, setPlanErr] = useState("");
  const [scheduled, setScheduled] = useState(null);

  const activeTemplates = templates.filter(t => t.is_active);
  const template = templates.find(t => t.id === templateId);
  const isMarketing = template?.is_marketing === true;
  const audience = audiences.find(a => a.id === audienceId);

  // Load who can be sent to: the chosen audience, or every active client for hand-picking.
  useEffect(() => {
    if (mode === "audience" && !audienceId) { setMembers(null); return; }
    let cancelled = false;
    setLoadingMembers(true);
    setSelected([]);
    const payload = mode === "audience" ? { action: "members", audience_id: audienceId } : { action: "members", rules: {} };
    base44.functions.invoke("campaignAudience", payload)
      .then(r => { if (!cancelled) setMembers(r.data.members || []); })
      .catch(() => { if (!cancelled) setMembers([]); })
      .finally(() => { if (!cancelled) setLoadingMembers(false); });
    return () => { cancelled = true; };
  }, [mode, audienceId]);

  const sendable = (m) => m.email && (!isMarketing || m.can_email);

  // In audience mode everyone sendable is included; in pick mode only those ticked.
  const recipients = useMemo(() => {
    if (!members) return [];
    if (mode === "audience") return members.filter(sendable);
    return members.filter(m => selected.includes(m.id) && sendable(m));
  }, [members, mode, selected, isMarketing]);

  // Marketing defaults to the best time; service messages to now.
  useEffect(() => { if (template) setWhen(template.is_marketing ? "best" : "now"); }, [templateId]);

  // Preview when the emails would go out (and what the daily cap does to it).
  const recipientKey = recipients.map(r => r.id).join(",");
  useEffect(() => {
    setPlan(null); setPlanErr("");
    if (!templateId || !recipients.length || (when === "at" && !at)) return;
    let cancelled = false;
    const t = setTimeout(() => {
      base44.functions.invoke("sendCampaignEmail", { action: "plan", template_id: templateId, client_ids: recipients.map(r => r.id), mode: when, at: when === "at" ? new Date(at).toISOString() : undefined })
        .then(r => { if (cancelled) return; if (r.data?.success) setPlan(r.data); else setPlanErr(r.data?.error || "Couldn't work out the times"); })
        .catch(e => { if (!cancelled) setPlanErr(e?.response?.data?.error || e.message); });
    }, 400);
    return () => { cancelled = true; clearTimeout(t); };
  }, [templateId, recipientKey, when, at]);

  const blocked = useMemo(() => {
    if (!members || mode !== "audience") return {};
    const out = {};
    for (const m of members) if (!sendable(m)) { const r = m.email ? m.reason : "no_email"; out[r] = (out[r] || 0) + 1; }
    return out;
  }, [members, mode, isMarketing]);

  const pickList = useMemo(() => {
    if (!members) return [];
    const q = search.toLowerCase();
    return members.filter(m => m.email && (!q || m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q))).slice(0, 300);
  }, [members, search]);

  // "Now" goes straight out unless the daily cap pushes some to later days; the rest go on the queue.
  const queueIt = when !== "now" || (plan && (plan.pushed > 0 || plan.spaced > 0));

  const handleSend = async () => {
    if (!template || recipients.length === 0) return;
    const ids = recipients.map(r => r.id);
    const batch_id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    if (queueIt) {
      if (!plan) return;
      if (!confirm(`Schedule "${template.name}" for ${recipients.length} client${recipients.length !== 1 ? "s" : ""}, ${describeSpan(plan.slots)}?`)) return;
      setProgress({ done: 0, total: ids.length });
      try {
        const r = await base44.functions.invoke("sendCampaignEmail", {
          action: "schedule", template_id: templateId, client_ids: ids, batch_id, mode: when, at: when === "at" ? new Date(at).toISOString() : undefined,
          audience_id: audience?.id, audience_name: audience?.name, soft_opt_in: mode === "audience" && !!audience?.rules?.include_soft_opt_in,
        });
        if (!r.data?.success) throw new Error(r.data?.error || "Couldn't schedule it");
        setScheduled(r.data);
      } catch (e) { setPlanErr(e?.response?.data?.error || e.message); }
      setProgress(null);
      return;
    }
    if (!confirm(`Send "${template.name}" to ${recipients.length} client${recipients.length !== 1 ? "s" : ""} now?`)) return;
    const r = await runCampaignSend({
      template_id: templateId, ids, batch_id, audience_id: audience?.id, audience_name: audience?.name,
      soft_opt_in: mode === "audience" && !!audience?.rules?.include_soft_opt_in, onProgress: setProgress,
    });
    setResults(r);
  };

  const nameOf = (id) => members?.find(m => m.id === id)?.name || id;

  if (scheduled) {
    return (
      <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
        <div className="bg-card border border-border rounded-xl w-full max-w-md p-6 space-y-4">
          <h2 className="font-semibold text-lg text-foreground flex items-center gap-2"><CalendarClock className="h-5 w-5 text-primary" /> Campaign scheduled</h2>
          <PlanList plan={scheduled} />
          <p className="text-xs text-muted-foreground">It's on the Results tab under Scheduled, where you can cancel it before it goes.</p>
          <div className="flex justify-end pt-1"><Button onClick={onSent}>Done</Button></div>
        </div>
      </div>
    );
  }

  if (results) {
    const ok = results.list.filter(r => r.success);
    const skipped = results.list.filter(r => r.skipped);
    const failed = results.list.filter(r => !r.success && !r.skipped && !r.quota);
    const unsent = results.list.filter(r => r.quota);
    return (
      <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
        <div className="bg-card border border-border rounded-xl w-full max-w-md p-6 space-y-4">
          <h2 className="font-semibold text-lg text-foreground">{results.queued ? "Campaign queued" : results.quotaStopped ? "Sending stopped" : "Campaign sent"}</h2>
          {results.queued && <p className="text-sm text-muted-foreground">It's outside working hours, so the emails will go out when quiet hours end.</p>}
          {ok.length > 0 && (
            <div className="flex items-center gap-2 text-emerald-700 bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3">
              <CheckCircle className="h-4 w-4 flex-shrink-0" />
              <span className="text-sm font-medium">{ok.length} email{ok.length !== 1 ? "s" : ""} sent</span>
            </div>
          )}
          {skipped.length > 0 && <p className="text-sm text-muted-foreground">{skipped.length} skipped (no consent, unsubscribed or bounced).</p>}
          {results.quotaStopped && (
            <div className="flex gap-2 text-amber-800 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
              <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <p className="text-sm">
                <span className="font-medium">Sending stopped: {/Settings/.test(unsent[0]?.error || "") ? unsent[0].error.replace(/^Not sent: /, "") : "the email sending quota is used up"}.</span>{" "}
                {unsent.length} client{unsent.length !== 1 ? "s were" : " was"} not sent to. They're saved as failed, so once there's room again (or after raising the limit in Settings → Email Limits) use <span className="font-medium">Retry failed</span> on the Results tab.
              </p>
            </div>
          )}
          {failed.length > 0 && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 space-y-1 max-h-48 overflow-y-auto">
              <div className="flex items-center gap-2 text-red-600"><AlertCircle className="h-4 w-4" /><span className="text-sm font-medium">{failed.length} failed</span></div>
              {failed.map((f, i) => <p key={i} className="text-xs text-red-600 pl-6">{nameOf(f.client_id)}: {f.error}</p>)}
            </div>
          )}
          <div className="flex justify-end pt-1"><Button onClick={onSent}>Done</Button></div>
        </div>
      </div>
    );
  }

  const sending = !!progress;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <h2 className="font-semibold text-foreground text-lg">Send Campaign</h2>
          <div className="flex gap-2 items-center">
            <Button variant="outline" onClick={onClose} disabled={sending}>Cancel</Button>
            <Button className="gap-1.5" disabled={!template || recipients.length === 0 || sending || loadingMembers || !plan} onClick={handleSend}>
              {sending
                ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> {progress.done}/{progress.total}</>
                : queueIt
                  ? <><CalendarClock className="h-3.5 w-3.5" /> Schedule {recipients.length || "…"}</>
                  : <><Send className="h-3.5 w-3.5" /> Send to {recipients.length || "…"}</>}
            </Button>
            {!sending && <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
          </div>
        </div>

        {sending && (
          <div className="h-1 bg-muted"><div className="h-1 bg-primary transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
        )}

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block font-medium">Template</label>
            <select value={templateId} onChange={e => setTemplateId(e.target.value)} disabled={sending}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              <option value="">Choose a template</option>
              {activeTemplates.map(t => <option key={t.id} value={t.id}>{t.name} ({t.is_marketing ? "marketing" : "service"})</option>)}
            </select>
            {template && (
              <p className="text-xs text-muted-foreground mt-1.5">
                Subject: {template.subject}
                {isMarketing
                  ? <span className="block mt-1">Marketing: only clients we may market to will receive it.</span>
                  : <span className="block mt-1">Service message: sent to anyone with an email address.</span>}
              </p>
            )}
            <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1"><MousePointerClick className="h-3 w-3" /> Links are tracked per client and an unsubscribe link is added.</p>
          </div>

          <div className="flex gap-1 bg-muted rounded-md p-0.5 w-fit">
            {[["audience", "Audience"], ["pick", "Pick clients"]].map(([k, l]) => (
              <button key={k} disabled={sending} onClick={() => setMode(k)}
                className={`px-3 py-1.5 text-xs rounded ${mode === k ? "bg-background shadow-sm font-medium text-foreground" : "text-muted-foreground"}`}>{l}</button>
            ))}
          </div>

          {mode === "audience" ? (
            <div className="space-y-3">
              {audiences.length === 0 ? (
                <p className="text-sm text-muted-foreground">No audiences yet. Create one on the Audiences tab.</p>
              ) : (
                <select value={audienceId} onChange={e => setAudienceId(e.target.value)} disabled={sending}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="">Choose an audience</option>
                  {audiences.map(a => <option key={a.id} value={a.id}>{a.name}{a.last_count != null ? ` (${a.last_count})` : ""}</option>)}
                </select>
              )}
              {loadingMembers && <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Working out who's in it…</p>}
              {members && !loadingMembers && audienceId && (
                <div className="rounded-lg border border-border p-3 text-sm space-y-1">
                  <p className="flex items-center gap-2 font-medium text-foreground"><Users className="h-4 w-4" /> {members.length} clients in audience, {recipients.length} will receive it</p>
                  {Object.entries(blocked).map(([k, n]) => (
                    <p key={k} className="text-xs text-muted-foreground pl-6">{n} left out: {BLOCK_LABELS[k] || k}</p>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs text-muted-foreground font-medium">Clients with an email address</label>
                <div className="flex gap-2">
                  <button onClick={() => setSelected(pickList.filter(sendable).map(m => m.id))} className="text-xs text-primary hover:underline">Select shown</button>
                  <span className="text-muted-foreground/40">·</span>
                  <button onClick={() => setSelected([])} className="text-xs text-muted-foreground hover:underline">Clear</button>
                </div>
              </div>
              <div className="relative mb-2">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search clients…" className="pl-8 h-8 text-sm" />
              </div>
              <div className="border border-border rounded-lg max-h-72 overflow-y-auto divide-y divide-border">
                {loadingMembers ? (
                  <p className="text-center py-6 text-xs text-muted-foreground">Loading…</p>
                ) : pickList.length === 0 ? (
                  <p className="text-center py-6 text-xs text-muted-foreground">No clients found</p>
                ) : pickList.map(m => {
                  const ok = sendable(m);
                  return (
                    <label key={m.id} className={`flex items-center gap-3 px-3 py-2 ${ok ? "cursor-pointer hover:bg-muted/50" : "opacity-50"}`}>
                      <input type="checkbox" disabled={!ok} checked={selected.includes(m.id)}
                        onChange={() => setSelected(s => s.includes(m.id) ? s.filter(x => x !== m.id) : [...s, m.id])} className="rounded flex-shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-foreground font-medium truncate">{m.name}</p>
                        <p className="text-xs text-muted-foreground truncate">{m.email}</p>
                      </div>
                      {!ok && <span className="text-[11px] text-muted-foreground flex-shrink-0">{BLOCK_LABELS[m.reason] || m.reason}</span>}
                    </label>
                  );
                })}
              </div>
              {selected.length > 0 && <p className="text-xs text-muted-foreground mt-1.5">{selected.length} selected</p>}
            </div>
          )}

          <div className="space-y-2 border-t border-border pt-4">
            <label className="text-xs text-muted-foreground font-medium block">When</label>
            <div className="flex gap-1 bg-muted rounded-md p-0.5 w-fit">
              {[["best", "Best time", Sparkles], ["at", "At a time", CalendarClock], ["now", "Now", Zap]].map(([k, l, Icon]) => (
                <button key={k} disabled={sending} onClick={() => setWhen(k)}
                  className={`px-3 py-1.5 text-xs rounded flex items-center gap-1 ${when === k ? "bg-background shadow-sm font-medium text-foreground" : "text-muted-foreground"}`}><Icon className="h-3 w-3" />{l}</button>
              ))}
            </div>
            {when === "best" && <p className="text-xs text-muted-foreground">Clients who've opened our emails before get it at the time they usually read them. Everyone else gets the next business or home slot (Campaigns → Timing).</p>}
            {when === "at" && <Input type="datetime-local" value={at} onChange={e => setAt(e.target.value)} className="h-8 w-auto text-sm" disabled={sending} />}
            {recipients.length > 0 && template && (when !== "at" || at) && (
              planErr ? <p className="text-xs text-red-600">{planErr}</p>
                : !plan ? <p className="text-xs text-muted-foreground flex items-center gap-1.5"><Loader2 className="h-3 w-3 animate-spin" /> Working out the times…</p>
                : (when !== "now" || plan.pushed > 0 || plan.spaced > 0) && <PlanList plan={plan} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const fmtSlot = (iso) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fmtDay = (iso) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });
function describeSpan(slots) {
  if (!slots?.length) return "";
  const a = slots[0].at, b = slots[slots.length - 1].at;
  return fmtDay(a) === fmtDay(b) ? (slots.length === 1 ? `at ${fmtSlot(a)}` : `on ${fmtDay(a)}`) : `from ${fmtDay(a)} to ${fmtDay(b)}`;
}

/** When the emails will go: the busiest times first are less useful than in order, so in order. */
function PlanList({ plan }) {
  const now = Date.now();
  const rows = plan.slots || [];
  // Group by day so 70 personal times don't make a 70-line list.
  const days = [];
  for (const s of rows) {
    const d = fmtDay(s.at);
    let g = days.find(x => x.day === d);
    if (!g) days.push(g = { day: d, count: 0, personal: 0, times: [] });
    g.count += s.count; g.personal += s.personal || 0; g.times.push(s);
  }
  return (
    <div className="rounded-lg border border-border p-3 text-sm space-y-1.5">
      {days.slice(0, 10).map(g => {
        const main = g.times.filter(t => t.count - (t.personal || 0) > 0).sort((a, b) => b.count - a.count);
        return (
          <p key={g.day} className="flex justify-between gap-3">
            <span className="text-foreground">{g.day}
              <span className="text-muted-foreground">{main.length ? ` · ${main.slice(0, 3).map(t => new Date(t.at).getTime() <= now + 60000 ? "straight away" : new Date(t.at).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" })).join(", ")}` : ""}
                {g.personal ? `${main.length ? " +" : " ·"} ${g.personal} at their own time` : ""}</span></span>
            <span className="font-medium tabular-nums">{g.count}</span>
          </p>
        );
      })}
      {days.length > 10 && <p className="text-xs text-muted-foreground">…and {days.length - 10} more days</p>}
      {plan.personal > 0 && <p className="text-xs text-muted-foreground pt-1">{plan.personal} client{plan.personal !== 1 ? "s" : ""} will get it at the time they usually open our emails.</p>}
      {plan.pushed > 0 && <p className="text-xs text-amber-700 pt-1">{plan.pushed} moved to later days to keep to {plan.cap} campaign emails a day.</p>}
      {plan.spaced > 0 && <p className="text-xs text-amber-700 pt-1">{plan.spaced} moved later so nobody gets two newsletters within {plan.gap_days} days (Campaign calendar).</p>}
      {plan.budget && plan.budget.campaign_left !== null && plan.total > plan.budget.campaign_left && <p className="text-xs text-red-700 pt-1">Only {plan.budget.campaign_left.toLocaleString("en-GB")} more campaign emails can go this month ({plan.budget.reason}). The rest will be stopped and saved for Retry failed. You can change this in Settings → Email Limits.</p>}
    </div>
  );
}

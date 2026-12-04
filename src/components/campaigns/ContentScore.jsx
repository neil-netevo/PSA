import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Loader2, TrendingUp, RefreshCw, ChevronDown, ChevronUp, Gauge } from "lucide-react";
import { Button } from "@/components/ui/button";

const tone = (n) => n >= 65 ? "text-emerald-600 border-emerald-500/40 bg-emerald-500/10" : n >= 45 ? "text-amber-600 border-amber-500/40 bg-amber-500/10" : "text-red-600 border-red-500/40 bg-red-500/10";
const barTone = (n) => n >= 65 ? "bg-emerald-500" : n >= 45 ? "bg-amber-500" : "bg-red-500";

/** Sort helper: best score first, unscored last. */
export const byScore = (a, b) => (b.score?.overall ?? -1) - (a.score?.overall ?? -1);

/** The score of an idea or post: overall, and open / click / read bars, with the reason and a tip. */
export function ScoreBadge({ score, compact = false, onRescore, busy }) {
  const [open, setOpen] = useState(false);
  if (!score) return onRescore ? (
    <button onClick={onRescore} disabled={busy} className="text-[11px] px-2 py-0.5 rounded-full border border-dashed border-border text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
      {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Gauge className="h-3 w-3" />} Score it
    </button>
  ) : null;
  const bars = [["Opened", score.open], ["Clicked", score.click], ["Read", score.read]];
  return (
    <div className="space-y-1.5" onClick={(e) => e.preventDefault()}>
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(o => !o); }}
        title="Read and click potential, compared with our past emails (50 = our average)"
        className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold inline-flex items-center gap-1 ${tone(score.overall)}`}>
        <TrendingUp className="h-3 w-3" /> {score.overall}{!compact && <span className="font-normal"> · ~{score.est_open_rate}% open · ~{score.est_click_rate}% click</span>}
        {score.stale && <span className="font-normal opacity-70"> (changed)</span>}
        {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
      </button>
      {open && (
        <div className="rounded-lg border border-border bg-muted/40 p-2.5 space-y-1.5 text-xs" onClick={(e) => e.stopPropagation()}>
          {bars.map(([l, v]) => (
            <div key={l} className="flex items-center gap-2">
              <span className="w-14 text-muted-foreground">{l}</span>
              <div className="flex-1 h-1.5 rounded bg-muted overflow-hidden relative">
                <div className={`h-full ${barTone(v)}`} style={{ width: `${v}%` }} />
                <div className="absolute top-0 bottom-0 w-px bg-foreground/40" style={{ left: "50%" }} title="Our average" />
              </div>
              <span className="w-7 text-right tabular-nums">{v}</span>
            </div>
          ))}
          <p className="text-muted-foreground">Expect about {score.est_open_rate}% to open and {score.est_click_rate}% to click.</p>
          {score.reason && <p>{score.reason}</p>}
          {score.tip && <p><span className="font-medium">To score higher:</span> {score.tip}</p>}
          <p className="text-[10px] text-muted-foreground">Based on {score.based_on?.emails || 0} emails across {score.based_on?.posts || 0} posts. The line marks our average.</p>
          {onRescore && <Button size="sm" variant="outline" className="h-6 text-[11px] gap-1" disabled={busy} onClick={(e) => { e.preventDefault(); onRescore(); }}>{busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />} Score again</Button>}
        </div>
      )}
    </div>
  );
}

/** What our clients open, click and read: averages, lessons, best posts and topics. */
export function ContentInsights({ onScoredAll, scoreAllLabel = "Score all" }) {
  const [data, setData] = useState(null);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const load = async (relearn) => {
    setBusy(relearn ? "learn" : ""); setErr("");
    try { const r = await base44.functions.invoke("contentScore", { action: "insights", relearn }); setData(r.data.learned); }
    catch (e) { setErr(e?.response?.data?.error || e.message); }
    setBusy("");
  };
  useEffect(() => { load(false); }, []);
  const scoreAll = async () => {
    setBusy("score"); setErr("");
    try { const r = await base44.functions.invoke("contentScore", { action: "score", all: true }); setData(r.data.learned); onScoredAll?.(r.data); }
    catch (e) { setErr(e?.response?.data?.error || e.message); }
    setBusy("");
  };
  const a = data?.average || {};
  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex items-center gap-3 flex-wrap">
        <TrendingUp className="h-4 w-4 text-primary" />
        <div className="flex-1 min-w-48">
          <p className="text-sm font-medium">What our clients open and read</p>
          <p className="text-xs text-muted-foreground">
            {!data ? "Learning…" : data.emails_measured ? `${data.emails_measured} emails across ${data.posts_measured} posts: ${a.open_rate}% opened, ${a.click_rate}% clicked, ${a.read_rate}% read the article.` : "No tracked post emails yet. Scores use general know-how until there are results."}
          </p>
        </div>
        <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={scoreAll}>{busy === "score" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <TrendingUp className="h-3.5 w-3.5" />} {busy === "score" ? "Scoring…" : scoreAllLabel}</Button>
        <Button size="sm" variant="ghost" className="gap-1.5" disabled={!!busy} onClick={() => load(true)} title="Learn again from the latest opens and clicks">{busy === "learn" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}</Button>
        {data?.posts_measured > 0 && <button className="text-xs text-primary" onClick={() => setShow(s => !s)}>{show ? "Hide details" : "What we've learned"}</button>}
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      {show && data && (
        <div className="grid md:grid-cols-2 gap-4 text-xs">
          <div className="space-y-2">
            {data.lessons?.length > 0 && <ul className="list-disc pl-4 space-y-1">{data.lessons.map((l, i) => <li key={i}>{l}</li>)}</ul>}
            {data.topics?.length > 0 && (
              <div>
                <p className="font-medium mb-1">Topics compared with average</p>
                <div className="flex flex-wrap gap-1.5">
                  {data.topics.slice(0, 12).map(t => {
                    const l = Math.round(((t.open_lift + t.click_lift) / 2 - 1) * 100);
                    return <span key={t.topic} className={`px-2 py-0.5 rounded-full border ${l >= 5 ? "border-emerald-500/40 text-emerald-700" : l <= -5 ? "border-red-500/40 text-red-700" : "border-border text-muted-foreground"}`}>{t.topic} {l > 0 ? "+" : ""}{l}%</span>;
                  })}
                </div>
              </div>
            )}
          </div>
          <table className="w-full">
            <thead><tr className="text-muted-foreground text-left"><th className="font-normal py-1">Email</th><th className="font-normal text-right">Sent</th><th className="font-normal text-right">Open</th><th className="font-normal text-right">Click</th><th className="font-normal text-right">Read</th></tr></thead>
            <tbody>
              {data.posts.filter(p => p.delivered).map(p => (
                <tr key={p.id} className="border-t border-border">
                  <td className="py-1 pr-2">{p.subject || p.title}</td>
                  <td className="text-right tabular-nums">{p.delivered}</td>
                  <td className="text-right tabular-nums">{p.open_rate}%</td>
                  <td className="text-right tabular-nums">{p.click_rate}%</td>
                  <td className="text-right tabular-nums">{p.read_rate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Score one idea or post now. */
export async function rescore(kind, id) {
  const r = await base44.functions.invoke("contentScore", { action: "score", [kind === "idea" ? "idea_ids" : "post_ids"]: [id] });
  return r.data?.scores?.[id] || null;
}

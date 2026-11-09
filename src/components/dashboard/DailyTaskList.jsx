import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Sparkles, RefreshCw, ChevronRight, AlertTriangle, Loader2, Star, CheckCircle2, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";

const BAR = { critical: "border-red-500 bg-red-500/5", high: "border-orange-500 bg-orange-500/5", medium: "border-amber-400 bg-amber-500/5", low: "border-slate-300 bg-muted/30" };
const BADGE = { critical: "bg-red-500/20 text-red-600", high: "bg-orange-500/20 text-orange-600", medium: "bg-amber-500/20 text-amber-700", low: "bg-muted text-muted-foreground" };

/** Today's task list, built on the server by dashboardInsights (AI-ranked when AI is set up,
 *  rule-ranked otherwise) and shared by everyone. Rebuilt automatically at 07:15 on weekdays. */
export default function DailyTaskList() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem("dailyTaskList_collapsed") === "true"; } catch { return false; } });
  const [done, setDone] = useState(() => { try { return JSON.parse(localStorage.getItem("dailyTaskList_done") || "{}"); } catch { return {}; } });

  useEffect(() => {
    base44.functions.invoke("dashboardInsights", { action: "get_tasks" })
      .then((r) => { if (r.data?.tasks) setData(r.data); })
      .catch(() => {});
  }, []);

  const generate = async () => {
    setLoading(true); setError(null);
    try {
      const r = await base44.functions.invoke("dashboardInsights", { action: "generate_tasks" });
      if (!r.data?.success) throw new Error(r.data?.error || "Couldn't build the list");
      setData(r.data);
    } catch (e) {
      setError(e?.response?.data?.error || e.message);
    }
    setLoading(false);
  };

  const toggleCollapsed = () => setCollapsed((v) => { try { localStorage.setItem("dailyTaskList_collapsed", String(!v)); } catch { /* ignore */ } return !v; });
  const key = (t) => `${data?.generatedAt}|${t.title}`;
  const toggleDone = (t) => setDone((d) => {
    const n = { ...d, [key(t)]: !d[key(t)] };
    try { localStorage.setItem("dailyTaskList_done", JSON.stringify(n)); } catch { /* ignore */ }
    return n;
  });

  const tasks = data?.tasks?.tasks || [];
  const remaining = tasks.filter((t) => !done[key(t)]).length;
  const at = data?.generatedAt ? new Date(data.generatedAt) : null;
  const stale = at && (Date.now() - at.getTime() > 12 * 3600 * 1000);

  return (
    <div className="bg-card border border-border rounded-xl p-4 flex flex-col min-h-0">
      <div className="flex items-center gap-2">
        <button onClick={toggleCollapsed} className="flex items-center gap-2 flex-1 text-left min-w-0">
          {data?.ai ? <Sparkles className="h-4 w-4 text-purple-500 flex-shrink-0" /> : <ListChecks className="h-4 w-4 text-blue-500 flex-shrink-0" />}
          <h2 className="text-base font-semibold">Today's tasks</h2>
          {tasks.length > 0 && <span className="text-xs text-muted-foreground">{remaining} of {tasks.length} left</span>}
          {at && <span className={`text-xs ${stale ? "text-amber-600" : "text-muted-foreground"} truncate`}>· {stale ? "built " : ""}{at.toLocaleString("en-GB", { weekday: stale ? "short" : undefined, hour: "2-digit", minute: "2-digit" })}{data?.ai ? " · AI" : ""}</span>}
          <span className="text-muted-foreground text-xs ml-1">{collapsed ? "▶" : "▼"}</span>
        </button>
        <Button size="sm" variant={data ? "outline" : "default"} onClick={generate} disabled={loading} className="gap-1.5 text-xs h-7 flex-shrink-0">
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {data ? "Rebuild" : "Build today's list"}
        </Button>
      </div>

      {!collapsed && (
        <div className="mt-3 space-y-2 flex flex-col min-h-0">
          {error && <div className="flex items-start gap-2 p-2.5 bg-red-500/10 rounded-lg text-sm text-red-600"><AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />{error}</div>}
          {data?.ai_error && !loading && (
            <div className="text-xs text-amber-700 bg-amber-500/10 rounded-lg px-2.5 py-1.5">AI wasn't used: {data.ai_error}</div>
          )}
          {loading && <div className="flex items-center gap-2 py-6 justify-center text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin text-purple-500" /> Reading tickets, RMM, invoices and CRM…</div>}
          {!data && !loading && !error && (
            <p className="text-sm text-muted-foreground py-6 text-center">No list yet today. It builds itself at 07:15 on weekdays, or press “Build today's list”.</p>
          )}
          {data && !loading && (
            <>
              {data.tasks?.summary && (
                <div className="p-2.5 bg-purple-500/10 border border-purple-500/20 rounded-lg text-sm flex items-start gap-2">
                  <Sparkles className="h-3.5 w-3.5 text-purple-500 flex-shrink-0 mt-0.5" /><span>{data.tasks.summary}</span>
                </div>
              )}
              <div className="space-y-1.5 overflow-y-auto max-h-[440px] pr-1">
                {tasks.map((t, i) => {
                  const isDone = !!done[key(t)];
                  return (
                    <div key={i} className={`flex items-start gap-2.5 p-2 rounded-lg border-l-4 ${BAR[t.priority] || BAR.low} ${isDone ? "opacity-50" : ""}`}>
                      <input type="checkbox" checked={isDone} onChange={() => toggleDone(t)} className="mt-1" title="Mark done (on this computer)" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-sm font-medium ${isDone ? "line-through" : ""}`}>{t.title}</span>
                          {t.isManaged && <span className="flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 font-medium"><Star className="h-2.5 w-2.5" /> Managed</span>}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">{t.client ? `${t.client} — ` : ""}{t.reason}</p>
                      </div>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold uppercase flex-shrink-0 ${BADGE[t.priority] || BADGE.low}`}>{t.priority}</span>
                      {t.link && <Link to={t.link} className="text-muted-foreground hover:text-foreground"><ChevronRight className="h-4 w-4" /></Link>}
                    </div>
                  );
                })}
                {!tasks.length && <div className="flex flex-col items-center py-4 text-sm text-muted-foreground"><CheckCircle2 className="h-6 w-6 text-emerald-500 mb-1" />Nothing urgent today.</div>}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

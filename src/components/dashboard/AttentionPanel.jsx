import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ChevronRight, Star, RefreshCw, Loader2 } from "lucide-react";

const SEV = {
  critical: { dot: "bg-red-500", bar: "border-red-500", chip: "bg-red-500/15 text-red-600" },
  high: { dot: "bg-orange-500", bar: "border-orange-500", chip: "bg-orange-500/15 text-orange-600" },
  medium: { dot: "bg-amber-400", bar: "border-amber-400", chip: "bg-amber-500/15 text-amber-700" },
  low: { dot: "bg-slate-400", bar: "border-slate-300", chip: "bg-muted text-muted-foreground" },
};
const GROUPS = ["All", "Tickets", "RMM", "Security", "Money", "Managed services", "Contracts", "CRM", "Parts", "System"];

/** Rule-based "needs attention" list from dashboardInsights: always up to date, no AI needed. */
export default function AttentionPanel({ items, loading, error, generatedAt, onRefresh }) {
  const [group, setGroup] = useState("All");
  const [showLow, setShowLow] = useState(false);
  const counts = useMemo(() => {
    const c = {};
    for (const i of items || []) c[i.group] = (c[i.group] || 0) + 1;
    return c;
  }, [items]);
  const shown = (items || []).filter((i) => (group === "All" || i.group === group) && (showLow || i.severity !== "low"));
  const crit = (items || []).filter((i) => i.severity === "critical").length;
  const high = (items || []).filter((i) => i.severity === "high").length;
  const lowCount = (items || []).filter((i) => i.severity === "low" && (group === "All" || i.group === group)).length;

  return (
    <div className={`bg-card border rounded-xl p-4 flex flex-col min-h-0 ${crit ? "border-red-500/40" : "border-border"}`}>
      <div className="flex items-center gap-2 mb-3">
        <AlertTriangle className={`h-4 w-4 ${crit ? "text-red-500" : high ? "text-orange-500" : "text-muted-foreground"}`} />
        <h2 className="text-base font-semibold">Needs attention</h2>
        {crit > 0 && <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/15 text-red-600 font-semibold">{crit} critical</span>}
        {high > 0 && <span className="text-xs px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-600 font-semibold">{high} high</span>}
        <span className="ml-auto text-xs text-muted-foreground">{generatedAt ? `checked ${new Date(generatedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : ""}</span>
        <button onClick={onRefresh} disabled={loading} className="text-muted-foreground hover:text-foreground" title="Check again">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        </button>
      </div>
      <div className="flex flex-wrap gap-1 mb-3">
        {GROUPS.filter((g) => g === "All" || counts[g]).map((g) => (
          <button key={g} onClick={() => setGroup(g)}
            className={`text-xs px-2 py-1 rounded-md border ${group === g ? "bg-blue-600 text-white border-blue-600" : "border-border text-muted-foreground hover:text-foreground"}`}>
            {g}{g !== "All" ? ` ${counts[g]}` : ` ${(items || []).length}`}
          </button>
        ))}
      </div>
      {error && <div className="text-sm text-red-600 bg-red-500/10 rounded-lg px-3 py-2 mb-2">{error}</div>}
      {!items && loading && <div className="flex items-center gap-2 text-sm text-muted-foreground py-6 justify-center"><Loader2 className="h-4 w-4 animate-spin" /> Checking tickets, RMM, invoices…</div>}
      {items && !shown.length && (
        <div className="flex flex-col items-center py-6 text-muted-foreground text-sm"><CheckCircle2 className="h-6 w-6 text-emerald-500 mb-1" />All clear here.</div>
      )}
      <div className="space-y-1 overflow-y-auto max-h-[440px] pr-1">
        {shown.map((i) => {
          const s = SEV[i.severity] || SEV.low;
          const Row = i.link ? Link : "div";
          return (
            <Row key={i.id} to={i.link} className={`flex items-start gap-2.5 px-2.5 py-2 rounded-lg border-l-4 bg-muted/30 ${s.bar} ${i.link ? "hover:bg-muted/70" : ""}`}>
              <span className={`mt-1.5 h-2 w-2 rounded-full flex-shrink-0 ${s.dot}`} />
              <div className="flex-1 min-w-0">
                <div className="text-sm text-foreground truncate">{i.title}</div>
                <div className="text-xs text-muted-foreground truncate">
                  {i.client ? `${i.client} · ` : ""}{i.detail}
                </div>
              </div>
              {i.managed && <Star className="h-3 w-3 text-blue-500 mt-1 flex-shrink-0" title="Managed client" />}
              <span className={`text-[10px] px-1.5 py-0.5 rounded uppercase font-semibold flex-shrink-0 ${s.chip}`}>{i.group}</span>
              {i.link && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground mt-1 flex-shrink-0" />}
            </Row>
          );
        })}
      </div>
      {lowCount > 0 && (
        <button onClick={() => setShowLow((v) => !v)} className="text-xs text-muted-foreground hover:text-foreground mt-2 self-start underline">
          {showLow ? "Hide" : "Show"} {lowCount} low-priority item{lowCount === 1 ? "" : "s"}
        </button>
      )}
    </div>
  );
}

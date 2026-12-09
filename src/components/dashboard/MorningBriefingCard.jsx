import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { Newspaper, AlertTriangle, CheckCircle2, ChevronDown, ChevronRight } from "lucide-react";

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/London" });

/** Today's overnight IT briefing, shown at the top of the dashboard before the day's tasks. */
export default function MorningBriefingCard() {
  const { user } = useAuth();
  const [b, setB] = useState(undefined);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    // The latest briefing stays up until the next one replaces it (e.g. before 05:30, or over the weekend).
    base44.entities.DailyBriefing.list("-briefing_date", 1).then(r => setB(r[0] || null)).catch(() => setB(null));
  }, []);

  if (!b) return null;
  const read = (b.read_by || []).includes(user?.email);
  const expanded = open ?? !read;
  const isToday = b.briefing_date === today();
  const high = (b.sections || []).reduce((n, s) => n + s.items.filter(i => i.impact === "high").length, 0);

  return (
    <div className={`bg-card border rounded-xl p-4 ${read ? "border-border" : "border-primary/50"}`}>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setOpen(!expanded)} className="text-muted-foreground hover:text-foreground">
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
        <Newspaper className="h-4 w-4 text-primary" />
        <h2 className="text-base font-semibold text-foreground">Morning briefing</h2>
        {!isToday && b.briefing_date && <span className="text-xs text-muted-foreground">{new Date(b.briefing_date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span>}
        {!read && <span className="px-2 py-0.5 rounded-full text-[11px] bg-primary text-primary-foreground">New</span>}
        {high > 0 && <span className="px-2 py-0.5 rounded-full text-[11px] bg-red-500/10 text-red-700 border border-red-500/30">{high} high impact</span>}
        <Link to="/briefing" className="ml-auto text-sm text-primary hover:underline">{read ? "Open" : "Read the full briefing"} →</Link>
      </div>
      {expanded && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-foreground whitespace-pre-line">{b.headline}</p>
          {b.actions?.length > 0 && (
            <ul className="space-y-1">
              {b.actions.slice(0, 5).map((a, i) => (
                <li key={i} className="text-sm flex gap-2">
                  {a.client_impact ? <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" /> : <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />}
                  <span>{a.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

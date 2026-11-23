import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { CalendarClock, Loader2, Sparkles, X } from "lucide-react";

const fmt = (iso) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });

/** Campaign send-outs waiting on the queue, with a cancel button. Shown above the results. */
export default function ScheduledSends({ reloadKey }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState("");
  const load = () => base44.functions.invoke("sendCampaignEmail", { action: "scheduled_list" }).then(r => setList(r.data?.scheduled || [])).catch(() => setList([]));
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [reloadKey]);

  const cancel = async (g) => {
    if (!confirm(`Cancel the ${g.count} email${g.count !== 1 ? "s" : ""} of "${g.template_name}" that haven't gone yet?`)) return;
    setBusy(g.batch_id);
    await base44.functions.invoke("sendCampaignEmail", { action: "cancel_scheduled", batch_id: g.batch_id }).catch(() => {});
    setBusy(""); load();
  };

  if (!list?.length) return null;
  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-2">
      <p className="text-sm font-medium flex items-center gap-1.5"><CalendarClock className="h-4 w-4 text-primary" /> Scheduled</p>
      {list.map(g => (
        <div key={g.batch_id} className="flex items-start gap-3 text-sm border-t border-border pt-2 first:border-0 first:pt-0">
          <div className="flex-1 min-w-0">
            <p className="font-medium text-foreground truncate">{g.template_name}{g.mode === "best" && <Sparkles className="inline h-3 w-3 ml-1 text-amber-600" />}
              <span className="text-xs text-muted-foreground font-normal"> · {g.audience_name || "picked clients"} · {g.count} email{g.count !== 1 ? "s" : ""}</span></p>
            <p className="text-xs text-muted-foreground">
              {g.first === g.last ? fmt(g.first) : day(g.first) === day(g.last) ? `${fmt(g.first)} to ${new Date(g.last).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" })}` : `${fmt(g.first)} to ${fmt(g.last)}`}
              {g.times.length > 1 && ` (${g.times.length} send times)`}{g.by ? ` · by ${g.by}` : ""}
            </p>
          </div>
          <button className="text-xs text-muted-foreground hover:text-red-600 flex items-center gap-1" disabled={!!busy} onClick={() => cancel(g)}>
            {busy === g.batch_id ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />} Cancel
          </button>
        </div>
      ))}
    </div>
  );
}

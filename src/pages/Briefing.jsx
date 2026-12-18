import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { Newspaper, ExternalLink, CheckCircle2, ArrowRightLeft, Lightbulb, Loader2, AlertTriangle, Megaphone, Activity } from "lucide-react";
import { Button } from "@/components/ui/button";

const IMPACT = {
  high: "bg-red-500/10 text-red-700 border-red-500/30",
  medium: "bg-amber-500/10 text-amber-700 border-amber-500/30",
  low: "bg-muted text-muted-foreground border-border",
};

const fmtDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const fmtShort = (iso) => iso ? new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

export function markBriefingRead(b, email) {
  if (!b || !email || (b.read_by || []).includes(email)) return Promise.resolve();
  return base44.entities.DailyBriefing.update(b.id, { read_by: [...(b.read_by || []), email] }).catch(() => {});
}

const CAMPAIGN_ROLES = ["admin", "manager", "sales"];

/** Turn a briefing item into a draft campaign post written for clients, with a header image. */
function CampaignButton({ b, si, ii, it }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  if (!CAMPAIGN_ROLES.includes(user?.role)) return null;
  if (it.post_id) return <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={() => navigate(`/campaigns/posts/${it.post_id}`)}><Megaphone className="h-3.5 w-3.5" /> Open campaign post</Button>;
  const go = async () => {
    setBusy(true);
    try {
      const r = await base44.functions.invoke("campaignPost", { action: "from_briefing", briefing_id: b.id, section: si, item: ii });
      if (r.data?.post_id) navigate(`/campaigns/posts/${r.data.post_id}`);
      else alert(r.data?.error || "Couldn't build the campaign post.");
    } catch (e) { alert(e?.response?.data?.error || e.message); }
    setBusy(false);
  };
  return (
    <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" disabled={busy} onClick={go}>
      {busy ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Writing for clients… (about a minute)</> : <><Megaphone className="h-3.5 w-3.5" /> Use as campaign</>}
    </Button>
  );
}

function Item({ it, b, si, ii }) {
  return (
    <div className="py-3 border-b border-border last:border-0">
      <div className="flex items-start gap-2">
        <h4 className="font-medium text-foreground flex-1">{it.title}</h4>
        <span className={`px-1.5 py-0.5 rounded border text-[11px] capitalize whitespace-nowrap ${IMPACT[it.impact] || IMPACT.medium}`}>{it.impact}</span>
      </div>
      {it.summary && <p className="text-sm text-foreground/90 mt-1 whitespace-pre-line">{it.summary}</p>}
      {it.compare && (
        <p className="text-sm text-muted-foreground mt-2 flex gap-2"><ArrowRightLeft className="h-4 w-4 shrink-0 mt-0.5" /><span><span className="font-medium text-foreground">Compared with what's available: </span>{it.compare}</span></p>
      )}
      {it.why_it_matters && (
        <p className="text-sm text-muted-foreground mt-2 flex gap-2"><Lightbulb className="h-4 w-4 shrink-0 mt-0.5" /><span><span className="font-medium text-foreground">Why it matters to you: </span>{it.why_it_matters}</span></p>
      )}
      {(it.sources?.length > 0 || it.date) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-muted-foreground">
          {it.date && <span>{it.date}</span>}
          {it.sources?.map((s, i) => (
            <a key={i} href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
              {s.name || host(s.url)} <ExternalLink className="h-3 w-3" />
            </a>
          ))}
        </div>
      )}
      <div className="mt-2"><CampaignButton b={b} si={si} ii={ii} it={it} /></div>
    </div>
  );
}

/** The ten worst live issues across the providers on the Service Status page, when the briefing was saved. */
function TopOutages({ list }) {
  return (
    <div className="bg-card border border-border rounded-xl px-5 py-3">
      <h3 className="text-sm font-semibold text-foreground pt-1 flex items-center gap-2">
        <Activity className="h-4 w-4 text-primary" /> Top outages <span className="text-muted-foreground font-normal">({list.length})</span>
      </h3>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground py-3">No current issues reported by the services we watch.</p>
      ) : (
        <ol className="divide-y divide-border">
          {list.map((o, i) => (
            <li key={i} className="py-2.5 flex items-start gap-3">
              <span className="text-xs text-muted-foreground w-4 pt-0.5 text-right">{i + 1}</span>
              <div className="flex-1 min-w-0">
                <div className="flex items-start gap-2">
                  <p className="text-sm text-foreground flex-1"><span className="font-medium">{o.service}:</span> {o.title}</p>
                  <span className={`px-1.5 py-0.5 rounded border text-[11px] whitespace-nowrap ${o.impact === "major" ? IMPACT.high : IMPACT.medium}`}>{o.impact === "major" ? "Major" : "Minor"}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground mt-0.5">
                  {o.started && <span>Since {fmtShort(o.started)}</span>}
                  {o.url && <a href={o.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Status page <ExternalLink className="h-3 w-3" /></a>}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="text-[11px] text-muted-foreground pb-1">From each provider's own status page, checked when the briefing was saved. Full list on the Service Status page.</p>
    </div>
  );
}

export function BriefingBody({ b }) {
  return (
    <div className="space-y-4">
      <div className="bg-card border border-border rounded-xl p-5">
        <p className="text-xs text-muted-foreground">Covers {fmtShort(b.period_from) || "the last few days"} to {fmtShort(b.period_to)} · {b.item_count || 0} items</p>
        <p className="text-base text-foreground mt-2 whitespace-pre-line">{b.headline}</p>
        {b.actions?.length > 0 && (
          <div className="mt-4">
            <h3 className="text-sm font-semibold text-foreground mb-2">Worth doing today</h3>
            <ul className="space-y-1.5">
              {b.actions.map((a, i) => (
                <li key={i} className="text-sm flex gap-2">
                  {a.client_impact ? <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" /> : <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />}
                  <span>{a.text}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {Array.isArray(b.top_outages) && <TopOutages list={b.top_outages} />}
      {(b.sections || []).map((s, i) => (
        <div key={i} className="bg-card border border-border rounded-xl px-5 py-3">
          <h3 className="text-sm font-semibold text-foreground pt-1">{s.title} <span className="text-muted-foreground font-normal">({s.items.length})</span></h3>
          {s.items.map((it, j) => <Item key={j} it={it} b={b} si={i} ii={j} />)}
        </div>
      ))}
    </div>
  );
}

export default function Briefing() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState(null);
  const selected = params.get("date");

  useEffect(() => { base44.entities.DailyBriefing.list("-briefing_date", 60).then(setList).catch(() => setList([])); }, []);
  const b = useMemo(() => (list || []).find(x => x.briefing_date === selected) || (list || [])[0], [list, selected]);
  useEffect(() => { markBriefingRead(b, user?.email); }, [b?.id, user?.email]);

  return (
    <div className="p-6 h-full overflow-auto">
      <div className="max-w-4xl mx-auto space-y-4">
        <div className="flex items-center gap-3 flex-wrap">
          <Newspaper className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold text-foreground">Morning briefing</h1>
          {b && <span className="text-muted-foreground">{fmtDay(b.briefing_date)}</span>}
          {list?.length > 1 && (
            <select className="ml-auto h-9 rounded-md border border-input bg-background px-2 text-sm" value={b?.briefing_date || ""} onChange={e => setParams({ date: e.target.value })}>
              {list.map(x => <option key={x.id} value={x.briefing_date}>{fmtDay(x.briefing_date)}</option>)}
            </select>
          )}
        </div>
        {list === null && <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>}
        {list?.length === 0 && (
          <div className="bg-card border border-border rounded-xl p-6 text-sm text-muted-foreground">
            No briefing yet. A new one is written overnight and is ready before 7am each working day. Monday's covers the weekend.
          </div>
        )}
        {b && <BriefingBody b={b} />}
      </div>
    </div>
  );
}

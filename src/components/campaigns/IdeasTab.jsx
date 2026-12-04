import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Lightbulb, Sparkles, Loader2, X, Plus, Wand2, ExternalLink, Trash2, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ContentInsights, ScoreBadge, byScore, rescore } from "@/components/campaigns/ContentScore";

const DEFAULT_SOURCES = [
  { name: "NCSC", url: "https://www.ncsc.gov.uk", notes: "UK cyber security advice and alerts" },
  { name: "Action Fraud", url: "https://www.actionfraud.police.uk", notes: "Current scams reported in the UK" },
  { name: "Microsoft lifecycle", url: "https://learn.microsoft.com/lifecycle", notes: "End-of-support dates" },
  { name: "Which? Tech", url: "https://www.which.co.uk/consumer-rights/scams", notes: "Consumer scam warnings" },
  { name: "Malwarebytes Labs", url: "https://www.malwarebytes.com/blog", notes: "Threats, explained simply" },
];

export default function IdeasTab({ audiences }) {
  const navigate = useNavigate();
  const [ideas, setIdeas] = useState(null);
  const [filter, setFilter] = useState("new");
  const [audienceId, setAudienceId] = useState("");
  const [finding, setFinding] = useState(false);
  const [building, setBuilding] = useState(null);
  const [msg, setMsg] = useState("");
  const [adding, setAdding] = useState(false);
  const [brief, setBrief] = useState("");
  const [briefAudience, setBriefAudience] = useState("");
  const [sources, setSources] = useState([]);
  const [showSources, setShowSources] = useState(false);
  const [newSource, setNewSource] = useState({ name: "", url: "" });
  const [sort, setSort] = useState("score");
  const [scoring, setScoring] = useState(null);
  const scoreOne = async (i) => { setScoring(i.id); try { const s = await rescore("idea", i.id); if (s) setIdeas(list => list.map(x => x.id === i.id ? { ...x, score: s } : x)); } catch (e) { setMsg(e?.response?.data?.error || e.message); } setScoring(null); };

  const load = async () => {
    const [i, s] = await Promise.all([
      base44.entities.ContentIdea.list("-created_date", 300).catch(() => []),
      base44.entities.ContentSource.list("name").catch(() => []),
    ]);
    setIdeas(i); setSources(s);
  };
  useEffect(() => { load(); }, []);

  const find = async () => {
    setFinding(true); setMsg("");
    try {
      const r = await base44.functions.invoke("findCampaignContent", audienceId ? { audience_id: audienceId } : {});
      setMsg(r.data?.created ? `${r.data.created} new idea${r.data.created !== 1 ? "s" : ""} found.` : (r.data?.errors?.[0] || "No new ideas this time."));
      setFilter("new"); load();
    } catch (e) { setMsg(e.message); } finally { setFinding(false); }
  };

  const build = async (payload, key) => {
    setBuilding(key); setMsg("");
    try {
      const r = await base44.functions.invoke("campaignPost", { action: "build", ...payload });
      if (r.data?.post_id) navigate(`/campaigns/posts/${r.data.post_id}`);
      else setMsg(r.data?.error || "Couldn't build the post.");
    } catch (e) { setMsg(e?.response?.data?.error || e.message); } finally { setBuilding(null); }
  };

  const dismiss = async (i) => { await base44.entities.ContentIdea.update(i.id, { status: i.status === "dismissed" ? "new" : "dismissed" }); load(); };

  const addSource = async () => {
    if (!newSource.name || !/^https?:\/\//.test(newSource.url)) return;
    await base44.entities.ContentSource.create({ ...newSource, is_active: true });
    setNewSource({ name: "", url: "" }); load();
  };
  const addDefaults = async () => {
    const have = new Set(sources.map(s => s.url));
    for (const s of DEFAULT_SOURCES) if (!have.has(s.url)) await base44.entities.ContentSource.create({ ...s, is_active: true });
    load();
  };
  const toggleSource = async (s) => { await base44.entities.ContentSource.update(s.id, { is_active: !s.is_active }); load(); };
  const removeSource = async (s) => { await base44.entities.ContentSource.delete(s.id); load(); };

  const shown = (ideas || []).filter(i => filter === "all" || i.status === filter).sort(sort === "score" ? byScore : () => 0);
  const counts = (ideas || []).reduce((m, i) => ({ ...m, [i.status]: (m[i.status] || 0) + 1 }), {});

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-4 flex items-end gap-3 flex-wrap">
        <div className="min-w-48">
          <label className="text-xs font-medium text-muted-foreground mb-1 block">Find ideas for</label>
          <select value={audienceId} onChange={e => setAudienceId(e.target.value)} className="w-full rounded-md bg-background border border-input text-sm px-3 py-2">
            <option value="">{audiences.length ? "Every audience" : "All clients"}</option>
            {audiences.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
        <Button className="gap-1.5" onClick={find} disabled={finding}>
          {finding ? <><Loader2 className="h-4 w-4 animate-spin" /> Searching the web…</> : <><Sparkles className="h-4 w-4" /> Find ideas now</>}
        </Button>
        <Button variant="outline" className="gap-1.5" onClick={() => setAdding(a => !a)}><Plus className="h-4 w-4" /> Write your own</Button>
        <Button variant="ghost" className="gap-1.5" onClick={() => setShowSources(s => !s)}><Globe className="h-4 w-4" /> Trusted sources ({sources.filter(s => s.is_active).length})</Button>
        <p className="text-xs text-muted-foreground basis-full">Claude also looks for new ideas for every audience each Monday at 6am. A search takes about a minute per audience.</p>
      </div>

      <ContentInsights onScoredAll={load} scoreAllLabel="Score new ideas and posts" />

      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}

      {showSources && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <p className="text-sm font-medium">Trusted sources Claude should prefer</p>
          {sources.length === 0 && <Button size="sm" variant="outline" onClick={addDefaults}>Add suggested sources (NCSC, Action Fraud, Microsoft, Which?, Malwarebytes)</Button>}
          <ul className="divide-y divide-border">
            {sources.map(s => (
              <li key={s.id} className="flex items-center gap-3 py-2 text-sm">
                <input type="checkbox" checked={!!s.is_active} onChange={() => toggleSource(s)} />
                <span className={`font-medium w-40 truncate ${s.is_active ? "" : "text-muted-foreground"}`}>{s.name}</span>
                <a href={s.url} target="_blank" rel="noreferrer" className="text-xs text-primary truncate flex-1">{s.url}</a>
                <button onClick={() => removeSource(s)} className="text-muted-foreground hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Input value={newSource.name} onChange={e => setNewSource(n => ({ ...n, name: e.target.value }))} placeholder="Name" className="h-9 w-40" />
            <Input value={newSource.url} onChange={e => setNewSource(n => ({ ...n, url: e.target.value }))} placeholder="https://" className="h-9 flex-1" />
            <Button size="sm" variant="outline" onClick={addSource}>Add</Button>
          </div>
        </div>
      )}

      {adding && (
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <p className="text-sm font-medium">What should the post be about?</p>
          <textarea value={brief} onChange={e => setBrief(e.target.value)} rows={3} placeholder="e.g. Our new £49 PC health check, aimed at home users with older laptops"
            className="w-full rounded-md bg-background border border-input text-sm px-3 py-2" />
          <div className="flex gap-2 flex-wrap items-center">
            <select value={briefAudience} onChange={e => setBriefAudience(e.target.value)} className="rounded-md bg-background border border-input text-sm px-3 py-2">
              <option value="">No audience yet</option>
              {audiences.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <Button className="gap-1.5" disabled={!brief.trim() || !!building} onClick={() => build({ brief, audience_id: briefAudience || undefined }, "brief")}>
              {building === "brief" ? <><Loader2 className="h-4 w-4 animate-spin" /> Writing… (about a minute)</> : <><Wand2 className="h-4 w-4" /> Build post</>}
            </Button>
          </div>
        </div>
      )}

      <div className="flex gap-2 flex-wrap items-center">
      <div className="flex gap-1 bg-muted rounded-md p-0.5 w-fit">
        {[["new", "New"], ["used", "Used"], ["dismissed", "Dismissed"], ["all", "All"]].map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={`px-3 py-1.5 text-xs rounded ${filter === k ? "bg-background shadow-sm font-medium" : "text-muted-foreground"}`}>
            {l}{k !== "all" && counts[k] ? ` (${counts[k]})` : ""}
          </button>
        ))}
      </div>
      <select value={sort} onChange={e => setSort(e.target.value)} className="rounded-md bg-background border border-input text-xs px-2 py-1.5">
        <option value="score">Best potential first</option>
        <option value="new">Newest first</option>
      </select>
      </div>

      {ideas === null ? <p className="text-muted-foreground text-sm">Loading…</p> : shown.length === 0 ? (
        <div className="text-center py-14 space-y-2">
          <Lightbulb className="h-10 w-10 text-muted-foreground/40 mx-auto" />
          <p className="text-muted-foreground">{filter === "new" ? "No new ideas. Press Find ideas now, or write your own." : "Nothing here."}</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {shown.map(i => (
            <div key={i.id} className={`rounded-xl border border-border bg-card p-4 flex flex-col gap-2 ${i.status === "dismissed" ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold text-foreground leading-snug">{i.headline}</h3>
                <button onClick={() => dismiss(i)} title={i.status === "dismissed" ? "Restore" : "Dismiss"} className="text-muted-foreground hover:text-foreground flex-shrink-0"><X className="h-4 w-4" /></button>
              </div>
              <ScoreBadge score={i.score} onRescore={() => scoreOne(i)} busy={scoring === i.id} />
              <p className="text-sm text-muted-foreground">{i.summary}</p>
              {i.why && <p className="text-xs text-foreground/80"><span className="font-medium">Why this audience:</span> {i.why}</p>}
              <div className="flex flex-wrap gap-1.5 items-center text-xs">
                <span className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{i.audience_name || "All clients"}</span>
                {(i.topics || []).map(t => <span key={t} className="px-2 py-0.5 rounded-full border border-border text-muted-foreground">{t}</span>)}
              </div>
              {(i.sources || []).length > 0 && (
                <ul className="text-xs space-y-0.5">
                  {i.sources.map((s, n) => <li key={n}><a href={s.url} target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-1"><ExternalLink className="h-3 w-3" />{s.title || s.url}</a></li>)}
                </ul>
              )}
              <div className="mt-auto pt-2">
                {i.post_id ? (
                  <Button size="sm" variant="outline" onClick={() => navigate(`/campaigns/posts/${i.post_id}`)}>Open post</Button>
                ) : (
                  <Button size="sm" className="gap-1.5" disabled={!!building} onClick={() => build({ idea_id: i.id }, i.id)}>
                    {building === i.id ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Writing… (about a minute)</> : <><Wand2 className="h-3.5 w-3.5" /> Build post</>}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { FileText, Repeat, BookOpen } from "lucide-react";
import { POST_STATUS } from "@/pages/CampaignPost";
import { ContentInsights, ScoreBadge, byScore } from "@/components/campaigns/ContentScore";

export default function PostsTab() {
  const [posts, setPosts] = useState(null);
  const [filter, setFilter] = useState("active");
  const [sort, setSort] = useState("score");
  const load = () => base44.entities.Post.list("-updated_date", 300).then(setPosts).catch(() => setPosts([]));

  useEffect(() => { load(); }, []);

  const groups = {
    active: p => ["draft", "in_review", "approved"].includes(p.status),
    in_review: p => p.status === "in_review",
    sent: p => p.status === "sent",
    evergreen: p => p.evergreen && p.status !== "archived",
    archived: p => p.status === "archived",
  };
  const shown = (posts || []).filter(groups[filter]).sort(sort === "score" ? byScore : () => 0);
  const count = k => (posts || []).filter(groups[k]).length;

  return (
    <div className="space-y-4">
      <ContentInsights onScoredAll={load} scoreAllLabel="Score posts and ideas" />
      <div className="flex gap-2 flex-wrap items-center">
      <div className="flex gap-1 bg-muted rounded-md p-0.5 w-fit flex-wrap">
        {[["active", "In progress"], ["in_review", "Waiting for approval"], ["sent", "Sent"], ["evergreen", "Evergreen library"], ["archived", "Archived"]].map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={`px-3 py-1.5 text-xs rounded ${filter === k ? "bg-background shadow-sm font-medium" : "text-muted-foreground"}`}>{l} ({count(k)})</button>
        ))}
      </div>
      <select value={sort} onChange={e => setSort(e.target.value)} className="rounded-md bg-background border border-input text-xs px-2 py-1.5">
        <option value="score">Best potential first</option>
        <option value="new">Recently changed first</option>
      </select>
      </div>
      {posts === null ? <p className="text-sm text-muted-foreground">Loading…</p> : shown.length === 0 ? (
        <div className="text-center py-14 space-y-2">
          <FileText className="h-10 w-10 text-muted-foreground/40 mx-auto" />
          <p className="text-muted-foreground">No posts here. Build one from an idea on the Ideas tab.</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {shown.map(p => {
            const st = POST_STATUS[p.status] || POST_STATUS.draft;
            return (
              <Link key={p.id} to={`/campaigns/posts/${p.id}`} className="rounded-xl border border-border bg-card overflow-hidden hover:border-primary/50 transition-colors flex flex-col">
                {p.images?.linkedin_url
                  ? <img src={p.images.linkedin_url} alt="" className="w-full aspect-[1200/627] object-cover" />
                  : <div className="w-full aspect-[1200/627] flex items-center justify-center text-white font-bold text-center px-4" style={{ background: p.image?.color || "#0b63f4" }}>{p.image?.headline || p.title}</div>}
                <div className="p-3 space-y-1.5 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border font-medium ${st.cls}`}>{st.label}</span>
                    {p.evergreen && <span className="text-[11px] px-2 py-0.5 rounded-full border border-border text-muted-foreground inline-flex items-center gap-1"><Repeat className="h-2.5 w-2.5" /> Evergreen</span>}
                  </div>
                  <p className="font-medium text-sm text-foreground leading-snug">{p.title}</p>
                  {p.score && <ScoreBadge score={p.score} compact />}
                  <p className="text-xs text-muted-foreground">
                    {p.audience_name || "No audience"}{p.read_count > 0 && <> · <BookOpen className="inline h-3 w-3" /> {p.read_count} reads</>}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

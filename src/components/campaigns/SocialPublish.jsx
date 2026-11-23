import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Copy, Download, ExternalLink, Facebook, Linkedin, Loader2, CalendarClock, RefreshCw, CheckCircle2, X, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const fmt = (d) => d ? new Date(d).toLocaleString("en-GB", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const SOURCE_LABELS = { email: "Campaign email", facebook: "Facebook", linkedin: "LinkedIn", direct: "Direct / unknown" };

let statusCache = null;
const socialStatus = () => (statusCache ||= base44.functions.invoke("socialConnect", { action: "status" }).then(r => r.data).catch(() => { statusCache = null; return null; }));

export default function SocialPublish({ network, post, text, image, dirty, onChanged }) {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const [when, setWhen] = useState("");
  const [account, setAccount] = useState("");
  const [liUrl, setLiUrl] = useState("");
  const [bestWhy, setBestWhy] = useState("");
  useEffect(() => { socialStatus().then(setSt); }, []);

  const approved = ["approved", "sent"].includes(post.status);
  const base = st?.public_base || "";
  const link = post.article_published && post.article_slug ? `${base}/portal/article/${post.article_slug}?s=${network}` : (post.email?.button_url || "");
  const fullText = link ? `${text}\n\n${link}` : text;

  const call = async (label, payload) => {
    setBusy(label); setMsg(null);
    try {
      const r = await base44.functions.invoke("publishSocialPost", { post_id: post.id, ...payload });
      if (r.data?.error) setMsg({ tone: "err", text: r.data.error }); else { await onChanged(); return r.data; }
    } catch (e) { setMsg({ tone: "err", text: e?.response?.data?.error || e.message }); }
    finally { setBusy(""); }
  };

  // Fill the schedule box with the suggested time (shown in this browser's local time).
  const bestTime = async () => {
    setBusy("best"); setMsg(null);
    try {
      const r = await base44.functions.invoke("sendTimes", { action: "facebook_best", post_id: post.id });
      if (r.data?.error) throw new Error(r.data.error);
      const d = new Date(r.data.at);
      const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      setWhen(local); setBestWhy(`${fmt(r.data.at)}: ${r.data.reason}`);
    } catch (e) { setMsg({ tone: "err", text: e?.response?.data?.error || e.message }); }
    setBusy("");
  };

  const copy = () => { navigator.clipboard?.writeText(fullText); setMsg({ tone: "ok", text: link ? "Copied the text and tracked link." : "Copied." }); };

  const Note = () => msg && <p className={`text-xs ${msg.tone === "err" ? "text-red-600" : "text-emerald-700"}`}>{msg.text}</p>;
  const notReady = !approved ? "Approve the post first." : dirty ? "Save your changes first." : "";

  if (network === "linkedin") {
    const li = post.social?.linkedin;
    return (
      <div className="space-y-3 rounded-lg border border-border p-3">
        <div className="flex gap-2 flex-wrap">
          <Button size="sm" variant="outline" className="gap-1.5" onClick={copy}><Copy className="h-3.5 w-3.5" /> Copy text{link ? " and link" : ""}</Button>
          {image && <a href={image} download target="_blank" rel="noreferrer"><Button size="sm" variant="outline" className="gap-1.5"><Download className="h-3.5 w-3.5" /> Image</Button></a>}
          <a href="https://www.linkedin.com/company/" target="_blank" rel="noreferrer"><Button size="sm" variant="ghost" className="gap-1.5"><Linkedin className="h-3.5 w-3.5" /> Open LinkedIn</Button></a>
        </div>
        {li ? (
          <p className="text-xs text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" /> Posted {fmt(li.posted_at)} by {li.posted_by}{li.url && <> · <a href={li.url} target="_blank" rel="noreferrer" className="underline">view</a></>}</p>
        ) : (
          <div className="flex gap-2">
            <Input value={liUrl} onChange={e => setLiUrl(e.target.value)} placeholder="Paste the LinkedIn post's link (optional)" className="h-8 text-sm" />
            <Button size="sm" disabled={!!busy || !approved} onClick={() => call("li", { action: "linkedin_mark", url: liUrl })}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Mark as posted"}</Button>
          </div>
        )}
        {!approved && <p className="text-xs text-muted-foreground">Approve the post before posting it.</p>}
        <p className="text-[11px] text-muted-foreground">On LinkedIn: start a post on the company page, paste, and attach the downloaded image.</p>
        <Note />
      </div>
    );
  }

  const f = post.social?.facebook;
  const pages = (st?.accounts || []).filter(a => a.platform === "facebook");
  const s = f?.stats || {};
  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      {f?.status === "published" ? (
        <div className="space-y-2">
          <p className="text-sm text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" /> Published to {f.page_name} {fmt(f.published_at)}
            {f.permalink && <a href={f.permalink} target="_blank" rel="noreferrer" className="underline inline-flex items-center gap-1 ml-1"><ExternalLink className="h-3 w-3" /> view</a>}</p>
          <div className="grid grid-cols-4 gap-2 text-center">
            {[["Reach", s.reach ?? s.views], ["Reactions", s.reactions], ["Comments", s.comments], ["Shares", s.shares]].map(([l, v]) => (
              <div key={l} className="rounded-md bg-muted/50 py-1.5"><p className="font-semibold text-sm">{v ?? "—"}</p><p className="text-[11px] text-muted-foreground">{l}</p></div>
            ))}
          </div>
          <button className="text-xs text-primary inline-flex items-center gap-1" disabled={!!busy} onClick={() => call("stats", { action: "refresh_stats" })}>
            <RefreshCw className={`h-3 w-3 ${busy === "stats" ? "animate-spin" : ""}`} /> Refresh {s.updated_at && <span className="text-muted-foreground">(updated {fmt(s.updated_at)})</span>}
          </button>
        </div>
      ) : f?.status === "scheduled" ? (
        <div className="flex items-center gap-3 flex-wrap">
          <p className="text-sm text-amber-700 flex items-center gap-1.5"><CalendarClock className="h-4 w-4" /> Scheduled for {fmt(f.scheduled_for)} on {f.page_name}</p>
          <Button size="sm" variant="ghost" className="gap-1" disabled={!!busy} onClick={() => confirm("Cancel the scheduled Facebook post?") && call("cancel", { action: "cancel_facebook" })}><X className="h-3.5 w-3.5" /> Cancel</Button>
        </div>
      ) : !st ? <p className="text-xs text-muted-foreground">Loading…</p> : pages.length === 0 ? (
        <p className="text-sm text-muted-foreground">No Facebook Page connected. An admin can connect one under Campaigns → Social. You can still copy the text below.</p>
      ) : (
        <div className="space-y-2">
          {pages.length > 1 && (
            <select value={account} onChange={e => setAccount(e.target.value)} className="rounded-md bg-background border border-input text-sm px-3 py-1.5">
              {pages.map(a => <option key={a.id} value={a.id}>{a.name}{a.is_default ? " (default)" : ""}</option>)}
            </select>
          )}
          <div className="flex gap-2 flex-wrap items-center">
            <Button size="sm" className="gap-1.5 bg-[#1877f2] hover:bg-[#1466d8]" disabled={!!busy || !!notReady}
              onClick={() => confirm(`Publish this to ${pages.find(a => a.id === account)?.name || (pages.find(a => a.is_default) || pages[0]).name} now?`) && call("pub", { action: "publish_facebook", account_id: account || undefined })}>
              {busy === "pub" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Facebook className="h-3.5 w-3.5" />} Publish now
            </Button>
            <span className="text-xs text-muted-foreground">or</span>
            <Input type="datetime-local" value={when} onChange={e => { setWhen(e.target.value); setBestWhy(""); }} className="h-8 w-auto text-sm" />
            <Button size="sm" variant="ghost" className="gap-1" disabled={!!busy} onClick={bestTime}>
              {busy === "best" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Best time
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy || !!notReady || !when}
              onClick={() => call("sch", { action: "publish_facebook", account_id: account || undefined, schedule_at: new Date(when).toISOString() })}>
              {busy === "sch" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarClock className="h-3.5 w-3.5" />} Schedule
            </Button>
          </div>
          {bestWhy && <p className="text-xs text-muted-foreground">{bestWhy}</p>}
          {notReady && <p className="text-xs text-muted-foreground">{notReady}</p>}
          {f?.last_error && <p className="text-xs text-red-600">Last attempt failed: {f.last_error}</p>}
          <p className="text-[11px] text-muted-foreground">Posts the Facebook image with this text{link ? " and a tracked link to the article" : ""}.</p>
        </div>
      )}
      <div className="flex gap-2 flex-wrap pt-1 border-t border-border">
        <Button size="sm" variant="ghost" className="gap-1.5" onClick={copy}><Copy className="h-3.5 w-3.5" /> Copy text{link ? " and link" : ""}</Button>
        {image && <a href={image} download target="_blank" rel="noreferrer"><Button size="sm" variant="ghost" className="gap-1.5"><Download className="h-3.5 w-3.5" /> Image</Button></a>}
      </div>
      <Note />
    </div>
  );
}

/** Article reads split by where readers came from. */
export function ArticleReads({ postId }) {
  const [d, setD] = useState(null);
  useEffect(() => { base44.functions.invoke("publishSocialPost", { action: "reads", post_id: postId }).then(r => setD(r.data)).catch(() => {}); }, [postId]);
  if (!d || !d.total) return null;
  return (
    <div className="rounded-lg border border-border p-3">
      <p className="text-xs font-medium text-muted-foreground mb-1.5">{d.total} article read{d.total !== 1 ? "s" : ""}</p>
      <table className="w-full text-xs">
        <thead><tr className="text-muted-foreground"><th className="text-left font-normal">From</th><th className="text-right font-normal">Reads</th><th className="text-right font-normal">Avg time</th><th className="text-right font-normal">Read to end</th></tr></thead>
        <tbody>
          {Object.entries(d.by).sort((a, b) => b[1].reads - a[1].reads).map(([k, v]) => (
            <tr key={k}><td>{SOURCE_LABELS[k] || k}</td><td className="text-right">{v.reads}</td><td className="text-right">{Math.round(v.seconds / v.reads)}s</td><td className="text-right">{Math.round((v.finished / v.reads) * 100)}%</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

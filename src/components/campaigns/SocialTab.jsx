import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Facebook, Linkedin, Loader2, RefreshCw, Trash2, Star, ExternalLink, CheckCircle2, AlertTriangle, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

const fmt = (d) => d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

export default function SocialTab() {
  const [params, setParams] = useSearchParams();
  const [st, setSt] = useState(null);
  const [posts, setPosts] = useState([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);

  const load = async () => {
    const [r, p] = await Promise.all([
      base44.functions.invoke("socialConnect", { action: "status" }).then(r => r.data).catch(() => null),
      base44.entities.Post.list("-updated_date", 300).catch(() => []),
    ]);
    setSt(r); setPosts(p.filter(x => x.social?.facebook?.fb_post_id || x.social?.linkedin?.posted_at));
  };
  useEffect(() => {
    load();
    const ok = params.get("connected"), err = params.get("social_error");
    if (ok) setMsg({ tone: "ok", text: `Connected ${ok} Facebook Page${ok === "1" ? "" : "s"}.` });
    if (err) setMsg({ tone: "err", text: err });
    if (ok || err) setParams({ tab: "social" }, { replace: true });
  }, []);

  const act = async (label, payload) => {
    setBusy(label);
    try {
      const r = await base44.functions.invoke("socialConnect", payload);
      if (r.data?.url) { window.location.href = r.data.url; return; }
      await load();
    } catch (e) { setMsg({ tone: "err", text: e?.response?.data?.error || e.message }); }
    finally { setBusy(""); }
  };
  const refresh = async () => {
    setBusy("refresh");
    try {
      const r = await base44.functions.invoke("publishSocialPost", { action: "refresh_stats" });
      setMsg({ tone: r.data?.errors?.length ? "err" : "ok", text: `Updated ${r.data?.updated || 0} post${r.data?.updated === 1 ? "" : "s"}.${r.data?.errors?.length ? " " + r.data.errors[0] : ""}` });
      await load();
    } finally { setBusy(""); }
  };

  if (!st) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const fb = st.accounts.filter(a => a.platform === "facebook");

  return (
    <div className="space-y-5">
      {msg && <div className={`text-sm rounded-lg px-3 py-2 border ${msg.tone === "err" ? "bg-red-500/10 border-red-500/30 text-red-700" : "bg-emerald-500/10 border-emerald-500/30 text-emerald-800"}`}>{msg.text}</div>}

      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2"><Facebook className="h-5 w-5 text-[#1877f2]" /><h3 className="font-semibold">Facebook Page</h3></div>
          {!st.meta_configured ? (
            <div className="text-sm space-y-2">
              <p className="text-muted-foreground">Posting to your Page needs a free Meta app. One-off setup, about 10 minutes:</p>
              <ol className="list-decimal ml-5 space-y-1 text-muted-foreground">
                <li>At <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer" className="text-primary underline">developers.facebook.com/apps</a>, create an app (type <strong>Business</strong>), signed in as an admin of the Page.</li>
                <li>Add the <strong>Facebook Login for Business</strong> product, and under its settings add this as a <strong>Valid OAuth Redirect URI</strong>:
                  <div className="flex items-center gap-2 mt-1"><code className="text-xs bg-muted rounded px-2 py-1 break-all">{st.redirect_uri}</code>
                    <button onClick={() => navigator.clipboard?.writeText(st.redirect_uri)} title="Copy"><Copy className="h-3.5 w-3.5" /></button></div></li>
                <li>Copy the App ID and App Secret (App settings → Basic) into the server's <code>.env</code> as <code>META_APP_ID</code> and <code>META_APP_SECRET</code>, then redeploy.</li>
                <li>Come back here and press Connect.</li>
              </ol>
              <p className="text-xs text-muted-foreground">The app can stay in development mode: admins of the app can post to their own Pages without Meta's review.</p>
            </div>
          ) : (
            <>
              {fb.length === 0 && <p className="text-sm text-muted-foreground">No Page connected yet.</p>}
              <ul className="divide-y divide-border">
                {fb.map(a => (
                  <li key={a.id} className="flex items-center gap-3 py-2">
                    {a.picture_url ? <img src={a.picture_url} alt="" className="h-8 w-8 rounded-full" /> : <Facebook className="h-8 w-8 text-muted-foreground" />}
                    <div className="min-w-0 flex-1">
                      <a href={a.link} target="_blank" rel="noreferrer" className="font-medium text-sm hover:underline">{a.name}</a>
                      <p className="text-xs text-muted-foreground">Connected by {a.connected_by} {fmt(a.connected_at)}{a.is_default ? " · default" : ""}</p>
                    </div>
                    {st.is_admin && fb.length > 1 && !a.is_default && <Button size="sm" variant="ghost" title="Make default" onClick={() => act("default", { action: "set_default", account_id: a.id })}><Star className="h-3.5 w-3.5" /></Button>}
                    {st.is_admin && <Button size="sm" variant="ghost" className="text-red-500" title="Disconnect" onClick={() => confirm(`Disconnect ${a.name}?`) && act("disconnect", { action: "disconnect", account_id: a.id })}><Trash2 className="h-3.5 w-3.5" /></Button>}
                  </li>
                ))}
              </ul>
              {st.is_admin
                ? <Button size="sm" className="gap-1.5" disabled={!!busy} onClick={() => act("start", { action: "start" })}>{busy === "start" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Facebook className="h-3.5 w-3.5" />} {fb.length ? "Reconnect or add Pages" : "Connect Facebook Page"}</Button>
                : <p className="text-xs text-muted-foreground">An admin connects Pages.</p>}
            </>
          )}
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-2">
          <div className="flex items-center gap-2"><Linkedin className="h-5 w-5 text-[#0a66c2]" /><h3 className="font-semibold">LinkedIn</h3></div>
          <p className="text-sm text-muted-foreground">
            LinkedIn only lets approved partners post to company pages automatically. Until Netevo is approved, each post's LinkedIn tab
            copies the text with a tracked article link and opens your company page. Paste the post's link back afterwards and it's recorded here.
          </p>
          <p className="text-xs text-muted-foreground">Article visits from LinkedIn are counted either way, because the copied link is tagged.</p>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-sm">Published posts</h3>
          <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={refresh}><RefreshCw className={`h-3.5 w-3.5 ${busy === "refresh" ? "animate-spin" : ""}`} /> Refresh stats</Button>
        </div>
        {posts.length === 0 ? <p className="text-sm text-muted-foreground">Nothing posted to social media yet.</p> : (
          <div className="bg-card border border-border rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border bg-muted/50">
                {["Post", "Facebook", "Reach", "Reactions", "Comments", "Shares", "LinkedIn", "Article reads"].map(h => <th key={h} className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground whitespace-nowrap">{h}</th>)}
              </tr></thead>
              <tbody>
                {posts.map(p => {
                  const f = p.social?.facebook, s = f?.stats || {}, li = p.social?.linkedin;
                  return (
                    <tr key={p.id} className="border-b border-border last:border-0">
                      <td className="px-3 py-2"><Link to={`/campaigns/posts/${p.id}`} className="font-medium hover:underline">{p.title}</Link></td>
                      <td className="px-3 py-2 text-xs whitespace-nowrap">
                        {!f?.fb_post_id ? "—" : f.status === "scheduled" ? <span className="text-amber-700">Scheduled {fmt(f.scheduled_for)}</span>
                          : <a href={f.permalink || "#"} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1"><CheckCircle2 className="h-3 w-3" /> {fmt(f.published_at)}</a>}
                        {f?.last_error && <span className="block text-red-600 truncate max-w-48" title={f.last_error}><AlertTriangle className="inline h-3 w-3" /> {f.last_error}</span>}
                      </td>
                      <td className="px-3 py-2 text-xs">{s.reach ?? s.views ?? "—"}</td>
                      <td className="px-3 py-2 text-xs">{s.reactions ?? "—"}</td>
                      <td className="px-3 py-2 text-xs">{s.comments ?? "—"}</td>
                      <td className="px-3 py-2 text-xs">{s.shares ?? "—"}</td>
                      <td className="px-3 py-2 text-xs whitespace-nowrap">{li ? (li.url ? <a href={li.url} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1"><ExternalLink className="h-3 w-3" /> {fmt(li.posted_at)}</a> : fmt(li.posted_at)) : "—"}</td>
                      <td className="px-3 py-2 text-xs">{p.read_count || 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">Facebook figures refresh every morning at 7am. Reach needs the Page to have enough followers for Meta to report it.</p>
      </div>
    </div>
  );
}

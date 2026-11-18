import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Phone, Globe } from "lucide-react";

// Public article on the customer portal. Records how long it was read and how far down,
// tied to the client when they arrived from a campaign email (?t=token).
export default function PortalArticle() {
  const { slug } = useParams();
  const [a, setA] = useState(null);
  const [error, setError] = useState(false);
  const view = useRef({ id: null, start: Date.now(), scroll: 0, active: 0, last: Date.now(), visible: true });

  useEffect(() => {
    base44.functions.invoke("getArticle", { slug })
      .then(r => { if (r.data?.title) { setA(r.data); document.title = r.data.title; } else setError(true); })
      .catch(() => setError(true));
  }, [slug]);

  useEffect(() => {
    if (!a || a.draft) return;
    const v = view.current;
    const token = new URLSearchParams(window.location.search).get("t") || "";
    // Where the reader came from: ?s=facebook / linkedin on our own links, else the referring site.
    const host = (() => { try { return document.referrer ? new URL(document.referrer).hostname : ""; } catch { return ""; } })();
    const src = new URLSearchParams(window.location.search).get("s")
      || (/facebook\.|fb\.com/.test(host) ? "facebook" : /linkedin\.|lnkd\.in/.test(host) ? "linkedin" : host.replace(/^www\./, ""));
    const tick = () => { if (v.visible) v.active += Date.now() - v.last; v.last = Date.now(); };
    const onScroll = () => {
      const el = document.documentElement;
      const pct = Math.round(((el.scrollTop + window.innerHeight) / el.scrollHeight) * 100);
      v.scroll = Math.max(v.scroll, Math.min(100, pct));
    };
    const send = (beacon) => {
      tick();
      const body = JSON.stringify({ post_id: a.id, t: token, seconds: Math.round(v.active / 1000), scroll: v.scroll, view_id: v.id, src });
      if (beacon && navigator.sendBeacon) { navigator.sendBeacon("/functions/campaignTrack", new Blob([body], { type: "application/json" })); return; }
      fetch("/functions/campaignTrack", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true })
        .then(r => r.json()).then(d => { if (d?.view_id) v.id = d.view_id; }).catch(() => {});
    };
    const onVis = () => { tick(); v.visible = document.visibilityState === "visible"; if (!v.visible) send(true); };
    onScroll();
    const timers = [3000, 15000, 45000, 120000].map(ms => setTimeout(() => send(false), ms));
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", () => send(true));
    return () => { timers.forEach(clearTimeout); window.removeEventListener("scroll", onScroll); document.removeEventListener("visibilitychange", onVis); };
  }, [a]);

  if (error) return <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 p-6">This article isn't available.</div>;
  if (!a) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-slate-200 border-t-slate-700 rounded-full animate-spin" /></div>;

  const c = a.company || {};
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          {c.logo ? <img src={c.logo} alt={c.name} className="h-9 w-auto" /> : <span className="font-bold">{c.name}</span>}
          {c.phone && <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="text-sm font-medium text-slate-700 flex items-center gap-1.5"><Phone className="h-4 w-4" /> {c.phone}</a>}
        </div>
      </header>
      {a.draft && <div className="bg-amber-100 text-amber-900 text-sm text-center py-2 px-4">Preview: customers can't see this until the post is approved.</div>}
      <main className="max-w-3xl mx-auto px-4 py-8">
        {a.image_url && <img src={a.image_url} alt="" className="w-full rounded-xl mb-6" />}
        <h1 className="text-2xl sm:text-3xl font-bold leading-tight mb-2">{a.title}</h1>
        {a.published_at && <p className="text-sm text-slate-500 mb-6">{new Date(a.published_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>}
        <article className="article-body text-[17px] leading-relaxed" dangerouslySetInnerHTML={{ __html: a.body_html }} />
        <div className="mt-10 rounded-xl bg-white border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="font-semibold">Need a hand with this?</p>
            <p className="text-sm text-slate-600">{c.name} can sort it for you.</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            {c.phone && <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 bg-blue-600 text-white text-sm font-semibold px-4 py-2.5 rounded-lg"><Phone className="h-4 w-4" /> Call {c.phone}</a>}
            {c.website && <a href={c.website} className="inline-flex items-center gap-1.5 border border-slate-300 text-sm font-semibold px-4 py-2.5 rounded-lg"><Globe className="h-4 w-4" /> Website</a>}
          </div>
        </div>
      </main>
      <style>{`.article-body h2{font-size:1.3em;font-weight:700;margin:1.6em 0 .5em}.article-body h3{font-weight:700;margin:1.3em 0 .4em}
.article-body p{margin:0 0 1em}.article-body ul,.article-body ol{margin:0 0 1em 1.3em}.article-body ul{list-style:disc}.article-body ol{list-style:decimal}
.article-body li{margin:.25em 0}.article-body a{color:#1d4ed8;text-decoration:underline}.article-body strong{font-weight:700}`}</style>
    </div>
  );
}

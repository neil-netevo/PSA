import { useEffect, useMemo, useState } from "react";
import { ScoreBadge, rescore } from "@/components/campaigns/ContentScore";
import { useParams, Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { ArrowLeft, Save, Send, CheckCircle2, MessageSquare, Wand2, Loader2, ExternalLink, FlaskConical, Archive, Undo2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ImageMaker from "@/components/campaigns/ImageMaker";
import SendCampaignModal from "@/components/campaigns/SendCampaignModal";
import SocialPublish, { ArticleReads } from "@/components/campaigns/SocialPublish";

export const POST_STATUS = {
  draft: { label: "Draft", cls: "bg-muted text-muted-foreground border-border" },
  in_review: { label: "In review", cls: "bg-amber-500/15 text-amber-700 border-amber-500/30" },
  approved: { label: "Approved", cls: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30" },
  sent: { label: "Sent", cls: "bg-primary/15 text-primary border-primary/30" },
  archived: { label: "Archived", cls: "bg-muted text-muted-foreground border-border" },
};

const TABS = [["email", "Email"], ["image", "Images"], ["linkedin_text", "LinkedIn"], ["facebook_text", "Facebook"], ["article", "Article"]];
const fmt = (d) => d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

const Label = ({ children, right }) => (
  <div className="flex items-center justify-between mb-1"><label className="text-xs font-medium text-muted-foreground">{children}</label>{right}</div>
);

function Textarea({ value, onChange, rows = 8, disabled, mono }) {
  return <textarea value={value || ""} onChange={e => onChange(e.target.value)} rows={rows} disabled={disabled}
    className={`w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 ${mono ? "font-mono text-xs" : ""}`} />;
}

export default function CampaignPost() {
  const { id } = useParams();
  const [post, setPost] = useState(null);
  const [draft, setDraft] = useState(null);
  const [user, setUser] = useState(null);
  const [audiences, setAudiences] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [tab, setTab] = useState("email");
  const [busy, setBusy] = useState("");
  const [scoring, setScoring] = useState(false);
  const [msg, setMsg] = useState(null);
  const [instructions, setInstructions] = useState("");
  const [comment, setComment] = useState("");
  const [showSend, setShowSend] = useState(false);

  const load = async () => {
    const [p] = await base44.entities.Post.filter({ id });
    setPost(p); setDraft(p ? structuredClone(p) : null);
  };
  useEffect(() => {
    load();
    base44.auth.me().then(setUser).catch(() => {});
    base44.entities.Audience.list("name").then(setAudiences).catch(() => {});
  }, [id]);

  const [isApprover, setIsApprover] = useState(user?.role === "admin");
  useEffect(() => { base44.functions.invoke("campaignPost", { action: "am_reviewer" }).then(r => setIsApprover(!!r.data?.reviewer)).catch(() => {}); }, [user?.email]);
  const dirty = useMemo(() => post && draft && JSON.stringify(post) !== JSON.stringify(draft), [post, draft]);
  const set = (k, v) => setDraft(d => ({ ...d, [k]: v }));
  const setIn = (k, f, v) => setDraft(d => ({ ...d, [k]: { ...(d[k] || {}), [f]: v } }));
  const flash = (text, tone = "ok") => { setMsg({ text, tone }); setTimeout(() => setMsg(null), 6000); };

  const call = async (label, payload) => {
    setBusy(label);
    try {
      const r = await base44.functions.invoke("campaignPost", { post_id: id, ...payload });
      if (r.data?.error) { flash(r.data.error, "err"); return null; }
      return r.data;
    } catch (e) {
      flash(e?.response?.data?.error || e.message, "err"); return null;
    } finally { setBusy(""); }
  };

  const save = async (extra = {}) => {
    const changes = {};
    for (const k of ["title", "brief", "audience_id", "audience_name", "email", "linkedin_text", "facebook_text", "image", "images", "article", "sources", "evergreen", "reuse_gap_months"]) changes[k] = draft[k];
    Object.assign(changes, extra);
    const r = await call("Saving…", { action: "save", changes });
    if (r) {
      if (r.status === "draft" && post.status !== "draft") flash("Saved. It changed after review, so it's back to draft and needs approving again.", "warn");
      else flash("Saved.");
      await load();
    }
    return r;
  };

  const withSave = async (fn) => { if (dirty && !(await save())) return; await fn(); };

  const regenerate = async (part) => {
    const r = await call("Rewriting…", { action: "regenerate", part, instructions });
    if (r?.changes) { setDraft(d => ({ ...d, ...r.changes })); flash("New version below. Check it, then Save to keep it."); setInstructions(""); }
  };

  const submit = () => withSave(async () => { if (await call("Sending for review…", { action: "submit" })) { flash("Sent for review. Approvers have been notified."); load(); } });
  const approve = () => withSave(async () => { if (await call("Approving…", { action: "approve", comment })) { setComment(""); flash("Approved. You can now send it."); load(); } });
  const requestChanges = async () => {
    if (!comment.trim()) { flash("Say what needs changing in the comment box first.", "err"); return; }
    if (await call("Saving…", { action: "request_changes", comment })) { setComment(""); load(); }
  };
  const addComment = async () => { if (comment.trim() && await call("Saving…", { action: "comment", text: comment })) { setComment(""); load(); } };
  const sendTest = () => withSave(async () => { const r = await call("Sending test…", { action: "send_test" }); if (r?.success) flash(`Test sent to ${r.to}.`); else if (r) flash(r.error || "Test failed", "err"); });
  const archive = async (undo) => { if (await call("Saving…", { action: undo ? "unarchive" : "archive" })) load(); };
  const openSend = async () => {
    const t = await base44.entities.CampaignTemplate.filter({ id: post.template_id });
    setTemplates(t); setShowSend(true);
  };


  if (!post || !draft) return <div className="p-6 text-muted-foreground">{post === undefined ? "Post not found." : "Loading…"}</div>;

  const st = POST_STATUS[post.status] || POST_STATUS.draft;
  const locked = post.status === "archived";
  const email = draft.email || {};
  const article = draft.article || {};
  const articleLink = post.article_slug ? `/portal/article/${post.article_slug}` : "";

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0 flex-1">
          <Link to="/campaigns?tab=posts" className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 mb-1"><ArrowLeft className="h-3 w-3" /> Campaigns</Link>
          <div className="flex items-center gap-2 flex-wrap">
            <input value={draft.title || ""} onChange={e => set("title", e.target.value)} disabled={locked}
              className="text-xl font-bold bg-transparent text-foreground border-b border-transparent hover:border-border focus:border-primary outline-none min-w-0 flex-1" />
            <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${st.cls}`}>{st.label}</span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {post.submitted_at && <>Sent for review by {post.submitted_by} {fmt(post.submitted_at)}. </>}
            {post.approved_at && <>Approved by {post.approved_by} {fmt(post.approved_at)}. </>}
            {post.last_sent_at && <>Last sent {fmt(post.last_sent_at)}. </>}
            {post.read_count > 0 && <>{post.read_count} article read{post.read_count !== 1 ? "s" : ""}.</>}
          </p>
          <div className="mt-2"><ScoreBadge score={post.score} busy={scoring} onRescore={dirty ? undefined : async () => { setScoring(true); try { const s = await rescore("post", post.id); if (s) { setPost(p => ({ ...p, score: s })); setDraft(d => ({ ...d, score: s })); } } catch (e) { flash(e?.response?.data?.error || e.message, "err"); } setScoring(false); }} /></div>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          {busy && <span className="text-xs text-muted-foreground flex items-center gap-1"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {busy}</span>}
          {!locked && <Button size="sm" variant="outline" className="gap-1.5" disabled={!dirty || !!busy} onClick={() => save()}><Save className="h-3.5 w-3.5" /> Save</Button>}
          {!locked && <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={sendTest}><FlaskConical className="h-3.5 w-3.5" /> Test email to me</Button>}
          {post.status === "draft" && <Button size="sm" className="gap-1.5" disabled={!!busy} onClick={submit}><MessageSquare className="h-3.5 w-3.5" /> Send for review</Button>}
          {isApprover && ["draft", "in_review"].includes(post.status) && <Button size="sm" className="gap-1.5 bg-emerald-600 hover:bg-emerald-700" disabled={!!busy} onClick={approve}><CheckCircle2 className="h-3.5 w-3.5" /> Approve</Button>}
          {["approved", "sent"].includes(post.status) && !dirty && <Button size="sm" className="gap-1.5" disabled={!!busy} onClick={openSend}><Send className="h-3.5 w-3.5" /> Send email campaign</Button>}
          <Button size="sm" variant="ghost" className="gap-1.5" disabled={!!busy} onClick={() => archive(locked)} title={locked ? "Restore" : "Archive"}>{locked ? <Undo2 className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}</Button>
        </div>
      </div>

      {msg && (
        <div className={`text-sm rounded-lg px-3 py-2 border ${msg.tone === "err" ? "bg-red-500/10 border-red-500/30 text-red-700" : msg.tone === "warn" ? "bg-amber-500/10 border-amber-500/30 text-amber-800" : "bg-emerald-500/10 border-emerald-500/30 text-emerald-800"}`}>{msg.text}</div>
      )}
      {dirty && ["in_review", "approved", "sent"].includes(post.status) && (
        <p className="text-xs text-amber-700 flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" /> Saving changes to the wording or images will need a fresh approval.</p>
      )}

      <div className="grid lg:grid-cols-[1fr_320px] gap-5">
        <div className="space-y-4 min-w-0">
          <div className="flex border-b border-border overflow-x-auto">
            {TABS.map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={`px-4 py-2.5 text-sm border-b-2 font-medium whitespace-nowrap ${tab === k ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{l}</button>
            ))}
          </div>

          {tab !== "image" && !locked && (
            <div className="flex gap-2">
              <Input value={instructions} onChange={e => setInstructions(e.target.value)} placeholder="Optional: how should Claude change it? e.g. shorter, mention our £49 health check" className="h-9" />
              <Button size="sm" variant="outline" className="gap-1.5 whitespace-nowrap" disabled={!!busy} onClick={() => regenerate(tab)}><Wand2 className="h-3.5 w-3.5" /> Rewrite</Button>
            </div>
          )}

          {tab === "email" && (
            <div className="grid xl:grid-cols-2 gap-4">
              <div className="space-y-3">
                <div><Label>Subject</Label><Input value={email.subject || ""} disabled={locked} onChange={e => setIn("email", "subject", e.target.value)} /></div>
                <div><Label right={<span className="text-[11px] text-muted-foreground">{(email.preview || "").length}/90</span>}>Inbox preview line</Label><Input value={email.preview || ""} disabled={locked} onChange={e => setIn("email", "preview", e.target.value)} /></div>
                <div><Label>Body (HTML)</Label><Textarea value={email.body_html} disabled={locked} onChange={v => setIn("email", "body_html", v)} rows={14} mono /></div>
                <div className="grid grid-cols-2 gap-2">
                  <div><Label>Button text</Label><Input value={email.button_label || ""} disabled={locked} onChange={e => setIn("email", "button_label", e.target.value)} /></div>
                  <div>
                    <Label>Button goes to</Label>
                    {article.body_html
                      ? <p className="text-xs text-muted-foreground pt-2">The article on the portal</p>
                      : <Input value={email.button_url || ""} disabled={locked} onChange={e => setIn("email", "button_url", e.target.value)} placeholder="https://" />}
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">Placeholders: {"{{first_name}}"}, {"{{our_company}}"}, {"{{phone}}"}, {"{{website}}"}. The header image, tracked links and unsubscribe footer are added when sending.</p>
              </div>
              <div>
                <Label>Preview</Label>
                <div className="rounded-lg border border-border bg-white text-black p-4 text-sm space-y-3">
                  <p className="text-xs text-gray-500"><strong className="text-gray-800">{email.subject}</strong> · {email.preview}</p>
                  {draft.images?.email_url && <img src={draft.images.email_url} alt="" className="w-full rounded" />}
                  <div dangerouslySetInnerHTML={{ __html: (email.body_html || "").replace(/\{\{first_name\}\}/g, "Sam").replace(/\{\{our_company\}\}/g, "Netevo") }} />
                  {email.button_label && <p className="text-center"><span className="inline-block text-white font-bold px-5 py-2.5 rounded-md" style={{ background: draft.image?.color || "#0b63f4" }}>{email.button_label}</span></p>}
                </div>
              </div>
            </div>
          )}

          {tab === "image" && (
            <ImageMaker image={draft.image || {}} images={draft.images || {}} disabled={locked}
              onChange={v => set("image", v)}
              onImagesSaved={async (imgs) => { setDraft(d => ({ ...d, images: imgs })); await save({ images: imgs, image: draft.image }); }} />
          )}

          {/* New post without saved images: draw and save them in the background so the email has its header. */}
          {tab !== "image" && post.status === "draft" && !draft.images?.email_url && (
            <div className="hidden" aria-hidden="true">
              <ImageMaker image={draft.image || {}} images={draft.images || {}} autoSave onChange={() => {}}
                onImagesSaved={async (imgs) => { setDraft(d => ({ ...d, images: imgs })); await save({ images: imgs, image: draft.image }); }} />
            </div>
          )}

          {(tab === "linkedin_text" || tab === "facebook_text") && (() => {
            const li = tab === "linkedin_text";
            const text = draft[tab] || "";
            const img = draft.images?.[li ? "linkedin_url" : "facebook_url"];
            return (
              <div className="grid xl:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label right={<span className={`text-[11px] ${li && text.length > 3000 ? "text-red-600" : "text-muted-foreground"}`}>{text.length}{li ? "/3000" : ""}</span>}>{li ? "LinkedIn post" : "Facebook post"}</Label>
                  <Textarea value={text} disabled={locked} onChange={v => set(tab, v)} rows={12} />
                  <SocialPublish network={li ? "linkedin" : "facebook"} post={post} text={text} image={img} dirty={dirty} onChanged={load} />
                </div>
                <div>
                  <Label>Preview</Label>
                  <div className="rounded-lg border border-border bg-card p-3 space-y-2">
                    <p className="text-sm whitespace-pre-wrap text-foreground">{text}</p>
                    {img && <img src={img} alt="" className="w-full rounded" />}
                  </div>
                </div>
              </div>
            );
          })()}

          {tab === "article" && (
            <div className="grid xl:grid-cols-2 gap-4">
              <div className="space-y-3">
                <div><Label>Article title</Label><Input value={article.title || ""} disabled={locked} onChange={e => setIn("article", "title", e.target.value)} /></div>
                <div><Label>Article (HTML)</Label><Textarea value={article.body_html} disabled={locked} onChange={v => setIn("article", "body_html", v)} rows={20} mono /></div>
                <p className="text-[11px] text-muted-foreground">The article goes live on the portal when the post is approved. The email button links to it, and reads are tracked per client. Clear the text to send people to your own link instead.</p>
                <ArticleReads postId={post.id} />
                {articleLink && <a href={articleLink} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline inline-flex items-center gap-1"><ExternalLink className="h-3 w-3" /> Open {post.article_published ? "on the portal" : "preview"}</a>}
              </div>
              <div>
                <Label>Preview</Label>
                <div className="rounded-lg border border-border bg-white text-black p-5 prose prose-sm max-w-none">
                  <h1 className="text-xl font-bold mb-3">{article.title}</h1>
                  <div dangerouslySetInnerHTML={{ __html: article.body_html || "" }} />
                </div>
              </div>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="rounded-xl border border-border p-4 space-y-3">
            <div>
              <Label>Audience</Label>
              <select value={draft.audience_id || ""} disabled={locked}
                onChange={e => { const a = audiences.find(x => x.id === e.target.value); setDraft(d => ({ ...d, audience_id: a?.id || null, audience_name: a?.name || null })); }}
                className="w-full rounded-md bg-background border border-input text-sm px-3 py-2">
                <option value="">Choose when sending</option>
                {audiences.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <label className="flex items-start gap-2 text-sm cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={!!draft.evergreen} disabled={locked} onChange={e => set("evergreen", e.target.checked)} />
              <span><span className="font-medium">Evergreen</span><span className="block text-xs text-muted-foreground">Keep in the library to reuse later.</span></span>
            </label>
            {draft.evergreen && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                Don't resend to the same client within
                <Input type="number" min={1} className="h-8 w-16" value={draft.reuse_gap_months ?? 12} disabled={locked} onChange={e => set("reuse_gap_months", Number(e.target.value) || 12)} /> months
              </div>
            )}
          </div>

          {(draft.sources || []).length > 0 && (
            <div className="rounded-xl border border-border p-4">
              <p className="text-xs font-medium text-muted-foreground mb-1.5">Sources: check facts before approving</p>
              <ul className="space-y-1">
                {draft.sources.map((s, i) => <li key={i}><a href={s.url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline break-words">{s.title || s.url}</a></li>)}
              </ul>
            </div>
          )}

          <div className="rounded-xl border border-border p-4 space-y-3">
            <p className="text-xs font-medium text-muted-foreground">Review</p>
            {(post.comments || []).length === 0 && <p className="text-xs text-muted-foreground">No comments yet.</p>}
            <ul className="space-y-2 max-h-72 overflow-y-auto">
              {(post.comments || []).map((c, i) => (
                <li key={i} className={`text-xs ${c.system ? "text-muted-foreground italic" : ""}`}>
                  <span className="font-medium text-foreground not-italic">{c.by}</span> <span className="text-muted-foreground">{fmt(c.at)}</span>
                  <p className="whitespace-pre-wrap">{c.text}</p>
                </li>
              ))}
            </ul>
            {!locked && (
              <>
                <Textarea value={comment} onChange={setComment} rows={3} />
                <div className="flex gap-2 flex-wrap">
                  <Button size="sm" variant="outline" disabled={!comment.trim() || !!busy} onClick={addComment}>Comment</Button>
                  {isApprover && post.status === "in_review" && <Button size="sm" variant="outline" disabled={!!busy} onClick={requestChanges}>Request changes</Button>}
                </div>
                {!isApprover && <p className="text-[11px] text-muted-foreground">Admins and campaign reviewers (ticked in Users) approve posts.</p>}
              </>
            )}
          </div>
        </aside>
      </div>

      {showSend && (
        <SendCampaignModal templates={templates} audiences={audiences} preSelectedTemplate={templates[0]} preSelectedAudienceId={post.audience_id}
          onClose={() => setShowSend(false)} onSent={() => { setShowSend(false); load(); }} />
      )}
    </div>
  );
}

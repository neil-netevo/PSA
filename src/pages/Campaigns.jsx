import { useState, useEffect, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Plus, Send, Mail, CheckCircle, XCircle, Trash2, Edit, Zap, RefreshCw, Eye, EyeOff, Users, ShieldCheck, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import CampaignTemplateModal from "@/components/campaigns/CampaignTemplateModal";
import SendCampaignModal from "@/components/campaigns/SendCampaignModal";
import AudienceModal from "@/components/campaigns/AudienceModal";
import IdeasTab from "@/components/campaigns/IdeasTab";
import PostsTab from "@/components/campaigns/PostsTab";
import SocialTab from "@/components/campaigns/SocialTab";
import { pct } from "@/lib/marketingConsent";
import { runCampaignSend } from "@/lib/campaignSend";
import ScheduledSends from "@/components/campaigns/ScheduledSends";
import SendTimesTab from "@/components/campaigns/SendTimesTab";
import CalendarTab from "@/components/campaigns/CalendarTab";
import PromotionsTab from "@/components/campaigns/PromotionsTab";
import SequencesTab from "@/components/campaigns/SequencesTab";
import RepliesTab from "@/components/campaigns/RepliesTab";

const STATUS_COLORS = {
  sent: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  failed: "bg-red-500/15 text-red-600 border-red-500/30",
  pending: "bg-amber-500/15 text-amber-700 border-amber-500/30",
  bounced: "bg-red-500/15 text-red-600 border-red-500/30",
  complained: "bg-red-500/15 text-red-600 border-red-500/30",
};

const TYPE_COLORS = {
  "New Equipment Follow-up": "bg-primary/15 text-primary border-primary/30",
  "Repair Review Request": "bg-purple-500/15 text-purple-700 border-purple-500/30",
  "Trial Service Reminder": "bg-orange-500/15 text-orange-700 border-orange-500/30",
  "General Follow-up": "bg-slate-500/15 text-slate-700 border-slate-500/30",
  "Marketing": "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  "Prospect sequence": "bg-sky-500/15 text-sky-700 border-sky-500/30",
};

const fmtDate = (d) => d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const delivered = (s) => s.status === "sent" || s.status === "complained";

// Totals for a group of sends. Opens are "probably opened": Apple Mail loads images automatically.
function totals(list) {
  const sent = list.filter(s => s.status !== "failed" && s.status !== "pending");
  const tracked = sent.filter(s => s.tracking_token);
  return {
    sent: sent.length,
    tracked: tracked.length,
    opened: tracked.filter(s => s.first_opened_at).length,
    clicked: tracked.filter(s => s.first_clicked_at).length,
    unsubscribed: sent.filter(s => s.unsubscribed_at).length,
    bounced: sent.filter(s => s.status === "bounced").length,
    replied: sent.filter(s => s.replied_at).length,
    failed: list.filter(s => s.status === "failed").length,
  };
}

function Rate({ n, of, tone = "text-foreground" }) {
  return (
    <span className="whitespace-nowrap">
      <span className={`font-semibold ${tone}`}>{n}</span>
      {of > 0 && <span className="text-muted-foreground text-xs"> ({pct(n, of)}%)</span>}
    </span>
  );
}

export default function Campaigns() {
  const [templates, setTemplates] = useState([]);
  const [sends, setSends] = useState([]);
  const [audiences, setAudiences] = useState([]);
  const [loading, setLoading] = useState(true);
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "results";
  const setTab = (t) => setParams(t === "results" ? {} : { tab: t }, { replace: true });
  const [editTemplate, setEditTemplate] = useState(null);
  const [editAudience, setEditAudience] = useState(null);
  const [showSend, setShowSend] = useState(false);
  const [sendTemplate, setSendTemplate] = useState(null);
  const [searchSends, setSearchSends] = useState("");
  const [previewId, setPreviewId] = useState(null);
  const [openGroup, setOpenGroup] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [retrying, setRetrying] = useState(null); // { key, done, total }

  const load = async () => {
    setLoading(true);
    const [tmpl, snd, aud] = await Promise.all([
      base44.entities.CampaignTemplate.list("-created_date"),
      base44.entities.CampaignSend.list("-created_date", 2000),
      base44.entities.Audience.list("name").catch(() => []),
    ]);
    setTemplates(tmpl);
    setSends(snd);
    setAudiences(aud);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const deleteTemplate = async (id) => {
    if (!confirm("Delete this template?")) return;
    await base44.entities.CampaignTemplate.delete(id);
    load();
  };

  const deleteAudience = async (a) => {
    if (!confirm(`Delete the audience "${a.name}"? Clients aren't affected.`)) return;
    await base44.entities.Audience.delete(a.id);
    load();
  };

  const recount = async () => {
    setRefreshing(true);
    await base44.functions.invoke("campaignAudience", { action: "refresh_counts" }).catch(() => {});
    setRefreshing(false);
    load();
  };

  // Re-send to the clients whose email failed in this send-out (quota, Resend errors).
  // The server skips anyone the template has since reached, so nobody gets it twice.
  const retryFailed = async (g) => {
    const failed = g.sends.filter(s => s.status === "failed");
    const template_id = failed[0]?.template_id;
    if (!template_id || retrying) return;
    if (!templates.some(t => t.id === template_id)) { alert("That template has been deleted, so these emails can't be retried."); return; }
    const clientIds = [...new Set(failed.map(s => s.client_id))];
    if (!confirm(`Retry "${g.template_name}" for the ${clientIds.length} client${clientIds.length !== 1 ? "s" : ""} it failed for?`)) return;
    // Older rows don't record soft opt-in; fall back to the audience's current setting.
    const audienceSoft = audiences.find(a => a.id === failed[0]?.audience_id)?.rules?.include_soft_opt_in;
    const softOf = (id) => { const s = failed.find(f => f.client_id === id); return !!(s?.soft_opt_in ?? audienceSoft); };
    const groupsBySoft = [true, false].map(soft => clientIds.filter(id => softOf(id) === soft)).map((ids, i) => ({ ids, soft: i === 0 })).filter(x => x.ids.length);
    const list = [];
    let quotaStopped = false, queued = false, offset = 0;
    setRetrying({ key: g.key, done: 0, total: clientIds.length });
    for (const part of groupsBySoft) {
      const r = await runCampaignSend({
        template_id, ids: part.ids, batch_id: failed[0].batch_id || undefined, audience_id: failed[0].audience_id || undefined,
        audience_name: failed[0].audience_name || undefined, soft_opt_in: part.soft, retry: true,
        onProgress: ({ done }) => setRetrying({ key: g.key, done: offset + done, total: clientIds.length }),
      });
      list.push(...r.list); queued ||= r.queued; offset += part.ids.length;
      if (r.quotaStopped) { quotaStopped = true; break; }
    }
    setRetrying(null);
    const sent = list.filter(r => r.success && !r.already_sent).length;
    const already = list.filter(r => r.already_sent).length;
    const skipped = list.filter(r => r.skipped).length;
    const stillFailed = clientIds.length - sent - already - skipped;
    alert([
      queued ? "It's quiet hours, so the retry is queued and will go out when they end." : `${sent} sent.`,
      already ? `${already} had already received it.` : "",
      skipped ? `${skipped} skipped (no consent, unsubscribed or bounced).` : "",
      quotaStopped ? `Stopped again: the sending quota is used up. ${stillFailed} still to send.` : stillFailed > 0 && !queued ? `${stillFailed} failed again.` : "",
    ].filter(Boolean).join("\n"));
    load();
  };

  const toggleActive = async (t) => {
    await base44.entities.CampaignTemplate.update(t.id, { is_active: !t.is_active });
    load();
  };

  // One row per send-out: a batch from the Send screen, or per template per day for older/auto sends.
  const groups = useMemo(() => {
    const map = new Map();
    for (const s of sends) {
      const day = (s.sent_at || s.created_date || "").slice(0, 10);
      const key = s.batch_id || `${s.template_id}|${day}|${s.trigger_type}`;
      if (!map.has(key)) map.set(key, { key, template_name: s.template_name, audience_name: s.audience_name, trigger_type: s.trigger_type, at: s.sent_at || s.created_date, sends: [] });
      map.get(key).sends.push(s);
    }
    return [...map.values()].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }, [sends]);

  const all = useMemo(() => totals(sends), [sends]);

  const filteredSends = sends.filter(s =>
    !searchSends || s.client_name?.toLowerCase().includes(searchSends.toLowerCase()) ||
    s.template_name?.toLowerCase().includes(searchSends.toLowerCase()) ||
    s.recipient_email?.toLowerCase().includes(searchSends.toLowerCase())
  );

  return (
    <div className="p-6 space-y-5 max-w-6xl mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Campaigns</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Email audiences, sends and who read what</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={load} className="gap-1.5"><RefreshCw className="h-3.5 w-3.5" /> Refresh</Button>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setEditAudience({})}><Users className="h-3.5 w-3.5" /> New Audience</Button>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setEditTemplate({})}><Plus className="h-3.5 w-3.5" /> New Template</Button>
          <Button size="sm" className="gap-1.5" onClick={() => { setSendTemplate(null); setShowSend(true); }}><Send className="h-3.5 w-3.5" /> Send Campaign</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: "Emails sent", value: all.sent },
          { label: "Probably opened", value: all.opened, of: all.tracked, hint: "Apple Mail opens every email, so this runs high" },
          { label: "Clicked", value: all.clicked, of: all.tracked, tone: "text-emerald-600" },
          { label: "Unsubscribed", value: all.unsubscribed, of: all.sent },
          { label: "Bounced", value: all.bounced, of: all.sent, tone: all.bounced ? "text-red-600" : "text-foreground" },
          { label: "Failed", value: all.failed, tone: all.failed ? "text-red-600" : "text-foreground" },
        ].map(({ label, value, of, tone = "text-foreground", hint }) => (
          <div key={label} className="bg-card border border-border rounded-xl p-4" title={hint}>
            <p className={`text-2xl font-bold ${tone}`}>{value}{of > 0 && <span className="text-sm font-medium text-muted-foreground"> {pct(value, of)}%</span>}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
          </div>
        ))}
      </div>
      {all.sent > all.tracked && (
        <p className="text-xs text-muted-foreground -mt-2">Open and click rates count only emails sent since tracking started ({all.tracked} of {all.sent}).</p>
      )}

      <div className="flex border-b border-border gap-0 overflow-x-auto">
        {[["results", "Results"], ["calendar", "Calendar"], ["ideas", "Ideas"], ["posts", "Posts"], ["social", "Social"], ["templates", "Templates"], ["promotions", "Promotions"], ["audiences", "Audiences"], ["sequences", "Sequences"], ["replies", "Replies"], ["timing", "Timing"], ["history", "Send History"]].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-4 py-2.5 text-sm border-b-2 transition-colors font-medium whitespace-nowrap ${tab === k ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {l}
          </button>
        ))}
      </div>

      {loading && <div className="text-center py-16 text-muted-foreground">Loading…</div>}

      {/* Results: one row per send-out */}
      {!loading && tab === "results" && <ScheduledSends reloadKey={sends.length} />}
      {!loading && tab === "results" && (
        groups.length === 0 ? <div className="text-center py-16 text-muted-foreground">Nothing sent yet.</div> : (
          <div className="bg-card border border-border rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  {["", "Sent", "Template", "Audience", "Emails", "Probably opened", "Clicked", "Replied", "Unsubscribed", "Bounced"].map(h => (
                    <th key={h} className="px-3 py-3 text-left text-xs font-medium text-muted-foreground whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.slice(0, 100).map(g => {
                  const t = totals(g.sends);
                  const open = openGroup === g.key;
                  return [
                    <tr key={g.key} className="border-b border-border hover:bg-muted/30 cursor-pointer" onClick={() => setOpenGroup(open ? null : g.key)}>
                      <td className="pl-3 py-2.5 w-6">{open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}</td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground whitespace-nowrap">{fmtDate(g.at)}</td>
                      <td className="px-3 py-2.5 text-xs font-medium text-foreground">{g.template_name}{g.trigger_type === "auto" && <Zap className="inline h-3 w-3 ml-1 text-purple-600" />}</td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">{g.audience_name || (g.trigger_type === "auto" ? "Ticket status" : "Picked")}</td>
                      <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                        {t.sent}{t.failed > 0 && <span className="text-red-600"> +{t.failed} failed</span>}
                        {t.failed > 0 && (
                          <button disabled={!!retrying} onClick={(e) => { e.stopPropagation(); retryFailed(g); }}
                            className="ml-2 inline-flex items-center gap-1 text-primary hover:underline disabled:opacity-50 disabled:no-underline">
                            <RefreshCw className={`h-3 w-3 ${retrying?.key === g.key ? "animate-spin" : ""}`} />
                            {retrying?.key === g.key ? `${retrying.done}/${retrying.total}` : "Retry failed"}
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-xs">{t.tracked ? <Rate n={t.opened} of={t.tracked} /> : <span className="text-muted-foreground">not tracked</span>}</td>
                      <td className="px-3 py-2.5 text-xs">{t.tracked ? <Rate n={t.clicked} of={t.tracked} tone="text-emerald-600" /> : "—"}</td>
                      <td className="px-3 py-2.5 text-xs"><Rate n={t.replied} of={t.sent} tone="text-emerald-700" /></td>
                      <td className="px-3 py-2.5 text-xs"><Rate n={t.unsubscribed} of={t.sent} /></td>
                      <td className="px-3 py-2.5 text-xs"><Rate n={t.bounced} of={t.sent} tone={t.bounced ? "text-red-600" : "text-foreground"} /></td>
                    </tr>,
                    open && (
                      <tr key={g.key + "-d"} className="border-b border-border bg-muted/20">
                        <td colSpan={10} className="px-6 py-3">
                          <div className="grid gap-1 max-h-72 overflow-y-auto">
                            {g.sends.map(s => (
                              <div key={s.id} className="flex items-center gap-3 text-xs">
                                <Link to={`/clients/${s.client_id}`} className="font-medium text-foreground hover:underline w-48 truncate">{s.client_name}</Link>
                                <span className="text-muted-foreground w-56 truncate">{s.recipient_email}</span>
                                <span className={`px-1.5 py-0.5 rounded border ${STATUS_COLORS[s.status] || ""}`}>{s.status}</span>
                                {s.first_opened_at && <span className="text-muted-foreground">opened{s.open_count > 1 ? ` ×${s.open_count}` : ""}</span>}
                                {s.first_clicked_at && <span className="text-emerald-700 truncate" title={s.last_clicked_url}>clicked{s.click_count > 1 ? ` ×${s.click_count}` : ""}</span>}
                                {s.replied_at && <span className="text-emerald-700">replied</span>}
                                {s.unsubscribed_at && <span className="text-red-600">unsubscribed</span>}
                                {(s.status === "failed" || s.status === "bounced") && (s.error || s.bounce_reason) && <span className="text-muted-foreground truncate" title={s.error || s.bounce_reason}>{s.error || s.bounce_reason}</span>}
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ),
                  ];
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {!loading && tab === "ideas" && <IdeasTab audiences={audiences} />}
      {!loading && tab === "posts" && <PostsTab />}
      {!loading && tab === "social" && <SocialTab />}
      {!loading && tab === "timing" && <SendTimesTab />}
      {!loading && tab === "calendar" && <CalendarTab />}
      {!loading && tab === "promotions" && <PromotionsTab />}
      {!loading && tab === "sequences" && <SequencesTab templates={templates} audiences={audiences} />}
      {!loading && tab === "replies" && <RepliesTab />}

      {/* Templates */}
      {!loading && tab === "templates" && (
        <div className="space-y-3">
          {templates.length === 0 ? (
            <div className="text-center py-16 space-y-3">
              <Mail className="h-10 w-10 text-muted-foreground/40 mx-auto" />
              <p className="text-muted-foreground">No templates yet. Create your first one.</p>
              <Button size="sm" onClick={() => setEditTemplate({})}>+ Create Template</Button>
            </div>
          ) : templates.map(t => (
            <div key={t.id} className={`bg-card border border-border rounded-xl overflow-hidden ${!t.is_active ? "opacity-60" : ""}`}>
              <div className="p-4">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-foreground">{t.name}</h3>
                      <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${TYPE_COLORS[t.campaign_type] || TYPE_COLORS["General Follow-up"]}`}>{t.campaign_type}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full border ${t.is_marketing ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30" : "bg-muted text-muted-foreground border-border"}`}>
                        {t.is_marketing ? "Marketing · needs consent" : "Service message"}
                      </span>
                      {!t.is_active && <span className="text-xs px-2 py-0.5 rounded-full border bg-muted text-muted-foreground border-border">{t.post_id ? "Waiting for approval" : "Inactive"}</span>}
                      {t.auto_trigger_status && (
                        <span className="text-xs px-2 py-0.5 rounded-full border bg-purple-500/10 text-purple-700 border-purple-500/30 flex items-center gap-1">
                          <Zap className="h-2.5 w-2.5" /> Auto: {t.auto_trigger_status}
                          {t.auto_trigger_ticket_type && ` · ${t.auto_trigger_ticket_type}`}
                          {t.auto_trigger_delay_hours > 0 && ` +${t.auto_trigger_delay_hours}h`}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground truncate">Subject: {t.subject}</p>
                  </div>
                  <div className="flex gap-1.5 flex-shrink-0">
                    <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => { setSendTemplate(t); setShowSend(true); }}><Send className="h-3 w-3" /> Send</Button>
                    <Button size="sm" variant="ghost" className="h-8 w-8 p-0" title="Preview" onClick={() => setPreviewId(previewId === t.id ? null : t.id)}>
                      {previewId === t.id ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </Button>
                    {t.post_id ? (
                      <Link to={`/campaigns/posts/${t.post_id}`}><Button size="sm" variant="ghost" className="h-8 text-xs">Open post</Button></Link>
                    ) : (<>
                      <Button size="sm" variant="ghost" className="h-8 w-8 p-0" title="Edit" onClick={() => setEditTemplate(t)}><Edit className="h-3.5 w-3.5" /></Button>
                      <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => toggleActive(t)} title={t.is_active ? "Deactivate" : "Activate"}>
                        {t.is_active ? <CheckCircle className="h-3.5 w-3.5 text-emerald-500" /> : <XCircle className="h-3.5 w-3.5 text-muted-foreground" />}
                      </Button>
                    </>)}
                    <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-red-500 hover:text-red-600" title="Delete" onClick={() => deleteTemplate(t.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                </div>
              </div>
              {previewId === t.id && (
                <div className="border-t border-border bg-white text-black p-4">
                  <p className="text-xs text-gray-500 mb-2 font-medium">Preview</p>
                  <div className="text-sm" dangerouslySetInnerHTML={{ __html: t.body_html }} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Audiences */}
      {!loading && tab === "audiences" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-sm text-muted-foreground flex items-center gap-1.5"><ShieldCheck className="h-4 w-4" /> "May email" counts only clients who opted in, or business clients who haven't unsubscribed.</p>
            {audiences.length > 0 && <Button size="sm" variant="outline" className="gap-1.5" onClick={recount} disabled={refreshing}><RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} /> Recount all</Button>}
          </div>
          {audiences.length === 0 ? (
            <div className="text-center py-16 space-y-3">
              <Users className="h-10 w-10 text-muted-foreground/40 mx-auto" />
              <p className="text-muted-foreground">No audiences yet. Build one from client type, area, devices or ticket history.</p>
              <Button size="sm" onClick={() => setEditAudience({})}>+ Create Audience</Button>
            </div>
          ) : audiences.map(a => (
            <div key={a.id} className="bg-card border border-border rounded-xl p-4 flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <h3 className="font-semibold text-foreground">{a.name}</h3>
                {a.description && <p className="text-sm text-muted-foreground">{a.description}</p>}
                <p className="text-xs text-muted-foreground mt-1">
                  {a.last_count != null ? <><strong className="text-foreground">{a.last_count}</strong> clients · <strong className="text-emerald-600">{a.last_contactable}</strong> may email</> : "Not counted yet"}
                  {a.last_counted_at && <> · counted {fmtDate(a.last_counted_at)}</>}
                </p>
              </div>
              <div className="flex gap-1.5">
                <Button size="sm" variant="ghost" className="h-8 w-8 p-0" title="Edit" onClick={() => setEditAudience(a)}><Edit className="h-3.5 w-3.5" /></Button>
                <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-red-500 hover:text-red-600" title="Delete" onClick={() => deleteAudience(a)}><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Send history */}
      {!loading && tab === "history" && (
        <div className="space-y-3">
          <Input placeholder="Search by client, template or email…" value={searchSends} onChange={e => setSearchSends(e.target.value)} className="max-w-sm" />
          {filteredSends.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">No emails sent yet.</div>
          ) : (
            <div className="bg-card border border-border rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    {["Client", "Template", "Sent", "Trigger", "Status", "Engagement"].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredSends.slice(0, 500).map(s => (
                    <tr key={s.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-2.5">
                        <Link to={`/clients/${s.client_id}`} className="font-medium text-foreground text-xs hover:underline">{s.client_name}</Link>
                        <p className="text-muted-foreground text-xs">{s.recipient_email}</p>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{s.template_name}<p className="truncate max-w-56 text-foreground">{s.subject}</p></td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground whitespace-nowrap">{fmtDate(s.sent_at)}</td>
                      <td className="px-4 py-2.5">
                        <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${s.trigger_type === "auto" ? "bg-purple-500/10 text-purple-700 border-purple-500/30" : "bg-muted text-muted-foreground border-border"}`}>
                          {s.trigger_type === "auto" ? "Auto" : "Manual"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${STATUS_COLORS[s.status] || ""}`}>{s.status}</span>
                        {s.error && <p className="text-xs text-red-500 mt-0.5 truncate max-w-32" title={s.error}>{s.error}</p>}
                      </td>
                      <td className="px-4 py-2.5 text-xs space-x-2 whitespace-nowrap">
                        {!s.tracking_token ? <span className="text-muted-foreground">—</span> : <>
                          <span className={s.first_opened_at ? "text-foreground" : "text-muted-foreground"}>{s.first_opened_at ? "Opened" : "Not opened"}</span>
                          {s.first_clicked_at && <span className="text-emerald-700" title={s.last_clicked_url}>Clicked</span>}
                          {s.unsubscribed_at && <span className="text-red-600">Unsubscribed</span>}
                        </>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {editTemplate !== null && (
        <CampaignTemplateModal template={editTemplate?.id ? editTemplate : null} onClose={() => setEditTemplate(null)} onSave={() => { setEditTemplate(null); load(); }} />
      )}
      {editAudience !== null && (
        <AudienceModal audience={editAudience?.id ? editAudience : null} onClose={() => setEditAudience(null)} onSave={() => { setEditAudience(null); load(); }} />
      )}
      {showSend && (
        <SendCampaignModal
          templates={templates}
          audiences={audiences}
          preSelectedTemplate={sendTemplate}
          onClose={() => { setShowSend(false); setSendTemplate(null); }}
          onSent={() => { setShowSend(false); setSendTemplate(null); load(); }}
        />
      )}
    </div>
  );
}

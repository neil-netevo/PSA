import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Send, Mail, Clock, CheckCircle, XCircle, Trash2, Edit, Zap, RefreshCw, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import CampaignTemplateModal from "@/components/campaigns/CampaignTemplateModal";
import SendCampaignModal from "@/components/campaigns/SendCampaignModal";

const STATUS_COLORS = {
  sent: "bg-emerald-500/15 text-emerald-600 border-emerald-200",
  failed: "bg-red-500/15 text-red-600 border-red-200",
  pending: "bg-amber-500/15 text-amber-600 border-amber-200",
};

const TYPE_COLORS = {
  "New Equipment Follow-up": "bg-primary/15 text-primary border-primary/30",
  "Repair Review Request": "bg-purple-500/15 text-purple-700 border-purple-200",
  "Trial Service Reminder": "bg-orange-500/15 text-orange-700 border-orange-200",
  "General Follow-up": "bg-slate-500/15 text-slate-700 border-slate-200",
};

export default function Campaigns() {
  const [templates, setTemplates] = useState([]);
  const [sends, setSends] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("templates");
  const [editTemplate, setEditTemplate] = useState(null);
  const [showSend, setShowSend] = useState(false);
  const [sendTemplate, setSendTemplate] = useState(null);
  const [searchSends, setSearchSends] = useState("");
  const [previewId, setPreviewId] = useState(null);

  const load = async () => {
    setLoading(true);
    const [tmpl, snd, cl] = await Promise.all([
      base44.entities.CampaignTemplate.list("-created_date"),
      base44.entities.CampaignSend.list("-sent_at", 200),
      base44.entities.Client.filter({ archived: false }),
    ]);
    setTemplates(tmpl);
    setSends(snd);
    setClients(cl);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const deleteTemplate = async (id) => {
    if (!confirm("Delete this template?")) return;
    await base44.entities.CampaignTemplate.delete(id);
    load();
  };

  const toggleActive = async (t) => {
    await base44.entities.CampaignTemplate.update(t.id, { is_active: !t.is_active });
    load();
  };

  const filteredSends = sends.filter(s =>
    !searchSends || s.client_name?.toLowerCase().includes(searchSends.toLowerCase()) ||
    s.template_name?.toLowerCase().includes(searchSends.toLowerCase()) ||
    s.recipient_email?.toLowerCase().includes(searchSends.toLowerCase())
  );

  const sentCount = sends.filter(s => s.status === "sent").length;
  const failedCount = sends.filter(s => s.status === "failed").length;
  const autoCount = sends.filter(s => s.trigger_type === "auto").length;

  return (
    <div className="p-6 space-y-5 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Email Campaigns</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Follow-up emails, review requests & service reminders</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={load} className="gap-1.5">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
          <Button size="sm" className="bg-primary hover:bg-primary/90 gap-1.5" onClick={() => { setSendTemplate(null); setShowSend(true); }}>
            <Send className="h-3.5 w-3.5" /> Send Campaign
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setEditTemplate({})}>
            <Plus className="h-3.5 w-3.5" /> New Template
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Templates", value: templates.length, color: "text-primary", bg: "bg-primary/10" },
          { label: "Emails Sent", value: sentCount, color: "text-emerald-600", bg: "bg-emerald-50" },
          { label: "Auto-Triggered", value: autoCount, color: "text-purple-600", bg: "bg-purple-50" },
          { label: "Failed", value: failedCount, color: failedCount > 0 ? "text-red-600" : "text-muted-foreground", bg: failedCount > 0 ? "bg-red-50" : "bg-muted" },
        ].map(({ label, value, color, bg }) => (
          <div key={label} className="bg-card border border-border rounded-xl p-4">
            <p className={`text-2xl font-bold ${color}`}>{value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-border gap-0">
        {[["templates", "Templates"], ["history", "Send History"]].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-4 py-2.5 text-sm border-b-2 transition-colors font-medium ${tab === k ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {l}
          </button>
        ))}
      </div>

      {/* Templates Tab */}
      {tab === "templates" && (
        <div className="space-y-3">
          {loading ? (
            <div className="text-center py-16 text-muted-foreground">Loading…</div>
          ) : templates.length === 0 ? (
            <div className="text-center py-16 space-y-3">
              <Mail className="h-10 w-10 text-muted-foreground/40 mx-auto" />
              <p className="text-muted-foreground">No templates yet. Create your first one.</p>
              <Button size="sm" onClick={() => setEditTemplate({})}>+ Create Template</Button>
            </div>
          ) : (
            templates.map(t => (
              <div key={t.id} className={`bg-card border border-border rounded-xl overflow-hidden ${!t.is_active ? "opacity-60" : ""}`}>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-foreground">{t.name}</h3>
                        <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${TYPE_COLORS[t.campaign_type] || TYPE_COLORS["General Follow-up"]}`}>{t.campaign_type}</span>
                        {!t.is_active && <span className="text-xs px-2 py-0.5 rounded-full border bg-muted text-muted-foreground border-border">Inactive</span>}
                        {t.auto_trigger_status && (
                          <span className="text-xs px-2 py-0.5 rounded-full border bg-purple-50 text-purple-700 border-purple-200 flex items-center gap-1">
                            <Zap className="h-2.5 w-2.5" />
                            Auto: {t.auto_trigger_status}
                            {t.auto_trigger_ticket_type && ` · ${t.auto_trigger_ticket_type}`}
                            {t.auto_trigger_delay_hours > 0 && ` +${t.auto_trigger_delay_hours}h`}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground truncate">Subject: {t.subject}</p>
                    </div>
                    <div className="flex gap-1.5 flex-shrink-0">
                      <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => { setSendTemplate(t); setShowSend(true); }}>
                        <Send className="h-3 w-3" /> Send
                      </Button>
                      <Button size="sm" variant="ghost" className="h-8 w-8 p-0" title="Preview" onClick={() => setPreviewId(previewId === t.id ? null : t.id)}>
                        {previewId === t.id ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => setEditTemplate(t)}>
                        <Edit className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => toggleActive(t)} title={t.is_active ? "Deactivate" : "Activate"}>
                        {t.is_active ? <CheckCircle className="h-3.5 w-3.5 text-emerald-500" /> : <XCircle className="h-3.5 w-3.5 text-muted-foreground" />}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-red-500 hover:text-red-600" onClick={() => deleteTemplate(t.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
                {previewId === t.id && (
                  <div className="border-t border-border bg-white p-4">
                    <p className="text-xs text-muted-foreground mb-2 font-medium">Preview</p>
                    <div className="text-sm" dangerouslySetInnerHTML={{ __html: t.body_html }} />
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Send History Tab */}
      {tab === "history" && (
        <div className="space-y-3">
          <Input
            placeholder="Search by client, template or email…"
            value={searchSends}
            onChange={e => setSearchSends(e.target.value)}
            className="max-w-sm"
          />
          {filteredSends.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">No emails sent yet.</div>
          ) : (
            <div className="bg-card border border-border rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    {["Client", "Template", "Subject", "Sent At", "Trigger", "Status"].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredSends.map(s => (
                    <tr key={s.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-foreground text-xs">{s.client_name}</p>
                        <p className="text-muted-foreground text-xs">{s.recipient_email}</p>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{s.template_name}</td>
                      <td className="px-4 py-2.5 text-xs text-foreground max-w-48 truncate">{s.subject}</td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                        {s.sent_at ? new Date(s.sent_at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${s.trigger_type === "auto" ? "bg-purple-50 text-purple-700 border-purple-200" : "bg-slate-50 text-slate-600 border-slate-200"}`}>
                          {s.trigger_type === "auto" ? "⚡ Auto" : "Manual"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${STATUS_COLORS[s.status] || ""}`}>{s.status}</span>
                        {s.error && <p className="text-xs text-red-500 mt-0.5 truncate max-w-32" title={s.error}>{s.error}</p>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {editTemplate !== null && (
        <CampaignTemplateModal
          template={editTemplate?.id ? editTemplate : null}
          onClose={() => setEditTemplate(null)}
          onSave={() => { setEditTemplate(null); load(); }}
        />
      )}
      {showSend && (
        <SendCampaignModal
          templates={templates}
          clients={clients}
          preSelectedTemplate={sendTemplate}
          onClose={() => { setShowSend(false); setSendTemplate(null); }}
          onSent={() => { setShowSend(false); setSendTemplate(null); load(); }}
        />
      )}
    </div>
  );
}
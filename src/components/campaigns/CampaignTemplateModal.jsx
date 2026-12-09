import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { X, Zap, Eye, Code, Plus, Trash2, Link } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import TagInput from "@/components/shared/TagInput";
import { useTicketTypes } from "@/hooks/useTicketTypes";

const CAMPAIGN_TYPES = [
  "New Equipment Follow-up",
  "Repair Review Request",
  "Trial Service Reminder",
  "General Follow-up",
  "Marketing",
  "Prospect sequence",
];



const PLACEHOLDERS = [
  { key: "{{client_name}}", desc: "Client / company name" },
  { key: "{{first_name}}", desc: "First name" },
  { key: "{{our_company}}", desc: "Your company name" },
  { key: "{{phone}}", desc: "Your phone number" },
  { key: "{{review_link}}", desc: "Google review link" },
  { key: "{{website}}", desc: "Your website URL" },
  { key: "{{optin_link}}", desc: "Link to opt in to marketing" },
  { key: "{{unsubscribe_link}}", desc: "Unsubscribe link (added to the footer automatically)" },
];

// Prospect sequence emails: personal notes from Neil, no promo, no "IT News" prefix.
const PROSPECT_PLACEHOLDERS = [
  { key: "{{greeting}}", desc: "\"Hi Sam\", or \"Hello\" when there is no first name" },
  { key: "{{company}}", desc: "Prospect's company name" },
  { key: "{{town}}", desc: "Prospect's town (Staffordshire if blank)" },
  { key: "{{opening_line}}", desc: "Approved personal opening line (left out when there isn't one)" },
  { key: "{{nearby_line}}", desc: "\"I'm about 10 minutes away in Hixon.\" (blank beyond 12 miles)" },
  { key: "{{ce_check_link}}", desc: "Cyber Essentials Readiness Check link" },
];

const DEFAULT_SUBJECTS = {
  "New Equipment Follow-up": "How is your new equipment settling in? — {{our_company}}",
  "Repair Review Request": "We'd love your feedback — {{our_company}}",
  "Trial Service Reminder": "Your 1-month trial — any questions? — {{our_company}}",
  "General Follow-up": "Checking in from {{our_company}}",
  "Marketing": "News from {{our_company}}",
};

const DEFAULT_BODIES = {
  "Marketing": `<p>Hi {{first_name}},</p>
<p>Write your message here.</p>
<p>Kind regards,<br><strong>The {{our_company}} Team</strong><br>{{phone}} | <a href="{{website}}">{{website}}</a></p>`,
  "New Equipment Follow-up": `<p>Hi {{first_name}},</p>
<p>We hope your new equipment is working perfectly! As part of our service, we offer a <strong>1-month support trial</strong> — so if you experience <em>any</em> issues, just give us a call on <strong>{{phone}}</strong> and we'll sort it out straight away.</p>
<p>We're always here to help — don't hesitate to get in touch.</p>
<p>Kind regards,<br><strong>The {{our_company}} Team</strong><br>{{phone}} | <a href="{{website}}">{{website}}</a></p>`,

  "Repair Review Request": `<p>Hi {{first_name}},</p>
<p>We hope your repaired device is working great! We'd really appreciate it if you could spare a couple of minutes to leave us a review — it helps us enormously.</p>
<p style="text-align:center;margin:24px 0;"><a href="{{review_link}}" style="background:#4285f4;color:white;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:bold;">⭐ Leave a Google Review</a></p>
<p>Thank you so much for choosing {{our_company}}. We really value your feedback!</p>
<p>Kind regards,<br><strong>The {{our_company}} Team</strong><br>{{phone}}</p>`,

  "Trial Service Reminder": `<p>Hi {{first_name}},</p>
<p>It's been a month since we last saw you — we hope everything is running smoothly!</p>
<p>As a reminder, your <strong>1-month trial support period</strong> is coming to an end. If you'd like to continue with ongoing managed support, or if you have any questions at all, please don't hesitate to give us a call on <strong>{{phone}}</strong>.</p>
<p>Kind regards,<br><strong>The {{our_company}} Team</strong><br>{{phone}} | <a href="{{website}}">{{website}}</a></p>`,

  "General Follow-up": `<p>Hi {{first_name}},</p>
<p>Just a quick note from the team at {{our_company}} to check in and make sure everything is running smoothly for you.</p>
<p>If you need any IT support or have any questions, we're always happy to help — just call us on <strong>{{phone}}</strong>.</p>
<p>Kind regards,<br><strong>The {{our_company}} Team</strong></p>`,
};

export default function CampaignTemplateModal({ template, onClose, onSave }) {
  const { ticketTypes } = useTicketTypes();
  const [form, setForm] = useState({
    name: "",
    campaign_type: "New Equipment Follow-up",
    subject: DEFAULT_SUBJECTS["New Equipment Follow-up"],
    body_html: DEFAULT_BODIES["New Equipment Follow-up"],
    button_links: [],
    auto_trigger_status: "",
    auto_trigger_ticket_type: "",
    auto_trigger_delay_hours: 0,
    auto_trigger_tags: [],
    is_active: true,
    is_marketing: true,
    ...template,
  });
  const [saving, setSaving] = useState(false);
  const [bodyView, setBodyView] = useState("html"); // "html" | "text" | "preview"

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleTypeChange = (type) => {
    set("campaign_type", type);
    if (!template?.id) {
      set("subject", DEFAULT_SUBJECTS[type] || "");
      set("body_html", DEFAULT_BODIES[type] || "");
    }
  };

  // Strip HTML to plain text
  const toPlainText = (html) => {
    const div = document.createElement("div");
    div.innerHTML = html;
    return div.innerText || div.textContent || "";
  };

  const save = async () => {
    if (!form.name || !form.subject || !form.body_html) return;
    setSaving(true);
    if (template?.id) {
      await base44.entities.CampaignTemplate.update(template.id, form);
    } else {
      await base44.entities.CampaignTemplate.create(form);
    }
    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <h2 className="font-semibold text-foreground text-lg">{template?.id ? "Edit Template" : "New Template"}</h2>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button className="bg-blue-600 hover:bg-blue-700" onClick={save} disabled={saving || !form.name || !form.subject}>
              {saving ? "Saving…" : "Save Template"}
            </Button>
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Template Name *</label>
              <Input value={form.name} onChange={e => set("name", e.target.value)} placeholder="e.g. New PC Follow-up" />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Campaign Type</label>
              <select value={form.campaign_type} onChange={e => handleTypeChange(e.target.value)}
                className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                {CAMPAIGN_TYPES.map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border border-border p-3 cursor-pointer">
            <input type="checkbox" className="mt-0.5" checked={!!form.is_marketing} onChange={e => set("is_marketing", e.target.checked)} />
            <span className="text-sm">
              <span className="font-medium text-foreground">Marketing email</span>
              <span className="block text-xs text-muted-foreground mt-0.5">
                Only sent to clients we may market to: opted in, or business clients who haven't unsubscribed.
                Untick for service messages about a repair or ticket. Every campaign email gets an unsubscribe link and click tracking.
              </span>
            </span>
          </label>

          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Email Subject *</label>
            <Input value={form.subject} onChange={e => set("subject", e.target.value)} />
          </div>

          {/* Body editor with view toggle */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs text-muted-foreground block">Email Body</label>
              <div className="flex gap-1 bg-muted rounded-md p-0.5">
                {[
                  { key: "html", label: "HTML", icon: Code },
                  { key: "text", label: "Plain Text", icon: null },
                  { key: "preview", label: "Preview", icon: Eye },
                ].map(({ key, label, icon: Icon }) => (
                  <button key={key} onClick={() => setBodyView(key)}
                    className={`flex items-center gap-1 text-xs px-2.5 py-1 rounded transition-colors ${bodyView === key ? "bg-card shadow text-foreground font-medium" : "text-muted-foreground hover:text-foreground"}`}>
                    {Icon && <Icon className="h-3 w-3" />}{label}
                  </button>
                ))}
              </div>
            </div>

            {bodyView === "html" && (
              <>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {(form.campaign_type === "Prospect sequence" ? PROSPECT_PLACEHOLDERS : PLACEHOLDERS).map(p => (
                    <button key={p.key} type="button" title={p.desc}
                      onClick={() => set("body_html", form.body_html + p.key)}
                      className="text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 font-mono">
                      {p.key}
                    </button>
                  ))}
                </div>
                <textarea
                  value={form.body_html}
                  onChange={e => set("body_html", e.target.value)}
                  rows={12}
                  className="w-full rounded-md bg-background border border-input text-foreground text-xs px-3 py-2 font-mono resize-y"
                  placeholder="<p>Hi {{first_name}},</p>..."
                />
              </>
            )}

            {bodyView === "text" && (
              <textarea
                value={toPlainText(form.body_html)}
                readOnly
                rows={12}
                className="w-full rounded-md bg-muted border border-input text-foreground text-sm px-3 py-2 resize-y cursor-default"
              />
            )}

            {bodyView === "preview" && (
              <div className="border border-border rounded-md bg-white p-4 min-h-48 text-sm"
                dangerouslySetInnerHTML={{ __html: form.body_html }} />
            )}
          </div>

          {/* Button Links */}
          <div className="bg-muted/60 border border-border rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <Link className="h-4 w-4 text-blue-500" /> Button Links
              </div>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1"
                onClick={() => set("button_links", [...(form.button_links || []), { label: "", url: "", color: "#1d4ed8" }])}>
                <Plus className="h-3 w-3" /> Add Button
              </Button>
            </div>
            {(form.button_links || []).length === 0 ? (
              <p className="text-xs text-muted-foreground">No buttons added. Click "Add Button" to insert a clickable link button into your email.</p>
            ) : (
              <div className="space-y-2">
                {(form.button_links || []).map((btn, i) => (
                  <div key={i} className="flex gap-2 items-center">
                    <Input
                      placeholder="Button label, e.g. Leave a Google Review"
                      value={btn.label}
                      onChange={e => {
                        const updated = [...form.button_links];
                        updated[i] = { ...updated[i], label: e.target.value };
                        set("button_links", updated);
                      }}
                      className="flex-1 text-xs h-8"
                    />
                    <Input
                      placeholder="https://..."
                      value={btn.url}
                      onChange={e => {
                        const updated = [...form.button_links];
                        updated[i] = { ...updated[i], url: e.target.value };
                        set("button_links", updated);
                      }}
                      className="flex-1 text-xs h-8"
                    />
                    <input
                      type="color"
                      value={btn.color || "#1d4ed8"}
                      onChange={e => {
                        const updated = [...form.button_links];
                        updated[i] = { ...updated[i], color: e.target.value };
                        set("button_links", updated);
                      }}
                      className="h-8 w-8 rounded border border-input cursor-pointer p-0.5"
                      title="Button colour"
                    />
                    <button onClick={() => {
                      const updated = form.button_links.filter((_, idx) => idx !== i);
                      set("button_links", updated);
                    }} className="text-red-400 hover:text-red-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">These buttons will be appended to the bottom of your email body when sent.</p>
              </div>
            )}
          </div>

          {/* Auto-trigger */}
          <div className="bg-muted/60 border border-border rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Zap className="h-4 w-4 text-purple-500" /> Auto-Trigger (optional)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Send when ticket reaches status</label>
                <Input value={form.auto_trigger_status} onChange={e => set("auto_trigger_status", e.target.value)}
                  placeholder="e.g. Resolved, Completed, Closed" />
                <p className="text-xs text-muted-foreground mt-1">Exact ticket status name — case sensitive</p>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Only for ticket type (optional)</label>
                <select value={form.auto_trigger_ticket_type || ""} onChange={e => set("auto_trigger_ticket_type", e.target.value)}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="">Any ticket type</option>
                  {ticketTypes.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
                <p className="text-xs text-muted-foreground mt-1">Leave blank to trigger for all ticket types</p>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Delay (hours after trigger)</label>
                <Input type="number" min={0} value={form.auto_trigger_delay_hours}
                  onChange={e => set("auto_trigger_delay_hours", Number(e.target.value))} />
                <p className="text-xs text-muted-foreground mt-1">Set to 0 to send immediately</p>
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Only for tickets with tag (optional)</label>
                <TagInput
                  entityType="ticket"
                  tags={form.auto_trigger_tags || []}
                  onChange={tags => set("auto_trigger_tags", tags)}
                />
                <p className="text-xs text-muted-foreground mt-1">Leave blank to trigger for any ticket regardless of tags</p>
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={!!form.is_active} onChange={e => set("is_active", e.target.checked)} className="rounded" />
            <span className="text-sm text-foreground">Template is active</span>
          </label>
        </div>
      </div>
    </div>
  );
}
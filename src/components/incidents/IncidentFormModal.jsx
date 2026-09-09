import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Plus, Clock, AlertTriangle, Send } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const SEVERITIES = ["Critical", "High", "Medium", "Low"];
const STATUSES = ["Open", "Investigating", "Contained", "Resolved", "Closed"];
const CATEGORIES = ["Cyber Attack", "System Failure", "Data Breach", "Physical Security", "Supply Chain", "Human Error", "Other"];

const sel = "w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2";

const SEVERITY_COLORS = {
  Critical: "bg-red-100 text-red-700 border-red-300",
  High: "bg-orange-100 text-orange-700 border-orange-300",
  Medium: "bg-yellow-100 text-yellow-700 border-yellow-300",
  Low: "bg-green-100 text-green-700 border-green-300",
};

export default function IncidentFormModal({ incident, currentUser, onClose, onSave }) {
  const [form, setForm] = useState(incident || {
    title: "", description: "", severity: "Medium", status: "Open",
    category: "Other", detected_at: new Date().toISOString().slice(0, 16),
    reported_at: new Date().toISOString().slice(0, 16),
    affected_services: "", impact_description: "", root_cause: "",
    containment_actions: "", resolution: "",
    nis2_reportable: false, nis2_significant: false,
    competent_authority: "NCSC", assigned_to: currentUser?.full_name || currentUser?.email || "",
    timeline: [], lessons_learned: ""
  });
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Auto-calculate NIS2 reporting deadlines when detected_at or reportable changes
  useEffect(() => {
    if (form.nis2_reportable && form.detected_at) {
      const detected = new Date(form.detected_at);
      set("early_warning_due_at", new Date(detected.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 16));
      set("notification_due_at", new Date(detected.getTime() + 72 * 60 * 60 * 1000).toISOString().slice(0, 16));
      set("final_report_due_at", new Date(detected.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16));
    }
  }, [form.nis2_reportable, form.detected_at]);

  const addTimelineEntry = () => {
    const entry = {
      timestamp: new Date().toISOString(),
      event: "Update",
      description: "",
      user: currentUser?.full_name || currentUser?.email || ""
    };
    set("timeline", [...(form.timeline || []), entry]);
  };

  const updateTimelineEntry = (i, k, v) => {
    const timeline = [...(form.timeline || [])];
    timeline[i] = { ...timeline[i], [k]: v };
    set("timeline", timeline);
  };

  const removeTimelineEntry = (i) => set("timeline", (form.timeline || []).filter((_, j) => j !== i));

  const markReportSent = (field) => {
    set(field, new Date().toISOString());
    const timeline = [...(form.timeline || [])];
    timeline.push({
      timestamp: new Date().toISOString(),
      event: field.replace("_sent_at", "").replace(/_/g, " ") + " sent",
      description: `NIS2 ${field.replace("_sent_at", "").replace(/_/g, " ")} report submitted`,
      user: currentUser?.full_name || currentUser?.email || ""
    });
    set("timeline", timeline);
  };

  const save = async () => {
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      if (incident?.id) {
        await base44.entities.Incident.update(incident.id, form);
      } else {
        await base44.entities.Incident.create(form);
      }
      onSave();
    } catch (e) {
      console.error(e);
    }
    setSaving(false);
  };

  const field = (label, key, type = "text", placeholder = "") => (
    <div>
      <label className="text-xs text-muted-foreground mb-1 block">{label}</label>
      <Input type={type} value={form[key] || ""} onChange={e => set(key, e.target.value)} placeholder={placeholder} className="text-sm" />
    </div>
  );

  const dtField = (label, key) => (
    <div>
      <label className="text-xs text-muted-foreground mb-1 block">{label}</label>
      <Input type="datetime-local" value={form[key] ? form[key].slice(0, 16) : ""} onChange={e => set(key, e.target.value ? new Date(e.target.value).toISOString() : "")} className="text-sm" />
    </div>
  );

  const taField = (label, key, placeholder = "") => (
    <div>
      <label className="text-xs text-muted-foreground mb-1 block">{label}</label>
      <textarea value={form[key] || ""} onChange={e => set(key, e.target.value)} rows={3} placeholder={placeholder}
        className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
    </div>
  );

  const isOverdue = (dueAt, sentAt) => dueAt && !sentAt && new Date(dueAt) < new Date();

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[92vh] flex flex-col p-0">
        <DialogHeader className="p-4 border-b border-border flex-shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <DialogTitle>{incident ? "Edit Incident" : "New Incident"}</DialogTitle>
              {form.severity && (
                <span className={`text-xs px-2 py-0.5 rounded-full border ${SEVERITY_COLORS[form.severity]}`}>{form.severity}</span>
              )}
              {form.nis2_reportable && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 border border-blue-300 flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" /> NIS2 Reportable
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={save} disabled={saving || !form.title.trim()} className="bg-blue-600 hover:bg-blue-700 text-white">
                {saving ? "Saving..." : "Save Incident"}
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Basic Info */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Incident Details</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Title *</label>
                <Input value={form.title || ""} onChange={e => set("title", e.target.value)} className="text-sm" placeholder="Brief incident title" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Severity</label>
                <select value={form.severity || "Medium"} onChange={e => set("severity", e.target.value)} className={sel}>
                  {SEVERITIES.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Status</label>
                <select value={form.status || "Open"} onChange={e => set("status", e.target.value)} className={sel}>
                  {STATUSES.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Category</label>
                <select value={form.category || "Other"} onChange={e => set("category", e.target.value)} className={sel}>
                  {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Assigned To</label>
                <Input value={form.assigned_to || ""} onChange={e => set("assigned_to", e.target.value)} className="text-sm" placeholder="Responsible person" />
              </div>
              {dtField("Detected At", "detected_at")}
              {dtField("Reported At (Internal)", "reported_at")}
              <div className="md:col-span-2">
                {taField("Description", "description", "What happened?")}
              </div>
              <div className="md:col-span-2">
                {taField("Affected Services / Systems", "affected_services", "Which systems or services are affected?")}
              </div>
              <div className="md:col-span-2">
                {taField("Impact Description", "impact_description", "What is the business / operational impact?")}
              </div>
            </div>
          </div>

          {/* NIS2 Reporting */}
          <div className="border-t border-border pt-4">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">NIS2 Reporting (Article 23)</p>
            <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3 mb-3 space-y-2">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={form.nis2_reportable || false} onChange={e => set("nis2_reportable", e.target.checked)} className="rounded" />
                <span className="font-medium">This incident is NIS2 reportable</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={form.nis2_significant || false} onChange={e => set("nis2_significant", e.target.checked)} className="rounded" />
                <span className="font-medium">Classified as a significant incident</span>
              </label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Competent Authority</label>
                  <Input value={form.competent_authority || ""} onChange={e => set("competent_authority", e.target.value)} className="text-sm" />
                </div>
              </div>
            </div>

            {form.nis2_reportable && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* Early Warning - 24h */}
                <div className={`border rounded-lg p-3 ${isOverdue(form.early_warning_due_at, form.early_warning_sent_at) ? "border-red-400 bg-red-50 dark:bg-red-950/30" : "border-border"}`}>
                  <div className="flex items-center gap-1.5 mb-2">
                    <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                    <p className="text-xs font-semibold">Early Warning (24h)</p>
                  </div>
                  <p className="text-xs text-muted-foreground mb-1">Due: {form.early_warning_due_at ? new Date(form.early_warning_due_at).toLocaleString('en-GB') : "—"}</p>
                  {form.early_warning_sent_at ? (
                    <p className="text-xs text-green-600 font-medium">✓ Sent {new Date(form.early_warning_sent_at).toLocaleString('en-GB')}</p>
                  ) : (
                    <Button size="sm" variant="outline" className="h-7 text-xs gap-1 w-full" onClick={() => markReportSent("early_warning_sent_at")}>
                      <Send className="h-3 w-3" /> Mark Sent
                    </Button>
                  )}
                </div>

                {/* Notification - 72h */}
                <div className={`border rounded-lg p-3 ${isOverdue(form.notification_due_at, form.notification_sent_at) ? "border-red-400 bg-red-50 dark:bg-red-950/30" : "border-border"}`}>
                  <div className="flex items-center gap-1.5 mb-2">
                    <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                    <p className="text-xs font-semibold">Notification (72h)</p>
                  </div>
                  <p className="text-xs text-muted-foreground mb-1">Due: {form.notification_due_at ? new Date(form.notification_due_at).toLocaleString('en-GB') : "—"}</p>
                  {form.notification_sent_at ? (
                    <p className="text-xs text-green-600 font-medium">✓ Sent {new Date(form.notification_sent_at).toLocaleString('en-GB')}</p>
                  ) : (
                    <Button size="sm" variant="outline" className="h-7 text-xs gap-1 w-full" onClick={() => markReportSent("notification_sent_at")}>
                      <Send className="h-3 w-3" /> Mark Sent
                    </Button>
                  )}
                </div>

                {/* Final Report - 1 month */}
                <div className={`border rounded-lg p-3 ${isOverdue(form.final_report_due_at, form.final_report_sent_at) ? "border-red-400 bg-red-50 dark:bg-red-950/30" : "border-border"}`}>
                  <div className="flex items-center gap-1.5 mb-2">
                    <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                    <p className="text-xs font-semibold">Final Report (1 month)</p>
                  </div>
                  <p className="text-xs text-muted-foreground mb-1">Due: {form.final_report_due_at ? new Date(form.final_report_due_at).toLocaleString('en-GB') : "—"}</p>
                  {form.final_report_sent_at ? (
                    <p className="text-xs text-green-600 font-medium">✓ Sent {new Date(form.final_report_sent_at).toLocaleString('en-GB')}</p>
                  ) : (
                    <Button size="sm" variant="outline" className="h-7 text-xs gap-1 w-full" onClick={() => markReportSent("final_report_sent_at")}>
                      <Send className="h-3 w-3" /> Mark Sent
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Investigation */}
          <div className="border-t border-border pt-4">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Investigation & Resolution</p>
            <div className="space-y-3">
              {taField("Root Cause", "root_cause", "What caused the incident?")}
              {taField("Containment Actions", "containment_actions", "What was done to contain the incident?")}
              {taField("Resolution / Remediation", "resolution", "What was done to resolve and prevent recurrence?")}
              {taField("Lessons Learned / Post-Incident Review", "lessons_learned", "Key takeaways and improvements")}
            </div>
          </div>

          {/* Timeline */}
          <div className="border-t border-border pt-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Incident Timeline</p>
              <Button size="sm" variant="outline" onClick={addTimelineEntry} className="gap-1.5 h-7 text-xs">
                <Plus className="h-3.5 w-3.5" /> Add Entry
              </Button>
            </div>
            <div className="space-y-2">
              {(form.timeline || []).length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-3">No timeline entries yet.</p>
              )}
              {(form.timeline || []).map((t, i) => (
                <div key={i} className="bg-muted/40 border border-border rounded-lg p-3 relative">
                  <button onClick={() => removeTimelineEntry(i)} className="absolute top-2 right-2 text-muted-foreground hover:text-red-500 p-1">
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2 pr-8">
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Timestamp</label>
                      <Input type="datetime-local" value={t.timestamp ? t.timestamp.slice(0, 16) : ""} onChange={e => updateTimelineEntry(i, "timestamp", e.target.value ? new Date(e.target.value).toISOString() : "")} className="text-sm h-8" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Event</label>
                      <Input value={t.event || ""} onChange={e => updateTimelineEntry(i, "event", e.target.value)} className="text-sm h-8" placeholder="e.g. Detected, Contained, Reported" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">User</label>
                      <Input value={t.user || ""} onChange={e => updateTimelineEntry(i, "user", e.target.value)} className="text-sm h-8" />
                    </div>
                    <div className="md:col-span-3">
                      <label className="text-xs text-muted-foreground mb-1 block">Description</label>
                      <Input value={t.description || ""} onChange={e => updateTimelineEntry(i, "description", e.target.value)} className="text-sm h-8" placeholder="What happened at this point?" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { ShieldAlert, Clock, Send, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const CATEGORIES = ["Cyber Attack", "System Failure", "Data Breach", "Physical Security", "Supply Chain", "Human Error", "Other"];
const sel = "w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2";

export default function NIS2ReportingSection({ ticket, onTicketUpdate }) {
  const nis2 = ticket.custom_fields?.nis2 || {};
  const [saving, setSaving] = useState(false);

  const set = (key, val) => {
    const updated = { ...nis2, [key]: val };
    onTicketUpdate({ custom_fields: { ...(ticket.custom_fields || {}), nis2: updated } });
  };

  // Auto-calculate NIS2 reporting deadlines when reportable is toggled or detected_at changes
  useEffect(() => {
    if (nis2.nis2_reportable && nis2.detected_at) {
      const detected = new Date(nis2.detected_at);
      const ew = new Date(detected.getTime() + 24 * 60 * 60 * 1000).toISOString();
      const notif = new Date(detected.getTime() + 72 * 60 * 60 * 1000).toISOString();
      const fr = new Date(detected.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
      if (nis2.early_warning_due_at !== ew || nis2.notification_due_at !== notif || nis2.final_report_due_at !== fr) {
        set("early_warning_due_at", ew);
        set("notification_due_at", notif);
        set("final_report_due_at", fr);
      }
    }
  }, [nis2.nis2_reportable, nis2.detected_at]);

  const markReportSent = async (field) => {
    const now = new Date().toISOString();
    const updated = { ...nis2, [field]: now };
    onTicketUpdate({ custom_fields: { ...(ticket.custom_fields || {}), nis2: updated } });
    // Persist immediately
    setSaving(true);
    try {
      await base44.entities.Ticket.update(ticket.id, {
        custom_fields: { ...(ticket.custom_fields || {}), nis2: updated }
      });
    } catch (e) { console.error(e); }
    setSaving(false);
  };

  const isOverdue = (dueAt, sentAt) => dueAt && !sentAt && new Date(dueAt) < new Date();

  const dtVal = (iso) => iso ? iso.slice(0, 16) : "";

  const taField = (label, key, placeholder = "") => (
    <div>
      <label className="text-xs text-muted-foreground mb-1 block">{label}</label>
      <textarea value={nis2[key] || ""} onChange={e => set(key, e.target.value)} rows={2} placeholder={placeholder}
        className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
    </div>
  );

  return (
    <div className="space-y-4">
      {/* NIS2 Classification */}
      <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-blue-600" />
          <p className="text-sm font-semibold text-foreground">NIS2 Article 23 Classification</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={nis2.nis2_reportable || false} onChange={e => set("nis2_reportable", e.target.checked)} className="rounded" />
            <span className="font-medium">This incident is NIS2 reportable</span>
          </label>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={nis2.nis2_significant || false} onChange={e => set("nis2_significant", e.target.checked)} className="rounded" />
            <span className="font-medium">Classified as significant</span>
          </label>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Incident Category</label>
            <select value={nis2.category || ""} onChange={e => set("category", e.target.value)} className={sel}>
              <option value="">— Select —</option>
              {CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Competent Authority</label>
            <Input value={nis2.competent_authority || "NCSC"} onChange={e => set("competent_authority", e.target.value)} className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Detected At</label>
            <Input type="datetime-local" value={dtVal(nis2.detected_at)} onChange={e => set("detected_at", e.target.value ? new Date(e.target.value).toISOString() : "")} className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Affected Services / Systems</label>
            <Input value={nis2.affected_services || ""} onChange={e => set("affected_services", e.target.value)} className="text-sm" placeholder="Which systems are affected?" />
          </div>
        </div>
        {taField("Impact Description", "impact_description", "Business / operational impact")}
      </div>

      {/* Reporting Deadlines */}
      {nis2.nis2_reportable && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Early Warning - 24h */}
          <div className={`border rounded-lg p-3 ${isOverdue(nis2.early_warning_due_at, nis2.early_warning_sent_at) ? "border-red-400 bg-red-50 dark:bg-red-950/30" : "border-border"}`}>
            <div className="flex items-center gap-1.5 mb-2">
              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
              <p className="text-xs font-semibold">Early Warning (24h)</p>
            </div>
            <p className="text-xs text-muted-foreground mb-1">Due: {nis2.early_warning_due_at ? new Date(nis2.early_warning_due_at).toLocaleString('en-GB') : "—"}</p>
            {nis2.early_warning_sent_at ? (
              <p className="text-xs text-green-600 font-medium flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3" /> Sent {new Date(nis2.early_warning_sent_at).toLocaleString('en-GB')}
              </p>
            ) : (
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1 w-full" disabled={saving} onClick={() => markReportSent("early_warning_sent_at")}>
                <Send className="h-3 w-3" /> Mark Sent
              </Button>
            )}
          </div>
          {/* Notification - 72h */}
          <div className={`border rounded-lg p-3 ${isOverdue(nis2.notification_due_at, nis2.notification_sent_at) ? "border-red-400 bg-red-50 dark:bg-red-950/30" : "border-border"}`}>
            <div className="flex items-center gap-1.5 mb-2">
              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
              <p className="text-xs font-semibold">Notification (72h)</p>
            </div>
            <p className="text-xs text-muted-foreground mb-1">Due: {nis2.notification_due_at ? new Date(nis2.notification_due_at).toLocaleString('en-GB') : "—"}</p>
            {nis2.notification_sent_at ? (
              <p className="text-xs text-green-600 font-medium flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3" /> Sent {new Date(nis2.notification_sent_at).toLocaleString('en-GB')}
              </p>
            ) : (
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1 w-full" disabled={saving} onClick={() => markReportSent("notification_sent_at")}>
                <Send className="h-3 w-3" /> Mark Sent
              </Button>
            )}
          </div>
          {/* Final Report - 1 month */}
          <div className={`border rounded-lg p-3 ${isOverdue(nis2.final_report_due_at, nis2.final_report_sent_at) ? "border-red-400 bg-red-50 dark:bg-red-950/30" : "border-border"}`}>
            <div className="flex items-center gap-1.5 mb-2">
              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
              <p className="text-xs font-semibold">Final Report (1 month)</p>
            </div>
            <p className="text-xs text-muted-foreground mb-1">Due: {nis2.final_report_due_at ? new Date(nis2.final_report_due_at).toLocaleString('en-GB') : "—"}</p>
            {nis2.final_report_sent_at ? (
              <p className="text-xs text-green-600 font-medium flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3" /> Sent {new Date(nis2.final_report_sent_at).toLocaleString('en-GB')}
              </p>
            ) : (
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1 w-full" disabled={saving} onClick={() => markReportSent("final_report_sent_at")}>
                <Send className="h-3 w-3" /> Mark Sent
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Investigation & Resolution */}
      <div className="border-t border-border pt-3 space-y-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Investigation &amp; Resolution</p>
        {taField("Root Cause", "root_cause", "What caused the incident?")}
        {taField("Containment Actions", "containment_actions", "What was done to contain it?")}
        {taField("Resolution / Remediation", "resolution", "What was done to resolve and prevent recurrence?")}
        {taField("Lessons Learned / Post-Incident Review", "lessons_learned", "Key takeaways and improvements")}
      </div>
    </div>
  );
}
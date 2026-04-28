import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  X, Pencil, Shield, Settings2, Cpu, FileText, Globe, Lock,
  CheckCircle2, XCircle, ChevronDown, ChevronRight, Users, Calendar,
  ToggleLeft, ToggleRight, Eye, AlertTriangle, Copy, Loader2
} from "lucide-react";

function BoolRow({ label, value }) {
  return (
    <div className="flex items-center justify-between py-1.5 border-b border-border/40 last:border-0">
      <span className="text-xs text-muted-foreground">{label}</span>
      {value
        ? <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
        : <XCircle className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600" />}
    </div>
  );
}

function Section({ icon, title, children, defaultOpen = false, color = "blue" }) {
  const [open, setOpen] = useState(defaultOpen);
  const colors = {
    blue: "text-blue-500 bg-blue-50 dark:bg-blue-900/20",
    green: "text-green-500 bg-green-50 dark:bg-green-900/20",
    purple: "text-purple-500 bg-purple-50 dark:bg-purple-900/20",
    amber: "text-amber-500 bg-amber-50 dark:bg-amber-900/20",
    red: "text-red-500 bg-red-50 dark:bg-red-900/20",
    slate: "text-slate-500 bg-slate-50 dark:bg-slate-900/20",
  };
  const IconComp = icon;
  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/30 transition-colors" onClick={() => setOpen(o => !o)}>
        <div className={`h-7 w-7 rounded-lg flex items-center justify-center flex-shrink-0 ${colors[color]}`}>
          <IconComp className="h-3.5 w-3.5" />
        </div>
        <span className="font-medium text-sm text-foreground flex-1 text-left">{title}</span>
        {open ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
      </button>
      {open && <div className="px-4 pb-4 pt-2">{children}</div>}
    </div>
  );
}

export default function PolicyDetailPanel({ policy, groups, onClose, onEdit, onDeleted, onClone }) {
  const [cloning, setCloning] = useState(false);
  const av = policy.antivirus_settings || {};
  const pm = policy.patch_management_settings || {};
  const fw = policy.windows_firewall_settings || {};
  const ag = policy.agent_settings || {};
  const sensors = Array.isArray(policy.sensors) ? policy.sensors : [];
  const jobs = Array.isArray(policy.jobs) ? policy.jobs : [];
  const exclusions = Array.isArray(policy.antivirus_exclusions) ? policy.antivirus_exclusions : [];
  const scanJobs = Array.isArray(policy.antivirus_scan_jobs) ? policy.antivirus_scan_jobs : [];

  return (
    <div className="flex flex-col h-full bg-background">
      <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
        <div className="flex-1 min-w-0 mr-3">
          <h3 className="font-semibold text-foreground truncate">{policy.name}</h3>
          <p className="text-xs text-muted-foreground">
            By {policy.author || "—"} · {policy.date ? new Date(policy.date).toLocaleDateString("en-GB") : ""}
            {policy._device_count > 0 && ` · ${policy._device_count} devices`}
          </p>
        </div>
        <div className="flex gap-2 flex-shrink-0">
          <Button size="sm" variant="outline" onClick={onEdit} className="gap-1.5 h-8">
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
          <Button size="sm" variant="outline" disabled={cloning} onClick={async () => { setCloning(true); await onClone(policy); setCloning(false); }} className="gap-1.5 h-8">
            {cloning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />} Clone
          </Button>
          <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {policy.description && (
          <p className="text-sm text-muted-foreground bg-muted/50 rounded-lg px-3 py-2">{policy.description}</p>
        )}

        {/* Quick status overview */}
        <div className="grid grid-cols-2 gap-2">
          <div className={`rounded-lg p-3 flex items-center gap-2 ${av.enabled ? "bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800" : "bg-muted border border-border"}`}>
            <Shield className={`h-4 w-4 ${av.enabled ? "text-green-600" : "text-muted-foreground"}`} />
            <div>
              <p className="text-xs font-medium text-foreground">Antivirus</p>
              <p className={`text-xs ${av.enabled ? "text-green-600" : "text-muted-foreground"}`}>{av.enabled ? "Enabled" : "Disabled"}</p>
            </div>
          </div>
          <div className={`rounded-lg p-3 flex items-center gap-2 ${pm.enabled !== false ? "bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800" : "bg-muted border border-border"}`}>
            <Settings2 className={`h-4 w-4 ${pm.enabled !== false ? "text-blue-600" : "text-muted-foreground"}`} />
            <div>
              <p className="text-xs font-medium text-foreground">Patching</p>
              <p className={`text-xs ${pm.enabled !== false ? "text-blue-600" : "text-muted-foreground"}`}>{pm.enabled !== false ? "Enabled" : "Disabled"}</p>
            </div>
          </div>
          <div className="rounded-lg p-3 flex items-center gap-2 bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800">
            <Cpu className="h-4 w-4 text-purple-600" />
            <div>
              <p className="text-xs font-medium text-foreground">Sensors</p>
              <p className="text-xs text-purple-600">{sensors.length} configured</p>
            </div>
          </div>
          <div className="rounded-lg p-3 flex items-center gap-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
            <FileText className="h-4 w-4 text-amber-600" />
            <div>
              <p className="text-xs font-medium text-foreground">Scheduled Jobs</p>
              <p className="text-xs text-amber-600">{jobs.length} configured</p>
            </div>
          </div>
        </div>

        {/* Antivirus settings */}
        <Section icon={Shield} title="Antivirus Settings" defaultOpen={true} color="green">
          <div className="space-y-0">
            <BoolRow label="Antivirus Engine" value={av.enabled} />
            <BoolRow label="Security Centre Integration" value={av.security_center} />
            <BoolRow label="Hourly Signature Updates" value={av.check_hourly_signatures} />
            <BoolRow label="Scan Archives" value={av.scan_archives} />
            <BoolRow label="Scan Emails" value={av.scan_mails} />
            <BoolRow label="Block At First Seen" value={av.block_at_first_seen} />
            <BoolRow label="Network File Scanning" value={av.net_scan_network_files} />
            <BoolRow label="Filter Incoming Connections" value={av.net_filter_incoming_connections} />
            <BoolRow label="HTTP Traffic Inspection" value={av.parser_http} />
            <BoolRow label="DNS Inspection" value={av.parser_dns} />
            <BoolRow label="TLS Inspection" value={av.parser_tls} />
            <BoolRow label="RDP Inspection" value={av.parser_rdp} />
            <BoolRow label="SSH Inspection" value={av.parser_ssh} />
            <BoolRow label="Controlled Folder Access" value={av.controlled_folder_access_enabled} />
          </div>
          {exclusions.length > 0 && (
            <div className="mt-3">
              <p className="text-xs font-medium text-muted-foreground mb-1">Exclusions ({exclusions.length})</p>
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {exclusions.map((ex, i) => (
                  <div key={i} className="text-xs bg-muted rounded px-2 py-1 font-mono truncate">
                    {typeof ex === 'string' ? ex : JSON.stringify(ex)}
                  </div>
                ))}
              </div>
            </div>
          )}
          {scanJobs.length > 0 && (
            <div className="mt-3">
              <p className="text-xs font-medium text-muted-foreground mb-1">Scheduled Scans ({scanJobs.length})</p>
              <div className="space-y-1">
                {scanJobs.map((sj, i) => (
                  <div key={i} className="text-xs bg-muted rounded px-2 py-1">
                    {sj.name || sj.type || `Scan ${i+1}`}
                    {sj.schedule && <span className="text-muted-foreground ml-2">· {sj.schedule}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Section>

        {/* Patch Management */}
        <Section icon={Settings2} title="Patch Management" color="blue">
          <div className="space-y-0">
            <BoolRow label="Patch Management Enabled" value={pm.enabled !== false} />
            <BoolRow label="Auto Install Updates" value={pm.auto_install} />
            <BoolRow label="Auto Reboot After Patching" value={pm.auto_reboot} />
            <BoolRow label="Include Driver Updates" value={pm.include_drivers} />
            <BoolRow label="Include Optional Updates" value={pm.include_optional} />
          </div>
          {Object.keys(pm).length === 0 && (
            <p className="text-xs text-muted-foreground italic">No patch management settings configured</p>
          )}
        </Section>

        {/* Sensors */}
        {sensors.length > 0 && (
          <Section icon={Cpu} title={`Sensors (${sensors.length})`} color="purple">
            <div className="space-y-2">
              {sensors.map((sensor, i) => (
                <div key={i} className="bg-muted/50 rounded-lg px-3 py-2 text-xs">
                  <p className="font-medium text-foreground">{sensor.name || `Sensor ${i+1}`}</p>
                  {sensor.type && <p className="text-muted-foreground">Type: {sensor.type}</p>}
                  {sensor.threshold && <p className="text-muted-foreground">Threshold: {sensor.threshold}</p>}
                  {sensor.enabled !== undefined && (
                    <span className={`text-xs ${sensor.enabled ? "text-green-600" : "text-slate-500"}`}>
                      {sensor.enabled ? "Enabled" : "Disabled"}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </Section>
        )}

        {/* Scheduled Jobs */}
        {jobs.length > 0 && (
          <Section icon={FileText} title={`Scheduled Jobs (${jobs.length})`} color="amber">
            <div className="space-y-2">
              {jobs.map((job, i) => (
                <div key={i} className="bg-muted/50 rounded-lg px-3 py-2 text-xs">
                  <p className="font-medium text-foreground">{job.name || job.script_name || `Job ${i+1}`}</p>
                  {job.schedule && <p className="text-muted-foreground">Schedule: {job.schedule}</p>}
                  {job.type && <p className="text-muted-foreground">Type: {job.type}</p>}
                </div>
              ))}
            </div>
          </Section>
        )}

        {/* Windows Firewall */}
        <Section icon={Lock} title="Windows Firewall" color="red">
          {Object.keys(fw).length === 0 ? (
            <p className="text-xs text-muted-foreground italic">No firewall settings configured in this policy</p>
          ) : (
            <div className="space-y-0">
              <BoolRow label="Firewall Management Enabled" value={fw.enabled} />
              <BoolRow label="Block All Inbound" value={fw.block_all_inbound} />
              <BoolRow label="Notify on Block" value={fw.notify_on_block} />
            </div>
          )}
        </Section>

        {/* Agent Settings */}
        <Section icon={Globe} title="Agent Settings" color="slate">
          {Object.keys(ag).length === 0 ? (
            <p className="text-xs text-muted-foreground italic">No custom agent settings configured</p>
          ) : (
            <div className="space-y-0">
              <BoolRow label="Show Tray Icon" value={ag.show_tray_icon} />
              <BoolRow label="Allow User to Disable" value={ag.allow_user_disable} />
              <BoolRow label="Silent Mode" value={ag.silent_mode} />
              <BoolRow label="Auto Update Agent" value={ag.auto_update_agent} />
            </div>
          )}
        </Section>

        {/* AV Notifications */}
        {av.notifications_malwareprotection_behavior_detected !== undefined && (
          <Section icon={AlertTriangle} title="AV Notification Settings" color="amber">
            <div className="space-y-0">
              <BoolRow label="Behaviour Detected Alerts" value={av.notifications_malwareprotection_behavior_detected} />
              <BoolRow label="AV Disabled Alerts" value={av.notifications_malwareprotection_antivirus_disabled} />
              <BoolRow label="AV Enabled Alerts" value={av.notifications_malwareprotection_antivirus_enabled} />
              <BoolRow label="Engine Failure Alerts" value={av.notifications_malwareprotection_engine_failure} />
              <BoolRow label="Expiry Warning Alerts" value={av.notifications_malwareprotection_expiration_warning_state} />
              <BoolRow label="Platform Out of Date" value={av.notifications_malwareprotection_engine_update_platformoutofdate} />
              <BoolRow label="Config Changed Alerts" value={av.notifications_malwareprotection_config_changed} />
            </div>
          </Section>
        )}
      </div>
    </div>
  );
}
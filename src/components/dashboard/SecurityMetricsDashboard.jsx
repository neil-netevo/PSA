import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Shield, HardDrive, AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(2)} TB`;
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(2)} MB`;
  return `${bytes} B`;
}

export default function SecurityMetricsDashboard({ isCompactView }) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    base44.entities.AcronisClient.list().then(recs => {
      setRecords(recs);
      setLoading(false);
    });
  }, []);

  if (loading) return (
    <div className="bg-card border border-border rounded-xl p-4 flex items-center justify-center py-8">
      <Loader2 className="h-5 w-5 animate-spin text-blue-500" />
    </div>
  );

  const acronisRecords = records.filter(r => r.security_provider === "Acronis");
  const webrootRecords = records.filter(r => r.security_provider === "Webroot");

  const totalStorage = acronisRecords.reduce((s, r) => s + (r.backup_storage_bytes || 0), 0);
  const totalDevices = acronisRecords.reduce((s, r) => s + (r.devices_protected || 0), 0);
  const backupErrors = acronisRecords.filter(r => r.last_backup_status === "error").length;
  const backupWarnings = acronisRecords.filter(r => r.last_backup_status === "warning").length;
  const backupOk = acronisRecords.filter(r => r.last_backup_status === "ok").length;
  const cyberEnabled = acronisRecords.filter(r => r.cyber_protection_enabled).length;

  const statusItems = [
    { label: "Acronis Clients", value: acronisRecords.length, color: "blue" },
    { label: "Webroot Clients", value: webrootRecords.length, color: "green" },
    { label: "Devices Protected", value: totalDevices, color: "purple", icon: Shield },
    { label: "Backup Storage", value: formatBytes(totalStorage), color: "indigo", icon: HardDrive },
    { label: "Backups OK", value: backupOk, color: "green", icon: CheckCircle2 },
    { label: "Backup Warnings", value: backupWarnings, color: "amber", icon: AlertTriangle },
    { label: "Backup Errors", value: backupErrors, color: "red", icon: AlertTriangle },
    { label: "Cyber Protection", value: cyberEnabled, color: "blue", icon: Shield },
  ];

  // Clients with backup issues for the alert list
  const problemClients = acronisRecords.filter(r => r.last_backup_status === "error" || r.last_backup_status === "warning");

  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className={`${isCompactView ? 'text-sm' : 'text-base'} font-semibold text-foreground flex items-center gap-2`}>
          <Shield className={isCompactView ? 'h-3 w-3' : 'h-4 w-4'} /> Security & Backup Overview
        </h2>
        <Link to="/reports" className="text-xs text-blue-500 hover:underline">View Full Report →</Link>
      </div>

      <div className={`grid gap-3 mb-4 ${isCompactView ? 'grid-cols-4 lg:grid-cols-8' : 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-8'}`}>
        {statusItems.map(({ label, value, color }) => (
          <Link key={label} to="/reports"
            className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} bg-${color}-500/10 border border-${color}-500/20 hover:border-${color}-500 transition-colors text-center`}>
            <p className={`${isCompactView ? 'text-base' : 'text-xl'} font-bold text-${color}-500`}>{value}</p>
            <p className={`text-[10px] text-muted-foreground ${isCompactView ? 'mt-0' : 'mt-1'} leading-tight`}>{label}</p>
          </Link>
        ))}
      </div>

      {problemClients.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground mb-2">Backup Issues</p>
          {problemClients.slice(0, 4).map(r => (
            <div key={r.id}
              className={`flex items-center gap-3 p-2 rounded-lg bg-muted border-l-4 ${r.last_backup_status === "error" ? "border-red-500" : "border-amber-500"}`}>
              <div className={`w-2 h-2 rounded-full flex-shrink-0 ${r.last_backup_status === "error" ? "bg-red-500" : "bg-amber-500"}`} />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-foreground truncate">{r.acronis_tenant_name || r.client_id}</p>
                <p className="text-[10px] text-muted-foreground">{formatBytes(r.backup_storage_bytes)} · {r.devices_protected || 0} devices</p>
              </div>
              <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${r.last_backup_status === "error" ? "bg-red-500/20 text-red-600" : "bg-amber-500/20 text-amber-700"}`}>
                {r.last_backup_status}
              </span>
            </div>
          ))}
        </div>
      )}

      {problemClients.length === 0 && acronisRecords.length > 0 && (
        <div className="flex items-center gap-2 py-2 text-green-600">
          <CheckCircle2 className="h-4 w-4" />
          <p className="text-xs font-medium">All Acronis backups healthy</p>
        </div>
      )}

      {records.length === 0 && (
        <div className="flex flex-col items-center py-4 text-muted-foreground">
          <Shield className="h-6 w-6 mb-1 text-muted-foreground/50" />
          <p className="text-xs">No security providers configured yet</p>
        </div>
      )}
    </div>
  );
}
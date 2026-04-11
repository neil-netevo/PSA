import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { FileText, Shield, HardDrive, Clock, AlertTriangle, CheckCircle2, Wifi, ShieldCheck, Database, Wrench, Settings, Globe } from "lucide-react";
import { Link } from "react-router-dom";

const SERVICE_ICONS = [
  { key: "is_monitored",     label: "RMM Monitored",   icon: Wifi,        color: "text-blue-400",   link: "/rmm" },
  { key: "managed_security", label: "Managed Security",icon: ShieldCheck,  color: "text-red-400",    link: "/security" },
  { key: "managed_backup",   label: "Managed Backup",  icon: Database,     color: "text-green-400",  link: "/rmm" },
  { key: "auto_patching",    label: "Auto Patching",   icon: Wrench,       color: "text-orange-400", link: "/rmm" },
  { key: "managed_scripts",  label: "Managed Scripts", icon: Settings,     color: "text-purple-400", link: "/rmm" },
  { key: "managed_policies", label: "Managed Policies",icon: Globe,        color: "text-cyan-400",   link: "/rmm" },
];

function SLABar({ label, limitHours, spentMinutes, color }) {
  if (!limitHours) return null;
  const limitMins = limitHours * 60;
  const pct = Math.min(100, Math.round((spentMinutes / limitMins) * 100));
  const barColor = pct >= 100 ? "bg-red-500" : pct >= 75 ? "bg-orange-500" : "bg-green-500";
  const spentHrs = (spentMinutes / 60).toFixed(1);
  return (
    <div>
      <div className="flex justify-between text-xs text-slate-400 mb-1">
        <span>{label}</span>
        <span className={pct >= 100 ? "text-red-400" : "text-slate-300"}>{spentHrs}h / {limitHours}h ({pct}%)</span>
      </div>
      <div className="h-2 bg-slate-700 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function ClientContractPanel({ clientId, ticketPriority, timeSpentMinutes, onSLALoaded }) {
  const [contracts, setContracts] = useState([]);
  const [assets, setAssets] = useState([]);
  const [slaPolicy, setSlaPolicy] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!clientId) { setContracts([]); setAssets([]); setSlaPolicy(null); return; }
    setLoading(true);
    Promise.all([
      base44.entities.Contract.filter({ client_id: clientId }),
      base44.entities.Asset.filter({ client_id: clientId }),
    ]).then(async ([c, a]) => {
      const activeContracts = c.filter(x => x.status === "Active");
      setContracts(activeContracts);
      setAssets(a);

      // Load SLA policy from first active contract that has one
      const contractWithSLA = activeContracts.find(x => x.sla_policy_id);
      if (contractWithSLA) {
        const policies = await base44.entities.SLAPolicy.filter({ id: contractWithSLA.sla_policy_id });
        if (policies[0]) {
          setSlaPolicy(policies[0]);
          if (onSLALoaded) onSLALoaded(policies[0], contractWithSLA);
        }
      } else {
        setSlaPolicy(null);
        if (onSLALoaded) onSLALoaded(null, null);
      }
      setLoading(false);
    });
  }, [clientId]);

  if (!clientId || loading) return null;
  if (contracts.length === 0 && assets.length === 0) return null;

  const priorityKey = {
    Critical: "resolution_time_critical",
    High: "resolution_time_high",
    Medium: "resolution_time_medium",
    Low: "resolution_time_low",
  };
  const resolutionHours = slaPolicy ? slaPolicy[priorityKey[ticketPriority] || "resolution_time_medium"] : null;
  const responseKey = {
    Critical: "response_time_critical",
    High: "response_time_high",
    Medium: "response_time_medium",
    Low: "response_time_low",
  };
  const responseHours = slaPolicy ? slaPolicy[responseKey[ticketPriority] || "response_time_medium"] : null;

  return (
    <div className="md:col-span-2 rounded-lg border border-slate-700 bg-slate-800/50 p-3 space-y-3">

      {/* Contracts */}
      {contracts.length > 0 && (
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-2">
            <FileText className="h-3.5 w-3.5 text-blue-400" /> Active Contracts
          </div>
          <div className="space-y-1.5">
            {contracts.map(c => (
              <div key={c.id} className="flex items-center justify-between bg-slate-700/50 rounded px-2.5 py-1.5">
                <div>
                  <span className="text-xs font-medium text-white">{c.title}</span>
                  {c.billing_cycle && <span className="ml-2 text-xs text-slate-400">· {c.billing_cycle}</span>}
                </div>
                <div className="flex items-center gap-2">
                  {c.end_date && (
                    <span className={`text-xs ${new Date(c.end_date) < new Date() ? "text-red-400" : "text-slate-400"}`}>
                      Expires {new Date(c.end_date).toLocaleDateString("en-GB")}
                    </span>
                  )}
                  <span className="px-1.5 py-0.5 rounded text-xs bg-green-500/20 text-green-400">{c.status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SLA Info */}
      {slaPolicy && (
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-2">
            <Shield className="h-3.5 w-3.5 text-purple-400" /> SLA: {slaPolicy.name}
            {slaPolicy.business_hours_only && <span className="ml-1 text-xs text-slate-400">(Business Hours)</span>}
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs bg-slate-700/40 rounded px-2.5 py-2">
            <div>
              <span className="text-slate-400">Response ({ticketPriority}):</span>
              <span className="ml-1 text-white font-medium">{responseHours ? `${responseHours}h` : "—"}</span>
            </div>
            <div>
              <span className="text-slate-400">Resolution ({ticketPriority}):</span>
              <span className="ml-1 text-white font-medium">{resolutionHours ? `${resolutionHours}h` : "—"}</span>
            </div>
          </div>

          {/* SLA Time Progress Bars (shown when editing and time is logged) */}
          {timeSpentMinutes > 0 && (resolutionHours || responseHours) && (
            <div className="mt-2 space-y-2">
              <div className="flex items-center gap-1 text-xs text-slate-400 mb-1">
                <Clock className="h-3 w-3" /> Time Logged: {(timeSpentMinutes / 60).toFixed(1)}h
              </div>
              <SLABar label="Response SLA" limitHours={responseHours} spentMinutes={timeSpentMinutes} />
              <SLABar label="Resolution SLA" limitHours={resolutionHours} spentMinutes={timeSpentMinutes} />
            </div>
          )}

          {!slaPolicy && (
            <div className="flex items-center gap-1.5 text-xs text-yellow-400 mt-1">
              <AlertTriangle className="h-3 w-3" /> No SLA policy linked to this contract
            </div>
          )}
        </div>
      )}

      {/* Assets with managed service icons */}
      {assets.length > 0 && (
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-2">
            <HardDrive className="h-3.5 w-3.5 text-cyan-400" /> Devices ({assets.length})
          </div>
          <div className="space-y-1.5">
            {assets.map(a => (
              <div key={a.id} className={`flex items-center justify-between rounded px-2.5 py-1.5 border ${
                a.is_monitored ? "bg-blue-500/10 border-blue-500/20" : "bg-slate-700/40 border-slate-600"
              }`}>
                <div className="flex items-center gap-1.5 min-w-0">
                  {a.is_monitored && <CheckCircle2 className="h-3 w-3 text-green-400 flex-shrink-0" />}
                  <span className="text-xs text-white font-medium truncate">{a.name}</span>
                  <span className="text-xs text-slate-500">{a.asset_type}</span>
                </div>
                <div className="flex items-center gap-1 ml-2 flex-shrink-0">
                  {SERVICE_ICONS.filter(s => a[s.key]).map(s => (
                    <Link key={s.key} to={s.link} title={s.label}
                      className={`hover:scale-110 transition-transform ${s.color}`}>
                      <s.icon className="h-3.5 w-3.5" />
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
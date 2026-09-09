import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Search, ShieldAlert, Clock, AlertTriangle, CheckCircle2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { formatDate } from "@/lib/utils";

const SEVERITY_COLORS = {
  Critical: "bg-red-100 text-red-700 border-red-300",
  High: "bg-orange-100 text-orange-700 border-orange-300",
  Medium: "bg-yellow-100 text-yellow-700 border-yellow-300",
  Low: "bg-green-100 text-green-700 border-green-300",
};

export default function Incidents() {
  const navigate = useNavigate();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterSeverity, setFilterSeverity] = useState("All");
  const [filterNIS2, setFilterNIS2] = useState(false);

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      const data = await base44.entities.Ticket.filter({ ticket_type: "Incident" }, "-created_date", 500);
      setTickets(data);
    } catch (e) { console.error(e); }
    setLoading(false);
  };

  const filtered = tickets.filter(t => {
    const q = search.toLowerCase();
    const nis2 = t.custom_fields?.nis2 || {};
    const matchSearch = !q || t.title?.toLowerCase().includes(q) || t.ticket_number?.toLowerCase().includes(q) || t.description?.toLowerCase().includes(q);
    const matchSeverity = filterSeverity === "All" || t.priority === filterSeverity;
    const matchNIS2 = !filterNIS2 || nis2.nis2_reportable;
    return matchSearch && matchSeverity && matchNIS2;
  });

  const isOverdue = (dueAt, sentAt) => dueAt && !sentAt && new Date(dueAt) < new Date();

  const openIncidents = tickets.filter(t => !["Resolved", "Closed"].includes(t.status));
  const nis2Reportable = tickets.filter(t => t.custom_fields?.nis2?.nis2_reportable);
  const overdueReports = tickets.filter(t => {
    const n = t.custom_fields?.nis2 || {};
    return n.nis2_reportable && (
      isOverdue(n.early_warning_due_at, n.early_warning_sent_at) ||
      isOverdue(n.notification_due_at, n.notification_sent_at) ||
      isOverdue(n.final_report_due_at, n.final_report_sent_at)
    );
  });

  if (loading) return (
    <div className="flex items-center justify-center h-full">
      <div className="animate-spin h-8 w-8 border-b-2 border-primary rounded-full" />
    </div>
  );

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-primary" />
            Incidents
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">{filtered.length} record{filtered.length !== 1 ? "s" : ""}</p>
        </div>
        <Button className="bg-primary hover:bg-primary/90 gap-2" onClick={() => navigate("/tickets/new?ticket_type=Incident")}>
          <Plus className="h-4 w-4" /> New Incident
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-5">
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle className="h-4 w-4 text-orange-500" />
            <span className="text-xs text-muted-foreground font-medium">Open Incidents</span>
          </div>
          <p className="text-2xl font-bold text-foreground">{openIncidents.length}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <ShieldAlert className="h-4 w-4 text-blue-500" />
            <span className="text-xs text-muted-foreground font-medium">NIS2 Reportable</span>
          </div>
          <p className="text-2xl font-bold text-foreground">{nis2Reportable.length}</p>
        </div>
        <div className={`bg-card border rounded-xl p-4 ${overdueReports.length > 0 ? "border-red-300" : "border-border"}`}>
          <div className="flex items-center gap-2 mb-1">
            <Clock className={`h-4 w-4 ${overdueReports.length > 0 ? "text-red-500" : "text-muted-foreground"}`} />
            <span className="text-xs text-muted-foreground font-medium">Overdue Reports</span>
          </div>
          <p className={`text-2xl font-bold ${overdueReports.length > 0 ? "text-red-600" : "text-foreground"}`}>{overdueReports.length}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-5">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search incidents..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="flex gap-1 flex-wrap">
          {["All", "Critical", "High", "Normal", "Low"].map(s => (
            <button key={s} onClick={() => setFilterSeverity(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filterSeverity === s ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
              {s}
            </button>
          ))}
        </div>
        <button onClick={() => setFilterNIS2(!filterNIS2)}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${filterNIS2 ? "bg-blue-600 text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
          <ShieldAlert className="h-3.5 w-3.5" /> NIS2 Only
        </button>
      </div>

      {/* Incident list */}
      <div className="space-y-3">
        {filtered.length === 0 && (
          <div className="text-center py-16 text-muted-foreground">
            <ShieldAlert className="h-10 w-10 mx-auto mb-3 opacity-40" />
            <p className="text-lg font-medium">No incidents found</p>
            <p className="text-sm mt-1">Create an Incident ticket to start tracking NIS2 reporting deadlines</p>
          </div>
        )}
        {filtered.map(t => {
          const n = t.custom_fields?.nis2 || {};
          const ewOverdue = isOverdue(n.early_warning_due_at, n.early_warning_sent_at);
          const notOverdue = isOverdue(n.notification_due_at, n.notification_sent_at);
          const frOverdue = isOverdue(n.final_report_due_at, n.final_report_sent_at);
          const hasOverdue = n.nis2_reportable && (ewOverdue || notOverdue || frOverdue);

          return (
            <div key={t.id} className="bg-card border border-border rounded-xl p-4 cursor-pointer hover:border-primary/40 transition-colors" onClick={() => navigate(`/tickets/${t.id}`)}>
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-mono text-xs text-muted-foreground">#{t.ticket_number || t.id.slice(0, 6)}</span>
                    <span className="font-semibold text-foreground">{t.title}</span>
                    {t.priority && (
                      <span className={`text-xs px-2 py-0.5 rounded-full border ${SEVERITY_COLORS[t.priority] || SEVERITY_COLORS.Low}`}>{t.priority}</span>
                    )}
                    {t.status && <StatusBadge status={t.status} />}
                    {n.category && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{n.category}</span>
                    )}
                    {n.nis2_reportable && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 border border-blue-300 flex items-center gap-1">
                        <ShieldAlert className="h-3 w-3" /> NIS2
                      </span>
                    )}
                    {hasOverdue && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-300 flex items-center gap-1 animate-pulse">
                        <Clock className="h-3 w-3" /> Overdue
                      </span>
                    )}
                  </div>
                  {t.description && (
                    <p className="text-sm text-muted-foreground line-clamp-2 mb-2">{t.description}</p>
                  )}
                  <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
                    {n.detected_at && (
                      <span>Detected: {new Date(n.detected_at).toLocaleString('en-GB')}</span>
                    )}
                    {t.assigned_to && (
                      <span>Assigned: {t.assigned_to}</span>
                    )}
                    <span>Created: {formatDate(t.created_date)}</span>
                    {n.nis2_reportable && (
                      <div className="flex items-center gap-3">
                        <span className={ewOverdue ? "text-red-600 font-medium" : n.early_warning_sent_at ? "text-green-600" : ""}>
                          EW: {n.early_warning_sent_at ? "✓" : ewOverdue ? "OVERDUE" : "pending"}
                        </span>
                        <span className={notOverdue ? "text-red-600 font-medium" : n.notification_sent_at ? "text-green-600" : ""}>
                          Notif: {n.notification_sent_at ? "✓" : notOverdue ? "OVERDUE" : "pending"}
                        </span>
                        <span className={frOverdue ? "text-red-600 font-medium" : n.final_report_sent_at ? "text-green-600" : ""}>
                          Final: {n.final_report_sent_at ? "✓" : frOverdue ? "OVERDUE" : "pending"}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
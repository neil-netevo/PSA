import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Search, Pencil, Trash2, AlertTriangle, Clock, ShieldAlert, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import IncidentFormModal from "@/components/incidents/IncidentFormModal";

const SEVERITY_COLORS = {
  Critical: "bg-red-100 text-red-700 border-red-300",
  High: "bg-orange-100 text-orange-700 border-orange-300",
  Medium: "bg-yellow-100 text-yellow-700 border-yellow-300",
  Low: "bg-green-100 text-green-700 border-green-300",
};

const STATUS_COLORS = {
  Open: "bg-red-100 text-red-700",
  Investigating: "bg-blue-100 text-blue-700",
  Contained: "bg-yellow-100 text-yellow-700",
  Resolved: "bg-green-100 text-green-700",
  Closed: "bg-muted text-muted-foreground",
};

export default function Incidents() {
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterSeverity, setFilterSeverity] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterNIS2, setFilterNIS2] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    load();
    base44.auth.me().then(setCurrentUser).catch(() => {});
  }, []);

  const load = async () => {
    setLoading(true);
    const data = await base44.entities.Incident.list("-detected_at", 500);
    setIncidents(data);
    setLoading(false);
  };

  const deleteIncident = async (id) => {
    if (!confirm("Delete this incident record?")) return;
    await base44.entities.Incident.delete(id);
    setIncidents(prev => prev.filter(i => i.id !== id));
  };

  const filtered = incidents.filter(i => {
    const q = search.toLowerCase();
    const matchSearch = !q || i.title?.toLowerCase().includes(q) || i.incident_number?.toLowerCase().includes(q) || i.description?.toLowerCase().includes(q);
    const matchSeverity = filterSeverity === "All" || i.severity === filterSeverity;
    const matchStatus = filterStatus === "All" || i.status === filterStatus;
    const matchNIS2 = !filterNIS2 || i.nis2_reportable;
    return matchSearch && matchSeverity && matchStatus && matchNIS2;
  });

  const isOverdue = (dueAt, sentAt) => dueAt && !sentAt && new Date(dueAt) < new Date();

  const openIncidents = incidents.filter(i => i.status !== "Closed" && i.status !== "Resolved");
  const nis2Reportable = incidents.filter(i => i.nis2_reportable);
  const overdueReports = incidents.filter(i =>
    i.nis2_reportable && (
      isOverdue(i.early_warning_due_at, i.early_warning_sent_at) ||
      isOverdue(i.notification_due_at, i.notification_sent_at) ||
      isOverdue(i.final_report_due_at, i.final_report_sent_at)
    )
  );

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
        <Button className="bg-primary hover:bg-primary/90 gap-2" onClick={() => { setEditing(null); setShowModal(true); }}>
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
          {["All", "Critical", "High", "Medium", "Low"].map(s => (
            <button key={s} onClick={() => setFilterSeverity(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filterSeverity === s ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
              {s}
            </button>
          ))}
        </div>
        <div className="flex gap-1 flex-wrap">
          {["All", "Open", "Investigating", "Contained", "Resolved", "Closed"].map(s => (
            <button key={s} onClick={() => setFilterStatus(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filterStatus === s ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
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
            <p className="text-sm mt-1">Record a security incident to start tracking NIS2 reporting deadlines</p>
          </div>
        )}
        {filtered.map(inc => {
          const ewOverdue = isOverdue(inc.early_warning_due_at, inc.early_warning_sent_at);
          const notOverdue = isOverdue(inc.notification_due_at, inc.notification_sent_at);
          const frOverdue = isOverdue(inc.final_report_due_at, inc.final_report_sent_at);
          const hasOverdue = ewOverdue || notOverdue || frOverdue;

          return (
            <div key={inc.id} className="bg-card border border-border rounded-xl p-4">
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-semibold text-foreground">{inc.title}</span>
                    {inc.severity && (
                      <span className={`text-xs px-2 py-0.5 rounded-full border ${SEVERITY_COLORS[inc.severity]}`}>{inc.severity}</span>
                    )}
                    {inc.status && (
                      <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLORS[inc.status]}`}>{inc.status}</span>
                    )}
                    {inc.category && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{inc.category}</span>
                    )}
                    {inc.nis2_reportable && (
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
                  {inc.description && (
                    <p className="text-sm text-muted-foreground line-clamp-2 mb-2">{inc.description}</p>
                  )}
                  <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
                    {inc.detected_at && (
                      <span>Detected: {new Date(inc.detected_at).toLocaleString('en-GB')}</span>
                    )}
                    {inc.assigned_to && (
                      <span>Assigned: {inc.assigned_to}</span>
                    )}
                    {inc.nis2_reportable && (
                      <div className="flex items-center gap-3">
                        <span className={ewOverdue ? "text-red-600 font-medium" : inc.early_warning_sent_at ? "text-green-600" : ""}>
                          EW: {inc.early_warning_sent_at ? "✓" : ewOverdue ? "OVERDUE" : "pending"}
                        </span>
                        <span className={notOverdue ? "text-red-600 font-medium" : inc.notification_sent_at ? "text-green-600" : ""}>
                          Notif: {inc.notification_sent_at ? "✓" : notOverdue ? "OVERDUE" : "pending"}
                        </span>
                        <span className={frOverdue ? "text-red-600 font-medium" : inc.final_report_sent_at ? "text-green-600" : ""}>
                          Final: {inc.final_report_sent_at ? "✓" : frOverdue ? "OVERDUE" : "pending"}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-primary"
                    onClick={() => { setEditing(inc); setShowModal(true); }}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-red-500"
                    onClick={() => deleteIncident(inc.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {showModal && (
        <IncidentFormModal
          incident={editing}
          currentUser={currentUser}
          onClose={() => setShowModal(false)}
          onSave={() => { setShowModal(false); load(); }}
        />
      )}
    </div>
  );
}
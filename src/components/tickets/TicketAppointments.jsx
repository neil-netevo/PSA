import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Calendar, Plus, Clock, MapPin, User, Pencil, Trash2, Loader2 } from "lucide-react";
import AppointmentModal from "@/components/appointments/AppointmentModal";

// Lists read top to bottom from the earliest appointment.
const byEarliest = (list) => [...(list || [])].sort((a, b) => new Date(a.start_time || 0) - new Date(b.start_time || 0));

const TYPE_COLORS = {
  "Residential Site": "bg-green-100 text-green-800 border-green-300 dark:bg-green-900/30 dark:text-green-300 dark:border-green-700",
  "Business Site": "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-700",
  "Private": "bg-slate-200 text-slate-800 border-slate-400 dark:bg-slate-700 dark:text-slate-100 dark:border-slate-500",
  "Shop": "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-900/30 dark:text-orange-300 dark:border-orange-700",
  "Remote": "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-900/30 dark:text-purple-300 dark:border-purple-700",
};

const STATUS_COLORS = {
  Scheduled: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  Confirmed: "bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300",
  "In Progress": "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  Completed: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
  Cancelled: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
};

const fmtDate = (iso) => {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

export default function TicketAppointments({ ticket, client }) {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editAppt, setEditAppt] = useState(null);

  const load = () => {
    if (!ticket?.client_id) { setLoading(false); return; }
    setLoading(true);
    // Load ALL appointments for the client — same pool as the client detail page,
    // so appointments added on either side appear in both places.
    base44.entities.Appointment.filter({ client_id: ticket.client_id }, "-start_time", 200)
      .then(r => setAppointments(byEarliest(r)))
      .catch(() => setAppointments([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [ticket?.client_id]);

  const handleNew = () => {
    setEditAppt({
      title: ticket.title ? `${ticket.title}` : "",
      appointment_type: "Business Site",
      client_id: ticket.client_id || "",
      ticket_id: ticket.id,
      assigned_to: ticket.assigned_to || "",
      status: "Scheduled",
    });
    setShowModal(true);
  };

  const handleEdit = (appt) => {
    setEditAppt(appt);
    setShowModal(true);
  };

  // Double-click: another ticket's appointment opens that ticket; one with no ticket opens the
  // client; this ticket's own appointments open for editing.
  const navigate = useNavigate();
  const openTarget = (appt) => {
    if (appt.ticket_id && appt.ticket_id !== ticket?.id) navigate(`/tickets/${appt.ticket_id}`);
    else if (!appt.ticket_id && appt.client_id) navigate(`/clients/${appt.client_id}`);
    else handleEdit(appt);
  };
  const openHint = (appt) => appt.ticket_id && appt.ticket_id !== ticket?.id ? "Double-click to open its ticket"
    : !appt.ticket_id && appt.client_id ? "Double-click to open the client" : "Double-click to edit";

  const handleDelete = async (appt) => {
    if (!confirm(`Delete appointment "${appt.title}"?`)) return;
    await base44.entities.Appointment.delete(appt.id);
    load();
  };

  const handleSave = () => {
    setShowModal(false);
    setEditAppt(null);
    load();
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading appointments...
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          {appointments.length === 0
            ? "No appointments scheduled for this ticket."
            : `${appointments.length} appointment${appointments.length !== 1 ? "s" : ""} linked to this ticket.`}
        </p>
        <Button size="sm" variant="outline" onClick={handleNew} className="gap-1.5 h-7 text-xs">
          <Plus className="h-3.5 w-3.5" /> Add Appointment
        </Button>
      </div>

      {appointments.length === 0 ? (
        <div className="text-center py-6 border border-dashed border-border rounded-lg">
          <Calendar className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">No appointments yet.</p>
          <p className="text-xs text-muted-foreground/70 mt-1">Click "Add Appointment" to schedule a visit or remote session.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {appointments.map(appt => {
            const isPast = appt.end_time && new Date(appt.end_time) < new Date();
            const isCancelled = appt.status === "Cancelled";
            return (
              <div
                key={appt.id}
                onDoubleClick={() => openTarget(appt)}
                title={openHint(appt)}
                className={`rounded-lg border p-3 transition-colors cursor-pointer select-none ${
                  isCancelled
                    ? "border-red-200 bg-red-50/50 dark:bg-red-900/10 dark:border-red-800/40 opacity-75"
                    : isPast && appt.status !== "Completed"
                    ? "border-amber-200 bg-amber-50/50 dark:bg-amber-900/10 dark:border-amber-800/40"
                    : "border-border bg-card hover:bg-muted/30"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="text-sm font-semibold text-foreground truncate">{appt.title}</span>
                      {appt.appointment_type && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full border font-medium ${TYPE_COLORS[appt.appointment_type] || "bg-muted text-muted-foreground border-border"}`}>
                          {appt.appointment_type}
                        </span>
                      )}
                      {appt.status && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${STATUS_COLORS[appt.status] || "bg-muted text-muted-foreground"}`}>
                          {appt.status}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {fmtDate(appt.start_time)} — {appt.end_time ? new Date(appt.end_time).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : ""}
                      </span>
                      {appt.assigned_to && (
                        <span className="flex items-center gap-1">
                          <User className="h-3 w-3" /> {appt.assigned_to}
                        </span>
                      )}
                      {appt.address && (
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3 w-3" /> {appt.address}
                        </span>
                      )}
                    </div>
                    {appt.description && (
                      <p className="text-xs text-muted-foreground mt-1.5 whitespace-pre-wrap">{appt.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => handleEdit(appt)}
                      className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                      title="Edit appointment"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(appt)}
                      className="p-1.5 rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                      title="Delete appointment"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <AppointmentModal
          appointment={editAppt}
          defaultStart={editAppt?.start_time || new Date().toISOString()}
          onClose={() => { setShowModal(false); setEditAppt(null); }}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
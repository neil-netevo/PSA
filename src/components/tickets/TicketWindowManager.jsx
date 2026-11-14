import { useState, useEffect } from "react";
import { ticketWindowStore } from "@/lib/ticketWindowStore";
import { X, Ticket, CalendarDays, Clock, MapPin } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Link, useNavigate } from "react-router-dom";

const TYPE_DOT = { Residential: "bg-green-500", Business: "bg-primary", Remote: "bg-purple-500", Private: "bg-slate-500", Shop: "bg-orange-500" };
const TASKBAR_MAX = 8;

function AppointmentBadge() {
  const [todayAppts, setTodayAppts] = useState([]);
  const [showPopup, setShowPopup] = useState(false);

  useEffect(() => {
    const load = () => {
      const today = new Date();
      base44.entities.Appointment.filter({ status: { $nin: ["Cancelled", "Completed"] } })
        .then(appts => {
          const todays = appts.filter(a => {
            if (!a.start_time) return false;
            const d = new Date(a.start_time);
            return d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
          }).sort((a, b) => new Date(a.start_time) - new Date(b.start_time));
          setTodayAppts(todays);
        }).catch(() => {});
    };
    load();
    const interval = setInterval(load, 60000);
    return () => clearInterval(interval);
  }, []);

  if (todayAppts.length === 0) return null;

  const now = new Date();
  const upcoming = todayAppts.some(a => {
    const start = new Date(a.start_time);
    const diff = (start - now) / 60000;
    return diff > 0 && diff <= 30;
  });

  return (
    <div className="relative flex-shrink-0">
      <button
        onClick={() => setShowPopup(p => !p)}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
          upcoming
            ? "bg-orange-100 border-orange-400 text-orange-700 dark:bg-orange-900/30 dark:border-orange-500 dark:text-orange-300 animate-pulse"
            : "bg-primary/10 border-primary/30 text-primary dark:bg-primary/20 dark:border-primary/50"
        }`}
      >
        <CalendarDays className="h-3.5 w-3.5" />
        <span>{todayAppts.length} today</span>
        {upcoming && <Clock className="h-3 w-3" />}
      </button>

      {showPopup && (
        <div className="absolute bottom-full mb-2 left-0 w-72 bg-card border border-border rounded-xl shadow-2xl z-[300] overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-muted/50">
            <span className="text-xs font-semibold text-foreground">Today's Appointments</span>
            <Link to="/calendar" onClick={() => setShowPopup(false)} className="text-xs text-primary hover:underline">View all</Link>
          </div>
          <div className="max-h-64 overflow-y-auto">
            {todayAppts.map(a => {
              const start = new Date(a.start_time);
              const minsUntil = (start - now) / 60000;
              const isImminent = minsUntil > 0 && minsUntil <= 30;
              const isPast = minsUntil < 0;
              return (
                <Link key={a.id} to="/calendar" onClick={() => setShowPopup(false)}
                  className={`flex items-start gap-2.5 px-3 py-2.5 hover:bg-muted transition-colors border-b border-border last:border-0 ${isImminent ? "bg-orange-50 dark:bg-orange-900/20" : ""}`}>
                  <div className={`h-2 w-2 rounded-full mt-1.5 flex-shrink-0 ${TYPE_DOT[String(a.appointment_type || "").split(" ")[0]] || "bg-slate-400"} ${isPast ? "opacity-40" : ""}`} />
                  <div className="flex-1 min-w-0">
                    <p className={`text-xs font-medium text-foreground truncate ${isPast ? "opacity-50 line-through" : ""}`}>{a.title}</p>
                    <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                      <Clock className="h-2.5 w-2.5" />
                      {start.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                      {a.appointment_type && <span className="ml-1">· {a.appointment_type}</span>}
                      {isImminent && <span className="text-orange-600 font-semibold ml-1">Soon!</span>}
                    </p>
                    {a.address && <p className="text-[10px] text-muted-foreground truncate flex items-center gap-0.5"><MapPin className="h-2.5 w-2.5 flex-shrink-0" />{a.address}</p>}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function TaskbarItem({ win, clients, onRestore, onClose }) {
  const clientName = win.ticket?.client_id
    ? clients.find(c => c.id === win.ticket.client_id)?.company_name || ""
    : "";
  const label = win.ticket
    ? [
        win.ticket.ticket_number ? `#${win.ticket.ticket_number}` : null,
        clientName || win.ticket.title || "Ticket",
      ].filter(Boolean).join(" — ")
    : "New Ticket";

  return (
    <div
      className={`flex items-center gap-1.5 max-w-[200px] px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors select-none
        ${win.minimised
          ? "bg-card border-border text-foreground hover:bg-muted"
          : "bg-primary/15 border-primary/40 text-primary hover:bg-primary/25"
        }`}
      onClick={onRestore}
    >
      <Ticket className="h-3 w-3 flex-shrink-0" />
      <span className="truncate">{label}</span>
      <button
        onClick={e => { e.stopPropagation(); onClose(); }}
        className="ml-1 text-muted-foreground hover:text-red-500 flex-shrink-0"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

export default function TicketWindowManager({ clients }) {
  const [windows, setWindows] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    return ticketWindowStore.subscribe(setWindows);
  }, []);

  const visibleItems = showAll ? windows : windows.slice(0, TASKBAR_MAX);
  const hiddenCount = windows.length - TASKBAR_MAX;

  const handleRestore = (win) => {
    ticketWindowStore.restore(win.id);
    if (win.ticket?.id) {
      navigate(`/tickets/${win.ticket.id}`);
    }
  };

  if (windows.length === 0) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[200] flex items-center gap-2 px-4 py-2 bg-card/95 backdrop-blur border-t border-border shadow-lg flex-wrap">
      <span className="text-xs text-muted-foreground font-medium mr-1 flex-shrink-0">Open:</span>
      {visibleItems.map(win => (
        <TaskbarItem key={win.id} win={win} clients={clients}
          onRestore={() => handleRestore(win)}
          onClose={() => ticketWindowStore.close(win.id)} />
      ))}
      {!showAll && hiddenCount > 0 && (
        <button onClick={() => setShowAll(true)}
          className="px-2.5 py-1.5 rounded-lg border border-border bg-muted text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors flex-shrink-0">
          +{hiddenCount} more
        </button>
      )}
      {showAll && windows.length > TASKBAR_MAX && (
        <button onClick={() => setShowAll(false)}
          className="px-2.5 py-1.5 rounded-lg border border-border bg-muted text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors flex-shrink-0">
          Show less
        </button>
      )}
      <AppointmentBadge />
    </div>
  );
}
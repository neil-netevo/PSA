import { useMobileFold, FoldBar } from "@/components/layout/MobileFold";
import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, Plus, Calendar as CalendarIcon, Clock, MapPin, User, Home, Building2, Monitor, Trash2, Pencil, MessageSquare, Mail, Send, Loader2, Ticket, Eye, Lock, Car, AlertTriangle, RefreshCw } from "lucide-react";
import AppointmentModal from "@/components/appointments/AppointmentModal";

const TYPE_STYLES = {
  Residential: { bg: "bg-green-100 dark:bg-green-900/40", border: "border-green-400", text: "text-green-800 dark:text-green-200", dot: "bg-green-500", icon: Home },
  Business:    { bg: "bg-blue-100 dark:bg-blue-900/40",  border: "border-blue-400",  text: "text-blue-800 dark:text-blue-200",  dot: "bg-blue-500",  icon: Building2 },
  Remote:      { bg: "bg-purple-100 dark:bg-purple-900/40", border: "border-purple-400", text: "text-purple-800 dark:text-purple-200", dot: "bg-purple-500", icon: Monitor },
  Private:     { bg: "bg-slate-200 dark:bg-slate-700/60", border: "border-slate-500", text: "text-slate-700 dark:text-slate-200", dot: "bg-slate-500", icon: Lock },
  Shop:        { bg: "bg-orange-100 dark:bg-orange-900/40", border: "border-orange-400", text: "text-orange-800 dark:text-orange-200", dot: "bg-orange-500", icon: Building2 },
};
// "Residential Site" → "Residential", "Business Site" → "Business", others as they are.
const typeKey = (t) => String(t || "Business").split(" ")[0];
const styleFor = (t) => TYPE_STYLES[typeKey(t)] || TYPE_STYLES.Business;

const STATUS_DOT = {
  Scheduled: "bg-slate-400",
  Confirmed: "bg-green-500",
  "In Progress": "bg-orange-500",
  Completed: "bg-slate-300",
  Cancelled: "bg-red-400",
};

function getDaysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}
function getFirstDayOfMonth(year, month) {
  return new Date(year, month, 1).getDay(); // 0=Sun
}

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

function formatTime(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

// When to set off for an on-site appointment (live traffic if checked today, else the plan).
const leaveOf = (a) => (a.leave_by_live || a.leave_by) && !["Cancelled", "Completed"].includes(a.status) ? (a.leave_by_live || a.leave_by) : null;
const driveOf = (a) => a.travel_live_minutes ?? a.travel_minutes;

function isSameDay(a, b) {
  const da = new Date(a), db = new Date(b);
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
}

export default function Calendar() {
  const fold = useMobileFold("calendar");
  const navigate = useNavigate();
  const today = new Date();
  const [viewMode, setViewMode] = useState("month"); // month | week | day
  const [current, setCurrent] = useState({ year: today.getFullYear(), month: today.getMonth(), day: today.getDate() });
  const [appointments, setAppointments] = useState([]);
  const [clients, setClients] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [editAppt, setEditAppt] = useState(null);
  const [defaultStart, setDefaultStart] = useState(null);
  const [selectedAppt, setSelectedAppt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState("All");
  const [dragAppt, setDragAppt] = useState(null);
  const [dragOverDay, setDragOverDay] = useState(null);
  const [dragSlot, setDragSlot] = useState(null); // week/day: { key, mins } under the pointer
  const [notifyModal, setNotifyModal] = useState(null); // { appt }
  const [notifyChannel, setNotifyChannel] = useState("both");
  const [notifySending, setNotifySending] = useState(false);
  const [showInternalCalendar, setShowInternalCalendar] = useState(false);
  const [internalEvents, setInternalEvents] = useState([]);

  const load = () => {
    setLoading(true);
    Promise.all([
      base44.entities.Appointment.list("-start_time", 500),
      base44.entities.Client.list(),
    ]).then(([appts, cls]) => {
      setAppointments(appts);
      setClients(cls);
      setLoading(false);
    });
  };

  const loadInternalEvents = () => {
    base44.entities.Holiday.list().then(events => {
      setInternalEvents(events);
    }).catch(() => {});
  };

  useEffect(() => { 
    load(); 
    loadInternalEvents();
  }, []);

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "";

  const filtered = useMemo(() =>
    // Earliest first, so a day reads top to bottom from the morning.
    appointments.filter(a => filterType === "All" || typeKey(a.appointment_type) === filterType)
      .sort((x, y) => new Date(x.start_time || 0) - new Date(y.start_time || 0)),
    [appointments, filterType]);

  // --- Month view helpers ---
  const daysInMonth = getDaysInMonth(current.year, current.month);
  const firstDay = getFirstDayOfMonth(current.year, current.month); // 0=Sun

  const apptsByDay = useMemo(() => {
    const map = {};
    for (const a of filtered) {
      if (!a.start_time) continue;
      const start = new Date(a.start_time);
      const end = a.end_time ? new Date(a.end_time) : start;
      // Normalize to midnight for day-by-day iteration
      const startMid = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      const endMid = new Date(end.getFullYear(), end.getMonth(), end.getDate());
      for (let d = new Date(startMid); d <= endMid; d.setDate(d.getDate() + 1)) {
        if (d.getFullYear() === current.year && d.getMonth() === current.month) {
          const key = d.getDate();
          if (!map[key]) map[key] = [];
          map[key].push(a);
        }
      }
    }
    return map;
  }, [filtered, current.year, current.month]);

  const internalEventsByDay = useMemo(() => {
    const map = {};
    for (const e of internalEvents) {
      if (!e.date) continue;
      const startDate = new Date(e.date);
      const endDate = e.end_date ? new Date(e.end_date) : startDate;
      
      // Check if event overlaps with current month
      if (startDate.getFullYear() === current.year && startDate.getMonth() === current.month) {
        const startKey = startDate.getDate();
        const endKey = endDate.getDate();
        for (let day = startKey; day <= endKey; day++) {
          if (!map[day]) map[day] = [];
          map[day].push(e);
        }
      }
      // Handle multi-month events (simplified - just check start month)
    }
    return map;
  }, [internalEvents, current.year, current.month]);

  const INTERNAL_EVENT_STYLES = {
    "Bank Holiday": { bg: "bg-blue-500/20", border: "border-blue-500", text: "text-blue-700 dark:text-blue-300", dot: "bg-blue-500" },
    "Office Closure": { bg: "bg-purple-500/20", border: "border-purple-500", text: "text-purple-700 dark:text-purple-300", dot: "bg-purple-500" },
    "Shop Closure": { bg: "bg-orange-500/20", border: "border-orange-500", text: "text-orange-700 dark:text-orange-300", dot: "bg-orange-500" },
    "Internal Holiday": { bg: "bg-green-500/20", border: "border-green-500", text: "text-green-700 dark:text-green-300", dot: "bg-green-500" },
    "Training Day": { bg: "bg-yellow-500/20", border: "border-yellow-500", text: "text-yellow-700 dark:text-yellow-300", dot: "bg-yellow-500" },
    "Company Event": { bg: "bg-pink-500/20", border: "border-pink-500", text: "text-pink-700 dark:text-pink-300", dot: "bg-pink-500" },
    "Staff Holiday": { bg: "bg-teal-500/20", border: "border-teal-500", text: "text-teal-700 dark:text-teal-300", dot: "bg-teal-500" },
    "Other": { bg: "bg-slate-500/20", border: "border-slate-500", text: "text-slate-700 dark:text-slate-300", dot: "bg-slate-500" },
  };

  const prevMonth = () => setCurrent(c => {
    if (c.month === 0) return { ...c, year: c.year - 1, month: 11 };
    return { ...c, month: c.month - 1 };
  });
  const nextMonth = () => setCurrent(c => {
    if (c.month === 11) return { ...c, year: c.year + 1, month: 0 };
    return { ...c, month: c.month + 1 };
  });
  const prevWeek = () => setCurrent(c => { const d = new Date(c.year, c.month, c.day - 7); return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate() }; });
  const nextWeek = () => setCurrent(c => { const d = new Date(c.year, c.month, c.day + 7); return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate() }; });
  const prevDay  = () => setCurrent(c => { const d = new Date(c.year, c.month, c.day - 1); return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate() }; });
  const nextDay  = () => setCurrent(c => { const d = new Date(c.year, c.month, c.day + 1); return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate() }; });

  const goToday = () => setCurrent({ year: today.getFullYear(), month: today.getMonth(), day: today.getDate() });

  const handleDragStart = (appt, e) => {
    e.stopPropagation();
    setDragAppt(appt);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (day, e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverDay(day);
  };

  const handleDrop = async (day, e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverDay(null);
    if (!dragAppt) return;
    const oldStart = new Date(dragAppt.start_time);
    const oldEnd = new Date(dragAppt.end_time);
    const durationMs = oldEnd - oldStart;
    const newStart = new Date(current.year, current.month, day, oldStart.getHours(), oldStart.getMinutes());
    const newEnd = new Date(newStart.getTime() + durationMs);
    // No-op if same day
    if (newStart.getDate() === oldStart.getDate() && newStart.getMonth() === oldStart.getMonth() && newStart.getFullYear() === oldStart.getFullYear()) {
      setDragAppt(null);
      return;
    }
    await moveAppt(dragAppt, newStart);
  };

  // Save a dragged appointment at its new start (same length), then offer to tell the client.
  const moveAppt = async (appt, newStart) => {
    setDragAppt(null);
    setDragSlot(null);
    const oldStart = new Date(appt.start_time);
    const durationMs = new Date(appt.end_time) - oldStart;
    if (newStart.getTime() === oldStart.getTime()) return;
    const updated = { ...appt, start_time: newStart.toISOString(), end_time: new Date(newStart.getTime() + durationMs).toISOString() };
    setAppointments(prev => prev.map(a => a.id === appt.id ? { ...a, start_time: updated.start_time, end_time: updated.end_time } : a));
    await base44.entities.Appointment.update(appt.id, {
      start_time: updated.start_time, end_time: updated.end_time,
      reminder_sent: false, client_morning_note_sent: false, client_soon_reminder_sent: false,
    });
    // Re-work the drive for the new time so "leave by" stays right.
    if (String(appt.address || "").trim() && appt.appointment_type !== "Remote") {
      base44.functions.invoke("appointmentTravel", { op: "check", appointment_id: appt.id, live: false })
        .then(() => load()).catch(() => {});
    }
    if (updated.client_id && updated.status !== "Cancelled") setNotifyModal({ appt: updated });
    setNotifyChannel("both");
  };

  // Week/day views: work out the drop time from where the pointer is.
  const slotDragOver = (key, mins, e) => {
    if (!dragAppt) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragSlot?.key !== key || dragSlot?.mins !== mins) setDragSlot({ key, mins });
  };
  const slotDrop = (date, mins, e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragAppt) return;
    const d = new Date(date); d.setHours(0, 0, 0, 0); d.setMinutes(mins);
    moveAppt(dragAppt, d);
  };

  const handleDragEnd = () => {
    setDragAppt(null);
    setDragOverDay(null);
    setDragSlot(null);
  };

  const sendNotification = async () => {
    if (!notifyModal) return;
    setNotifySending(true);
    await base44.functions.invoke("sendAppointmentNotification", { appointment_id: notifyModal.appt.id, kind: "changed", channel: notifyChannel }).catch(() => {});
    setNotifySending(false);
    setNotifyModal(null);
  };

  const handleDayClick = (day) => {
    const d = new Date(current.year, current.month, day, 9, 0);
    setDefaultStart(d.toISOString());
    setEditAppt(null);
    setShowModal(true);
  };

  // Opened from a reminder or traffic notification: /calendar?appt=<id>
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("appt");
    if (!id || !appointments.length) return;
    const a = appointments.find(x => x.id === id);
    if (!a) return;
    const d = new Date(a.start_time);
    setCurrent({ year: d.getFullYear(), month: d.getMonth(), day: d.getDate() });
    setViewMode("day");
    setSelectedAppt(a);
    window.history.replaceState(null, "", "/calendar");
  }, [appointments]);

  const [checking, setChecking] = useState(false);
  const checkTraffic = async (appt) => {
    setChecking(true);
    try {
      const r = await base44.functions.invoke("appointmentTravel", { op: "check", appointment_id: appt.id });
      const fresh = (await base44.entities.Appointment.filter({ id: appt.id }))[0];
      if (fresh) { setSelectedAppt({ ...fresh, _checked: r.data?.text }); setAppointments(list => list.map(x => x.id === fresh.id ? fresh : x)); }
    } catch (e) {
      setSelectedAppt(a => ({ ...a, _checked: e?.response?.data?.error || e.message }));
    } finally { setChecking(false); }
  };

  const handleApptClick = (appt, e) => {
    e.stopPropagation();
    setSelectedAppt(appt);
  };

  // Double-click: open the linked ticket, else the client, else (private time) the appointment itself.
  const openApptTarget = (appt, e) => {
    e?.stopPropagation();
    setSelectedAppt(null);
    if (appt.ticket_id) navigate(`/tickets/${appt.ticket_id}`);
    else if (appt.client_id) navigate(`/clients/${appt.client_id}`);
    else { setEditAppt(appt); setShowModal(true); }
  };
  const openHint = (appt) => appt.ticket_id ? "Double-click to open the ticket" : appt.client_id ? "Double-click to open the client" : "Double-click to edit";

  const deleteAppt = async (id) => {
    if (!confirm("Delete this appointment?")) return;
    await base44.entities.Appointment.delete(id);
    setSelectedAppt(null);
    load();
  };

  // -- Week view: get 7 days starting from the Monday of current week --
  const getWeekDays = () => {
    const d = new Date(current.year, current.month, current.day);
    const dow = d.getDay(); // 0=Sun
    const monday = new Date(d);
    monday.setDate(d.getDate() - ((dow + 6) % 7)); // go to Monday
    return Array.from({ length: 7 }, (_, i) => {
      const day = new Date(monday);
      day.setDate(monday.getDate() + i);
      return day;
    });
  };

  const weekDays = getWeekDays();

  // Hour slot height in px
  const HOUR_H = 60;

  const getApptStyle = (appt) => {
    const start = new Date(appt.start_time);
    const end = new Date(appt.end_time);
    const startMins = start.getHours() * 60 + start.getMinutes();
    const durationMins = Math.max(30, (end - start) / 60000);
    return {
      top: `${(startMins / 60) * HOUR_H}px`,
      height: `${(durationMins / 60) * HOUR_H}px`,
    };
  };

  const AppointmentPill = ({ appt, compact = false, draggable = false, onDragStart, onDragEnd }) => {
    const s = styleFor(appt.appointment_type);
    const Icon = s.icon;
    const isSelected = selectedAppt?.id === appt.id;
    const isDragging = dragAppt?.id === appt.id;
    return (
      <div
        draggable={draggable}
        onDragStart={draggable && onDragStart ? e => onDragStart(appt, e) : undefined}
        onDragEnd={draggable && onDragEnd ? onDragEnd : undefined}
        onClick={e => handleApptClick(appt, e)}
        onDoubleClick={e => openApptTarget(appt, e)}
        className={`group relative min-w-0 max-w-full rounded border-l-2 px-1.5 py-0.5 ${draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} transition-shadow hover:z-30 hover:shadow-lg ${s.bg} ${s.border} ${isSelected ? "ring-2 ring-primary" : ""} ${isDragging ? "opacity-40" : ""}`}
      >
        <div className={`flex items-center gap-1 min-w-0 ${s.text}`}>
          <Icon className="h-2.5 w-2.5 flex-shrink-0" />
          {compact && <span className="text-[10px] font-semibold flex-shrink-0">{formatTime(appt.start_time)}</span>}
          <span className="text-xs font-medium min-w-0 flex-1 truncate group-hover:whitespace-normal group-hover:break-words group-hover:[overflow-wrap:anywhere]" title={`${appt.title}\n${openHint(appt)}`}>{appt.title}</span>
          {!compact && <span className="text-[10px] flex-shrink-0 ml-auto">{formatTime(appt.start_time)}</span>}
        </div>
        {!compact && leaveOf(appt) && (
          <p className={`text-[10px] truncate ${s.text} opacity-75 flex items-center gap-0.5`}>
            <Car className="h-2.5 w-2.5 flex-shrink-0" /> leave {formatTime(leaveOf(appt))}
            {appt.travel_conflict_minutes > 0 && <AlertTriangle className="h-2.5 w-2.5 text-red-600 ml-0.5" />}
          </p>
        )}
        {!compact && appt.assigned_to && (
          <p className={`text-[10px] truncate ${s.text} opacity-75`}>{appt.assigned_to}</p>
        )}
        {compact && appt.client_id && getClientName(appt.client_id) && (
          <p className={`text-[9px] truncate ${s.text} opacity-60`}>{getClientName(appt.client_id)}</p>
        )}
        {appt.status === "Cancelled" && <span className="text-[10px] line-through opacity-50">Cancelled</span>}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full overflow-hidden pb-[38px]">
      {/* Header */}
      <div className={`flex-shrink-0 px-4 space-y-2 ${fold.compact ? "pt-1 pb-1" : "pt-4 pb-2"}`}>
        {fold.compact && (
          <FoldBar fold={fold} active={[filterType !== "All", showInternalCalendar].filter(Boolean).length}
            onNew={() => { setEditAppt(null); setDefaultStart(null); setShowModal(true); }} newTitle="New Appointment">
            <button onClick={viewMode === "month" ? prevMonth : viewMode === "week" ? prevWeek : prevDay} className="h-8 w-8 flex items-center justify-center rounded hover:bg-muted flex-shrink-0"><ChevronLeft className="h-4 w-4" /></button>
            <span className="text-sm font-semibold text-foreground truncate text-center flex-1 min-w-0">
              {viewMode === "month" && `${MONTHS[current.month].slice(0, 3)} ${current.year}`}
              {viewMode === "week" && `${weekDays[0].getDate()} ${MONTHS[weekDays[0].getMonth()].slice(0, 3)} – ${weekDays[6].getDate()} ${MONTHS[weekDays[6].getMonth()].slice(0, 3)}`}
              {viewMode === "day" && `${DAYS[new Date(current.year, current.month, current.day).getDay()]} ${current.day} ${MONTHS[current.month].slice(0, 3)}`}
            </span>
            <button onClick={viewMode === "month" ? nextMonth : viewMode === "week" ? nextWeek : nextDay} className="h-8 w-8 flex items-center justify-center rounded hover:bg-muted flex-shrink-0"><ChevronRight className="h-4 w-4" /></button>
            <button onClick={goToday} className="text-xs px-2 h-8 rounded-md border border-border hover:bg-muted text-muted-foreground flex-shrink-0">Today</button>
          </FoldBar>
        )}
        {!fold.folded && (<>
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <CalendarIcon className="h-6 w-6 text-primary" /> Calendar
            </h1>
            <div className="flex items-center gap-1">
              <button onClick={viewMode === "month" ? prevMonth : viewMode === "week" ? prevWeek : prevDay}
                className="h-7 w-7 flex items-center justify-center rounded hover:bg-muted transition-colors">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-sm font-semibold text-foreground min-w-[160px] text-center">
                {viewMode === "month" && `${MONTHS[current.month]} ${current.year}`}
                {viewMode === "week" && `${weekDays[0].getDate()} ${MONTHS[weekDays[0].getMonth()].slice(0,3)} — ${weekDays[6].getDate()} ${MONTHS[weekDays[6].getMonth()].slice(0,3)} ${weekDays[6].getFullYear()}`}
                {viewMode === "day" && `${DAYS[new Date(current.year,current.month,current.day).getDay()]}, ${current.day} ${MONTHS[current.month]} ${current.year}`}
              </span>
              <button onClick={viewMode === "month" ? nextMonth : viewMode === "week" ? nextWeek : nextDay}
                className="h-7 w-7 flex items-center justify-center rounded hover:bg-muted transition-colors">
                <ChevronRight className="h-4 w-4" />
              </button>
              <button onClick={goToday} className="ml-1 text-xs px-2.5 py-1 rounded-md border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">Today</button>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Type filter */}
            <div className="flex rounded-lg border border-input overflow-hidden text-xs">
              {["All","Residential","Business","Remote","Private"].map(t => (
                <button key={t} onClick={() => setFilterType(t)}
                  className={`px-2.5 py-1.5 transition-colors border-r border-input last:border-0 ${filterType === t ? "bg-primary text-white" : "bg-background text-muted-foreground hover:text-foreground"}`}>
                  {t}
                </button>
              ))}
            </div>
            {/* View mode */}
            <div className="flex rounded-lg border border-input overflow-hidden text-xs">
              {["month","week","day"].map(v => (
                <button key={v} onClick={() => setViewMode(v)}
                  className={`px-2.5 py-1.5 capitalize transition-colors border-r border-input last:border-0 ${viewMode === v ? "bg-primary text-white" : "bg-background text-muted-foreground hover:text-foreground"}`}>
                  {v}
                </button>
              ))}
            </div>
            <Button size="sm" variant="outline" className="border-primary/30 text-primary hover:bg-primary/10" onClick={() => setShowInternalCalendar(!showInternalCalendar)}>
              <Eye className="h-3.5 w-3.5 mr-1" /> {showInternalCalendar ? "Hide" : "Show"} Internal
            </Button>
            <Button size="sm" className="bg-primary hover:bg-primary/90" onClick={() => { setEditAppt(null); setDefaultStart(null); setShowModal(true); }}>
              <Plus className="h-3.5 w-3.5 mr-1" /> New Appointment
            </Button>
          </div>
        </div>

        {/* Legend */}
        <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
          {Object.entries(TYPE_STYLES).filter(([type]) => type !== "Shop").map(([type, s]) => (
            <div key={type} className="flex items-center gap-1">
              <div className={`h-2.5 w-2.5 rounded-sm ${s.dot}`} />
              <span>{type}</span>
            </div>
          ))}
        </div>
        {showInternalCalendar && (
          <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground pt-2 border-t border-border mt-2">
            <span className="font-semibold text-foreground">Internal:</span>
            {Object.entries(INTERNAL_EVENT_STYLES).map(([type, s]) => (
              <div key={type} className="flex items-center gap-1">
                <div className={`h-2.5 w-2.5 rounded-sm ${s.dot}`} />
                <span>{type}</span>
              </div>
            ))}
          </div>
        )}
        </>)}
      </div>

      {/* Calendar Grid */}
      <div className="flex-1 overflow-auto px-4 pb-4">

        {/* ===== MONTH VIEW ===== */}
        {viewMode === "month" && (
          <div className="bg-card border border-border rounded-xl overflow-hidden h-full flex flex-col">
            {/* Day headers */}
            <div className="grid grid-cols-7 border-b border-border flex-shrink-0">
              {DAYS.map(d => (
                <div key={d} className="py-2 text-center text-xs font-semibold text-muted-foreground border-r border-border last:border-0">
                  {d}
                </div>
              ))}
            </div>
            {/* Days grid */}
            <div className="grid grid-cols-7 flex-1 auto-rows-fr" style={{ minHeight: 0 }}>
              {/* Empty cells before first day */}
              {Array.from({ length: firstDay }).map((_, i) => (
                <div key={`empty-${i}`} className="border-r border-b border-border bg-muted/30" />
              ))}
              {/* Day cells */}
              {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(day => {
                const isToday = day === today.getDate() && current.month === today.getMonth() && current.year === today.getFullYear();
                const isDragOver = dragOverDay === day && dragAppt;
                const dayAppts = apptsByDay[day] || [];
                return (
                  <div key={day}
                    className={`border-r border-b border-border p-1 min-h-[90px] cursor-pointer hover:bg-muted/40 transition-colors ${isToday ? "bg-primary/10 dark:bg-primary/10" : ""} ${isDragOver ? "bg-primary/10 dark:bg-primary/10 ring-2 ring-inset ring-primary" : ""}`}
                    onClick={() => handleDayClick(day)}
                    onDragOver={e => handleDragOver(day, e)}
                    onDragLeave={() => setDragOverDay(null)}
                    onDrop={e => handleDrop(day, e)}>
                    <div className={`text-xs font-medium mb-1 w-6 h-6 flex items-center justify-center rounded-full ${isToday ? "bg-primary text-primary-foreground" : "text-foreground"}`}>
                      {day}
                    </div>
                    <div className="space-y-0.5">
                      {dayAppts.slice(0, 3).map(a => <AppointmentPill key={a.id} appt={a} compact draggable onDragStart={handleDragStart} onDragEnd={handleDragEnd} />)}
                      {dayAppts.length > 3 && (
                        <p className="text-[10px] text-muted-foreground pl-1">+{dayAppts.length - 3} more</p>
                      )}
                      {showInternalCalendar && (internalEventsByDay[day] || []).slice(0, 2).map(e => {
                        const style = INTERNAL_EVENT_STYLES[e.event_type] || INTERNAL_EVENT_STYLES["Other"];
                        return (
                          <div key={e.id} title={e.name} className={`text-[9px] px-1 py-0.5 rounded border ${style.bg} ${style.border} ${style.text} truncate`}>
                            {e.name}
                          </div>
                        );
                      })}
                      {showInternalCalendar && (internalEventsByDay[day] || []).length > 2 && (
                        <p className="text-[10px] text-muted-foreground pl-1">+{(internalEventsByDay[day] || []).length - 2} more</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ===== WEEK VIEW ===== */}
        {viewMode === "week" && (
          <div className="bg-card border border-border rounded-xl overflow-hidden flex flex-col h-full">
            {/* Column headers */}
            <div className="grid border-b border-border flex-shrink-0" style={{ gridTemplateColumns: "56px repeat(7, 1fr)" }}>
              <div className="border-r border-border" />
              {weekDays.map((d, i) => {
                const isT = isSameDay(d, today);
                return (
                  <div key={i} onClick={() => { setCurrent({ year: d.getFullYear(), month: d.getMonth(), day: d.getDate() }); setViewMode("day"); }}
                    className={`py-2 text-center border-r border-border last:border-0 cursor-pointer hover:bg-muted/40 transition-colors ${isT ? "bg-primary/10 dark:bg-primary/10" : ""}`}>
                    <p className="text-xs text-muted-foreground">{DAYS[d.getDay()]}</p>
                    <p className={`text-sm font-bold ${isT ? "text-primary" : "text-foreground"}`}>{d.getDate()}</p>
                  </div>
                );
              })}
            </div>
            {/* Hour rows */}
            <div className="overflow-auto flex-1">
              <div className="relative" style={{ gridTemplateColumns: "56px repeat(7, 1fr)" }}>
                {/* Time gutters */}
                {HOURS.map(h => (
                  <div key={h} className="flex border-b border-border" style={{ height: HOUR_H }}>
                    <div className="w-14 flex-shrink-0 text-[10px] text-muted-foreground border-r border-border pt-1 pl-1">{h.toString().padStart(2,"0")}:00</div>
                    {weekDays.map((d, di) => {
                      const dayAppts = filtered.filter(a => isSameDay(a.start_time, d) && new Date(a.start_time).getHours() === h);
                      const key = `w${di}`;
                      const halfOf = (e) => (e.clientY - e.currentTarget.getBoundingClientRect().top) < HOUR_H / 2 ? 0 : 30;
                      const over = dragAppt && dragSlot?.key === key && Math.floor(dragSlot.mins / 60) === h ? dragSlot.mins % 60 : null;
                      return (
                        <div key={di} className={`flex-1 basis-0 min-w-0 border-r border-border last:border-0 relative hover:bg-muted/20 transition-colors cursor-pointer`}
                          onClick={() => { const dt = new Date(d); dt.setHours(h, 0, 0, 0); setDefaultStart(dt.toISOString()); setEditAppt(null); setShowModal(true); }}
                          onDragOver={e => slotDragOver(key, h * 60 + halfOf(e), e)}
                          onDrop={e => slotDrop(d, h * 60 + halfOf(e), e)}>
                          {over != null && (
                            <div className="absolute inset-x-0 z-20 pointer-events-none border-2 border-dashed border-primary bg-primary/15 rounded flex items-start justify-end px-1"
                              style={{ top: over ? HOUR_H / 2 : 0, height: HOUR_H / 2 }}>
                              <span className="text-[10px] font-semibold text-primary">{String(h).padStart(2, "0")}:{over ? "30" : "00"}</span>
                            </div>
                          )}
                          {dayAppts.map(a => <AppointmentPill key={a.id} appt={a} draggable onDragStart={handleDragStart} onDragEnd={handleDragEnd} />)}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ===== DAY VIEW ===== */}
        {viewMode === "day" && (
          <div className="bg-card border border-border rounded-xl overflow-hidden flex flex-col h-full">
            <div className="border-b border-border px-4 py-2 flex-shrink-0 flex items-center justify-between">
              <span className="text-sm font-semibold text-foreground">
                {DAYS[new Date(current.year,current.month,current.day).getDay()]}, {current.day} {MONTHS[current.month]} {current.year}
              </span>
              <span className="text-xs text-muted-foreground">
                {filtered.filter(a => isSameDay(a.start_time, new Date(current.year, current.month, current.day))).length} appointments
              </span>
            </div>
            <div className="overflow-auto flex-1">
              <div className="flex" style={{ minHeight: `${24 * HOUR_H}px` }}>
                {/* Time gutter */}
                <div className="w-14 flex-shrink-0 border-r border-border relative">
                  {HOURS.map(h => (
                    <div key={h} className="absolute border-b border-border w-full flex items-start pl-1 pt-1"
                      style={{ top: `${h * HOUR_H}px`, height: HOUR_H }}>
                      <span className="text-[10px] text-muted-foreground">{h.toString().padStart(2,"0")}:00</span>
                    </div>
                  ))}
                </div>
                {/* Events */}
                <div className="flex-1 relative"
                  onClick={e => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const y = e.clientY - rect.top;
                    const hour = Math.floor(y / HOUR_H);
                    const mins = Math.round(((y % HOUR_H) / HOUR_H) * 60 / 15) * 15;
                    const d = new Date(current.year, current.month, current.day, hour, mins);
                    setDefaultStart(d.toISOString());
                    setEditAppt(null);
                    setShowModal(true);
                  }}
                  onDragOver={e => {
                    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                    slotDragOver("day", Math.max(0, Math.min(24 * 60 - 15, Math.floor((y / HOUR_H) * 4) * 15)), e);
                  }}
                  onDrop={e => {
                    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                    slotDrop(new Date(current.year, current.month, current.day), Math.max(0, Math.min(24 * 60 - 15, Math.floor((y / HOUR_H) * 4) * 15)), e);
                  }}>
                  {dragAppt && dragSlot?.key === "day" && (() => {
                    const len = (new Date(dragAppt.end_time) - new Date(dragAppt.start_time)) / 60000;
                    return (
                      <div className="absolute left-2 right-2 z-20 pointer-events-none border-2 border-dashed border-primary bg-primary/15 rounded-lg px-2 py-0.5"
                        style={{ top: (dragSlot.mins / 60) * HOUR_H, height: Math.max(HOUR_H / 4, (len / 60) * HOUR_H) }}>
                        <span className="text-[11px] font-semibold text-primary">
                          {String(Math.floor(dragSlot.mins / 60)).padStart(2, "0")}:{String(dragSlot.mins % 60).padStart(2, "0")} – {(() => { const m = dragSlot.mins + len; return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; })()}
                        </span>
                      </div>
                    );
                  })()}
                  {HOURS.map(h => (
                    <div key={h} className="absolute border-b border-border w-full hover:bg-muted/10 transition-colors"
                      style={{ top: `${h * HOUR_H}px`, height: HOUR_H }} />
                  ))}
                  {/* Drive before each on-site appointment */}
                  {filtered.filter(a => leaveOf(a) && isSameDay(a.start_time, new Date(current.year, current.month, current.day))).map(a => {
                    const leave = new Date(leaveOf(a)), start = new Date(a.start_time);
                    const top = ((leave.getHours() * 60 + leave.getMinutes()) / 60) * HOUR_H;
                    const h = Math.max(14, ((start - leave) / 60000 / 60) * HOUR_H);
                    if (!isSameDay(leave, start)) return null;
                    return (
                      <div key={`drive-${a.id}`} style={{ top: `${top}px`, height: `${h}px`, backgroundImage: "repeating-linear-gradient(135deg, transparent 0 6px, hsl(var(--muted-foreground) / 0.12) 6px 12px)" }}
                        className={`absolute left-2 right-2 rounded-md border border-dashed ${a.travel_conflict_minutes > 0 ? "border-red-500" : "border-muted-foreground/40"} px-2 text-[10px] text-muted-foreground overflow-hidden pointer-events-none`}>
                        <span className="inline-flex items-center gap-1 bg-background/80 rounded px-1 mt-0.5"><Car className="h-2.5 w-2.5" /> {formatTime(leave)} · {driveOf(a)} min from {a.travel_origin_label || "Home"}{a.travel_conflict_minutes > 0 ? ` · ${a.travel_conflict_minutes} min short` : ""}</span>
                      </div>
                    );
                  })}
                  {filtered.filter(a => isSameDay(a.start_time, new Date(current.year, current.month, current.day))).map(a => {
                    const s = styleFor(a.appointment_type);
                    const Icon = s.icon;
                    const style = getApptStyle(a);
                    const isSelected = selectedAppt?.id === a.id;
                    return (
                      <div key={a.id}
                        draggable
                        onDragStart={e => handleDragStart(a, e)}
                        onDragEnd={handleDragEnd}
                        onClick={e => { e.stopPropagation(); handleApptClick(a, e); }}
                        onDoubleClick={e => openApptTarget(a, e)}
                        style={{ ...style, minHeight: style.height }}
                        className={`group absolute left-2 right-2 rounded-lg border-l-4 px-2 py-1 cursor-grab active:cursor-grabbing ${dragAppt?.id === a.id ? "opacity-40" : ""} transition-shadow hover:z-30 hover:shadow-lg hover:!h-auto overflow-hidden ${s.bg} ${s.border} ${isSelected ? "ring-2 ring-primary shadow-md" : "shadow-sm"}`}>
                        <div className={`flex items-center gap-1 min-w-0 ${s.text} font-semibold text-xs`}>
                          <Icon className="h-3 w-3 flex-shrink-0" />
                          <span className="min-w-0 flex-1 truncate group-hover:whitespace-normal group-hover:break-words" title={`${a.title}\n${openHint(a)}`}>{a.title}</span>
                          <span className="ml-auto flex-shrink-0 text-[10px]">{formatTime(a.start_time)} – {formatTime(a.end_time)}</span>
                        </div>
                        {a.assigned_to && <p className={`text-[10px] truncate ${s.text} opacity-75`}><User className="inline h-2.5 w-2.5 mr-0.5" />{a.assigned_to}</p>}
                        {a.address && <p className={`text-[10px] truncate ${s.text} opacity-75`}><MapPin className="inline h-2.5 w-2.5 mr-0.5" />{a.address}</p>}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Appointment detail popover */}
      {selectedAppt && (() => {
        const s = styleFor(selectedAppt.appointment_type);
        const Icon = s.icon;
        return (
          <div className="fixed bottom-16 right-4 z-[300] w-80 bg-card border border-border rounded-xl shadow-2xl overflow-hidden">
            <div className={`flex items-center justify-between px-4 py-3 ${s.bg} border-b ${s.border}`}>
              <div className={`flex items-center gap-2 ${s.text} font-semibold`}>
                <Icon className="h-4 w-4" />
                <span className="text-sm truncate">{selectedAppt.title}</span>
              </div>
              <button onClick={() => setSelectedAppt(null)} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
            </div>
            <div className="p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-sm text-foreground">
                <Clock className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                <span>{formatTime(selectedAppt.start_time)} – {formatTime(selectedAppt.end_time)}</span>
                <span className="text-xs text-muted-foreground ml-auto">{new Date(selectedAppt.start_time).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
              </div>
              {selectedAppt.assigned_to && (
                <div className="flex items-center gap-2 text-sm text-foreground">
                  <User className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                  <span>{selectedAppt.assigned_to}</span>
                </div>
              )}
              {selectedAppt.client_id && (
                <div className="flex items-center gap-2 text-sm text-foreground">
                  <Building2 className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                  <span>{getClientName(selectedAppt.client_id)}</span>
                </div>
              )}
              {selectedAppt.address && (
                <div className="flex items-center gap-2 text-sm text-foreground">
                  <MapPin className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                  <span className="text-sm">{selectedAppt.address}</span>
                </div>
              )}
              {(selectedAppt.leave_by || selectedAppt.travel_error) && (
                <div className="text-sm border-t border-border pt-2 space-y-1">
                  {selectedAppt.travel_error ? (
                    <p className="text-amber-700 dark:text-amber-400 text-xs flex gap-1.5"><AlertTriangle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" /> {selectedAppt.travel_error}</p>
                  ) : (
                    <>
                      <p className="flex items-center gap-2 text-foreground">
                        <Car className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                        <span>Leave by <strong>{formatTime(leaveOf(selectedAppt))}</strong> · {driveOf(selectedAppt)} min from {selectedAppt.travel_origin_label || "Home"}</span>
                      </p>
                      <p className="text-xs text-muted-foreground pl-5">
                        {selectedAppt.leave_by_live
                          ? `Live traffic${selectedAppt.travel_live_checked_at ? ` at ${formatTime(selectedAppt.travel_live_checked_at)}` : ""}${selectedAppt.travel_delay_minutes ? `, ${selectedAppt.travel_delay_minutes} min of hold-ups` : ", clear"} — planned ${formatTime(selectedAppt.leave_by)}`
                          : selectedAppt.travel_delay_minutes ? `Includes ${selectedAppt.travel_delay_minutes} min of expected traffic` : "Expected traffic: clear"}
                      </p>
                      {selectedAppt.travel_conflict_minutes > 0 && (
                        <p className="text-xs text-red-600 pl-5">About {selectedAppt.travel_conflict_minutes} min short after the previous appointment.</p>
                      )}
                    </>
                  )}
                  {selectedAppt._checked && <p className="text-xs text-muted-foreground pl-5">{selectedAppt._checked}</p>}
                  <button onClick={() => checkTraffic(selectedAppt)} disabled={checking}
                    className="text-xs text-primary hover:underline flex items-center gap-1 pl-5">
                    <RefreshCw className={`h-3 w-3 ${checking ? "animate-spin" : ""}`} /> Check traffic now
                  </button>
                </div>
              )}
              {selectedAppt.description && (
                <p className="text-xs text-muted-foreground border-t border-border pt-2">{selectedAppt.description}</p>
              )}
              <div className="flex items-center gap-1 pt-1">
                <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_DOT[selectedAppt.status] || "bg-slate-400"} bg-opacity-20 text-foreground`}>
                  <span className={`inline-block h-1.5 w-1.5 rounded-full mr-1 ${STATUS_DOT[selectedAppt.status]}`} />
                  {selectedAppt.status}
                </span>
                <span className="ml-auto flex gap-1">
                  {selectedAppt.ticket_id && (
                    <button onClick={() => { setSelectedAppt(null); navigate(`/tickets/${selectedAppt.ticket_id}`); }}
                      title="Open linked ticket"
                      className="h-7 w-7 flex items-center justify-center rounded hover:bg-primary/10 text-primary hover:text-primary transition-colors">
                      <Ticket className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {selectedAppt.client_id && (
                    <button onClick={() => { setSelectedAppt(null); navigate(`/clients/${selectedAppt.client_id}`); }}
                      title="Open client"
                      className="h-7 w-7 flex items-center justify-center rounded hover:bg-primary/10 text-primary hover:text-primary transition-colors">
                      <User className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button onClick={() => { setEditAppt(selectedAppt); setSelectedAppt(null); setShowModal(true); }}
                    className="h-7 w-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button onClick={() => deleteAppt(selectedAppt.id)}
                    className="h-7 w-7 flex items-center justify-center rounded hover:bg-red-50 text-red-400 hover:text-red-600 transition-colors">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Notify customer after drag-drop reschedule */}
      {notifyModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[400] p-4">
          <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-border">
              <h3 className="font-semibold text-foreground flex items-center gap-2">
                <Send className="h-4 w-4 text-primary" /> Notify Customer?
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Appointment rescheduled. Would you like to notify the customer of the new time?
              </p>
            </div>
            <div className="px-5 py-4 space-y-3">
              <p className="text-xs font-medium text-muted-foreground">Send via:</p>
              <div className="flex gap-2">
                {[
                  { key: "sms", label: "SMS", icon: MessageSquare },
                  { key: "email", label: "Email", icon: Mail },
                  { key: "both", label: "Both", icon: Send },
                ].map(({ key, label, icon: Icon }) => (
                  <button key={key} onClick={() => setNotifyChannel(key)}
                    className={`flex-1 flex flex-col items-center gap-1 py-3 rounded-lg border text-xs font-medium transition-colors ${notifyChannel === key ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:text-foreground hover:bg-muted"}`}>
                    <Icon className="h-4 w-4" />
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2 px-5 py-3.5 border-t border-border">
              <Button variant="outline" className="flex-1" onClick={() => setNotifyModal(null)}>Skip</Button>
              <Button className="flex-1 bg-primary hover:bg-primary/90 gap-1.5" onClick={sendNotification} disabled={notifySending}>
                {notifySending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                {notifySending ? "Sending..." : "Send"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <AppointmentModal
          appointment={editAppt}
          defaultStart={defaultStart}
          onClose={() => { setShowModal(false); setEditAppt(null); }}
          onSave={() => { setShowModal(false); setEditAppt(null); load(); }}
        />
      )}
    </div>
  );
}

// Inline X import for the detail popover
function X({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}
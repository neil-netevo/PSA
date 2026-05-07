import { useState, useEffect, useRef, useCallback } from "react";
import { ticketWindowStore } from "@/lib/ticketWindowStore";
import TicketFormModal from "@/components/tickets/TicketFormModal";
import { X, Minus, Plus, Ticket, LayoutPanelLeft, Move, Maximize2, Minimize2, CalendarDays, Clock, MapPin } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Link } from "react-router-dom";

// Taskbar button for a minimised (or open) window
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
          : "bg-blue-600/15 border-blue-500/40 text-blue-600 hover:bg-blue-600/25"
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

// A single floating ticket window with its own drag + resize + window chrome
function TicketWindow({ win, clients, onRefresh }) {
  const dragRef = useRef(null);
  const posRef = useRef(null);
  const resizeRef = useRef(null);
  const modalCloseRef = useRef(null); // ref to TicketFormModal's handleClose
  const [pos, setPos] = useState(win.pos);
  const [size, setSize] = useState({ width: null, height: null }); // null = use CSS defaults
  const [maximised, setMaximised] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);

  const handleClose = () => {
    // Delegate to TicketFormModal's handleClose so pending comms are checked first
    if (modalCloseRef.current) {
      modalCloseRef.current();
    } else if (isDirty) {
      setShowCloseConfirm(true);
    } else {
      ticketWindowStore.close(win.id);
    }
  };

  const onCloseStable = useCallback(() => ticketWindowStore.close(win.id), [win.id]);
  const onSaveStable = useCallback((opts) => { setIsDirty(false); if (!opts?.noClose) ticketWindowStore.close(win.id); onRefresh(); }, [win.id, onRefresh]);
  const onNewTicketStable = useCallback(() => ticketWindowStore.open(null), []);
  const onAutoSaveStable = useCallback((savedTicket) => { setIsDirty(false); ticketWindowStore.updateTicket(win.id, savedTicket); }, [win.id]);

  // Snapshot cascade offset once on mount so bringToFront doesn't shift position
  const cascadeStep = useRef(((win.zIndex - 100) % 8) * 24).current;

  const onMouseDown = useCallback((e) => {
    if (e.target.closest("button, input, select, textarea, a")) return;
    const rect = dragRef.current?.getBoundingClientRect();
    if (!rect) return;
    posRef.current = { startX: e.clientX, startY: e.clientY, origX: rect.left, origY: rect.top };
    const onMove = (ev) => {
      const dx = ev.clientX - posRef.current.startX;
      const dy = ev.clientY - posRef.current.startY;
      const newPos = {
        x: posRef.current.origX + dx,
        y: Math.max(0, posRef.current.origY + dy),
      };
      setPos(newPos);
      ticketWindowStore.setPos(win.id, newPos);
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, [win.id]);

  const onResizeMouseDown = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = dragRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = rect.width;
    const startH = rect.height;
    const onMove = (ev) => {
      setSize({
        width: Math.max(600, startW + (ev.clientX - startX)),
        height: Math.max(400, startH + (ev.clientY - startY)),
      });
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, []);

  const sizeStyle = size.width
    ? { width: size.width, height: size.height, maxWidth: "none" }
    : {};

  const maximisedStyle = maximised
    ? { position: "fixed", left: 0, top: 0, width: "100vw", height: "100vh", maxWidth: "none", transform: "none", zIndex: win.zIndex }
    : null;

  const modalStyle = pos
    ? { position: "fixed", left: pos.x, top: pos.y, transform: "none", zIndex: win.zIndex }
    : { position: "fixed", left: `calc(50% + ${cascadeStep}px)`, top: `calc(10% + ${cascadeStep}px)`, transform: "translateX(-50%)", zIndex: win.zIndex };

  if (win.minimised) return null;

  return (
    <div
      className="fixed inset-0 pointer-events-none"
      style={{ zIndex: win.zIndex - 1 }}
    >
      <div
        ref={dragRef}
        style={{ ...(maximisedStyle ?? { ...modalStyle, ...sizeStyle }), pointerEvents: "all" }}
        className={`bg-background border border-border flex flex-col overflow-hidden shadow-2xl ${maximised ? "rounded-none" : "rounded-xl w-[96vw] max-w-6xl h-[90vh]"}`}
        onMouseDown={() => ticketWindowStore.bringToFront(win.id)}
      >
        {/* Custom window chrome header */}
         <div
           onMouseDown={onMouseDown}
           className="flex items-center justify-between px-4 py-2 border-b border-border bg-card flex-shrink-0 cursor-grab active:cursor-grabbing select-none hover:bg-muted/50 transition-colors"
         >
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground min-w-0">
            <Ticket className="h-4 w-4 text-blue-500 flex-shrink-0" />
            <span className="truncate">
              {win.ticket
                ? `Ticket #${win.ticket.ticket_number || "…"} — ${win.ticket.title || ""}`
                : "New Ticket"}
            </span>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={() => ticketWindowStore.minimize(win.id)}
              title="Minimise"
              className="h-6 w-6 flex items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setMaximised(m => !m)}
              title={maximised ? "Restore" : "Maximise"}
              className="h-6 w-6 flex items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              {maximised ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
            <button
              onClick={() => ticketWindowStore.open(null)}
              title="New Ticket"
              className="h-6 w-6 flex items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleClose}
              title="Close"
              className="h-6 w-6 flex items-center justify-center rounded hover:bg-red-100 text-muted-foreground hover:text-red-600 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Embed TicketFormModal content — but we need it without its own backdrop/chrome */}
        <TicketFormModal
          ticket={win.ticket}
          clients={clients}
          onClose={onCloseStable}
          onSave={onSaveStable}
          onNewTicket={onNewTicketStable}
          onAutoSave={onAutoSaveStable}
          onDirtyChange={setIsDirty}
          embedded={true}
          closeRef={modalCloseRef}
        />

        {/* Unsaved changes confirm dialog */}
        {showCloseConfirm && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center z-50 rounded-xl">
            <div className="bg-card border border-border rounded-xl shadow-xl p-6 max-w-sm w-full mx-4">
              <h3 className="text-base font-semibold text-foreground mb-2">Unsaved Changes</h3>
              <p className="text-sm text-muted-foreground mb-5">This ticket has unsaved changes. Do you want to save before closing?</p>
              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => { setShowCloseConfirm(false); ticketWindowStore.close(win.id); }}
                  className="px-3 py-1.5 text-sm rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                >
                  Discard
                </button>
                <button
                  onClick={() => setShowCloseConfirm(false)}
                  className="px-3 py-1.5 text-sm rounded-md bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                >
                  Keep Editing
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Resize handle — bottom-right corner */}
        <div
          ref={resizeRef}
          onMouseDown={onResizeMouseDown}
          className="absolute bottom-0 right-0 w-4 h-4 cursor-se-resize z-10"
          style={{ touchAction: "none" }}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" className="absolute bottom-1 right-1 text-muted-foreground/50">
            <path d="M10 2 L10 10 L2 10" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
            <path d="M6 6 L10 6 L10 10 L6 10 Z" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
          </svg>
        </div>
      </div>
    </div>
  );
}

// Fixed full-screen panel (like a drawer/modal) for a single ticket at a time
function FixedTicketPanel({ win, clients, onRefresh }) {
  const modalCloseRef = useRef(null);
  const [isDirty, setIsDirty] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);

  const handleClose = () => {
    if (modalCloseRef.current) {
      modalCloseRef.current();
    } else if (isDirty) {
      setShowCloseConfirm(true);
    } else {
      ticketWindowStore.close(win.id);
    }
  };

  const onCloseStable = useCallback(() => ticketWindowStore.close(win.id), [win.id]);
  const onSaveStable = useCallback((opts) => { setIsDirty(false); if (!opts?.noClose) ticketWindowStore.close(win.id); onRefresh(); }, [win.id, onRefresh]);
  const onNewTicketStable = useCallback(() => ticketWindowStore.open(null), []);
  const onAutoSaveStable = useCallback((savedTicket) => { setIsDirty(false); ticketWindowStore.updateTicket(win.id, savedTicket); }, [win.id]);

  if (win.minimised) return null;

  return (
    <div className="fixed inset-0 z-[150] flex flex-col bg-background">
      <TicketFormModal
        ticket={win.ticket}
        clients={clients}
        onClose={onCloseStable}
        onSave={onSaveStable}
        onNewTicket={onNewTicketStable}
        onAutoSave={onAutoSaveStable}
        onDirtyChange={setIsDirty}
        embedded={true}
        closeRef={modalCloseRef}
      />
      {showCloseConfirm && (
        <div className="absolute inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-card border border-border rounded-xl shadow-xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-base font-semibold text-foreground mb-2">Unsaved Changes</h3>
            <p className="text-sm text-muted-foreground mb-5">This ticket has unsaved changes. Do you want to close anyway?</p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => { setShowCloseConfirm(false); ticketWindowStore.close(win.id); }}
                className="px-3 py-1.5 text-sm rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
                Discard
              </button>
              <button onClick={() => setShowCloseConfirm(false)}
                className="px-3 py-1.5 text-sm rounded-md bg-blue-600 hover:bg-blue-700 text-white transition-colors">
                Keep Editing
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const TASKBAR_MAX = 6;

const TYPE_DOT = { Residential: "bg-green-500", Business: "bg-blue-500", Remote: "bg-purple-500" };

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

  // Check if any appointment starts within the next 30 mins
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
            : "bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-900/20 dark:border-blue-600 dark:text-blue-300"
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
            <Link to="/calendar" onClick={() => setShowPopup(false)} className="text-xs text-blue-500 hover:underline">View all</Link>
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
                  <div className={`h-2 w-2 rounded-full mt-1.5 flex-shrink-0 ${TYPE_DOT[a.appointment_type] || "bg-slate-400"} ${isPast ? "opacity-40" : ""}`} />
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

// The global manager — renders all windows + the taskbar
export default function TicketWindowManager({ clients, onRefresh, userId }) {
  const [windows, setWindows] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const modeKey = userId ? `${userId}:ticketWindowMode` : "ticketWindowMode";
  const [windowMode, setWindowMode] = useState(() => localStorage.getItem(modeKey) || "floating");

  useEffect(() => {
    return ticketWindowStore.subscribe(setWindows);
  }, []);

  const toggleMode = () => {
    const next = windowMode === "floating" ? "fixed" : "floating";
    setWindowMode(next);
    localStorage.setItem(modeKey, next);
  };

  const openWindows = windows.filter(w => !w.minimised);
  const visibleItems = showAll ? windows : windows.slice(0, TASKBAR_MAX);
  const hiddenCount = windows.length - TASKBAR_MAX;

  if (windows.length === 0) return null;

  // Fixed mode: show only the most recently focused ticket as a full-screen panel
  if (windowMode === "fixed") {
    const activeWin = openWindows[openWindows.length - 1] || null;
    return (
      <>
        {activeWin && (
          <FixedTicketPanel key={activeWin.id} win={activeWin} clients={clients} onRefresh={onRefresh} />
        )}
        {/* Taskbar */}
        <div className="fixed bottom-0 left-0 right-0 z-[200] flex items-center gap-2 px-4 py-2 bg-card/95 backdrop-blur border-t border-border shadow-lg flex-wrap">
          <span className="text-xs text-muted-foreground font-medium mr-1 flex-shrink-0">Open:</span>
          {visibleItems.map(win => (
            <TaskbarItem key={win.id} win={win} clients={clients}
              onRestore={() => ticketWindowStore.restore(win.id)}
              onClose={() => ticketWindowStore.close(win.id)} />
          ))}
          {!showAll && hiddenCount > 0 && (
            <button onClick={() => setShowAll(true)}
              className="px-2.5 py-1.5 rounded-lg border border-border bg-muted text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors flex-shrink-0">
              +{hiddenCount} more
            </button>
          )}
          <AppointmentBadge />
          <div className="ml-auto flex-shrink-0">
            <button onClick={toggleMode} title="Switch to floating windows"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-700 text-blue-600 dark:text-blue-400 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-800/30 transition-colors">
              <Move className="h-3 w-3" /> Floating
            </button>
          </div>
        </div>
      </>
    );
  }

  // Floating mode (default)
  return (
    <>
      {openWindows.map(win => (
        <TicketWindow key={win.id} win={win} clients={clients} onRefresh={onRefresh} />
      ))}

      {/* Taskbar at bottom */}
      <div className="fixed bottom-0 left-0 right-0 z-[200] flex items-center gap-2 px-4 py-2 bg-card/95 backdrop-blur border-t border-border shadow-lg flex-wrap">
        <span className="text-xs text-muted-foreground font-medium mr-1 flex-shrink-0">Open:</span>
        {visibleItems.map(win => (
          <TaskbarItem key={win.id} win={win} clients={clients}
            onRestore={() => ticketWindowStore.restore(win.id)}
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
        <div className="ml-auto flex-shrink-0">
          <button onClick={toggleMode} title="Switch to fixed view"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-muted text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors">
            <LayoutPanelLeft className="h-3 w-3" /> Fixed
          </button>
        </div>
      </div>
    </>
  );
}
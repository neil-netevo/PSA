import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { useNavigate } from "react-router-dom";
import {
  ChevronRight, ChevronLeft, PhoneIncoming, Bell, Server,
  ShieldAlert, Timer, X, AlertTriangle, CheckCircle2,
  ExternalLink, GripVertical, Phone, PhoneOutgoing, User, Clock
} from "lucide-react";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import { logOutboundCall } from "@/lib/logOutboundCall";
import { startCall } from "@/lib/clickToCall";

function formatPhone(raw) {
  if (!raw) return raw;
  const n = String(raw).replace(/\D/g, "");
  if (n.length === 11 && n.startsWith("0")) {
    return `${n.slice(0, 5)} ${n.slice(5, 8)} ${n.slice(8)}`;
  }
  return raw;
}

function timeAgo(dateStr) {
  if (!dateStr) return "";
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

// ── Detail popup ────────────────────────────────────────────────────────────
function DetailPopup({ item, onClose, onNavigate }) {
  if (!item) return null;
  const rows = item.rows || [];
  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center" onMouseDown={onClose}>
      <div
        className="bg-card border border-border rounded-xl shadow-2xl w-80 max-w-[90vw] overflow-hidden"
        onMouseDown={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`flex items-center justify-between px-4 py-3 ${item.headerColor || "bg-muted"}`}>
          <div className="flex items-center gap-2">
            {item.headerIcon && <item.headerIcon className="h-4 w-4 text-white" />}
            <span className="text-sm font-semibold text-white truncate">{item.title}</span>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
        {/* Body */}
        <div className="px-4 py-3 space-y-2">
          {rows.map((row, i) => (
            <div key={i} className="flex gap-2">
              <span className="text-[11px] text-muted-foreground w-20 flex-shrink-0">{row.label}</span>
              <span className="text-[11px] text-foreground font-medium flex-1 break-words">{row.value || "—"}</span>
            </div>
          ))}
        </div>
        {/* Actions */}
        {item.actions && item.actions.length > 0 && (
          <div className="px-4 pb-3 flex gap-2 flex-wrap">
            {item.actions.map((action, i) => (
              <button
                key={i}
                onClick={() => { action.onClick(); onClose(); }}
                className={`text-xs px-3 py-1.5 rounded-lg font-medium transition-colors ${action.primary ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-muted text-foreground hover:bg-muted/70"}`}
              >
                {action.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Resizable Section wrapper ───────────────────────────────────────────────
function Section({ icon: Icon, title, count, color = "text-muted-foreground", children, height, onResize, dragHandleProps, flashing, flashColor }) {
  const [open, setOpen] = useState(true);
  const resizing = useRef(false);
  const startY = useRef(0);
  const startH = useRef(0);

  const onMouseDown = (e) => {
    e.preventDefault();
    resizing.current = true;
    startY.current = e.clientY;
    startH.current = height || 120;
    const onMove = (ev) => {
      if (!resizing.current) return;
      const delta = ev.clientY - startY.current;
      const newH = Math.max(60, Math.min(500, startH.current + delta));
      onResize(newH);
    };
    const onUp = () => { resizing.current = false; window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  return (
    <div className="border-b border-border last:border-0 flex flex-col">
      {/* Header row */}
      <div
        key={flashing ? "flash" : "idle"}
        className="flex items-center gap-1 px-2 py-1.5"
        style={flashing && flashColor ? {
          "--rip-flash-color": flashColor + "33",
          animation: "ripFlash 2s ease-out forwards",
        } : {}}
      >
        {/* Drag handle */}
        <span {...dragHandleProps} className="cursor-grab text-muted-foreground hover:text-foreground flex-shrink-0" onClick={e => e.stopPropagation()}>
          <GripVertical className="h-3.5 w-3.5" />
        </span>
        <button
          onClick={() => setOpen(o => !o)}
          className="flex items-center gap-1.5 flex-1 text-left"
        >
          <Icon className={`h-3.5 w-3.5 flex-shrink-0 ${color}`} style={flashing && flashColor ? { color: flashColor } : {}} />
          <span className="flex-1 text-xs font-semibold" style={flashing && flashColor ? { color: flashColor } : { color: undefined }}>{title}</span>
          {count != null && count > 0 && (
            <span className={`text-[10px] font-bold rounded-full min-w-[18px] h-4 flex items-center justify-center px-1 bg-muted ${color}`}>
              {count}
            </span>
          )}
          <ChevronRight className={`h-3 w-3 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
        </button>
      </div>
      {/* Content */}
      {open && (
        <div
          className="px-3 pb-2 overflow-y-auto flex-shrink-0"
          style={{ height: height ? `${height}px` : undefined, minHeight: 60 }}
        >
          {children}
        </div>
      )}
      {/* Resize handle */}
      {open && (
        <div
          onMouseDown={onMouseDown}
          className="h-1.5 bg-transparent hover:bg-primary/20 cursor-row-resize flex-shrink-0 transition-colors"
          title="Drag to resize"
        />
      )}
    </div>
  );
}

// ── Timer item ──────────────────────────────────────────────────────────────
function TimerItem({ timer, onStop, onDoubleClick, fs }) {
  const [elapsed, setElapsed] = useState(Math.floor((Date.now() - timer.startedAt) / 1000));
  useEffect(() => {
    const iv = setInterval(() => setElapsed(Math.floor((Date.now() - timer.startedAt) / 1000)), 1000);
    return () => clearInterval(iv);
  }, [timer.startedAt]);
  const h = Math.floor(elapsed / 3600);
  const m = Math.floor((elapsed % 3600) / 60);
  const s = elapsed % 60;
  const fmt = h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
  const titleCls = fs?.title || "text-[11px]";
  const bodyCls = fs?.body || "text-[10px]";
  return (
    <div className="flex items-center gap-2 py-1 cursor-pointer rounded hover:bg-muted/50 px-1 -mx-1 transition-colors"
      onDoubleClick={() => onDoubleClick(timer, elapsed)}>
      <div className="flex-1 min-w-0">
        <p className={`${titleCls} font-medium text-foreground truncate`}>{timer.label || "Timer"}</p>
        <p className={`${bodyCls} font-mono text-green-600 font-bold`}>{fmt}</p>
      </div>
      <button onClick={(e) => { e.stopPropagation(); onStop(timer.id); }} className="text-muted-foreground hover:text-destructive"><X className="h-3 w-3" /></button>
    </div>
  );
}

// Inject flash keyframe once
if (typeof document !== "undefined" && !document.getElementById("rip-flash-style")) {
  const style = document.createElement("style");
  style.id = "rip-flash-style";
  style.textContent = `
    @keyframes ripFlash {
      0%   { background-color: var(--rip-flash-color, rgba(59,130,246,0.25)); }
      40%  { background-color: var(--rip-flash-color, rgba(59,130,246,0.25)); }
      100% { background-color: transparent; }
    }
  `;
  document.head.appendChild(style);
}

const DEFAULT_ORDER = ["notifications", "lastCalls", "rmmAlerts", "securityAlerts", "timers"];
const DEFAULT_HEIGHTS = { notifications: 160, lastCalls: 120, rmmAlerts: 120, securityAlerts: 120, timers: 100 };
const PREFS_DEFAULTS = { sectionOrder: DEFAULT_ORDER, sectionHeights: DEFAULT_HEIGHTS, collapsed: false, notifScope: "mine", fontSize: "sm", pinnedBottom: [] };

// Font size presets keyed by screen size label
const FONT_SIZES = [
  { label: '10"', key: "xs",  title: "text-[10px]", body: "text-[9px]"  },
  { label: '14"', key: "sm",  title: "text-[11px]", body: "text-[10px]" },
  { label: '15"', key: "md",  title: "text-[12px]", body: "text-[11px]" },
  { label: '17"', key: "lg",  title: "text-[13px]", body: "text-[12px]" },
  { label: '24"', key: "xl",  title: "text-[14px]", body: "text-[13px]" },
  { label: '27"', key: "2xl", title: "text-[16px]", body: "text-[14px]" },
];

export default function RightInfoPanel({ clients = [], currentUser, width = 224, onResizeStart, overlay = false, onClose }) {
  const navigate = useNavigate();

  const { prefs, setPrefs } = useUserPreferences("rip_prefs", currentUser?.email, PREFS_DEFAULTS);

  const collapsed = prefs.collapsed ?? false;
  const sectionOrder = prefs.sectionOrder ?? DEFAULT_ORDER;
  const sectionHeights = prefs.sectionHeights ?? DEFAULT_HEIGHTS;

  const notifScope = prefs.notifScope ?? "mine";
  const fontSizeKey = prefs.fontSize ?? "sm";
  const fs = FONT_SIZES.find(f => f.key === fontSizeKey) || FONT_SIZES[1];

  const pinnedBottom = prefs.pinnedBottom ?? [];

  const setCollapsed = (val) => setPrefs({ collapsed: val });
  const setSectionOrder = (order) => setPrefs({ sectionOrder: order });
  const setHeight = (key, h) => setPrefs({ sectionHeights: { ...sectionHeights, [key]: h } });
  const setNotifScope = (val) => setPrefs({ notifScope: val });
  const setFontSize = (val) => setPrefs({ fontSize: val });
  const setPinnedBottom = (arr) => setPrefs({ pinnedBottom: arr });

  // Data
  const [notifications, setNotifications] = useState([]);
  const [rmmAlerts, setRmmAlerts] = useState([]);
  const [securityAlerts, setSecurityAlerts] = useState([]);
  const [lastCalls, setLastCalls] = useState([]);
  const [timers, setTimers] = useState(() => {
    try { return JSON.parse(localStorage.getItem("rip_timers") || "[]"); } catch { return []; }
  });
  const [newTimerLabel, setNewTimerLabel] = useState("");
  const [showTimerInput, setShowTimerInput] = useState(false);
  const [detail, setDetail] = useState(null); // { title, headerColor, headerIcon, rows, actions }
  const [flashingSections, setFlashingSections] = useState({});
  const [flashColor, setFlashColor] = useState("#3b82f6"); // default blue, overridden by user chat_color

  // Load user's preferred highlight colour from UserPermission.chat_color
  useEffect(() => {
    if (!currentUser?.email) return;
    base44.entities.UserPermission.filter({ user_email: currentUser.email }).then(res => {
      if (res[0]?.chat_color) setFlashColor(res[0].chat_color);
    }).catch(() => {});
  }, [currentUser?.email]);

  // Track previous counts to detect new arrivals
  const prevCounts = useRef({ notifications: 0, lastCalls: 0, rmmAlerts: 0, securityAlerts: 0 });

  const triggerFlash = (key) => {
    setFlashingSections(prev => ({ ...prev, [key]: true }));
  };

  const clearFlash = (key) => {
    setFlashingSections(prev => ({ ...prev, [key]: false }));
  };

  useEffect(() => { localStorage.setItem("rip_timers", JSON.stringify(timers)); }, [timers]);

  // Monthly security reports waiting for review/sending (admins only; others can't read them).
  const [reportsToReview, setReportsToReview] = useState(0);
  useEffect(() => {
    if (currentUser?.role !== "admin") return;
    const load = () => base44.entities.SecurityReport.filter({ status: { $in: ["draft", "reviewed"] } }, "-period", 100)
      .then(r => setReportsToReview(r.length)).catch(() => {});
    const t = setTimeout(load, 3000);
    const unsub = base44.entities.SecurityReport.subscribe?.(load);
    return () => { clearTimeout(t); unsub?.(); };
  }, [currentUser?.role]);

  useEffect(() => {
    const load = async () => {
      if (!currentUser?.email) return;
      try {
        await new Promise(r => setTimeout(r, 1000)); // stagger away from app startup
        let data;
        if (notifScope === "mine") {
          data = await base44.entities.Notification.filter({ user_email: currentUser.email }, "-created_date", 50);
        } else {
          data = await base44.entities.Notification.list("-created_date", 100);
        }
        // Deduplicate: for inbound_sms and similar, keep only one per entity_id/message combo
        const seen = new Set();
        const deduped = data.filter(n => {
          if (n.acknowledged_by) return false;
          const key = n.entity_id ? `${n.type}:${n.entity_id}` : `${n.type}:${n.message}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }).slice(0, 20);
        const filtered = deduped;
        setNotifications(prev => {
          if (prev.length > 0 && filtered.length > prev.length) triggerFlash("notifications");
          else if (prev.length === 0 && filtered.length > 0 && prevCounts.current.notifications > 0) triggerFlash("notifications");
          prevCounts.current.notifications = filtered.length;
          return filtered;
        });
      } catch {}
    };
    load();
    const unsub = base44.entities.Notification.subscribe(load);
    return () => unsub();
  }, [currentUser?.email, notifScope]);

  useEffect(() => {
    const load = async () => {
      try {
        await new Promise(r => setTimeout(r, 1500));
        const data = await base44.entities.RMMAlert.list("-created_date", 100);
        const filtered = data.filter(a => a.status !== "resolved" && a.status !== "dismissed").slice(0, 10);
        setRmmAlerts(prev => {
          if (filtered.length > prev.length && prevCounts.current.rmmAlerts > 0) triggerFlash("rmmAlerts");
          prevCounts.current.rmmAlerts = filtered.length;
          return filtered;
        });
      } catch {}
    };
    load();
    const unsub = base44.entities.RMMAlert.subscribe(load);
    return () => unsub();
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        await new Promise(r => setTimeout(r, 2000));
        const data = await base44.entities.NetLockAlertFired.list("-created_date", 50);
        const filtered = data.filter(a => a.status !== "resolved").slice(0, 5);
        setSecurityAlerts(prev => {
          if (filtered.length > prev.length && prevCounts.current.securityAlerts > 0) triggerFlash("securityAlerts");
          prevCounts.current.securityAlerts = filtered.length;
          return filtered;
        });
      } catch {}
    };
    load();
    const unsub = base44.entities.NetLockAlertFired.subscribe(load);
    return () => unsub();
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        await new Promise(r => setTimeout(r, 2500));
        // Fetch pending incoming calls (CLIQueue) and completed calls (ClientCommsLog) in parallel
        const [pendingCalls, commsData] = await Promise.all([
          base44.entities.CLIQueue.filter({ status: "pending" }, "-created_date", 20).catch(() => []),
          base44.entities.ClientCommsLog.filter({ channel: "Phone Call" }, "-sent_at", 50),
        ]);

        // Convert pending CLIQueue records into call-log-like entries
        const pendingEntries = pendingCalls.map(q => ({
          id: q.id,
          from: q.from,
          client_id: null,
          contact_name: q.from,
          direction: "Inbound",
          sent_at: q.received_at || q.created_date,
          subject: "Incoming call…",
          body: null,
          call_duration: null,
          extension: null,
          _isPending: true,
        }));

        // Deduplicate completed calls by phone number — keep most recent per unique caller
        const seen = new Map();
        for (const log of commsData) {
          const key = log.call_ref || (log.subject || log.body || "").match(/(\+?[\d]{7,})/)?.[1] || log.id;
          if (!seen.has(key)) seen.set(key, log);
        }
        const completedDeduped = Array.from(seen.values()).slice(0, 5);

        // Pending calls appear at the top, then completed calls
        const deduped = [...pendingEntries, ...completedDeduped].slice(0, 8);
        setLastCalls(prev => {
          if (deduped.length > 0 && prev.length > 0 && deduped[0]?.id !== prev[0]?.id) triggerFlash("lastCalls");
          else if (deduped.length > prev.length && prevCounts.current.lastCalls > 0) triggerFlash("lastCalls");
          prevCounts.current.lastCalls = deduped.length;
          return deduped;
        });
      } catch {}
    };
    load();
    const unsub = base44.entities.CLIQueue.subscribe(load);
    return () => unsub();
  }, []);

  const addTimer = () => {
    const label = newTimerLabel.trim() || "Timer";
    setTimers(prev => [...prev, { id: Date.now(), label, startedAt: Date.now() }]);
    setNewTimerLabel("");
    setShowTimerInput(false);
  };

  const stopTimer = (id) => setTimers(prev => prev.filter(t => t.id !== id));

  const acknowledgeNotif = async (n) => {
    try {
      setNotifications(prev => {
        const next = prev.filter(x => x.id !== n.id);
        if (next.length === 0) clearFlash("notifications");
        return next;
      });
      await base44.functions.invoke('acknowledgeNotifications', {
        title: n.title,
        type: n.type,
        entity_id: n.entity_id || "",
      });
    } catch (err) {
      console.error('Failed to acknowledge notification:', err);
    }
  };

  // ── Detail builders ──────────────────────────────────────────────────────
  const openNotifDetail = (n) => setDetail({
    title: n.title,
    headerColor: "bg-blue-600",
    headerIcon: Bell,
    rows: [
      { label: "Message", value: n.message },
      { label: "Type", value: n.type },
      { label: "Time", value: timeAgo(n.created_date) },
    ],
    actions: [
      { label: "Dismiss", onClick: () => acknowledgeNotif(n) },
      ...(n.link ? [{ label: "Open →", primary: true, onClick: () => navigate(n.link) }] : [{ label: "View All →", primary: true, onClick: () => navigate("/notifications") }]),
    ],
  });

  const openCallDetail = (c, client) => setDetail({
    title: client ? (client.company_name || `${client.first_name || ""} ${client.last_name || ""}`.trim()) : (c.contact_name || "Unknown"),
    headerColor: c.direction === "Inbound" ? "bg-green-600" : "bg-blue-600",
    headerIcon: c.direction === "Inbound" ? PhoneIncoming : PhoneOutgoing,
    rows: [
      { label: "Direction", value: c.direction },
      { label: "Time", value: timeAgo(c.sent_at) },
      { label: "Duration", value: c.call_duration ? `${Math.floor(c.call_duration / 60)}m ${c.call_duration % 60}s` : null },
      { label: "Subject", value: c.subject },
      { label: "Notes", value: c.body },
      { label: "Extension", value: c.extension },
    ].filter(r => r.value),
    actions: client ? [{ label: "Open Client →", primary: true, onClick: () => navigate(`/clients/${client.id}`) }] : [],
  });

  const openRmmDetail = (a) => setDetail({
    title: a.device_name || a.node_id || "RMM Alert",
    headerColor: "bg-orange-500",
    headerIcon: Server,
    rows: [
      { label: "Alert", value: a.message || a.alert_type },
      { label: "Device", value: a.device_name },
      { label: "Node", value: a.node_id },
      { label: "Status", value: a.status },
      { label: "Time", value: timeAgo(a.created_date) },
    ].filter(r => r.value),
    actions: [{ label: "Open RMM →", primary: true, onClick: () => navigate("/rmm") }],
  });

  const openSecDetail = (a) => setDetail({
    title: a.device_name || a.node_id || "Security Alert",
    headerColor: "bg-red-600",
    headerIcon: ShieldAlert,
    rows: [
      { label: "Rule", value: a.rule_name },
      { label: "Message", value: a.message },
      { label: "Device", value: a.device_name },
      { label: "Node", value: a.node_id },
      { label: "Time", value: timeAgo(a.fired_at || a.created_date) },
    ].filter(r => r.value),
    actions: [{ label: "Open Security →", primary: true, onClick: () => navigate("/security") }],
  });

  const openTimerDetail = (t, elapsed) => {
    const h = Math.floor(elapsed / 3600);
    const m = Math.floor((elapsed % 3600) / 60);
    const s = elapsed % 60;
    const fmt = h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
    setDetail({
      title: t.label || "Timer",
      headerColor: "bg-purple-600",
      headerIcon: Timer,
      rows: [
        { label: "Elapsed", value: fmt },
        { label: "Started", value: timeAgo(t.startedAt) },
      ],
      actions: [{ label: "Stop Timer", onClick: () => stopTimer(t.id) }],
    });
  };

  const onDragEnd = (result) => {
    if (!result.destination) return;
    const { source, destination, draggableId } = result;

    const srcList = source.droppableId === "rip-bottom" ? [...pinnedBottom] : [...sectionOrder];
    const dstList = destination.droppableId === "rip-bottom" ? [...pinnedBottom] : [...sectionOrder];

    // Remove from source
    const srcIsSame = source.droppableId === destination.droppableId;
    if (srcIsSame) {
      srcList.splice(source.index, 1);
      srcList.splice(destination.index, 0, draggableId);
      if (source.droppableId === "rip-bottom") {
        setPinnedBottom(srcList);
      } else {
        setSectionOrder(srcList);
      }
    } else {
      // Cross-zone move
      const newSrc = source.droppableId === "rip-bottom" ? [...pinnedBottom] : [...sectionOrder];
      const newDst = destination.droppableId === "rip-bottom" ? [...pinnedBottom] : [...sectionOrder];
      newSrc.splice(source.index, 1);
      newDst.splice(destination.index, 0, draggableId);
      if (source.droppableId === "rip-bottom") {
        setPinnedBottom(newSrc);
        setSectionOrder(newDst);
      } else {
        setSectionOrder(newSrc);
        setPinnedBottom(newDst);
      }
    }
  };

  // Section content map
  const sectionContent = {
    notifications: (dragHandleProps) => (
      <Section key="notifications" icon={Bell} title="Notifications" count={notifications.length} color="text-blue-500"
        height={sectionHeights.notifications} onResize={h => setHeight("notifications", h)} dragHandleProps={dragHandleProps}
        flashing={flashingSections.notifications} flashColor={flashColor}>
        {notifications.length === 0 ? (
          <p className={`${fs.title} text-muted-foreground py-1`}>All clear</p>
        ) : (
          <div className="space-y-1.5">
            {notifications.map(n => (
              <div key={n.id} className="flex items-start gap-1.5 group cursor-pointer rounded hover:bg-muted/50 px-1 -mx-1 transition-colors"
                onDoubleClick={() => openNotifDetail(n)}>
                <div className="flex-1 min-w-0">
                  <p className={`${fs.title} font-medium text-foreground leading-tight truncate`}>{n.title}</p>
                  <p className={`${fs.body} text-muted-foreground truncate`}>{n.message}</p>
                  <p className={`${fs.body} text-muted-foreground`}>{timeAgo(n.created_date)}</p>
                </div>
                <button onClick={() => acknowledgeNotif(n)} className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-foreground flex-shrink-0">
                   <X className="h-3 w-3" />
                 </button>
              </div>
            ))}
            <button onClick={() => navigate("/notifications")} className={`${fs.body} text-primary hover:underline mt-1`}>View all →</button>
          </div>
        )}
      </Section>
    ),
    lastCalls: (dragHandleProps) => (
      <Section key="lastCalls" icon={PhoneIncoming} title="Last Calls" color="text-green-500"
        height={sectionHeights.lastCalls} onResize={h => setHeight("lastCalls", h)} dragHandleProps={dragHandleProps}
        flashing={flashingSections.lastCalls} flashColor={flashColor}>
        {lastCalls.length === 0 ? (
          <p className={`${fs.title} text-muted-foreground py-1`}>No recent calls</p>
        ) : (
          <div className="space-y-1.5">
            {lastCalls.map(c => {
              const client = c.client_id && c.client_id !== "unknown" ? clients.find(cl => cl.id === c.client_id) : null;
              const rawPhone = c.contact_name || client?.mobile || client?.phone || "";
              const callPhone = (e) => {
                e.stopPropagation();
                if (!rawPhone) return;
                // Rings out from the business mobile when click-to-call is set up (it logs the call);
                // otherwise opens this computer's dialler and logs it here as before.
                startCall(rawPhone, { clientId: client?.id, contactName: client ? (client.company_name || `${client.first_name || ""} ${client.last_name || ""}`.trim()) : undefined })
                  .then((viaPhone) => {
                    if (!viaPhone && client) logOutboundCall(client.id, rawPhone, client.company_name || `${client.first_name || ""} ${client.last_name || ""}`.trim());
                  });
              };
              return (
                <div key={c.id} className="flex items-start gap-1.5 cursor-pointer rounded hover:bg-muted/50 px-1 -mx-1 transition-colors"
                  onDoubleClick={() => openCallDetail(c, client)}>
                  <div className={`h-1.5 w-1.5 rounded-full mt-1.5 flex-shrink-0 ${c._isPending ? "bg-amber-500 animate-pulse" : c.direction === "Inbound" ? "bg-green-500" : "bg-blue-500"}`} />
                  <div className="flex-1 min-w-0">
                    <p className={`${fs.title} font-medium text-foreground truncate ${c._isPending ? "text-amber-600" : ""}`}>
                      {client ? (client.company_name || `${client.first_name || ""} ${client.last_name || ""}`.trim()) : (c.contact_name || "Unknown")}
                    </p>
                    {rawPhone && (
                      <p className={`${fs.body} text-muted-foreground cursor-pointer hover:text-primary`}
                        title="Double-click to call"
                        onDoubleClick={callPhone}>
                        {formatPhone(rawPhone)}
                      </p>
                    )}
                    <p className={`${fs.body} text-muted-foreground`}>{c._isPending ? "Ringing · " : `${c.direction} · `}{timeAgo(c.sent_at)}</p>
                  </div>
                  {client && (
                    <button onClick={() => navigate(`/clients/${client.id}`)} className="text-muted-foreground hover:text-foreground flex-shrink-0">
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Section>
    ),
    rmmAlerts: (dragHandleProps) => (
      <Section key="rmmAlerts" icon={Server} title="RMM Warnings" count={rmmAlerts.length} color="text-orange-500"
        height={sectionHeights.rmmAlerts} onResize={h => setHeight("rmmAlerts", h)} dragHandleProps={dragHandleProps}
        flashing={flashingSections.rmmAlerts} flashColor={flashColor}>
        {rmmAlerts.length === 0 ? (
          <div className="flex items-center gap-1.5 py-1">
            <CheckCircle2 className="h-3 w-3 text-green-500" />
            <p className={`${fs.title} text-muted-foreground`}>All systems OK</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {rmmAlerts.slice(0, 5).map(a => (
              <div key={a.id} className="flex items-start gap-1.5 cursor-pointer rounded hover:bg-muted/50 px-1 -mx-1 transition-colors"
                onDoubleClick={() => openRmmDetail(a)}>
                <AlertTriangle className="h-3 w-3 text-orange-500 flex-shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className={`${fs.title} font-medium text-foreground truncate`}>{a.device_name || a.node_id}</p>
                  <p className={`${fs.body} text-muted-foreground truncate`}>{a.message || a.alert_type}</p>
                </div>
              </div>
            ))}
            {rmmAlerts.length > 5 && (
              <button onClick={() => navigate("/rmm")} className={`${fs.body} text-primary hover:underline`}>+{rmmAlerts.length - 5} more →</button>
            )}
          </div>
        )}
      </Section>
    ),
    securityAlerts: (dragHandleProps) => (
      <Section key="securityAlerts" icon={ShieldAlert} title="Security Alerts" count={securityAlerts.length} color="text-red-500"
        height={sectionHeights.securityAlerts} onResize={h => setHeight("securityAlerts", h)} dragHandleProps={dragHandleProps}
        flashing={flashingSections.securityAlerts} flashColor={flashColor}>
        {securityAlerts.length === 0 ? (
          <div className="flex items-center gap-1.5 py-1">
            <CheckCircle2 className="h-3 w-3 text-green-500" />
            <p className={`${fs.title} text-muted-foreground`}>No active alerts</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {securityAlerts.map(a => (
              <div key={a.id} className="flex items-start gap-1.5 cursor-pointer rounded hover:bg-muted/50 px-1 -mx-1 transition-colors"
                onDoubleClick={() => openSecDetail(a)}>
                <ShieldAlert className="h-3 w-3 text-red-500 flex-shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className={`${fs.title} font-medium text-foreground truncate`}>{a.device_name || a.node_id}</p>
                  <p className={`${fs.body} text-muted-foreground truncate`}>{a.rule_name || a.message}</p>
                  <p className={`${fs.body} text-muted-foreground`}>{timeAgo(a.fired_at || a.created_date)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    ),
    timers: (dragHandleProps) => (
      <Section key="timers" icon={Timer} title="Timers" count={timers.length || undefined} color="text-purple-500"
        height={sectionHeights.timers} onResize={h => setHeight("timers", h)} dragHandleProps={dragHandleProps}>
        {timers.length === 0 && !showTimerInput && (
          <p className={`${fs.title} text-muted-foreground py-1`}>No active timers</p>
        )}
        {timers.map(t => <TimerItem key={t.id} timer={t} onStop={stopTimer} onDoubleClick={openTimerDetail} fs={fs} />)}
        {showTimerInput ? (
          <div className="flex items-center gap-1 mt-1">
            <input
              autoFocus
              className={`flex-1 ${fs.body} border border-border rounded px-1.5 py-0.5 bg-background text-foreground outline-none`}
              placeholder="Label..."
              value={newTimerLabel}
              onChange={e => setNewTimerLabel(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") addTimer(); if (e.key === "Escape") { setShowTimerInput(false); setNewTimerLabel(""); } }}
            />
            <button onClick={addTimer} className={`${fs.body} text-primary font-semibold hover:underline`}>Start</button>
          </div>
        ) : (
          <button onClick={() => setShowTimerInput(true)} className={`${fs.body} text-primary hover:underline mt-1`}>+ Start timer</button>
        )}
      </Section>
    ),
  };

  if (collapsed && !overlay) {
    return (
      <div className="flex flex-col items-center gap-3 py-3 px-1.5 bg-card border-l border-border w-10 flex-shrink-0">
        <button onClick={() => setCollapsed(false)} className="text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <IconBadge icon={Bell} count={notifications.length} color="text-blue-500" label="Notifications" onClick={() => setCollapsed(false)} />
        <IconBadge icon={PhoneIncoming} count={lastCalls.length} color="text-green-500" label="Recent Calls" onClick={() => setCollapsed(false)} />
        <IconBadge icon={Server} count={rmmAlerts.length} color="text-orange-500" label="RMM Alerts" onClick={() => setCollapsed(false)} />
        <IconBadge icon={ShieldAlert} count={securityAlerts.length} color="text-red-500" label="Security Alerts" onClick={() => setCollapsed(false)} />
        <IconBadge icon={Timer} count={timers.length} color="text-purple-500" label="Timers" onClick={() => setCollapsed(false)} />
      </div>
    );
  }

  return (
    <>
    <DetailPopup item={detail} onClose={() => setDetail(null)} onNavigate={navigate} />
    <div className="flex flex-col bg-card border-l border-border flex-shrink-0 overflow-hidden h-full relative" style={{ width }}> 
      {/* Left-edge resize handle */}
      {!overlay && <div
        onMouseDown={onResizeStart}
        className="absolute top-0 left-0 w-1.5 h-full cursor-ew-resize z-10 hover:bg-primary/30 transition-colors"
        title="Drag to resize"
      />}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border">
        <span className="text-xs font-semibold text-foreground">Info Panel</span>
        <div className="flex items-center gap-1.5">
          <div className="flex items-center bg-muted rounded overflow-hidden text-[10px] font-medium">
            <button
              onClick={() => setNotifScope("mine")}
              className={`px-1.5 py-0.5 transition-colors ${notifScope === "mine" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >Mine</button>
            <button
              onClick={() => setNotifScope("all")}
              className={`px-1.5 py-0.5 transition-colors ${notifScope === "all" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >All</button>
          </div>
          <button onClick={() => (overlay ? onClose?.() : setCollapsed(true))} className="text-muted-foreground hover:text-foreground p-1 -m-1" title={overlay ? "Close" : "Collapse"}>
            {overlay ? <X className="h-5 w-5" /> : <ChevronRight className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {reportsToReview > 0 && (
        <button onClick={() => navigate("/security-posture?tab=reports")}
          className="mx-2 mt-2 flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-left text-[11px] text-amber-700 dark:text-amber-300 hover:bg-amber-500/20">
          <ShieldAlert className="h-3.5 w-3.5 flex-shrink-0" />
          <span><strong>{reportsToReview}</strong> security report{reportsToReview === 1 ? "" : "s"} to review</span>
        </button>
      )}

      <DragDropContext onDragEnd={onDragEnd}>
        {/* Scrollable top zone */}
        <Droppable droppableId="rip-sections">
          {(provided) => (
            <div
              ref={provided.innerRef}
              {...provided.droppableProps}
              className="flex-1 overflow-y-auto min-h-0"
            >
              {sectionOrder.filter(k => !pinnedBottom.includes(k)).map((key, index) => (
                <Draggable key={key} draggableId={key} index={index}>
                  {(drag, snapshot) => (
                    <div
                      ref={drag.innerRef}
                      {...drag.draggableProps}
                      className={snapshot.isDragging ? "opacity-80 shadow-lg" : ""}
                    >
                      {sectionContent[key]?.(drag.dragHandleProps)}
                    </div>
                  )}
                </Draggable>
              ))}
              {provided.placeholder}
            </div>
          )}
        </Droppable>

        {/* Pinned-to-bottom zone */}
        <Droppable droppableId="rip-bottom">
          {(provided, snapshot) => (
            <div
              ref={provided.innerRef}
              {...provided.droppableProps}
              className={`flex-shrink-0 border-t-2 ${snapshot.isDraggingOver ? "border-primary bg-primary/5" : "border-border"} transition-colors`}
              style={{ minHeight: pinnedBottom.length === 0 ? 28 : undefined }}
            >
              {pinnedBottom.length === 0 && !snapshot.isDraggingOver && (
                <div className="flex items-center justify-center h-7">
                  <span className="text-[9px] text-muted-foreground">↓ drag here to pin</span>
                </div>
              )}
              {pinnedBottom.map((key, index) => (
                <Draggable key={key} draggableId={key} index={index}>
                  {(drag, snapshot) => (
                    <div
                      ref={drag.innerRef}
                      {...drag.draggableProps}
                      className={snapshot.isDragging ? "opacity-80 shadow-lg" : ""}
                    >
                      {sectionContent[key]?.(drag.dragHandleProps)}
                    </div>
                  )}
                </Draggable>
              ))}
              {provided.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>
    </div>
    </>
  );
}

function IconBadge({ icon: Icon, count, color, label, onClick }) {
  return (
    <button
      onClick={onClick}
      className="relative flex items-center justify-center group"
    >
      <Icon className={`h-4 w-4 ${color}`} />
      {count > 0 && (
        <span className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-[9px] font-bold rounded-full min-w-[14px] h-3.5 flex items-center justify-center px-0.5">
          {count > 9 ? "9+" : count}
        </span>
      )}
      {label && (
        <div className="absolute right-full mr-2 top-1/2 -translate-y-1/2 bg-foreground text-background text-xs px-2.5 py-1 rounded shadow-lg pointer-events-none whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity z-[9999]">
          {label}{count > 0 ? ` (${count})` : ""}
        </div>
      )}
    </button>
  );
}
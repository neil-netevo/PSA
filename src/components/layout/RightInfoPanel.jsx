import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Link, useNavigate } from "react-router-dom";
import {
  ChevronRight, ChevronLeft, PhoneIncoming, Bell, Server,
  ShieldAlert, MessageSquare, Timer, X, Clock, Wifi, WifiOff,
  AlertTriangle, CheckCircle2, User, Ticket, ExternalLink
} from "lucide-react";
import { ticketWindowStore } from "@/lib/ticketWindowStore";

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

// ── Section wrapper ────────────────────────────────────────────────────────
function Section({ icon: Icon, title, count, color = "text-muted-foreground", children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-border last:border-0">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-2 px-3 py-2 hover:bg-muted/50 transition-colors text-left"
      >
        <Icon className={`h-3.5 w-3.5 flex-shrink-0 ${color}`} />
        <span className="flex-1 text-xs font-semibold text-foreground">{title}</span>
        {count != null && count > 0 && (
          <span className={`text-[10px] font-bold rounded-full min-w-[18px] h-4 flex items-center justify-center px-1 ${color.replace("text-", "bg-").replace("600", "100").replace("500", "100")} ${color}`}>
            {count}
          </span>
        )}
        <ChevronRight className={`h-3 w-3 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && <div className="px-3 pb-2">{children}</div>}
    </div>
  );
}

// ── Timer item ─────────────────────────────────────────────────────────────
function TimerItem({ timer, onStop }) {
  const [elapsed, setElapsed] = useState(Math.floor((Date.now() - timer.startedAt) / 1000));
  useEffect(() => {
    const iv = setInterval(() => setElapsed(Math.floor((Date.now() - timer.startedAt) / 1000)), 1000);
    return () => clearInterval(iv);
  }, [timer.startedAt]);
  const h = Math.floor(elapsed / 3600);
  const m = Math.floor((elapsed % 3600) / 60);
  const s = elapsed % 60;
  const fmt = h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
  return (
    <div className="flex items-center gap-2 py-1">
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-foreground truncate">{timer.label || "Timer"}</p>
        <p className="text-[11px] font-mono text-green-600 font-bold">{fmt}</p>
      </div>
      <button onClick={() => onStop(timer.id)} className="text-muted-foreground hover:text-destructive"><X className="h-3 w-3" /></button>
    </div>
  );
}

export default function RightInfoPanel({ clients = [], currentUser }) {
  const [collapsed, setCollapsed] = useState(false);
  const navigate = useNavigate();

  // ── Data state ─────────────────────────────────────────────────────────
  const [notifications, setNotifications] = useState([]);
  const [rmmAlerts, setRmmAlerts] = useState([]);
  const [securityAlerts, setSecurityAlerts] = useState([]);
  const [lastCalls, setLastCalls] = useState([]);
  const [timers, setTimers] = useState(() => {
    try { return JSON.parse(localStorage.getItem("rip_timers") || "[]"); } catch { return []; }
  });
  const [newTimerLabel, setNewTimerLabel] = useState("");
  const [showTimerInput, setShowTimerInput] = useState(false);
  const [tick, setTick] = useState(0); // force re-render for timeAgo

  // Persist timers
  useEffect(() => { localStorage.setItem("rip_timers", JSON.stringify(timers)); }, [timers]);

  // Tick every 30s for timeAgo updates
  useEffect(() => { const iv = setInterval(() => setTick(t => t + 1), 30000); return () => clearInterval(iv); }, []);

  useEffect(() => {
    // Load notifications
    const loadNotifs = async () => {
      try {
        const data = await base44.entities.Notification.list("-created_date", 50);
        setNotifications(data.filter(n => !n.acknowledged_by).slice(0, 10));
      } catch {}
    };
    loadNotifs();
    const unsub = base44.entities.Notification.subscribe(loadNotifs);
    return () => unsub();
  }, []);

  useEffect(() => {
    // Load RMM alerts
    const loadRMM = async () => {
      try {
        const data = await base44.entities.RMMAlert.list("-created_date", 100);
        setRmmAlerts(data.filter(a => a.status !== "resolved" && a.status !== "dismissed").slice(0, 10));
      } catch {}
    };
    loadRMM();
  }, []);

  useEffect(() => {
    // Load security / NetLock alerts
    const loadSec = async () => {
      try {
        const data = await base44.entities.NetLockAlertFired.list("-created_date", 50);
        setSecurityAlerts(data.filter(a => a.status !== "resolved").slice(0, 5));
      } catch {}
    };
    loadSec();
  }, []);

  useEffect(() => {
    // Load last 5 calls
    const loadCalls = async () => {
      try {
        const data = await base44.entities.ClientCommsLog.filter({ channel: "Phone Call" }, "-sent_at", 5);
        setLastCalls(data);
      } catch {}
    };
    loadCalls();
    const unsub = base44.entities.CLIQueue.subscribe(loadCalls);
    return () => unsub();
  }, []);

  const addTimer = () => {
    const label = newTimerLabel.trim() || "Timer";
    setTimers(prev => [...prev, { id: Date.now(), label, startedAt: Date.now() }]);
    setNewTimerLabel("");
    setShowTimerInput(false);
  };

  const stopTimer = (id) => setTimers(prev => prev.filter(t => t.id !== id));

  const acknowledgeNotif = async (id) => {
    try {
      await base44.entities.Notification.update(id, { acknowledged_by: currentUser?.email || "user" });
      setNotifications(prev => prev.filter(n => n.id !== id));
    } catch {}
  };

  // Collapsed state — just show a narrow strip with icons + counts
  if (collapsed) {
    return (
      <div className="flex flex-col items-center gap-3 py-3 px-1.5 bg-card border-l border-border w-10 flex-shrink-0">
        <button onClick={() => setCollapsed(false)} className="text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <IconBadge icon={Bell} count={notifications.length} color="text-blue-500" onClick={() => setCollapsed(false)} />
        <IconBadge icon={PhoneIncoming} count={lastCalls.length} color="text-green-500" onClick={() => setCollapsed(false)} />
        <IconBadge icon={Server} count={rmmAlerts.length} color="text-orange-500" onClick={() => setCollapsed(false)} />
        <IconBadge icon={ShieldAlert} count={securityAlerts.length} color="text-red-500" onClick={() => setCollapsed(false)} />
        <IconBadge icon={Timer} count={timers.length} color="text-purple-500" onClick={() => setCollapsed(false)} />
      </div>
    );
  }

  return (
    <div className="flex flex-col bg-card border-l border-border w-56 flex-shrink-0 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border">
        <span className="text-xs font-semibold text-foreground">Info Panel</span>
        <button onClick={() => setCollapsed(true)} className="text-muted-foreground hover:text-foreground">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">

        {/* ── Notifications ─────────────────────────────────────────────── */}
        <Section icon={Bell} title="Notifications" count={notifications.length} color="text-blue-500">
          {notifications.length === 0 ? (
            <p className="text-[11px] text-muted-foreground py-1">All clear</p>
          ) : (
            <div className="space-y-1.5">
              {notifications.map(n => (
                <div key={n.id} className="flex items-start gap-1.5 group">
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-medium text-foreground leading-tight truncate">{n.title}</p>
                    <p className="text-[10px] text-muted-foreground truncate">{n.message}</p>
                    <p className="text-[10px] text-muted-foreground">{timeAgo(n.created_date)}</p>
                  </div>
                  <button onClick={() => acknowledgeNotif(n.id)} className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-foreground flex-shrink-0">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <button onClick={() => navigate("/notifications")} className="text-[10px] text-primary hover:underline mt-1">View all →</button>
            </div>
          )}
        </Section>

        {/* ── Last Calls ─────────────────────────────────────────────────── */}
        <Section icon={PhoneIncoming} title="Last Calls" color="text-green-500">
          {lastCalls.length === 0 ? (
            <p className="text-[11px] text-muted-foreground py-1">No recent calls</p>
          ) : (
            <div className="space-y-1.5">
              {lastCalls.map(c => {
                const client = c.client_id && c.client_id !== "unknown" ? clients.find(cl => cl.id === c.client_id) : null;
                return (
                  <div key={c.id} className="flex items-start gap-1.5">
                    <div className={`h-1.5 w-1.5 rounded-full mt-1.5 flex-shrink-0 ${c.direction === "Inbound" ? "bg-green-500" : "bg-blue-500"}`} />
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-medium text-foreground truncate">
                        {client ? (client.company_name || `${client.first_name || ""} ${client.last_name || ""}`.trim()) : (c.contact_name || "Unknown")}
                      </p>
                      <p className="text-[10px] text-muted-foreground">{c.direction} · {timeAgo(c.sent_at)}</p>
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

        {/* ── RMM Alerts ─────────────────────────────────────────────────── */}
        <Section icon={Server} title="RMM Warnings" count={rmmAlerts.length} color="text-orange-500">
          {rmmAlerts.length === 0 ? (
            <div className="flex items-center gap-1.5 py-1">
              <CheckCircle2 className="h-3 w-3 text-green-500" />
              <p className="text-[11px] text-muted-foreground">All systems OK</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {rmmAlerts.slice(0, 5).map(a => (
                <div key={a.id} className="flex items-start gap-1.5">
                  <AlertTriangle className="h-3 w-3 text-orange-500 flex-shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-medium text-foreground truncate">{a.device_name || a.node_id}</p>
                    <p className="text-[10px] text-muted-foreground truncate">{a.message || a.alert_type}</p>
                  </div>
                </div>
              ))}
              {rmmAlerts.length > 5 && (
                <button onClick={() => navigate("/rmm")} className="text-[10px] text-primary hover:underline">+{rmmAlerts.length - 5} more →</button>
              )}
            </div>
          )}
        </Section>

        {/* ── Security / NetLock Alerts ──────────────────────────────────── */}
        <Section icon={ShieldAlert} title="Security Alerts" count={securityAlerts.length} color="text-red-500">
          {securityAlerts.length === 0 ? (
            <div className="flex items-center gap-1.5 py-1">
              <CheckCircle2 className="h-3 w-3 text-green-500" />
              <p className="text-[11px] text-muted-foreground">No active alerts</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {securityAlerts.map(a => (
                <div key={a.id} className="flex items-start gap-1.5">
                  <ShieldAlert className="h-3 w-3 text-red-500 flex-shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-medium text-foreground truncate">{a.device_name || a.node_id}</p>
                    <p className="text-[10px] text-muted-foreground truncate">{a.rule_name || a.message}</p>
                    <p className="text-[10px] text-muted-foreground">{timeAgo(a.fired_at || a.created_date)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>

        {/* ── Timers ─────────────────────────────────────────────────────── */}
        <Section icon={Timer} title="Timers" count={timers.length || undefined} color="text-purple-500" defaultOpen={true}>
          {timers.length === 0 && !showTimerInput && (
            <p className="text-[11px] text-muted-foreground py-1">No active timers</p>
          )}
          {timers.map(t => <TimerItem key={t.id} timer={t} onStop={stopTimer} />)}
          {showTimerInput ? (
            <div className="flex items-center gap-1 mt-1">
              <input
                autoFocus
                className="flex-1 text-xs border border-border rounded px-1.5 py-0.5 bg-background text-foreground outline-none"
                placeholder="Label..."
                value={newTimerLabel}
                onChange={e => setNewTimerLabel(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") addTimer(); if (e.key === "Escape") { setShowTimerInput(false); setNewTimerLabel(""); } }}
              />
              <button onClick={addTimer} className="text-[10px] text-primary font-semibold hover:underline">Start</button>
            </div>
          ) : (
            <button onClick={() => setShowTimerInput(true)} className="text-[10px] text-primary hover:underline mt-1">+ Start timer</button>
          )}
        </Section>

      </div>
    </div>
  );
}

function IconBadge({ icon: Icon, count, color, onClick }) {
  return (
    <button onClick={onClick} className="relative flex items-center justify-center">
      <Icon className={`h-4 w-4 ${color}`} />
      {count > 0 && (
        <span className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-[9px] font-bold rounded-full min-w-[14px] h-3.5 flex items-center justify-center px-0.5">
          {count > 9 ? "9+" : count}
        </span>
      )}
    </button>
  );
}
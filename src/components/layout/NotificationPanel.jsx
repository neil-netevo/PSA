import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Bell, Check, CheckCheck, Ticket, AlertTriangle, MessageSquare, Monitor, Info, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDistanceToNow } from "date-fns";

const TYPE_CONFIG = {
  ticket_assigned: { icon: Ticket,        color: "text-blue-500",   bg: "bg-blue-500/10" },
  sla_breach:      { icon: AlertTriangle, color: "text-red-500",    bg: "bg-red-500/10" },
  system_alert:    { icon: AlertTriangle, color: "text-orange-500", bg: "bg-orange-500/10" },
  inbound_sms:     { icon: MessageSquare, color: "text-amber-500",  bg: "bg-amber-500/10" },
  client_chat:     { icon: MessageSquare, color: "text-green-500",  bg: "bg-green-500/10" },
  rmm_alert:       { icon: Monitor,       color: "text-purple-500", bg: "bg-purple-500/10" },
  general:         { icon: Info,          color: "text-muted-foreground", bg: "bg-muted" },
};

export default function NotificationPanel({ userEmail, anchor = "right", onClose }) {
  const [notifications, setNotifications] = useState([]);
  const panelRef = useRef(null);
  const navigate = useNavigate();
  const loadTimeoutRef = useRef(null);

  const load = async () => {
    try {
      const data = await base44.entities.Notification.list("-created_date", 100);
      const unacknowledged = data.filter(n => !n.acknowledged_by);
      // Deduplicate: group by title+type, keep the most recent, attach a count
      const seen = new Map();
      unacknowledged.forEach(n => {
        const key = `${n.type}__${n.title}__${n.entity_id || ""}`;
        if (!seen.has(key)) {
          seen.set(key, { ...n, _dupCount: 1 });
        } else {
          seen.get(key)._dupCount += 1;
        }
      });
      setNotifications([...seen.values()]);
    } catch (error) {
      if (!error.message?.includes('Rate limit')) console.error(error);
    }
  };

  const debouncedLoad = () => {
    if (loadTimeoutRef.current) clearTimeout(loadTimeoutRef.current);
    loadTimeoutRef.current = setTimeout(load, 10000);
  };

  useEffect(() => {
    load();
    const unsub = base44.entities.Notification.subscribe(debouncedLoad);
    return () => {
      unsub();
      if (loadTimeoutRef.current) clearTimeout(loadTimeoutRef.current);
    };
  }, [userEmail]);

  useEffect(() => {
    const handler = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        onClose?.();
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  const unreadCount = notifications.filter(n => !n.is_read).length;

  const markRead = async (n, e) => {
    e?.stopPropagation();
    await base44.entities.Notification.update(n.id, { is_read: true });
    setNotifications(prev => prev.map(x => x.id === n.id ? { ...x, is_read: true } : x));
  };

  const markAllRead = async () => {
    const unread = notifications.filter(n => !n.is_read);
    for (let i = 0; i < unread.length; i += 2) {
      const batch = unread.slice(i, i + 2);
      await Promise.all(batch.map(n => base44.entities.Notification.update(n.id, { is_read: true }).catch(() => {})));
      if (i + 2 < unread.length) await new Promise(resolve => setTimeout(resolve, 500));
    }
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
  };

  const handleClick = async (n) => {
    if (!n.is_read) await markRead(n);
    if (n.link) { navigate(n.link); onClose?.(); }
  };

  const acknowledge = async (n, e) => {
    e?.stopPropagation();
    const by = userEmail || "unknown";
    const all = await base44.entities.Notification.list("-created_date", 500);
    const matching = all.filter(x =>
      !x.acknowledged_by &&
      x.title === n.title &&
      x.type === n.type &&
      (x.entity_id || "") === (n.entity_id || "")
    );
    for (let i = 0; i < matching.length; i += 3) {
      const batch = matching.slice(i, i + 3);
      await Promise.all(batch.map(x =>
        base44.entities.Notification.update(x.id, { acknowledged_by: by, is_read: true }).catch(() => {})
      ));
      if (i + 3 < matching.length) await new Promise(resolve => setTimeout(resolve, 300));
    }
    setNotifications(prev => prev.filter(x => x.id !== n.id));
  };

  const acknowledgeAll = async () => {
    const by = userEmail || "unknown";
    const all = await base44.entities.Notification.list("-created_date", 500);
    const unacknowledged = all.filter(n => !n.acknowledged_by);
    for (let i = 0; i < unacknowledged.length; i += 3) {
      const batch = unacknowledged.slice(i, i + 3);
      await Promise.all(batch.map(x =>
        base44.entities.Notification.update(x.id, { acknowledged_by: by, is_read: true }).catch(() => {})
      ));
      if (i + 3 < unacknowledged.length) await new Promise(resolve => setTimeout(resolve, 300));
    }
    setNotifications([]);
  };

  return (
    <div 
      ref={panelRef} 
      className={`absolute ${anchor === "right" ? "right-0" : "left-0"} ${anchor === "left" ? "bottom-full mb-2" : "top-full mt-2"} w-96 bg-card border border-border rounded-xl shadow-2xl z-[9999] flex flex-col max-h-[520px]`}
      style={{ [anchor]: 0 }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-muted-foreground" />
          <span className="font-semibold text-sm text-foreground">Notifications</span>
          {unreadCount > 0 && (
            <span className="bg-primary text-primary-foreground text-[10px] font-bold rounded-full px-1.5 py-0.5">{unreadCount}</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {unreadCount > 0 && (
            <button onClick={markAllRead} className="flex items-center gap-1 text-xs text-primary hover:underline">
              <CheckCheck className="h-3 w-3" /> Mark all read
            </button>
          )}
          {notifications.length > 0 && (
            <button onClick={acknowledgeAll} className="flex items-center gap-1 text-xs text-red-500 hover:underline">
              <X className="h-3 w-3" /> Clear all
            </button>
          )}
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto divide-y divide-border">
        {notifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
            <Bell className="h-8 w-8 mb-2 opacity-30" />
            <p className="text-sm">No notifications</p>
          </div>
        ) : (
          notifications.map(n => {
            const cfg = TYPE_CONFIG[n.type] || TYPE_CONFIG.general;
            const Icon = cfg.icon;
            return (
              <div
                key={n.id}
                onClick={() => handleClick(n)}
                className={`flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-muted/60 transition-colors group ${!n.is_read ? "bg-primary/5" : ""}`}
              >
                <div className={`h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 ${cfg.bg}`}>
                  <Icon className={`h-4 w-4 ${cfg.color}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className={`text-sm font-medium leading-tight truncate ${!n.is_read ? "text-foreground" : "text-muted-foreground"}`}>
                      {n.title}
                      {n._dupCount > 1 && (
                        <span className="ml-1.5 text-[10px] font-bold bg-muted text-muted-foreground rounded-full px-1.5 py-0.5">{n._dupCount}x</span>
                      )}
                    </p>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      {!n.is_read && (
                        <button onClick={(e) => markRead(n, e)} title="Mark read"
                          className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-primary transition-opacity">
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button onClick={(e) => acknowledge(n, e)} title="Acknowledge (clears for everyone)"
                        className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-red-500 transition-opacity">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.message}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    {formatDistanceToNow(new Date(n.created_date), { addSuffix: true })}
                  </p>
                </div>
                {!n.is_read && <div className="w-2 h-2 rounded-full bg-primary flex-shrink-0 mt-2" />}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
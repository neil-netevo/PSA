import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Bell, Check, CheckCheck, Ticket, AlertTriangle, MessageSquare, Monitor, Info, X, Filter, Trash2, Eye, RefreshCw, ChevronUp, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { format, formatDistanceToNow } from "date-fns";

const TYPE_CONFIG = {
  ticket_assigned: { icon: Ticket, color: "text-blue-500", bg: "bg-blue-500/10", label: "Ticket Assigned" },
  sla_breach: { icon: AlertTriangle, color: "text-red-500", bg: "bg-red-500/10", label: "SLA Breach" },
  system_alert: { icon: AlertTriangle, color: "text-orange-500", bg: "bg-orange-500/10", label: "System Alert" },
  inbound_sms: { icon: MessageSquare, color: "text-amber-500", bg: "bg-amber-500/10", label: "Inbound SMS" },
  client_chat: { icon: MessageSquare, color: "text-green-500", bg: "bg-green-500/10", label: "Client Chat" },
  rmm_alert: { icon: Monitor, color: "text-purple-500", bg: "bg-purple-500/10", label: "RMM Alert" },
  general: { icon: Info, color: "text-muted-foreground", bg: "bg-muted", label: "General" },
};

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState("all");
  const [filterStatus, setFilterStatus] = useState("unacknowledged");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedNotif, setSelectedNotif] = useState(null);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [currentUser, setCurrentUser] = useState(null);
  const [userFilter, setUserFilter] = useState("all"); // "all" | "mine" | email
  const [sortField, setSortField] = useState("created_date");
  const [sortDir, setSortDir] = useState("desc");

  const loadNotifications = async () => {
    try {
      const data = await base44.entities.Notification.list("-created_date", 200);
      // Client-side dedup: keep only one per (title + created_date truncated to the minute)
      const seen = new Set();
      const deduped = data.filter(n => {
        const minute = n.created_date ? new Date(n.created_date).toISOString().slice(0, 16) : '';
        const key = `${n.title}||${minute}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      setNotifications(deduped);
    } catch (error) {
      if (!error.message?.includes('Rate limit')) console.error("Failed to load notifications:", error);
    } finally {
      setLoading(false);
    }
  };

  // Rate-limited reload to prevent 429 errors
  const loadTimeoutRef = useRef(null);
  const debouncedLoad = () => {
    if (loadTimeoutRef.current) clearTimeout(loadTimeoutRef.current);
    loadTimeoutRef.current = setTimeout(loadNotifications, 1500);
  };

  useEffect(() => {
    base44.auth.me().then(u => setCurrentUser(u)).catch(() => {});
  }, []);

  useEffect(() => {
    loadNotifications();
    // Silently run backend dedup on load to clean the DB
    base44.functions.invoke('deduplicateNotifications', {}).catch(() => {});
    const unsub = base44.entities.Notification.subscribe(debouncedLoad);
    return () => {
      unsub();
      if (loadTimeoutRef.current) clearTimeout(loadTimeoutRef.current);
    };
  }, []);

  const filteredNotifications = notifications.filter(n => {
    const typeMatch = filterType === "all" || n.type === filterType;
    const statusMatch = filterStatus === "all" || 
      (filterStatus === "read" && n.is_read) ||
      (filterStatus === "unread" && !n.is_read) ||
      (filterStatus === "acknowledged" && n.acknowledged_by) ||
      (filterStatus === "unacknowledged" && !n.acknowledged_by);
    const searchMatch = !searchTerm || 
      n.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      n.message?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      n.user_email?.toLowerCase().includes(searchTerm.toLowerCase());
    const userMatch = userFilter === "all" || 
      (userFilter === "mine" ? n.user_email === currentUser?.email : n.user_email === userFilter);
    return typeMatch && statusMatch && searchMatch && userMatch;
  }).sort((a, b) => {
    const av = a[sortField] ?? "";
    const bv = b[sortField] ?? "";
    return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
  });

  const handleSort = (field) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("desc"); }
  };

  const SortIcon = ({ field }) => sortField === field
    ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3 inline ml-1" /> : <ChevronDown className="h-3 w-3 inline ml-1" />)
    : <ChevronUp className="h-3 w-3 inline ml-1 opacity-20" />;

  const acknowledge = async (n, e) => {
    e?.stopPropagation();
    await base44.entities.Notification.update(n.id, { acknowledged_by: "support@clickit-uk.com", is_read: true });
  };

  const acknowledgeAll = async () => {
    const unacknowledged = notifications.filter(n => !n.acknowledged_by);
    for (let i = 0; i < unacknowledged.length; i += 3) {
      const batch = unacknowledged.slice(i, i + 3);
      await Promise.all(batch.map(n => 
        base44.entities.Notification.update(n.id, { acknowledged_by: "support@clickit-uk.com", is_read: true }).catch(() => {})
      ));
      if (i + 3 < unacknowledged.length) {
        await new Promise(resolve => setTimeout(resolve, 400));
      }
    }
    await new Promise(resolve => setTimeout(resolve, 500));
    loadNotifications();
  };

  const markAllRead = async () => {
    const unread = notifications.filter(n => !n.is_read);
    for (let i = 0; i < unread.length; i += 3) {
      const batch = unread.slice(i, i + 3);
      await Promise.all(batch.map(n => 
        base44.entities.Notification.update(n.id, { is_read: true }).catch(() => {})
      ));
      if (i + 3 < unread.length) {
        await new Promise(resolve => setTimeout(resolve, 400));
      }
    }
    await new Promise(resolve => setTimeout(resolve, 500));
    loadNotifications();
  };

  const deleteNotification = async (n, e) => {
    e?.stopPropagation();
    const filter = { title: n.title, type: n.type };
    if (n.entity_id) filter.entity_id = n.entity_id;
    await base44.entities.Notification.deleteMany(filter);
    loadNotifications();
  };

  const deleteAllAcknowledged = async () => {
    const acknowledged = notifications.filter(n => n.acknowledged_by);
    if (acknowledged.length === 0) return;
    if (!confirm(`Delete ${acknowledged.length} acknowledged notifications?`)) return;
    for (let i = 0; i < acknowledged.length; i += 3) {
      const batch = acknowledged.slice(i, i + 3);
      await Promise.all(batch.map(n => base44.entities.Notification.delete(n.id).catch(() => {})));
      if (i + 3 < acknowledged.length) {
        await new Promise(resolve => setTimeout(resolve, 400));
      }
    }
    await new Promise(resolve => setTimeout(resolve, 500));
    loadNotifications();
  };

  const toggleSelect = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredNotifications.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredNotifications.map(n => n.id)));
    }
  };

  const bulkMarkRead = async () => {
    const ids = [...selectedIds];
    for (let i = 0; i < ids.length; i += 3) {
      const batch = ids.slice(i, i + 3);
      await Promise.all(batch.map(id => 
        base44.entities.Notification.update(id, { is_read: true }).catch(() => {})
      ));
      if (i + 3 < ids.length) {
        await new Promise(resolve => setTimeout(resolve, 400));
      }
    }
    setSelectedIds(new Set());
    await new Promise(resolve => setTimeout(resolve, 500));
    loadNotifications();
  };

  const bulkAcknowledge = async () => {
    const ids = [...selectedIds];
    for (let i = 0; i < ids.length; i += 3) {
      const batch = ids.slice(i, i + 3);
      await Promise.all(batch.map(id => 
        base44.entities.Notification.update(id, { acknowledged_by: "support@clickit-uk.com", is_read: true }).catch(() => {})
      ));
      if (i + 3 < ids.length) {
        await new Promise(resolve => setTimeout(resolve, 400));
      }
    }
    setSelectedIds(new Set());
    await new Promise(resolve => setTimeout(resolve, 500));
    loadNotifications();
  };

  const bulkDelete = async () => {
    if (!confirm(`Delete ${selectedIds.size} selected notifications?`)) return;
    const ids = [...selectedIds];
    for (let i = 0; i < ids.length; i += 3) {
      const batch = ids.slice(i, i + 3);
      await Promise.all(batch.map(id => base44.entities.Notification.delete(id).catch(() => {})));
      if (i + 3 < ids.length) {
        await new Promise(resolve => setTimeout(resolve, 400));
      }
    }
    setSelectedIds(new Set());
    await new Promise(resolve => setTimeout(resolve, 500));
    loadNotifications();
  };

  const clearResolvedTicketNotifications = async () => {
    if (!confirm('Clear all notifications for resolved tickets?')) return;
    try {
      const result = await base44.functions.invoke('clearResolvedTicketNotifications', {});
      const clearedCount = result.data.cleared || 0;
      // If backend didn't batch, do it client-side for large counts
      if (clearedCount > 10) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      await loadNotifications();
      alert(result.data.message || `Cleared ${clearedCount} notifications`);
    } catch (error) {
      alert('Failed to clear notifications: ' + error.message);
    }
  };

  const navigate = useNavigate();

  const getNavigationPath = (n) => {
    // Use the explicit link field if set
    if (n.link) return n.link;
    // Derive from entity_type + entity_id
    if (n.entity_id) {
      if (n.entity_type === "Ticket") return `/tickets/${n.entity_id}`;
      if (n.entity_type === "Invoice") return `/invoices/${n.entity_id}`;
      if (n.entity_type === "Client") return `/clients/${n.entity_id}`;
      if (n.entity_type === "Quote") return `/quote/${n.entity_id}`;
    }
    // Fallback by notification type
    if (n.type === "ticket_assigned" || n.type === "sla_breach") return "/tickets";
    if (n.type === "inbound_sms" || n.type === "client_chat") return "/clients";
    if (n.type === "rmm_alert") return "/rmm";
    return null;
  };

  const handleClick = async (n) => {
    setSelectedNotif(n);
    if (!n.is_read) {
      base44.entities.Notification.update(n.id, { is_read: true }).catch(() => {});
    }
  };

  const handleDoubleClick = async (n) => {
    const path = getNavigationPath(n);
    if (!n.is_read) {
      base44.entities.Notification.update(n.id, { is_read: true }).catch(() => {});
    }
    if (path) navigate(path);
  };

  const stats = {
    total: notifications.length,
    unread: notifications.filter(n => !n.is_read).length,
    unacknowledged: notifications.filter(n => !n.acknowledged_by).length,
    byType: Object.keys(TYPE_CONFIG).reduce((acc, type) => {
      acc[type] = notifications.filter(n => n.type === type).length;
      return acc;
    }, {})
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
              <Bell className="h-5 w-5 text-blue-500" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-foreground">Notifications</h1>
              <p className="text-sm text-muted-foreground">Monitor all system and staff notifications</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {selectedIds.size > 0 && (
              <>
                <Button variant="outline" onClick={bulkMarkRead}>
                  <CheckCheck className="h-4 w-4 mr-2" /> Mark Read ({selectedIds.size})
                </Button>
                <Button variant="outline" onClick={bulkAcknowledge}>
                  <Check className="h-4 w-4 mr-2" /> Acknowledge ({selectedIds.size})
                </Button>
                <Button variant="outline" onClick={bulkDelete}>
                  <Trash2 className="h-4 w-4 mr-2" /> Delete ({selectedIds.size})
                </Button>
              </>
            )}
            <Button variant="outline" onClick={markAllRead} disabled={stats.unread === 0}>
              <CheckCheck className="h-4 w-4 mr-2" /> Mark All Read
            </Button>
            <Button variant="outline" onClick={acknowledgeAll} disabled={stats.unacknowledged === 0}>
              <Check className="h-4 w-4 mr-2" /> Acknowledge All
            </Button>
            <Button variant="outline" onClick={deleteAllAcknowledged} disabled={stats.unacknowledged === stats.total}>
              <Trash2 className="h-4 w-4 mr-2" /> Clear Acknowledged
            </Button>
            <Button variant="outline" onClick={clearResolvedTicketNotifications}>
              <RefreshCw className="h-4 w-4 mr-2" /> Clear Resolved Tickets
            </Button>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <div className="bg-card border border-border rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Total</p>
                <p className="text-2xl font-bold text-foreground">{stats.total}</p>
              </div>
              <Bell className="h-8 w-8 text-muted-foreground" />
            </div>
          </div>
          <div className="bg-card border border-border rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Unread</p>
                <p className="text-2xl font-bold text-blue-500">{stats.unread}</p>
              </div>
              <Eye className="h-8 w-8 text-blue-500" />
            </div>
          </div>
          <div className="bg-card border border-border rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Unacknowledged</p>
                <p className="text-2xl font-bold text-amber-500">{stats.unacknowledged}</p>
              </div>
              <AlertTriangle className="h-8 w-8 text-amber-500" />
            </div>
          </div>
          <div className="bg-card border border-border rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">By Type</p>
                <div className="flex gap-1 mt-1 flex-wrap">
                  {Object.entries(stats.byType).slice(0, 3).map(([type, count]) => (
                    <Badge key={type} variant="outline" className="text-xs">
                      {TYPE_CONFIG[type]?.label || type}: {count}
                    </Badge>
                  ))}
                </div>
              </div>
              <Filter className="h-8 w-8 text-muted-foreground" />
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3 mb-4 flex-wrap">
          <Input
            placeholder="Search notifications..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="max-w-xs"
          />
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2"
          >
            <option value="all">All Types</option>
            {Object.entries(TYPE_CONFIG).map(([type, config]) => (
              <option key={type} value={type}>{config.label}</option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2"
          >
            <option value="all">All Status</option>
            <option value="read">Read</option>
            <option value="unread">Unread</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="unacknowledged">Unacknowledged</option>
          </select>
          <select
            value={userFilter}
            onChange={(e) => setUserFilter(e.target.value)}
            className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2"
          >
            <option value="all">All Users</option>
            <option value="mine">Mine</option>
            {[...new Set(notifications.map(n => n.user_email).filter(Boolean))]
              .filter(email => email !== currentUser?.email)
              .sort()
              .map(email => {
                const name = email.split("@")[0];
                const label = name.charAt(0).toUpperCase() + name.slice(1);
                return <option key={email} value={email}>{label}</option>;
              })
            }
          </select>
          <div className="text-sm text-muted-foreground ml-auto">
            Showing {filteredNotifications.length} of {notifications.length}
          </div>
        </div>

        {/* Notifications List */}
        <div className="bg-card border border-border rounded-lg overflow-hidden">
          <div className="grid grid-cols-12 gap-4 px-4 py-3 bg-muted border-b border-border text-xs font-medium text-muted-foreground">
            <div className="col-span-1 flex items-center">
              <input
                type="checkbox"
                checked={selectedIds.size === filteredNotifications.length && filteredNotifications.length > 0}
                onChange={toggleSelectAll}
                className="h-4 w-4 rounded border-input"
              />
            </div>
            <div className="col-span-2 cursor-pointer hover:text-foreground select-none" onClick={() => handleSort("type")}>Type <SortIcon field="type" /></div>
            <div className="col-span-3 cursor-pointer hover:text-foreground select-none" onClick={() => handleSort("title")}>Title <SortIcon field="title" /></div>
            <div className="col-span-2">Message</div>
            <div className="col-span-2 cursor-pointer hover:text-foreground select-none" onClick={() => handleSort("created_date")}>Created <SortIcon field="created_date" /></div>
            <div className="col-span-1 cursor-pointer hover:text-foreground select-none" onClick={() => handleSort("is_read")}>Status <SortIcon field="is_read" /></div>
            <div className="col-span-1 text-right">Actions</div>
          </div>
          <div className="divide-y divide-border max-h-[600px] overflow-y-auto">
            {filteredNotifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <Bell className="h-8 w-8 mb-2 opacity-30" />
                <p className="text-sm">No notifications found</p>
              </div>
            ) : (
              filteredNotifications.map(n => {
                const cfg = TYPE_CONFIG[n.type] || TYPE_CONFIG.general;
                const Icon = cfg.icon;
                return (
                  <div
                    key={n.id}
                    onClick={() => handleClick(n)}
                    onDoubleClick={() => handleDoubleClick(n)}
                    className={`grid grid-cols-12 gap-4 px-4 py-3 hover:bg-muted/60 transition-colors cursor-pointer ${!n.is_read ? "bg-blue-500/5" : ""} ${selectedIds.has(n.id) ? "bg-blue-500/10" : ""} ${selectedNotif?.id === n.id ? "ring-1 ring-inset ring-primary/40" : ""}`}
                  >
                    <div className="col-span-1 flex items-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(n.id)}
                        onChange={() => toggleSelect(n.id)}
                        className="h-4 w-4 rounded border-input"
                      />
                    </div>
                    <div className="col-span-2 flex items-center gap-2">
                      <div className={`h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0 ${cfg.bg}`}>
                        <Icon className={`h-4 w-4 ${cfg.color}`} />
                      </div>
                      <span className="text-xs text-muted-foreground truncate">{cfg.label}</span>
                    </div>
                    <div className="col-span-3 min-w-0 flex items-center">
                      <p className={`text-sm font-medium truncate ${!n.is_read ? "text-foreground" : "text-muted-foreground"}`}>
                        {n.title}
                      </p>
                    </div>
                    <div className="col-span-2 min-w-0 flex items-center">
                      <p className="text-sm text-muted-foreground truncate">{n.message}</p>
                    </div>
                    <div className="col-span-2 flex items-center">
                      <p className="text-xs text-muted-foreground">
                        {n.created_date ? format(new Date(n.created_date), "dd/MM/yyyy HH:mm") : "—"}
                      </p>
                    </div>
                    <div className="col-span-1 flex items-center gap-1">
                      <Badge variant={n.is_read ? "outline" : "default"} className="text-xs">
                        {n.is_read ? "Read" : "Unread"}
                      </Badge>
                      {n.acknowledged_by && (
                        <Badge variant="outline" className="text-xs bg-green-500/10 text-green-600">
                          Acknowledged
                        </Badge>
                      )}
                    </div>
                    <div className="col-span-1 flex items-center justify-end gap-1">
                      {!n.acknowledged_by && (
                        <button
                          onClick={(e) => acknowledge(n, e)}
                          className="text-muted-foreground hover:text-green-600 transition-colors"
                          title="Acknowledge"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        onClick={(e) => deleteNotification(n, e)}
                        className="text-muted-foreground hover:text-red-600 transition-colors"
                        title="Delete all matching"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Notification Detail Modal */}
      {selectedNotif && (() => {
        const cfg = TYPE_CONFIG[selectedNotif.type] || TYPE_CONFIG.general;
        const Icon = cfg.icon;
        const path = getNavigationPath(selectedNotif);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={() => setSelectedNotif(null)}>
            <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-lg mx-4 p-6" onClick={e => e.stopPropagation()}>
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className={`h-10 w-10 rounded-lg flex items-center justify-center flex-shrink-0 ${cfg.bg}`}>
                    <Icon className={`h-5 w-5 ${cfg.color}`} />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">{cfg.label}</p>
                    <h2 className="text-base font-semibold text-foreground">{selectedNotif.title}</h2>
                  </div>
                </div>
                <button onClick={() => setSelectedNotif(null)} className="text-muted-foreground hover:text-foreground ml-4 flex-shrink-0">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="bg-muted/50 rounded-lg p-4 mb-4">
                <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">{selectedNotif.message}</p>
              </div>
              <div className="flex items-center gap-4 text-xs text-muted-foreground mb-4">
                {selectedNotif.created_date && <span>{format(new Date(selectedNotif.created_date), "dd/MM/yyyy HH:mm")}</span>}
                {selectedNotif.user_email && <span>To: {selectedNotif.user_email}</span>}
                {selectedNotif.acknowledged_by && <span className="text-green-600">Acknowledged</span>}
              </div>
              <div className="flex items-center gap-2 justify-end">
                {!selectedNotif.acknowledged_by && (
                  <Button variant="outline" size="sm" onClick={() => { acknowledge(selectedNotif); setSelectedNotif(null); }}>
                    <Check className="h-4 w-4 mr-1" /> Acknowledge
                  </Button>
                )}
                {path && (
                  <Button size="sm" onClick={() => { navigate(path); setSelectedNotif(null); }}>
                    Open →
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setSelectedNotif(null)}>Close</Button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
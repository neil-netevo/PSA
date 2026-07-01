import { useState, useEffect, useRef } from "react";
import { recordWindowStore } from "@/lib/recordWindowStore";
import { X, FileText, Users, Package, Tag, ClipboardList, Ticket, Bell, MessageSquare, AlertTriangle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import NotificationPanel from "@/components/layout/NotificationPanel";

const ENTITY_CONFIG = {
  Invoice: { icon: FileText, color: "bg-green-600", label: "Invoice" },
  Client: { icon: Users, color: "bg-blue-600", label: "Client" },
  Asset: { icon: Package, color: "bg-purple-600", label: "Asset" },
  Product: { icon: Tag, color: "bg-orange-600", label: "Product" },
  Quote: { icon: ClipboardList, color: "bg-indigo-600", label: "Quote" },
  Ticket: { icon: Ticket, color: "bg-cyan-600", label: "Ticket" },
};

const TASKBAR_MAX = 8;

function TaskbarItem({ win, onRestore, onClose }) {
  const config = ENTITY_CONFIG[win.entityName] || { icon: FileText, color: "bg-slate-600", label: win.entityName };
  const Icon = config.icon;
  
  const label = win.record
    ? [
        win.record.invoice_number ? `#${win.record.invoice_number}` : null,
        win.record.quote_number ? `#${win.record.quote_number}` : null,
        win.record.ticket_number ? `#${win.record.ticket_number}` : null,
        win.record.company_name || win.record.name || win.record.title || config.label,
      ].filter(Boolean).join(" — ")
    : `New ${config.label}`;

  return (
    <div
      className={`flex items-center gap-1.5 max-w-[200px] px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors select-none
        ${win.pulsing
          ? "bg-amber-500/20 border-amber-400/60 text-amber-600 hover:bg-amber-500/30 animate-pulse"
          : win.minimised
            ? "bg-card border-border text-foreground hover:bg-muted"
            : "bg-blue-600/15 border-blue-500/40 text-blue-600 hover:bg-blue-600/25"
        }`}
      onClick={onRestore}
      title={win.pulsing ? "New inbound message — click to open" : label}
    >
      <Icon className="h-3 w-3 flex-shrink-0" />
      {win.pulsing && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 flex-shrink-0" />}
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

export default function RecordWindowManager() {
  const [windows, setWindows] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [unreadSMS, setUnreadSMS] = useState(0);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [userEmail, setUserEmail] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    base44.auth.me().then(user => setUserEmail(user?.email || null)).catch(() => {});
  }, []);

  useEffect(() => {
    return recordWindowStore.subscribe(setWindows);
  }, []);

  // Real-time counts for notifications, SMS replies, and RMM alerts
  const loadTimeoutRef = useRef(null);
  const debouncedLoadAll = () => {
    if (loadTimeoutRef.current) clearTimeout(loadTimeoutRef.current);
    loadTimeoutRef.current = setTimeout(async () => {
      try {
        const [notifs, smsNotes, alerts] = await Promise.all([
          base44.entities.Notification.list("-created_date", 200),
          base44.entities.TicketNote.filter({ note_type: "sms", send_status: "received" }),
          base44.entities.RMMAlert.filter({ status: "open" }),
        ]);
        setUnreadNotifs(notifs.filter(n => !n.acknowledged_by).length);
        setUnreadSMS(smsNotes.filter(n => {
          const age = (Date.now() - new Date(n.created_date).getTime()) / 60000;
          return age < 60;
        }).length);
        setUnreadAlerts(alerts.length);
      } catch {}
    }, 2000);
  };

  useEffect(() => {
    debouncedLoadAll();
    // Subscribe to real-time changes so counts update instantly across all users
    const unsubNotif = base44.entities.Notification.subscribe(debouncedLoadAll);
    const unsubAlert = base44.entities.RMMAlert.subscribe(debouncedLoadAll);
    const unsubSMS = base44.entities.TicketNote.subscribe(debouncedLoadAll);
    return () => {
      unsubNotif(); unsubAlert(); unsubSMS();
      if (loadTimeoutRef.current) clearTimeout(loadTimeoutRef.current);
    };
  }, []);

  // Auto-open inbound comms as pulsing minimised taskbar items
  useEffect(() => {
    const unsubInbound = base44.entities.Notification.subscribe(async (event) => {
      if (event.type !== "create") return;
      const notif = event.data;
      if (!notif) return;
      // Only react to inbound comms notifications
      const inboundTypes = ["inbound_sms", "inbound_email", "general", "client_chat"];
      if (!inboundTypes.includes(notif.type)) return;

      const link = notif.link || "";

      // Determine entity type + ID from the link
      const ticketMatch = link.match(/\/tickets\/([^/?#]+)/);
      const invoiceMatch = link.match(/\/invoices\/([^/?#]+)/);
      const clientMatch = link.match(/\/clients\/([^/?#]+)/);

      if (ticketMatch) {
        try {
          const ticket = await base44.entities.Ticket.get(ticketMatch[1]);
          if (ticket) recordWindowStore.open("Ticket", ticket, { minimised: true, pulsing: true });
        } catch {}
      } else if (invoiceMatch) {
        try {
          const invoice = await base44.entities.Invoice.get(invoiceMatch[1]);
          if (invoice) recordWindowStore.open("Invoice", invoice, { minimised: true, pulsing: true });
        } catch {}
      } else if (clientMatch) {
        try {
          const client = await base44.entities.Client.get(clientMatch[1]);
          if (client) recordWindowStore.open("Client", client, { minimised: true, pulsing: true });
        } catch {}
      }
    });
    return () => unsubInbound();
  }, []);

  const visibleItems = showAll ? windows : windows.slice(0, TASKBAR_MAX);
  const hiddenCount = windows.length - TASKBAR_MAX;

  const handleRestore = (win) => {
    recordWindowStore.clearPulse(win.id);
    recordWindowStore.restore(win.id);
    const routes = {
      Invoice: `/invoices`,
      Client: `/clients`,
      Asset: `/assets`,
      Product: `/products`,
      Quote: `/quotes`,
      Ticket: `/tickets`,
    };
    const basePath = routes[win.entityName] || "/";
    // Navigate to the detail page if record exists, otherwise list page
    if (win.record?.id) {
      const detailRoutes = {
        Invoice: `/invoices`,
        Client: `/clients`,
        Asset: `/assets`,
        Product: `/products`,
        Quote: `/quote`,
        Ticket: `/tickets`,
      };
      navigate(`${detailRoutes[win.entityName] || basePath}/${win.record.id}`);
    } else {
      navigate(basePath);
    }
  };

  const hasAnyAlert = unreadNotifs > 0 || unreadSMS > 0 || unreadAlerts > 0;

  return (
    <div className="flex-shrink-0 flex items-center gap-2 px-3 py-1.5 bg-card/95 backdrop-blur border-t border-border shadow-lg min-h-[38px] relative">
      {/* Left: Alert indicators — always visible */}
      <div className="flex items-center gap-1.5 flex-shrink-0 mr-2 relative">
        {/* Notifications */}
        <div className="relative inline-block">
          <button
            onClick={() => setShowNotifPanel(o => !o)}
            title="Notifications"
            className={`relative flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors ${unreadNotifs > 0 ? "bg-blue-500/15 text-blue-500 hover:bg-blue-500/25" : "text-muted-foreground hover:bg-muted"}`}
          >
            <Bell className="h-3.5 w-3.5" />
            {unreadNotifs > 0 && (
              <span className="bg-blue-500 text-white text-[10px] font-bold rounded-full min-w-[16px] h-4 flex items-center justify-center px-1">{unreadNotifs > 99 ? "99+" : unreadNotifs}</span>
            )}
          </button>
          {showNotifPanel && (
            <NotificationPanel 
              userEmail={userEmail} 
              anchor="left" 
              onClose={() => setShowNotifPanel(false)} 
            />
          )}
        </div>

        {/* SMS Replies */}
        <button
          onClick={() => navigate("/tickets")}
          title="Inbound SMS replies"
          className={`relative flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors ${unreadSMS > 0 ? "bg-amber-500/15 text-amber-500 hover:bg-amber-500/25" : "text-muted-foreground hover:bg-muted"}`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          {unreadSMS > 0 && (
            <span className="bg-amber-500 text-white text-[10px] font-bold rounded-full min-w-[16px] h-4 flex items-center justify-center px-1">{unreadSMS > 99 ? "99+" : unreadSMS}</span>
          )}
        </button>

        {/* RMM Alerts */}
        <button
          onClick={() => navigate("/rmm")}
          title="Open RMM alerts"
          className={`relative flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors ${unreadAlerts > 0 ? "bg-red-500/15 text-red-500 hover:bg-red-500/25 animate-pulse" : "text-muted-foreground hover:bg-muted"}`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          {unreadAlerts > 0 && (
            <span className="bg-red-500 text-white text-[10px] font-bold rounded-full min-w-[16px] h-4 flex items-center justify-center px-1">{unreadAlerts > 99 ? "99+" : unreadAlerts}</span>
          )}
        </button>

        {windows.length > 0 && <div className="w-px h-4 bg-border mx-1" />}
      </div>

      {/* Right: Open windows */}
      {windows.length > 0 && (
        <>
          <span className="text-xs text-muted-foreground font-medium mr-1 flex-shrink-0">Open:</span>
          <div className="flex items-center gap-2 flex-wrap flex-1">
            {visibleItems.map(win => (
              <TaskbarItem
                key={win.id}
                win={win}
                onRestore={() => handleRestore(win)}
                onClose={() => recordWindowStore.close(win.id)}
              />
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
          </div>
        </>
      )}
    </div>
  );
}
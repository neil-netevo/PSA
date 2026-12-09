import { useState, useEffect, useRef, useCallback } from "react";
import { Link, useLocation, Outlet, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, Users, Package, Ticket, Monitor, FileText,
  PoundSterling, ClipboardList, Settings, ShieldCheck, BarChart2,
  ChevronLeft, ChevronRight, Search, LogOut, ShoppingCart, Building2, Sun, Moon, RefreshCw, Server, PhoneCall, ArrowLeft, ArrowRight, Plus,
  Loader2, Truck, GripVertical, CalendarDays, Mail, Brain, BookOpen, PackageSearch, Recycle, MonitorDown, Kanban, Radar } from "lucide-react";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { base44 } from "@/api/base44Client";
import { fetchAllClients } from "@/lib/fetchAllClients";
import { Button } from "@/components/ui/button";
import { ticketWindowStore } from "@/lib/ticketWindowStore";
import NotificationBell from "@/components/layout/NotificationBell";
import TicketWindowManager from "@/components/tickets/TicketWindowManager";
import RecordWindowManager from "@/components/records/RecordWindowManager";
import CLIPopup from "@/components/layout/CLIPopup";
import PhoneOfflineBanner from "@/components/layout/PhoneOfflineBanner";
import InternalChat from "@/components/chat/InternalChat";
import DockedChatSlot from "@/components/chat/DockedChatSlot";
import { useTillMode } from "@/hooks/useTillMode";
import { useModules } from "@/lib/modules";
import { Activity, Bell, HardDriveDownload, Layers, MessagesSquare, Network, Newspaper, PanelRight, Type } from "lucide-react";
import { COMPACT_QUERY } from "@/hooks/useCompactScreen";
import { FONT_SIZES, setDeviceFontSize } from "@/components/settings/UserProfileSettings";
import RightInfoPanel from "@/components/layout/RightInfoPanel";
import { useToast } from "@/components/ui/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { useCompany } from "@/lib/company";
import ClickitUnlockHost from "@/components/clickit/ClickitUnlockHost";
import { useClickToCall } from "@/lib/clickToCall";

const defaultNavItems = [
  { path: "/", icon: LayoutDashboard, label: "Dashboard", moduleKey: "dashboard" },
  { path: "/clients", icon: Building2, label: "Clients", moduleKey: "clients" },
  { path: "/tickets", icon: Ticket, label: "Tickets", moduleKey: "tickets" },
  { path: "/assets", icon: Monitor, label: "Assets", moduleKey: "assets" },
  { path: "/rmm", icon: Server, label: "RMM", moduleKey: "rmm" },
  { path: "/products", icon: Package, label: "Products", moduleKey: "products" },
  { path: "/epos", icon: ShoppingCart, label: "EPOS", moduleKey: "epos" },
  { path: "/quotes", icon: ClipboardList, label: "Quotes", moduleKey: "quotes" },
  { path: "/invoices", icon: PoundSterling, label: "Invoices", moduleKey: "invoices" },
  // A group: its pages show indented under it when it's open.
  { path: "/managed-services", icon: Layers, label: "Managed Services", moduleKey: "contracts", children: [
    { path: "/managed-services", icon: Layers, label: "Services", moduleKey: "contracts", exact: true },
    { path: "/contracts", icon: FileText, label: "Contracts", moduleKey: "contracts" },
    { path: "/security-posture", icon: ShieldCheck, label: "Security Posture", moduleKey: "security_posture" },
    { path: "/service-status", icon: Activity, label: "Service Status", moduleKey: "security_posture" },
    { path: "/network-tools", icon: Network, label: "Network Tools", moduleKey: "rmm" },
    { path: "/client-chats", icon: MessagesSquare, label: "Client Chats", moduleKey: "rmm" },
    { path: "/briefing", icon: Newspaper, label: "Morning Briefing", moduleKey: null },
    { path: "/ms-updates", icon: MonitorDown, label: "Microsoft Updates", moduleKey: null },
  ] },
  { path: "/parts-orders", icon: Package, label: "Parts Orders", moduleKey: "parts_orders" },
  { path: "/crm", icon: PhoneCall, label: "CRM", moduleKey: "crm" },
  { path: "/pipeline", icon: Kanban, label: "Pipeline", moduleKey: "crm", roles: ["admin", "manager", "sales"] },
  { path: "/lead-finder", icon: Radar, label: "Lead Finder", moduleKey: "crm", roles: ["admin", "manager", "sales"] },
  { path: "/recurring", icon: RefreshCw, label: "Recurring", moduleKey: "recurring" },
  { path: "/reports", icon: BarChart2, label: "Reports", moduleKey: "reports" },
  { path: "/calendar", icon: CalendarDays, label: "Calendar", moduleKey: "calendar" },
  { path: "/vendors", icon: Truck, label: "Suppliers", moduleKey: "vendors" },
  { path: "/campaigns", icon: Mail, label: "Campaigns", moduleKey: "campaigns" },
  { path: "/ai-analyst", icon: Brain, label: "AI Analyst", moduleKey: "ai_analyst" },
  { path: "/stock-control", icon: PackageSearch, label: "Stock Control", moduleKey: "products" },
  { path: "/donor-parts", icon: Recycle, label: "Donor Parts", moduleKey: "assets" },
  { path: "/bookings", icon: BookOpen, label: "Bookings", moduleKey: "tickets" },
  { path: "/disk-recovery", icon: HardDriveDownload, label: "Disk Recovery Logs", moduleKey: "tickets" },

  { path: "/notifications", icon: Bell, label: "Notifications", moduleKey: null },
  { path: "/security", icon: ShieldCheck, label: "Vault", moduleKey: "security" },
  { path: "/users", icon: Users, label: "Users", moduleKey: "users" },
  { path: "/settings", icon: Settings, label: "Settings", moduleKey: null },
];

const ROLE_DEFAULTS = {
  Admin:      { dashboard:true, clients:true, tickets:true, assets:true, rmm:true, products:true, epos:true, quotes:true, invoices:true, contracts:true, parts_orders:true, crm:true, recurring:true, reports:true, calendar:true, vendors:true, campaigns:true, security:true, users:true, settings:true, ai_analyst:true, security_posture:true },
  Manager:    { dashboard:true, clients:true, tickets:true, assets:true, rmm:true, products:true, epos:false, quotes:true, invoices:true, contracts:true, parts_orders:true, crm:true, recurring:true, reports:true, calendar:true, vendors:true, campaigns:true, security:false, users:false, settings:false, ai_analyst:true, security_posture:true },
  Technician: { dashboard:true, clients:true, tickets:true, assets:true, rmm:true, products:false, epos:false, quotes:false, invoices:false, contracts:false, parts_orders:false, crm:false, recurring:false, reports:false, calendar:true, vendors:false, campaigns:false, security:true, users:false, settings:false, ai_analyst:false, security_posture:true },
  Billing:    { dashboard:true, clients:true, tickets:false, assets:false, rmm:false, products:true, epos:true, quotes:true, invoices:true, contracts:true, parts_orders:true, crm:false, recurring:true, reports:true, calendar:false, vendors:true, campaigns:false, security:false, users:false, settings:false, ai_analyst:true, security_posture:false },
  ReadOnly:   { dashboard:true, clients:true, tickets:true, assets:true, rmm:false, products:true, epos:false, quotes:true, invoices:true, contracts:true, parts_orders:false, crm:true, recurring:true, reports:true, calendar:true, vendors:false, campaigns:false, security:false, users:false, settings:false, ai_analyst:false, security_posture:false },
  EPOS:       { dashboard:false, clients:false, tickets:false, assets:false, rmm:false, products:false, epos:true, quotes:false, invoices:false, contracts:false, parts_orders:false, crm:false, recurring:false, reports:false, calendar:false, vendors:false, campaigns:false, security:false, users:false, settings:false, ai_analyst:false, security_posture:false },
};

const MIN_WIDTH = 56;
const COLLAPSED_WIDTH = 56;
const DEFAULT_WIDTH = 224; // w-56
const DEFAULT_RIGHT_WIDTH = 224; // w-56
const MIN_RIGHT_WIDTH = 160;
const MAX_RIGHT_WIDTH = 480;

export default function AppLayout() {
  const co = useCompany();
  useTillMode(); // Applies till-mode CSS class to body when enabled
  const modules = useModules();
  const { toast } = useToast();
  useClickToCall(toast);   // tel: links ring out from the business mobile when it is set up
  // Phones and small tablets: left menu starts as icons, and the info panel becomes a
  // slide-over opened from the top bar instead of taking up a column.
  const narrowQuery = COMPACT_QUERY; // narrow, or short like a phone in landscape
  const [isNarrow, setIsNarrow] = useState(() => window.matchMedia(narrowQuery).matches);
  const [infoOpen, setInfoOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => window.matchMedia(narrowQuery).matches);
  useEffect(() => {
    const mq = window.matchMedia(narrowQuery);
    const on = () => { setIsNarrow(mq.matches); if (mq.matches) setCollapsed(true); else setInfoOpen(false); };
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  // html.compact-ui switches on the tighter phone styles in index.css.
  useEffect(() => { document.documentElement.classList.toggle("compact-ui", isNarrow); }, [isNarrow]);
  // Quick text size (Aa) in the top bar — same setting as Settings → My Profile.
  const [textSize, setTextSize] = useState(() => localStorage.getItem("userFontSize") || "md");
  useEffect(() => {
    const on = () => setTextSize(localStorage.getItem("userFontSize") || "md");
    window.addEventListener("userFontSize", on);
    return () => window.removeEventListener("userFontSize", on);
  }, []);
  const [textMenu, setTextMenu] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem("sidebarWidth");
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH;
  });
  const [rightPanelWidth, setRightPanelWidth] = useState(() => {
    const saved = localStorage.getItem("rightPanelWidth");
    return saved ? parseInt(saved, 10) : DEFAULT_RIGHT_WIDTH;
  });
  const isResizing = useRef(false);
  const startX = useRef(0);
  const startWidth = useRef(0);
  const isResizingRight = useRef(false);
  const startXRight = useRef(0);
  const startWidthRight = useRef(0);

  const handleRightResizeStart = useCallback((e) => {
    e.preventDefault();
    isResizingRight.current = true;
    startXRight.current = e.clientX;
    startWidthRight.current = rightPanelWidth;
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";
    const onMove = (e) => {
      if (!isResizingRight.current) return;
      const delta = startXRight.current - e.clientX;
      const newWidth = Math.max(MIN_RIGHT_WIDTH, Math.min(MAX_RIGHT_WIDTH, startWidthRight.current + delta));
      setRightPanelWidth(newWidth);
    };
    const onUp = () => {
      isResizingRight.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      setRightPanelWidth(w => { localStorage.setItem("rightPanelWidth", w); return w; });
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [rightPanelWidth]);

  const handleResizeStart = useCallback((e) => {
    if (collapsed) return;
    isResizing.current = true;
    startX.current = e.clientX;
    startWidth.current = sidebarWidth;
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";

    const onMove = (e) => {
      if (!isResizing.current) return;
      const delta = e.clientX - startX.current;
      const newWidth = Math.max(MIN_WIDTH + 10, Math.min(400, startWidth.current + delta));
      setSidebarWidth(newWidth);
    };
    const onUp = () => {
      isResizing.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      setSidebarWidth(w => { localStorage.setItem("sidebarWidth", w); return w; });
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [collapsed, sidebarWidth]);
  const [theme, setTheme] = useState(() => localStorage.getItem("theme") || "light");
  const [currentUser, setCurrentUser] = useState(null);
  const [userPermissions, setUserPermissions] = useState(null); // null = not loaded yet
  const [chatEnabled, setChatEnabled] = useState(false);
  const [clients, setClients] = useState([]);
  const [hasWindows, setHasWindows] = useState(false);
  const [navItems, setNavItems] = useState(() => {
    const saved = localStorage.getItem("navItemsOrder");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        // Restore icon functions from defaultNavItems by matching path
        const ordered = parsed
          .map(item => defaultNavItems.find(d => d.path === item.path))
          .filter(Boolean);
        // Menu items added since the order was saved: put them in their default position.
        defaultNavItems.forEach((def, i) => {
          if (ordered.includes(def)) return;
          const prev = defaultNavItems.slice(0, i).reverse().find(d => ordered.includes(d));
          ordered.splice(prev ? ordered.indexOf(prev) + 1 : 0, 0, def);
        });
        return ordered;
      } catch { return defaultNavItems; }
    }
    return defaultNavItems;
  });
  const [pageLoading, setPageLoading] = useState(false);
  const location = useLocation();
  // On a phone, close the expanded menu and the info panel after moving to another page.
  useEffect(() => { if (isNarrow) { setCollapsed(true); setInfoOpen(false); } }, [location.pathname]);

  // "New ticket" from a phone notification: /tickets?new_ticket=1&client_id=… (or &phone=…)
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    if (p.get("new_ticket") !== "1") return;
    const clientId = p.get("client_id"), phone = p.get("phone");
    ticketWindowStore.open(clientId ? { client_id: clientId } : { client_phone: phone || "", is_new_client: true });
    p.delete("new_ticket"); p.delete("client_id"); p.delete("phone");
    navigate({ pathname: location.pathname, search: p.toString() ? `?${p}` : "" }, { replace: true });
  }, [location.search]);
  const navigate = useNavigate();
  const [editingOrder, setEditingOrder] = useState(false);
  const [hoveredNav, setHoveredNav] = useState(null); // { label, y }

  // Page history tracking — use refs to avoid stale closures
  const historyStackRef = useRef([location.pathname + location.search]);
  const historyIndexRef = useRef(0);
  const [, forceHistoryRender] = useState(0); // trigger re-render for button disabled state
  const isNavigatingRef = useRef(false);

  // Show loading overlay on route change
  useEffect(() => {
    setPageLoading(true);
    const t = setTimeout(() => setPageLoading(false), 500);
    return () => clearTimeout(t);
  }, [location.pathname]);

  useEffect(() => {
    if (isNavigatingRef.current) {
      isNavigatingRef.current = false;
      forceHistoryRender(n => n + 1);
      return;
    }
    const fullPath = location.pathname + location.search;
    const stack = historyStackRef.current;
    const idx = historyIndexRef.current;
    // Trim forward history, then push new entry
    const newStack = stack.slice(0, idx + 1);
    if (newStack[newStack.length - 1] === fullPath) return; // same page, no-op
    newStack.push(fullPath);
    historyStackRef.current = newStack;
    historyIndexRef.current = newStack.length - 1;
    forceHistoryRender(n => n + 1);
  }, [location.pathname, location.search]);

  // Filter nav items based on user permissions (null = show all)
  const canSee = (item) => {
    if (!modules.pathOn(item.path)) return false; // switched off in Settings → Modules
    if (item.roles && currentUser && !item.roles.includes(currentUser.role)) return false;
    if (!item.moduleKey) return true; // always visible (e.g. Notifications)
    if (userPermissions === null) return true; // not loaded yet or no record = show all
    // Use explicit permission if set, otherwise deny access
    return userPermissions[item.moduleKey] === true;
  };
  // A group shows when any of its pages can be seen; it links to the first of them.
  const visibleNavItems = navItems.flatMap(item => {
    if (!item.children) return canSee(item) ? [item] : [];
    const kids = item.children.filter(canSee);
    return kids.length ? [{ ...item, path: item.path, firstPath: kids[0].path, visibleChildren: kids }] : [];
  });
  const isActive = (path, exact) => location.pathname === path || (!exact && path !== "/" && location.pathname.startsWith(path));
  const groupActive = (item) => item.visibleChildren?.some(c => isActive(c.path, c.exact));
  const [openGroups, setOpenGroups] = useState(() => { try { return JSON.parse(localStorage.getItem("navOpenGroups") || "{}"); } catch { return {}; } });
  const toggleGroup = (path) => setOpenGroups(g => { const n = { ...g, [path]: !g[path] }; try { localStorage.setItem("navOpenGroups", JSON.stringify(n)); } catch {} return n; });

  const canGoBack = historyIndexRef.current > 0;
  const canGoForward = historyIndexRef.current < historyStackRef.current.length - 1;

  const goBack = () => {
    if (!canGoBack) return;
    isNavigatingRef.current = true;
    const newIndex = historyIndexRef.current - 1;
    historyIndexRef.current = newIndex;
    navigate(historyStackRef.current[newIndex]);
  };

  const goForward = () => {
    if (!canGoForward) return;
    isNavigatingRef.current = true;
    const newIndex = historyIndexRef.current + 1;
    historyIndexRef.current = newIndex;
    navigate(historyStackRef.current[newIndex]);
  };

  useEffect(() => {
    return ticketWindowStore.subscribe(wins => setHasWindows(wins.length > 0));
  }, []);
  // hasWindows drives bottom padding so taskbar doesn't cover content
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const searchRef = useRef(null);

  const handleDragEnd = (result) => {
    const { source, destination, draggableId } = result;
    if (!destination || destination.index === source.index) return;

    // Drag indices refer to the visible list (hidden modules removed), so work out
    // positions in the full list from the item paths rather than the raw indices.
    const items = Array.from(navItems);
    const from = items.findIndex(i => i.path === draggableId);
    if (from < 0) return;
    const [moved] = items.splice(from, 1);
    const visibleAfter = visibleNavItems.filter(i => i.path !== draggableId);
    const target = visibleAfter[destination.index]; // item that should end up just after the moved one
    let to;
    if (target) to = items.findIndex(i => i.path === target.path);
    else {
      const last = visibleAfter[visibleAfter.length - 1];
      to = last ? items.findIndex(i => i.path === last.path) + 1 : items.length;
    }
    items.splice(to, 0, moved);

    setNavItems(items);
    localStorage.setItem("navItemsOrder", JSON.stringify(items.map(i => ({ path: i.path }))));
  };

  // Pop up when a client acts on a contract (opened, changes asked for, signed).
  useEffect(() => {
    if (!currentUser?.email) return;
    const unsub = base44.entities.Notification.subscribe((event) => {
      const n = event?.data;
      if (event?.type !== "create" || !n || n.user_email !== currentUser.email || n.entity_type !== "Contract") return;
      toast({
        title: n.title || "Contract update",
        description: n.message || "",
        duration: 12000,
        action: n.link ? <ToastAction altText="Open contracts" onClick={() => navigate(n.link)}>Open</ToastAction> : undefined,
      });
    });
    return () => unsub();
  }, [currentUser?.email]);

  // Pop up when a client asks for a chat from the NetLock tray icon (function netlockChat).
  // NetLock only offers it for 2 minutes, and it has to be accepted in the NetLock console.
  useEffect(() => {
    if (!currentUser?.email) return;
    let consoleUrl = "https://nl-webconsole.netevo.co.uk";
    base44.entities.AppSetting.filter({ key: "netlock_console_url" }).then((s) => { if (s[0]?.value) consoleUrl = s[0].value; }).catch(() => {});
    const unsub = base44.entities.Notification.subscribe((event) => {
      const n = event?.data;
      if (event?.type !== "create" || !n || n.user_email !== currentUser.email || n.entity_type !== "NetlockChatRequest") return;
      try { // short two-tone chime
        const ac = new (window.AudioContext || window.webkitAudioContext)();
        [[880, 0], [1175, 0.18]].forEach(([f, t]) => {
          const o = ac.createOscillator(), g = ac.createGain();
          o.frequency.value = f; g.gain.setValueAtTime(0.15, ac.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + t + 0.3);
          o.connect(g).connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.32);
        });
        setTimeout(() => ac.close().catch(() => {}), 1500);
      } catch {}
      toast({
        title: n.title || "Chat request",
        description: n.message || "",
        duration: 120000,
        action: (
          <ToastAction altText="Answer in NetLock" onClick={() => {
            window.open(`${String(consoleUrl).replace(/\/$/, "")}/`, "netlock-console");
            navigate(n.link || "/client-chats");
          }}>Answer</ToastAction>
        ),
      });
    });
    return () => unsub();
  }, [currentUser?.email]);

  const resetMenuOrder = () => {
    setNavItems(defaultNavItems);
    localStorage.removeItem("navItemsOrder");
  };

  useEffect(() => {
    base44.auth.me().then(async u => {
      setCurrentUser(u);
      // Show last login IP toast
      try {
        const storageKey = `last_login_ip_${u?.id || 'user'}_prev`;
        const prevIp = localStorage.getItem(storageKey);
        if (prevIp) {
          localStorage.removeItem(storageKey);
          toast({
            title: "Last successful login",
            description: `Previous session IP: ${prevIp}`,
            duration: 8000,
          });
        }
      } catch {}
      // Redirect to default screen on first load (only from root or login redirect)
      if (u?.default_screen && u.default_screen !== "/" && location.pathname === "/") {
        navigate(u.default_screen, { replace: true });
      }
      // Load this user's module permissions
       if (u?.email) {
         try {
           const perms = await base44.entities.UserPermission.filter({ user_email: u.email });
           if (perms.length > 0) {
             // Merge user permissions with role defaults so all modules are visible (unless explicitly denied)
             const role = perms[0].role || (u.role === "admin" ? "Admin" : "Technician");
             const roleDefaults = ROLE_DEFAULTS[role] || ROLE_DEFAULTS.Technician;
             const merged = { ...roleDefaults, ...perms[0].permissions };
             setUserPermissions(merged);
             setChatEnabled(perms[0].chat_enabled !== false); // default true if not set
           } else {
             // No explicit perm record — use role defaults (admin = all)
             const role = u.role === "admin" ? "Admin" : "Technician";
             setUserPermissions(ROLE_DEFAULTS[role] || ROLE_DEFAULTS.Technician);
             setChatEnabled(true);
           }
         } catch {
           setUserPermissions(null); // fallback: show all
         }
       }
    }).catch(() => {});
    // Client list for search and caller ID — every client, not just the first 5,000
    fetchAllClients().then(setClients).catch(() => {});
  }, []);

  const searchTimerRef = useRef(null);
  const clientsRef = useRef([]);

  // Keep ref in sync so search always has latest clients without stale closure
  useEffect(() => { clientsRef.current = clients; }, [clients]);

  const performSearch = useCallback(async (query) => {
    if (!query.trim() || query.trim().length < 2) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }
    setSearchLoading(true);
    setShowSearchResults(true);
    const q = query.toLowerCase();
    try {
      const [tickets, assets, products, invoices] = await Promise.all([
        base44.entities.Ticket.list('-updated_date', 500),
        base44.entities.Asset.list('name', 500),
        base44.entities.Product.list('name', 500),
        base44.entities.Invoice.list('-updated_date', 200),
      ]);
      const currentClients = clientsRef.current;
      const results = [
        ...tickets.filter(t => {
          if (t.title?.toLowerCase().includes(q) || t.ticket_number?.toLowerCase().includes(q)) return true;
          // Also match by client phone number
          const client = currentClients.find(c => c.id === t.client_id);
          if (client) {
            return client.phone?.toLowerCase().includes(q) || client.mobile?.toLowerCase().includes(q) || client.home_phone?.toLowerCase().includes(q) || client.caller_id?.toLowerCase().includes(q);
          }
          return false;
        }).map(t => {
          const client = currentClients.find(c => c.id === t.client_id);
          return { type: "Ticket", id: t.id, title: t.title, number: t.ticket_number, subtitle: client ? (client.company_name || `${client.first_name || ""} ${client.last_name || ""}`.trim()) : "", path: `/tickets/${t.id}` };
        }),
        ...currentClients.filter(c => {
          const fullName = `${c.first_name || ""} ${c.last_name || ""}`.toLowerCase().trim();
          return c.company_name?.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q) || fullName.includes(q) || c.first_name?.toLowerCase().includes(q) || c.last_name?.toLowerCase().includes(q) || c.phone?.toLowerCase().includes(q) || c.mobile?.toLowerCase().includes(q) || c.home_phone?.toLowerCase().includes(q) || c.caller_id?.toLowerCase().includes(q);
        }).map(c => ({
          type: "Client", id: c.id, title: c.company_name || `${c.first_name} ${c.last_name}`, email: c.email, phone: c.mobile || c.phone, path: `/clients/${c.id}`
        })),
        ...assets.filter(a => (a.name?.toLowerCase().includes(q) || a.asset_tag?.toLowerCase().includes(q)) && a.status !== "Retired").map(a => ({
          type: "Asset", id: a.id, title: a.name, tag: a.asset_tag, path: `/assets?asset_id=${a.id}`
        })),
        ...products.filter(p => p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode?.toLowerCase().includes(q)).map(p => ({
          type: "Product", id: p.id, title: p.name, sku: p.sku, barcode: p.barcode, path: `/products`
        })),
        ...invoices.filter(i => i.invoice_number?.toLowerCase().includes(q)).map(i => ({
          type: "Invoice", id: i.id, title: i.invoice_number, path: `/invoices`
        })),
      ];
      // If query looks like a phone number, prioritise client results
      const looksLikePhone = /^[\d\s\+\-\(\)]{5,}$/.test(query.trim());
      if (looksLikePhone) {
        results.sort((a, b) => {
          const aIsClient = a.type === "Client" ? -1 : 0;
          const bIsClient = b.type === "Client" ? -1 : 0;
          return aIsClient - bIsClient;
        });
      }
      const finalResults = results.slice(0, 20);
      setSearchResults(finalResults);
      setShowSearchResults(true);
    } catch (error) {
      console.error("Search error:", error);
    }
    setSearchLoading(false);
  }, []);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (!val.trim() || val.trim().length < 2) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }
    setSearchLoading(true);
    setShowSearchResults(true);
    searchTimerRef.current = setTimeout(() => performSearch(val), 400);
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setShowSearchResults(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Handle mouse back/forward buttons (button 3 = back, button 4 = forward)
  useEffect(() => {
    const handleMouseButton = (e) => {
      if (e.button === 3) { e.preventDefault(); goBack(); }
      else if (e.button === 4) { e.preventDefault(); goForward(); }
    };
    window.addEventListener("mouseup", handleMouseButton);
    return () => window.removeEventListener("mouseup", handleMouseButton);
  }, [goBack, goForward]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
      root.classList.remove("light");
    } else {
      root.classList.remove("dark");
      root.classList.add("light");
    }
    localStorage.setItem("theme", theme);
  }, [theme]);

  return (
    <div className="flex h-screen w-screen bg-background text-foreground overflow-hidden print:block print:h-auto print:overflow-visible">
      {/* Sidebar */}
      <aside
        className="flex flex-col bg-card border-r border-border relative flex-shrink-0 print:hidden"
        style={{ width: collapsed ? COLLAPSED_WIDTH : sidebarWidth, transition: isResizing.current ? "none" : "width 0.3s" }}
      >
        <div className="flex items-center justify-between px-3 py-4 border-b border-border">
          {!collapsed && (
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 bg-primary rounded flex items-center justify-center text-xs font-bold text-primary-foreground">{(co.company_trading_name || "PSA").slice(0, 2).toUpperCase()}</div>
              <span className="text-sm font-semibold text-foreground">{co.company_trading_name ? `${co.company_trading_name} PSA` : "PSA"}</span>
            </div>
          )}
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </Button>
        </div>

        <nav className="flex-1 py-2 overflow-y-auto">
          {editingOrder ? (
            <DragDropContext onDragEnd={handleDragEnd}>
              <Droppable droppableId="nav">
                {(provided, snapshot) => (
                  <div
                    {...provided.droppableProps}
                    ref={provided.innerRef}
                    className={`transition-colors ${snapshot.isDraggingOver ? "bg-accent/50" : ""}`}
                  >
                    {visibleNavItems.map(({ path, icon: Icon, label }, index) => {
                      const active = location.pathname === path || (path !== "/" && location.pathname.startsWith(path));
                      return (
                        <Draggable key={path} draggableId={path} index={index}>
                          {(provided, snapshot) => (
                            <div
                              ref={provided.innerRef}
                              {...provided.draggableProps}
                              className={`mx-1 rounded-md transition-all ${snapshot.isDragging ? "bg-primary/20 shadow-md" : ""}`}
                            >
                              <div className="flex items-center gap-2 px-3 py-2">
                                <div {...provided.dragHandleProps} className="cursor-grab active:cursor-grabbing">
                                  <GripVertical className="h-4 w-4 text-muted-foreground" />
                                </div>
                                {Icon && <Icon className="h-4 w-4 flex-shrink-0 text-muted-foreground" />}
                                {!collapsed && <span className="text-sm text-muted-foreground">{label}</span>}
                              </div>
                            </div>
                          )}
                        </Draggable>
                      );
                    })}
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>
          ) : (
            visibleNavItems.map((item) => {
              const { path, icon: Icon, label } = item;
              if (item.visibleChildren) {
                const inGroup = groupActive(item);
                const open = !!openGroups[path] || inGroup;
                return (
                  <div key={path}>
                    <button type="button" onClick={() => { if (collapsed) navigate(item.firstPath); else toggleGroup(path); }}
                      onMouseEnter={collapsed ? (e) => setHoveredNav({ label, y: e.currentTarget.getBoundingClientRect().top + e.currentTarget.getBoundingClientRect().height / 2 }) : undefined}
                      onMouseLeave={collapsed ? () => setHoveredNav(null) : undefined}
                      className={`w-[calc(100%-0.5rem)] flex items-center gap-3 px-3 py-2 mx-1 rounded-md text-sm transition-colors ${inGroup && !open ? "bg-primary text-primary-foreground" : inGroup ? "text-foreground font-medium" : "text-muted-foreground hover:text-foreground hover:bg-accent"}`}>
                      {Icon && <Icon className="h-4 w-4 flex-shrink-0" />}
                      {!collapsed && <span className="flex-1 text-left">{label}</span>}
                      {!collapsed && <ChevronRight className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-90" : ""}`} />}
                    </button>
                    {open && item.visibleChildren.map(({ path: cp, icon: CIcon, label: cl, exact }) => {
                      const ca = isActive(cp, exact);
                      return (
                        <Link key={cp} to={cp}
                          onMouseEnter={collapsed ? (e) => setHoveredNav({ label: cl, y: e.currentTarget.getBoundingClientRect().top + e.currentTarget.getBoundingClientRect().height / 2 }) : undefined}
                          onMouseLeave={collapsed ? () => setHoveredNav(null) : undefined}
                          className={`flex items-center gap-3 py-1.5 mx-1 rounded-md text-sm transition-colors ${collapsed ? "px-3" : "pl-9 pr-3"} ${ca ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-accent"}`}>
                          {CIcon && <CIcon className="h-3.5 w-3.5 flex-shrink-0" />}
                          {!collapsed && <span>{cl}</span>}
                        </Link>
                      );
                    })}
                  </div>
                );
              }
              const active = isActive(path);
              return (
                <Link key={path} to={path}
                  onMouseEnter={collapsed ? (e) => setHoveredNav({ label, y: e.currentTarget.getBoundingClientRect().top + e.currentTarget.getBoundingClientRect().height / 2 }) : undefined}
                  onMouseLeave={collapsed ? () => setHoveredNav(null) : undefined}
                  className={`flex items-center gap-3 px-3 py-2 mx-1 rounded-md text-sm transition-colors ${active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-accent"}`}>
                  {Icon && <Icon className="h-4 w-4 flex-shrink-0" />}
                  {!collapsed && <span>{label}</span>}
                </Link>
              );
            })
          )}
        </nav>

        <DockedChatSlot />
        <div className="border-t border-border p-2 space-y-1">
          {editingOrder && !collapsed && (
            <Button variant="outline" size="sm" className="w-full justify-start gap-2 text-xs"
              onClick={() => { setEditingOrder(false); }}>
              Done Reordering
            </Button>
          )}
          {editingOrder && !collapsed && (
            <Button variant="outline" size="sm" className="w-full justify-start gap-2 text-xs"
              onClick={resetMenuOrder}>
              Reset Order
            </Button>
          )}
          {!editingOrder && !collapsed && (
            <Button variant="ghost" size="sm" className="w-full justify-start gap-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setEditingOrder(true)}>
              Reorder Menu
            </Button>
          )}
          <Button variant="ghost" size="sm" className="w-full justify-start gap-2 text-slate-400 hover:text-white"
            onClick={() => base44.auth.redirectToLogin()}>
            <LogOut className="h-4 w-4 text-muted-foreground" />
            {!collapsed && "Logout"}
          </Button>
        </div>
        {/* Resize handle */}
        {!collapsed && (
          <div
            onMouseDown={handleResizeStart}
            className="absolute top-0 right-0 w-1.5 h-full cursor-ew-resize z-10 hover:bg-primary/30 transition-colors"
            title="Drag to resize"
          />
        )}
        {/* Collapsed nav tooltip — fixed so overflow:hidden on nav doesn't clip it */}
        {collapsed && hoveredNav && (
          <div
            className="fixed z-[9999] bg-foreground text-background text-xs px-2.5 py-1 rounded shadow-lg pointer-events-none whitespace-nowrap"
            style={{ left: COLLAPSED_WIDTH + 8, top: hoveredNav.y, transform: "translateY(-50%)" }}
          >
            {hoveredNav.label}
          </div>
        )}
      </aside>

      {/* Main Content + Right Panel */}
      <div className="flex-1 flex overflow-hidden min-w-0 print:block print:overflow-visible">
      <div className="flex-1 flex flex-col overflow-hidden min-w-0 print:block print:overflow-visible">
        <header className={`bg-card border-b border-border px-2 sm:px-4 flex items-center gap-1.5 sm:gap-3 print:hidden ${isNarrow ? "py-0.5 [&_button]:h-8" : "py-2"}`}>
          <Button variant="ghost" size="icon" className="h-8 w-8 flex-shrink-0" onClick={goBack} disabled={!canGoBack} title="Go back">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 flex-shrink-0 hidden sm:inline-flex" onClick={goForward} disabled={!canGoForward} title="Go forward">
            <ArrowRight className="h-4 w-4" />
          </Button>
          <div ref={searchRef} className={`flex flex-col gap-0 bg-muted rounded-md px-0 py-0 relative transition-all duration-200 ${searchQuery || showSearchResults ? "flex-1 min-w-0 max-w-md" : "flex-1 min-w-0 sm:flex-none sm:w-48"}`}>
            <div className={`flex items-center gap-2 px-3 ${isNarrow ? "py-1" : "py-1.5"}`}>
              <Search className="h-4 w-4 text-muted-foreground flex-shrink-0" />
              <input 
                placeholder={searchQuery || showSearchResults ? "Search tickets, clients, assets, products, invoices..." : "Search..."} 
                className="bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none flex-1 min-w-0"
                value={searchQuery}
                onChange={handleSearchChange}
                onFocus={() => { setShowSearchResults(true); }}
              />
            </div>
            {showSearchResults && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-md shadow-lg max-h-96 overflow-y-auto z-50">
                {searchLoading ? (
                  <div className="flex items-center justify-center py-4 gap-2 text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Searching...
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="py-4 px-3 text-sm text-muted-foreground text-center">No results found</div>
                ) : (
                  <div className="divide-y divide-border">
                    {searchResults.map((r) => (
                      <button key={`${r.type}-${r.id}`} onClick={() => { navigate(r.path); setSearchQuery(""); setShowSearchResults(false); }}
                        className="w-full text-left px-4 py-2.5 hover:bg-muted transition-colors flex items-center justify-between">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-foreground truncate">{r.title}</p>
                          <p className="text-xs text-muted-foreground">{r.type}{r.number ? ` #${r.number}` : ""}{r.subtitle ? ` - ${r.subtitle}` : ""}{r.email ? ` - ${r.email}` : ""}{r.phone ? ` - ${r.phone}` : ""}{r.tag ? ` - ${r.tag}` : ""}{r.sku ? ` - SKU: ${r.sku}` : ""}{r.barcode ? ` - Barcode: ${r.barcode}` : ""}</p>
                        </div>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground ml-2 flex-shrink-0">{r.type}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="ml-auto flex items-center gap-0.5 sm:gap-2 flex-shrink-0">
            <div className="relative">
              <Button variant="ghost" size="icon" title="Text size" onClick={() => setTextMenu(o => !o)}>
                <Type className="h-4 w-4" />
              </Button>
              {textMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setTextMenu(false)} />
                  <div className="absolute right-0 top-full mt-1 z-50 bg-card border border-border rounded-lg shadow-lg p-1 w-44">
                    <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Text size (this device)</p>
                    {FONT_SIZES.map(f => (
                      <button key={f.key} onClick={() => { setDeviceFontSize(f.key); setTextMenu(false); }}
                        className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md text-sm hover:bg-muted ${textSize === f.key ? "text-primary font-medium" : "text-foreground"}`}>
                        <span>{f.label.replace(" (Default)", "")}</span>
                        <span style={{ fontSize: f.base }} className="font-semibold">Aa</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <Button variant="ghost" size="icon" onClick={() => setTheme(t => t === "dark" ? "light" : "dark")}>
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <NotificationBell userEmail={currentUser?.email} />
            {currentUser && (
              <span className="text-sm text-muted-foreground hidden sm:inline">
                {currentUser.full_name || currentUser.email?.split("@")[0] || ""}
              </span>
            )}
            <Button size="sm" className="gap-1.5" onClick={() => navigate('/tickets/new')} title="New Ticket">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">New Ticket</span>
            </Button>
            {isNarrow && (
              <Button variant="ghost" size="icon" title="Info panel" onClick={() => setInfoOpen(true)}>
                <PanelRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </header>
        <div className="print:hidden"><PhoneOfflineBanner user={currentUser} /></div>
        <main className={`flex-1 overflow-y-auto bg-background relative print:overflow-visible print:h-auto ${hasWindows ? "pb-[38px]" : ""}`}>
          {pageLoading && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/80 z-50">
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <span className="text-sm text-muted-foreground font-medium tracking-wide">Loading.....</span>
              </div>
            </div>
          )}
          <Outlet />
        </main>
        <RecordWindowManager />
      </div>
      {!isNarrow && (
        <div className="print:hidden"><RightInfoPanel clients={clients} currentUser={currentUser} width={rightPanelWidth} onResizeStart={handleRightResizeStart} /></div>
      )}
      {isNarrow && infoOpen && (
        <div className="fixed inset-0 z-[60] print:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setInfoOpen(false)} />
          <div className="absolute right-0 top-0 h-full shadow-2xl">
            <RightInfoPanel clients={clients} currentUser={currentUser} width={Math.min(340, Math.round(window.innerWidth * 0.88))} overlay onClose={() => setInfoOpen(false)} />
          </div>
        </div>
      )}
      </div>
      <div className="print:hidden"><TicketWindowManager clients={clients} /></div>
      <div className="print:hidden"><CLIPopup clients={clients} /></div>
      <div className="print:hidden"><InternalChat currentUser={currentUser} chatPermission={chatEnabled} /></div>
      <ClickitUnlockHost />
    </div>
  );
}
import { useState, useEffect, useMemo, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { useRowHeight } from "@/hooks/useRowHeight";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { Plus, Search, Ticket, AlertTriangle, Trash2, Clock, Upload, Printer, Download, Layers, EyeOff, GripVertical, ExternalLink, Bookmark, MessageSquare, SlidersHorizontal, X } from "lucide-react";
import { useCompactScreen } from "@/hooks/useCompactScreen";
import BulkSMSModal from "@/components/tickets/BulkSMSModal";
import { generateTicketLabel, generateBarcodeUrl, printTicketLabel } from "@/utils/labelPrinting";
import { getPrintSettings } from "@/utils/printWithSettings";
import ImportCSVModal from "@/components/shared/ImportCSVModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useNavigate } from "react-router-dom";
import { recordWindowStore } from "@/lib/recordWindowStore";
import { useColumnConfig } from "@/hooks/useColumnConfig";
import ColumnCustomizer from "@/components/shared/ColumnCustomizer";
import { useAuth } from "@/lib/AuthContext";
import TicketViewManager, { GROUP_OPTIONS, SORT_FIELDS } from "@/components/tickets/TicketViewManager";
import GroupedTicketList from "@/components/tickets/GroupedTicketList";
import { useTicketViews } from "@/hooks/useTicketViews";
import { useTicketTypes, currentTicketType, loadTicketTypeAliases } from "@/hooks/useTicketTypes";
import StatusMultiSelect from "@/components/tickets/StatusMultiSelect";
import { useUserPreferences } from "@/hooks/useUserPreferences";


const DEFAULT_TICKET_COLUMNS = [
  { key: "ticket_number", label: "#", width: 80 },
  { key: "title", label: "Title", width: 260 },
  { key: "ticket_type", label: "Type", width: 140 },
  { key: "client_id", label: "Client", width: 160 },
  { key: "assigned_to", label: "Assigned To", width: 130, visible: false },
  { key: "status", label: "Status", width: 140 },
  { key: "priority", label: "Priority", width: 100 },
  { key: "sla_due_date", label: "SLA Due", width: 100 },
  { key: "due_date", label: "Due Date", width: 100, visible: false },
  { key: "created_date", label: "Created", width: 100, visible: false },
];

const WORKSHOP_STATUSES = ["Awaiting Device", "In Diagnosis", "Awaiting Parts", "Repair in Progress", "QC Testing", "Ready for Collection"];
const RMM_STATUSES = ["New", "Assigned", "Waiting on Client", "Escalated", "Resolved"];
const RESOLVED_STATUSES = ["Resolved", "Closed", "Ready for Collection", "Cancelled"];
// Hidden when no status is picked ("Open tickets"). "Ready for Collection" stays visible:
// the job isn't finished until the customer has collected (and paid).
const HIDDEN_BY_DEFAULT = ["Resolved", "Closed", "Cancelled"];
const ALL_STATUSES = [...new Set([...WORKSHOP_STATUSES, ...RMM_STATUSES, ...RESOLVED_STATUSES])];

export default function Tickets() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [userProfile, setUserProfile] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [clients, setClients] = useState([]);

  const _sf = (() => { try { return JSON.parse(sessionStorage.getItem("tickets_filters") || "{}"); } catch { return {}; } })();
  const urlParams = new URLSearchParams(window.location.search);

  const [search, setSearch] = useState(_sf.search || "");
  // Phones: the toolbars fold away behind a "Filters" button so the list gets the screen.
  const compact = useCompactScreen();
  const [toolsOpen, setToolsOpen] = useState(() => { try { return localStorage.getItem("ticketsToolsOpen") === "1"; } catch { return false; } });
  const toggleTools = () => setToolsOpen(o => { try { localStorage.setItem("ticketsToolsOpen", o ? "0" : "1"); } catch { /* */ } return !o; });
  const [tagFilter, setTagFilter] = useState(_sf.tagFilter || "");
  const [availableTicketTags, setAvailableTicketTags] = useState([]);
  const [clientFilter, setClientFilter] = useState(urlParams.get("client_id") || "");
  const [typeFilter, _setTypeFilter] = useState(urlParams.get("type") || _sf.typeFilter || "All");
  const setTypeFilter = (v) => { _setTypeFilter(v); setTicketPref("typeFilter", v); };
  const [statusFilter, setStatusFilter] = useState(_sf.statusFilter || []); // empty = All
  const [priorityFilter, _setPriorityFilter] = useState(_sf.priorityFilter || "All");
  const setPriorityFilter = (v) => { _setPriorityFilter(v); setTicketPref("priorityFilter", v); };
  const [assigneeFilter, _setAssigneeFilter] = useState(_sf.assigneeFilter || "All");
  const [periodFilter, setPeriodFilter] = useState(_sf.periodFilter || "all");
  const [periodFrom, setPeriodFrom] = useState(_sf.periodFrom || "");
  const [periodTo, setPeriodTo] = useState(_sf.periodTo || "");
  const setAssigneeFilter = (v) => { _setAssigneeFilter(v); setTicketPref("assigneeFilter", v); };
  const [view, setView] = useState(_sf.view || "list");

  // Persist ticket filters
  useEffect(() => {
    sessionStorage.setItem("tickets_filters", JSON.stringify({
      search, tagFilter, typeFilter, statusFilter, priorityFilter, assigneeFilter, periodFilter, periodFrom, periodTo, view,
    }));
  }, [search, tagFilter, typeFilter, statusFilter, priorityFilter, assigneeFilter, periodFilter, periodFrom, periodTo, view]);
  const { prefs: ticketPrefs, setPref: setTicketPref, prefsLoaded: prefsLoaded } = useUserPreferences("tickets_prefs", user?.id, {
    sortField: "created_date",
    sortDir: "desc",
    groupBy: "none",
    hiddenGroups: [],
    typeFilter: "All",
    priorityFilter: "All",
    assigneeFilter: "All",
    boardCardSort: "priority",
    boardCardSortDir: "asc",
  });

  const sortField = ticketPrefs.sortField;
  const setSortField = (v) => setTicketPref("sortField", v);
  const sortDir = ticketPrefs.sortDir;
  const setSortDir = (fn) => setTicketPref("sortDir", typeof fn === "function" ? fn(ticketPrefs.sortDir) : fn);
  const groupBy = ticketPrefs.groupBy;
  const setGroupBy = (v) => setTicketPref("groupBy", v);
  const hiddenGroups = ticketPrefs.hiddenGroups || [];
  const setHiddenGroups = (fn) => setTicketPref("hiddenGroups", typeof fn === "function" ? fn(ticketPrefs.hiddenGroups || []) : fn);
  const setEditTicket = (t) => { if (t?.id) navigate(`/tickets/${t.id}`); else navigate(`/tickets/new`); };
  const setShowModal = (open) => { if (open) navigate(`/tickets/new`); };
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState([]);
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkPriority, setBulkPriority] = useState("");
  const [bulkAssignee, setBulkAssignee] = useState("");
  const [bulkType, setBulkType] = useState("");
  const { columns: ticketCols, visibleColumns, toggleColumn, setWidth, resetColumns, reorderColumns, applyColumns } = useColumnConfig("tickets_columns", DEFAULT_TICKET_COLUMNS, user?.id);
  const { py } = useRowHeight();
  const { savedViews, defaultViewId, saveView, deleteView, setDefault, getDefaultView } = useTicketViews(user?.id);
  const { ticketTypes, loading: ticketTypesLoading } = useTicketTypes();
  // A filter saved (or linked) under a type's old name follows the rename.
  useEffect(() => {
    if (ticketTypesLoading) return;
    loadTicketTypeAliases().then(() => {
      const cur = currentTicketType(typeFilter);
      if (typeFilter !== "All" && cur !== typeFilter) _setTypeFilter(cur);
    });
  }, [ticketTypesLoading, typeFilter]);

  // Fetch own full profile via auth.me() to get custom fields like username
  useEffect(() => {
    base44.auth.me()
      .then(me => { if (me) setUserProfile(me); })
      .catch(() => {});
  }, []);



  const toggleHideGroup = (key) => setHiddenGroups(h => h.includes(key) ? h.filter(k => k !== key) : [...h, key]);
  const [showImport, setShowImport] = useState(false);
  const [importKey, setImportKey] = useState(0);
  const [printing, setPrinting] = useState(false);
  const [showBulkSMS, setShowBulkSMS] = useState(false);

  const TICKET_FIELD_MAP = {
    "Ticket #": "ticket_number", "ticket_number": "ticket_number",
    "Title": "title", "title": "title",
    "Description": "description", "description": "description",
    "Type": "ticket_type", "ticket_type": "ticket_type",
    "Status": "status", "status": "status",
    "Priority": "priority", "priority": "priority",
    "Client": "client_id", "client_id": "client_id",
    "Assigned To": "assigned_to", "assigned_to": "assigned_to",
    "Due Date": "due_date", "due_date": "due_date",
    "SLA Due Date": "sla_due_date", "sla_due_date": "sla_due_date",
    "Tags": "tags", "tags": "tags",
    "Notes": "notes",
  };

  const handleImport = async (rows) => {
    await base44.entities.Ticket.bulkCreate(rows.map(r => ({
      ticket_number: r.ticket_number || "",
      title: r.title || "Imported Ticket",
      description: r.description || "",
      ticket_type: r.ticket_type || "Break/Fix Onsite",
      status: r.status || "New",
      priority: r.priority || "Medium",
      client_id: r.client_id || "",
      assigned_to: r.assigned_to || "",
      due_date: r.due_date || "",
      sla_due_date: r.sla_due_date || "",
      tags: r.tags ? r.tags.split("|").map(t => t.trim()).filter(Boolean) : [],
    })));
    load();
  };

  const exportCSV = () => {
    const headers = ["ticket_number", "title", "description", "ticket_type", "status", "priority", "client_id", "assigned_to", "due_date", "sla_due_date", "created_date"];
    const escape = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filtered.map(t => headers.map(h => {
      if (h === "client_id") return escape(getClientName(t.client_id));
      if (h === "tags") return escape((t.tags || []).join("|"));
      return escape(t[h]);
    }).join(","));
    const blob = new Blob([headers.join(",") + "\n" + rows.join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "tickets.csv"; a.click();
  };

  const load = () => {
    setLoading(true);
    // Fetch tickets first, then stagger the client list to avoid rate-limit bursts
    base44.entities.Ticket.list("-created_date", 5000)
      .then(t => { setTickets(t); setLoading(false); })
      .catch(() => setLoading(false));
    setTimeout(() => {
      base44.entities.Client.list().then(c => setClients(c)).catch(() => {});
    }, 400);
  };
  
  // Apply persisted prefs once loaded from DB (for local state that can't be derived inline)
  const [prefsApplied, setPrefsApplied] = useState(false);
  useEffect(() => {
    if (!prefsLoaded || prefsApplied) return;
    if (!urlParams.get("type") && ticketPrefs.typeFilter) _setTypeFilter(ticketPrefs.typeFilter);
    if (ticketPrefs.priorityFilter) _setPriorityFilter(ticketPrefs.priorityFilter);
    if (ticketPrefs.assigneeFilter) _setAssigneeFilter(ticketPrefs.assigneeFilter);
    setPrefsApplied(true);
  }, [prefsLoaded]);

  // Apply default view once views are loaded and tickets available
  const [defaultApplied, setDefaultApplied] = useState(false);
  useEffect(() => {
    if (defaultApplied || savedViews.length === 0) return;
    const def = getDefaultView();
    if (def) applyView(def);
    setDefaultApplied(true);
  }, [savedViews]);

  const applyView = (v) => {
    const c = v.config;
    if (c.groupBy !== undefined) setGroupBy(c.groupBy);
    if (c.sortField) setSortField(c.sortField);
    if (c.sortDir) setSortDir(c.sortDir);
    if (c.typeFilter !== undefined) setTypeFilter(c.typeFilter);
    if (c.statusFilter !== undefined) setStatusFilter(Array.isArray(c.statusFilter) ? c.statusFilter : (c.statusFilter === "All" ? [] : [c.statusFilter]));
    if (c.priorityFilter !== undefined) setPriorityFilter(c.priorityFilter);
    if (c.columns) applyColumns(c.columns);
  };

  const handleSaveView = async (name) => {
    await saveView(name, { groupBy, sortField, sortDir, typeFilter, statusFilter, priorityFilter, columns: ticketCols });
  };



  useEffect(() => {
    const timer = setTimeout(() => {
      base44.entities.AppSetting.filter({ key: "tags_ticket" }).then(r => {
        if (r[0]) { try { setAvailableTicketTags(JSON.parse(r[0].value || "[]")); } catch {} }
      }).catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    load();
    const unsubscribe = base44.entities.Ticket.subscribe((event) => {
      if (event.type === 'create') setTickets(prev => [event.data, ...prev]);
      else if (event.type === 'update') setTickets(prev => prev.map(t => t.id === event.id ? event.data : t));
      else if (event.type === 'delete') setTickets(prev => prev.filter(t => t.id !== event.id));
    });
    return () => unsubscribe();
  }, []);

  const toggleSelect = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const toggleAll = () => setSelected(s => s.length === filtered.length ? [] : filtered.map(t => t.id));

  const bulkUpdate = async (patch) => {
    if (selected.length > 5 && !confirm(`You are about to update ${selected.length} tickets. Are you sure?`)) return;
    await base44.entities.Ticket.bulkUpdate(selected.map(id => ({ id, ...patch })));
    setSelected([]); load();
  };

  const bulkDelete = async () => {
    if (!confirm(`Delete ${selected.length} ticket(s)? This cannot be undone.`)) return;
    await base44.entities.Ticket.deleteMany({ id: { $in: selected } });
    setSelected([]); load();
  };

  const getClientName = (id) => {
    if (!id) return "-";
    const client = clients.find(c => c.id === id) || clients.find(c => c.client_ref === String(id));
    return client?.company_name || "-";
  };

  const handleSort = (field) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else {
      setSortField(field);
      const dateFields = ["created_date", "due_date", "sla_due_date"];
      setSortDir(dateFields.includes(field) ? "desc" : "asc");
    }
  };

  const priorityColors = { Critical: "red", High: "orange", Normal: "slate", Medium: "yellow", Low: "blue" };
  const statusColors = { New: "blue", Assigned: "purple", Resolved: "green", Escalated: "red", "Waiting on Client": "yellow", "In Diagnosis": "orange", "Repair in Progress": "purple", "QC Testing": "cyan", "Ready for Collection": "green", "Awaiting Parts": "yellow", "Awaiting Device": "slate" };
  const [statusHexColors, setStatusHexColors] = useState({});
  const [partsOrders, setPartsOrders] = useState([]);
  const [thirdPartyRepairTicketIds, setThirdPartyRepairTicketIds] = useState(new Set());

  useEffect(() => {
    // Stagger status config load to avoid rate limiting on mount
    const statusTimer = setTimeout(() => {
      base44.entities.StatusConfig.filter({ category: { $in: ["Workshop", "RMM/Service"] } }).then(configs => {
        const map = {};
        configs.forEach(c => { if (c.name && c.color) map[c.name] = c.color; });
        setStatusHexColors(map);
      }).catch(() => {});
    }, 200);

    // Stagger secondary loads to avoid rate limiting
    const partsTimer = setTimeout(() => {
      base44.entities.PartsOrder.list('-created_date', 1000).then(setPartsOrders).catch(() => {});
    }, 500);

    const repairsTimer = setTimeout(() => {
      base44.entities.ThirdPartyRepair.filter({ status: { $nin: ["returned", "cancelled"] } }, null, 2000)
        .then(repairs => setThirdPartyRepairTicketIds(new Set(repairs.map(r => r.ticket_id))))
        .catch(() => {});
    }, 1000);

    const unsubParts = base44.entities.PartsOrder.subscribe((event) => {
      if (event.type === 'create') setPartsOrders(prev => [event.data, ...prev]);
      else if (event.type === 'update') setPartsOrders(prev => prev.map(o => o.id === event.id ? event.data : o));
      else if (event.type === 'delete') setPartsOrders(prev => prev.filter(o => o.id !== event.id));
    });

    return () => { clearTimeout(statusTimer); clearTimeout(partsTimer); clearTimeout(repairsTimer); unsubParts(); };
  }, []);

  const isSLABreached = (t) => t.sla_due_date && new Date(t.sla_due_date) < new Date() && !["Resolved", "Closed", "Ready for Collection"].includes(t.status);

  const handlePrintLabel = async (ticket) => {
    if (!ticket.client_id || !ticket.ticket_number) {
      alert("Ticket must have a client and ticket number to print label");
      return;
    }
    try {
      setPrinting(true);
      const client = clients.find(c => c.id === ticket.client_id);
      await printTicketLabel(ticket, client);
    } catch (err) {
      console.error("Label printing failed:", err);
      alert("Failed to generate label. Check console for details.");
    } finally {
      setPrinting(false);
    }
  };

  const handleBulkPrintLabels = async () => {
    if (selected.length === 0) {
      alert("Select tickets to print labels");
      return;
    }
    try {
      setPrinting(true);
      // Direct printing: send each label straight to the label printer
      const cfg = await getPrintSettings("labels");
      if (cfg.direct_printer_uri) {
        const failed = [];
        for (const ticketId of selected) {
          const ticket = filtered.find(t => t.id === ticketId);
          if (!ticket?.ticket_number) continue;
          try { await printTicketLabel(ticket, clients.find(c => c.id === ticket.client_id), { quiet: true }); }
          catch (e) { failed.push(`#${ticket.ticket_number}: ${e.message}`); }
        }
        if (failed.length) alert(`Some labels didn't print:\n${failed.join("\n")}`);
        setSelected([]);
        return;
      }
      for (const ticketId of selected) {
        const ticket = filtered.find(t => t.id === ticketId);
        if (!ticket.client_id || !ticket.ticket_number) continue;
        const client = clients.find(c => c.id === ticket.client_id);
        const barcodeUrl = await generateBarcodeUrl(ticket.ticket_number);
        const html = await generateTicketLabel(ticket, client, barcodeUrl);
        const printWindow = window.open('', '', 'height=600,width=800');
        printWindow.document.write(html);
        printWindow.document.close();
        await new Promise(resolve => setTimeout(resolve, 500));
        printWindow.print();
      }
      setSelected([]);
    } catch (err) {
      console.error("Bulk label printing failed:", err);
      alert("Failed to generate labels. Check console for details.");
    } finally {
      setPrinting(false);
    }
  };

  // Base filters shared between list and board (everything except status filter)
  // Shared base filters (no status filter) — used for board view so ALL statuses are visible
  const baseFiltered = useMemo(() => tickets
    .filter(t => !clientFilter || t.client_id === clientFilter)
    .filter(t => {
      const q = search.toLowerCase().trim().replace(/^#/, "");
      if (!q) return true;
      return t.title?.toLowerCase().includes(q) ||
             t.ticket_number?.includes(q) ||
             t.booking_ref?.toLowerCase().includes(q) ||
             getClientName(t.client_id).toLowerCase().includes(q);
    })
    .filter(t => typeFilter === "All" || t.ticket_type === typeFilter)
    .filter(t => priorityFilter === "All" || t.priority === priorityFilter)
    .filter(t => {
      if (periodFilter === "all") return true;
      const created = new Date(t.custom_fields?.syncro_created_at || t.created_date || 0);
      const now = new Date();
      if (periodFilter === "today") return created.toDateString() === now.toDateString();
      if (periodFilter === "week") { const weekAgo = new Date(now); weekAgo.setDate(now.getDate() - 7); return created >= weekAgo; }
      if (periodFilter === "month") { const monthAgo = new Date(now); monthAgo.setMonth(now.getMonth() - 1); return created >= monthAgo; }
      if (periodFilter === "custom") {
        if (periodFrom && created < new Date(periodFrom)) return false;
        if (periodTo) { const to = new Date(periodTo); to.setHours(23,59,59,999); if (created > to) return false; }
        return true;
      }
      return true;
    })
    .filter(t => !tagFilter || (t.tags || []).includes(tagFilter))
    .filter(t => {
      if (assigneeFilter === "All") return true;
      if (assigneeFilter !== "me" || !t.assigned_to) return false;
      const assigned = t.assigned_to.toLowerCase();
      const myUsername = (userProfile?.username || userProfile?.data?.username || user?.username || "").toLowerCase();
      const myFullName = (user?.full_name || "").toLowerCase();
      const myEmail = (user?.email || "").toLowerCase();
      return (myUsername && assigned === myUsername) ||
             (myFullName && assigned === myFullName) ||
             (myEmail && assigned === myEmail);
    }), [tickets, clients, search, clientFilter, typeFilter, priorityFilter, assigneeFilter, periodFilter, periodFrom, periodTo, userProfile, user, tagFilter]);

  // List view: additionally apply status filter (default hides resolved)
  const filtered = useMemo(() => baseFiltered
    // No status picked: hide finished tickets — unless searching, so a ticket number or name
    // always finds the ticket whatever its status.
    .filter(t => statusFilter.length === 0 ? (search.trim() !== "" || !HIDDEN_BY_DEFAULT.includes(t.status)) : statusFilter[0] === "*" || statusFilter.includes(t.status))
    .sort((a, b) => {
      let av = a[sortField] || "";
      let bv = b[sortField] || "";
      if (sortField === "created_date") {
        av = a.custom_fields?.syncro_created_at || a.created_date || "";
        bv = b.custom_fields?.syncro_created_at || b.created_date || "";
      }
      return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    }), [baseFiltered, statusFilter, sortField, sortDir, search]);
  const hiddenFinished = statusFilter.length === 0 && !search.trim() ? baseFiltered.filter(t => HIDDEN_BY_DEFAULT.includes(t.status)).length : 0;

  const groupedData = useMemo(() => {
    if (groupBy === "none") return [{ key: "__all__", tickets: filtered }];
    const map = {};
    for (const t of filtered) {
      const key = t[groupBy] || "Unassigned";
      if (!map[key]) map[key] = [];
      map[key].push(t);
    }
    // Sort groups: priority order, then alphabetical
    const PRIORITY_ORDER = ["Critical", "High", "Normal", "Medium", "Low"];
    // Only include groups that have tickets
    const entries = Object.entries(map).filter(([, tickets]) => tickets.length > 0);
    if (groupBy === "priority") {
      entries.sort(([a], [b]) => {
        const ai = PRIORITY_ORDER.indexOf(a), bi = PRIORITY_ORDER.indexOf(b);
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      });
    } else {
      entries.sort(([a], [b]) => a.localeCompare(b));
    }
    return entries.map(([key, tickets]) => ({ key, tickets }));
  }, [filtered, groupBy]);

  const boardStatusesKey = typeFilter !== "All" && typeFilter === currentTicketType("Workshop Repair") ? "workshop" : "all";
  // Include any statuses on real tickets that aren't in the predefined list
  const extraStatuses = [...new Set(tickets.map(t => t.status).filter(s => s && !ALL_STATUSES.includes(s)))];
  const defaultBoardStatuses = boardStatusesKey === "workshop" ? WORKSHOP_STATUSES : [...ALL_STATUSES, ...extraStatuses];
  const boardOrderPrefKey = `boardColOrder_${boardStatusesKey}`;
  const boardColOrder = ticketPrefs[boardOrderPrefKey] || defaultBoardStatuses;
  const setBoardColOrder = (v) => setTicketPref(boardOrderPrefKey, v);

  const boardCardSort = ticketPrefs.boardCardSort || "priority";
  const setBoardCardSort = (v) => setTicketPref("boardCardSort", v);
  const boardCardSortDir = ticketPrefs.boardCardSortDir || "asc";
  const setBoardCardSortDir = (v) => setTicketPref("boardCardSortDir", v);

  // Which statuses are visible on the board (persisted) — default = all
  const boardVisibleStatusesPrefKey = `boardVisibleStatuses_${boardStatusesKey}`;
  const boardVisibleStatuses = ticketPrefs[boardVisibleStatusesPrefKey] || defaultBoardStatuses;
  const setBoardVisibleStatuses = (v) => setTicketPref(boardVisibleStatusesPrefKey, v);
  const [showBoardStatusPicker, setShowBoardStatusPicker] = useState(false);
  const boardStatusPickerRef = useRef(null);

  // Close picker on outside click
  useEffect(() => {
    if (!showBoardStatusPicker) return;
    const handler = (e) => { if (boardStatusPickerRef.current && !boardStatusPickerRef.current.contains(e.target)) setShowBoardStatusPicker(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showBoardStatusPicker]);

  const toggleBoardStatus = (s) => {
    if (boardVisibleStatuses.includes(s)) {
      if (boardVisibleStatuses.length === 1) return; // keep at least one
      setBoardVisibleStatuses(boardVisibleStatuses.filter(x => x !== s));
    } else {
      setBoardVisibleStatuses([...boardVisibleStatuses, s]);
    }
  };

  // Sync if statuses change (e.g. filter switch) - preserve user drag order, respect visibility
  const orderedBoardStatuses = useMemo(() => {
    const order = boardColOrder.filter(s => defaultBoardStatuses.includes(s) && boardVisibleStatuses.includes(s));
    const missing = defaultBoardStatuses.filter(s => !order.includes(s) && boardVisibleStatuses.includes(s));
    return [...order, ...missing];
  }, [boardColOrder, boardStatusesKey, boardVisibleStatuses]);

  const onBoardDragEnd = (result) => {
    if (!result.destination) return;
    const next = [...orderedBoardStatuses];
    const [moved] = next.splice(result.source.index, 1);
    next.splice(result.destination.index, 0, moved);
    setBoardColOrder(next);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        <span className="text-sm font-medium">Fetching tickets...</span>
      </div>
    );
  }

  if (view === "board") {
    return (
      <div className="p-4 space-y-3 h-full flex flex-col overflow-hidden">
        <div className="flex items-center justify-between flex-shrink-0 flex-wrap gap-2">
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Ticket className="h-6 w-6 text-primary" /> Tickets</h1>
          <div className="flex gap-2 flex-wrap items-center">
            <div className="flex rounded-lg border border-input overflow-hidden text-xs">
              <button onClick={() => setAssigneeFilter("All")} className={`px-3 py-1.5 transition-colors ${assigneeFilter === "All" ? "bg-blue-600 text-white" : "bg-background text-muted-foreground hover:text-foreground"}`}>All</button>
              <button onClick={() => setAssigneeFilter("me")} className={`px-3 py-1.5 transition-colors border-l border-input ${assigneeFilter === "me" ? "bg-blue-600 text-white" : "bg-background text-muted-foreground hover:text-foreground"}`}>Assigned to Me</button>
            </div>
            {/* Board status picker */}
            <div className="relative" ref={boardStatusPickerRef}>
              <button
                onClick={() => setShowBoardStatusPicker(v => !v)}
                className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 h-7 border border-input rounded bg-background text-foreground hover:bg-muted transition-colors"
              >
                <span>Columns ({boardVisibleStatuses.length}/{defaultBoardStatuses.length})</span>
                <span className="text-muted-foreground">▾</span>
              </button>
              {showBoardStatusPicker && (
                <div className="absolute right-0 top-full mt-1 z-50 bg-card border border-border rounded-lg shadow-xl p-2 min-w-[180px] space-y-0.5">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase px-1 pb-1">Show columns</p>
                  {defaultBoardStatuses.map(s => (
                    <label key={s} className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-muted cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={boardVisibleStatuses.includes(s)}
                        onChange={() => toggleBoardStatus(s)}
                        className="rounded"
                      />
                      <span>{s}</span>
                      <span className="ml-auto text-muted-foreground text-[10px]">{baseFiltered.filter(t => t.status === s).length}</span>
                    </label>
                  ))}
                  <div className="border-t border-border mt-1 pt-1 flex gap-1">
                    <button onClick={() => setBoardVisibleStatuses(defaultBoardStatuses)} className="text-[10px] text-primary hover:underline px-1">All</button>
                    <button onClick={() => setBoardVisibleStatuses(defaultBoardStatuses.filter(s => baseFiltered.some(t => t.status === s)))} className="text-[10px] text-primary hover:underline px-1">Active only</button>
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center gap-1 text-xs">
              <span className="text-muted-foreground">Sort cards</span>
              <select value={boardCardSort} onChange={e => { setBoardCardSort(e.target.value); }}
                className="bg-background border border-input text-foreground text-xs rounded px-2 py-1 h-7">
                <option value="priority">Priority</option>
                <option value="created_date">Created</option>
                <option value="sla_due_date">SLA Due</option>
                <option value="due_date">Due Date</option>
                <option value="title">Title</option>
              </select>
              <button onClick={() => { setBoardCardSortDir(boardCardSortDir === "asc" ? "desc" : "asc"); }}
                className="px-2 py-1 h-7 border border-input rounded bg-background text-muted-foreground hover:text-foreground transition-colors text-xs">
                {boardCardSortDir === "asc" ? "↑" : "↓"}
              </button>
            </div>
            <Button variant="outline" size="sm" onClick={() => setView("list")}>List View</Button>
            <Button size="sm" className="bg-primary text-primary-foreground">Kanban</Button>
            <Button variant="outline" size="sm" onClick={exportCSV}><Download className="h-4 w-4 mr-1" /> Export</Button>
            <Button size="sm" className="bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => navigate('/tickets/new')}>
              <Plus className="h-4 w-4 mr-1" /> New Ticket
            </Button>
          </div>
        </div>
        <DragDropContext onDragEnd={onBoardDragEnd}>
          <Droppable droppableId="board-columns" direction="horizontal">
            {(provided) => (
              <div
                ref={provided.innerRef}
                {...provided.droppableProps}
                className="flex gap-4 overflow-x-auto pb-2 flex-1 min-h-0"
              >
                {orderedBoardStatuses.filter(status => baseFiltered.some(t => t.status === status)).map((status, index) => {
                  const col = baseFiltered.filter(t => t.status === status);
                  const sc = statusColors[status] || "slate";
                  const scHex = statusHexColors[status];
                  const isEmpty = col.length === 0;
                  const isHidden = hiddenGroups.includes(status);
                  const isMinimised = isEmpty && !isHidden;

                  return (
                    <Draggable key={status} draggableId={status} index={index}>
                      {(drag, snapshot) => (
                        <div
                          ref={drag.innerRef}
                          {...drag.draggableProps}
                          className={`flex-shrink-0 flex flex-col bg-card border border-border rounded-xl transition-all ${
                            isHidden ? "w-10 opacity-40" : isMinimised ? "w-14 opacity-60" : "w-64"
                          } ${snapshot.isDragging ? "shadow-xl ring-2 ring-blue-400/50" : ""}`}
                        >
                          {/* Header */}
                          <div className={`border-b border-border flex items-center justify-between flex-shrink-0 ${
                            isHidden || isMinimised ? "flex-col gap-1 px-1 py-2" : "px-2 py-2"
                          }`}>
                            {isHidden || isMinimised ? (
                              <>
                                <div {...drag.dragHandleProps} className="cursor-grab text-muted-foreground hover:text-foreground">
                                  <GripVertical className="h-3 w-3" />
                                </div>
                                <span
                                  className={`text-xs font-semibold ${scHex ? "" : `text-${sc}-500`}`}
                                  style={{ writingMode: "vertical-rl", textOrientation: "mixed", transform: "rotate(180deg)", whiteSpace: "nowrap", maxHeight: 110, overflow: "hidden", ...(scHex ? { color: scHex } : {}) }}
                                >
                                  {status}
                                </span>
                                <span className="text-xs bg-muted text-muted-foreground px-1 py-0.5 rounded text-center">{col.length}</span>
                                {isHidden && (
                                  <button onClick={() => toggleHideGroup(status)} title="Show" className="text-muted-foreground hover:text-foreground transition-colors">
                                    <EyeOff className="h-3 w-3" />
                                  </button>
                                )}
                              </>
                            ) : (
                              <>
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <div {...drag.dragHandleProps} className="cursor-grab text-muted-foreground hover:text-foreground flex-shrink-0">
                                    <GripVertical className="h-3.5 w-3.5" />
                                  </div>
                                  <span className={`text-xs font-semibold truncate ${scHex ? "" : `text-${sc}-500`}`} style={scHex ? { color: scHex } : {}}>{status}</span>
                                </div>
                                <div className="flex items-center gap-1 flex-shrink-0">
                                  <span className="text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded">{col.length}</span>
                                  <button onClick={() => toggleHideGroup(status)} title="Hide column" className="text-muted-foreground hover:text-foreground transition-colors">
                                    <EyeOff className="h-3 w-3" />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>

                          {/* Cards */}
                          {!isHidden && !isMinimised && (
                            <div className="p-2 space-y-2 overflow-y-auto flex-1">
                             {[...col].sort((a, b) => {
                               const PRIORITY_ORDER = ["Critical", "High", "Normal", "Medium", "Low"];
                               let av, bv;
                               if (boardCardSort === "priority") {
                                 av = PRIORITY_ORDER.indexOf(a.priority); if (av === -1) av = 99;
                                 bv = PRIORITY_ORDER.indexOf(b.priority); if (bv === -1) bv = 99;
                                 return boardCardSortDir === "asc" ? av - bv : bv - av;
                               } else if (boardCardSort === "created_date") {
                                 av = new Date(a.custom_fields?.syncro_created_at || a.created_date || 0);
                                 bv = new Date(b.custom_fields?.syncro_created_at || b.created_date || 0);
                               } else {
                                 av = new Date(a[boardCardSort] || 0);
                                 bv = new Date(b[boardCardSort] || 0);
                               }
                               if (boardCardSort === "title") {
                                 av = a.title || ""; bv = b.title || "";
                                 return boardCardSortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
                               }
                               return boardCardSortDir === "asc" ? av - bv : bv - av;
                             }).map(t => (
                                <button key={t.id} onClick={() => navigate(`/tickets/${t.id}`)} className="w-full text-left block p-3 bg-muted rounded-lg hover:bg-accent transition-colors">
                                  <div className="flex items-start justify-between gap-2 mb-1">
                                    <span className="text-xs font-mono text-muted-foreground">#{t.ticket_number}</span>
                                    <span className={`px-1.5 py-0.5 rounded text-xs bg-${priorityColors[t.priority] || "slate"}-500/20 text-${priorityColors[t.priority] || "slate"}-600`}>{t.priority}</span>
                                  </div>
                                  <p className="text-sm text-foreground font-medium leading-snug">{t.title}</p>
                                  <p className="text-xs text-muted-foreground mt-1">{getClientName(t.client_id)}</p>
                                  {isSLABreached(t) && <div className="flex items-center gap-1 mt-1 text-red-500 text-xs"><AlertTriangle className="h-3 w-3" /> SLA Breached</div>}
                                </button>
                              ))}
                            </div>
                          )}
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
        </div>
        );
        }

  const activeFilters = [typeFilter !== "All", priorityFilter !== "All", assigneeFilter !== "All", periodFilter !== "all", !!tagFilter, !!clientFilter].filter(Boolean).length;
  const folded = compact && !toolsOpen;

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <div className="flex-shrink-0 px-3 pt-2 space-y-1">
      {compact && (
        <div className="flex items-center gap-1.5">
          <h1 className="text-base font-bold text-foreground flex items-center gap-1 flex-shrink-0"><Ticket className="h-4 w-4 text-primary" /> {filtered.length}</h1>
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search tickets…" className="pl-8 h-8 text-sm" />
          </div>
          <Button variant={toolsOpen ? "default" : "outline"} size="sm" className="h-8 px-2.5 gap-1 flex-shrink-0" onClick={toggleTools} title={toolsOpen ? "Hide filters" : "Filters and options"}>
            {toolsOpen ? <X className="h-4 w-4" /> : <SlidersHorizontal className="h-4 w-4" />}
            {!toolsOpen && activeFilters > 0 && <span className="text-xs font-semibold">{activeFilters}</span>}
          </Button>
          <Button size="sm" className="h-8 w-8 p-0 flex-shrink-0" onClick={() => navigate('/tickets/new')} title="New Ticket"><Plus className="h-4 w-4" /></Button>
        </div>
      )}
      {!folded && (<>
      <div className={`flex items-center justify-between flex-wrap gap-2 ${compact ? "hidden" : ""}`}>
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold text-foreground flex items-center gap-1.5"><Ticket className="h-5 w-5 text-primary" /> Tickets <span className="text-sm font-normal text-muted-foreground">({filtered.length})</span></h1>
          <div className="flex gap-2 ml-2">
            <div className="inline-flex items-center gap-1 px-2 py-1 bg-red-500/10 rounded-full border border-red-500/20 text-xs">
              <AlertTriangle className="h-3 w-3 text-red-500" />
              <span className="font-semibold text-red-500">{filtered.filter(t => t.priority === "Critical").length}</span>
            </div>
            <div className="inline-flex items-center gap-1 px-2 py-1 bg-orange-500/10 rounded-full border border-orange-500/20 text-xs">
              <Clock className="h-3 w-3 text-orange-500" />
              <span className="font-semibold text-orange-500">{filtered.filter(t => isSLABreached(t)).length}</span>
            </div>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => setView("list")} className="bg-accent">List</Button>
          <Button variant="outline" size="sm" onClick={() => setView("board")}>Board</Button>
          <Button variant="outline" size="sm" onClick={exportCSV}><Download className="h-4 w-4 mr-1" /> Export</Button>
          <Button variant="outline" size="sm" onClick={() => { setImportKey(k => k + 1); setShowImport(true); }}><Upload className="h-4 w-4 mr-1" /> Import</Button>
          <ColumnCustomizer columns={ticketCols} onToggle={toggleColumn} onReset={resetColumns} onReorder={reorderColumns} />
          <TicketViewManager
            currentConfig={{ groupBy, sortField, sortDir, typeFilter, statusFilter, priorityFilter }}
            savedViews={savedViews}
            onApplyView={applyView}
            onSaveView={handleSaveView}
            onDeleteView={deleteView}
            onSetDefault={setDefault}
            defaultViewId={defaultViewId}
          />
          <Button size="sm" className="bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => navigate('/tickets/new')}>
            <Plus className="h-4 w-4 mr-1" /> New Ticket
          </Button>
        </div>
      </div>

      </>)}

      {selected.length > 0 && (
        <div className="flex items-center gap-3 px-4 py-2 bg-primary/10 border border-primary/30 rounded-lg flex-wrap">
          <span className="text-sm font-medium text-primary">{selected.length} selected</span>
          <select value={bulkStatus} onChange={e => { if (e.target.value) { bulkUpdate({ status: e.target.value }); setBulkStatus(""); } }}
            className="bg-background border border-input text-foreground text-xs rounded-lg px-2 py-1 h-7">
            <option value="">Set Status...</option>
            {ALL_STATUSES.map(s => <option key={s}>{s}</option>)}
          </select>
          <select value={bulkPriority} onChange={e => { if (e.target.value) { bulkUpdate({ priority: e.target.value }); setBulkPriority(""); } }}
            className="bg-background border border-input text-foreground text-xs rounded-lg px-2 py-1 h-7">
            <option value="">Set Priority...</option>
            {["Critical", "High", "Normal", "Medium", "Low"].map(p => <option key={p}>{p}</option>)}
          </select>
          <select value={bulkType} onChange={e => { if (e.target.value) { bulkUpdate({ ticket_type: e.target.value }); setBulkType(""); } }}
            className="bg-background border border-input text-foreground text-xs rounded-lg px-2 py-1 h-7">
            <option value="">Set Type...</option>
            {ticketTypes.map(t => <option key={t}>{t}</option>)}
          </select>
          <select value={bulkAssignee} onChange={e => { if (e.target.value !== "_") { bulkUpdate({ assigned_to: e.target.value === "" ? "" : e.target.value }); setBulkAssignee(""); } }}
            className="bg-background border border-input text-foreground text-xs rounded-lg px-2 py-1 h-7">
            <option value="">Assign To...</option>
            {user?.full_name && <option value={user.full_name}>Me ({user.full_name})</option>}
            {[...new Set(tickets.filter(t => t.assigned_to && t.assigned_to !== user?.full_name).map(t => t.assigned_to))].map(a => <option key={a} value={a}>{a}</option>)}
            <option value="_">— Unassign —</option>
          </select>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => {
            const selectedTickets = filtered.filter(t => selected.includes(t.id));
            selectedTickets.forEach(t => { recordWindowStore.open("Ticket", t); recordWindowStore.minimizeLatest(); });
            setSelected([]);
          }}>
            <ExternalLink className="h-3.5 w-3.5 mr-1" /> Open in Taskbar
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setShowBulkSMS(true)}>
            <MessageSquare className="h-3.5 w-3.5 mr-1" /> Send SMS
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={handleBulkPrintLabels} disabled={printing}>
            <Printer className="h-3.5 w-3.5 mr-1" /> Print Labels
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs text-red-500 border-red-300 hover:bg-red-50" onClick={bulkDelete}>
            <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
          </Button>
          <button className="ml-auto text-xs text-muted-foreground hover:text-foreground" onClick={() => setSelected([])}>Clear</button>
        </div>
      )}

      {!folded && (<>
      <div className="flex gap-2 flex-wrap items-center text-xs">
        {compact && (
          <div className="flex gap-1.5 flex-wrap w-full">
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setView("board")}>Board</Button>
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={exportCSV}><Download className="h-3.5 w-3.5 mr-1" /> Export</Button>
            <ColumnCustomizer columns={ticketCols} onToggle={toggleColumn} onReset={resetColumns} onReorder={reorderColumns} />
          </div>
        )}
        <div className={`relative transition-all duration-200 ${compact ? "hidden" : search ? "flex-1 min-w-48" : "w-28 sm:w-36"}`}>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder={search ? "Search..." : "Search..."} className="pl-8 h-7 text-xs" />
        </div>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className={`bg-background border border-input text-foreground text-xs rounded px-2 py-1 h-7 transition-all duration-200 ${typeFilter !== "All" ? "w-auto" : "w-20"}`}>
          <option value="All">All Types</option>
          {ticketTypes.map(t => <option key={t}>{t}</option>)}
        </select>
        <StatusMultiSelect 
          statuses={ALL_STATUSES} 
          resolvedStatuses={HIDDEN_BY_DEFAULT}
          selected={statusFilter} 
          onChange={setStatusFilter} 
        />
        <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)} className="bg-background border border-input text-foreground text-xs rounded px-2 py-1 h-7">
          {["All", "Critical", "High", "Normal", "Low"].map(p => <option key={p}>{p}</option>)}
        </select>
        <div className="flex rounded border border-input overflow-hidden text-xs h-7">
          <button onClick={() => setAssigneeFilter("All")} className={`px-2 transition-colors ${assigneeFilter === "All" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground"}`}>All</button>
          <button onClick={() => setAssigneeFilter("me")} className={`px-2 transition-colors border-l border-input ${assigneeFilter === "me" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground"}`}>Mine</button>
        </div>
        <select value={periodFilter} onChange={e => setPeriodFilter(e.target.value)} className={`bg-background border border-input text-foreground text-xs rounded px-2 py-1 h-7 ${periodFilter !== "all" ? "border-blue-400 text-blue-600" : ""}`}>
          <option value="all">All Time</option>
          <option value="today">Today</option>
          <option value="week">Last 7 Days</option>
          <option value="month">Last 30 Days</option>
          <option value="custom">Custom Range</option>
        </select>
        {periodFilter === "custom" && (
          <>
            <Input type="date" value={periodFrom} onChange={e => setPeriodFrom(e.target.value)} className="w-40 h-7 text-xs" />
            <span className="text-muted-foreground">–</span>
            <Input type="date" value={periodTo} onChange={e => setPeriodTo(e.target.value)} className="w-40 h-7 text-xs" />
          </>
        )}
        {availableTicketTags.length > 0 && (
          <select value={tagFilter} onChange={e => setTagFilter(e.target.value)} className={`bg-background border border-input text-foreground text-xs rounded px-2 py-1 h-7 ${tagFilter ? "border-primary text-primary" : ""}`}>
            <option value="">All Tags</option>
            {availableTicketTags.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
      </div>

      {/* Client filter banner */}
      {clientFilter && (
        <div className="flex items-center gap-2 px-2 py-1 bg-primary/10 border border-primary/20 rounded-lg text-xs text-primary">
          <span>Filtered by client: <strong>{clients.find(c => c.id === clientFilter)?.company_name || clientFilter}</strong></span>
          <button onClick={() => setClientFilter("")} className="ml-auto text-primary hover:text-primary/80 font-medium">✕ Clear</button>
        </div>
      )}

      {/* Hidden groups restore */}
      {hiddenGroups.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-muted-foreground">Hidden groups:</span>
          {hiddenGroups.map(g => (
          <button key={g} onClick={() => toggleHideGroup(g)}
            className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-muted border border-border text-muted-foreground hover:text-foreground transition-colors">
            {g} <span className="text-primary">show</span>
          </button>
          ))}
        </div>
      )}

      {/* Quick Views bar */}
      {savedViews.length > 0 && (
        <div className="flex items-center gap-1.5">
          <Bookmark className="h-3 w-3 text-muted-foreground flex-shrink-0" />
          {/* On md+ show buttons; on small screens show a dropdown */}
          <div className="hidden sm:flex items-center gap-1 flex-wrap">
            {savedViews.map(v => (
              <button key={v.id} onClick={() => applyView(v)}
                className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${defaultViewId === v.id ? "bg-primary text-primary-foreground border-primary" : "bg-background border-input text-foreground hover:bg-muted"}`}>
                {v.name}
              </button>
            ))}
          </div>
          <div className="sm:hidden">
            <select onChange={e => { const v = savedViews.find(sv => sv.id === e.target.value); if (v) applyView(v); e.target.value = ""; }}
              defaultValue=""
              className="bg-background border border-input text-foreground text-xs rounded px-2 py-1 h-7">
              <option value="" disabled>Saved Views…</option>
              {savedViews.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
        </div>
      )}

      {/* Group + Sort controls */}
      <div className="flex gap-2 flex-wrap items-center text-xs">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3 w-3 text-muted-foreground flex-shrink-0" />
          <span className="text-muted-foreground">Group</span>
          <select value={groupBy} onChange={e => setGroupBy(e.target.value)} className="bg-background border border-input text-foreground text-xs rounded px-1.5 py-0.5 h-6">
            {GROUP_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-muted-foreground">Sort</span>
          <select value={sortField} onChange={e => setSortField(e.target.value)} className="bg-background border border-input text-foreground text-xs rounded px-1.5 py-0.5 h-6">
            {SORT_FIELDS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select value={sortDir} onChange={e => setSortDir(e.target.value)} className="bg-background border border-input text-foreground text-xs rounded px-1.5 py-0.5 h-6">
            <option value="desc">↓ Newest</option>
            <option value="asc">↑ Oldest</option>
          </select>
        </div>
      </div>
      </>)}
      </div>
      <div className={`flex-1 overflow-auto px-3 pb-3 w-full ${compact ? "pt-1" : "pt-2"}`}>
        {hiddenFinished > 0 && (
          <p className="text-[11px] text-muted-foreground mb-1">
            Showing open tickets · {hiddenFinished} resolved, closed or cancelled hidden ·{" "}
            <button className="text-primary hover:underline" onClick={() => setStatusFilter(["*"])}>show every ticket</button>
            {" "}(searching always looks through every ticket)
          </p>
        )}
      <div className="bg-card border border-border rounded-lg h-full overflow-auto">
        <GroupedTicketList
          groupedData={groupedData}
          visibleColumns={visibleColumns}
          py={py}
          selected={selected}
          toggleSelect={toggleSelect}
          toggleAll={toggleAll}
          filteredCount={filtered.length}
          sortField={sortField}
          sortDir={sortDir}
          handleSort={handleSort}
          getClientName={getClientName}
          isSLABreached={isSLABreached}
          setWidth={setWidth}
          setEditTicket={setEditTicket}
          setShowModal={setShowModal}
          clients={clients}
          loading={loading}
          groupBy={groupBy}
          hiddenGroups={hiddenGroups}
          onToggleHideGroup={toggleHideGroup}
          statusHexColors={statusHexColors}
          partsOrders={partsOrders}
          thirdPartyRepairTicketIds={thirdPartyRepairTicketIds}
        />
      </div>
      </div>

      {showImport && (
        <ImportCSVModal key={importKey} title="Tickets" fieldMap={TICKET_FIELD_MAP} requiredFields={["title"]}
          sampleRow={{ ticket_number: "TK-001", title: "Fix printer", description: "", ticket_type: "Break/Fix Onsite", status: "New", priority: "Medium", client_id: "", assigned_to: "", due_date: "" }}
          onImport={handleImport} onClose={() => setShowImport(false)} />
      )}
      {showBulkSMS && (
        <BulkSMSModal
          tickets={filtered.filter(t => selected.includes(t.id))}
          clients={clients}
          onClose={() => { setShowBulkSMS(false); setSelected([]); }}
        />
      )}
    </div>
  );
}
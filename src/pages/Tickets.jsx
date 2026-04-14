import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Search, Ticket, ChevronUp, ChevronDown, AlertTriangle, Trash2, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "react-router-dom";
import TicketFormModal from "@/components/tickets/TicketFormModal";
import { useColumnConfig } from "@/hooks/useColumnConfig";
import ColumnCustomizer from "@/components/shared/ColumnCustomizer";
import ResizableTh from "@/components/shared/ResizableTh";
import { useAuth } from "@/lib/AuthContext";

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
const ALL_STATUSES = [...new Set([...WORKSHOP_STATUSES, ...RMM_STATUSES])];
const TYPES = ["Managed Services", "Break/Fix Onsite", "Workshop Repair", "Internal IT", "Projects"];

export default function Tickets() {
  const { user } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState("");
  const urlParams = new URLSearchParams(window.location.search);
  const [typeFilter, setTypeFilter] = useState(urlParams.get("type") || "All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [view, setView] = useState("list");
  const [groupBy, setGroupBy] = useState("status");
  const [expandedGroups, setExpandedGroups] = useState({});
  const [sortField, setSortField] = useState("created_date");
  const [sortDir, setSortDir] = useState("desc");
  const [showModal, setShowModal] = useState(false);
  const [editTicket, setEditTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState([]);
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkPriority, setBulkPriority] = useState("");
  const [bulkAssignee, setBulkAssignee] = useState("");
  const { columns: ticketCols, visibleColumns, toggleColumn, setWidth, resetColumns, reorderColumns } = useColumnConfig("tickets_columns", DEFAULT_TICKET_COLUMNS, user?.id);

  const load = () => {
    Promise.all([
      base44.entities.Ticket.list("-created_date", 100),
      base44.entities.Client.list()
    ]).then(([t, c]) => { setTickets(t); setClients(c); setLoading(false); });
  };
  useEffect(load, []);

  const toggleSelect = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const toggleAll = () => setSelected(s => s.length === filtered.length ? [] : filtered.map(t => t.id));

  const bulkUpdate = async (patch) => {
    await Promise.all(selected.map(id => base44.entities.Ticket.update(id, patch)));
    setSelected([]); load();
  };

  const bulkDelete = async () => {
    if (!confirm(`Delete ${selected.length} ticket(s)? This cannot be undone.`)) return;
    await Promise.all(selected.map(id => base44.entities.Ticket.delete(id)));
    setSelected([]); load();
  };

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "-";

  const handleSort = (field) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  };

  const filtered = tickets
    .filter(t => {
      const q = search.toLowerCase();
      return t.title?.toLowerCase().includes(q) || t.ticket_number?.includes(q);
    })
    .filter(t => typeFilter === "All" || t.ticket_type === typeFilter)
    .filter(t => statusFilter === "All" || t.status === statusFilter)
    .filter(t => priorityFilter === "All" || t.priority === priorityFilter)
    .sort((a, b) => {
      const av = a[sortField] || ""; const bv = b[sortField] || "";
      return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });

  const SortIcon = ({ field }) => sortField === field
    ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)
    : <ChevronUp className="h-3 w-3 opacity-20" />;

  const priorityColors = { Critical: "red", High: "orange", Medium: "yellow", Low: "blue" };
  const statusColors = { New: "blue", Assigned: "purple", Resolved: "green", Escalated: "red", "Waiting on Client": "yellow", "In Diagnosis": "orange", "Repair in Progress": "purple", "QC Testing": "cyan", "Ready for Collection": "green", "Awaiting Parts": "yellow", "Awaiting Device": "slate" };

  const isSLABreached = (t) => t.sla_due_date && new Date(t.sla_due_date) < new Date() && !["Resolved", "Closed", "Ready for Collection"].includes(t.status);

  const getGroupedData = () => {
    const grouped = {};
    filtered.forEach(t => {
      const key = String(t[groupBy] || "Unassigned");
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(t);
    });
    return grouped;
  };

  const toggleGroup = (key) => setExpandedGroups(g => ({ ...g, [key]: !g[key] }));

  if (view === "group") {
    const grouped = getGroupedData();
    const groups = Object.entries(grouped).sort((a, b) => a[0].localeCompare(b[0]));
    return (
      <div className="p-6 space-y-4 h-full flex flex-col">
        <div className="flex items-center justify-between flex-shrink-0">
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Ticket className="h-6 w-6 text-blue-500" /> Tickets</h1>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setView("list")}>List</Button>
            <Button variant="outline" size="sm" onClick={() => setView("board")}>Board</Button>
            <Button size="sm" className="bg-blue-600 text-white">Group</Button>
            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => { setEditTicket(null); setShowModal(true); }}>
              <Plus className="h-4 w-4 mr-1" /> New Ticket
            </Button>
          </div>
        </div>
        <div className="flex gap-3 items-center flex-shrink-0">
          <span className="text-sm font-medium text-muted-foreground">Group By:</span>
          <select value={groupBy} onChange={e => setGroupBy(e.target.value)} className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
            <option value="status">Status</option>
            <option value="priority">Priority</option>
            <option value="ticket_type">Type</option>
            <option value="assigned_to">Assigned To</option>
            <option value="client_id">Client</option>
          </select>
        </div>
        <div className="flex-1 overflow-y-auto space-y-3">
          {groups.map(([groupKey, items]) => (
            <div key={groupKey} className="bg-card border border-border rounded-lg overflow-hidden">
              <button
                onClick={() => toggleGroup(groupKey)}
                className="w-full px-4 py-3 flex items-center justify-between bg-muted hover:bg-muted/80 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <ChevronRight className={`h-4 w-4 transition-transform ${expandedGroups[groupKey] ? "rotate-90" : ""}`} />
                  <span className="font-semibold text-foreground">{groupKey}</span>
                  <span className="text-xs bg-background text-muted-foreground px-2 py-0.5 rounded">{items.length}</span>
                </div>
              </button>
              {expandedGroups[groupKey] && (
                <div className="divide-y divide-border">
                  {items.map(t => (
                    <div key={t.id} onDoubleClick={() => { setEditTicket(t); setShowModal(true); }}
                      className="px-4 py-3 hover:bg-muted/50 transition-colors cursor-pointer">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <span className="text-xs font-mono text-muted-foreground">#{t.ticket_number}</span>
                        <div className="flex items-center gap-1.5">
                          <span className={`px-2 py-0.5 rounded text-xs bg-${statusColors[t.status] || "slate"}-500/20 text-${statusColors[t.status] || "slate"}-600`}>{t.status}</span>
                          <span className={`px-1.5 py-0.5 rounded text-xs bg-${priorityColors[t.priority] || "slate"}-500/20 text-${priorityColors[t.priority] || "slate"}-600`}>{t.priority}</span>
                        </div>
                      </div>
                      <p className="text-sm font-medium text-foreground">{t.title}</p>
                      <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground">
                        <span>{getClientName(t.client_id)}</span>
                        {t.assigned_to && <span>{t.assigned_to}</span>}
                        {isSLABreached(t) && <AlertTriangle className="h-3 w-3 text-red-500" />}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        {showModal && <TicketFormModal ticket={editTicket} clients={clients} onClose={() => setShowModal(false)} onSave={() => { setShowModal(false); load(); }} />}
      </div>
    );
  }

  if (view === "board") {
    const statuses = typeFilter !== "All" && ["Workshop Repair"].includes(typeFilter) ? WORKSHOP_STATUSES : ALL_STATUSES;
    return (
      <div className="p-6 space-y-4 h-full flex flex-col">
        <div className="flex items-center justify-between flex-shrink-0">
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Ticket className="h-6 w-6 text-blue-500" /> Tickets</h1>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setView("list")}>List</Button>
            <Button size="sm" className="bg-blue-600 text-white">Board</Button>
            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => { setEditTicket(null); setShowModal(true); }}>
              <Plus className="h-4 w-4 mr-1" /> New Ticket
            </Button>
          </div>
        </div>
        <div className="flex gap-4 overflow-x-auto pb-4 flex-1">
          {statuses.map(status => {
            const col = filtered.filter(t => t.status === status);
            const sc = statusColors[status] || "slate";
            return (
              <div key={status} className="flex-shrink-0 w-64 bg-card border border-border rounded-xl">
                <div className="px-3 py-2 border-b border-border flex items-center justify-between">
                  <span className={`text-xs font-semibold text-${sc}-500`}>{status}</span>
                  <span className="text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded">{col.length}</span>
                </div>
                <div className="p-2 space-y-2 overflow-y-auto max-h-96">
                  {col.map(t => (
                    <Link key={t.id} to={`/tickets/${t.id}`} onDoubleClick={() => { setEditTicket(t); setShowModal(true); }}
                      className="block p-3 bg-muted rounded-lg hover:bg-accent transition-colors">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <span className="text-xs font-mono text-muted-foreground">#{t.ticket_number}</span>
                        <span className={`px-1.5 py-0.5 rounded text-xs bg-${priorityColors[t.priority] || "slate"}-500/20 text-${priorityColors[t.priority] || "slate"}-600`}>{t.priority}</span>
                      </div>
                      <p className="text-sm text-foreground font-medium leading-snug">{t.title}</p>
                      <p className="text-xs text-muted-foreground mt-1">{getClientName(t.client_id)}</p>
                      {isSLABreached(t) && <div className="flex items-center gap-1 mt-1 text-red-500 text-xs"><AlertTriangle className="h-3 w-3" /> SLA Breached</div>}
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        {showModal && <TicketFormModal ticket={editTicket} clients={clients} onClose={() => setShowModal(false)} onSave={() => { setShowModal(false); load(); }} />}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-shrink-0 px-6 pt-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Ticket className="h-6 w-6 text-blue-500" /> Tickets</h1>
        <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setView("list")} className="bg-accent">List</Button>
            <Button variant="outline" size="sm" onClick={() => setView("board")}>Board</Button>
            <Button variant="outline" size="sm" onClick={() => setView("group")}>Group</Button>
            <ColumnCustomizer columns={ticketCols} onToggle={toggleColumn} onReset={resetColumns} onReorder={reorderColumns} />
          <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => { setEditTicket(null); setShowModal(true); }}>
            <Plus className="h-4 w-4 mr-1" /> New Ticket
          </Button>
        </div>
      </div>

      {selected.length > 0 && (
        <div className="flex items-center gap-3 px-4 py-2 bg-blue-600/10 border border-blue-600/30 rounded-lg flex-wrap">
          <span className="text-sm font-medium text-blue-600">{selected.length} selected</span>
          <select value={bulkStatus} onChange={e => { if (e.target.value) { bulkUpdate({ status: e.target.value }); setBulkStatus(""); } }}
            className="bg-background border border-input text-foreground text-xs rounded-lg px-2 py-1 h-7">
            <option value="">Set Status...</option>
            {ALL_STATUSES.map(s => <option key={s}>{s}</option>)}
          </select>
          <select value={bulkPriority} onChange={e => { if (e.target.value) { bulkUpdate({ priority: e.target.value }); setBulkPriority(""); } }}
            className="bg-background border border-input text-foreground text-xs rounded-lg px-2 py-1 h-7">
            <option value="">Set Priority...</option>
            {["Critical", "High", "Medium", "Low"].map(p => <option key={p}>{p}</option>)}
          </select>
          <select value={bulkAssignee} onChange={e => { if (e.target.value !== "_") { bulkUpdate({ assigned_to: e.target.value === "" ? "" : e.target.value }); setBulkAssignee(""); } }}
            className="bg-background border border-input text-foreground text-xs rounded-lg px-2 py-1 h-7">
            <option value="">Assign To...</option>
            {[...new Set(tickets.filter(t => t.assigned_to).map(t => t.assigned_to))].map(a => <option key={a} value={a}>{a}</option>)}
            <option value="_">— Unassign —</option>
          </select>
          <Button size="sm" variant="outline" className="h-7 text-xs text-red-500 border-red-300 hover:bg-red-50" onClick={bulkDelete}>
            <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
          </Button>
          <button className="ml-auto text-xs text-muted-foreground hover:text-foreground" onClick={() => setSelected([])}>Clear</button>
        </div>
      )}

      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search tickets..." className="pl-9" />
        </div>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
          <option value="All">All Types</option>
          {TYPES.map(t => <option key={t}>{t}</option>)}
        </select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
          <option value="All">All Statuses</option>
          {ALL_STATUSES.map(s => <option key={s}>{s}</option>)}
        </select>
        <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)} className="bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
          {["All", "Critical", "High", "Medium", "Low"].map(p => <option key={p}>{p}</option>)}
        </select>
      </div>
      </div>
      <div className="flex-1 overflow-auto px-6 pb-6 pt-4">
      <div className="bg-card border border-border rounded-xl">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-border bg-muted">
              <th className="px-4 py-3 w-10"><input type="checkbox" checked={filtered.length > 0 && selected.length === filtered.length} onChange={toggleAll} className="rounded" /></th>
              {visibleColumns.map(col => (
                <ResizableTh key={col.key} width={col.width} onWidthChange={w => setWidth(col.key, w)} onClick={() => handleSort(col.key)} className="cursor-pointer hover:text-foreground">
                  <span className="flex items-center gap-1">{col.label} <SortIcon field={col.key} /></span>
                </ResizableTh>
              ))}
              <th className="px-4 py-3 w-16" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={visibleColumns.length + 2} className="text-center py-12 text-muted-foreground">Loading...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={visibleColumns.length + 2} className="text-center py-12 text-muted-foreground">No tickets found</td></tr>
            ) : filtered.map(t => (
              <tr key={t.id} onDoubleClick={() => { setEditTicket(t); setShowModal(true); }}
                className={`border-b border-border hover:bg-muted/50 transition-colors cursor-pointer ${selected.includes(t.id) ? "bg-blue-50 dark:bg-blue-900/10" : ""}`}>
                <td className="px-4 py-2.5" onClick={e => { e.stopPropagation(); toggleSelect(t.id); }}>
                  <input type="checkbox" checked={selected.includes(t.id)} onChange={() => toggleSelect(t.id)} className="rounded" />
                </td>
                {visibleColumns.map(col => {
                  const style = col.width ? { width: col.width, minWidth: col.width, maxWidth: col.width } : {};
                  if (col.key === "ticket_number") return <td key={col.key} style={style} className="px-4 py-3 font-mono text-xs text-muted-foreground truncate">#{t.ticket_number || t.id?.slice(0, 6)}</td>;
                  if (col.key === "title") return (
                    <td key={col.key} style={style} className="px-4 py-3 truncate">
                      <div className="flex items-center gap-2">
                        <Link to={`/tickets/${t.id}`} className="font-medium text-foreground hover:text-blue-500 truncate">{t.title}</Link>
                        {isSLABreached(t) && <AlertTriangle className="h-3.5 w-3.5 text-red-500 flex-shrink-0" />}
                      </div>
                    </td>
                  );
                  if (col.key === "ticket_type") return <td key={col.key} style={style} className="px-4 py-3 truncate"><span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{t.ticket_type}</span></td>;
                  if (col.key === "client_id") return <td key={col.key} style={style} className="px-4 py-3 text-muted-foreground truncate">{getClientName(t.client_id)}</td>;
                  if (col.key === "assigned_to") return <td key={col.key} style={style} className="px-4 py-3 text-muted-foreground text-xs truncate">{t.assigned_to || "-"}</td>;
                  if (col.key === "status") return (
                    <td key={col.key} style={style} className="px-4 py-3 truncate">
                      <span className={`px-2 py-0.5 rounded text-xs bg-${statusColors[t.status] || "slate"}-500/20 text-${statusColors[t.status] || "slate"}-600`}>{t.status}</span>
                    </td>
                  );
                  if (col.key === "priority") return (
                    <td key={col.key} style={style} className="px-4 py-3 truncate">
                      <span className={`px-2 py-0.5 rounded text-xs bg-${priorityColors[t.priority] || "slate"}-500/20 text-${priorityColors[t.priority] || "slate"}-600`}>{t.priority}</span>
                    </td>
                  );
                  if (col.key === "sla_due_date") return (
                    <td key={col.key} style={style} className="px-4 py-3 text-xs truncate">
                      {t.sla_due_date ? <span className={isSLABreached(t) ? "text-red-500" : "text-muted-foreground"}>{new Date(t.sla_due_date).toLocaleDateString("en-GB")}</span> : "-"}
                    </td>
                  );
                  if (col.key === "due_date") return <td key={col.key} style={style} className="px-4 py-3 text-xs text-muted-foreground truncate">{t.due_date ? new Date(t.due_date).toLocaleDateString("en-GB") : "-"}</td>;
                  if (col.key === "created_date") return <td key={col.key} style={style} className="px-4 py-3 text-xs text-muted-foreground truncate">{t.created_date ? new Date(t.created_date).toLocaleDateString("en-GB") : "-"}</td>;
                  return <td key={col.key} style={style} className="px-4 py-3 text-xs text-muted-foreground truncate">{String(t[col.key] ?? "-")}</td>;
                })}
                <td className="px-4 py-3 w-16">
                  <Link to={`/tickets/${t.id}`}><Button variant="ghost" size="sm" className="text-xs h-7">View</Button></Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </div>
      {showModal && <TicketFormModal ticket={editTicket} clients={clients} onClose={() => setShowModal(false)} onSave={() => { setShowModal(false); load(); }} />}
    </div>
  );
}
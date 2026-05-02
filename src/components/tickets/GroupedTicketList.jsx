import { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight, AlertTriangle, Ticket, EyeOff } from "lucide-react";
import { ticketWindowStore } from "@/lib/ticketWindowStore";
import { Button } from "@/components/ui/button";
import { base44 } from "@/api/base44Client";
import { PriorityBadge, StatusBadge } from "@/components/shared/StatusBadge";
import ResizableTh from "@/components/shared/ResizableTh";
import { ChevronUp } from "lucide-react";
import TicketPrintMenu from "@/components/tickets/TicketPrintMenu";

const GROUP_COLORS = {
  // Priority
  Critical: "text-red-500 bg-red-500/10 border-red-500/20",
  High: "text-orange-500 bg-orange-500/10 border-orange-500/20",
  Medium: "text-yellow-500 bg-yellow-500/10 border-yellow-500/20",
  Normal: "text-slate-500 bg-slate-500/10 border-slate-500/20",
  Low: "text-blue-500 bg-blue-500/10 border-blue-500/20",
  // Status
  New: "text-blue-500 bg-blue-500/10 border-blue-500/20",
  Assigned: "text-purple-500 bg-purple-500/10 border-purple-500/20",
  Resolved: "text-green-500 bg-green-500/10 border-green-500/20",
  Escalated: "text-red-500 bg-red-500/10 border-red-500/20",
  "Waiting on Client": "text-yellow-500 bg-yellow-500/10 border-yellow-500/20",
};

export default function GroupedTicketList({
  groupedData, visibleColumns, py, selected, toggleSelect, toggleAll, filteredCount,
  sortField, sortDir, handleSort, getClientName, isSLABreached, setWidth,
  setEditTicket, setShowModal, clients, loading, groupBy,
  hiddenGroups, onToggleHideGroup
}) {
  const [collapsed, setCollapsed] = useState({});
  const [page, setPage] = useState(0);
  const [partsOrders, setPartsOrders] = useState([]);
  const PAGE_SIZE = 100;

  useEffect(() => {
    base44.entities.PartsOrder.list('-created_date', 1000).then(setPartsOrders);
    const unsub = base44.entities.PartsOrder.subscribe(() => {
      base44.entities.PartsOrder.list('-created_date', 1000).then(setPartsOrders);
    });
    return () => unsub();
  }, []);

  useEffect(() => { setPage(0); }, [filteredCount, groupBy]);

  const toggleGroup = (key) => { setCollapsed(c => ({ ...c, [key]: !c[key] })); setPage(0); };

  const calculateGroupParts = (tickets) => {
     let totalParts = 0;
     let totalPartsCost = 0;
     tickets.forEach(t => {
       if (t.parts && Array.isArray(t.parts)) {
         totalParts += t.parts.length;
         totalPartsCost += t.parts.reduce((sum, p) => {
           const lineTotal = (parseFloat(p.unit_price) || 0) * (parseFloat(p.qty) || 1);
           const vatPercent = parseFloat(p.vat_percent) || 0;
           return sum + (lineTotal * (1 + vatPercent / 100));
         }, 0);
       }
     });
     return { totalParts, totalPartsCost };
   };

  const getTicketPartsOrderStatus = (ticketId) => {
    const ordersForTicket = partsOrders.filter(po => {
      const lineItems = po.linked_tickets || [];
      return lineItems.includes(ticketId);
    });
    if (ordersForTicket.length === 0) return null;

    // Return highest priority status
    if (ordersForTicket.some(o => o.status === "received")) return "received";
    if (ordersForTicket.some(o => o.status === "ordered")) return "ordered";
    if (ordersForTicket.some(o => o.status === "approved")) return "approved";
    return ordersForTicket[0].status;
  };

  const partsOrderStatusColors = {
    approved: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border-blue-300 dark:border-blue-700",
    ordered: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300 border-yellow-300 dark:border-yellow-700",
    received: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300 border-green-300 dark:border-green-700",
  };

  const SortIcon = ({ field }) => sortField === field
    ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)
    : <ChevronUp className="h-3 w-3 opacity-20" />;

  const visibleGroups = groupedData.filter(g => !hiddenGroups?.includes(g.key));
  const allTickets = visibleGroups.flatMap(g => g.tickets);

  // Paginate when not grouped (flat list); when grouped, each group is shown fully (groups themselves tend to be small)
  const isFlat = groupBy === "none";
  const totalPages = isFlat ? Math.ceil(allTickets.length / PAGE_SIZE) : 1;
  const paginatedGroups = useMemo(() => {
    if (!isFlat) return visibleGroups;
    const slice = allTickets.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    return [{ key: "__all__", tickets: slice }];
  }, [visibleGroups, allTickets, isFlat, page]);

  const renderCell = (t, col) => {
    const style = col.width ? { width: col.width, minWidth: col.width, maxWidth: col.width } : {};
    if (col.key === "ticket_number") return <td key={col.key} style={style} className={`px-4 ${py} font-mono text-xs text-muted-foreground truncate`}>#{t.ticket_number || t.id?.slice(0, 6)}</td>;
    if (col.key === "title") return (
      <td key={col.key} style={style} className={`px-4 ${py} truncate`}>
        <div className="flex items-center gap-2">
          <button onClick={() => ticketWindowStore.open(t)} className="font-medium text-foreground hover:text-blue-500 truncate text-left">{t.title}</button>
          {isSLABreached(t) && <AlertTriangle className="h-3.5 w-3.5 text-red-500 flex-shrink-0" />}
        </div>
      </td>
    );
    if (col.key === "ticket_type") return <td key={col.key} style={style} className={`px-4 ${py} truncate`}><span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{t.ticket_type}</span></td>;
    if (col.key === "client_id") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground truncate`}>{getClientName(t.client_id)}</td>;
    if (col.key === "assigned_to") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground text-xs truncate`}>{t.assigned_to || "-"}</td>;
    if (col.key === "status") return <td key={col.key} style={style} className={`px-4 ${py} truncate`}><StatusBadge status={t.status} /></td>;
    if (col.key === "priority") return <td key={col.key} style={style} className={`px-4 ${py} truncate`}><PriorityBadge priority={t.priority} /></td>;
    if (col.key === "sla_due_date") return (
      <td key={col.key} style={style} className={`px-4 ${py} text-xs truncate`}>
        {t.sla_due_date ? <span className={isSLABreached(t) ? "text-red-500" : "text-muted-foreground"}>{new Date(t.sla_due_date).toLocaleDateString("en-GB")}</span> : "-"}
      </td>
    );
    if (col.key === "due_date") return <td key={col.key} style={style} className={`px-4 ${py} text-xs text-muted-foreground truncate`}>{t.due_date ? new Date(t.due_date).toLocaleDateString("en-GB") : "-"}</td>;
    if (col.key === "created_date") return <td key={col.key} style={style} className={`px-4 ${py} text-xs text-muted-foreground truncate`}>{t.created_date ? new Date(t.created_date).toLocaleDateString("en-GB") : "-"}</td>;
    return <td key={col.key} style={style} className={`px-4 ${py} text-xs text-muted-foreground truncate`}>{String(t[col.key] ?? "-")}</td>;
  };

  return (
    <>
      <table className="w-full text-sm">
        <thead className="sticky top-0 z-10 bg-card">
          <tr className="border-b border-border bg-muted">
            <th className="px-4 py-3 w-10">
              <input type="checkbox" checked={allTickets.length > 0 && selected.length === filteredCount} onChange={toggleAll} className="rounded" />
            </th>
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
          ) : allTickets.length === 0 ? (
            <tr><td colSpan={visibleColumns.length + 2} className="text-center py-12 text-muted-foreground">No tickets found</td></tr>
          ) : paginatedGroups.map(group => (
            <>
              {groupBy !== "none" && (
                <tr key={`group-${group.key}`} className="border-b border-border bg-muted/30">
                  <td className="px-4 py-1.5 w-10" onClick={e => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      className="rounded"
                      checked={group.tickets.length > 0 && group.tickets.every(t => selected.includes(t.id))}
                      onChange={() => {
                        const allSelected = group.tickets.every(t => selected.includes(t.id));
                        const ids = group.tickets.map(t => t.id);
                        if (allSelected) {
                          ids.forEach(id => selected.includes(id) && toggleSelect(id));
                        } else {
                          ids.forEach(id => !selected.includes(id) && toggleSelect(id));
                        }
                      }}
                    />
                  </td>
                  <td colSpan={visibleColumns.length + 1} className="px-1 py-1.5">
                    <div className="flex items-center gap-2 w-full">
                      <button onClick={() => toggleGroup(group.key)} className="flex items-center gap-2 text-left flex-1">
                        {collapsed[group.key]
                          ? <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                          : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${GROUP_COLORS[group.key] || "text-muted-foreground bg-muted border-border"}`}>
                          {group.key || "Unassigned"}
                        </span>
                        <span className="text-xs text-muted-foreground">{group.tickets.length} ticket{group.tickets.length !== 1 ? "s" : ""}</span>
                        {(() => {
                          const { totalParts, totalPartsCost } = calculateGroupParts(group.tickets);
                          if (totalParts > 0) {
                            return (
                              <span className="text-xs text-green-600 font-medium ml-2 px-2 py-0.5 bg-green-50 dark:bg-green-950/20 rounded-full border border-green-200 dark:border-green-800">
                                {totalParts} part{totalParts !== 1 ? "s" : ""} · £{totalPartsCost.toFixed(2)}
                              </span>
                            );
                          }
                          return null;
                        })()}
                      </button>
                      {onToggleHideGroup && (
                        <button onClick={() => onToggleHideGroup(group.key)} title="Hide group" className="text-muted-foreground hover:text-foreground transition-colors pr-2">
                          <EyeOff className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
              {!collapsed[group.key] && group.tickets.map(t => {
                const partsOrderStatus = getTicketPartsOrderStatus(t.id);
                return (
                <tr key={t.id} onDoubleClick={() => { setEditTicket(t); setShowModal(true); }}
                  className={`border-b border-border hover:bg-muted/50 transition-colors cursor-pointer ${selected.includes(t.id) ? "bg-blue-50 dark:bg-blue-900/10" : partsOrderStatus ? (partsOrderStatus === "received" ? "bg-green-50 dark:bg-green-900/10" : partsOrderStatus === "ordered" ? "bg-yellow-50 dark:bg-yellow-900/10" : "bg-blue-50 dark:bg-blue-900/10") : ""}`}>
                  <td className={`px-4 ${py}`} onClick={e => { e.stopPropagation(); toggleSelect(t.id); }}>
                    <input type="checkbox" checked={selected.includes(t.id)} onChange={() => toggleSelect(t.id)} className="rounded" />
                  </td>
                  {visibleColumns.map(col => renderCell(t, col))}
                  <td className={`px-4 ${py} w-16`}>
                    <div className="flex gap-1 items-center">
                      {partsOrderStatus && (
                        <span className={`text-xs px-2 py-0.5 rounded border font-medium ${partsOrderStatusColors[partsOrderStatus] || ""}`}>
                          {partsOrderStatus.charAt(0).toUpperCase() + partsOrderStatus.slice(1)}
                        </span>
                      )}
                      <Button variant="ghost" size="sm" className="text-xs h-7 px-1.5" onClick={() => ticketWindowStore.open(t)}>Open</Button>
                      <TicketPrintMenu ticket={t} clients={clients} iconOnly={true} />
                    </div>
                  </td>
                  </tr>
                  );
                  })}
            </>
          ))}
        </tbody>
      </table>
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-card">
          <span className="text-xs text-muted-foreground">
            Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, allTickets.length)} of {allTickets.length}
          </span>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(0)}>«</Button>
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>‹</Button>
            {Array.from({ length: Math.min(totalPages, 10) }, (_, i) => {
              const p = totalPages <= 10 ? i : Math.max(0, Math.min(page - 4, totalPages - 10)) + i;
              return (
                <Button key={p} variant={p === page ? "default" : "outline"} size="sm" onClick={() => setPage(p)}
                  className={p === page ? "bg-blue-600 text-white" : ""}>{p + 1}</Button>
              );
            })}
            <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage(p => p + 1)}>›</Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage(totalPages - 1)}>»</Button>
          </div>
        </div>
      )}
    </>
  );
}
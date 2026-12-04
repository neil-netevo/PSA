import { myAssigneeName } from "@/lib/assignee";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Link2, Unlink, Search, AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LinkedTicketsSection({ ticket, onTicketUpdate, ticketPool = [] }) {
  const navigate = useNavigate();
  const [linkedTickets, setLinkedTickets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [raising, setRaising] = useState(false);
  const [error, setError] = useState("");

  const linkedIds = ticket.linked_ticket_ids || [];

  const loadLinked = async () => {
    if (linkedIds.length === 0) { setLinkedTickets([]); return; }
    setLoading(true);
    try {
      const results = await Promise.all(
        linkedIds.map(id => base44.entities.Ticket.get(id).catch(() => null))
      );
      setLinkedTickets(results.filter(Boolean));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLinked();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(linkedIds)]);

  const searchResults = search.trim()
    ? ticketPool.filter(t => {
        if (t.id === ticket.id) return false;
        if (linkedIds.includes(t.id)) return false;
        const q = search.toLowerCase();
        return (
          (t.ticket_number && t.ticket_number.toLowerCase().includes(q)) ||
          (t.title && t.title.toLowerCase().includes(q))
        );
      }).slice(0, 8)
    : [];

  const linkTicket = async (other) => {
    setSearch("");
    // Add other to current ticket
    const myLinked = [...new Set([...(ticket.linked_ticket_ids || []), other.id])];
    onTicketUpdate({ ...ticket, linked_ticket_ids: myLinked });
    await base44.entities.Ticket.update(ticket.id, { linked_ticket_ids: myLinked });
    // Add current to other (bidirectional) — best effort
    const theirLinked = [...new Set([...(other.linked_ticket_ids || []), ticket.id])];
    base44.entities.Ticket.update(other.id, { linked_ticket_ids: theirLinked }).catch(() => {});
    loadLinked();
  };

  const unlinkTicket = async (other) => {
    const myLinked = (ticket.linked_ticket_ids || []).filter(id => id !== other.id);
    onTicketUpdate({ ...ticket, linked_ticket_ids: myLinked });
    await base44.entities.Ticket.update(ticket.id, { linked_ticket_ids: myLinked });
    const theirLinked = (other.linked_ticket_ids || []).filter(id => id !== ticket.id);
    base44.entities.Ticket.update(other.id, { linked_ticket_ids: theirLinked }).catch(() => {});
    loadLinked();
  };

  const raiseToIncident = async () => {
    if (linkedIds.length === 0) { setError("Link at least one ticket first."); return; }
    setRaising(true);
    setError("");
    try {
      const numRes = await base44.functions.invoke("getNextTicketNumber", {}).catch(() => ({ data: {} }));
      const groupIds = [ticket.id, ...linkedIds];
      const linkedSummary = [ticket, ...linkedTickets]
        .map(t => `#${t.ticket_number || t.id.slice(0, 6)} — ${t.title || "Untitled"}`)
        .join("\n");
      const incident = await base44.entities.Ticket.create({
        assigned_to: await myAssigneeName(),
        title: `Incident: ${ticket.title || "Multiple related issues"}`,
        description: `Raised from ticket #${ticket.ticket_number || ticket.id.slice(0, 6)}.\n\nRelated tickets grouped under this incident:\n${linkedSummary}`,
        ticket_type: "Incident",
        status: "New",
        priority: "High",
        client_id: ticket.client_id || "",
        linked_ticket_ids: groupIds,
        tags: ["incident"],
      });
      // Link every ticket in the group back to the incident (hub-and-spoke)
      await Promise.all(
        [ticket, ...linkedTickets].map(t =>
          base44.entities.Ticket.update(t.id, {
            linked_ticket_ids: [...new Set([...(t.linked_ticket_ids || []), incident.id])],
          }).catch(() => {})
        )
      );
      onTicketUpdate({
        ...ticket,
        linked_ticket_ids: [...new Set([...(ticket.linked_ticket_ids || []), incident.id])],
      });
      navigate(`/tickets/${incident.id}`);
    } catch (e) {
      setError(e.message || "Failed to create incident");
    } finally {
      setRaising(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 text-xs text-muted-foreground bg-muted/50 border border-border rounded-lg p-2.5">
        <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5 text-amber-500" />
        <span>Link related tickets, e.g. multiple issues caused by one network event. Raise the group to an Incident to track the common problem in one place.</span>
      </div>

      {/* Search to link */}
      <div className="relative">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by ticket number or title to link..."
            className="pl-8 h-8 text-sm"
          />
        </div>
        {searchResults.length > 0 && (
          <div className="absolute z-30 mt-1 w-full bg-card border border-border rounded-md shadow-lg max-h-64 overflow-y-auto">
            {searchResults.map(t => (
              <button
                key={t.id}
                onClick={() => linkTicket(t)}
                className="w-full text-left px-3 py-2 hover:bg-muted border-b border-border last:border-0 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono text-muted-foreground">#{t.ticket_number || t.id.slice(0, 6)}</span>
                    <p className="text-xs text-foreground truncate">{t.title}</p>
                  </div>
                  <Link2 className="h-3.5 w-3.5 text-blue-500 flex-shrink-0" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Linked tickets */}
      {loading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading linked tickets...
        </div>
      ) : linkedTickets.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-3">
          No tickets linked yet. Search above to link related tickets.
        </p>
      ) : (
        <div className="space-y-1.5">
          {linkedTickets.map(t => (
            <div
              key={t.id}
              className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-2"
            >
              <button
                onClick={() => navigate(`/tickets/${t.id}`)}
                className="flex-1 text-left min-w-0 hover:underline"
              >
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-mono text-muted-foreground">
                    #{t.ticket_number || t.id.slice(0, 6)}
                  </span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                    t.priority === "Critical" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" :
                    t.priority === "High" ? "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400" :
                    "bg-muted text-muted-foreground"
                  }`}>{t.priority}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded ${
                    t.status === "Resolved" || t.status === "Closed" ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" :
                    t.status === "New" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" :
                    "bg-muted text-muted-foreground"
                  }`}>{t.status}</span>
                  {t.ticket_type === "Incident" && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 font-semibold">
                      Incident
                    </span>
                  )}
                </div>
                <p className="text-xs text-foreground truncate mt-0.5">{t.title}</p>
              </button>
              <button
                onClick={() => unlinkTicket(t)}
                className="text-muted-foreground hover:text-red-500 transition-colors flex-shrink-0"
                title="Unlink ticket"
              >
                <Unlink className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Raise to incident */}
      {linkedTickets.length > 0 && (
        <div className="pt-2 border-t border-border">
          <Button
            onClick={raiseToIncident}
            disabled={raising}
            size="sm"
            className="gap-1.5 bg-red-600 hover:bg-red-700 text-xs w-full"
          >
            {raising ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AlertTriangle className="h-3.5 w-3.5" />}
            {raising ? "Creating incident..." : `Raise ${linkedTickets.length + 1} ticket${linkedTickets.length + 1 !== 1 ? "s" : ""} to Incident`}
          </Button>
          {error && <p className="text-xs text-red-500 mt-1.5">{error}</p>}
        </div>
      )}
    </div>
  );
}
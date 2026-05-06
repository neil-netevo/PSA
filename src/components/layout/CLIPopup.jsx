import { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Phone, X, User, Ticket, ExternalLink, PhoneIncoming, Plus, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ticketWindowStore } from "@/lib/ticketWindowStore";

function normalizePhone(num) {
  if (!num) return "";
  // Strip ALL non-digit characters (spaces, dashes, plus, brackets, etc.)
  let n = String(num).replace(/\D/g, "");
  // Convert 44xxxxxxxxxx (12 digits) or 447xxxxxxxxx (11 digits with 44 prefix) to 0x format
  if (n.startsWith("44") && (n.length === 12 || n.length === 13)) n = "0" + n.slice(2);
  return n;
}

function matchClient(clients, rawNumber) {
  const norm = normalizePhone(rawNumber);
  if (!norm) return null;
  return clients.find(c =>
    [c.phone, c.mobile, c.home_phone, c.caller_id].some(f => f && normalizePhone(f) === norm)
  ) || null;
}

function formatPhone(raw) {
  if (!raw) return raw;
  const n = normalizePhone(raw);
  if (n.length === 11 && n.startsWith("0")) {
    return `${n.slice(0, 5)} ${n.slice(5, 8)} ${n.slice(8)}`;
  }
  return raw;
}

function matchVendor(vendors, rawNumber) {
  const norm = normalizePhone(rawNumber);
  if (!norm) return null;
  return vendors.find(v => {
    if (v.phone && normalizePhone(v.phone) === norm) return true;
    return (v.contacts || []).some(c =>
      (c.phone && normalizePhone(c.phone) === norm) ||
      (c.mobile && normalizePhone(c.mobile) === norm)
    );
  }) || null;
}

export default function CLIPopup({ clients = [] }) {
  const [calls, setCalls] = useState([]);
  const [clientsCache, setClientsCache] = useState(clients);
  const [vendorsCache, setVendorsCache] = useState([]);
  const seenIds = useRef(new Set());
  const callsRef = useRef(calls);

  // Update clients cache when they arrive
  useEffect(() => {
    if (clients.length > 0) {
      setClientsCache(clients);
    }
  }, [clients]);

  const handleNewCall = useCallback(async (record) => {
    const { id, from } = record;

    // Deduplicate by record ID — add to set immediately before any async work
    if (!from || seenIds.current.has(id)) return;

    // Ignore internal extension numbers (5 digits or fewer) — these are outbound call echoes
    const digits = String(from).replace(/\D/g, "");
    if (digits.length <= 5) {
      // Silently acknowledge so it doesn't keep re-appearing
      try { await base44.entities.CLIQueue.update(id, { status: "acknowledged" }); } catch {}
      return;
    }

    seenIds.current.add(id);

    // Normalize incoming number to strip spaces/formatting before matching
    const normalizedFrom = normalizePhone(from);
    if (!normalizedFrom) return;

    console.log("[CLIPopup] Incoming call from:", from, "normalized:", normalizedFrom);

    // Always fetch fresh clients at match time — avoids stale/empty cache race condition
    let freshClients = clientsCache;
    if (freshClients.length === 0) {
      try {
        freshClients = await base44.entities.Client.list('company_name', 2000);
        setClientsCache(freshClients);
      } catch (err) {
        console.error("[CLIPopup] Failed to fetch clients:", err);
      }
    }

    console.log("[CLIPopup] Matching against", freshClients.length, "clients");

    // Also fetch vendors if not cached
    let freshVendors = vendorsCache;
    if (freshVendors.length === 0) {
      try {
        freshVendors = await base44.entities.Vendor.list('name', 500);
        setVendorsCache(freshVendors);
      } catch (err) {
        console.error("[CLIPopup] Failed to fetch vendors:", err);
      }
    }

    const client = matchClient(freshClients, normalizedFrom);
    const vendor = !client ? matchVendor(freshVendors, normalizedFrom) : null;
    const callEntry = { id, from, received_at: new Date().toISOString(), client, vendor, tickets: [] };

    setCalls(prev => [...prev, callEntry]);

    // Fetch open tickets if client matched
    if (client) {
      try {
        const allTickets = await base44.entities.Ticket.filter({ client_id: client.id });
        const open = allTickets
          .filter(t => !["Resolved", "Closed", "Cancelled"].includes(t.status))
          .sort((a, b) => (b.updated_date || "").localeCompare(a.updated_date || ""))
          .slice(0, 5);
        setCalls(prev => prev.map(c => c.id === id ? { ...c, tickets: open } : c));
      } catch (err) {
        console.error("[CLIPopup] Ticket fetch error:", err);
      }
    }


  }, [clientsCache]);

  useEffect(() => {
    callsRef.current = calls;
  }, [calls]);

  useEffect(() => {
    const poll = async () => {
      try {
        const queued = await base44.entities.CLIQueue.filter({ status: "pending" });
        queued.forEach(q => handleNewCall({ id: q.id, from: q.from, received_at: q.received_at }));
      } catch (err) {
        console.error("[CLIPopup] Poll error:", err);
      }
    };

    poll(); // immediate check on mount
    const interval = setInterval(poll, 5000);

    // Real-time subscription to catch calls instantly when app is open
    const unsubscribe = base44.entities.CLIQueue.subscribe((event) => {
      if (event.type === "create" && event.data?.status === "pending") {
        handleNewCall({ id: event.id, from: event.data.from, received_at: event.data.received_at });
      }
    });

    return () => { clearInterval(interval); unsubscribe(); };
  }, [handleNewCall]);

  const dismiss = async (id) => {
    setCalls(prev => prev.filter(c => c.id !== id));
    // Mark call as acknowledged so it doesn't show again
    try { await base44.entities.CLIQueue.update(id, { status: "acknowledged" }); } catch {}
  };

  if (calls.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 z-[200] pointer-events-none">
      {calls.map((call, idx) => (
        <div key={call.id} className="pointer-events-auto bg-card border border-border rounded-xl shadow-2xl overflow-hidden animate-in slide-in-from-right-4 duration-300 absolute max-w-sm w-96" style={{ top: `${idx * 24}px`, right: `${idx * 20}px` }}>
          {/* Header */}
          <div className={`flex items-center justify-between px-4 py-3 ${call.client ? "bg-green-600" : call.vendor ? "bg-purple-600" : "bg-amber-500"}`}>
            <div className="flex items-center gap-2 text-white">
              <PhoneIncoming className="h-4 w-4 animate-pulse" />
              <span className="text-sm font-semibold">Incoming Call</span>
              <span className="text-xs opacity-80">{formatPhone(call.from)}</span>
              <span className="text-xs opacity-60 ml-1">{new Date(call.received_at).toLocaleString("en-GB", { day:"2-digit", month:"2-digit", year:"2-digit", hour:"2-digit", minute:"2-digit" })}</span>
            </div>
            <button onClick={() => dismiss(call.id)} className="text-white/70 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-4 space-y-3">
            {call.client ? (
              <>
                <div className="flex items-start gap-3">
                  <div className="h-9 w-9 rounded-full bg-blue-500/10 flex items-center justify-center flex-shrink-0">
                    <User className="h-4 w-4 text-blue-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground text-sm truncate">{call.client.company_name}</p>
                    {call.client.phone && <p className="text-xs text-muted-foreground">{call.client.phone}</p>}
                    {call.client.status && (
                      <span className={`text-xs px-1.5 py-0.5 rounded-full inline-block mt-0.5 ${
                        call.client.status === "Active" ? "bg-green-500/10 text-green-600" : "bg-muted text-muted-foreground"
                      }`}>{call.client.status}</span>
                    )}
                  </div>
                  <Button size="sm" variant="outline" className="h-7 text-xs flex-shrink-0 gap-1"
                    onClick={() => { window.location.href = `/clients/${call.client.id}`; dismiss(call.id); }}>
                    <ExternalLink className="h-3 w-3" /> Open
                  </Button>
                </div>

                {call.tickets.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                      <Ticket className="h-3 w-3" /> Open Tickets ({call.tickets.length})
                    </p>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {call.tickets.map(t => (
                        <button key={t.id}
                          onClick={() => { ticketWindowStore.open(t); dismiss(call.id); }}
                          className="w-full text-left flex items-center gap-2 px-3 py-2 rounded-lg bg-muted hover:bg-accent transition-colors group">
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium text-foreground truncate">{t.title}</p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="text-xs text-muted-foreground font-mono">#{t.ticket_number}</span>
                              <span className="text-xs px-1 py-0.5 rounded bg-muted text-muted-foreground text-[10px] leading-none">{t.status}</span>
                            </div>
                          </div>
                          <ExternalLink className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 flex-shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {call.tickets.length === 0 && (
                  <p className="text-xs text-muted-foreground">No open tickets for this client.</p>
                )}

                <Button size="sm" className="w-full h-7 text-xs gap-1.5 bg-blue-600 hover:bg-blue-700"
                  onClick={() => { ticketWindowStore.open({ client_id: call.client.id }); dismiss(call.id); }}>
                  <Ticket className="h-3 w-3" /> New Ticket for {call.client.company_name}
                </Button>
              </>
            ) : call.vendor ? (
              <>
                <div className="flex items-start gap-3">
                  <div className="h-9 w-9 rounded-full bg-purple-500/10 flex items-center justify-center flex-shrink-0">
                    <Building2 className="h-4 w-4 text-purple-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground text-sm truncate">{call.vendor.name}</p>
                    {call.vendor.vendor_type && <p className="text-xs text-muted-foreground">{call.vendor.vendor_type}</p>}
                    {call.vendor.phone && <p className="text-xs text-muted-foreground">{call.vendor.phone}</p>}
                    <span className="text-xs px-1.5 py-0.5 rounded-full inline-block mt-0.5 bg-purple-500/10 text-purple-600">Vendor</span>
                  </div>
                  <Button size="sm" variant="outline" className="h-7 text-xs flex-shrink-0 gap-1"
                    onClick={() => { window.location.href = `/vendors`; dismiss(call.id); }}>
                    <ExternalLink className="h-3 w-3" /> Open
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  <div className="h-9 w-9 rounded-full bg-amber-500/10 flex items-center justify-center flex-shrink-0">
                    <Phone className="h-4 w-4 text-amber-500" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground">Unknown Caller</p>
                    <p className="text-xs text-muted-foreground">{formatPhone(call.from)}</p>
                    <p className="text-xs text-muted-foreground mt-1">Number not found in client or vendor database.</p>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <Button size="sm" className="w-full h-7 text-xs gap-1.5 bg-green-600 hover:bg-green-700"
                    onClick={() => { ticketWindowStore.open({ client_phone: call.from, is_new_client: true }); dismiss(call.id); }}>
                    <Plus className="h-3 w-3" /> Create New Ticket
                  </Button>
                  <Button size="sm" variant="outline" className="w-full h-7 text-xs gap-1.5"
                    onClick={() => { window.location.href = `/clients?new=true&phone=${encodeURIComponent(call.from)}`; dismiss(call.id); }}>
                    <User className="h-3 w-3" /> Add as New Client
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
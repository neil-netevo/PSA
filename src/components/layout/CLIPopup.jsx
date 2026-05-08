import { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Phone, X, User, Ticket, ExternalLink, PhoneIncoming, Plus, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ticketWindowStore } from "@/lib/ticketWindowStore";

function normalizePhone(num) {
  if (!num) return "";
  // Strip ALL non-digit characters (spaces, dashes, plus, brackets, etc.)
  let n = String(num).replace(/\D/g, "");
  // Convert 44xxxxxxxxxx to 0x format (UK numbers: 44 + 10 or 11 digits)
  if (n.startsWith("44") && n.length >= 12) n = "0" + n.slice(2);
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
  const seenIds = useRef(new Set());
  // Use refs for caches so handleNewCall always reads latest without stale closures
  const clientsCacheRef = useRef([]);
  const vendorsCacheRef = useRef([]);

  // Seed client cache from prop when available
  useEffect(() => {
    if (clients.length > 0) {
      clientsCacheRef.current = clients;
    }
  }, [clients]);

  const handleNewCall = useCallback(async (record) => {
    const { id, from } = record;

    if (!from || seenIds.current.has(id)) return;

    // Ignore internal extension numbers (5 digits or fewer)
    const digits = String(from).replace(/\D/g, "");
    if (digits.length <= 5) {
      try { await base44.entities.CLIQueue.update(id, { status: "acknowledged" }); } catch {}
      return;
    }

    seenIds.current.add(id);

    const normalizedFrom = normalizePhone(from);
    if (!normalizedFrom) return;

    console.log("[CLIPopup] Incoming call from:", from, "normalized:", normalizedFrom);

    // Always fetch fresh clients — never rely on potentially-stale cache
    try {
      const fresh = await base44.entities.Client.list('company_name', 2000);
      clientsCacheRef.current = fresh;
    } catch (err) {
      console.error("[CLIPopup] Failed to fetch clients:", err);
    }

    // Always fetch fresh vendors too
    try {
      const fresh = await base44.entities.Vendor.list('name', 500);
      vendorsCacheRef.current = fresh;
    } catch (err) {
      console.error("[CLIPopup] Failed to fetch vendors:", err);
    }

    const freshClients = clientsCacheRef.current;
    const freshVendors = vendorsCacheRef.current;

    console.log("[CLIPopup] Matching against", freshClients.length, "clients, normalized number:", normalizedFrom);
    // Debug: log any clients whose phone fields partially match
    freshClients.forEach(c => {
      const fields = [c.phone, c.mobile, c.home_phone, c.caller_id].filter(Boolean);
      if (fields.some(f => normalizePhone(f).includes(normalizedFrom.slice(-6)) || normalizedFrom.includes(normalizePhone(f).slice(-6)))) {
        console.log("[CLIPopup] Potential match:", c.company_name, fields.map(f => `${f} → ${normalizePhone(f)}`));
      }
    });

    const client = matchClient(freshClients, normalizedFrom);
    const vendor = !client ? matchVendor(freshVendors, normalizedFrom) : null;
    const callEntry = { id, from, received_at: new Date().toISOString(), client, vendor, tickets: [] };

    setCalls(prev => [...prev, callEntry]);

    // Auto-dismiss after 30 seconds
    setTimeout(() => dismiss(id), 30000);

    // Log to ClientCommsLog — matched clients get linked, unmatched logged as unknown
    if (client) {
      base44.entities.ClientCommsLog.create({
        client_id: client.id,
        channel: "Phone Call",
        direction: "Inbound",
        subject: `Inbound call from ${formatPhone(from)}`,
        body: `Inbound call received from ${formatPhone(from)} (${from})`,
        sent_at: new Date().toISOString(),
        contact_name: client.company_name,
        source: "Auto - Phone",
      }).catch(() => {});
    } else {
      // Unknown caller — log without a client_id for potential new client capture
      base44.entities.ClientCommsLog.create({
        channel: "Phone Call",
        direction: "Inbound",
        subject: `Inbound call from unknown number: ${formatPhone(from)}`,
        body: `Inbound call received from unrecognised number ${formatPhone(from)} (${from}). No matching client or vendor found.`,
        sent_at: new Date().toISOString(),
        contact_name: "Unknown Caller",
        source: "Auto - Phone",
      }).catch(() => {});
    }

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
  }, []);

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
import { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Phone, X, User, Ticket, ExternalLink, PhoneIncoming, Plus, Building2, Loader2 } from "lucide-react";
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
  const activeNumbers = useRef(new Set());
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

    // Deduplicate: if a popup for this number is already showing, silently acknowledge the duplicate
    if (activeNumbers.current.has(normalizedFrom)) {
      try { await base44.entities.CLIQueue.update(id, { status: "acknowledged" }); } catch {}
      return;
    }
    activeNumbers.current.add(normalizedFrom);

    console.log("[CLIPopup] Incoming call from:", from, "normalized:", normalizedFrom);

    // Show popup IMMEDIATELY with unknown caller state — enrich in background
    const callEntry = { id, from, received_at: new Date().toISOString(), client: null, vendor: null, tickets: [], matching: true };
    setCalls(prev => [...prev, callEntry]);

    // Auto-dismiss after 30 seconds
    setTimeout(() => dismiss(id), 30000);

    // Fetch clients, vendors, contacts sequentially to avoid rate limits
    let freshClients = clientsCacheRef.current;
    let freshVendors = vendorsCacheRef.current;
    let contacts = [];

    try {
      const delay = (ms) => new Promise(r => setTimeout(r, ms));
      freshClients = await base44.entities.Client.list('company_name', 500);
      clientsCacheRef.current = freshClients;
      await delay(200);
      freshVendors = await base44.entities.Vendor.list('name', 500);
      vendorsCacheRef.current = freshVendors;
      await delay(200);
      contacts = await base44.entities.ClientContact.list('created_date', 500);
    } catch (err) {
      console.error("[CLIPopup] Failed to fetch data:", err);
    }

    // Match against client's own phone fields
    let client = matchClient(freshClients, normalizedFrom);

    // If no direct client match, check ClientContact records
    if (!client) {
      const matchedContact = contacts.find(c =>
        [c.phone, c.mobile].some(f => f && normalizePhone(f) === normalizedFrom)
      );
      if (matchedContact) {
        client = freshClients.find(c => c.id === matchedContact.client_id) || null;
      }
    }

    const vendor = !client ? matchVendor(freshVendors, normalizedFrom) : null;

    setCalls(prev => prev.map(c => c.id === id ? { ...c, client, vendor, matching: false } : c));

    if (client) {
      try {
        await new Promise(r => setTimeout(r, 200));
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
    const interval = setInterval(poll, 30000); // Real-time subscription handles instant delivery; poll is a 30s fallback

    // Real-time subscription to catch calls instantly when app is open
    const unsubscribe = base44.entities.CLIQueue.subscribe((event) => {
      if (event.type === "create" && event.data?.status === "pending") {
        handleNewCall({ id: event.id, from: event.data.from, received_at: event.data.received_at });
      }
    });

    return () => { clearInterval(interval); unsubscribe(); };
  }, [handleNewCall]);

  const dismiss = useCallback(async (id) => {
    setCalls(prev => {
      const call = prev.find(c => c.id === id);
      if (call) activeNumbers.current.delete(normalizePhone(call.from));
      return prev.filter(c => c.id !== id);
    });
    // Mark call as acknowledged so it doesn't show again
    try { await base44.entities.CLIQueue.update(id, { status: "acknowledged" }); } catch {}
  }, []);

  if (calls.length === 0) return null;

  return (
    <div style={{ position: 'fixed', top: '16px', right: '16px', zIndex: 9999, display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-end', pointerEvents: 'none' }}>
      {calls.map((call) => (
        <div key={call.id} style={{ pointerEvents: 'auto', maxWidth: '24rem', width: '24rem' }} className="bg-card border border-border rounded-xl shadow-2xl overflow-hidden">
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
            {call.matching ? (
              <div className="flex items-center gap-3 py-2">
                <div className="h-9 w-9 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                  <Loader2 className="h-4 w-4 text-muted-foreground animate-spin" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">Matching caller...</p>
                  <p className="text-xs text-muted-foreground">{formatPhone(call.from)}</p>
                </div>
              </div>
            ) : call.client ? (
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
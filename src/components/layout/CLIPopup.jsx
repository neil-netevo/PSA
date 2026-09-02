import { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Phone, X, User, Ticket, ExternalLink, PhoneIncoming, Plus, Building2, Search, Loader2, Globe } from "lucide-react";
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

    // Fetch fresh clients, contacts, and vendors in parallel
    let freshClients = clientsCacheRef.current;
    let freshVendors = vendorsCacheRef.current;
    let contacts = [];

    try {
      const [clientsRes, vendorsRes, contactsRes] = await Promise.all([
        base44.entities.Client.list('company_name', 10000),
        base44.entities.Vendor.list('name', 10000),
        base44.entities.ClientContact.list('created_date', 10000),
      ]);
      clientsCacheRef.current = clientsRes;
      vendorsCacheRef.current = vendorsRes;
      freshClients = clientsRes;
      freshVendors = vendorsRes;
      contacts = contactsRes;
    } catch (err) {
      console.error("[CLIPopup] Failed to fetch data:", err);
    }

    console.log("[CLIPopup] Matching against", freshClients.length, "clients,", contacts.length, "contacts,", freshVendors.length, "vendors for:", normalizedFrom);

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
    const callEntry = { id, from, received_at: new Date().toISOString(), client, vendor, tickets: [], webResult: null, webSearching: false, webError: null };

    setCalls(prev => [...prev, callEntry]);

    // Auto-dismiss after 45 seconds (extra time for unknown callers so web search can complete)
    setTimeout(() => dismiss(id), 45000);

    // Unknown caller — search the internet to identify who it is
    if (!client && !vendor) {
      setCalls(prev => prev.map(c => c.id === id ? { ...c, webSearching: true } : c));
      try {
        const res = await base44.integrations.Core.InvokeLLM({
          prompt: `A phone call is incoming from this UK phone number: ${from}. Search the internet to identify who this number belongs to. Look up the number on business directories, Google, social media, or any public source. Return a concise identification: the business or person name, and a one-line summary of who they are (e.g. "Local plumbing company" or "Mobile number, no public listing"). If the number appears to be a personal mobile with no public listing, say so. If nothing is found, say "No public information found for this number."`,
          add_context_from_internet: true,
          model: "gemini_3_flash",
          response_json_schema: {
            type: "object",
            properties: {
              identified_name: { type: "string", description: "Business or person name, or empty if unknown" },
              summary: { type: "string", description: "One-line description of who the caller likely is" },
              confidence: { type: "string", enum: ["high", "medium", "low"] },
              source: { type: "string", description: "Where the info was found, e.g. 'Google business listing', 'social media', 'no public listing'" }
            }
          }
        });
        setCalls(prev => prev.map(c => c.id === id ? { ...c, webResult: res, webSearching: false } : c));
      } catch (err) {
        console.error("[CLIPopup] Web search error:", err);
        setCalls(prev => prev.map(c => c.id === id ? { ...c, webError: err.message || "Search failed", webSearching: false } : c));
      }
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
    const interval = setInterval(poll, 300000); // Real-time subscription handles instant delivery; poll is just a 5-min fallback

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

                {/* Web search result */}
                {call.webSearching && (
                  <div className="flex items-center gap-2 text-xs text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700/30 rounded-lg px-3 py-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span className="flex items-center gap-1"><Search className="h-3 w-3" /> Searching the web for this number...</span>
                  </div>
                )}
                {!call.webSearching && call.webResult && (
                  <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700/30 rounded-lg px-3 py-2.5 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5 text-blue-500 flex-shrink-0" />
                      <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">Web Lookup</span>
                      {call.webResult.confidence && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                          call.webResult.confidence === "high" ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" :
                          call.webResult.confidence === "medium" ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400" :
                          "bg-muted text-muted-foreground"
                        }`}>{call.webResult.confidence} confidence</span>
                      )}
                    </div>
                    {call.webResult.identified_name && (
                      <p className="text-sm font-medium text-foreground">{call.webResult.identified_name}</p>
                    )}
                    {call.webResult.summary && (
                      <p className="text-xs text-muted-foreground">{call.webResult.summary}</p>
                    )}
                    {call.webResult.source && (
                      <p className="text-[10px] text-muted-foreground/70 italic">Source: {call.webResult.source}</p>
                    )}
                  </div>
                )}
                {!call.webSearching && call.webError && !call.webResult && (
                  <div className="text-xs text-muted-foreground bg-muted rounded-lg px-3 py-2">
                    Web lookup unavailable: {call.webError}
                  </div>
                )}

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
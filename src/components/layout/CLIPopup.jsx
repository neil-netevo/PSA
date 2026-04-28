import { useState, useEffect, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Phone, X, User, Ticket, ExternalLink, PhoneIncoming } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ticketWindowStore } from "@/lib/ticketWindowStore";

// Normalize a phone number to digits only for comparison
function normalizePhone(num) {
  if (!num) return "";
  let n = num.replace(/\D/g, "");
  // Convert +44XXXXXXXXXX -> 0XXXXXXXXXX
  if (n.startsWith("44") && n.length === 12) n = "0" + n.slice(2);
  return n;
}

function matchClient(clients, rawNumber) {
  const norm = normalizePhone(rawNumber);
  if (!norm) return null;
  return clients.find(c => {
    const fields = [c.phone, c.mobile, c.home_phone, c.caller_id];
    return fields.some(f => f && normalizePhone(f) === norm);
  }) || null;
}

function formatPhone(raw) {
  if (!raw) return raw;
  const n = normalizePhone(raw);
  if (n.length === 11 && n.startsWith("0")) {
    return `${n.slice(0, 5)} ${n.slice(5, 8)} ${n.slice(8)}`;
  }
  return raw;
}

export default function CLIPopup({ clients = [] }) {
  const [calls, setCalls] = useState([]); // [{from, received_at, client, tickets}]

  const processCall = useCallback(async (rawFrom) => {
    const client = matchClient(clients, rawFrom);
    // Show popup immediately without waiting for ticket fetch
    const result = { from: rawFrom, received_at: new Date().toISOString(), client, tickets: [] };
    
    // Fetch tickets asynchronously in background
    if (client) {
      base44.entities.Ticket.filter({ client_id: client.id })
        .then(all => all.filter(t => !["Resolved", "Closed", "Cancelled"].includes(t.status))
          .sort((a, b) => (b.updated_date || "").localeCompare(a.updated_date || ""))
          .slice(0, 5))
        .then(tickets => {
          setCalls(prev => prev.map(c => c.from === rawFrom ? { ...c, tickets } : c));
        })
        .catch(() => {});
    }
    
    return result;
  }, [clients]);

  useEffect(() => {
    if (!clients.length) return;

    // Listen for CLI calls stored in localStorage by CLIReceive page
    const handleStorageChange = () => {
      const keys = Object.keys(localStorage);
      const cliKeys = keys.filter(k => k.startsWith("cli_incoming_"));
      
      cliKeys.forEach(async key => {
        try {
          const data = JSON.parse(localStorage.getItem(key) || "{}");
          if (data.from) {
            const processed = await processCall(data.from);
            setCalls(prev => [...prev, processed]);
          }
        } catch (e) {
          console.error("CLI popup error:", e);
        } finally {
          localStorage.removeItem(key);
        }
      });
    };

    // Check on mount
    handleStorageChange();
    
    // Listen for storage events from popup windows
    window.addEventListener("storage", handleStorageChange);
    
    // Poll frequently in case storage event doesn't fire reliably
    const interval = setInterval(handleStorageChange, 200);
    
    return () => {
      window.removeEventListener("storage", handleStorageChange);
      clearInterval(interval);
    };
  }, [clients, processCall]);

  const dismiss = (idx) => setCalls(prev => prev.filter((_, i) => i !== idx));

  if (calls.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 z-[200] flex flex-col gap-3 max-w-sm w-full">
      {calls.map((call, idx) => (
        <div key={idx} className="bg-card border border-border rounded-xl shadow-2xl overflow-hidden animate-in slide-in-from-right-4 duration-300">
          {/* Header */}
          <div className={`flex items-center justify-between px-4 py-3 ${call.client ? "bg-green-600" : "bg-amber-500"}`}>
            <div className="flex items-center gap-2 text-white">
              <PhoneIncoming className="h-4 w-4 animate-pulse" />
              <span className="text-sm font-semibold">Incoming Call</span>
              <span className="text-xs opacity-80">{formatPhone(call.from)}</span>
            </div>
            <button onClick={() => dismiss(idx)} className="text-white/70 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-4 space-y-3">
            {call.client ? (
              <>
                {/* Client info */}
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
                    onClick={() => { window.open(`/clients/${call.client.id}`, "_self"); dismiss(idx); }}>
                    <ExternalLink className="h-3 w-3" /> Open
                  </Button>
                </div>

                {/* Open tickets */}
                {call.tickets.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                      <Ticket className="h-3 w-3" /> Open Tickets ({call.tickets.length})
                    </p>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {call.tickets.map(t => (
                        <button key={t.id}
                          onClick={async () => { ticketWindowStore.open(t); dismiss(idx); }}
                          className="w-full text-left flex items-center gap-2 px-3 py-2 rounded-lg bg-muted hover:bg-accent transition-colors group">
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium text-foreground truncate">{t.title}</p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="text-xs text-muted-foreground font-mono">#{t.ticket_number}</span>
                              <span className={`text-xs px-1 py-0.5 rounded text-[10px] leading-none ${
                                t.status === "Open" ? "bg-blue-500/10 text-blue-600" :
                                t.status === "In Progress" ? "bg-yellow-500/10 text-yellow-600" :
                                "bg-muted text-muted-foreground"
                              }`}>{t.status}</span>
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

                {/* New ticket button */}
                <Button size="sm" className="w-full h-7 text-xs gap-1.5 bg-blue-600 hover:bg-blue-700"
                  onClick={() => { ticketWindowStore.open({ client_id: call.client.id }); dismiss(idx); }}>
                  <Ticket className="h-3 w-3" /> New Ticket for {call.client.company_name}
                </Button>
              </>
            ) : (
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-full bg-amber-500/10 flex items-center justify-center flex-shrink-0">
                  <Phone className="h-4 w-4 text-amber-500" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">Unknown Caller</p>
                  <p className="text-xs text-muted-foreground">{formatPhone(call.from)}</p>
                  <p className="text-xs text-muted-foreground mt-1">Number not found in client database.</p>
                </div>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
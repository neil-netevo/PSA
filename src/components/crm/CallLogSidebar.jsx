import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Phone, PhoneIncoming, User, ExternalLink, RefreshCw, Search, X, PlayCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Link } from "react-router-dom";

function timeAgo(dateStr) {
  if (!dateStr) return "";
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(dateStr).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export default function CallLogSidebar({ clients = [] }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); // all | unknown | matched

  const load = async () => {
    setLoading(true);
    const l = await base44.entities.ClientCommsLog.filter({ channel: "Phone Call", direction: "Inbound" }, "-sent_at", 200);
    setLogs(l);
    setLoading(false);
  };

  useEffect(() => {
    // Delay initial load to avoid rate limiting alongside CRM page fetches (~4 × 600ms)
    const t = setTimeout(() => load(), 2800);
    return () => clearTimeout(t);
  }, []);

  const clientMap = Object.fromEntries(clients.map(c => [c.id, c]));

  const isUnknown = (l) => !l.client_id || l.client_id === "unknown";

  const unknownCount = logs.filter(isUnknown).length;
  const matchedCount = logs.filter(l => !isUnknown(l)).length;

  const filtered = logs
    .filter(l => {
      if (statusFilter === "unknown" && !isUnknown(l)) return false;
      if (statusFilter === "matched" && isUnknown(l)) return false;
      if (!search) return true;
      const s = search.toLowerCase();
      return (
        (l.subject || "").toLowerCase().includes(s) ||
        (l.body || "").toLowerCase().includes(s) ||
        (l.contact_name || "").toLowerCase().includes(s) ||
        (clientMap[l.client_id]?.company_name || "").toLowerCase().includes(s)
      );
    });

  return (
    <div className="flex flex-col h-full border-l border-border bg-card">
      {/* Header */}
      <div className="flex-shrink-0 px-4 pt-4 pb-3 border-b border-border space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PhoneIncoming className="h-4 w-4 text-amber-500" />
            <span className="text-sm font-semibold text-foreground">Call Log</span>
          </div>
          <button onClick={load} disabled={loading} className="text-muted-foreground hover:text-foreground transition-colors" title="Refresh">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Mini stats — click to filter */}
         <div className="grid grid-cols-3 gap-1.5 text-center">
           <button
             onClick={() => setStatusFilter(f => f === "unknown" ? "all" : "unknown")}
             className={`rounded-lg border px-2 py-1.5 transition-all ${statusFilter === "unknown" ? "bg-amber-100 border-amber-400 ring-1 ring-amber-400" : "bg-amber-50 border-amber-100 hover:bg-amber-100/70"}`}
           >
             <div className="text-lg font-bold text-amber-600">{unknownCount}</div>
             <div className="text-[10px] text-muted-foreground leading-tight">Unknown</div>
           </button>
           <button
             onClick={() => setStatusFilter("all")}
             className={`rounded-lg border px-2 py-1.5 transition-all ${statusFilter === "all" ? "bg-blue-100 border-blue-400 ring-1 ring-blue-400" : "bg-blue-50 border-blue-100 hover:bg-blue-100/70"}`}
           >
             <div className="text-lg font-bold text-blue-600">{logs.length}</div>
             <div className="text-[10px] text-muted-foreground leading-tight">Total</div>
           </button>
           <button
             onClick={() => setStatusFilter(f => f === "matched" ? "all" : "matched")}
             className={`rounded-lg border px-2 py-1.5 transition-all ${statusFilter === "matched" ? "bg-green-100 border-green-400 ring-1 ring-green-400" : "bg-green-50 border-green-100 hover:bg-green-100/70"}`}
           >
             <div className="text-lg font-bold text-green-600">{matchedCount}</div>
             <div className="text-[10px] text-muted-foreground leading-tight">Matched</div>
           </button>
         </div>
         {statusFilter !== "all" && (
           <div className="flex items-center justify-center gap-1.5 text-[10px] text-muted-foreground">
             <span>Filtered: {statusFilter === "unknown" ? "Unknown callers" : "Matched clients"}</span>
             <button onClick={() => setStatusFilter("all")} className="text-blue-600 hover:underline flex items-center gap-0.5">
               <X className="h-2.5 w-2.5" /> clear
             </button>
           </div>
         )}

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search calls..." className="pl-8 pr-7 h-8 text-xs" />
          {search && <button onClick={() => setSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>}
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5">
        {loading ? (
          <div className="text-center py-8 text-xs text-muted-foreground">Loading...</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <PhoneIncoming className="h-8 w-8 mx-auto mb-2 opacity-30" />
            <p className="text-xs">No calls found.</p>
          </div>
        ) : (
          filtered.map(log => {
            const client = clientMap[log.client_id];
            const isUnknown = !log.client_id;
            return (
              <div key={log.id} className={`rounded-lg border px-3 py-2 ${isUnknown ? "border-amber-200/60 bg-amber-50/40" : "border-border bg-background"}`}>
                <div className="flex items-start gap-2">
                  <div className={`h-6 w-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${isUnknown ? "bg-amber-100" : "bg-green-100"}`}>
                    {isUnknown ? <Phone className="h-3 w-3 text-amber-600" /> : <User className="h-3 w-3 text-green-600" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-foreground truncate">{log.subject || "Inbound call"}</p>
                    {client ? (
                      <Link to={`/clients/${client.id}`} className="text-[10px] text-blue-600 hover:underline flex items-center gap-0.5 mt-0.5">
                        <ExternalLink className="h-2.5 w-2.5" /> {client.company_name}
                      </Link>
                    ) : (
                      <Link to={`/clients?new=true&phone=${encodeURIComponent(log.body?.match(/\(([^)]+)\)/)?.[1] || "")}`}
                        className="text-[10px] text-blue-600 hover:underline flex items-center gap-0.5 mt-0.5">
                        <User className="h-2.5 w-2.5" /> Add as client
                      </Link>
                    )}
                    <div className="flex items-center justify-between mt-0.5">
                      <p className="text-[10px] text-muted-foreground">{timeAgo(log.sent_at)}</p>
                      {log.recording_url && (
                        <a href={log.recording_url} target="_blank" rel="noopener noreferrer"
                          className="flex items-center gap-0.5 text-[10px] text-blue-600 hover:text-blue-800 font-medium"
                          title="Play recording">
                          <PlayCircle className="h-3 w-3" /> Play
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
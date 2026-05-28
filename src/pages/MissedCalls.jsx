import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Phone, PhoneIncoming, User, ExternalLink, RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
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

export default function MissedCalls() {
  const [logs, setLogs] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("unknown"); // "unknown" | "all"

  const load = async () => {
    setLoading(true);
    const [l, c] = await Promise.all([
      base44.entities.ClientCommsLog.filter({ channel: "Phone Call", direction: "Inbound" }, "-sent_at", 500),
      base44.entities.Client.list("company_name", 2000),
    ]);
    setLogs(l);
    setClients(c);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const clientMap = Object.fromEntries(clients.map(c => [c.id, c]));

  // Deduplicate: keep only the most recent call per unique phone number
  const getPhone = (log) => {
    // Try call_ref first, then extract from subject or body
    if (log.call_ref) return log.call_ref;
    const match = (log.subject || log.body || "").match(/(\+?[\d\s\-().]{7,})/);
    return match ? match[1].replace(/\s/g, "") : log.id;
  };

  const dedupedLogs = (() => {
    const seen = new Map();
    // logs are already sorted by -sent_at so first occurrence is most recent
    for (const log of logs) {
      const key = getPhone(log);
      if (!seen.has(key)) seen.set(key, log);
    }
    return Array.from(seen.values());
  })();

  const filtered = dedupedLogs
    .filter(l => tab === "unknown" ? !l.client_id : true)
    .filter(l => {
      if (!search) return true;
      const s = search.toLowerCase();
      return (
        (l.subject || "").toLowerCase().includes(s) ||
        (l.body || "").toLowerCase().includes(s) ||
        (l.contact_name || "").toLowerCase().includes(s) ||
        (clientMap[l.client_id]?.company_name || "").toLowerCase().includes(s)
      );
    });

  const unknownCount = dedupedLogs.filter(l => !l.client_id).length;
  const allCount = dedupedLogs.length;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-shrink-0 px-6 pt-6 pb-4 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <PhoneIncoming className="h-6 w-6 text-amber-500" /> Inbound Call Log
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">Inbound calls captured via CLI — identify potential new clients</p>
          </div>
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <div className="rounded-xl border border-border bg-amber-50 p-4 flex items-center gap-3">
            <Phone className="h-6 w-6 text-amber-500" />
            <div><div className="text-2xl font-bold text-amber-600">{unknownCount}</div><div className="text-xs text-muted-foreground">Unknown Callers</div></div>
          </div>
          <div className="rounded-xl border border-border bg-blue-50 p-4 flex items-center gap-3">
            <PhoneIncoming className="h-6 w-6 text-blue-500" />
            <div><div className="text-2xl font-bold text-blue-600">{allCount}</div><div className="text-xs text-muted-foreground">Total Inbound Calls</div></div>
          </div>
          <div className="rounded-xl border border-border bg-green-50 p-4 flex items-center gap-3">
            <User className="h-6 w-6 text-green-500" />
            <div><div className="text-2xl font-bold text-green-600">{allCount - unknownCount}</div><div className="text-xs text-muted-foreground">Matched to Clients</div></div>
          </div>
        </div>

        {/* Tabs + Search */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex gap-1 bg-muted rounded-lg p-1">
            <button onClick={() => setTab("unknown")}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${tab === "unknown" ? "bg-card shadow text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              Unknown Callers {unknownCount > 0 && <span className="ml-1 text-xs font-bold text-amber-600">{unknownCount}</span>}
            </button>
            <button onClick={() => setTab("all")}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${tab === "all" ? "bg-card shadow text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              All Inbound <span className="ml-1 text-xs text-muted-foreground">{allCount}</span>
            </button>
          </div>
          <div className="relative flex-1 max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search calls..." className="pl-9 pr-8 h-9" />
            {search && <button onClick={() => setSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto px-6 pb-6">
        {loading ? (
          <div className="text-center py-12 text-muted-foreground">Loading...</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <PhoneIncoming className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p>No calls found.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map(log => {
              const client = clientMap[log.client_id];
              const isUnknown = !log.client_id;
              return (
                <div key={log.id} className={`bg-card border rounded-xl px-4 py-3 flex items-center gap-4 ${isUnknown ? "border-amber-300/60 bg-amber-50/30" : "border-border"}`}>
                  <div className={`h-9 w-9 rounded-full flex items-center justify-center flex-shrink-0 ${isUnknown ? "bg-amber-100" : "bg-green-100"}`}>
                    {isUnknown ? <Phone className="h-4 w-4 text-amber-600" /> : <User className="h-4 w-4 text-green-600" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium text-foreground">{log.subject || "Inbound call"}</p>
                      {isUnknown && <span className="text-xs bg-amber-100 text-amber-700 border border-amber-200 rounded px-1.5 py-0.5">Unknown</span>}
                    </div>
                    {client && (
                      <Link to={`/clients/${client.id}`} className="text-xs text-blue-600 hover:underline flex items-center gap-1 mt-0.5">
                        <ExternalLink className="h-3 w-3" /> {client.company_name}
                      </Link>
                    )}
                    {log.body && <p className="text-xs text-muted-foreground mt-0.5 truncate">{log.body}</p>}
                  </div>
                  <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                    <span className="text-xs text-muted-foreground">{timeAgo(log.sent_at)}</span>
                    <span className="text-xs text-muted-foreground">{new Date(log.sent_at).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                    {isUnknown && (
                      <Link to={`/clients?new=true&phone=${encodeURIComponent(log.body?.match(/\(([^)]+)\)/)?.[1] || "")}`}
                        className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                        <User className="h-3 w-3" /> Add Client
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
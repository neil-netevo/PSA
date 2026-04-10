import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { AlertTriangle, Info, AlertCircle, RefreshCw, Search, Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

export default function RMMAlerts() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");

  const load = async () => {
    setLoading(true);
    const res = await base44.functions.invoke("netlockMySQL", { action: "get_events" });
    setEvents(res.data?.events || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const filtered = events.filter(ev => {
    const q = search.toLowerCase();
    const matchSearch = !search ||
      (ev.message || "").toLowerCase().includes(q) ||
      (ev.device_name || "").toLowerCase().includes(q) ||
      (ev.tenant_name || "").toLowerCase().includes(q);
    const severity = String(ev.severity || ev.type || "info").toLowerCase();
    const isWarn = /warn|alert|critical|error/.test(severity);
    const matchSev = severityFilter === "all" ||
      (severityFilter === "warning" && isWarn) ||
      (severityFilter === "info" && !isWarn);
    return matchSearch && matchSev;
  });

  const warnCount = events.filter(ev => /warn|alert|critical|error/i.test(String(ev.severity || ev.type || ""))).length;
  const infoCount = events.length - warnCount;

  return (
    <div className="p-6 space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-card border border-border rounded-xl p-3 text-center cursor-pointer hover:border-slate-400" onClick={() => setSeverityFilter("all")}>
          <p className="text-2xl font-bold">{events.length}</p>
          <p className="text-xs text-muted-foreground">Total Events</p>
        </div>
        <div className="bg-card border border-amber-200 rounded-xl p-3 text-center cursor-pointer hover:border-amber-400" onClick={() => setSeverityFilter("warning")}>
          <p className="text-2xl font-bold text-amber-600">{warnCount}</p>
          <p className="text-xs text-muted-foreground">Warnings / Alerts</p>
        </div>
        <div className="bg-card border border-blue-200 rounded-xl p-3 text-center cursor-pointer hover:border-blue-400" onClick={() => setSeverityFilter("info")}>
          <p className="text-2xl font-bold text-blue-600">{infoCount}</p>
          <p className="text-xs text-muted-foreground">Informational</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search events..." className="pl-9" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="border border-input bg-background text-sm rounded-md px-3 py-2" value={severityFilter} onChange={e => setSeverityFilter(e.target.value)}>
          <option value="all">All Severity</option>
          <option value="warning">Warnings & Alerts</option>
          <option value="info">Informational</option>
        </select>
        <Button size="sm" variant="outline" className="gap-2" onClick={load} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {/* Events list */}
      {loading ? (
        <div className="space-y-2">{[1,2,3,4,5].map(i => <div key={i} className="h-16 bg-muted rounded-lg animate-pulse" />)}</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <AlertTriangle className="h-12 w-12 mx-auto mb-3 opacity-20" />
          <p>No events found</p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          {filtered.map((ev, i) => {
            const severity = String(ev.severity || ev.type || "info").toLowerCase();
            const isWarn = /warn|alert|critical|error/.test(severity);
            const isCrit = /critical|error/.test(severity);
            return (
              <div key={i} className={`flex items-start gap-3 p-4 border-b border-border last:border-0 hover:bg-muted/20 transition-colors ${isCrit ? "bg-red-50/30 dark:bg-red-950/10" : isWarn ? "bg-amber-50/30 dark:bg-amber-950/10" : ""}`}>
                <div className="mt-0.5 flex-shrink-0">
                  {isCrit ? <AlertCircle className="h-4 w-4 text-red-500" /> :
                   isWarn ? <AlertTriangle className="h-4 w-4 text-amber-500" /> :
                   <Info className="h-4 w-4 text-blue-500" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm">{ev.message || ev.description || JSON.stringify(ev).slice(0, 120)}</p>
                  <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground flex-wrap">
                    {ev.device_name && <span className="font-medium">{ev.device_name}</span>}
                    {ev.tenant_name && <span>· {ev.tenant_name}</span>}
                    {ev.date && <span>· {new Date(ev.date).toLocaleString("en-GB")}</span>}
                  </div>
                </div>
                <Badge className={`text-xs flex-shrink-0 ${
                  isCrit ? "bg-red-100 text-red-700 border-red-200" :
                  isWarn ? "bg-amber-100 text-amber-700 border-amber-200" :
                  "bg-blue-50 text-blue-600 border-blue-200"
                }`}>{severity}</Badge>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
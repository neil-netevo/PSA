import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { AlertTriangle, RefreshCw, Info, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export default function NetLockEvents() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { loadEvents(); }, []);

  const loadEvents = async () => {
    setLoading(true);
    const res = await base44.functions.invoke("netlockMySQL", { action: "get_events" });
    setEvents(res.data?.events || []);
    setLoading(false);
  };

  if (loading) return (
    <div className="flex items-center justify-center py-16">
      <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );

  if (events.length === 0) return (
    <div className="text-center py-12 text-muted-foreground">
      <AlertTriangle className="h-10 w-10 mx-auto mb-3 opacity-30" />
      <p className="text-sm">No events found in NetLock.</p>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center">
        <h3 className="text-sm font-semibold">Recent Events ({events.length})</h3>
        <Button size="sm" variant="outline" className="gap-2" onClick={loadEvents}>
          <RefreshCw className="h-3 w-3" /> Refresh
        </Button>
      </div>
      <div className="space-y-1.5">
        {events.map((ev, i) => {
          const severity = ev.severity || ev.type || "info";
          const isWarning = /warn|alert|critical|error/i.test(severity);
          return (
            <div key={i} className="flex items-start gap-3 p-3 border border-border rounded-lg hover:bg-muted/30 transition-colors">
              {isWarning
                ? <AlertCircle className="h-4 w-4 text-amber-500 flex-shrink-0 mt-0.5" />
                : <Info className="h-4 w-4 text-blue-500 flex-shrink-0 mt-0.5" />}
              <div className="flex-1 min-w-0">
                <p className="text-sm text-foreground">{ev.message || ev.description || JSON.stringify(ev).slice(0, 120)}</p>
                <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                  {ev.device_name && <span>{ev.device_name}</span>}
                  {ev.tenant_name && <span>· {ev.tenant_name}</span>}
                  {ev.date && <span>· {new Date(ev.date).toLocaleString("en-GB")}</span>}
                </div>
              </div>
              {severity && (
                <Badge variant="outline" className={`text-xs flex-shrink-0 ${isWarning ? "border-amber-300 text-amber-600" : "border-blue-300 text-blue-600"}`}>
                  {severity}
                </Badge>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
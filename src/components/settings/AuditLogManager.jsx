import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { ChevronDown, ChevronUp, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export default function AuditLogManager() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(null);
  const [filters, setFilters] = useState({
    entityType: "all",
    action: "all",
    search: "",
  });

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    setLoading(true);
    const allLogs = await base44.entities.AuditLog.list("-changed_at");
    setLogs(allLogs);
    setLoading(false);
  };

  const filtered = logs.filter(log => {
    if (filters.entityType !== "all" && log.entity_type !== filters.entityType) return false;
    if (filters.action !== "all" && log.action !== filters.action) return false;
    if (filters.search) {
      const s = filters.search.toLowerCase();
      return (
        log.entity_id.toLowerCase().includes(s) ||
        log.changed_by.toLowerCase().includes(s) ||
        log.summary?.toLowerCase().includes(s) ||
        log.entity_type.toLowerCase().includes(s)
      );
    }
    return true;
  });

  const entityTypes = [...new Set(logs.map(l => l.entity_type))].sort();

  const actionColor = {
    create: "text-green-600",
    update: "text-blue-600",
    delete: "text-red-600",
  };

  const actionBg = {
    create: "bg-green-500/10",
    update: "bg-blue-500/10",
    delete: "bg-red-500/10",
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Audit Log</h2>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          {loading ? "Loading..." : "Refresh"}
        </Button>
      </div>

      <div className="space-y-3">
        <div className="flex gap-2 flex-wrap items-center">
          <select
            value={filters.entityType}
            onChange={e => setFilters(f => ({ ...f, entityType: e.target.value }))}
            className="rounded-lg bg-background border border-border text-foreground text-xs px-3 py-2 h-9"
          >
            <option value="all">All Entities</option>
            {entityTypes.map(et => <option key={et} value={et}>{et}</option>)}
          </select>

          <select
            value={filters.action}
            onChange={e => setFilters(f => ({ ...f, action: e.target.value }))}
            className="rounded-lg bg-background border border-border text-foreground text-xs px-3 py-2 h-9"
          >
            <option value="all">All Actions</option>
            <option value="create">Created</option>
            <option value="update">Updated</option>
            <option value="delete">Deleted</option>
          </select>

          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by ID, user, entity, summary..."
              value={filters.search}
              onChange={e => setFilters(f => ({ ...f, search: e.target.value }))}
              className="pl-9 h-9 text-xs"
            />
          </div>

          {(filters.entityType !== "all" || filters.action !== "all" || filters.search) && (
            <button
              onClick={() => setFilters({ entityType: "all", action: "all", search: "" })}
              className="text-xs text-muted-foreground hover:text-foreground px-2 underline whitespace-nowrap"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="bg-card border border-border rounded-lg overflow-hidden">
        {loading ? (
          <div className="text-center py-12 text-muted-foreground">Loading audit logs...</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">No audit logs found</div>
        ) : (
          <div className="space-y-1 max-h-[600px] overflow-y-auto">
            {filtered.map((log, idx) => (
              <div key={log.id} className="border-b border-border last:border-0">
                <button
                  onClick={() => setExpanded(expanded === idx ? null : idx)}
                  className="w-full text-left px-4 py-3 hover:bg-muted/50 transition-colors flex items-center justify-between gap-2"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${actionBg[log.action]} ${actionColor[log.action]}`}>
                        {log.action.toUpperCase()}
                      </span>
                      <span className="font-mono text-xs font-medium text-foreground">{log.entity_type}</span>
                      <span className="text-xs text-muted-foreground">#{log.entity_id.slice(0, 8)}</span>
                      <span className="text-xs text-muted-foreground">{log.changed_by}</span>
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {new Date(log.changed_at).toLocaleString('en-GB')}
                    </div>
                    {log.summary && (
                      <div className="text-xs text-muted-foreground mt-1 italic">{log.summary}</div>
                    )}
                  </div>
                  {expanded === idx ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                  )}
                </button>

                {expanded === idx && (
                  <div className="px-4 py-3 bg-muted/30 border-t border-border space-y-2 text-xs">
                    {log.changed_fields?.length > 0 && (
                      <div>
                        <span className="text-muted-foreground font-medium">Changed Fields:</span>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {log.changed_fields.map(f => (
                            <span key={f} className="px-2 py-0.5 bg-background rounded text-foreground">
                              {f}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {log.action === "update" && log.old_data && log.new_data && (
                      <div className="space-y-1 mt-2">
                        <span className="text-muted-foreground font-medium">Changes:</span>
                        {log.changed_fields?.map(field => (
                          <div key={field} className="grid grid-cols-2 gap-2 text-xs">
                            <div>
                              <span className="text-muted-foreground">Before:</span>
                              <div className="font-mono text-foreground break-words">
                                {JSON.stringify(log.old_data[field])}
                              </div>
                            </div>
                            <div>
                              <span className="text-muted-foreground">After:</span>
                              <div className="font-mono text-foreground break-words">
                                {JSON.stringify(log.new_data[field])}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {(log.action === "create" || log.action === "delete") && log.new_data && (
                      <div className="mt-2">
                        <span className="text-muted-foreground font-medium">
                          {log.action === "create" ? "Created with:" : "Deleted with:"}
                        </span>
                        <pre className="bg-background rounded p-2 mt-1 overflow-x-auto text-foreground">
                          {JSON.stringify(log.new_data, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="text-xs text-muted-foreground">
        Showing {filtered.length} of {logs.length} audit logs
      </div>
    </div>
  );
}
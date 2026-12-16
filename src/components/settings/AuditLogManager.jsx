import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { ChevronDown, ChevronUp, Search, Mail, MessageSquare, Phone, FileText, Receipt, Ticket } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatDistanceToNow } from "date-fns";

const CHANNEL_ICONS = {
  Email: Mail,
  SMS: MessageSquare,
  "Phone Call": Phone,
};

const ENTITY_ICONS = {
  Ticket: Ticket,
  Invoice: Receipt,
  Quote: FileText,
};

function CommsLog() {
  const [comms, setComms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(null);
  const [filters, setFilters] = useState({ channel: "all", entityType: "all", direction: "all", search: "" });

  useEffect(() => { load(); }, []);

  const load = async () => {
    setLoading(true);
    const data = await base44.entities.ClientCommsLog.list("-sent_at", 500);
    setComms(data);
    setLoading(false);
  };

  const filtered = comms.filter(c => {
    if (filters.channel !== "all" && c.channel !== filters.channel) return false;
    if (filters.entityType !== "all" && c.related_entity_type !== filters.entityType) return false;
    if (filters.direction !== "all" && c.direction !== filters.direction) return false;
    if (filters.search) {
      const s = filters.search.toLowerCase();
      return (
        c.subject?.toLowerCase().includes(s) ||
        c.body?.toLowerCase().includes(s) ||
        c.contact_name?.toLowerCase().includes(s) ||
        c.recipient?.toLowerCase().includes(s) ||
        c.sent_by?.toLowerCase().includes(s)
      );
    }
    return true;
  });

  const channelColor = {
    Email: "bg-blue-500/10 text-blue-600",
    SMS: "bg-green-500/10 text-green-600",
    "Phone Call": "bg-orange-500/10 text-orange-600",
    Letter: "bg-purple-500/10 text-purple-600",
    "In Person": "bg-slate-500/10 text-slate-600",
    Other: "bg-muted text-muted-foreground",
  };

  const directionColor = {
    Outbound: "bg-cyan-500/10 text-cyan-600",
    Inbound: "bg-amber-500/10 text-amber-600",
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Communications Log</h2>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          {loading ? "Loading..." : "Refresh"}
        </Button>
      </div>

      <div className="flex gap-2 flex-wrap items-center">
        <select value={filters.channel} onChange={e => setFilters(f => ({ ...f, channel: e.target.value }))}
          className="rounded-lg bg-background border border-border text-foreground text-xs px-3 py-2 h-9">
          <option value="all">All Channels</option>
          <option value="Email">Email</option>
          <option value="SMS">SMS</option>
          <option value="Phone Call">Phone Call</option>
          <option value="Letter">Letter</option>
          <option value="In Person">In Person</option>
          <option value="Other">Other</option>
        </select>

        <select value={filters.direction} onChange={e => setFilters(f => ({ ...f, direction: e.target.value }))}
          className="rounded-lg bg-background border border-border text-foreground text-xs px-3 py-2 h-9">
          <option value="all">All Directions</option>
          <option value="Outbound">Outbound</option>
          <option value="Inbound">Inbound</option>
        </select>

        <select value={filters.entityType} onChange={e => setFilters(f => ({ ...f, entityType: e.target.value }))}
          className="rounded-lg bg-background border border-border text-foreground text-xs px-3 py-2 h-9">
          <option value="all">All Related Types</option>
          <option value="Ticket">Ticket</option>
          <option value="Invoice">Invoice</option>
          <option value="Quote">Quote</option>
          <option value="Contract">Contract</option>
          <option value="None">None</option>
        </select>

        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search subject, body, contact, recipient..." value={filters.search}
            onChange={e => setFilters(f => ({ ...f, search: e.target.value }))} className="pl-9 h-9 text-xs" />
        </div>

        {(filters.channel !== "all" || filters.direction !== "all" || filters.entityType !== "all" || filters.search) && (
          <button onClick={() => setFilters({ channel: "all", entityType: "all", direction: "all", search: "" })}
            className="text-xs text-muted-foreground hover:text-foreground px-2 underline whitespace-nowrap">Clear</button>
        )}
      </div>

      <div className="bg-card border border-border rounded-lg overflow-hidden">
        {loading ? (
          <div className="text-center py-12 text-muted-foreground">Loading communications...</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">No communications found</div>
        ) : (
          <div className="space-y-0 max-h-[600px] overflow-y-auto divide-y divide-border">
            {filtered.map((c, idx) => {
              const ChannelIcon = CHANNEL_ICONS[c.channel] || MessageSquare;
              const EntityIcon = ENTITY_ICONS[c.related_entity_type];
              return (
                <div key={c.id}>
                  <button onClick={() => setExpanded(expanded === idx ? null : idx)}
                    className="w-full text-left px-4 py-3 hover:bg-muted/50 transition-colors flex items-start justify-between gap-2">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <div className={`h-7 w-7 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 ${channelColor[c.channel] || "bg-muted text-muted-foreground"}`}>
                        <ChannelIcon className="h-3.5 w-3.5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${channelColor[c.channel] || "bg-muted text-muted-foreground"}`}>{c.channel}</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${directionColor[c.direction] || "bg-muted text-muted-foreground"}`}>{c.direction}</span>
                          {c.related_entity_type && c.related_entity_type !== "None" && (
                            <span className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] bg-muted text-muted-foreground">
                              {EntityIcon && <EntityIcon className="h-3 w-3" />}{c.related_entity_type}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-medium text-foreground mt-1 truncate">{c.subject || "(No subject)"}</p>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px] text-muted-foreground">
                          {c.contact_name && <span>{c.contact_name}</span>}
                          {c.recipient && c.direction === "Outbound" && <span className="truncate max-w-[260px]">{c.contact_name ? "· " : ""}to {c.recipient}</span>}
                          {c.sent_by && <span>· by {c.sent_by}</span>}
                          {c.sent_at && <span>· {formatDistanceToNow(new Date(c.sent_at), { addSuffix: true })}</span>}
                        </div>
                      </div>
                    </div>
                    {expanded === idx ? <ChevronUp className="h-4 w-4 text-muted-foreground flex-shrink-0 mt-1" /> : <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0 mt-1" />}
                  </button>

                  {expanded === idx && (
                    <div className="px-4 py-3 bg-muted/30 border-t border-border text-xs space-y-2">
                      {c.sent_at && <div><span className="text-muted-foreground">Date:</span> <span className="text-foreground">{new Date(c.sent_at).toLocaleString("en-GB")}</span></div>}
                      {c.contact_name && <div><span className="text-muted-foreground">Contact:</span> <span className="text-foreground">{c.contact_name}</span></div>}
                      {c.recipient && c.direction === "Outbound" && <div><span className="text-muted-foreground">Sent to:</span> <span className="text-foreground">{c.recipient}</span></div>}
                      {c.sent_by && <div><span className="text-muted-foreground">Sent by:</span> <span className="text-foreground">{c.sent_by}</span></div>}
                      {c.related_entity_type && c.related_entity_type !== "None" && c.related_entity_id && (
                        <div><span className="text-muted-foreground">{c.related_entity_type} ID:</span> <span className="font-mono text-foreground">{c.related_entity_id}</span></div>
                      )}
                      {c.body && (
                        <div>
                          <span className="text-muted-foreground font-medium block mb-1">Message:</span>
                          <div className="bg-background rounded p-2 text-foreground whitespace-pre-wrap max-h-48 overflow-y-auto"
                            dangerouslySetInnerHTML={{ __html: c.body }} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="text-xs text-muted-foreground">Showing {filtered.length} of {comms.length} communications</div>
    </div>
  );
}

function SystemAuditLog() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(null);
  const [collapsedDays, setCollapsedDays] = useState({});
  const [filters, setFilters] = useState({ entityType: "all", action: "all", search: "" });

  useEffect(() => { load(); }, []);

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

  // Group by day
  const grouped = filtered.reduce((acc, log) => {
    const day = new Date(log.changed_at).toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });
    if (!acc[day]) acc[day] = [];
    acc[day].push(log);
    return acc;
  }, {});
  const days = Object.keys(grouped);

  const toggleDay = (day) => setCollapsedDays(prev => ({ ...prev, [day]: !prev[day] }));

  const entityTypes = [...new Set(logs.map(l => l.entity_type))].sort();
  const actionColor = { create: "text-green-600", update: "text-primary", delete: "text-red-600" };
  const actionBg = { create: "bg-green-500/10", update: "bg-primary/10", delete: "bg-red-500/10" };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Audit Log</h2>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          {loading ? "Loading..." : "Refresh"}
        </Button>
      </div>

      <div className="flex gap-2 flex-wrap items-center">
        <select value={filters.entityType} onChange={e => setFilters(f => ({ ...f, entityType: e.target.value }))}
          className="rounded-lg bg-background border border-border text-foreground text-xs px-3 py-2 h-9">
          <option value="all">All Entities</option>
          {entityTypes.map(et => <option key={et} value={et}>{et}</option>)}
        </select>

        <select value={filters.action} onChange={e => setFilters(f => ({ ...f, action: e.target.value }))}
          className="rounded-lg bg-background border border-border text-foreground text-xs px-3 py-2 h-9">
          <option value="all">All Actions</option>
          <option value="create">Created</option>
          <option value="update">Updated</option>
          <option value="delete">Deleted</option>
        </select>

        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search by ID, user, entity, summary..." value={filters.search}
            onChange={e => setFilters(f => ({ ...f, search: e.target.value }))} className="pl-9 h-9 text-xs" />
        </div>

        {(filters.entityType !== "all" || filters.action !== "all" || filters.search) && (
          <button onClick={() => setFilters({ entityType: "all", action: "all", search: "" })}
            className="text-xs text-muted-foreground hover:text-foreground px-2 underline whitespace-nowrap">Clear</button>
        )}
      </div>

      <div className="space-y-3 max-h-[650px] overflow-y-auto pr-1">
        {loading ? (
          <div className="text-center py-12 text-muted-foreground bg-card border border-border rounded-lg">Loading audit logs...</div>
        ) : days.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground bg-card border border-border rounded-lg">No audit logs found</div>
        ) : (
          days.map(day => {
            const dayLogs = grouped[day];
            const isCollapsed = collapsedDays[day];
            return (
              <div key={day} className="bg-card border border-border rounded-lg overflow-hidden">
                {/* Day header */}
                <button onClick={() => toggleDay(day)}
                  className="w-full flex items-center justify-between px-4 py-2.5 bg-muted/40 hover:bg-muted/60 transition-colors">
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold text-foreground">{day}</span>
                    <span className="text-xs bg-background border border-border rounded-full px-2 py-0.5 text-muted-foreground">
                      {dayLogs.length} {dayLogs.length === 1 ? "entry" : "entries"}
                    </span>
                  </div>
                  {isCollapsed
                    ? <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    : <ChevronUp className="h-4 w-4 text-muted-foreground" />
                  }
                </button>

                {!isCollapsed && (
                  <div className="divide-y divide-border">
                    {dayLogs.map((log, idx) => {
                      const key = `${day}-${idx}`;
                      return (
                        <div key={log.id}>
                          <button onClick={() => setExpanded(expanded === key ? null : key)}
                            className="w-full text-left px-4 py-3 hover:bg-muted/50 transition-colors flex items-center justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`px-2 py-0.5 rounded text-xs font-medium ${actionBg[log.action]} ${actionColor[log.action]}`}>
                                  {log.action.toUpperCase()}
                                </span>
                                <span className="font-mono text-xs font-medium text-foreground">{log.entity_type}</span>
                                <span className="text-xs text-muted-foreground">#{log.entity_id.slice(0, 8)}</span>
                                <span className="text-xs text-muted-foreground">{log.changed_by}</span>
                                <span className="text-xs text-muted-foreground ml-auto">
                                  {new Date(log.changed_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                                </span>
                              </div>
                              {log.summary && <div className="text-xs text-muted-foreground mt-1 italic">{log.summary}</div>}
                            </div>
                            {expanded === key
                              ? <ChevronUp className="h-4 w-4 text-muted-foreground flex-shrink-0 ml-2" />
                              : <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0 ml-2" />
                            }
                          </button>

                          {expanded === key && (
                            <div className="px-4 py-3 bg-muted/30 border-t border-border space-y-2 text-xs">
                              {log.changed_fields?.length > 0 && (
                                <div>
                                  <span className="text-muted-foreground font-medium">Changed Fields:</span>
                                  <div className="mt-1 flex flex-wrap gap-1">
                                    {log.changed_fields.map(f => (
                                      <span key={f} className="px-2 py-0.5 bg-background rounded text-foreground">{f}</span>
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
                                        <div className="font-mono text-foreground break-words">{JSON.stringify(log.old_data[field])}</div>
                                      </div>
                                      <div>
                                        <span className="text-muted-foreground">After:</span>
                                        <div className="font-mono text-foreground break-words">{JSON.stringify(log.new_data[field])}</div>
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
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      <div className="text-xs text-muted-foreground">Showing {filtered.length} of {logs.length} audit logs</div>
    </div>
  );
}

export default function AuditLogManager() {
  const [tab, setTab] = useState("comms");

  return (
    <div className="space-y-4">
      <div className="flex gap-1 border-b border-border">
        <button onClick={() => setTab("comms")}
          className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${tab === "comms" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          Communications
        </button>
        <button onClick={() => setTab("audit")}
          className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${tab === "audit" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          System Audit Log
        </button>
      </div>

      {tab === "comms" ? <CommsLog /> : <SystemAuditLog />}
    </div>
  );
}
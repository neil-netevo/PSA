import { useState, useCallback, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Link } from "react-router-dom";
import { Sparkles, RefreshCw, ChevronRight, AlertTriangle, Clock, Wrench, Monitor, PhoneCall, CheckCircle2, Loader2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";

const PRIORITY_COLORS = {
  critical: "border-red-500 bg-red-500/5",
  high:     "border-orange-500 bg-orange-500/5",
  medium:   "border-yellow-500 bg-yellow-500/5",
  low:      "border-slate-400 bg-slate-500/5",
};

const PRIORITY_BADGE = {
  critical: "bg-red-500/20 text-red-600",
  high:     "bg-orange-500/20 text-orange-600",
  medium:   "bg-yellow-500/20 text-yellow-700",
  low:      "bg-slate-200 text-slate-600",
};

const TYPE_ICON = {
  ticket:  Wrench,
  rmm:     Monitor,
  crm:     PhoneCall,
  sla:     Clock,
};

const SETTING_KEY = "daily_task_list";

export default function DailyTaskList({ tickets, alerts, nodes, clients, crmTasks }) {
  const [tasks, setTasks] = useState(null);
  const [loading, setLoading] = useState(false);
  const [generatedAt, setGeneratedAt] = useState(null);
  const [error, setError] = useState(null);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem("dailyTaskList_collapsed") === "true"; } catch { return false; }
  });

  // Load the shared (server-side) task list on mount so it appears on every dashboard until refreshed
  useEffect(() => {
    (async () => {
      try {
        const existing = await base44.entities.AppSetting.filter({ key: SETTING_KEY });
        if (existing.length > 0 && existing[0].value) {
          const parsed = JSON.parse(existing[0].value);
          setTasks(parsed.tasks || null);
          setGeneratedAt(parsed.generatedAt ? new Date(parsed.generatedAt) : null);
        }
      } catch (e) { console.error("Failed to load shared daily task list", e); }
    })();
  }, []);

  const toggleCollapsed = () => setCollapsed(v => {
    const next = !v;
    localStorage.setItem("dailyTaskList_collapsed", next);
    return next;
  });

  const generate = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const today = new Date().toISOString().split("T")[0];
      const managedClientIds = new Set(clients.filter(c => c.client_type === "Managed Services").map(c => c.id));

      // Build a compact summary to send to AI
      const openTickets = tickets
        .filter(t => !["Resolved", "Closed"].includes(t.status))
        .map(t => {
          const client = clients.find(c => c.id === t.client_id);
          const isManaged = managedClientIds.has(t.client_id);
          const slaBreached = t.sla_due_date && new Date(t.sla_due_date) < new Date();
          return {
            id: t.id,
            number: t.ticket_number,
            title: t.title,
            priority: t.priority,
            status: t.status,
            type: t.ticket_type,
            client: client?.company_name || "Unknown",
            isManaged,
            slaBreached,
            assignedTo: t.assigned_to || null,
            dueDate: t.due_date || null,
            slaDue: t.sla_due_date || null,
          };
        });

      const rmmIssues = [
        ...alerts.filter(a => a.severity === "Critical" || a.severity === "Warning").slice(0, 30).map(a => ({
          type: "alert",
          severity: a.severity,
          message: a.message,
          node: a.node_name || "",
        })),
        ...nodes.filter(n => n.status === "Offline" || n.status === "Critical").slice(0, 20).map(n => {
          const client = clients.find(c => c.id === n.client_id);
          const isManaged = managedClientIds.has(n.client_id);
          return {
            type: "offline_node",
            name: n.name,
            status: n.status,
            client: client?.company_name || "Unknown",
            isManaged,
          };
        }),
      ];

      const pendingCrm = crmTasks
        .filter(t => !["Completed", "Cancelled"].includes(t.status) && t.due_date <= today)
        .slice(0, 20)
        .map(t => {
          const client = clients.find(c => c.id === t.client_id);
          const isManaged = managedClientIds.has(t.client_id);
          return {
            id: t.id,
            title: t.title,
            type: t.task_type,
            priority: t.priority,
            dueDate: t.due_date,
            client: client?.company_name || "Unknown",
            isManaged,
          };
        });

      const prompt = `You are an IT service desk manager assistant. Today is ${new Date().toLocaleDateString("en-GB", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}.

Based on the following data, produce a prioritised daily task list for the technician on duty.

RULES:
- Always prioritise Managed Services clients first, UNLESS a non-managed ticket is Critical priority.
- Critical tickets or SLA breached tickets always come first regardless.
- Group and label tasks clearly.
- Be concise — task descriptions should be 1 short sentence of action.
- Return max 15 tasks.
- For each task include: type (ticket/rmm/crm), priority (critical/high/medium/low), title, client, link_id (ticket id, node name, or crm task id), link_type (ticket/rmm/crm), reason (1 sentence why it's on the list today).

OPEN TICKETS (${openTickets.length} total, showing key ones):
${JSON.stringify(openTickets.slice(0, 40), null, 2)}

RMM ISSUES (${rmmIssues.length}):
${JSON.stringify(rmmIssues, null, 2)}

OVERDUE/DUE CRM TASKS (${pendingCrm.length}):
${JSON.stringify(pendingCrm, null, 2)}

Return JSON in this exact structure:
{
  "summary": "One sentence overview of today's workload",
  "tasks": [
    {
      "type": "ticket|rmm|crm",
      "priority": "critical|high|medium|low",
      "title": "Action title",
      "client": "Client name",
      "isManaged": true|false,
      "link_id": "id or identifier",
      "link_type": "ticket|rmm|crm",
      "reason": "Why this needs doing today"
    }
  ]
}`;

      const result = await base44.integrations.Core.InvokeLLM({
        prompt,
        response_json_schema: {
          type: "object",
          properties: {
            summary: { type: "string" },
            tasks: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  type: { type: "string" },
                  priority: { type: "string" },
                  title: { type: "string" },
                  client: { type: "string" },
                  isManaged: { type: "boolean" },
                  link_id: { type: "string" },
                  link_type: { type: "string" },
                  reason: { type: "string" },
                }
              }
            }
          }
        }
      });

      const now = new Date();
      setTasks(result);
      setGeneratedAt(now);
      // Persist to AppSetting so the same list appears on every dashboard until refreshed
      try {
        const payload = JSON.stringify({ tasks: result, generatedAt: now.toISOString() });
        const existing = await base44.entities.AppSetting.filter({ key: SETTING_KEY });
        if (existing.length > 0) {
          await base44.entities.AppSetting.update(existing[0].id, { value: payload });
        } else {
          await base44.entities.AppSetting.create({ key: SETTING_KEY, value: payload, category: "dashboard" });
        }
      } catch (e) { console.error("Failed to save shared daily task list", e); }
    } catch (e) {
      setError("Failed to generate task list. Please try again.");
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [tickets, alerts, nodes, clients, crmTasks]);

  const getLink = (task) => {
    if (task.link_type === "ticket" && task.link_id) return `/tickets/${task.link_id}`;
    if (task.link_type === "rmm") return "/rmm";
    if (task.link_type === "crm") return "/crm";
    return null;
  };

  // Build summary card counts from tasks list
  const taskList = tasks?.tasks || [];
  const summaryCounts = [
    { priority: "critical", label: "Critical", color: "red" },
    { priority: "high",     label: "High",     color: "orange" },
    { priority: "medium",   label: "Medium",   color: "yellow" },
    { priority: "low",      label: "Low",      color: "slate" },
  ].map(s => ({ ...s, count: taskList.filter(t => t.priority === s.priority).length }))
   .filter(s => s.count > 0);

  return (
    <div className="bg-card border border-border rounded-xl p-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <button onClick={toggleCollapsed} className="flex items-center gap-2 hover:opacity-70 transition-opacity flex-1 text-left">
          <Sparkles className="h-4 w-4 text-purple-500 flex-shrink-0" />
          <h2 className="text-base font-semibold text-foreground">AI Daily Task List</h2>
          {generatedAt && (
            <span className="text-xs text-muted-foreground">
              Generated {generatedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
            </span>
          )}
          <span className="text-muted-foreground text-xs ml-1">{collapsed ? "▶" : "▼"}</span>
        </button>
        <Button
          size="sm"
          variant={tasks ? "outline" : "default"}
          onClick={generate}
          disabled={loading}
          className="gap-1.5 text-xs h-7 flex-shrink-0"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {tasks ? "Refresh" : "Generate Today's Tasks"}
        </Button>
      </div>

      {/* Collapsed summary cards */}
      {collapsed && tasks && !loading && taskList.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-3">
          {summaryCounts.map(({ priority, label, color, count }) => (
            <button
              key={priority}
              onClick={toggleCollapsed}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm font-semibold transition-colors hover:opacity-80 bg-${color}-500/10 border-${color}-500/30 text-${color}-600`}
            >
              <span className={`w-2 h-2 rounded-full bg-${color}-500 flex-shrink-0`} />
              {count} {label}
            </button>
          ))}
          <button onClick={toggleCollapsed} className="text-xs text-muted-foreground hover:text-foreground ml-1 underline self-center">
            View all {taskList.length} tasks
          </button>
        </div>
      )}

      {collapsed && tasks && !loading && taskList.length === 0 && (
        <div className="flex items-center gap-2 mt-3 text-sm text-green-600">
          <CheckCircle2 className="h-4 w-4" />
          No urgent tasks today
        </div>
      )}

      {/* Expanded content */}
      {!collapsed && (
        <div className="mt-4 space-y-3">
          {!tasks && !loading && !error && (
            <div className="flex flex-col items-center py-8 text-center text-muted-foreground">
              <Sparkles className="h-8 w-8 mb-2 text-purple-400/60" />
              <p className="text-sm font-medium">AI-Powered Daily Briefing</p>
              <p className="text-xs mt-1 max-w-xs">Click "Generate" to get a prioritised task list based on your tickets, RMM alerts, and CRM tasks — Managed Services clients first.</p>
            </div>
          )}

          {loading && (
            <div className="flex flex-col items-center py-8 text-muted-foreground">
              <Loader2 className="h-7 w-7 animate-spin text-purple-500 mb-2" />
              <p className="text-sm">Analysing tickets, RMM and CRM data…</p>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-600">
              <AlertTriangle className="h-4 w-4 flex-shrink-0" />
              {error}
            </div>
          )}

          {tasks && !loading && (
            <>
              {/* Summary */}
              <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-lg text-sm text-foreground flex items-start gap-2">
                <Sparkles className="h-3.5 w-3.5 text-purple-500 flex-shrink-0 mt-0.5" />
                <span>{tasks.summary}</span>
              </div>

              {/* Task list */}
              <div className="space-y-1.5">
                {taskList.map((task, i) => {
                  const Icon = TYPE_ICON[task.type] || Wrench;
                  const link = getLink(task);
                  const Wrapper = link ? Link : "div";
                  const wrapperProps = link ? { to: link } : {};
                  return (
                    <Wrapper
                      key={i}
                      {...wrapperProps}
                      className={`flex items-start gap-3 p-2.5 rounded-lg border-l-4 transition-colors ${PRIORITY_COLORS[task.priority] || PRIORITY_COLORS.low} ${link ? "hover:opacity-80 cursor-pointer" : ""}`}
                    >
                      <span className="text-xs font-bold text-muted-foreground w-5 flex-shrink-0 mt-0.5">{i + 1}.</span>
                      <Icon className="h-3.5 w-3.5 flex-shrink-0 mt-0.5 text-muted-foreground" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-medium text-foreground">{task.title}</span>
                          {task.isManaged && (
                            <span className="flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 font-medium">
                              <Star className="h-2.5 w-2.5" /> MSP
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">{task.client} — {task.reason}</p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold uppercase ${PRIORITY_BADGE[task.priority] || PRIORITY_BADGE.low}`}>
                          {task.priority}
                        </span>
                        {link && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
                      </div>
                    </Wrapper>
                  );
                })}
              </div>

              {taskList.length === 0 && (
                <div className="flex flex-col items-center py-4 text-muted-foreground">
                  <CheckCircle2 className="h-7 w-7 mb-1 text-green-500" />
                  <p className="text-sm">No urgent tasks identified today!</p>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
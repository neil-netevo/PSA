import { useState, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { AlertTriangle, CheckCircle2, Clock, Ticket, Monitor, Users, TrendingUp, Zap, Activity, PhoneCall, RefreshCw, Server, Wifi, WifiOff, BarChart2, Maximize2, Minimize2 } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { Button } from "@/components/ui/button";

export default function Dashboard() {
  const navigate = useNavigate();
  const [tickets, setTickets] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [nodes, setNodes] = useState([]);
  const [clients, setClients] = useState([]);
  const [crmTasks, setCrmTasks] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isCompactView, setIsCompactView] = useState(() => localStorage.getItem('dashboardCompactView') === 'true');
  const [expandedSections, setExpandedSections] = useState(() => {
    const saved = localStorage.getItem('dashboardExpandedSections');
    return saved ? JSON.parse(saved) : { ticketsByType: true, systemHealth: true };
  });

  useEffect(() => {
    const today = new Date().toISOString().split("T")[0];
    Promise.all([
      base44.entities.Ticket.list("-created_date"),
      base44.entities.RMMAlert.filter({ status: "Open" }, "-created_date"),
      base44.entities.RMMNode.list("-updated_date"),
      base44.entities.Client.list(),
      base44.entities.CRMTask.filter({ status: "Pending" }, "-due_date"),
      base44.entities.Invoice.list("-due_date"),
    ]).then(([t, a, n, c, crm, inv]) => {
      // Overdue = status is Overdue OR (not Paid/Cancelled and due_date is past)
      const overdueInvoices = inv.filter(i =>
        i.status === "Overdue" ||
        (i.due_date && i.due_date < today && !["Paid", "Cancelled"].includes(i.status) && (i.total || 0) > (i.amount_paid || 0))
      );
      setTickets(t); setAlerts(a); setNodes(n); setClients(c); setCrmTasks(crm); setInvoices(overdueInvoices); setLoading(false);
    });

    // Subscribe to real-time updates
    const unsubTickets = base44.entities.Ticket.subscribe((event) => {
      setTickets(prev => {
        if (event.type === 'create') return [event.data, ...prev].slice(0, 50);
        if (event.type === 'update') return prev.map(t => t.id === event.id ? event.data : t);
        if (event.type === 'delete') return prev.filter(t => t.id !== event.id);
        return prev;
      });
    });

    return () => unsubTickets();
  }, []);

  const stats = useMemo(() => {
    const openTickets = tickets.filter(t => !["Resolved", "Closed"].includes(t.status)).length;
    const criticalAlerts = alerts.filter(a => a.severity === "Critical").length;
    const onlineNodes = nodes.filter(n => n.status === "Online").length;
    const offlineNodes = nodes.filter(n => n.status === "Offline").length;
    const warningNodes = nodes.filter(n => n.status === "Warning" || n.status === "Critical").length;
    const slaBreached = tickets.filter(t => t.sla_due_date && new Date(t.sla_due_date) < new Date() && !["Resolved", "Closed"].includes(t.status)).length;
    const urgentTickets = tickets.filter(t => t.priority === "Critical" && !["Resolved", "Closed"].includes(t.status)).slice(0, 5);

    const today = new Date().toISOString().split("T")[0];
    const overdueTasks = crmTasks.filter(t => t.due_date && t.due_date < today);
    const dueTodayTasks = crmTasks.filter(t => t.due_date === today);
    const highPriTasks = crmTasks.filter(t => t.priority === "High");

    const ticketsByType = ["Managed Services", "Break/Fix Onsite", "Workshop Repair", "Internal IT", "Projects"].map(type => ({
      name: type.split(" ")[0],
      fullName: type,
      count: tickets.filter(t => t.ticket_type === type).length
    }));

    return {
      openTickets, criticalAlerts, onlineNodes, offlineNodes, warningNodes, slaBreached, urgentTickets,
      overdueTasks, dueTodayTasks, highPriTasks, today, ticketsByType
    };
  }, [tickets, alerts, nodes, crmTasks]);

  const { openTickets, criticalAlerts, onlineNodes, offlineNodes, warningNodes, slaBreached, urgentTickets, overdueTasks, dueTodayTasks, highPriTasks, today, ticketsByType } = stats;

  const recentAlerts = useMemo(() => alerts.slice(0, 5), [alerts]);
  const recentCrmTasks = useMemo(() => crmTasks.slice(0, 5), [crmTasks]);
  const rmmNodesByStatus = useMemo(() => [
    { label: "Online", count: onlineNodes, color: "green" },
    { label: "Warning", count: warningNodes, color: "yellow" },
    { label: "Offline", count: offlineNodes, color: "red" },
  ], [onlineNodes, warningNodes, offlineNodes]);

  if (loading) return (
    <div className="flex items-center justify-center h-full">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" />
    </div>
  );

  const toggleCompactView = () => {
    setIsCompactView(v => {
      localStorage.setItem('dashboardCompactView', !v);
      return !v;
    });
  };

  const toggleSection = (section) => {
    setExpandedSections(prev => {
      const updated = { ...prev, [section]: !prev[section] };
      localStorage.setItem('dashboardExpandedSections', JSON.stringify(updated));
      return updated;
    });
  };

  return (
    <div className="p-6 space-y-6 h-full overflow-auto">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
        <div className="flex items-center gap-4">
          <Button variant="outline" size="sm" onClick={toggleCompactView} className="gap-2">
            {isCompactView ? <Maximize2 className="h-4 w-4" /> : <Minimize2 className="h-4 w-4" />}
            {isCompactView ? 'Normal' : 'Compact'}
          </Button>
          <span className="text-muted-foreground text-sm">{new Date().toLocaleDateString("en-GB", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}</span>
        </div>
      </div>

      {/* KPI Cards with Quick Stats */}
      <div className="space-y-4">
        <div className={`grid gap-4 ${isCompactView ? 'grid-cols-2 lg:grid-cols-6' : 'grid-cols-2 lg:grid-cols-4'}`}>
          {[
            { label: "Open Tickets", value: openTickets, icon: Ticket, color: "blue", link: "/tickets", gradient: "from-blue-500/10 to-blue-500/5" },
            { label: "Critical Alerts", value: criticalAlerts, icon: AlertTriangle, color: "red", link: "/rmm", gradient: "from-red-500/10 to-red-500/5" },
            { label: "SLA Breached", value: slaBreached, icon: Clock, color: "orange", link: "/tickets", gradient: "from-orange-500/10 to-orange-500/5" },
            { label: "Nodes Online", value: `${onlineNodes}/${nodes.length}`, icon: Monitor, color: "green", link: "/rmm", gradient: "from-green-500/10 to-green-500/5" },
          ].map(({ label, value, icon: Icon, color, link, gradient }) => (
            <Link key={label} to={link}
              className={`bg-gradient-to-br ${gradient} border border-border rounded-xl ${isCompactView ? 'p-2' : 'p-4'} hover:border-${color}-500 transition-colors`}>
              <div className={`flex ${isCompactView ? 'flex-col items-center' : 'items-center justify-between'}`}>
                <div className={isCompactView ? 'text-center' : ''}>
                  <p className={`text-muted-foreground ${isCompactView ? 'text-xs' : 'text-xs'}`}>{label}</p>
                  <p className={`${isCompactView ? 'text-xl' : 'text-3xl'} font-bold mt-1 text-${color === "orange" ? "orange" : color}-500`}>{value}</p>
                </div>
                {!isCompactView && (
                  <div className={`w-10 h-10 rounded-lg bg-${color === "orange" ? "orange" : color}-500/20 flex items-center justify-center`}>
                    <Icon className={`h-5 w-5 text-${color === "orange" ? "orange" : color}-500`} />
                  </div>
                )}
              </div>
            </Link>
          ))}
        </div>
        
        {/* Quick stats pills in header section */}
        <div className="flex flex-wrap gap-2">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-muted rounded-full border border-border text-xs">
            <span className="text-muted-foreground">SLA Breached:</span>
            <span className="font-semibold text-red-500">{slaBreached}</span>
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-muted rounded-full border border-border text-xs">
            <span className="text-muted-foreground">Offline:</span>
            <span className="font-semibold text-red-500">{offlineNodes}</span>
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-muted rounded-full border border-border text-xs">
            <span className="text-muted-foreground">Overdue Invoices:</span>
            <span className="font-semibold text-orange-500">{invoices.length}</span>
          </div>
        </div>
      </div>

      <div className={`grid gap-6 ${isCompactView ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1 lg:grid-cols-3'}`}>
        {/* Ticket Distribution Chart */}
         <div className={`bg-card border border-border rounded-xl p-4 ${isCompactView ? 'lg:col-span-1' : 'lg:col-span-2'}`}>
           <button onClick={() => toggleSection('ticketsByType')} className="flex items-center justify-between w-full mb-4 hover:opacity-70 transition-opacity">
             <h2 className={`${isCompactView ? 'text-xs' : 'text-sm'} font-semibold text-foreground`}>Tickets by Type</h2>
             <span className="text-muted-foreground">{expandedSections.ticketsByType ? '▼' : '▶'}</span>
           </button>
           {expandedSections.ticketsByType && (
             <ResponsiveContainer width="100%" height={isCompactView ? 120 : 180}>
               <BarChart data={ticketsByType} style={{ cursor: "pointer" }}
                 onClick={e => { if (e?.activePayload?.[0]) { const type = ticketsByType[e.activeTooltipIndex]?.fullName; if (type) navigate(`/tickets?type=${encodeURIComponent(type)}`); } }}>
                 <XAxis dataKey="name" tick={{ fill: "hsl(215 16% 47%)", fontSize: 11 }} />
                 <YAxis tick={{ fill: "hsl(215 16% 47%)", fontSize: 11 }} />
                 <Tooltip contentStyle={{ background: "hsl(0 0% 100%)", border: "1px solid hsl(214 32% 85%)", borderRadius: 8, color: "#333" }} formatter={(v, n, p) => [v, ticketsByType[p.index]?.fullName || n]} />
                 <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} />
               </BarChart>
             </ResponsiveContainer>
           )}
         </div>

        {/* System Health */}
         <div className="bg-card border border-border rounded-xl p-4">
           <button onClick={() => toggleSection('systemHealth')} className="flex items-center justify-between w-full mb-4 hover:opacity-70 transition-opacity">
             <h2 className={`${isCompactView ? 'text-xs' : 'text-sm'} font-semibold text-foreground flex items-center gap-2`}>
               <Activity className={isCompactView ? 'h-3 w-3' : 'h-4 w-4'} /> System Health
             </h2>
             <span className="text-muted-foreground">{expandedSections.systemHealth ? '▼' : '▶'}</span>
           </button>
           {expandedSections.systemHealth && (
             <div className="space-y-3">
               {[
                 { label: "Online Nodes", val: onlineNodes, total: nodes.length, color: "green" },
                 { label: "Open Alerts", val: alerts.length, total: 100, color: "red" },
                 { label: "Active Clients", val: clients.filter(c => c.status === "Active").length, total: clients.length, color: "blue" },
               ].map(({ label, val, total, color }) => (
                 <div key={label}>
                   <div className="flex justify-between text-xs text-muted-foreground mb-1">
                     <span>{label}</span>
                     <span>{val}/{total}</span>
                   </div>
                   <div className="h-1.5 bg-muted rounded-full">
                     <div className={`h-1.5 bg-${color}-500 rounded-full`} style={{ width: `${Math.min(100, total ? (val / total) * 100 : 0)}%` }} />
                   </div>
                 </div>
               ))}
             </div>
           )}
         </div>
      </div>

      {/* RMM Dashboard Mini */}
      <div className="bg-card border border-border rounded-xl p-4">
        <div className="flex items-center justify-between mb-4">
          <h2 className={`${isCompactView ? 'text-sm' : 'text-base'} font-semibold text-foreground flex items-center gap-2`}>
            <Server className={isCompactView ? 'h-3 w-3' : 'h-4 w-4'} /> RMM Overview
          </h2>
          <Link to="/rmm" className="text-xs text-blue-500 hover:underline">Open RMM →</Link>
        </div>
        <div className={`grid gap-3 mb-4 ${isCompactView ? 'grid-cols-3 md:grid-cols-5' : 'grid-cols-2 md:grid-cols-4'}`}>
          {rmmNodesByStatus.map(({ label, count, color }) => (
            <Link key={label} to="/rmm"
              className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} bg-${color}-500/10 border border-${color}-500/20 hover:border-${color}-500 transition-colors text-center`}>
              <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold text-${color}-500`}>{count}</p>
              <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>{label}</p>
            </Link>
          ))}
          <Link to="/rmm"
            className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} bg-red-500/10 border border-red-500/20 hover:border-red-500 transition-colors text-center`}>
            <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold text-red-500`}>{criticalAlerts}</p>
            <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>Alerts</p>
          </Link>
        </div>
        {recentAlerts.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground mb-2">Recent Alerts</p>
            {recentAlerts.map(a => (
              <Link key={a.id} to="/rmm"
                className={`flex items-center gap-3 p-2 rounded-lg bg-muted hover:bg-accent transition-colors border-l-4 ${a.severity === "Critical" ? "border-red-500" : "border-yellow-500"}`}>
                <div className={`w-2 h-2 rounded-full flex-shrink-0 ${a.severity === "Critical" ? "bg-red-500" : a.severity === "Warning" ? "bg-yellow-500" : "bg-blue-500"}`} />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-foreground truncate">{a.message}</p>
                  <p className="text-xs text-muted-foreground">{a.alert_type}</p>
                </div>
                <span className={`px-2 py-0.5 rounded text-xs ${a.severity === "Critical" ? "bg-red-500/20 text-red-500" : "bg-yellow-500/20 text-yellow-600"}`}>{a.severity}</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* CRM Dashboard Mini */}
      <div className="bg-card border border-border rounded-xl p-4">
        <div className="flex items-center justify-between mb-4">
          <h2 className={`${isCompactView ? 'text-sm' : 'text-base'} font-semibold text-foreground flex items-center gap-2`}>
            <PhoneCall className={isCompactView ? 'h-3 w-3' : 'h-4 w-4'} /> CRM Overview
          </h2>
          <Link to="/crm" className="text-xs text-blue-500 hover:underline">Open CRM →</Link>
        </div>
        <div className={`grid gap-3 mb-4 ${isCompactView ? 'grid-cols-3' : 'grid-cols-2 md:grid-cols-3'}`}>
          <Link to="/crm" className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} bg-red-500/10 border border-red-500/20 hover:border-red-500 transition-colors text-center`}>
            <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold text-red-500`}>{overdueTasks.length}</p>
            <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>Overdue</p>
          </Link>
          <Link to="/crm" className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} bg-orange-500/10 border border-orange-500/20 hover:border-orange-500 transition-colors text-center`}>
            <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold text-orange-500`}>{dueTodayTasks.length}</p>
            <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>Today</p>
          </Link>
          <Link to="/crm" className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} bg-purple-500/10 border border-purple-500/20 hover:border-purple-500 transition-colors text-center`}>
            <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold text-purple-500`}>{highPriTasks.length}</p>
            <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>High Pri</p>
          </Link>
        </div>
        {recentCrmTasks.length > 0 ? (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground mb-2">Pending Tasks</p>
            {recentCrmTasks.map(t => {
              const client = clients.find(c => c.id === t.client_id);
              const isOverdue = t.due_date && t.due_date < today;
              return (
                <Link key={t.id} to="/crm"
                  className="flex items-center gap-3 p-2 rounded-lg bg-muted hover:bg-accent transition-colors">
                  <div className={`w-2 h-2 rounded-full flex-shrink-0 ${isOverdue ? "bg-red-500" : t.priority === "High" ? "bg-orange-500" : "bg-blue-500"}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-foreground truncate">{t.title}</p>
                    <p className="text-xs text-muted-foreground">{client?.company_name || ""} • {t.task_type}</p>
                  </div>
                  <span className="text-xs text-muted-foreground">{t.due_date}</span>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center py-4 text-muted-foreground">
            <CheckCircle2 className="h-7 w-7 mb-1 text-green-500" />
            <p className="text-sm">No pending CRM tasks</p>
          </div>
        )}
      </div>

      <div className={`grid gap-6 ${isCompactView ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1 lg:grid-cols-2'}`}>
        {/* Critical Tickets */}
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className={`${isCompactView ? 'text-xs' : 'text-sm'} font-semibold text-foreground`}>Critical Tickets</h2>
            <Link to="/tickets" className="text-xs text-blue-500 hover:underline">View all</Link>
          </div>
          {urgentTickets.length === 0 ? (
            <div className="flex flex-col items-center py-6 text-muted-foreground">
              <CheckCircle2 className="h-8 w-8 mb-2 text-green-500" />
              <p className="text-sm">No critical tickets</p>
            </div>
          ) : (
            <div className="space-y-2">
              {urgentTickets.map(t => (
                <Link key={t.id} to={`/tickets/${t.id}`}
                  className="flex items-start justify-between p-2 rounded-lg bg-muted hover:bg-accent transition-colors border-l-4 border-red-500">
                  <div className="flex-1">
                    <p className="text-sm font-medium text-foreground">{t.title}</p>
                    <p className="text-xs text-muted-foreground">{t.ticket_type} • #{t.ticket_number}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded text-xs bg-red-500/20 text-red-500 ml-2 flex-shrink-0">{t.status}</span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Overdue Invoices */}
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className={`${isCompactView ? 'text-xs' : 'text-sm'} font-semibold text-foreground`}>Overdue Invoices</h2>
            <Link to="/invoices" className="text-xs text-blue-500 hover:underline">View all</Link>
          </div>
          {invoices.length === 0 ? (
            <div className="flex flex-col items-center py-6 text-muted-foreground">
              <CheckCircle2 className="h-8 w-8 mb-2 text-green-500" />
              <p className="text-sm">No overdue invoices</p>
            </div>
          ) : (
            <div className="space-y-2">
              {invoices.slice(0, 5).map(inv => {
                const client = clients.find(c => c.id === inv.client_id);
                return (
                  <Link key={inv.id} to="/invoices"
                    className="flex items-center justify-between p-2 rounded-lg bg-muted hover:bg-accent transition-colors">
                    <div>
                      <p className="text-sm font-medium text-foreground">{client?.company_name || "Unknown"}</p>
                      <p className="text-xs text-muted-foreground">#{inv.invoice_number} • Due {inv.due_date}</p>
                    </div>
                    <span className="text-sm font-semibold text-red-500">£{(inv.total || 0).toFixed(2)}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { AlertTriangle, CheckCircle2, Clock, Ticket, Monitor, Users, TrendingUp, Zap, Activity } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

export default function Dashboard() {
  const [tickets, setTickets] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [nodes, setNodes] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      base44.entities.Ticket.list("-created_date", 50),
      base44.entities.RMMAlert.filter({ status: "Open" }, "-created_date", 20),
      base44.entities.RMMNode.list("-updated_date", 50),
      base44.entities.Client.list("-created_date", 50),
    ]).then(([t, a, n, c]) => {
      setTickets(t); setAlerts(a); setNodes(n); setClients(c); setLoading(false);
    });
  }, []);

  const openTickets = tickets.filter(t => !["Resolved", "Closed"].includes(t.status)).length;
  const criticalAlerts = alerts.filter(a => a.severity === "Critical").length;
  const onlineNodes = nodes.filter(n => n.status === "Online").length;
  const slaBreached = tickets.filter(t => t.sla_due_date && new Date(t.sla_due_date) < new Date() && !["Resolved", "Closed"].includes(t.status)).length;

  const ticketsByType = ["Managed Services", "Break/Fix Onsite", "Workshop Repair", "Internal IT", "Projects"].map(type => ({
    name: type.split(" ")[0],
    count: tickets.filter(t => t.ticket_type === type).length
  }));

  const recentAlerts = alerts.slice(0, 5);
  const urgentTickets = tickets.filter(t => t.priority === "Critical" && !["Resolved", "Closed"].includes(t.status)).slice(0, 5);

  if (loading) return (
    <div className="flex items-center justify-center h-full">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" />
    </div>
  );

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
        <span className="text-muted-foreground text-sm">{new Date().toLocaleDateString("en-GB", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}</span>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Open Tickets", value: openTickets, icon: Ticket, color: "blue", link: "/tickets" },
          { label: "Critical Alerts", value: criticalAlerts, icon: AlertTriangle, color: "red", link: "/rmm" },
          { label: "SLA Breached", value: slaBreached, icon: Clock, color: "orange", link: "/tickets" },
          { label: "Nodes Online", value: `${onlineNodes}/${nodes.length}`, icon: Monitor, color: "green", link: "/rmm" },
        ].map(({ label, value, icon: Icon, color, link }) => (
          <Link key={label} to={link}
            className={`bg-card border border-border rounded-xl p-4 hover:border-${color}-500 transition-colors`}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-muted-foreground text-xs">{label}</p>
                <p className={`text-3xl font-bold mt-1 text-${color === "orange" ? "orange" : color}-500`}>{value}</p>
              </div>
              <div className={`w-10 h-10 rounded-lg bg-${color === "orange" ? "orange" : color}-500/20 flex items-center justify-center`}>
                <Icon className={`h-5 w-5 text-${color === "orange" ? "orange" : color}-500`} />
              </div>
            </div>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Ticket Distribution Chart */}
        <div className="bg-card border border-border rounded-xl p-4 lg:col-span-2">
          <h2 className="text-sm font-semibold text-foreground mb-4">Tickets by Type</h2>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={ticketsByType}>
              <XAxis dataKey="name" tick={{ fill: "hsl(215 16% 47%)", fontSize: 11 }} />
              <YAxis tick={{ fill: "hsl(215 16% 47%)", fontSize: 11 }} />
              <Tooltip contentStyle={{ background: "hsl(0 0% 100%)", border: "1px solid hsl(214 32% 85%)", borderRadius: 8, color: "#333" }} />
              <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* System Health */}
        <div className="bg-card border border-border rounded-xl p-4">
          <h2 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
            <Activity className="h-4 w-4 text-green-500" /> System Health
          </h2>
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
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Critical Tickets */}
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-foreground">Critical Tickets</h2>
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
                  className="flex items-center justify-between p-2 rounded-lg bg-muted hover:bg-accent transition-colors">
                  <div>
                    <p className="text-sm font-medium text-foreground">{t.title}</p>
                    <p className="text-xs text-muted-foreground">{t.ticket_type} • #{t.ticket_number}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded text-xs bg-red-500/20 text-red-500">{t.status}</span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Recent Alerts */}
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-foreground">Recent RMM Alerts</h2>
            <Link to="/rmm" className="text-xs text-blue-500 hover:underline">View all</Link>
          </div>
          {recentAlerts.length === 0 ? (
            <div className="flex flex-col items-center py-6 text-muted-foreground">
              <CheckCircle2 className="h-8 w-8 mb-2 text-green-500" />
              <p className="text-sm">No open alerts</p>
            </div>
          ) : (
            <div className="space-y-2">
              {recentAlerts.map(a => (
                <div key={a.id} className="flex items-center gap-3 p-2 rounded-lg bg-muted">
                  <div className={`w-2 h-2 rounded-full flex-shrink-0 ${a.severity === "Critical" ? "bg-red-500" : a.severity === "Warning" ? "bg-yellow-500" : "bg-blue-500"}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-foreground truncate">{a.message}</p>
                    <p className="text-xs text-muted-foreground">{a.alert_type}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-xs ${a.severity === "Critical" ? "bg-red-500/20 text-red-500" : "bg-yellow-500/20 text-yellow-600"}`}>{a.severity}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
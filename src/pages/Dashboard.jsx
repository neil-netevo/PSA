import { useState, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { AlertTriangle, CheckCircle2, Clock, Ticket, Monitor, Users, TrendingUp, Zap, Activity, PhoneCall, RefreshCw, Server, Wifi, WifiOff, BarChart2, Maximize2, Minimize2, Cpu, HardDrive, Thermometer, Shield, Database, Package, Bug, FileText, ShieldAlert } from "lucide-react";
import { formatDate } from "@/lib/utils";
import SecurityMetricsDashboard from "@/components/dashboard/SecurityMetricsDashboard";
import DailyTaskList from "@/components/dashboard/DailyTaskList";
import ActivityComparisonChart from "@/components/dashboard/ActivityComparisonChart";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, CartesianGrid } from "recharts";
import { Button } from "@/components/ui/button";

export default function Dashboard() {
  const navigate = useNavigate();
  const [tickets, setTickets] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [nodes, setNodes] = useState([]);
  const [clients, setClients] = useState([]);
  const [crmTasks, setCrmTasks] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [assets, setAssets] = useState([]);
  const [metricHistory, setMetricHistory] = useState([]);
  const [partsOrders, setPartsOrders] = useState([]);
  const [securityRecords, setSecurityRecords] = useState([]);
  const [mbClients, setMbClients] = useState([]);
  const [allInvoices, setAllInvoices] = useState([]);
  const [allAlerts, setAllAlerts] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isCompactView, setIsCompactView] = useState(() => localStorage.getItem('dashboardCompactView') === 'true');
  const [expandedSections, setExpandedSections] = useState(() => {
    const saved = localStorage.getItem('dashboardExpandedSections');
    return saved ? JSON.parse(saved) : { assetHealth: true, systemHealth: true };
  });

  useEffect(() => {
    const today = new Date().toISOString().split("T")[0];
    
    // Stagger API calls to avoid rate limiting
    const loadData = async () => {
      try {
        // First batch
        const [t, a, n, c, crm] = await Promise.all([
          base44.entities.Ticket.list("-created_date", 500),
          base44.entities.RMMAlert.list("-created_date", 500),
          base44.entities.RMMNode.list("-updated_date", 500),
          base44.entities.Client.list("company_name", 500),
          base44.entities.CRMTask.list("-due_date", 500),
        ]);
        
        // Longer delay before second batch to avoid rate limiting with AppLayout's fetches
        await new Promise(resolve => setTimeout(resolve, 800));
        
        // Second batch — split into two smaller batches
        const [inv, ast] = await Promise.all([
          base44.entities.Invoice.list("-due_date", 500),
          base44.entities.Asset.filter({ is_monitored: true }, "", 500),
        ]);

        await new Promise(resolve => setTimeout(resolve, 400));

        const [mh, po, contracts] = await Promise.all([
          base44.entities.DeviceMetricHistory.list("-recorded_at", 500),
          base44.entities.PartsOrder.list("-created_date", 200),
          base44.entities.Contract.list("-end_date", 200),
        ]);
        
        // Delay before third batch
        await new Promise(resolve => setTimeout(resolve, 400));
        
        // Third batch
        const [secRecs, mbRecs] = await Promise.all([
          base44.entities.AcronisClient.list("-created_date", 50),
          base44.entities.MalwarebytesClient.list("-last_synced", 200),
        ]);
        // Incident tickets loaded separately (staggered)
        await new Promise(resolve => setTimeout(resolve, 300));
        const incs = await base44.entities.Ticket.filter({ ticket_type: "Incident" }, "-created_date", 200).catch(() => []);
        const overdueInvoices = inv.filter(i =>
          i.status !== "Write-off" && i.status !== "Write-Off" &&
          (i.status === "Overdue" ||
          (i.due_date && i.due_date < today && !["Paid", "Cancelled"].includes(i.status) && (i.total || 0) > (i.amount_paid || 0)))
        );
        
        // Generate auto-triggered contract renewal tasks (match CRM page logic)
        const addWorkingDays = (date, days) => {
          const d = new Date(date);
          let added = 0;
          while (added < days) {
            d.setDate(d.getDate() + 1);
            const dow = d.getDay();
            if (dow !== 0 && dow !== 6) added++;
          }
          return d;
        };
        const isWithinWorkingDaysHelper = (dateStr, days = 5) => {
          if (!dateStr) return false;
          const target = new Date(dateStr);
          const d = new Date();
          d.setHours(0, 0, 0, 0);
          const limit = addWorkingDays(d, days);
          return target >= d && target <= limit;
        };
        const isOverdueHelper = (dateStr) => {
          if (!dateStr) return false;
          return new Date(dateStr) < new Date(new Date().setHours(0, 0, 0, 0));
        };
        const autoTriggered = contracts.filter(con => {
          if (!con.end_date || con.status === "Cancelled" || con.status === "Expired") return false;
          return isWithinWorkingDaysHelper(con.end_date, 5) || isOverdueHelper(con.end_date);
        }).map(con => ({
          _auto: true,
          id: `auto_${con.id}`,
          contract_id: con.id,
          client_id: con.client_id,
          title: `Contract Ending: ${con.title}`,
          task_type: "Contract Renewal",
          due_date: con.end_date,
          status: "Pending",
          priority: isOverdueHelper(con.end_date) ? "High" : "Medium",
        }));
        const allCrmTasks = [...autoTriggered.filter(a => !crm.some(t => t.related_entity_id === a.contract_id && t.task_type === "Contract Renewal")), ...crm];
        
        const openAlerts = a.filter(al => al.status === "Open");
        setTickets(t); setAlerts(openAlerts); setAllAlerts(a); setNodes(n); setClients(c); setCrmTasks(allCrmTasks); setInvoices(overdueInvoices); setAllInvoices(inv);
        setAssets(ast); setMetricHistory(mh); setPartsOrders(po); setSecurityRecords(secRecs || []); setMbClients(mbRecs || []); setIncidents(incs || []);
        setLoading(false);
      } catch (error) {
        console.error("Failed to load dashboard data:", error);
        setLoading(false);
      }
    };
    
    loadData();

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

  const today = new Date().toISOString().split("T")[0];

  const stats = useMemo(() => {
    const openTickets = tickets.filter(t => !["Resolved", "Closed"].includes(t.status)).length;
    const criticalAlerts = alerts.filter(a => a.severity === "Critical").length;
    const onlineNodes = nodes.filter(n => n.status === "Online").length;
    const offlineNodes = nodes.filter(n => n.status === "Offline").length;
    const warningNodes = nodes.filter(n => n.status === "Warning" || n.status === "Critical").length;
    const slaBreached = tickets.filter(t => t.sla_due_date && new Date(t.sla_due_date) < new Date() && !["Resolved", "Closed"].includes(t.status)).length;
    const urgentTickets = tickets.filter(t => t.priority === "Critical" && !["Resolved", "Closed"].includes(t.status)).slice(0, 5);

    const partsOnOrder = partsOrders.filter(p => !["received"].includes(p.status)).length;
    const totalPartsCost = partsOrders
      .filter(p => !["received"].includes(p.status))
      .reduce((sum, p) => sum + (p.total_cost || 0), 0);

    // Match CRM page logic: tasks that need action (not completed/cancelled AND within working days or overdue)
    const isOverdue = (dateStr) => dateStr && new Date(dateStr) < new Date(new Date().setHours(0, 0, 0, 0));
    const isWithinWorkingDays = (dateStr, days = 5) => {
      if (!dateStr) return false;
      const target = new Date(dateStr);
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      let added = 0, checkDate = new Date(d);
      while (added < days) {
        checkDate.setDate(checkDate.getDate() + 1);
        const dow = checkDate.getDay();
        if (dow !== 0 && dow !== 6) added++;
      }
      return target >= d && target <= checkDate;
    };
    
    const actionRequiredTasks = crmTasks.filter(t => t.status !== "Completed" && t.status !== "Cancelled" && (isWithinWorkingDays(t.due_date) || isOverdue(t.due_date)));
    const overdueTasks = crmTasks.filter(t => t.due_date && t.due_date < today && t.status !== "Completed" && t.status !== "Cancelled");
    const dueTodayTasks = crmTasks.filter(t => t.due_date === today && t.status !== "Completed" && t.status !== "Cancelled");
    const highPriTasks = crmTasks.filter(t => t.priority === "High" && t.status !== "Completed" && t.status !== "Cancelled");

    return {
      openTickets, criticalAlerts, onlineNodes, offlineNodes, warningNodes, slaBreached, urgentTickets,
      actionRequiredTasks, overdueTasks, dueTodayTasks, highPriTasks, partsOnOrder, totalPartsCost
    };
  }, [tickets, alerts, nodes, crmTasks, partsOrders, today]);

  const { openTickets, criticalAlerts, onlineNodes, offlineNodes, warningNodes, slaBreached, urgentTickets, actionRequiredTasks, overdueTasks, dueTodayTasks, highPriTasks, partsOnOrder, totalPartsCost } = stats;

  // Asset health metrics derived from latest metric history per device
  const assetHealthStats = useMemo(() => {
    const latestByDevice = {};
    metricHistory.forEach(m => {
      if (!latestByDevice[m.device_id] || m.recorded_at > latestByDevice[m.device_id].recorded_at) {
        latestByDevice[m.device_id] = m;
      }
    });
    const latest = Object.values(latestByDevice);
    const highCpu = latest.filter(m => (m.cpu_percent || 0) > 80);
    const highRam = latest.filter(m => (m.ram_percent || 0) > 85);
    const highTemp = latest.filter(m => (m.cpu_temp || 0) > 75);
    const diskCritical = latest.filter(m => (m.disk_usages || []).some(d => d.percent > 90));
    const avgCpu = latest.length ? Math.round(latest.reduce((s, m) => s + (m.cpu_percent || 0), 0) / latest.length) : 0;
    const avgRam = latest.length ? Math.round(latest.reduce((s, m) => s + (m.ram_percent || 0), 0) / latest.length) : 0;
    const avgTemp = latest.filter(m => m.cpu_temp).length
      ? Math.round(latest.filter(m => m.cpu_temp).reduce((s, m) => s + m.cpu_temp, 0) / latest.filter(m => m.cpu_temp).length)
      : null;

    // Build 24h trend from history (group by hour)
    const now = Date.now();
    const buckets = Array.from({ length: 12 }, (_, i) => {
      const hourAgo = now - (11 - i) * 2 * 60 * 60 * 1000;
      const label = new Date(hourAgo).getHours().toString().padStart(2, "0") + ":00";
      const inBucket = metricHistory.filter(m => {
        const t = new Date(m.recorded_at).getTime();
        return t >= hourAgo && t < hourAgo + 2 * 60 * 60 * 1000;
      });
      const avgC = inBucket.length ? Math.round(inBucket.reduce((s, m) => s + (m.cpu_percent || 0), 0) / inBucket.length) : null;
      const avgR = inBucket.length ? Math.round(inBucket.reduce((s, m) => s + (m.ram_percent || 0), 0) / inBucket.length) : null;
      return { label, cpu: avgC, ram: avgR };
    });

    const managedCount = assets.filter(a => a.is_monitored).length;
    const secureCount = assets.filter(a => a.managed_security).length;
    const backupCount = assets.filter(a => a.managed_backup).length;

    return { highCpu, highRam, highTemp, diskCritical, avgCpu, avgRam, avgTemp, trend: buckets, managedCount, secureCount, backupCount, deviceCount: latest.length };
  }, [metricHistory, assets]);

  const recentAlerts = useMemo(() => alerts.slice(0, 5), [alerts]);
  const recentCrmTasks = useMemo(() => crmTasks.slice(0, 5), [crmTasks]);

  const incidentStats = useMemo(() => {
    const openIncidents = incidents.filter(i => !["Closed", "Resolved"].includes(i.status));
    const nis2Reportable = incidents.filter(i => i.custom_fields?.nis2?.nis2_reportable);
    const isOverdue = (dueAt, sentAt) => dueAt && !sentAt && new Date(dueAt) < new Date();
    const overdueReports = nis2Reportable.filter(i => {
      const n = i.custom_fields?.nis2 || {};
      return isOverdue(n.early_warning_due_at, n.early_warning_sent_at) ||
        isOverdue(n.notification_due_at, n.notification_sent_at) ||
        isOverdue(n.final_report_due_at, n.final_report_sent_at);
    });
    const recentIncidents = incidents.slice(0, 5);
    return { openIncidents, nis2Reportable, overdueReports, recentIncidents };
  }, [incidents]);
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
          {/* formatDate imported for use in overdue invoices */}
        </div>
      </div>

      {/* AI Daily Task List */}
      <DailyTaskList
        tickets={tickets}
        alerts={alerts}
        nodes={nodes}
        clients={clients}
        crmTasks={crmTasks}
      />

      {/* KPI Cards with Quick Stats */}
      <div className="space-y-4">
        <div className={`grid gap-4 ${isCompactView ? 'grid-cols-2 lg:grid-cols-6' : 'grid-cols-2 lg:grid-cols-5'}`}>
          {[
            { label: "Open Tickets", value: openTickets, icon: Ticket, color: "blue", link: "/tickets", gradient: "from-blue-500/10 to-blue-500/5" },
            { label: "Critical Alerts", value: criticalAlerts, icon: AlertTriangle, color: "red", link: "/rmm", gradient: "from-red-500/10 to-red-500/5" },
            { label: "SLA Breached", value: slaBreached, icon: Clock, color: "orange", link: "/tickets", gradient: "from-orange-500/10 to-orange-500/5" },
            { label: "Nodes Online", value: `${onlineNodes}/${nodes.length}`, icon: Monitor, color: "green", link: "/rmm", gradient: "from-green-500/10 to-green-500/5" },
            { label: "Parts on Order", value: partsOnOrder, subtitle: `£${totalPartsCost.toFixed(2)}`, icon: Package, color: "purple", link: "/parts-orders", gradient: "from-purple-500/10 to-purple-500/5" },
          ].map(({ label, value, subtitle, icon: Icon, color, link, gradient }) => (
            <Link key={label} to={link}
              className={`bg-gradient-to-br ${gradient} border border-border rounded-xl ${isCompactView ? 'p-2' : 'p-4'} hover:border-${color}-500 transition-colors`}>
              <div className={`flex ${isCompactView ? 'flex-col items-center' : 'items-center justify-between'}`}>
                <div className={isCompactView ? 'text-center' : ''}>
                  <p className={`text-muted-foreground ${isCompactView ? 'text-xs' : 'text-xs'}`}>{label}</p>
                  <p className={`${isCompactView ? 'text-xl' : 'text-3xl'} font-bold mt-1 text-${color === "orange" ? "orange" : color === "purple" ? "purple" : color}-500`}>{value}</p>
                  {subtitle && <p className={`text-xs text-muted-foreground mt-0.5`}>{subtitle}</p>}
                </div>
                {!isCompactView && (
                  <div className={`w-10 h-10 rounded-lg bg-${color === "orange" ? "orange" : color === "purple" ? "purple" : color}-500/20 flex items-center justify-center`}>
                    <Icon className={`h-5 w-5 text-${color === "orange" ? "orange" : color === "purple" ? "purple" : color}-500`} />
                  </div>
                )}
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* NIS2 Incidents Overview */}
      <div className={`bg-card border rounded-xl p-4 ${incidentStats.overdueReports.length > 0 ? "border-red-500/50" : "border-border"}`}>
        <div className="flex items-center justify-between mb-4">
          <h2 className={`${isCompactView ? 'text-sm' : 'text-base'} font-semibold text-foreground flex items-center gap-2`}>
            <ShieldAlert className={isCompactView ? 'h-3 w-3' : 'h-4 w-4'} /> NIS2 Incidents
            {incidentStats.overdueReports.length > 0 && (
              <span className="flex items-center gap-1 px-2 py-0.5 bg-red-500/20 text-red-600 rounded-full text-xs font-bold animate-pulse">
                <Clock className="h-3 w-3" /> {incidentStats.overdueReports.length} Overdue
              </span>
            )}
          </h2>
          <Link to="/tickets?type=Incident" className="text-xs text-blue-500 hover:underline">Open Incidents →</Link>
        </div>
        <div className={`grid gap-3 mb-4 ${isCompactView ? 'grid-cols-3' : 'grid-cols-2 md:grid-cols-3'}`}>
          <Link to="/tickets?type=Incident" className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} bg-orange-500/10 border border-orange-500/20 hover:border-orange-500 transition-colors text-center`}>
            <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold text-orange-500`}>{incidentStats.openIncidents.length}</p>
            <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>Open Incidents</p>
          </Link>
          <Link to="/tickets?type=Incident" className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} bg-blue-500/10 border border-blue-500/20 hover:border-blue-500 transition-colors text-center`}>
            <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold text-blue-500`}>{incidentStats.nis2Reportable.length}</p>
            <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>NIS2 Reportable</p>
          </Link>
          <Link to="/tickets?type=Incident" className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} ${incidentStats.overdueReports.length > 0 ? 'bg-red-500/10 border border-red-500/20 hover:border-red-500' : 'bg-muted border-border'} transition-colors text-center`}>
            <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold ${incidentStats.overdueReports.length > 0 ? 'text-red-500' : 'text-muted-foreground'}`}>{incidentStats.overdueReports.length}</p>
            <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>Overdue Reports</p>
          </Link>
        </div>
        {incidentStats.recentIncidents.length > 0 ? (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground mb-2">Recent Incidents</p>
            {incidentStats.recentIncidents.map(inc => {
              const n = inc.custom_fields?.nis2 || {};
              const ewOverdue = n.early_warning_due_at && !n.early_warning_sent_at && new Date(n.early_warning_due_at) < new Date();
              const notOverdue = n.notification_due_at && !n.notification_sent_at && new Date(n.notification_due_at) < new Date();
              const frOverdue = n.final_report_due_at && !n.final_report_sent_at && new Date(n.final_report_due_at) < new Date();
              const hasOverdue = n.nis2_reportable && (ewOverdue || notOverdue || frOverdue);
              const sevColor = inc.priority === "Critical" ? "red" : inc.priority === "High" ? "orange" : inc.priority === "Normal" ? "yellow" : "green";
              return (
                <Link key={inc.id} to={`/tickets/${inc.id}`}
                  className={`flex items-center gap-3 p-2 rounded-lg bg-muted hover:bg-accent transition-colors border-l-4 ${hasOverdue ? "border-red-500" : `border-${sevColor}-500`}`}>
                  <div className={`w-2 h-2 rounded-full flex-shrink-0 ${hasOverdue ? "bg-red-500 animate-pulse" : `bg-${sevColor}-500`}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-foreground font-medium truncate">{inc.title}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {inc.priority} · {inc.status}{n.detected_at ? ` · ${new Date(n.detected_at).toLocaleDateString("en-GB")}` : ""}
                    </p>
                  </div>
                  {n.nis2_reportable && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-500/20 text-blue-600 flex-shrink-0">NIS2</span>
                  )}
                  {hasOverdue && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-red-500/20 text-red-600 flex-shrink-0">Overdue</span>
                  )}
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-2 py-2 text-green-600">
            <CheckCircle2 className="h-4 w-4" />
            <p className="text-xs font-medium">No recorded incidents</p>
          </div>
        )}
      </div>

      {/* Activity Trends — Period Comparison Charts */}
      <div>
        <h2 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
          <BarChart2 className="h-4 w-4" /> Activity Trends
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <ActivityComparisonChart records={tickets} title="Tickets Created" color="blue" icon={Ticket} />
          <ActivityComparisonChart records={allInvoices} title="Invoices Issued" color="green" icon={FileText} />
          <ActivityComparisonChart records={clients} title="New Clients" color="purple" icon={Users} />
          <ActivityComparisonChart records={crmTasks} title="CRM Tasks Created" color="orange" icon={PhoneCall} />
          <ActivityComparisonChart records={partsOrders} title="Parts Orders" color="teal" icon={Package} />
          <ActivityComparisonChart records={allAlerts} title="RMM Alerts Triggered" color="red" icon={AlertTriangle} />
        </div>
      </div>

      {/* Managed Assets Health & Performance */}
      <div className="bg-card border border-border rounded-xl p-4">
        <button onClick={() => toggleSection('assetHealth')} className="flex items-center justify-between w-full mb-4 hover:opacity-70 transition-opacity">
          <h2 className={`${isCompactView ? 'text-sm' : 'text-base'} font-semibold text-foreground flex items-center gap-2`}>
            <Monitor className={isCompactView ? 'h-3 w-3' : 'h-4 w-4'} /> Managed Assets — Health &amp; Performance
          </h2>
          <span className="text-muted-foreground">{expandedSections.assetHealth ? '▼' : '▶'}</span>
        </button>
        {expandedSections.assetHealth && (
          <div className="space-y-5">
            {/* Summary tiles */}
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { label: "Monitored", value: assetHealthStats.managedCount, icon: Monitor, color: "blue" },
                { label: "Secured", value: assetHealthStats.secureCount, icon: Shield, color: "green" },
                { label: "Backup", value: assetHealthStats.backupCount, icon: Database, color: "purple" },
                { label: "Avg CPU", value: assetHealthStats.deviceCount ? `${assetHealthStats.avgCpu}%` : "—", icon: Cpu, color: assetHealthStats.avgCpu > 80 ? "red" : assetHealthStats.avgCpu > 60 ? "orange" : "green" },
                { label: "Avg RAM", value: assetHealthStats.deviceCount ? `${assetHealthStats.avgRam}%` : "—", icon: Activity, color: assetHealthStats.avgRam > 85 ? "red" : assetHealthStats.avgRam > 70 ? "orange" : "green" },
                { label: "Avg Temp", value: assetHealthStats.avgTemp !== null ? `${assetHealthStats.avgTemp}°C` : "—", icon: Thermometer, color: assetHealthStats.avgTemp > 75 ? "red" : assetHealthStats.avgTemp > 60 ? "orange" : "green" },
                { label: "Disk Critical", value: assetHealthStats.diskCritical.length, icon: HardDrive, color: assetHealthStats.diskCritical.length > 0 ? "red" : "green" },
              ].map(({ label, value, icon: Icon, color }) => (
                <Link key={label} to="/assets"
                  className={`rounded-lg p-3 bg-${color}-500/10 border border-${color}-500/20 hover:border-${color}-500 transition-colors text-center`}>
                  <Icon className={`h-4 w-4 text-${color}-500 mx-auto mb-1`} />
                  <p className={`text-lg font-bold text-${color}-500`}>{value}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
                </Link>
              ))}
            </div>

            {/* Alert badges */}
            {(assetHealthStats.highCpu.length > 0 || assetHealthStats.highRam.length > 0 || assetHealthStats.highTemp.length > 0) && (
              <div className="flex flex-wrap gap-2">
                {assetHealthStats.highCpu.length > 0 && (
                  <span className="flex items-center gap-1.5 px-3 py-1 bg-red-500/10 border border-red-500/30 rounded-full text-xs text-red-600">
                    <Cpu className="h-3 w-3" /> {assetHealthStats.highCpu.length} device{assetHealthStats.highCpu.length > 1 ? "s" : ""} &gt;80% CPU
                  </span>
                )}
                {assetHealthStats.highRam.length > 0 && (
                  <span className="flex items-center gap-1.5 px-3 py-1 bg-orange-500/10 border border-orange-500/30 rounded-full text-xs text-orange-600">
                    <Activity className="h-3 w-3" /> {assetHealthStats.highRam.length} device{assetHealthStats.highRam.length > 1 ? "s" : ""} &gt;85% RAM
                  </span>
                )}
                {assetHealthStats.highTemp.length > 0 && (
                  <span className="flex items-center gap-1.5 px-3 py-1 bg-yellow-500/10 border border-yellow-500/30 rounded-full text-xs text-yellow-700">
                    <Thermometer className="h-3 w-3" /> {assetHealthStats.highTemp.length} device{assetHealthStats.highTemp.length > 1 ? "s" : ""} &gt;75°C
                  </span>
                )}
              </div>
            )}

            {/* Performance trend chart */}
            {assetHealthStats.deviceCount > 0 && assetHealthStats.trend.some(t => t.cpu !== null) ? (
              <div>
                <p className="text-xs text-muted-foreground mb-2">Avg CPU &amp; RAM — last 24h</p>
                <ResponsiveContainer width="100%" height={isCompactView ? 100 : 140}>
                  <LineChart data={assetHealthStats.trend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(214 32% 85%)" />
                    <XAxis dataKey="label" tick={{ fill: "hsl(215 16% 47%)", fontSize: 10 }} interval={2} />
                    <YAxis domain={[0, 100]} tick={{ fill: "hsl(215 16% 47%)", fontSize: 10 }} unit="%" />
                    <Tooltip contentStyle={{ background: "hsl(0 0% 100%)", border: "1px solid hsl(214 32% 85%)", borderRadius: 8, fontSize: 11 }} />
                    <Line type="monotone" dataKey="cpu" stroke="#3b82f6" strokeWidth={2} dot={false} name="CPU %" connectNulls />
                    <Line type="monotone" dataKey="ram" stroke="#a855f7" strokeWidth={2} dot={false} name="RAM %" connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex flex-col items-center py-4 text-muted-foreground">
                <Activity className="h-6 w-6 mb-1 text-muted-foreground/50" />
                <p className="text-xs">{assetHealthStats.managedCount === 0 ? "No monitored assets configured" : "No performance data recorded yet"}</p>
              </div>
            )}

            {/* System health bars */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-border">
              {[
                { label: "Online Nodes", val: onlineNodes, total: nodes.length, color: "green" },
                { label: "Open Alerts", val: alerts.length, total: Math.max(alerts.length, 10), color: "red" },
                { label: "Active Clients", val: clients.filter(c => c.status === "Active").length, total: clients.length, color: "blue" },
              ].map(({ label, val, total, color }) => (
                <div key={label}>
                  <div className="flex justify-between text-xs text-muted-foreground mb-1">
                    <span>{label}</span>
                    <span className="font-medium">{val}{total !== val ? `/${total}` : ""}</span>
                  </div>
                  <div className="h-2 bg-muted rounded-full">
                    <div className={`h-2 bg-${color}-500 rounded-full transition-all`} style={{ width: `${Math.min(100, total ? (val / total) * 100 : 0)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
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

      {/* Security & Backup Overview */}
      <SecurityMetricsDashboard isCompactView={isCompactView} records={securityRecords} />

      {/* Malwarebytes Threatdown — Active Threats */}
      {mbClients.length > 0 && (() => {
        const clientsWithThreats = mbClients.filter(mc => mc.active_threats > 0);
        const totalActiveThreats = mbClients.reduce((s, mc) => s + (mc.active_threats || 0), 0);
        const totalEndpoints = mbClients.reduce((s, mc) => s + (mc.endpoints_count || 0), 0);
        const totalBlocked30d = mbClients.reduce((s, mc) => s + (mc.threats_last_30_days || 0), 0);
        return (
          <div className={`bg-card border rounded-xl p-4 ${totalActiveThreats > 0 ? "border-red-500/50" : "border-border"}`}>
            <div className="flex items-center justify-between mb-4">
              <h2 className={`${isCompactView ? 'text-sm' : 'text-base'} font-semibold text-foreground flex items-center gap-2`}>
                <Bug className={isCompactView ? 'h-3 w-3' : 'h-4 w-4'} /> Malwarebytes Threatdown
                {totalActiveThreats > 0 && (
                  <span className="flex items-center gap-1 px-2 py-0.5 bg-red-500/20 text-red-600 rounded-full text-xs font-bold animate-pulse">
                    <AlertTriangle className="h-3 w-3" /> {totalActiveThreats} Active Threat{totalActiveThreats > 1 ? "s" : ""}
                  </span>
                )}
              </h2>
              <Link to="/rmm" className="text-xs text-blue-500 hover:underline">Open Threatdown →</Link>
            </div>
            <div className={`grid gap-3 mb-4 ${isCompactView ? 'grid-cols-4' : 'grid-cols-2 sm:grid-cols-4'}`}>
              <Link to="/rmm" className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} bg-blue-500/10 border border-blue-500/20 hover:border-blue-500 transition-colors text-center`}>
                <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold text-blue-500`}>{mbClients.length}</p>
                <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>Managed Clients</p>
              </Link>
              <Link to="/rmm" className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} bg-purple-500/10 border border-purple-500/20 hover:border-purple-500 transition-colors text-center`}>
                <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold text-purple-500`}>{totalEndpoints}</p>
                <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>Endpoints</p>
              </Link>
              <Link to="/rmm" className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} bg-green-500/10 border border-green-500/20 hover:border-green-500 transition-colors text-center`}>
                <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold text-green-500`}>{totalBlocked30d}</p>
                <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>Blocked (30d)</p>
              </Link>
              <Link to="/rmm" className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} ${totalActiveThreats > 0 ? 'bg-red-500/10 border border-red-500/20 hover:border-red-500' : 'bg-muted border-border'} transition-colors text-center`}>
                <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold ${totalActiveThreats > 0 ? 'text-red-500' : 'text-muted-foreground'}`}>{totalActiveThreats}</p>
                <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>Active Threats</p>
              </Link>
            </div>
            {clientsWithThreats.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-red-600 mb-2 flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" /> Threats Requiring Immediate Attention
                </p>
                {clientsWithThreats.map(mc => {
                  const client = clients.find(c => c.id === mc.client_id);
                  return (
                    <Link key={mc.id} to="/rmm"
                      className="flex items-center gap-3 p-2 rounded-lg bg-red-50 dark:bg-red-900/10 border-l-4 border-red-500 hover:bg-red-100 dark:hover:bg-red-900/20 transition-colors">
                      <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-foreground font-medium truncate">{client?.company_name || "Unknown Client"}</p>
                        <p className="text-[10px] text-muted-foreground">{mc.active_threats} active threat(s) · {mc.endpoints_count || 0} endpoints · {mc.security_provider}</p>
                      </div>
                      {mc.last_threat_date && (
                        <span className="text-[10px] text-red-600 flex-shrink-0">
                          {new Date(mc.last_threat_date).toLocaleDateString("en-GB")}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
            {clientsWithThreats.length === 0 && totalEndpoints > 0 && (
              <div className="flex items-center gap-2 py-2 text-green-600">
                <CheckCircle2 className="h-4 w-4" />
                <p className="text-xs font-medium">All Threatdown endpoints secure — no active threats</p>
              </div>
            )}
          </div>
        );
      })()}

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
            <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold text-red-500`}>{actionRequiredTasks.length}</p>
            <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>Action Required</p>
          </Link>
          <Link to="/crm" className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} bg-orange-500/10 border border-orange-500/20 hover:border-orange-500 transition-colors text-center`}>
            <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold text-orange-500`}>{dueTodayTasks.length}</p>
            <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>Due Today</p>
          </Link>
          <Link to="/crm" className={`rounded-lg ${isCompactView ? 'p-2' : 'p-3'} bg-purple-500/10 border border-purple-500/20 hover:border-purple-500 transition-colors text-center`}>
            <p className={`${isCompactView ? 'text-lg' : 'text-2xl'} font-bold text-purple-500`}>{highPriTasks.length}</p>
            <p className={`text-xs text-muted-foreground ${isCompactView ? 'mt-0.5' : 'mt-1'}`}>High Priority</p>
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
                  <span className="text-xs text-muted-foreground">{formatDate(t.due_date)}</span>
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
                      <p className="text-xs text-muted-foreground">#{inv.invoice_number} • Due {formatDate(inv.due_date)}</p>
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
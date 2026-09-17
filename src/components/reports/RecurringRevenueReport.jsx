import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { RefreshCw, TrendingUp, AlertCircle, Calendar, DollarSign } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line } from "recharts";
import { fetchAll, fetchAllFilter } from "@/lib/fetchAll";

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4"];
const tooltipStyle = { background: "hsl(0 0% 100%)", border: "1px solid hsl(214 32% 85%)", borderRadius: 8, color: "#333" };
const tickStyle = { fill: "hsl(215 16% 47%)", fontSize: 11 };

function MetricCard({ label, value, sub, color = "blue", icon: Icon }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className={`text-2xl font-bold mt-1 text-${color}-500`}>{value}</p>
          {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
        </div>
        {Icon && <div className={`w-9 h-9 rounded-lg bg-${color}-50 dark:bg-${color}-900/20 flex items-center justify-center`}><Icon className={`h-5 w-5 text-${color}-500`} /></div>}
      </div>
    </div>
  );
}

export default function RecurringRevenueReport({ contracts = [], clients = [] }) {
  const [recurringInvoices, setRecurringInvoices] = useState([]);
  const [recurringSchedules, setRecurringSchedules] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetchAllFilter("Invoice", { is_recurring: true }),
      fetchAllFilter("Invoice", { source_type: "Recurring" }),
      fetchAll("RecurringSchedule"),
    ]).then(([recInv, srcInv, schedules]) => {
      // Deduplicate
      const seen = new Set();
      const all = [...recInv, ...srcInv].filter(inv => {
        if (seen.has(inv.id)) return false;
        seen.add(inv.id);
        return true;
      });
      setRecurringInvoices(all);
      setRecurringSchedules(schedules.filter(s => s.is_active && s.reference_entity_type === "Invoice"));
      setLoading(false);
    });
  }, []);

  if (loading) return <div className="flex items-center justify-center py-12"><div className="animate-spin h-8 w-8 border-b-2 border-blue-500 rounded-full" /></div>;

  // ── Contract-based MRR ──
  const activeContracts = contracts.filter(c => c.status === "Active");
  const contractMRR = activeContracts.reduce((s, c) => {
    if (c.billing_period === "Monthly") return s + (c.value || 0);
    if (c.billing_period === "Quarterly") return s + (c.value || 0) / 3;
    if (c.billing_period === "Annually") return s + (c.value || 0) / 12;
    return s;
  }, 0);

  // ── Invoice-based MRR (from recurring invoices in last 30 days) ──
  const now = new Date();
  const thirtyDaysAgo = new Date(now); thirtyDaysAgo.setDate(now.getDate() - 30);
  const recentRecurring = recurringInvoices.filter(inv => {
    const d = new Date(inv.invoice_date || inv.created_date);
    return d >= thirtyDaysAgo && d <= now && ["Paid", "Sent", "Partial"].includes(inv.status);
  });
  const invoiceMRR = recentRecurring.reduce((s, inv) => s + (inv.total || 0), 0);

  // ── Schedule-based MRR (active recurring schedules) ──
  // Each active schedule linked to an invoice contributes to projected MRR
  const scheduleMRR = recurringSchedules.reduce((s, sched) => {
    // Find the template invoice
    const templateInv = recurringInvoices.find(inv => inv.id === sched.reference_entity_id);
    if (!templateInv) return s;
    const monthly = sched.frequency === "Monthly" ? (templateInv.total || 0)
      : sched.frequency === "Annually" ? (templateInv.total || 0) / 12
      : sched.frequency === "Quarterly" ? (templateInv.total || 0) / 3
      : sched.frequency === "Weekly" ? (templateInv.total || 0) * 4.33
      : 0;
    return s + monthly;
  }, 0);

  const totalMRR = contractMRR + Math.max(invoiceMRR, scheduleMRR);
  const totalARR = totalMRR * 12;

  // ── Upcoming Renewals (contracts expiring in next 90 days) ──
  const upcomingRenewals = contracts
    .filter(c => c.end_date && (c.status === "Active" || c.status === "Pending Renewal"))
    .map(c => {
      const daysLeft = Math.floor((new Date(c.end_date) - now) / (1000 * 60 * 60 * 24));
      const client = clients.find(cl => cl.id === c.client_id);
      return { ...c, daysLeft, clientName: client?.company_name || "Unknown" };
    })
    .filter(c => c.daysLeft >= 0 && c.daysLeft <= 90)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const renewalValueAt30 = upcomingRenewals.filter(c => c.daysLeft <= 30).reduce((s, c) => s + (c.value || 0), 0);
  const renewalValueAt90 = upcomingRenewals.reduce((s, c) => s + (c.value || 0), 0);

  // ── MRR by billing cycle breakdown ──
  const billingBreakdown = [
    { name: "Monthly Contracts", value: activeContracts.filter(c => c.billing_period === "Monthly").reduce((s, c) => s + (c.value || 0), 0) },
    { name: "Quarterly Contracts", value: activeContracts.filter(c => c.billing_period === "Quarterly").reduce((s, c) => s + (c.value || 0) / 3, 0) },
    { name: "Annual Contracts", value: activeContracts.filter(c => c.billing_period === "Annually").reduce((s, c) => s + (c.value || 0) / 12, 0) },
    { name: "Recurring Invoices", value: invoiceMRR },
  ].filter(d => d.value > 0);

  // ── MRR trend (last 6 months from recurring invoices) ──
  const mrrTrend = Array.from({ length: 6 }, (_, i) => {
    const mStart = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    const mEnd = new Date(now.getFullYear(), now.getMonth() - (5 - i) + 1, 0);
    const label = mStart.toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
    const invTotal = recurringInvoices
      .filter(inv => {
        const d = new Date(inv.invoice_date || inv.created_date);
        return d >= mStart && d <= mEnd && ["Paid", "Sent", "Partial"].includes(inv.status);
      })
      .reduce((s, inv) => s + (inv.total || 0), 0);
    // Add contract MRR as baseline (contracts are ongoing)
    return { month: label, invoices: invTotal, contracts: contractMRR, total: invTotal + contractMRR };
  });

  // ── Active schedule count by frequency ──
  const schedulesByFreq = ["Monthly", "Weekly", "Quarterly", "Annually"].map(f => ({
    name: f,
    count: recurringSchedules.filter(s => s.frequency === f).length,
  })).filter(d => d.count > 0);

  return (
    <div className="space-y-6">
      {/* Key Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Monthly Recurring Revenue" value={`£${totalMRR.toFixed(2)}`} sub="Contracts + recurring invoices" color="blue" icon={RefreshCw} />
        <MetricCard label="Annual Recurring Revenue" value={`£${totalARR.toFixed(2)}`} sub="MRR × 12" color="green" icon={TrendingUp} />
        <MetricCard label="Renewals due ≤30 days" value={`£${renewalValueAt30.toFixed(2)}`} sub={`${upcomingRenewals.filter(c => c.daysLeft <= 30).length} contract(s)`} color={renewalValueAt30 > 0 ? "red" : "green"} icon={AlertCircle} />
        <MetricCard label="Active Recurring Schedules" value={recurringSchedules.length} sub={`${recentRecurring.length} invoices in last 30 days`} color="purple" icon={Calendar} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* MRR Trend */}
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="text-sm font-semibold text-foreground mb-1">MRR Trend (6 Months)</h3>
          <p className="text-xs text-muted-foreground mb-4">Contract baseline + recurring invoice revenue</p>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={mrrTrend}>
              <XAxis dataKey="month" tick={tickStyle} />
              <YAxis tick={tickStyle} tickFormatter={v => `£${v}`} />
              <Tooltip contentStyle={tooltipStyle} formatter={v => [`£${Number(v).toFixed(2)}`, ""]} />
              <Bar dataKey="contracts" stackId="a" fill="#3b82f6" name="Contracts" />
              <Bar dataKey="invoices" stackId="a" fill="#10b981" radius={[4, 4, 0, 0]} name="Invoices" />
            </BarChart>
          </ResponsiveContainer>
          <div className="flex gap-4 mt-2">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="inline-block w-3 h-3 rounded-sm bg-blue-500" />Contracts</span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="inline-block w-3 h-3 rounded-sm bg-green-500" />Recurring Invoices</span>
          </div>
        </div>

        {/* Revenue Breakdown Pie */}
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="text-sm font-semibold text-foreground mb-1">MRR Breakdown by Source</h3>
          <p className="text-xs text-muted-foreground mb-4">Monthly contribution by billing type</p>
          {billingBreakdown.length === 0 ? (
            <p className="text-center text-muted-foreground py-12 text-sm">No recurring revenue data found</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={billingBreakdown} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85}
                  label={({ name, percent }) => `${name.split(" ")[0]} ${(percent * 100).toFixed(0)}%`}>
                  {billingBreakdown.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={v => [`£${Number(v).toFixed(2)}/mo`, ""]} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upcoming Renewals */}
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">Upcoming Renewals (90 days)</h3>
            <span className="text-xs text-muted-foreground">Total at risk: £{renewalValueAt90.toFixed(2)}</span>
          </div>
          {upcomingRenewals.length === 0 ? (
            <p className="text-center text-muted-foreground py-8 text-sm">No renewals due in next 90 days</p>
          ) : (
            <div className="divide-y divide-border max-h-72 overflow-y-auto">
              {upcomingRenewals.map(c => (
                <div key={c.id} className="flex items-center justify-between px-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-foreground">{c.title}</p>
                    <p className="text-xs text-muted-foreground">{c.clientName} · {c.billing_cycle}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-foreground">£{(c.value || 0).toFixed(2)}</p>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                      c.daysLeft <= 7 ? "bg-red-100 text-red-700" :
                      c.daysLeft <= 30 ? "bg-orange-100 text-orange-700" :
                      "bg-yellow-100 text-yellow-700"
                    }`}>{c.daysLeft}d left</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Active Recurring Schedules */}
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">Active Recurring Schedules</h3>
            <span className="text-xs text-muted-foreground">{recurringSchedules.length} active</span>
          </div>
          {recurringSchedules.length === 0 ? (
            <p className="text-center text-muted-foreground py-8 text-sm">No active recurring schedules</p>
          ) : (
            <div className="divide-y divide-border max-h-72 overflow-y-auto">
              {recurringSchedules.map(s => {
                const client = clients.find(c => c.id === s.client_id);
                const templateInv = recurringInvoices.find(inv => inv.id === s.reference_entity_id);
                return (
                  <div key={s.id} className="flex items-center justify-between px-4 py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">{s.name}</p>
                      <p className="text-xs text-muted-foreground">{client?.company_name || "—"} · {s.frequency}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-green-600">£{(templateInv?.total || 0).toFixed(2)}</p>
                      <p className="text-xs text-muted-foreground">Next: {s.next_run_date ? new Date(s.next_run_date).toLocaleDateString("en-GB") : "—"}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Schedules by frequency */}
      {schedulesByFreq.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="text-sm font-semibold text-foreground mb-4">Schedules by Frequency</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {["Monthly", "Weekly", "Quarterly", "Annually"].map(f => {
              const count = recurringSchedules.filter(s => s.frequency === f).length;
              return (
                <div key={f} className="bg-muted rounded-lg px-4 py-3 text-center">
                  <p className="text-xs text-muted-foreground">{f}</p>
                  <p className="text-2xl font-bold text-foreground mt-1">{count}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
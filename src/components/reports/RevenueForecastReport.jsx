import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { TrendingUp, RefreshCw, FileText, AlertCircle, Calendar } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, CartesianGrid, Legend } from "recharts";
import { fetchAllFilter } from "@/lib/fetchAll";

const tooltipStyle = { background: "hsl(0 0% 100%)", border: "1px solid hsl(214 32% 85%)", borderRadius: 8, color: "#333" };
const tickStyle = { fill: "hsl(215 16% 47%)", fontSize: 11 };

function fmt(n) { return `£${Number(n || 0).toFixed(2)}`; }

export default function RevenueForecastReport({ invoices = [], contracts = [], showVatInc = true }) {
  const invVal = (inv) => showVatInc ? (inv.total || 0) : (inv.subtotal || (inv.total || 0) - (inv.vat_amount || 0));
  const invBalance = (inv) => invVal(inv) - (inv.amount_paid || 0);
  const [schedules, setSchedules] = useState([]);
  const [recurringInvoices, setRecurringInvoices] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetchAllFilter("RecurringSchedule", { is_active: true }),
      fetchAllFilter("Invoice", { source_type: "Recurring" }),
    ]).then(([scheds, recInvs]) => {
      setSchedules(scheds.filter(s => s.reference_entity_type === "Invoice"));
      setRecurringInvoices(recInvs);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  if (loading) return <div className="flex items-center justify-center py-16"><div className="animate-spin h-8 w-8 border-b-2 border-primary rounded-full" /></div>;

  const now = new Date();

  // ── 1. Contract-based MRR ──
  const activeContracts = contracts.filter(c => c.status === "Active");
  const contractMRR = activeContracts.reduce((s, c) => {
    if (c.billing_period === "Monthly") return s + (c.value || 0);
    if (c.billing_period === "Quarterly") return s + (c.value || 0) / 3;
    if (c.billing_period === "Annually") return s + (c.value || 0) / 12;
    if (c.billing_period === "One-off") return s;
    return s;
  }, 0);

  // ── 2. Recurring schedule MRR ──
  const scheduleMRR = schedules.reduce((s, sched) => {
    // Use line_items snapshot if available, else find the template invoice
    let total = 0;
    if (sched.line_items && sched.line_items.length > 0) {
      total = sched.line_items.reduce((acc, item) => {
        const qty = item.qty || item.quantity || 1;
        const price = item.price || item.unit_price || 0;
        return acc + qty * price;
      }, 0);
    } else {
      const templateInv = recurringInvoices.find(inv => inv.id === sched.reference_entity_id);
      total = templateInv ? invVal(templateInv) : 0;
    }
    if (!total) return s;
    const monthly = sched.frequency === "Monthly" ? total / (sched.interval || 1)
      : sched.frequency === "Annually" ? total / 12
      : sched.frequency === "Quarterly" ? total / 3
      : sched.frequency === "Weekly" ? total * 4.33
      : 0;
    return s + monthly;
  }, 0);

  // ── 3. Historical average monthly revenue (last 3 months, non-recurring) ──
  const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, 1);
  const recentNonRecurring = invoices.filter(inv => {
    if (!["Paid", "Sent", "Partial"].includes(inv.status)) return false;
    const d = new Date(inv.invoice_date || inv.created_date);
    return d >= threeMonthsAgo && d <= now && inv.source_type !== "Recurring";
  });
  const nonRecurringMonthly = recentNonRecurring.reduce((s, i) => s + invVal(i), 0) / 3;

  // ── 4. Outstanding invoices (likely to be paid) ──
  const outstanding = invoices
    .filter(i => ["Sent", "Partial", "Overdue"].includes(i.status))
    .map(i => ({
      ...i,
      balance: invBalance(i),
      due: i.due_date ? new Date(i.due_date) : null,
    }))
    .filter(i => i.balance > 0);

  const outstandingNext30 = outstanding.filter(i => {
    if (!i.due) return false;
    const diff = Math.floor((i.due - now) / (1000 * 60 * 60 * 24));
    return diff >= 0 && diff <= 30;
  }).reduce((s, i) => s + i.balance, 0);

  const outstandingNext60 = outstanding.filter(i => {
    if (!i.due) return false;
    const diff = Math.floor((i.due - now) / (1000 * 60 * 60 * 24));
    return diff >= 0 && diff <= 60;
  }).reduce((s, i) => s + i.balance, 0);

  const outstandingNext90 = outstanding.filter(i => {
    if (!i.due) return false;
    const diff = Math.floor((i.due - now) / (1000 * 60 * 60 * 24));
    return diff >= 0 && diff <= 90;
  }).reduce((s, i) => s + i.balance, 0);

  // ── 5. Recurring scheduled invoices due in next 90 days ──
  const getScheduledRuns = (sched, days) => {
    const runs = [];
    if (!sched.next_run_date) return runs;
    const windowEnd = new Date(now); windowEnd.setDate(now.getDate() + days);
    let cur = new Date(sched.next_run_date);
    // Step size in days
    const stepDays = sched.frequency === "Daily" ? 1
      : sched.frequency === "Weekly" ? 7 * (sched.interval || 1)
      : sched.frequency === "Monthly" ? 30 * (sched.interval || 1)
      : sched.frequency === "Quarterly" ? 90
      : sched.frequency === "Annually" ? 365
      : 999999;
    while (cur >= now && cur <= windowEnd) {
      let total = 0;
      if (sched.line_items && sched.line_items.length > 0) {
        total = sched.line_items.reduce((acc, item) => acc + ((item.qty || 1) * (item.price || 0)), 0);
      } else {
        const tmpl = recurringInvoices.find(inv => inv.id === sched.reference_entity_id);
        total = tmpl ? invVal(tmpl) : 0;
      }
      runs.push({ date: new Date(cur), total, name: sched.name });
      cur = new Date(cur); cur.setDate(cur.getDate() + stepDays);
      if (stepDays > 100) break; // avoid infinite loop for annual
    }
    return runs;
  };

  const scheduledRuns90 = schedules.flatMap(s => getScheduledRuns(s, 90));
  const scheduledRevenue30 = scheduledRuns90.filter(r => Math.floor((r.date - now) / (1000 * 60 * 60 * 24)) <= 30).reduce((s, r) => s + r.total, 0);
  const scheduledRevenue60 = scheduledRuns90.filter(r => Math.floor((r.date - now) / (1000 * 60 * 60 * 24)) <= 60).reduce((s, r) => s + r.total, 0);
  const scheduledRevenue90 = scheduledRuns90.reduce((s, r) => s + r.total, 0);

  // ── 6. Build month-by-month forecast chart ──
  const monthlyForecast = Array.from({ length: 3 }, (_, i) => {
    const mStart = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const mEnd = new Date(now.getFullYear(), now.getMonth() + i + 1, 0);
    const label = mStart.toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
    const daysInMonth = mEnd.getDate();
    const monthFraction = i === 0 ? (daysInMonth - now.getDate()) / daysInMonth : 1;

    const contractRev = contractMRR * monthFraction;
    const schedRev = schedules.flatMap(s => getScheduledRuns(s, 90))
      .filter(r => r.date >= mStart && r.date <= mEnd)
      .reduce((s, r) => s + r.total, 0);
    const projected = nonRecurringMonthly * monthFraction;
    const invoiceDue = outstanding.filter(inv => inv.due && inv.due >= mStart && inv.due <= mEnd).reduce((s, i) => s + i.balance, 0);

    return {
      month: label,
      "Contracts (MRR)": Math.round(contractRev),
      "Scheduled Invoices": Math.round(schedRev),
      "Projected (Ad-hoc)": Math.round(projected),
      "Outstanding Due": Math.round(invoiceDue),
      total: Math.round(contractRev + schedRev + projected + invoiceDue),
    };
  });

  const forecast30 = contractMRR + scheduledRevenue30 + nonRecurringMonthly + outstandingNext30;
  const forecast60 = contractMRR * 2 + scheduledRevenue60 + nonRecurringMonthly * 2 + outstandingNext60;
  const forecast90 = contractMRR * 3 + scheduledRevenue90 + nonRecurringMonthly * 3 + outstandingNext90;

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { label: "30-Day Forecast", value: forecast30, icon: Calendar, color: "blue" },
          { label: "60-Day Forecast", value: forecast60, icon: TrendingUp, color: "green" },
          { label: "90-Day Forecast", value: forecast90, icon: TrendingUp, color: "purple" },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-card border border-border rounded-xl p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className={`text-2xl font-bold mt-1 text-${color}-500`}>{fmt(value)}</p>
              </div>
              <div className={`w-9 h-9 rounded-lg bg-${color}-50 dark:bg-${color}-900/20 flex items-center justify-center`}>
                <Icon className={`h-5 w-5 text-${color}-500`} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Forecast Chart */}
      <div className="bg-card border border-border rounded-xl p-4">
        <h3 className="text-sm font-semibold text-foreground mb-1">Monthly Forecast Breakdown</h3>
        <p className="text-xs text-muted-foreground mb-4">Stacked by revenue source</p>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={monthlyForecast}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(214 32% 92%)" />
            <XAxis dataKey="month" tick={tickStyle} />
            <YAxis tick={tickStyle} tickFormatter={v => `£${v}`} />
            <Tooltip contentStyle={tooltipStyle} formatter={v => [fmt(v), ""]} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="Contracts (MRR)" stackId="a" fill="#3b82f6" />
            <Bar dataKey="Scheduled Invoices" stackId="a" fill="#10b981" />
            <Bar dataKey="Projected (Ad-hoc)" stackId="a" fill="#f59e0b" />
            <Bar dataKey="Outstanding Due" stackId="a" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Revenue inputs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-card border border-border rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 mb-3">
            <FileText className="h-4 w-4 text-blue-500" />
            <h3 className="text-sm font-semibold text-foreground">Recurring Revenue</h3>
          </div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Contract MRR</span><span className="font-semibold text-blue-600">{fmt(contractMRR)}/mo</span></div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Schedule MRR</span><span className="font-semibold text-green-600">{fmt(scheduleMRR)}/mo</span></div>
          <div className="flex justify-between text-sm border-t border-border pt-2"><span className="text-muted-foreground font-medium">Combined MRR</span><span className="font-bold">{fmt(contractMRR + scheduleMRR)}/mo</span></div>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp className="h-4 w-4 text-amber-500" />
            <h3 className="text-sm font-semibold text-foreground">Historical Avg (3mo)</h3>
          </div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Ad-hoc monthly avg</span><span className="font-semibold">{fmt(nonRecurringMonthly)}</span></div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Based on</span><span className="font-semibold">{recentNonRecurring.length} invoices</span></div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Period</span><span className="font-semibold">Last 3 months</span></div>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 mb-3">
            <AlertCircle className="h-4 w-4 text-purple-500" />
            <h3 className="text-sm font-semibold text-foreground">Outstanding Invoices</h3>
          </div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Due ≤30 days</span><span className="font-semibold text-red-600">{fmt(outstandingNext30)}</span></div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Due ≤60 days</span><span className="font-semibold text-orange-600">{fmt(outstandingNext60)}</span></div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Due ≤90 days</span><span className="font-semibold text-yellow-600">{fmt(outstandingNext90)}</span></div>
        </div>
      </div>

      {/* Upcoming scheduled invoices */}
      {scheduledRuns90.length > 0 && (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-green-500" />
              Scheduled Invoice Runs (Next 90 Days)
            </h3>
            <span className="text-xs text-muted-foreground">{scheduledRuns90.length} run(s) · {fmt(scheduledRevenue90)} total</span>
          </div>
          <div className="divide-y divide-border max-h-64 overflow-y-auto">
            {scheduledRuns90.sort((a, b) => a.date - b.date).map((run, i) => {
              const daysAway = Math.floor((run.date - now) / (1000 * 60 * 60 * 24));
              return (
                <div key={i} className="flex items-center justify-between px-4 py-2.5">
                  <div>
                    <p className="text-sm font-medium text-foreground">{run.name}</p>
                    <p className="text-xs text-muted-foreground">{run.date.toLocaleDateString("en-GB")}</p>
                  </div>
                  <div className="text-right flex items-center gap-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${daysAway <= 7 ? "bg-red-100 text-red-700" : daysAway <= 30 ? "bg-orange-100 text-orange-700" : "bg-muted text-muted-foreground"}`}>{daysAway}d</span>
                    <span className="text-sm font-bold text-green-600">{fmt(run.total)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Disclaimer */}
      <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-900/50 rounded-lg p-3 flex gap-2">
        <AlertCircle className="h-4 w-4 text-yellow-600 flex-shrink-0 mt-0.5" />
        <p className="text-xs text-yellow-700 dark:text-yellow-500">
          Forecast is an estimate based on: active contract MRR ({fmt(contractMRR)}/mo), recurring invoice schedules ({schedules.length} active), historical ad-hoc revenue ({fmt(nonRecurringMonthly)}/mo avg), and outstanding invoices with due dates. Actual revenue may vary.
        </p>
      </div>
    </div>
  );
}
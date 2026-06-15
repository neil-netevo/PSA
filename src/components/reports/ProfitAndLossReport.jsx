import { useState, useMemo } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, Legend, CartesianGrid, ReferenceLine
} from "recharts";
import { TrendingUp, TrendingDown, DollarSign, Minus } from "lucide-react";

const COLORS = { revenue: "#10b981", cost: "#ef4444", profit: "#3b82f6", lastYear: "#94a3b8" };

const tooltipStyle = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, color: "#333" };
const tickStyle = { fill: "#64748b", fontSize: 11 };

const YEAR_PERIODS = [
  { label: "This Month", value: "month" },
  { label: "Last Month", value: "lastmonth" },
  { label: "This Quarter", value: "quarter" },
  { label: "This Year", value: "year" },
  { label: "Last Year", value: "lastyear" },
  { label: "Custom", value: "custom" },
];

function getPnLRange(period, customFrom, customTo) {
  const now = new Date();
  switch (period) {
    case "month":
      return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: now };
    case "lastmonth": {
      const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const e = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
      return { start: s, end: e };
    }
    case "quarter": {
      const q = Math.floor(now.getMonth() / 3);
      return { start: new Date(now.getFullYear(), q * 3, 1), end: now };
    }
    case "year":
      return { start: new Date(now.getFullYear(), 0, 1), end: now };
    case "lastyear":
      return { start: new Date(now.getFullYear() - 1, 0, 1), end: new Date(now.getFullYear() - 1, 11, 31, 23, 59, 59) };
    case "custom":
      if (customFrom && customTo) return { start: new Date(customFrom), end: new Date(customTo + "T23:59:59") };
      return { start: new Date(now.getFullYear(), 0, 1), end: now };
    default:
      return { start: new Date(now.getFullYear(), 0, 1), end: now };
  }
}

function inRange(dateStr, range) {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  return d >= range.start && d <= range.end;
}

// Build monthly P&L buckets
function buildMonthlyPnL(invoices, products, range, showVatInc) {
  const months = [];
  const cur = new Date(range.start.getFullYear(), range.start.getMonth(), 1);
  while (cur <= range.end) {
    const mEnd = new Date(cur.getFullYear(), cur.getMonth() + 1, 0, 23, 59, 59);
    const mRange = { start: new Date(cur), end: mEnd };

    // Revenue: payments received in this month
    let revenue = 0;
    invoices.forEach(inv => {
      const pmts = (inv.payments || []).filter(p => inRange(p.payment_date, mRange));
      if (pmts.length > 0) {
        revenue += pmts.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
      } else if (inRange(inv.invoice_date, mRange) && ["Paid", "Sent", "Partial", "Overdue"].includes(inv.status)) {
        revenue += showVatInc ? (inv.total || 0) : (inv.subtotal || ((inv.total || 0) - (inv.vat_amount || 0)));
      }
    });

    // COGS: cost price of products on invoices in this month
    let cost = 0;
    invoices.filter(inv => inRange(inv.invoice_date, mRange)).forEach(inv => {
      (inv.items || []).forEach(item => {
        const prod = products.find(p => p.id === item.product_id);
        if (prod?.cost_price) {
          cost += prod.cost_price * (item.qty || item.quantity || 1);
        }
      });
    });

    const profit = revenue - cost;
    const label = cur.toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
    months.push({ month: label, revenue, cost, profit });
    cur.setMonth(cur.getMonth() + 1);
  }
  return months;
}

// Build yearly summary for each month label across two years
function buildYearlyComparison(invoices, products, yearA, yearB, showVatInc) {
  const result = [];
  for (let m = 0; m < 12; m++) {
    const label = new Date(yearA, m, 1).toLocaleDateString("en-GB", { month: "short" });
    const calc = (year) => {
      const range = { start: new Date(year, m, 1), end: new Date(year, m + 1, 0, 23, 59, 59) };
      let revenue = 0, cost = 0;
      invoices.forEach(inv => {
        const pmts = (inv.payments || []).filter(p => inRange(p.payment_date, range));
        if (pmts.length > 0) {
          revenue += pmts.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
        } else if (inRange(inv.invoice_date, range) && ["Paid", "Sent", "Partial", "Overdue"].includes(inv.status)) {
          revenue += showVatInc ? (inv.total || 0) : (inv.subtotal || ((inv.total || 0) - (inv.vat_amount || 0)));
        }
        if (inRange(inv.invoice_date, range)) {
          (inv.items || []).forEach(item => {
            const prod = products.find(p => p.id === item.product_id);
            if (prod?.cost_price) cost += prod.cost_price * (item.qty || item.quantity || 1);
          });
        }
      });
      return { revenue, cost, profit: revenue - cost };
    };
    const a = calc(yearA);
    const b = calc(yearB);
    result.push({
      month: label,
      [`rev_${yearA}`]: a.revenue,
      [`cost_${yearA}`]: a.cost,
      [`profit_${yearA}`]: a.profit,
      [`rev_${yearB}`]: b.revenue,
      [`cost_${yearB}`]: b.cost,
      [`profit_${yearB}`]: b.profit,
    });
  }
  return result;
}

export default function ProfitAndLossReport({ invoices, products, showVatInc }) {
  const [viewMode, setViewMode] = useState("period"); // "period" | "yearly"
  const [period, setPeriod] = useState("year");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [chartType, setChartType] = useState("bar"); // "bar" | "line"

  const now = new Date();
  const thisYear = now.getFullYear();
  const lastYear = thisYear - 1;

  const range = useMemo(() => getPnLRange(period, customFrom, customTo), [period, customFrom, customTo]);
  const prevYearRange = useMemo(() => {
    const s = new Date(range.start); s.setFullYear(s.getFullYear() - 1);
    const e = new Date(range.end); e.setFullYear(e.getFullYear() - 1);
    return { start: s, end: e };
  }, [range]);

  // Period totals
  const periodData = useMemo(() => {
    let revenue = 0, cost = 0;
    invoices.forEach(inv => {
      const pmts = (inv.payments || []).filter(p => inRange(p.payment_date, range));
      if (pmts.length > 0) {
        revenue += pmts.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
      } else if (inRange(inv.invoice_date, range) && ["Paid", "Sent", "Partial", "Overdue"].includes(inv.status)) {
        revenue += showVatInc ? (inv.total || 0) : (inv.subtotal || ((inv.total || 0) - (inv.vat_amount || 0)));
      }
      if (inRange(inv.invoice_date, range)) {
        (inv.items || []).forEach(item => {
          const prod = products.find(p => p.id === item.product_id);
          if (prod?.cost_price) cost += prod.cost_price * (item.qty || item.quantity || 1);
        });
      }
    });
    return { revenue, cost, profit: revenue - cost, margin: revenue > 0 ? ((revenue - cost) / revenue * 100) : 0 };
  }, [invoices, products, range, showVatInc]);

  // Previous year totals for comparison
  const prevData = useMemo(() => {
    let revenue = 0, cost = 0;
    invoices.forEach(inv => {
      const pmts = (inv.payments || []).filter(p => inRange(p.payment_date, prevYearRange));
      if (pmts.length > 0) {
        revenue += pmts.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
      } else if (inRange(inv.invoice_date, prevYearRange) && ["Paid", "Sent", "Partial", "Overdue"].includes(inv.status)) {
        revenue += showVatInc ? (inv.total || 0) : (inv.subtotal || ((inv.total || 0) - (inv.vat_amount || 0)));
      }
      if (inRange(inv.invoice_date, prevYearRange)) {
        (inv.items || []).forEach(item => {
          const prod = products.find(p => p.id === item.product_id);
          if (prod?.cost_price) cost += prod.cost_price * (item.qty || item.quantity || 1);
        });
      }
    });
    return { revenue, cost, profit: revenue - cost, margin: revenue > 0 ? ((revenue - cost) / revenue * 100) : 0 };
  }, [invoices, products, prevYearRange, showVatInc]);

  const monthlyData = useMemo(() => buildMonthlyPnL(invoices, products, range, showVatInc), [invoices, products, range, showVatInc]);
  const yearlyData = useMemo(() => buildYearlyComparison(invoices, products, thisYear, lastYear, showVatInc), [invoices, products, thisYear, lastYear, showVatInc]);

  const revenueChange = prevData.revenue > 0 ? ((periodData.revenue - prevData.revenue) / prevData.revenue * 100) : null;
  const profitChange = prevData.profit !== 0 ? ((periodData.profit - prevData.profit) / Math.abs(prevData.profit) * 100) : null;

  const ChartComponent = chartType === "line" ? LineChart : BarChart;

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="bg-card border border-border rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-3 justify-between">
          <div className="flex gap-1">
            <button onClick={() => setViewMode("period")} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${viewMode === "period" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"}`}>Period View</button>
            <button onClick={() => setViewMode("yearly")} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${viewMode === "yearly" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"}`}>Year Comparison ({lastYear} vs {thisYear})</button>
          </div>
          {viewMode === "period" && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-1 flex-wrap">
                {YEAR_PERIODS.map(p => (
                  <button key={p.value} onClick={() => setPeriod(p.value)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${period === p.value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"}`}>
                    {p.label}
                  </button>
                ))}
              </div>
              {period === "custom" && (
                <div className="flex items-center gap-2">
                  <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className="rounded-md border border-input bg-background text-xs px-2 py-1 h-8 text-foreground" />
                  <span className="text-xs text-muted-foreground">to</span>
                  <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className="rounded-md border border-input bg-background text-xs px-2 py-1 h-8 text-foreground" />
                </div>
              )}
            </div>
          )}
          <div className="flex gap-1">
            <button onClick={() => setChartType("bar")} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${chartType === "bar" ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>Bar</button>
            <button onClick={() => setChartType("line")} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${chartType === "line" ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>Line</button>
          </div>
        </div>
      </div>

      {viewMode === "period" && (
        <>
          {/* Summary KPI cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Revenue (Income)" value={periodData.revenue} prev={prevData.revenue} color="green" change={revenueChange} />
            <KpiCard label="COGS (Product Costs)" value={periodData.cost} prev={prevData.cost} color="red" negate />
            <KpiCard label="Gross Profit" value={periodData.profit} prev={prevData.profit} color={periodData.profit >= 0 ? "blue" : "red"} change={profitChange} />
            <KpiCard label="Gross Margin" value={`${periodData.margin.toFixed(1)}%`} prev={`${prevData.margin.toFixed(1)}%`} color={periodData.margin >= 30 ? "green" : periodData.margin >= 10 ? "yellow" : "red"} isPercent />
          </div>

          {/* P&L Statement */}
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-border">
              <h3 className="text-sm font-semibold text-foreground">Profit & Loss Statement</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {range.start.toLocaleDateString("en-GB")} – {range.end.toLocaleDateString("en-GB")} · {showVatInc ? "Inc. VAT" : "Ex. VAT"}
              </p>
            </div>
            <div className="divide-y divide-border">
              <PnLRow label="Income (Payments Received)" value={periodData.revenue} bold />
              <PnLRow label="  Cost of Goods (Product Cost Prices)" value={-periodData.cost} indent />
              <PnLRow label="Gross Profit" value={periodData.profit} bold highlight={periodData.profit >= 0 ? "green" : "red"} />
              <PnLRow label="Gross Margin %" value={`${periodData.margin.toFixed(1)}%`} isText />
            </div>
          </div>

          {/* Monthly breakdown chart */}
          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="text-sm font-semibold text-foreground mb-4">Monthly Breakdown</h3>
            {monthlyData.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No data for this period</p>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                {chartType === "line" ? (
                  <LineChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" tick={tickStyle} />
                    <YAxis tick={tickStyle} tickFormatter={v => `£${v >= 1000 ? (v/1000).toFixed(0)+"k" : v}`} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [`£${Number(v).toFixed(2)}`, n]} />
                    <Legend />
                    <ReferenceLine y={0} stroke="#94a3b8" />
                    <Line type="monotone" dataKey="revenue" stroke={COLORS.revenue} strokeWidth={2} dot={false} name="Revenue" />
                    <Line type="monotone" dataKey="cost" stroke={COLORS.cost} strokeWidth={2} dot={false} name="COGS" />
                    <Line type="monotone" dataKey="profit" stroke={COLORS.profit} strokeWidth={2} dot={false} name="Profit" strokeDasharray="5 3" />
                  </LineChart>
                ) : (
                  <BarChart data={monthlyData}>
                    <XAxis dataKey="month" tick={tickStyle} />
                    <YAxis tick={tickStyle} tickFormatter={v => `£${v >= 1000 ? (v/1000).toFixed(0)+"k" : v}`} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [`£${Number(v).toFixed(2)}`, n]} />
                    <Legend />
                    <ReferenceLine y={0} stroke="#94a3b8" />
                    <Bar dataKey="revenue" fill={COLORS.revenue} radius={[3,3,0,0]} name="Revenue" />
                    <Bar dataKey="cost" fill={COLORS.cost} radius={[3,3,0,0]} name="COGS" />
                    <Bar dataKey="profit" fill={COLORS.profit} radius={[3,3,0,0]} name="Profit" />
                  </BarChart>
                )}
              </ResponsiveContainer>
            )}
          </div>

          {/* Monthly detail table */}
          {monthlyData.length > 0 && (
            <div className="bg-card border border-border rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-border">
                <h3 className="text-sm font-semibold text-foreground">Monthly Detail</h3>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                    <th className="px-4 py-2 text-left">Month</th>
                    <th className="px-4 py-2 text-right text-green-600">Revenue</th>
                    <th className="px-4 py-2 text-right text-red-500">COGS</th>
                    <th className="px-4 py-2 text-right text-blue-600">Gross Profit</th>
                    <th className="px-4 py-2 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyData.map((row, i) => {
                    const margin = row.revenue > 0 ? (row.profit / row.revenue * 100) : 0;
                    return (
                      <tr key={i} className="border-b border-border hover:bg-muted/40">
                        <td className="px-4 py-2.5 font-medium">{row.month}</td>
                        <td className="px-4 py-2.5 text-right text-green-600 font-semibold">£{row.revenue.toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-right text-red-500">£{row.cost.toFixed(2)}</td>
                        <td className={`px-4 py-2.5 text-right font-semibold ${row.profit >= 0 ? "text-blue-600" : "text-red-600"}`}>£{row.profit.toFixed(2)}</td>
                        <td className={`px-4 py-2.5 text-right text-xs ${margin >= 30 ? "text-green-600" : margin >= 10 ? "text-amber-600" : "text-red-500"}`}>{margin.toFixed(1)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-muted/50 border-t-2 border-border font-bold text-sm">
                    <td className="px-4 py-2.5">Total</td>
                    <td className="px-4 py-2.5 text-right text-green-600">£{monthlyData.reduce((s,r) => s+r.revenue, 0).toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right text-red-500">£{monthlyData.reduce((s,r) => s+r.cost, 0).toFixed(2)}</td>
                    <td className={`px-4 py-2.5 text-right ${periodData.profit >= 0 ? "text-blue-600" : "text-red-600"}`}>£{periodData.profit.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right text-xs">{periodData.margin.toFixed(1)}%</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </>
      )}

      {viewMode === "yearly" && (
        <>
          {/* Year summary cards */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            {[thisYear, lastYear].map(yr => {
              const totals = yearlyData.reduce((acc, m) => {
                acc.revenue += m[`rev_${yr}`] || 0;
                acc.cost += m[`cost_${yr}`] || 0;
                acc.profit += m[`profit_${yr}`] || 0;
                return acc;
              }, { revenue: 0, cost: 0, profit: 0 });
              const margin = totals.revenue > 0 ? (totals.profit / totals.revenue * 100) : 0;
              return (
                <div key={yr} className="bg-card border border-border rounded-xl p-4 col-span-1">
                  <p className="text-xs font-semibold text-muted-foreground mb-3 uppercase tracking-wide">{yr}</p>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-sm"><span className="text-muted-foreground">Revenue</span><span className="font-semibold text-green-600">£{totals.revenue.toFixed(2)}</span></div>
                    <div className="flex justify-between text-sm"><span className="text-muted-foreground">COGS</span><span className="font-semibold text-red-500">-£{totals.cost.toFixed(2)}</span></div>
                    <div className="flex justify-between text-sm border-t border-border pt-1.5"><span className="text-muted-foreground font-medium">Gross Profit</span><span className={`font-bold ${totals.profit >= 0 ? "text-blue-600" : "text-red-600"}`}>£{totals.profit.toFixed(2)}</span></div>
                    <div className="flex justify-between text-sm"><span className="text-muted-foreground">Margin</span><span className="font-medium">{margin.toFixed(1)}%</span></div>
                  </div>
                </div>
              );
            })}
            {/* YoY change */}
            {(() => {
              const cy = yearlyData.reduce((a,m) => ({ r: a.r + (m[`rev_${thisYear}`]||0), c: a.c + (m[`cost_${thisYear}`]||0) }), {r:0,c:0});
              const ly = yearlyData.reduce((a,m) => ({ r: a.r + (m[`rev_${lastYear}`]||0), c: a.c + (m[`cost_${lastYear}`]||0) }), {r:0,c:0});
              const revChange = ly.r > 0 ? ((cy.r - ly.r) / ly.r * 100) : 0;
              const profitChange2 = (cy.r - cy.c) - (ly.r - ly.c);
              return (
                <div className="bg-card border border-border rounded-xl p-4">
                  <p className="text-xs font-semibold text-muted-foreground mb-3 uppercase tracking-wide">Year on Year Change</p>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Revenue Change</span>
                      <span className={`font-bold ${revChange >= 0 ? "text-green-600" : "text-red-500"}`}>{revChange >= 0 ? "+" : ""}{revChange.toFixed(1)}%</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Profit Change</span>
                      <span className={`font-bold ${profitChange2 >= 0 ? "text-green-600" : "text-red-500"}`}>{profitChange2 >= 0 ? "+£" : "-£"}{Math.abs(profitChange2).toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Year comparison chart */}
          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="text-sm font-semibold text-foreground mb-1">Revenue & Profit — {lastYear} vs {thisYear}</h3>
            <p className="text-xs text-muted-foreground mb-4">Month by month comparison</p>
            <ResponsiveContainer width="100%" height={300}>
              {chartType === "line" ? (
                <LineChart data={yearlyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={tickStyle} />
                  <YAxis tick={tickStyle} tickFormatter={v => `£${v >= 1000 ? (v/1000).toFixed(0)+"k" : v}`} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [`£${Number(v).toFixed(2)}`, n]} />
                  <Legend />
                  <ReferenceLine y={0} stroke="#94a3b8" />
                  <Line type="monotone" dataKey={`rev_${thisYear}`} stroke={COLORS.revenue} strokeWidth={2} dot={false} name={`Revenue ${thisYear}`} />
                  <Line type="monotone" dataKey={`rev_${lastYear}`} stroke={COLORS.revenue} strokeWidth={2} strokeDasharray="5 3" dot={false} name={`Revenue ${lastYear}`} opacity={0.6} />
                  <Line type="monotone" dataKey={`profit_${thisYear}`} stroke={COLORS.profit} strokeWidth={2} dot={false} name={`Profit ${thisYear}`} />
                  <Line type="monotone" dataKey={`profit_${lastYear}`} stroke={COLORS.profit} strokeWidth={2} strokeDasharray="5 3" dot={false} name={`Profit ${lastYear}`} opacity={0.6} />
                </LineChart>
              ) : (
                <BarChart data={yearlyData}>
                  <XAxis dataKey="month" tick={tickStyle} />
                  <YAxis tick={tickStyle} tickFormatter={v => `£${v >= 1000 ? (v/1000).toFixed(0)+"k" : v}`} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [`£${Number(v).toFixed(2)}`, n]} />
                  <Legend />
                  <ReferenceLine y={0} stroke="#94a3b8" />
                  <Bar dataKey={`rev_${thisYear}`} fill={COLORS.revenue} radius={[3,3,0,0]} name={`Revenue ${thisYear}`} />
                  <Bar dataKey={`rev_${lastYear}`} fill={COLORS.revenue} radius={[3,3,0,0]} name={`Revenue ${lastYear}`} opacity={0.5} />
                  <Bar dataKey={`profit_${thisYear}`} fill={COLORS.profit} radius={[3,3,0,0]} name={`Profit ${thisYear}`} />
                  <Bar dataKey={`profit_${lastYear}`} fill={COLORS.profit} radius={[3,3,0,0]} name={`Profit ${lastYear}`} opacity={0.5} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>

          {/* Yearly monthly table */}
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-border">
              <h3 className="text-sm font-semibold text-foreground">Month by Month Detail</h3>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-muted border-b border-border text-muted-foreground">
                  <th className="px-3 py-2 text-left">Month</th>
                  <th className="px-3 py-2 text-right text-green-600">{thisYear} Revenue</th>
                  <th className="px-3 py-2 text-right text-red-500">{thisYear} COGS</th>
                  <th className="px-3 py-2 text-right text-blue-600">{thisYear} Profit</th>
                  <th className="px-3 py-2 text-right text-green-600 opacity-60">{lastYear} Revenue</th>
                  <th className="px-3 py-2 text-right text-red-500 opacity-60">{lastYear} COGS</th>
                  <th className="px-3 py-2 text-right text-blue-600 opacity-60">{lastYear} Profit</th>
                  <th className="px-3 py-2 text-right">Change</th>
                </tr>
              </thead>
              <tbody>
                {yearlyData.map((row, i) => {
                  const profitDiff = (row[`profit_${thisYear}`] || 0) - (row[`profit_${lastYear}`] || 0);
                  return (
                    <tr key={i} className="border-b border-border hover:bg-muted/40">
                      <td className="px-3 py-2 font-medium">{row.month}</td>
                      <td className="px-3 py-2 text-right text-green-600">£{(row[`rev_${thisYear}`]||0).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right text-red-500">£{(row[`cost_${thisYear}`]||0).toFixed(2)}</td>
                      <td className={`px-3 py-2 text-right font-semibold ${(row[`profit_${thisYear}`]||0) >= 0 ? "text-blue-600" : "text-red-600"}`}>£{(row[`profit_${thisYear}`]||0).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right text-green-600/60">£{(row[`rev_${lastYear}`]||0).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right text-red-500/60">£{(row[`cost_${lastYear}`]||0).toFixed(2)}</td>
                      <td className={`px-3 py-2 text-right ${(row[`profit_${lastYear}`]||0) >= 0 ? "text-blue-600/60" : "text-red-600/60"}`}>£{(row[`profit_${lastYear}`]||0).toFixed(2)}</td>
                      <td className={`px-3 py-2 text-right font-semibold ${profitDiff >= 0 ? "text-green-600" : "text-red-500"}`}>{profitDiff >= 0 ? "+£" : "-£"}{Math.abs(profitDiff).toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function KpiCard({ label, value, prev, color, change, negate, isPercent }) {
  const display = typeof value === "number" ? `${negate ? "-" : ""}£${Math.abs(value).toFixed(2)}` : value;
  const prevDisplay = typeof prev === "number" ? `${negate ? "-" : ""}£${Math.abs(prev).toFixed(2)}` : prev;
  const colorMap = { green: "text-green-600", red: "text-red-500", blue: "text-blue-600", yellow: "text-amber-500" };

  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <p className="text-xs text-muted-foreground mb-1">{label}</p>
      <p className={`text-xl font-bold ${colorMap[color] || "text-foreground"}`}>{display}</p>
      {prevDisplay && <p className="text-xs text-muted-foreground mt-1">Prev: {prevDisplay}</p>}
      {change !== null && change !== undefined && (
        <p className={`text-xs font-medium mt-0.5 ${change >= 0 ? "text-green-600" : "text-red-500"}`}>
          {change >= 0 ? "↑" : "↓"} {Math.abs(change).toFixed(1)}% vs prior period
        </p>
      )}
    </div>
  );
}

function PnLRow({ label, value, bold, highlight, indent, isText }) {
  const display = isText ? value : `£${typeof value === "number" ? value.toFixed(2) : "0.00"}`;
  const colorClass = highlight === "green" ? "text-green-600" : highlight === "red" ? "text-red-600" : typeof value === "number" && value < 0 ? "text-red-500" : "text-foreground";
  return (
    <div className={`flex justify-between px-4 py-2.5 ${bold ? "bg-muted/30" : ""}`}>
      <span className={`text-sm ${bold ? "font-semibold" : "text-muted-foreground"} ${indent ? "pl-4" : ""}`}>{label}</span>
      <span className={`text-sm font-${bold ? "bold" : "medium"} ${colorClass}`}>{display}</span>
    </div>
  );
}
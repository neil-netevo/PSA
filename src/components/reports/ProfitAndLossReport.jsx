import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, Legend, CartesianGrid, ReferenceLine
} from "recharts";
import { TrendingUp, TrendingDown, ChevronDown, ChevronRight } from "lucide-react";
import { resolveUnitCost } from "@/lib/supplierCost";

const COLORS = { revenue: "#10b981", cost: "#ef4444", profit: "#3b82f6", lastYear: "#94a3b8" };
const tooltipStyle = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, color: "#333" };
const tickStyle = { fill: "#64748b", fontSize: 11 };

const PERIODS = [
  { label: "This Month", value: "month" },
  { label: "Last Month", value: "lastmonth" },
  { label: "This Quarter", value: "quarter" },
  { label: "This Year", value: "year" },
  { label: "Last Year", value: "lastyear" },
  { label: "Custom", value: "custom" },
];

const VIEWS = [
  { label: "Summary", value: "summary" },
  { label: "Sales Breakdown", value: "breakdown" },
  { label: "Year Comparison", value: "yearly" },
];

const SALE_TYPES = ["All", "Invoice", "Service", "Hardware", "Software", "Other"];

function getPnLRange(period, customFrom, customTo) {
  const now = new Date();
  switch (period) {
    case "month": return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: now };
    case "lastmonth": return { start: new Date(now.getFullYear(), now.getMonth() - 1, 1), end: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59) };
    case "quarter": { const q = Math.floor(now.getMonth() / 3); return { start: new Date(now.getFullYear(), q * 3, 1), end: now }; }
    case "year": return { start: new Date(now.getFullYear(), 0, 1), end: now };
    case "lastyear": return { start: new Date(now.getFullYear() - 1, 0, 1), end: new Date(now.getFullYear() - 1, 11, 31, 23, 59, 59) };
    case "custom": return customFrom && customTo ? { start: new Date(customFrom), end: new Date(customTo + "T23:59:59") } : { start: new Date(now.getFullYear(), 0, 1), end: now };
    default: return { start: new Date(now.getFullYear(), 0, 1), end: now };
  }
}

function inRange(dateStr, range) {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  return d >= range.start && d <= range.end;
}

function getInvRevenue(inv, showVatInc) {
  return showVatInc ? (inv.total || 0) : (inv.subtotal || ((inv.total || 0) - (inv.vat_amount || 0)));
}

function getInvCogs(inv, products) {
  let cost = 0;
  (inv.items || []).forEach(item => {
    const qty = item.qty || item.quantity || 1;
    // Use the actual supplier charge: line-item cost snapshot, else preferred supplier cost, else product cost
    const unitCost = resolveUnitCost(item, products.find(p => p.id === item.product_id));
    cost += unitCost * qty;
  });
  return cost;
}

function buildMonthlyPnL(invoices, products, partsOrders, expenses, range, showVatInc) {
  const months = [];
  const cur = new Date(range.start.getFullYear(), range.start.getMonth(), 1);
  while (cur <= range.end) {
    const mEnd = new Date(cur.getFullYear(), cur.getMonth() + 1, 0, 23, 59, 59);
    const mRange = { start: new Date(cur), end: mEnd };
    let revenue = 0, materials = 0;
    invoices.forEach(inv => {
      const pmts = (inv.payments || []).filter(p => inRange(p.payment_date, mRange));
      if (pmts.length > 0) revenue += pmts.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
      else if (inRange(inv.invoice_date, mRange) && ["Paid", "Sent", "Partial", "Overdue"].includes(inv.status))
        revenue += getInvRevenue(inv, showVatInc);
      if (inRange(inv.invoice_date, mRange)) materials += getInvCogs(inv, products);
    });
    materials += getPartsOrderCost(partsOrders, mRange);
    const exp = getExpensesTotal(expenses, mRange);
    const cost = materials + exp;
    months.push({ month: cur.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }), revenue, materials, expenses: exp, cost, profit: revenue - cost });
    cur.setMonth(cur.getMonth() + 1);
  }
  return months;
}

function buildYearlyComparison(invoices, products, expenses, yearA, yearB, showVatInc) {
  return Array.from({ length: 12 }, (_, m) => {
    const label = new Date(yearA, m, 1).toLocaleDateString("en-GB", { month: "short" });
    const calc = (year) => {
      const range = { start: new Date(year, m, 1), end: new Date(year, m + 1, 0, 23, 59, 59) };
      let revenue = 0, materials = 0;
      invoices.forEach(inv => {
        const pmts = (inv.payments || []).filter(p => inRange(p.payment_date, range));
        if (pmts.length > 0) revenue += pmts.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
        else if (inRange(inv.invoice_date, range) && ["Paid", "Sent", "Partial", "Overdue"].includes(inv.status))
          revenue += getInvRevenue(inv, showVatInc);
        if (inRange(inv.invoice_date, range)) materials += getInvCogs(inv, products);
      });
      const exp = getExpensesTotal(expenses, range);
      const cost = materials + exp;
      return { revenue, materials, expenses: exp, cost, profit: revenue - cost };
    };
    const a = calc(yearA), b = calc(yearB);
    return { month: label, [`rev_${yearA}`]: a.revenue, [`mat_${yearA}`]: a.materials, [`exp_${yearA}`]: a.expenses, [`cost_${yearA}`]: a.cost, [`profit_${yearA}`]: a.profit, [`rev_${yearB}`]: b.revenue, [`mat_${yearB}`]: b.materials, [`exp_${yearB}`]: b.expenses, [`cost_${yearB}`]: b.cost, [`profit_${yearB}`]: b.profit };
  });
}

// Determine sale "type" from invoice items
function getSaleType(inv, products) {
  const types = (inv.items || []).map(item => {
    const prod = products.find(p => p.id === item.product_id);
    return prod?.product_type || "Other";
  });
  if (types.length === 0) return "Invoice";
  if (types.every(t => t === "Service")) return "Service";
  if (types.every(t => t === "Physical" || t === "Part")) return "Hardware";
  if (types.every(t => t === "Software")) return "Software";
  if (types.some(t => t === "Service") && types.some(t => t === "Physical" || t === "Part")) return "Hardware";
  return "Other";
}

// Multi-period summary data
const SUMMARY_PERIODS = [
  { label: "This Month", value: "month" },
  { label: "Last Month", value: "lastmonth" },
  { label: "This Quarter", value: "quarter" },
  { label: "This Year", value: "year" },
  { label: "Last Year", value: "lastyear" },
];

function calcTotals(invoices, products, partsOrders, expenses, range, showVatInc) {
  let revenue = 0, materials = 0;
  invoices.forEach(inv => {
    const pmts = (inv.payments || []).filter(p => inRange(p.payment_date, range));
    if (pmts.length > 0) revenue += pmts.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
    else if (inRange(inv.invoice_date, range) && ["Paid", "Sent", "Partial", "Overdue"].includes(inv.status))
      revenue += getInvRevenue(inv, showVatInc);
    if (inRange(inv.invoice_date, range)) materials += getInvCogs(inv, products);
  });
  materials += getPartsOrderCost(partsOrders, range);
  const expensesTotal = getExpensesTotal(expenses, range);
  const cost = materials + expensesTotal;
  return { revenue, materials, expenses: expensesTotal, cost, profit: revenue - cost, margin: revenue > 0 ? ((revenue - cost) / revenue * 100) : 0 };
}

// Sum parts order costs that fall within a date range
function getPartsOrderCost(partsOrders, range) {
  return partsOrders.filter(po => {
    if (["draft", "cancelled"].includes(po.status)) return false;
    return inRange(po.received_date || po.ordered_date, range);
  }).reduce((s, po) => s + (po.total_cost || 0), 0);
}

// Sum recorded business expenses (overhead) falling within a date range
function getExpensesTotal(expenses, range) {
  return (expenses || []).filter(e => inRange(e.expense_date, range)).reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);
}

export default function ProfitAndLossReport({ invoices, products, showVatInc, partsOrders = [], expenses = [] }) {
  const navigate = useNavigate();
  const [viewMode, setViewMode] = useState("summary");
  const [period, setPeriod] = useState("year");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [chartType, setChartType] = useState("bar");
  const [saleTypeFilter, setSaleTypeFilter] = useState("All");
  const [expandedInv, setExpandedInv] = useState(null);
  const [sortField, setSortField] = useState("date");
  const [sortDir, setSortDir] = useState("desc");

  const now = new Date();
  const thisYear = now.getFullYear();
  const lastYear = thisYear - 1;

  const range = useMemo(() => getPnLRange(period, customFrom, customTo), [period, customFrom, customTo]);

  const periodInvoices = useMemo(() =>
    invoices.filter(inv => inRange(inv.invoice_date, range) && !["write-off","Write Off","writeoff","Write-Off"].includes(inv.status)),
    [invoices, range]
  );

  const periodExpenses = useMemo(() => getExpensesTotal(expenses, range), [expenses, range]);

  // Per-invoice breakdown rows
  const breakdownRows = useMemo(() => {
    return periodInvoices.map(inv => {
      const revenue = getInvRevenue(inv, showVatInc);
      const cost = getInvCogs(inv, products);
      const type = getSaleType(inv, products);
      return { inv, revenue, cost, profit: revenue - cost, margin: revenue > 0 ? ((revenue - cost) / revenue * 100) : 0, type };
    }).filter(r => saleTypeFilter === "All" || r.type === saleTypeFilter);
  }, [periodInvoices, products, showVatInc, saleTypeFilter]);

  const sortedRows = useMemo(() => {
    return [...breakdownRows].sort((a, b) => {
      let av, bv;
      if (sortField === "date") { av = new Date(a.inv.invoice_date); bv = new Date(b.inv.invoice_date); }
      else if (sortField === "revenue") { av = a.revenue; bv = b.revenue; }
      else if (sortField === "cost") { av = a.cost; bv = b.cost; }
      else if (sortField === "profit") { av = a.profit; bv = b.profit; }
      else if (sortField === "margin") { av = a.margin; bv = b.margin; }
      else { av = a.inv.invoice_number || ""; bv = b.inv.invoice_number || ""; }
      return sortDir === "asc" ? (av > bv ? 1 : -1) : (av < bv ? 1 : -1);
    });
  }, [breakdownRows, sortField, sortDir]);

  const breakdownTotals = useMemo(() => breakdownRows.reduce((s, r) => ({
    revenue: s.revenue + r.revenue, cost: s.cost + r.cost, profit: s.profit + r.profit
  }), { revenue: 0, cost: 0, profit: 0 }), [breakdownRows]);

  // Summary: all periods × all sale types
  const summaryData = useMemo(() => {
    return SUMMARY_PERIODS.map(p => {
      const r = getPnLRange(p.value, "", "");
      const all = calcTotals(invoices, products, partsOrders, expenses, r, showVatInc);
      // Note: byType breakdown uses invoice COGS only (parts orders aren't tied to a sale type)
      // By type
      const byType = {};
      ["Service", "Hardware", "Software", "Other"].forEach(type => {
        const filtered = invoices.filter(inv => {
          if (!inRange(inv.invoice_date, r)) return false;
          if (["write-off","Write Off","writeoff","Write-Off"].includes(inv.status)) return false;
          return getSaleType(inv, products) === type;
        });
        let rev = 0, cost = 0;
        filtered.forEach(inv => {
          rev += getInvRevenue(inv, showVatInc);
          cost += getInvCogs(inv, products);
        });
        byType[type] = { revenue: rev, cost, profit: rev - cost };
      });
      return { period: p.label, ...all, byType };
    });
  }, [invoices, products, expenses, showVatInc]);

  const monthlyData = useMemo(() => buildMonthlyPnL(invoices, products, partsOrders, expenses, range, showVatInc), [invoices, products, partsOrders, expenses, range, showVatInc]);
  const yearlyData = useMemo(() => buildYearlyComparison(invoices, products, expenses, thisYear, lastYear, showVatInc), [invoices, products, expenses, thisYear, lastYear, showVatInc]);

  const toggleSort = (field) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("desc"); }
  };
  const SortIcon = ({ field }) => sortField !== field ? null : <span className="ml-0.5">{sortDir === "asc" ? "↑" : "↓"}</span>;

  return (
    <div className="space-y-5">
      {/* Top controls */}
      <div className="bg-card border border-border rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-2 justify-between">
          {/* View tabs */}
          <div className="flex gap-1">
            {VIEWS.map(v => (
              <button key={v.value} onClick={() => setViewMode(v.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${viewMode === v.value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"}`}>
                {v.label}
              </button>
            ))}
          </div>
          {/* Period (for breakdown + period view) */}
          {viewMode !== "yearly" && (
            <div className="flex flex-wrap gap-1 items-center">
              {PERIODS.map(p => (
                <button key={p.value} onClick={() => setPeriod(p.value)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${period === p.value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"}`}>
                  {p.label}
                </button>
              ))}
              {period === "custom" && (
                <div className="flex items-center gap-1.5 ml-1">
                  <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className="rounded border border-input bg-background text-xs px-2 py-1 h-7 text-foreground" />
                  <span className="text-xs text-muted-foreground">→</span>
                  <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className="rounded border border-input bg-background text-xs px-2 py-1 h-7 text-foreground" />
                </div>
              )}
            </div>
          )}
          {/* Chart toggle for non-breakdown views */}
          {viewMode !== "breakdown" && viewMode !== "summary" && (
            <div className="flex gap-1">
              {["bar","line"].map(t => (
                <button key={t} onClick={() => setChartType(t)} className={`px-2.5 py-1 rounded text-xs font-medium transition-colors capitalize ${chartType === t ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{t}</button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── SUMMARY VIEW ── */}
      {viewMode === "summary" && (
        <div className="space-y-5">
          {/* Multi-period table */}
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-border">
              <h3 className="text-sm font-semibold text-foreground">Performance Summary by Period</h3>
              <p className="text-xs text-muted-foreground mt-0.5">{showVatInc ? "Inc. VAT" : "Ex. VAT"}</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                    <th className="px-4 py-2.5 text-left font-semibold">Period</th>
                    <th className="px-4 py-2.5 text-right text-green-600 font-semibold">Sales</th>
                    <th className="px-4 py-2.5 text-right text-red-500 font-semibold">Materials</th>
                    <th className="px-4 py-2.5 text-right text-amber-500 font-semibold">Expenses</th>
                    <th className="px-4 py-2.5 text-right text-blue-600 font-semibold">Net Profit</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Margin</th>
                  </tr>
                </thead>
                <tbody>
                  {summaryData.map((row, i) => (
                    <tr key={i} className="border-b border-border hover:bg-muted/40">
                      <td className="px-4 py-2.5 font-medium text-foreground">{row.period}</td>
                      <td className="px-4 py-2.5 text-right text-green-600 font-semibold">£{row.revenue.toFixed(2)}</td>
                      <td className="px-4 py-2.5 text-right text-red-500">£{row.materials.toFixed(2)}</td>
                      <td className="px-4 py-2.5 text-right text-amber-500">£{row.expenses.toFixed(2)}</td>
                      <td className={`px-4 py-2.5 text-right font-semibold ${row.profit >= 0 ? "text-blue-600" : "text-red-600"}`}>£{row.profit.toFixed(2)}</td>
                      <td className={`px-4 py-2.5 text-right text-xs font-medium ${row.margin >= 30 ? "text-green-600" : row.margin >= 10 ? "text-amber-600" : "text-red-500"}`}>{row.margin.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* By sale type × period */}
          {["Service","Hardware","Software","Other"].map(type => (
            <div key={type} className="bg-card border border-border rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border bg-muted/30">
                <h3 className="text-xs font-semibold text-foreground uppercase tracking-wide">{type} Sales</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                      <th className="px-4 py-2 text-left">Period</th>
                      <th className="px-4 py-2 text-right text-green-600">Sales</th>
                      <th className="px-4 py-2 text-right text-red-500">Materials</th>
                      <th className="px-4 py-2 text-right text-blue-600">Profit</th>
                      <th className="px-4 py-2 text-right">Margin</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaryData.map((row, i) => {
                      const d = row.byType[type];
                      const margin = d.revenue > 0 ? (d.profit / d.revenue * 100) : 0;
                      return (
                        <tr key={i} className="border-b border-border hover:bg-muted/40">
                          <td className="px-4 py-2 text-muted-foreground">{row.period}</td>
                          <td className="px-4 py-2 text-right text-green-600 font-semibold">£{d.revenue.toFixed(2)}</td>
                          <td className="px-4 py-2 text-right text-red-500">£{d.cost.toFixed(2)}</td>
                          <td className={`px-4 py-2 text-right font-semibold ${d.profit >= 0 ? "text-blue-600" : "text-red-600"}`}>£{d.profit.toFixed(2)}</td>
                          <td className={`px-4 py-2 text-right text-xs ${margin >= 30 ? "text-green-600" : margin >= 10 ? "text-amber-600" : "text-red-500"}`}>{margin.toFixed(1)}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── SALES BREAKDOWN VIEW ── */}
      {viewMode === "breakdown" && (
        <div className="space-y-4">
          {/* Filter bar + totals */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded-xl px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground font-medium">Type:</span>
              <div className="flex gap-1">
                {SALE_TYPES.map(t => (
                  <button key={t} onClick={() => setSaleTypeFilter(t)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${saleTypeFilter === t ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"}`}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-6 text-sm">
              <span className="text-muted-foreground">Sales: <strong className="text-green-600">£{breakdownTotals.revenue.toFixed(2)}</strong></span>
              <span className="text-muted-foreground">Materials: <strong className="text-red-500">£{breakdownTotals.cost.toFixed(2)}</strong></span>
              <span className="text-muted-foreground">Gross Profit: <strong className={breakdownTotals.profit >= 0 ? "text-blue-600" : "text-red-600"}>£{breakdownTotals.profit.toFixed(2)}</strong></span>
              <span className="text-muted-foreground">Expenses: <strong className="text-amber-500">-£{periodExpenses.toFixed(2)}</strong></span>
              <span className="text-muted-foreground">Net Profit: <strong className={(breakdownTotals.profit - periodExpenses) >= 0 ? "text-blue-600" : "text-red-600"}>£{(breakdownTotals.profit - periodExpenses).toFixed(2)}</strong></span>
              <span className="text-xs text-muted-foreground">{sortedRows.length} invoices</span>
            </div>
          </div>

          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                    <th className="px-4 py-2.5 text-left cursor-pointer hover:text-foreground" onClick={() => toggleSort("number")}>Invoice <SortIcon field="number" /></th>
                    <th className="px-4 py-2.5 text-left cursor-pointer hover:text-foreground" onClick={() => toggleSort("date")}>Date <SortIcon field="date" /></th>
                    <th className="px-4 py-2.5 text-left">Client</th>
                    <th className="px-4 py-2.5 text-left">Type</th>
                    <th className="px-4 py-2.5 text-right cursor-pointer hover:text-green-600 text-green-600" onClick={() => toggleSort("revenue")}>Sales <SortIcon field="revenue" /></th>
                    <th className="px-4 py-2.5 text-right cursor-pointer hover:text-red-500 text-red-500" onClick={() => toggleSort("cost")}>Materials <SortIcon field="cost" /></th>
                    <th className="px-4 py-2.5 text-right cursor-pointer hover:text-blue-600 text-blue-600" onClick={() => toggleSort("profit")}>Gross Profit <SortIcon field="profit" /></th>
                    <th className="px-4 py-2.5 text-right cursor-pointer hover:text-foreground" onClick={() => toggleSort("margin")}>Margin <SortIcon field="margin" /></th>
                    <th className="px-4 py-2.5 text-left">Status</th>
                    <th className="px-2 py-2.5"></th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.length === 0 && (
                    <tr><td colSpan={10} className="px-4 py-10 text-center text-muted-foreground text-sm">No invoices found for this period / filter</td></tr>
                  )}
                  {sortedRows.map(({ inv, revenue, cost, profit, margin, type }) => (
                    <>
                      <tr key={inv.id} className={`border-b border-border hover:bg-muted/40 cursor-pointer ${expandedInv === inv.id ? "bg-muted/30" : ""}`}
                        onClick={() => setExpandedInv(expandedInv === inv.id ? null : inv.id)}
                        onDoubleClick={() => navigate(`/invoices/${inv.id}`)}>
                        <td className="px-4 py-2.5 font-medium text-foreground underline decoration-dotted">{inv.invoice_number || inv.id?.slice(0,8)}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">{inv.invoice_date ? new Date(inv.invoice_date).toLocaleDateString("en-GB") : "—"}</td>
                        <td className="px-4 py-2.5 text-foreground max-w-[160px] truncate">{inv.client_name || "—"}</td>
                        <td className="px-4 py-2.5">
                          <TypeBadge type={type} />
                        </td>
                        <td className="px-4 py-2.5 text-right text-green-600 font-semibold">£{revenue.toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-right text-red-500">£{cost.toFixed(2)}</td>
                        <td className={`px-4 py-2.5 text-right font-semibold ${profit >= 0 ? "text-blue-600" : "text-red-600"}`}>£{profit.toFixed(2)}</td>
                        <td className={`px-4 py-2.5 text-right text-xs font-medium ${margin >= 30 ? "text-green-600" : margin >= 10 ? "text-amber-600" : "text-red-500"}`}>{margin.toFixed(1)}%</td>
                        <td className="px-4 py-2.5">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            inv.status === "Paid" ? "bg-green-100 text-green-700" :
                            inv.status === "Overdue" ? "bg-red-100 text-red-700" :
                            inv.status === "Partial" ? "bg-amber-100 text-amber-700" :
                            "bg-slate-100 text-slate-600"
                          }`}>{inv.status}</span>
                        </td>
                        <td className="px-2 py-2.5 text-muted-foreground">
                          {expandedInv === inv.id ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        </td>
                      </tr>
                      {expandedInv === inv.id && (
                        <tr key={inv.id + "-expand"} className="bg-muted/20 border-b border-border">
                          <td colSpan={10} className="px-6 py-3">
                            <InvoiceLineBreakdown inv={inv} products={products} showVatInc={showVatInc} />
                          </td>
                        </tr>
                      )}
                    </>
                  ))}
                </tbody>
                {sortedRows.length > 0 && (
                  <tfoot>
                    <tr className="bg-muted/60 border-t-2 border-border font-bold text-sm">
                      <td className="px-4 py-2.5" colSpan={4}>Total ({sortedRows.length} invoices)</td>
                      <td className="px-4 py-2.5 text-right text-green-600">£{breakdownTotals.revenue.toFixed(2)}</td>
                      <td className="px-4 py-2.5 text-right text-red-500">£{breakdownTotals.cost.toFixed(2)}</td>
                      <td className={`px-4 py-2.5 text-right ${breakdownTotals.profit >= 0 ? "text-blue-600" : "text-red-600"}`}>£{breakdownTotals.profit.toFixed(2)}</td>
                      <td className="px-4 py-2.5 text-right text-xs">
                        {breakdownTotals.revenue > 0 ? ((breakdownTotals.profit / breakdownTotals.revenue) * 100).toFixed(1) : "0.0"}%
                      </td>
                      <td colSpan={2}></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── PERIOD CHART VIEW (reuse existing monthly chart logic) ── */}
      {viewMode === "period" && (
        <div className="space-y-5">
          {/* KPI cards */}
          {(() => {
            const prevYearRange = (() => {
              const s = new Date(range.start); s.setFullYear(s.getFullYear() - 1);
              const e = new Date(range.end); e.setFullYear(e.getFullYear() - 1);
              return { start: s, end: e };
            })();
            const cur = calcTotals(invoices, products, partsOrders, expenses, range, showVatInc);
            const prev = calcTotals(invoices, products, partsOrders, expenses, prevYearRange, showVatInc);
            const revChange = prev.revenue > 0 ? ((cur.revenue - prev.revenue) / prev.revenue * 100) : null;
            const profitChange = prev.profit !== 0 ? ((cur.profit - prev.profit) / Math.abs(prev.profit) * 100) : null;
            return (
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <KpiCard label="Sales (Revenue)" value={cur.revenue} prev={prev.revenue} color="green" change={revChange} />
                <KpiCard label="Materials (COGS)" value={cur.materials} prev={prev.materials} color="red" negate />
                <KpiCard label="Expenses" value={cur.expenses} prev={prev.expenses} color="amber" negate />
                <KpiCard label="Net Profit" value={cur.profit} prev={prev.profit} color={cur.profit >= 0 ? "blue" : "red"} change={profitChange} />
                <KpiCard label="Net Margin" value={`${cur.margin.toFixed(1)}%`} prev={`${prev.margin.toFixed(1)}%`} color={cur.margin >= 30 ? "green" : cur.margin >= 10 ? "yellow" : "red"} isPercent />
              </div>
            );
          })()}

          {/* Monthly chart */}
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
                    <Line type="monotone" dataKey="revenue" stroke={COLORS.revenue} strokeWidth={2} dot={false} name="Sales" />
                    <Line type="monotone" dataKey="materials" stroke={COLORS.cost} strokeWidth={2} dot={false} name="Materials" />
                    <Line type="monotone" dataKey="expenses" stroke="#f59e0b" strokeWidth={2} dot={false} name="Expenses" />
                    <Line type="monotone" dataKey="profit" stroke={COLORS.profit} strokeWidth={2} dot={false} name="Net Profit" strokeDasharray="5 3" />
                  </LineChart>
                ) : (
                  <BarChart data={monthlyData}>
                    <XAxis dataKey="month" tick={tickStyle} />
                    <YAxis tick={tickStyle} tickFormatter={v => `£${v >= 1000 ? (v/1000).toFixed(0)+"k" : v}`} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [`£${Number(v).toFixed(2)}`, n]} />
                    <Legend />
                    <ReferenceLine y={0} stroke="#94a3b8" />
                    <Bar dataKey="revenue" fill={COLORS.revenue} radius={[3,3,0,0]} name="Sales" />
                    <Bar dataKey="materials" fill={COLORS.cost} radius={[3,3,0,0]} name="Materials" />
                    <Bar dataKey="expenses" fill="#f59e0b" radius={[3,3,0,0]} name="Expenses" />
                    <Bar dataKey="profit" fill={COLORS.profit} radius={[3,3,0,0]} name="Net Profit" />
                  </BarChart>
                )}
              </ResponsiveContainer>
            )}
          </div>

          {/* Monthly table */}
          {monthlyData.length > 0 && (
            <div className="bg-card border border-border rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-border"><h3 className="text-sm font-semibold">Monthly Detail</h3></div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                    <th className="px-4 py-2 text-left">Month</th>
                    <th className="px-4 py-2 text-right text-green-600">Sales</th>
                    <th className="px-4 py-2 text-right text-red-500">Materials</th>
                    <th className="px-4 py-2 text-right text-amber-500">Expenses</th>
                    <th className="px-4 py-2 text-right text-blue-600">Net Profit</th>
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
                        <td className="px-4 py-2.5 text-right text-red-500">£{row.materials.toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-right text-amber-500">£{row.expenses.toFixed(2)}</td>
                        <td className={`px-4 py-2.5 text-right font-semibold ${row.profit >= 0 ? "text-blue-600" : "text-red-600"}`}>£{row.profit.toFixed(2)}</td>
                        <td className={`px-4 py-2.5 text-right text-xs ${margin >= 30 ? "text-green-600" : margin >= 10 ? "text-amber-600" : "text-red-500"}`}>{margin.toFixed(1)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── YEAR COMPARISON VIEW ── */}
      {viewMode === "yearly" && (
        <div className="space-y-5">
          {/* Year summary cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {[thisYear, lastYear].map(yr => {
              const totals = yearlyData.reduce((acc, m) => ({
                revenue: acc.revenue + (m[`rev_${yr}`] || 0),
                materials: acc.materials + (m[`mat_${yr}`] || 0),
                expenses: acc.expenses + (m[`exp_${yr}`] || 0),
                profit: acc.profit + (m[`profit_${yr}`] || 0),
              }), { revenue: 0, materials: 0, expenses: 0, profit: 0 });
              const margin = totals.revenue > 0 ? (totals.profit / totals.revenue * 100) : 0;
              return (
                <div key={yr} className="bg-card border border-border rounded-xl p-4">
                  <p className="text-xs font-semibold text-muted-foreground mb-3 uppercase tracking-wide">{yr}</p>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-sm"><span className="text-muted-foreground">Sales</span><span className="font-semibold text-green-600">£{totals.revenue.toFixed(2)}</span></div>
                    <div className="flex justify-between text-sm"><span className="text-muted-foreground">Materials</span><span className="font-semibold text-red-500">-£{totals.materials.toFixed(2)}</span></div>
                    <div className="flex justify-between text-sm"><span className="text-muted-foreground">Expenses</span><span className="font-semibold text-amber-500">-£{totals.expenses.toFixed(2)}</span></div>
                    <div className="flex justify-between text-sm border-t border-border pt-1.5"><span className="font-medium text-muted-foreground">Net Profit</span><span className={`font-bold ${totals.profit >= 0 ? "text-blue-600" : "text-red-600"}`}>£{totals.profit.toFixed(2)}</span></div>
                    <div className="flex justify-between text-sm"><span className="text-muted-foreground">Margin</span><span className="font-medium">{margin.toFixed(1)}%</span></div>
                  </div>
                </div>
              );
            })}
            {/* YoY change */}
            {(() => {
              const cy = yearlyData.reduce((a, m) => ({ r: a.r + (m[`rev_${thisYear}`]||0), p: a.p + (m[`profit_${thisYear}`]||0) }), { r:0, p:0 });
              const ly = yearlyData.reduce((a, m) => ({ r: a.r + (m[`rev_${lastYear}`]||0), p: a.p + (m[`profit_${lastYear}`]||0) }), { r:0, p:0 });
              const revChg = ly.r > 0 ? ((cy.r - ly.r) / ly.r * 100) : 0;
              const profChg = cy.p - ly.p;
              return (
                <div className="bg-card border border-border rounded-xl p-4">
                  <p className="text-xs font-semibold text-muted-foreground mb-3 uppercase tracking-wide">Year on Year</p>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-sm"><span className="text-muted-foreground">Sales Change</span><span className={`font-bold ${revChg >= 0 ? "text-green-600" : "text-red-500"}`}>{revChg >= 0 ? "+" : ""}{revChg.toFixed(1)}%</span></div>
                    <div className="flex justify-between text-sm"><span className="text-muted-foreground">Profit Change</span><span className={`font-bold ${profChg >= 0 ? "text-green-600" : "text-red-500"}`}>{profChg >= 0 ? "+£" : "-£"}{Math.abs(profChg).toFixed(2)}</span></div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Chart */}
          <div className="bg-card border border-border rounded-xl p-4">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold">{lastYear} vs {thisYear}</h3>
                <p className="text-xs text-muted-foreground">Month by month comparison</p>
              </div>
              <div className="flex gap-1">
                {["bar","line"].map(t => (
                  <button key={t} onClick={() => setChartType(t)} className={`px-2.5 py-1 rounded text-xs font-medium transition-colors capitalize ${chartType === t ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{t}</button>
                ))}
              </div>
            </div>
            <ResponsiveContainer width="100%" height={300}>
              {chartType === "line" ? (
                <LineChart data={yearlyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={tickStyle} />
                  <YAxis tick={tickStyle} tickFormatter={v => `£${v >= 1000 ? (v/1000).toFixed(0)+"k" : v}`} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [`£${Number(v).toFixed(2)}`, n]} />
                  <Legend />
                  <ReferenceLine y={0} stroke="#94a3b8" />
                  <Line type="monotone" dataKey={`rev_${thisYear}`} stroke={COLORS.revenue} strokeWidth={2} dot={false} name={`Sales ${thisYear}`} />
                  <Line type="monotone" dataKey={`rev_${lastYear}`} stroke={COLORS.revenue} strokeWidth={2} strokeDasharray="5 3" dot={false} name={`Sales ${lastYear}`} opacity={0.6} />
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
                  <Bar dataKey={`rev_${thisYear}`} fill={COLORS.revenue} radius={[3,3,0,0]} name={`Sales ${thisYear}`} />
                  <Bar dataKey={`rev_${lastYear}`} fill={COLORS.revenue} radius={[3,3,0,0]} name={`Sales ${lastYear}`} opacity={0.5} />
                  <Bar dataKey={`profit_${thisYear}`} fill={COLORS.profit} radius={[3,3,0,0]} name={`Profit ${thisYear}`} />
                  <Bar dataKey={`profit_${lastYear}`} fill={COLORS.profit} radius={[3,3,0,0]} name={`Profit ${lastYear}`} opacity={0.5} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>

          {/* Yearly monthly table */}
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-border"><h3 className="text-sm font-semibold">Month by Month Detail</h3></div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-muted border-b border-border text-muted-foreground">
                    <th className="px-3 py-2 text-left">Month</th>
                    <th className="px-3 py-2 text-right text-green-600">{thisYear} Sales</th>
                    <th className="px-3 py-2 text-right text-red-500">{thisYear} Materials</th>
                    <th className="px-3 py-2 text-right text-amber-500">{thisYear} Expenses</th>
                    <th className="px-3 py-2 text-right text-blue-600">{thisYear} Net Profit</th>
                    <th className="px-3 py-2 text-right text-green-600 opacity-60">{lastYear} Sales</th>
                    <th className="px-3 py-2 text-right text-red-500 opacity-60">{lastYear} Materials</th>
                    <th className="px-3 py-2 text-right text-amber-500 opacity-60">{lastYear} Expenses</th>
                    <th className="px-3 py-2 text-right text-blue-600 opacity-60">{lastYear} Net Profit</th>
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
                        <td className="px-3 py-2 text-right text-red-500">£{(row[`mat_${thisYear}`]||0).toFixed(2)}</td>
                        <td className="px-3 py-2 text-right text-amber-500">£{(row[`exp_${thisYear}`]||0).toFixed(2)}</td>
                        <td className={`px-3 py-2 text-right font-semibold ${(row[`profit_${thisYear}`]||0) >= 0 ? "text-blue-600" : "text-red-600"}`}>£{(row[`profit_${thisYear}`]||0).toFixed(2)}</td>
                        <td className="px-3 py-2 text-right text-green-600/60">£{(row[`rev_${lastYear}`]||0).toFixed(2)}</td>
                        <td className="px-3 py-2 text-right text-red-500/60">£{(row[`mat_${lastYear}`]||0).toFixed(2)}</td>
                        <td className="px-3 py-2 text-right text-amber-500/60">£{(row[`exp_${lastYear}`]||0).toFixed(2)}</td>
                        <td className={`px-3 py-2 text-right ${(row[`profit_${lastYear}`]||0) >= 0 ? "text-blue-600/60" : "text-red-600/60"}`}>£{(row[`profit_${lastYear}`]||0).toFixed(2)}</td>
                        <td className={`px-3 py-2 text-right font-semibold ${profitDiff >= 0 ? "text-green-600" : "text-red-500"}`}>{profitDiff >= 0 ? "+£" : "-£"}{Math.abs(profitDiff).toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Expandable per-line breakdown for a single invoice
function InvoiceLineBreakdown({ inv, products, showVatInc }) {
  const lines = (inv.items || []).map((item, i) => {
    const prod = products.find(p => p.id === item.product_id);
    const qty = item.qty || item.quantity || 1;
    const lineRevenue = (item.unit_price || item.price || 0) * qty;
    const lineCost = resolveUnitCost(item, prod) * qty;
    const lineProfit = lineRevenue - lineCost;
    const lineMargin = lineRevenue > 0 ? (lineProfit / lineRevenue * 100) : 0;
    return { i, name: item.description || item.name || prod?.name || "Item", qty, lineRevenue, lineCost, lineProfit, lineMargin };
  });

  if (lines.length === 0) return <p className="text-xs text-muted-foreground italic">No line items found</p>;

  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wide">Line Items</p>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-muted-foreground border-b border-border">
            <th className="pb-1 text-left font-medium">Item</th>
            <th className="pb-1 text-right font-medium">Qty</th>
            <th className="pb-1 text-right font-medium text-green-600">Sales</th>
            <th className="pb-1 text-right font-medium text-red-500">Materials</th>
            <th className="pb-1 text-right font-medium text-blue-600">Profit</th>
            <th className="pb-1 text-right font-medium">Margin</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ i, name, qty, lineRevenue, lineCost, lineProfit, lineMargin }) => (
            <tr key={i} className="border-b border-border/50">
              <td className="py-1 pr-4 text-foreground">{name}</td>
              <td className="py-1 text-right text-muted-foreground">{qty}</td>
              <td className="py-1 text-right text-green-600">£{lineRevenue.toFixed(2)}</td>
              <td className="py-1 text-right text-red-500">£{lineCost.toFixed(2)}</td>
              <td className={`py-1 text-right font-semibold ${lineProfit >= 0 ? "text-blue-600" : "text-red-600"}`}>£{lineProfit.toFixed(2)}</td>
              <td className={`py-1 text-right ${lineMargin >= 30 ? "text-green-600" : lineMargin >= 10 ? "text-amber-600" : "text-red-500"}`}>{lineCost > 0 ? lineMargin.toFixed(1) + "%" : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TypeBadge({ type }) {
  const map = {
    Service: "bg-blue-100 text-blue-700",
    Hardware: "bg-purple-100 text-purple-700",
    Software: "bg-cyan-100 text-cyan-700",
    Other: "bg-slate-100 text-slate-600",
    Invoice: "bg-slate-100 text-slate-600",
  };
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${map[type] || "bg-slate-100 text-slate-600"}`}>{type}</span>;
}

function KpiCard({ label, value, prev, color, change, negate, isPercent }) {
  const display = typeof value === "number" ? `${negate ? "-" : ""}£${Math.abs(value).toFixed(2)}` : value;
  const prevDisplay = typeof prev === "number" ? `${negate ? "-" : ""}£${Math.abs(prev).toFixed(2)}` : prev;
  const colorMap = { green: "text-green-600", red: "text-red-500", blue: "text-blue-600", yellow: "text-amber-500", amber: "text-amber-500" };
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
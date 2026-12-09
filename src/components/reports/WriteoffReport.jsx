import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, TrendingDown } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { companyScopeFilter } from "@/components/clickit/CompanyScopeSwitch";
import { fetchAll } from "@/lib/fetchAll";

const PERIODS = [
  { label: "Last Month", value: "lastmonth" },
  { label: "This Quarter", value: "quarter" },
  { label: "6 Months", value: "6m" },
  { label: "1 Year", value: "1y" },
  { label: "All Time", value: "all" },
];

function getRange(period) {
  const now = new Date();
  switch (period) {
    case "lastmonth": {
      const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const e = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
      return { start: s, end: e };
    }
    case "quarter": {
      const s = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
      return { start: s, end: now };
    }
    case "6m": {
      const s = new Date(now); s.setMonth(s.getMonth() - 6);
      return { start: s, end: now };
    }
    case "1y": {
      const s = new Date(now); s.setFullYear(s.getFullYear() - 1);
      return { start: s, end: now };
    }
    default:
      return null; // all time
  }
}

function inRange(dateStr, range) {
  if (!range) return true;
  const d = new Date(dateStr);
  return d >= range.start && d <= range.end;
}

export default function WriteoffReport() {
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("1y");
  const [sortField, setSortField] = useState("invoice_date");
  const [sortDir, setSortDir] = useState("desc");

  useEffect(() => {
    Promise.all([
      fetchAll("Invoice", "-invoice_date"),
      fetchAll("Client", "-company_name"),
    ]).then(([inv, cl]) => {
      setInvoices(companyScopeFilter(inv));
      setClients(cl);
      setLoading(false);
    });
  }, []);

  const allWriteoffs = useMemo(() => invoices.filter(i => {
    const status = (i.status || "").toLowerCase().trim().replace(/[-\s]+/g, "");
    return status === "writeoff";
  }), [invoices]);

  const range = getRange(period);
  const writeoffInvoices = useMemo(() => allWriteoffs.filter(i => inRange(i.invoice_date, range)), [allWriteoffs, range]);

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "-";

  const totalWriteoff = writeoffInvoices.reduce((s, i) => s + (i.total || 0), 0);
  const writeoffCount = writeoffInvoices.length;

  // --- Monthly breakdown chart ---
  const monthlyChart = useMemo(() => {
    const months = {};
    allWriteoffs.forEach(inv => {
      if (!inv.invoice_date) return;
      if (!inRange(inv.invoice_date, range)) return;
      const d = new Date(inv.invoice_date);
      const key = d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
      if (!months[key]) months[key] = { label: key, total: 0, count: 0, _date: d };
      months[key].total += inv.total || 0;
      months[key].count += 1;
    });
    return Object.values(months).sort((a, b) => a._date - b._date);
  }, [allWriteoffs, range]);

  // --- Yearly comparison ---
  const thisYear = new Date().getFullYear();
  const yearlyChart = useMemo(() => {
    const years = {};
    allWriteoffs.forEach(inv => {
      if (!inv.invoice_date) return;
      const y = new Date(inv.invoice_date).getFullYear();
      if (!years[y]) years[y] = { year: String(y), total: 0, count: 0 };
      years[y].total += inv.total || 0;
      years[y].count += 1;
    });
    return Object.values(years).sort((a, b) => Number(a.year) - Number(b.year));
  }, [allWriteoffs]);

  // --- Top clients by write-off value ---
  const topClients = useMemo(() => {
    const map = {};
    writeoffInvoices.forEach(inv => {
      const name = getClientName(inv.client_id);
      if (!map[name]) map[name] = { name, total: 0, count: 0 };
      map[name].total += inv.total || 0;
      map[name].count += 1;
    });
    return Object.values(map).sort((a, b) => b.total - a.total).slice(0, 8);
  }, [writeoffInvoices, clients]);

  const sorted = useMemo(() => [...writeoffInvoices].sort((a, b) => {
    if (sortField === "client_id") {
      const av = getClientName(a.client_id);
      const bv = getClientName(b.client_id);
      return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
    }
    const av = a[sortField] ?? "";
    const bv = b[sortField] ?? "";
    if (["total", "subtotal", "vat_amount"].includes(sortField)) {
      return sortDir === "asc" ? (parseFloat(av) || 0) - (parseFloat(bv) || 0) : (parseFloat(bv) || 0) - (parseFloat(av) || 0);
    }
    return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
  }), [writeoffInvoices, sortField, sortDir]);

  const handleSort = (f) => {
    if (sortField === f) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(f); setSortDir(["invoice_date", "due_date"].includes(f) ? "desc" : "asc"); }
  };

  const SortIcon = ({ field }) => sortField === field
    ? <span className="text-xs">{sortDir === "asc" ? "↑" : "↓"}</span>
    : <span className="text-xs opacity-20">↑</span>;

  const tooltipStyle = { background: "hsl(0 0% 100%)", border: "1px solid hsl(214 32% 85%)", borderRadius: 8 };
  const tickStyle = { fill: "hsl(215 16% 47%)", fontSize: 11 };
  const COLORS = ["#8b5cf6", "#a78bfa", "#c4b5fd", "#6d28d9", "#7c3aed", "#4c1d95", "#ddd6fe", "#ede9fe"];

  if (loading) return <div className="flex items-center justify-center h-32"><div className="animate-spin h-6 w-6 border-b-2 border-primary rounded-full" /></div>;

  return (
    <div className="space-y-6">
      {/* Period selector */}
      <div className="flex gap-1 flex-wrap">
        {PERIODS.map(p => (
          <button key={p.value} onClick={() => setPeriod(p.value)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${period === p.value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"}`}>
            {p.label}
          </button>
        ))}
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <TrendingDown className="h-4 w-4 text-purple-500" />
            <p className="text-muted-foreground text-sm">Total Written Off</p>
          </div>
          <p className="text-2xl font-bold text-red-600">£{totalWriteoff.toFixed(2)}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <AlertCircle className="h-4 w-4 text-orange-500" />
            <p className="text-muted-foreground text-sm">Write-off Invoices</p>
          </div>
          <p className="text-2xl font-bold text-foreground">{writeoffCount}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-muted-foreground text-sm mb-2">Avg per Invoice</p>
          <p className="text-2xl font-bold text-foreground">
            £{writeoffCount > 0 ? (totalWriteoff / writeoffCount).toFixed(2) : "0.00"}
          </p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-muted-foreground text-sm mb-2">All-Time Total</p>
          <p className="text-2xl font-bold text-purple-600">
            £{allWriteoffs.reduce((s, i) => s + (i.total || 0), 0).toFixed(2)}
          </p>
        </div>
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monthly breakdown */}
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="text-sm font-semibold text-foreground mb-1">Monthly Write-offs</h3>
          <p className="text-xs text-muted-foreground mb-4">Value written off per month in selected period</p>
          {monthlyChart.length === 0 ? (
            <p className="text-center text-muted-foreground text-sm py-8">No data for this period</p>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={monthlyChart}>
                <XAxis dataKey="label" tick={tickStyle} />
                <YAxis tick={tickStyle} tickFormatter={v => `£${v}`} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v, _, props) => [`£${Number(v).toFixed(2)} (${props.payload.count} inv)`, "Written Off"]} />
                <Bar dataKey="total" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Yearly comparison */}
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="text-sm font-semibold text-foreground mb-1">Year-on-Year Comparison</h3>
          <p className="text-xs text-muted-foreground mb-4">Total write-offs by calendar year (all time)</p>
          {yearlyChart.length === 0 ? (
            <p className="text-center text-muted-foreground text-sm py-8">No data</p>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={yearlyChart}>
                <XAxis dataKey="year" tick={tickStyle} />
                <YAxis tick={tickStyle} tickFormatter={v => `£${v}`} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v, _, props) => [`£${Number(v).toFixed(2)} (${props.payload.count} inv)`, "Written Off"]} />
                <Bar dataKey="total" radius={[4, 4, 0, 0]}>
                  {yearlyChart.map((entry, i) => (
                    <Cell key={i} fill={Number(entry.year) === thisYear ? "#ef4444" : "#8b5cf6"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
          {yearlyChart.length > 0 && (
            <div className="flex gap-4 mt-2">
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="inline-block w-3 h-3 rounded-sm bg-red-500" />This Year</span>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="inline-block w-3 h-3 rounded-sm bg-purple-500" />Previous Years</span>
            </div>
          )}
        </div>
      </div>

      {/* Top clients */}
      {topClients.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-4">
          <h3 className="text-sm font-semibold text-foreground mb-4">Top Clients by Write-off Value</h3>
          <div className="space-y-2">
            {topClients.map((c, i) => (
              <div key={c.name} className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground w-4 font-mono">{i + 1}</span>
                <span className="flex-1 text-sm text-foreground truncate">{c.name}</span>
                <span className="text-xs text-muted-foreground">{c.count} inv</span>
                <span className="text-sm font-semibold text-red-600 w-24 text-right">£{c.total.toFixed(2)}</span>
                <div className="w-24 h-1.5 bg-muted rounded-full overflow-hidden">
                  <div className="h-full bg-purple-500 rounded-full" style={{ width: `${(c.total / topClients[0].total) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Detail table */}
      {writeoffCount === 0 ? (
        <div className="bg-card border border-border rounded-xl p-8 text-center">
          <p className="text-muted-foreground">No write-off invoices found for this period.</p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-border">
            <h3 className="text-sm font-semibold text-foreground">{writeoffCount} Write-off Invoices</h3>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-muted border-b border-border">
              <tr>
                {[["invoice_number","Invoice #"],["client_id","Client"],["invoice_date","Invoice Date"],["due_date","Due Date"],["subtotal","Subtotal"],["vat_amount","VAT"],["total","Total"]].map(([f, l]) => (
                  <th key={f} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort(f)}>
                    {l} <SortIcon field={f} />
                  </th>
                ))}
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Notes</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map(inv => (
                <tr key={inv.id} onDoubleClick={() => navigate(`/invoices/${inv.id}`)} className="border-b border-border hover:bg-muted/50 transition-colors cursor-pointer">
                  <td className="px-4 py-3 font-mono text-xs font-medium text-foreground underline decoration-dotted">{inv.invoice_number}</td>
                  <td className="px-4 py-3 text-foreground">{getClientName(inv.client_id)}</td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">{inv.invoice_date || "-"}</td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">{inv.due_date || "-"}</td>
                  <td className="px-4 py-3 text-foreground">£{(inv.subtotal || 0).toFixed(2)}</td>
                  <td className="px-4 py-3 text-foreground">£{(inv.vat_amount || 0).toFixed(2)}</td>
                  <td className="px-4 py-3 font-semibold text-red-600">£{(inv.total || 0).toFixed(2)}</td>
                  <td className="px-4 py-3 text-muted-foreground text-xs max-w-xs truncate">{inv.notes || "-"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border bg-muted/50">
                <td colSpan={6} className="px-4 py-3 text-xs font-semibold text-muted-foreground text-right">Total Write-offs:</td>
                <td className="px-4 py-3 font-bold text-red-600">£{totalWriteoff.toFixed(2)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
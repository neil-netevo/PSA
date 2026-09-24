import { Fragment, useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Package, Users, TrendingUp, DollarSign, Search, ChevronDown, ChevronRight, Printer } from "lucide-react";
import { fetchAll } from "@/lib/fetchAll";
import { resolveUnitCost, getPreferredSupplierName } from "@/lib/supplierCost";

const fmt = (n) => `£${(n || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n) => `${(n || 0).toFixed(1)}%`;

function inPeriod(dateStr, range) {
  if (!dateStr || !range) return false;
  const d = new Date(dateStr);
  if (isNaN(d)) return false;
  return d >= range.start && d <= range.end;
}

export default function SuppliersReport({ range, periodLabel }) {
  const navigate = useNavigate();
  const [schedules, setSchedules] = useState([]);
  const [products, setProducts] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [clientFilter, setClientFilter] = useState("");
  const [dateField, setDateField] = useState("next_run_date"); // next_run_date | last_run_date | start_date
  const [expanded, setExpanded] = useState({});

  useEffect(() => {
    Promise.all([
      fetchAll("RecurringSchedule"),
      fetchAll("Product"),
      fetchAll("Client"),
    ]).then(([sched, prod, cl]) => {
      setSchedules(sched);
      setProducts(prod);
      setClients(cl);
      setLoading(false);
    });
  }, []);

  const clientName = (id) => clients.find(c => c.id === id)?.company_name || "—";
  const productById = (id) => products.find(p => p.id === id);

  // Only invoice-type schedules with line items
  const invoiceSchedules = useMemo(
    () => schedules.filter(s => s.reference_entity_type === "Invoice" && s.line_items && s.line_items.length > 0),
    [schedules]
  );

  // Apply date range filter on the chosen date field (fallback to start_date)
  const dateFiltered = useMemo(() => {
    if (!range) return invoiceSchedules;
    return invoiceSchedules.filter(s => {
      const primary = s[dateField];
      const fallback = s.start_date;
      return inPeriod(primary, range) || inPeriod(fallback, range);
    });
  }, [invoiceSchedules, range, dateField]);

  // Build rows: one per (schedule, line item)
  const rows = useMemo(() => {
    const out = [];
    for (const s of dateFiltered) {
      for (const item of s.line_items) {
        const qty = item.qty || item.quantity || 1;
        const sell = parseFloat(item.price ?? item.unit_price ?? 0) || 0;
        const prod = productById(item.product_id);
        const cost = resolveUnitCost(item, prod, { useLivePrice: s.keep_prices_updated });
        const lineSell = sell * qty;
        const lineCost = cost * qty;
        const margin = lineSell - lineCost;
        const marginPct = lineSell > 0 ? (margin / lineSell) * 100 : 0;
        out.push({
          key: `${s.id}_${item.product_id || item.description}`,
          product_id: item.product_id || null,
          productName: prod?.name || item.description || "Untitled item",
          supplier: getPreferredSupplierName(prod),
          sku: prod?.sku || "",
          client_id: s.client_id,
          clientName: clientName(s.client_id),
          scheduleName: s.name,
          scheduleId: s.id,
          frequency: s.frequency,
          isActive: s.is_active,
          qty,
          unitSell: sell,
          unitCost: cost,
          lineSell,
          lineCost,
          margin,
          marginPct,
          start_date: s.start_date,
          next_run_date: s.next_run_date,
          last_run_date: s.last_run_date,
        });
      }
    }
    return out;
  }, [dateFiltered, products, clients]);

  // Apply search + supplier + client filters
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(r => {
      if (supplierFilter && r.supplier !== supplierFilter) return false;
      if (clientFilter && r.client_id !== clientFilter) return false;
      if (q) {
        const hay = `${r.productName} ${r.clientName} ${r.scheduleName} ${r.sku} ${r.supplier}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, supplierFilter, clientFilter]);

  // Group by product
  const grouped = useMemo(() => {
    const map = {};
    for (const r of filteredRows) {
      const key = r.product_id || `__${r.productName}`;
      if (!map[key]) map[key] = { product_id: r.product_id, productName: r.productName, supplier: r.supplier, sku: r.sku, rows: [] };
      map[key].rows.push(r);
    }
    const groups = Object.values(map).map(g => {
      const totalSell = g.rows.reduce((s, r) => s + r.lineSell, 0);
      const totalCost = g.rows.reduce((s, r) => s + r.lineCost, 0);
      const totalMargin = totalSell - totalCost;
      const marginPct = totalSell > 0 ? (totalMargin / totalSell) * 100 : 0;
      const uniqueClients = new Set(g.rows.map(r => r.client_id)).size;
      return { ...g, totalSell, totalCost, totalMargin, marginPct, uniqueClients };
    });
    groups.sort((a, b) => b.totalSell - a.totalSell);
    return groups;
  }, [filteredRows]);

  // Grand totals
  const grand = useMemo(() => {
    const totalSell = filteredRows.reduce((s, r) => s + r.lineSell, 0);
    const totalCost = filteredRows.reduce((s, r) => s + r.lineCost, 0);
    const totalMargin = totalSell - totalCost;
    const marginPct = totalSell > 0 ? (totalMargin / totalSell) * 100 : 0;
    const uniqueClients = new Set(filteredRows.map(r => r.client_id)).size;
    const uniqueSchedules = new Set(filteredRows.map(r => r.scheduleId)).size;
    return { totalSell, totalCost, totalMargin, marginPct, uniqueClients, uniqueSchedules, rowCount: filteredRows.length };
  }, [filteredRows]);

  const supplierOptions = useMemo(
    () => [...new Set(rows.map(r => r.supplier).filter(s => s && s !== "—"))].sort(),
    [rows]
  );
  const clientOptions = useMemo(() => {
    const ids = new Set(rows.map(r => r.client_id));
    return clients.filter(c => ids.has(c.id)).sort((a, b) => a.company_name.localeCompare(b.company_name));
  }, [rows, clients]);

  const toggle = (key) => setExpanded(prev => ({ ...prev, [key]: !prev[key] }));

  if (loading) return <div className="flex items-center justify-center py-12"><div className="animate-spin h-8 w-8 border-b-2 border-primary rounded-full" /></div>;

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: "Products", value: grouped.length, icon: Package, color: "blue" },
          { label: "Clients", value: grand.uniqueClients, icon: Users, color: "purple" },
          { label: "Total Sell", value: fmt(grand.totalSell), icon: DollarSign, color: "green" },
          { label: "Total Cost", value: fmt(grand.totalCost), icon: DollarSign, color: "red" },
          { label: "Total Margin", value: `${fmt(grand.totalMargin)} (${pct(grand.marginPct)})`, icon: TrendingUp, color: grand.marginPct >= 30 ? "green" : "amber" },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-card border border-border rounded-xl p-3">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className={`text-lg font-bold mt-1 text-${color}-500`}>{value}</p>
              </div>
              <div className={`w-8 h-8 rounded-lg bg-${color}-50 dark:bg-${color}-900/20 flex items-center justify-center`}><Icon className={`h-4 w-4 text-${color}-500`} /></div>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-semibold text-foreground">Suppliers Report — Clients by Product (Recurring Schedules)</h3>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{periodLabel ? `Period: ${periodLabel}` : ""}</span>
            <button onClick={() => window.print()} className="text-xs px-2.5 py-1 rounded-lg border border-border bg-muted hover:bg-accent flex items-center gap-1 print:hidden">
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search product, client, supplier..."
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-border bg-muted text-foreground w-full" />
          </div>
          <select value={supplierFilter} onChange={e => setSupplierFilter(e.target.value)}
            className="rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
            <option value="">All Suppliers</option>
            {supplierOptions.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={clientFilter} onChange={e => setClientFilter(e.target.value)}
            className="rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
            <option value="">All Clients</option>
            {clientOptions.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
          </select>
          <select value={dateField} onChange={e => setDateField(e.target.value)}
            className="rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
            <option value="next_run_date">Filter by: Next Run</option>
            <option value="last_run_date">Filter by: Last Run</option>
            <option value="start_date">Filter by: Start Date</option>
          </select>
        </div>
        <p className="text-xs text-muted-foreground">{grand.rowCount} line items across {grand.uniqueSchedules} schedules · grouped by product</p>
      </div>

      {/* Grouped table */}
      {grouped.length === 0 ? (
        <div className="bg-card border border-border rounded-xl py-16 text-center">
          <Package className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No recurring schedule line items match the selected filters/period.</p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                <th className="px-4 py-2 text-left w-8"></th>
                <th className="px-4 py-2 text-left">Product / Supplier</th>
                <th className="px-4 py-2 text-left">SKU</th>
                <th className="px-4 py-2 text-right">Unit Cost</th>
                <th className="px-4 py-2 text-right">Unit Sell</th>
                <th className="px-4 py-2 text-right">Total Cost</th>
                <th className="px-4 py-2 text-right">Total Sell</th>
                <th className="px-4 py-2 text-right">Margin</th>
                <th className="px-4 py-2 text-right">Margin %</th>
                <th className="px-4 py-2 text-right">Clients</th>
              </tr>
            </thead>
            <tbody>
              {grouped.map(g => {
                const key = g.product_id || `__${g.productName}`;
                const isOpen = !!expanded[key];
                return (
                  <Fragment key={key}>
                    <tr className="border-b border-border bg-muted/30 hover:bg-muted/60 cursor-pointer" onClick={() => toggle(key)}>
                      <td className="px-4 py-2.5">
                        {isOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-foreground">{g.productName}</p>
                        <p className="text-xs text-muted-foreground">{g.supplier}</p>
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground text-xs font-mono">{g.sku || "—"}</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">{fmt(g.rows[0].unitCost)}</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">{fmt(g.rows[0].unitSell)}</td>
                      <td className="px-4 py-2.5 text-right font-medium text-red-500">{fmt(g.totalCost)}</td>
                      <td className="px-4 py-2.5 text-right font-medium text-green-600">{fmt(g.totalSell)}</td>
                      <td className={`px-4 py-2.5 text-right font-semibold ${g.marginPct >= 0 ? "text-green-600" : "text-red-500"}`}>{fmt(g.totalMargin)}</td>
                      <td className={`px-4 py-2.5 text-right font-semibold ${g.marginPct >= 30 ? "text-green-600" : g.marginPct >= 0 ? "text-amber-600" : "text-red-500"}`}>{pct(g.marginPct)}</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">{g.uniqueClients}</td>
                    </tr>
                    {isOpen && (
                      <Fragment>
                        <tr className="bg-background">
                          <td></td>
                          <td colSpan={9} className="px-4 pb-3 pt-1">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="text-muted-foreground border-b border-border">
                                  <th className="px-2 py-1.5 text-left">Client</th>
                                  <th className="px-2 py-1.5 text-left">Schedule</th>
                                  <th className="px-2 py-1.5 text-left">Freq</th>
                                  <th className="px-2 py-1.5 text-right">Qty</th>
                                  <th className="px-2 py-1.5 text-right">Line Cost</th>
                                  <th className="px-2 py-1.5 text-right">Line Sell</th>
                                  <th className="px-2 py-1.5 text-right">Margin</th>
                                  <th className="px-2 py-1.5 text-left">Start</th>
                                  <th className="px-2 py-1.5 text-left">Last Run</th>
                                  <th className="px-2 py-1.5 text-left">Next Run</th>
                                </tr>
                              </thead>
                              <tbody>
                                {g.rows.map(r => (
                                  <tr key={r.key} className="border-b border-border/50 hover:bg-muted/40">
                                    <td className="px-2 py-1.5 text-foreground cursor-pointer hover:text-primary hover:underline" onClick={(e) => { e.stopPropagation(); navigate(`/clients/${r.client_id}`); }}>{r.clientName}</td>
                                    <td className="px-2 py-1.5 text-muted-foreground">{r.scheduleName}</td>
                                    <td className="px-2 py-1.5 text-muted-foreground">{r.frequency}{!r.isActive ? " (paused)" : ""}</td>
                                    <td className="px-2 py-1.5 text-right">{r.qty}</td>
                                    <td className="px-2 py-1.5 text-right text-red-500">{fmt(r.lineCost)}</td>
                                    <td className="px-2 py-1.5 text-right text-green-600">{fmt(r.lineSell)}</td>
                                    <td className={`px-2 py-1.5 text-right font-medium ${r.marginPct >= 0 ? "text-green-600" : "text-red-500"}`}>{fmt(r.margin)}</td>
                                    <td className="px-2 py-1.5 text-muted-foreground">{r.start_date || "—"}</td>
                                    <td className="px-2 py-1.5 text-muted-foreground">{r.last_run_date || "—"}</td>
                                    <td className="px-2 py-1.5 text-muted-foreground">{r.next_run_date || "—"}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      </Fragment>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-muted/50 border-t border-border font-semibold text-sm">
                <td></td>
                <td className="px-4 py-2.5 text-muted-foreground" colSpan={4}>Grand Total ({grouped.length} products)</td>
                <td className="px-4 py-2.5 text-right text-red-600">{fmt(grand.totalCost)}</td>
                <td className="px-4 py-2.5 text-right text-green-600">{fmt(grand.totalSell)}</td>
                <td className="px-4 py-2.5 text-right text-green-700">{fmt(grand.totalMargin)}</td>
                <td className="px-4 py-2.5 text-right text-green-700">{pct(grand.marginPct)}</td>
                <td className="px-4 py-2.5 text-right text-muted-foreground">{grand.uniqueClients}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
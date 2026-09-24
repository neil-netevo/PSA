import { Fragment, useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Package, Users, CalendarClock, DollarSign, Search, ChevronDown, ChevronRight, Printer, AlertCircle } from "lucide-react";
import { fetchAll } from "@/lib/fetchAll";
import { resolveUnitCost, getPreferredSupplierName } from "@/lib/supplierCost";

const fmt = (n) => `£${(n || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function daysBetween(a, b) {
  const ms = new Date(b).setHours(0, 0, 0, 0) - new Date(a).setHours(0, 0, 0, 0);
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

export default function RecurringCostReport() {
  const navigate = useNavigate();
  const [schedules, setSchedules] = useState([]);
  const [products, setProducts] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [clientFilter, setClientFilter] = useState("");
  const [windowDays, setWindowDays] = useState("all"); // all | 7 | 14 | 30 | 60 | 90
  const [view, setView] = useState("schedule"); // schedule | product | supplier
  const [expanded, setExpanded] = useState({});
  const reportDate = new Date();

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

  // Active invoice-type schedules with line items
  const activeInvoiceSchedules = useMemo(
    () => schedules.filter(s => s.is_active && s.reference_entity_type === "Invoice" && s.line_items && s.line_items.length > 0),
    [schedules]
  );

  // Build one row per (schedule, line item) with the cost to fulfil the next renewal
  const rows = useMemo(() => {
    const out = [];
    for (const s of activeInvoiceSchedules) {
      const nextRun = s.next_run_date || s.start_date;
      const daysUntil = nextRun ? daysBetween(reportDate, nextRun) : null;
      for (const item of s.line_items) {
        const qty = item.qty || item.quantity || 1;
        const prod = productById(item.product_id);
        const cost = resolveUnitCost(item, prod, { useLivePrice: s.keep_prices_updated });
        const lineCost = cost * qty;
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
          nextRun,
          daysUntil,
          qty,
          unitCost: cost,
          lineCost,
        });
      }
    }
    return out;
  }, [activeInvoiceSchedules, products, clients]);

  // Apply window filter (schedules due within N days) + search + supplier + client
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(r => {
      if (windowDays !== "all") {
        if (r.daysUntil === null || r.daysUntil < 0 || r.daysUntil > parseInt(windowDays)) return false;
      }
      if (supplierFilter && r.supplier !== supplierFilter) return false;
      if (clientFilter && r.client_id !== clientFilter) return false;
      if (q) {
        const hay = `${r.productName} ${r.clientName} ${r.scheduleName} ${r.sku} ${r.supplier}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, windowDays, supplierFilter, clientFilter, search]);

  // Grand totals
  const grand = useMemo(() => {
    const totalCost = filteredRows.reduce((s, r) => s + r.lineCost, 0);
    const uniqueClients = new Set(filteredRows.map(r => r.client_id)).size;
    const uniqueSchedules = new Set(filteredRows.map(r => r.scheduleId)).size;
    const uniqueProducts = new Set(filteredRows.map(r => r.product_id || r.productName)).size;
    const dueSchedules = new Set(filteredRows.filter(r => r.daysUntil !== null && r.daysUntil >= 0).map(r => r.scheduleId)).size;
    const earliest = filteredRows.reduce((min, r) => (r.daysUntil !== null && r.daysUntil < min) ? r.daysUntil : min, Infinity);
    return { totalCost, uniqueClients, uniqueSchedules, uniqueProducts, dueSchedules, earliest: earliest === Infinity ? null : earliest };
  }, [filteredRows]);

  // Grouping for product / supplier views
  const grouped = useMemo(() => {
    if (view === "schedule") return null;
    const keyFn = view === "product"
      ? (r) => r.product_id || `__${r.productName}`
      : (r) => r.supplier || "—";
    const map = {};
    for (const r of filteredRows) {
      const k = keyFn(r);
      if (!map[k]) map[k] = { key: k, label: view === "product" ? r.productName : k, sku: r.sku, supplier: r.supplier, rows: [] };
      map[k].rows.push(r);
    }
    const groups = Object.values(map).map(g => {
      const totalCost = g.rows.reduce((s, r) => s + r.lineCost, 0);
      const totalQty = g.rows.reduce((s, r) => s + r.qty, 0);
      const uniqueClients = new Set(g.rows.map(r => r.client_id)).size;
      return { ...g, totalCost, totalQty, uniqueClients };
    });
    groups.sort((a, b) => b.totalCost - a.totalCost);
    return groups;
  }, [filteredRows, view]);

  // Schedule view: aggregate per schedule
  const scheduleRows = useMemo(() => {
    const map = {};
    for (const r of filteredRows) {
      if (!map[r.scheduleId]) map[r.scheduleId] = { scheduleId: r.scheduleId, scheduleName: r.scheduleName, client_id: r.client_id, clientName: r.clientName, frequency: r.frequency, nextRun: r.nextRun, daysUntil: r.daysUntil, items: [] };
      map[r.scheduleId].items.push(r);
    }
    return Object.values(map).sort((a, b) => (a.daysUntil ?? Infinity) - (b.daysUntil ?? Infinity));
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
      <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800/50 rounded-xl p-3 flex items-start gap-2">
        <AlertCircle className="h-4 w-4 text-blue-600 flex-shrink-0 mt-0.5" />
        <p className="text-xs text-blue-700 dark:text-blue-300">
          Shows the product cost to fulfil each active recurring schedule's <strong>next renewal</strong>, projected from the report creation date ({reportDate.toLocaleDateString("en-GB")}) until each schedule's next run date. Costs use line-item cost price (falling back to product cost price).
        </p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: "Fulfilment Cost (Next Cycle)", value: fmt(grand.totalCost), icon: DollarSign, color: "red" },
          { label: "Schedules Due", value: grand.dueSchedules, icon: CalendarClock, color: "blue" },
          { label: "Products to Procure", value: grand.uniqueProducts, icon: Package, color: "purple" },
          { label: "Clients", value: grand.uniqueClients, icon: Users, color: "green" },
          { label: "Earliest Renewal", value: grand.earliest === null ? "—" : grand.earliest === 0 ? "Today" : `in ${grand.earliest}d`, icon: CalendarClock, color: "amber" },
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
          <h3 className="text-sm font-semibold text-foreground">Recurring Schedule Fulfilment Cost</h3>
          <div className="flex items-center gap-2">
            <button onClick={() => window.print()} className="text-xs px-2.5 py-1 rounded-lg border border-border bg-muted hover:bg-accent flex items-center gap-1 print:hidden">
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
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
          <select value={windowDays} onChange={e => setWindowDays(e.target.value)}
            className="rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
            <option value="all">All upcoming renewals</option>
            <option value="7">Due within 7 days</option>
            <option value="14">Due within 14 days</option>
            <option value="30">Due within 30 days</option>
            <option value="60">Due within 60 days</option>
            <option value="90">Due within 90 days</option>
          </select>
          <div className="flex bg-muted rounded-lg p-0.5">
            <button onClick={() => setView("schedule")} className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${view === "schedule" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>By Schedule</button>
            <button onClick={() => setView("product")} className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${view === "product" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>By Product</button>
            <button onClick={() => setView("supplier")} className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${view === "supplier" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>By Supplier</button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{filteredRows.length} line items across {grand.uniqueSchedules} schedules</p>
      </div>

      {filteredRows.length === 0 ? (
        <div className="bg-card border border-border rounded-xl py-16 text-center">
          <Package className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No active recurring schedules match the selected filters.</p>
        </div>
      ) : view === "schedule" ? (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                <th className="px-4 py-2 text-left w-8"></th>
                <th className="px-4 py-2 text-left">Client</th>
                <th className="px-4 py-2 text-left">Schedule</th>
                <th className="px-4 py-2 text-left">Frequency</th>
                <th className="px-4 py-2 text-right">Next Renewal</th>
                <th className="px-4 py-2 text-right">Days Until</th>
                <th className="px-4 py-2 text-right">Products</th>
                <th className="px-4 py-2 text-right">Fulfilment Cost</th>
              </tr>
            </thead>
            <tbody>
              {scheduleRows.map(s => {
                const cost = s.items.reduce((sum, r) => sum + r.lineCost, 0);
                const isOpen = !!expanded[s.scheduleId];
                return (
                  <Fragment key={s.scheduleId}>
                    <tr className="border-b border-border hover:bg-muted/50 cursor-pointer" onClick={() => toggle(s.scheduleId)}>
                      <td className="px-4 py-2.5">
                        {isOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-foreground cursor-pointer hover:text-primary hover:underline" onClick={(e) => { e.stopPropagation(); navigate(`/clients/${s.client_id}`); }}>{s.clientName}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{s.scheduleName}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{s.frequency}</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">{s.nextRun || "—"}</td>
                      <td className={`px-4 py-2.5 text-right font-medium ${s.daysUntil === null ? "text-muted-foreground" : s.daysUntil <= 7 ? "text-red-500" : s.daysUntil <= 30 ? "text-amber-600" : "text-foreground"}`}>{s.daysUntil === null ? "—" : s.daysUntil === 0 ? "Today" : `${s.daysUntil}d`}</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">{s.items.length}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-red-500">{fmt(cost)}</td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-background">
                        <td></td>
                        <td colSpan={7} className="px-4 pb-3 pt-1">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="text-muted-foreground border-b border-border">
                                <th className="px-2 py-1.5 text-left">Product</th>
                                <th className="px-2 py-1.5 text-left">Supplier</th>
                                <th className="px-2 py-1.5 text-left">SKU</th>
                                <th className="px-2 py-1.5 text-right">Qty</th>
                                <th className="px-2 py-1.5 text-right">Unit Cost</th>
                                <th className="px-2 py-1.5 text-right">Line Cost</th>
                              </tr>
                            </thead>
                            <tbody>
                              {s.items.map(r => (
                                <tr key={r.key} className="border-b border-border/50 hover:bg-muted/40">
                                  <td className="px-2 py-1.5 text-foreground">{r.productName}</td>
                                  <td className="px-2 py-1.5 text-muted-foreground">{r.supplier}</td>
                                  <td className="px-2 py-1.5 text-muted-foreground font-mono">{r.sku || "—"}</td>
                                  <td className="px-2 py-1.5 text-right">{r.qty}</td>
                                  <td className="px-2 py-1.5 text-right text-muted-foreground">{fmt(r.unitCost)}</td>
                                  <td className="px-2 py-1.5 text-right text-red-500">{fmt(r.lineCost)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-muted/50 border-t border-border font-semibold text-sm">
                <td></td>
                <td className="px-4 py-2.5 text-muted-foreground" colSpan={6}>Total Fulfilment Cost ({scheduleRows.length} schedules)</td>
                <td className="px-4 py-2.5 text-right text-red-600">{fmt(grand.totalCost)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                <th className="px-4 py-2 text-left w-8"></th>
                <th className="px-4 py-2 text-left">{view === "product" ? "Product / Supplier" : "Supplier"}</th>
                {view === "product" && <th className="px-4 py-2 text-left">SKU</th>}
                <th className="px-4 py-2 text-right">Total Qty</th>
                <th className="px-4 py-2 text-right">Total Cost</th>
                <th className="px-4 py-2 text-right">Clients</th>
                <th className="px-4 py-2 text-right">Schedules</th>
              </tr>
            </thead>
            <tbody>
              {grouped.map(g => {
                const isOpen = !!expanded[g.key];
                const scheduleCount = new Set(g.rows.map(r => r.scheduleId)).size;
                return (
                  <Fragment key={g.key}>
                    <tr className="border-b border-border bg-muted/30 hover:bg-muted/60 cursor-pointer" onClick={() => toggle(g.key)}>
                      <td className="px-4 py-2.5">
                        {isOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-foreground">{g.label}</p>
                        {view === "product" && <p className="text-xs text-muted-foreground">{g.supplier}</p>}
                      </td>
                      {view === "product" && <td className="px-4 py-2.5 text-muted-foreground text-xs font-mono">{g.sku || "—"}</td>}
                      <td className="px-4 py-2.5 text-right font-medium">{g.totalQty}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-red-500">{fmt(g.totalCost)}</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">{g.uniqueClients}</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">{scheduleCount}</td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-background">
                        <td></td>
                        <td colSpan={view === "product" ? 6 : 5} className="px-4 pb-3 pt-1">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="text-muted-foreground border-b border-border">
                                <th className="px-2 py-1.5 text-left">Client</th>
                                <th className="px-2 py-1.5 text-left">Schedule</th>
                                <th className="px-2 py-1.5 text-left">Next Renewal</th>
                                <th className="px-2 py-1.5 text-right">Qty</th>
                                <th className="px-2 py-1.5 text-right">Line Cost</th>
                              </tr>
                            </thead>
                            <tbody>
                              {g.rows.map(r => (
                                <tr key={r.key} className="border-b border-border/50 hover:bg-muted/40">
                                  <td className="px-2 py-1.5 text-foreground cursor-pointer hover:text-primary hover:underline" onClick={(e) => { e.stopPropagation(); navigate(`/clients/${r.client_id}`); }}>{r.clientName}</td>
                                  <td className="px-2 py-1.5 text-muted-foreground">{r.scheduleName}</td>
                                  <td className="px-2 py-1.5 text-muted-foreground">{r.nextRun || "—"}{r.daysUntil !== null ? ` (${r.daysUntil === 0 ? "today" : r.daysUntil + "d"})` : ""}</td>
                                  <td className="px-2 py-1.5 text-right">{r.qty}</td>
                                  <td className="px-2 py-1.5 text-right text-red-500">{fmt(r.lineCost)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-muted/50 border-t border-border font-semibold text-sm">
                <td></td>
                <td className="px-4 py-2.5 text-muted-foreground" colSpan={view === "product" ? 3 : 2}>Total Fulfilment Cost ({grouped.length} {view === "product" ? "products" : "suppliers"})</td>
                <td className="px-4 py-2.5 text-right text-muted-foreground"></td>
                <td className="px-4 py-2.5 text-right text-red-600">{fmt(grand.totalCost)}</td>
                <td className="px-4 py-2.5 text-right text-muted-foreground" colSpan={2}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
import { useState, useEffect, useRef, useMemo } from "react";
import CompanyScopeSwitch, { useCompanyScope } from "@/components/clickit/CompanyScopeSwitch";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { BarChart2, TrendingUp, Ticket, DollarSign, LineChart, AlertCircle, Printer } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { loadFinancialYearConfig, getFinancialYearRanges, DEFAULT_FY_CONFIG } from "@/lib/financialYear";
import ReportGenerator from "@/components/reports/ReportGenerator";
import ManagedClientReport from "@/components/reports/ManagedClientReport";
import ContractPerformanceReport from "@/components/reports/ContractPerformanceReport";
import AcronisReport from "@/components/reports/AcronisReport";
import RecurringRevenueReport from "@/components/reports/RecurringRevenueReport";
import SuppliersReport from "@/components/reports/SuppliersReport";
import RecurringCostReport from "@/components/reports/RecurringCostReport";
import RevenueForecastReport from "@/components/reports/RevenueForecastReport";
import AgedDebtorsReport from "@/pages/AgedDebtors";
import WriteoffReport from "@/components/reports/WriteoffReport";
import ProfitAndLossReport from "@/components/reports/ProfitAndLossReport";
import TicketVolumeReport from "@/components/reports/TicketVolumeReport";
import ScheduledReportsTab from "@/components/reports/ScheduledReportsTab";
import CancelledInvoicesReport from "@/components/reports/CancelledInvoicesReport";
import ActivityReport from "@/components/reports/ActivityReport";
import BusinessStatusReport from "@/components/reports/BusinessStatusReport";
import { fetchAll } from "@/lib/fetchAll";
import { resolveUnitCost } from "@/lib/supplierCost";
import { formatDate } from "@/lib/utils";
import { currentTicketType, loadTicketTypeAliases } from "@/hooks/useTicketTypes";

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4"];

const PERIODS = [
  { label: "1 Day", value: "1d" },
  { label: "Last Week", value: "lastweek" },
  { label: "1 Week", value: "1w" },
  { label: "Last Month", value: "lastmonth" },
  { label: "1 Month", value: "1m" },
  { label: "This Month", value: "thismonth" },
  { label: "This Quarter", value: "quarter" },
  { label: "6 Months", value: "6m" },
  { label: "1 Year", value: "1y" },
  { label: "Last Year", value: "lastyear" },
  { label: "This FY", value: "this_financial_year" },
  { label: "Last FY", value: "last_financial_year" },
  { label: "Custom", value: "custom" },
];

function getPeriodRange(period, fyConfig = DEFAULT_FY_CONFIG) {
  const now = new Date();
  const start = new Date();
  switch (period) {
    case "1d": start.setDate(now.getDate() - 1); break;
    case "1w": start.setDate(now.getDate() - 7); break;
    case "1m": start.setMonth(now.getMonth() - 1); break;
    case "thismonth": start.setDate(1); start.setHours(0,0,0,0); break;
    case "quarter": start.setMonth(Math.floor(now.getMonth() / 3) * 3); start.setDate(1); start.setHours(0,0,0,0); break;
    case "6m": start.setMonth(now.getMonth() - 6); break;
    case "1y": start.setFullYear(now.getFullYear() - 1); break;
    case "lastweek": {
      const dayOfWeek = now.getDay();
      const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const thisMonday = new Date(now); thisMonday.setDate(now.getDate() - diffToMonday); thisMonday.setHours(0,0,0,0);
      const lastMonday = new Date(thisMonday); lastMonday.setDate(thisMonday.getDate() - 7);
      const lastSunday = new Date(thisMonday); lastSunday.setDate(thisMonday.getDate() - 1); lastSunday.setHours(23,59,59,999);
      return { start: lastMonday, end: lastSunday };
    }
    case "lastmonth": {
      const firstOfPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1); firstOfPrevMonth.setHours(0,0,0,0);
      const lastOfPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0); lastOfPrevMonth.setHours(23,59,59,999);
      return { start: firstOfPrevMonth, end: lastOfPrevMonth };
    }
    case "lastyear":
      start.setFullYear(now.getFullYear() - 1, 0, 1); start.setHours(0,0,0,0);
      const end = new Date(now.getFullYear() - 1, 11, 31, 23, 59, 59);
      return { start, end };
    case "this_financial_year": {
      const { thisFY } = getFinancialYearRanges(now, fyConfig);
      return { start: thisFY.start, end: thisFY.end };
    }
    case "last_financial_year": {
      const { lastFY } = getFinancialYearRanges(now, fyConfig);
      return { start: lastFY.start, end: lastFY.end };
    }
    default: start.setDate(now.getDate() - 7);
  }
  return { start, end: now };
}

function inPeriod(dateStr, range) {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  return d >= range.start && d <= range.end;
}

export default function Reports() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("overview");
  // ClickIT / Netevo / Both: filters every report on this page (remembered on this computer).
  const { scope: companyScope, setScope: setCompanyScope, match: companyMatch } = useCompanyScope();
  const [period, setPeriod] = useState("1m");
  const [salesAll, setSales] = useState([]);
  const sales = useMemo(() => salesAll.filter(companyMatch), [salesAll, companyScope]);
  const [invoicesAll, setInvoices] = useState([]);
  const invoices = useMemo(() => invoicesAll.filter(companyMatch), [invoicesAll, companyScope]);
  const [ticketsAll, setTickets] = useState([]);
  const tickets = useMemo(() => ticketsAll.filter(companyMatch), [ticketsAll, companyScope]);
  const [contractsAll, setContracts] = useState([]);
  const contracts = useMemo(() => contractsAll.filter(companyMatch), [contractsAll, companyScope]);
  const [expenses, setExpenses] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(false);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [partsOrders, setPartsOrders] = useState([]);
  const [quotesAll, setQuotes] = useState([]);
  const quotes = useMemo(() => quotesAll.filter(companyMatch), [quotesAll, companyScope]);
  const [topSellerSort, setTopSellerSort] = useState("qty");
  const [topSellerView, setTopSellerView] = useState("product"); // "product" | "category"
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [invoiceProductFilter, setInvoiceProductFilter] = useState("");
  const [salesProductFilter, setSalesProductFilter] = useState("");
  const [salesCategoryFilter, setSalesCategoryFilter] = useState("");
  const [salesSubCategoryFilter, setSalesSubCategoryFilter] = useState("");
  const [salesSubSubCategoryFilter, setSalesSubSubCategoryFilter] = useState("");
  const [salesVendorFilter, setSalesVendorFilter] = useState("");
  const [salesProductTypeFilter, setSalesProductTypeFilter] = useState("");
  const [salesClientFilter, setSalesClientFilter] = useState("");
  const [showYoYComparison, setShowYoYComparison] = useState(false);
  const [showVatInc, setShowVatInc] = useState(() => localStorage.getItem("reports_vat_inc") !== "false");
  const [loadedTabs, setLoadedTabs] = useState({});
  const [tabLoading, setTabLoading] = useState(false);
  const [fyConfig, setFyConfig] = useState({ ...DEFAULT_FY_CONFIG });
  const [customStart, setCustomStart] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().split("T")[0]; });
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().split("T")[0]);

  useEffect(() => { loadFinancialYearConfig(base44).then(setFyConfig); }, []);
  // Renamed ticket types: re-render once the old → new names are known.
  const [, setTicketTypeAliasesLoaded] = useState(false);
  useEffect(() => { loadTicketTypeAliases().then(() => setTicketTypeAliasesLoaded(true)); }, []);

  const toggleVat = () => {
    const next = !showVatInc;
    setShowVatInc(next);
    localStorage.setItem("reports_vat_inc", String(next));
  };

  // Returns the correct revenue figure from an invoice based on VAT preference
  const invoiceValue = (inv) => showVatInc ? (inv.total || 0) : (inv.subtotal || (inv.total || 0) - (inv.vat_amount || 0));

  const TAB_DATA_NEEDS = {
    overview:       ["invoices", "tickets", "expenses", "products"],
    sales:          ["invoices", "products", "categories", "clients"],
    salespaid:      ["invoices", "products", "categories", "clients"],
    invoices:       ["invoices", "products"],
    tickets:        ["tickets"],
    ticketvolume:   [],
    profitability:  ["invoices", "expenses", "clients", "partsorders"],
    pnl:            ["invoices", "products", "partsorders", "expenses"],
    recurring:      ["contracts", "clients"],
    suppliers:      [],
    fulfillcost:    [],
    forecast:       ["invoices", "contracts"],
    topsellers:     ["invoices", "products", "categories"],
    debtors:        [],
    writeoffs:      [],
    security:       [],
    managed:        [],
    builder:        [],
    contracts:      ["contracts", "products", "clients"],
    expenses:       ["expenses", "invoices", "products", "partsorders"],
    activity:       ["tickets", "quotes", "partsorders", "clients", "sales", "invoices"],
  };

  const LOADERS = {
    invoices:  () => fetchAll("Invoice", "-invoice_date"),
    sales:     () => fetchAll("Sale", "-created_date"),
    tickets:   () => fetchAll("Ticket", "-created_date"),
    contracts: () => fetchAll("Contract", "-updated_date"),
    expenses:  () => fetchAll("Expense", "-expense_date"),
    clients:   () => fetchAll("Client", "-company_name"),
    products:  () => fetchAll("Product", "-name"),
    categories:  () => fetchAll("ProductCategory", "-name"),
    partsorders: () => fetchAll("PartsOrder", "-ordered_date"),
    quotes:     () => fetchAll("Quote", "-quote_date"),
  };

  const SETTERS = {
    invoices:   setInvoices,
    sales:      setSales,
    tickets:    setTickets,
    contracts:  setContracts,
    expenses:   setExpenses,
    clients:    setClients,
    products:   setProducts,
    categories:  setCategories,
    partsorders: setPartsOrders,
    quotes:     setQuotes,
  };

  const loadedTabsRef = useRef({});

  const loadTab = async (t) => {
    const needs = TAB_DATA_NEEDS[t] || [];
    const missing = needs.filter(k => !loadedTabsRef.current[k]);
    if (missing.length === 0) { setLoading(false); return; }
    setTabLoading(true);
    try {
      // Load sequentially with a delay between each to avoid rate limit bursts
      for (const k of missing) {
        if (loadedTabsRef.current[k]) continue;
        try {
          const result = await LOADERS[k]();
          SETTERS[k](result);
          loadedTabsRef.current[k] = true;
          setLoadedTabs(prev => ({ ...prev, [k]: true }));
        } catch (err) {
          if (err?.message?.includes('Rate limit')) {
            // Progressive backoff: 3s, 6s, 10s — retry up to 3 times
            let success = false;
            for (let attempt = 0; attempt < 3 && !success; attempt++) {
              await new Promise(r => setTimeout(r, [3000, 6000, 10000][attempt]));
              try {
                const result = await LOADERS[k]();
                SETTERS[k](result);
                loadedTabsRef.current[k] = true;
                setLoadedTabs(prev => ({ ...prev, [k]: true }));
                success = true;
              } catch (retryErr) {
                if (!retryErr?.message?.includes('Rate limit') || attempt === 2) throw retryErr;
              }
            }
          } else {
            throw err;
          }
        }
      }
    } finally {
      setTabLoading(false);
      setLoading(false);
    }
  };

  // Load overview first, then the current tab
  useEffect(() => {
    loadTab("overview").then(async () => {
      if (tab !== "overview") {
        return loadTab(tab);
      }
    });
  }, []);
  useEffect(() => {
    // Skip on initial mount — handled by the overview chain above
    if (!loadedTabsRef.current["invoices"] && !loadedTabsRef.current["tickets"]) return;
    loadTab(tab);
  }, [tab]);

  const range = period === "custom" && customStart && customEnd
    ? { start: new Date(customStart + "T00:00:00"), end: new Date(customEnd + "T23:59:59") }
    : getPeriodRange(period, fyConfig);
  const periodLabel = period === "custom" && customStart && customEnd
    ? `${formatDate(customStart)} to ${formatDate(customEnd)}`
    : (PERIODS.find(p => p.value === period)?.label || "Custom");

  // Get previous year range for comparison
  const getPreviousYearRange = (currentRange) => {
    const prevStart = new Date(currentRange.start);
    prevStart.setFullYear(prevStart.getFullYear() - 1);
    const prevEnd = new Date(currentRange.end);
    prevEnd.setFullYear(prevEnd.getFullYear() - 1);
    return { start: prevStart, end: prevEnd };
  };

  const prevYearRange = showYoYComparison ? getPreviousYearRange(range) : null;

  // Apply period filter
  const filteredSales = sales.filter(s => inPeriod(s.created_date, range));
  const filteredInvoices = invoices.filter(i => inPeriod(i.invoice_date, range));
  const filteredTickets = tickets.filter(t => inPeriod(t.created_date, range));
  const filteredExpenses = expenses.filter(e => inPeriod(e.expense_date, range));
  // Parts orders: count cost when received (or ordered if not yet received), exclude cancelled/draft
  const filteredPartsOrders = partsOrders.filter(po => {
    if (["draft", "cancelled"].includes(po.status)) return false;
    const dateToUse = po.received_date || po.ordered_date;
    return inPeriod(dateToUse, range);
  });
  const totalPartsOrderCost = filteredPartsOrders.reduce((s, po) => s + (po.total_cost || 0), 0);

  // Activity report data
  const activityNewTickets = filteredTickets;
  const activityResolvedTickets = tickets.filter(t => t.resolved_date && inPeriod(t.resolved_date, range));
  const activityNewQuotes = quotes.filter(q => inPeriod(q.quote_date, range));
  const activityEposSales = filteredSales;
  const activityNewClients = clients.filter(c => {
    if (c.status === "Prospect") return false; // not customers yet
    if (!inPeriod(c.created_date, range)) return false;
    const name = (c.company_name || "").toLowerCase();
    if (name.includes("till") && name.includes("register")) return false;
    if (/^till\d*\s*register$/i.test(name.trim())) return false;
    return true;
  });
  const activityClientMap = Object.fromEntries(clients.map(c => [c.id, c]));
  const activityNewInvoices = filteredInvoices.filter(i => !["EPOS", "Sale"].includes(i.source_type));
  const activityPayments = invoices
    .filter(i => !["EPOS", "Sale"].includes(i.source_type))
    .flatMap(inv => (inv.payments || []).map(p => ({
      id: `${inv.id}_${p.payment_date}_${p.amount}`,
      invoice_id: inv.id,
      invoice_number: inv.invoice_number,
      client_id: inv.client_id,
      payment_date: p.payment_date,
      amount: parseFloat(p.amount) || 0,
      payment_type: p.payment_type || "Other",
      invoice_status: inv.status,
    })))
    .filter(p => inPeriod(p.payment_date, range))
    .sort((a, b) => new Date(b.payment_date) - new Date(a.payment_date));

  // Previous year data for comparison
  const prevYearInvoices = showYoYComparison && prevYearRange ? invoices.filter(i => inPeriod(i.invoice_date, prevYearRange)) : [];
  const prevYearPayments = showYoYComparison && prevYearRange ? 
    invoices.flatMap(inv => (inv.payments || []).map(p => ({ ...p, invoice_id: inv.id })))
      .filter(p => inPeriod(p.payment_date, prevYearRange)) : [];

  // Build chart buckets based on period
  const buildTimeSeries = (items, dateField, valueField, customRange = null) => {
    const r = customRange || range;
    const days = Math.round((r.end - r.start) / (1000 * 60 * 60 * 24));
    if (days <= 7) {
      return Array.from({ length: days + 1 }, (_, i) => {
        const d = new Date(r.start); d.setDate(d.getDate() + i);
        const key = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
        const dayItems = items.filter(s => new Date(s[dateField]).toDateString() === d.toDateString());
        return { date: key, total: dayItems.reduce((sum, s) => sum + (s[valueField] || 0), 0) };
      });
    } else if (days <= 62) {
      return Array.from({ length: Math.ceil(days / 7) }, (_, i) => {
        const wStart = new Date(r.start); wStart.setDate(wStart.getDate() + i * 7);
        const wEnd = new Date(wStart); wEnd.setDate(wEnd.getDate() + 6);
        const key = wStart.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
        const wItems = items.filter(s => { const d = new Date(s[dateField]); return d >= wStart && d <= wEnd; });
        return { date: key, total: wItems.reduce((sum, s) => sum + (s[valueField] || 0), 0) };
      });
    } else {
      const months = [];
      const cur = new Date(r.start.getFullYear(), r.start.getMonth(), 1);
      while (cur <= r.end) {
        const mEnd = new Date(cur.getFullYear(), cur.getMonth() + 1, 0);
        const key = cur.toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
        const mItems = items.filter(s => { const d = new Date(s[dateField]); return d >= cur && d <= mEnd; });
        months.push({ date: key, total: mItems.reduce((sum, s) => sum + (s[valueField] || 0), 0) });
        cur.setMonth(cur.getMonth() + 1);
      }
      return months;
    }
  };

  // Daily sales from invoice payments (flatten all payment records)
  const allPayments = invoices.flatMap(inv =>
    (inv.payments || []).map(p => ({
      payment_date: p.payment_date,
      amount: parseFloat(p.amount) || 0,
      payment_type: p.payment_type || "Other",
    }))
  ).filter(p => inPeriod(p.payment_date, range));

  // Inject vatAdjustedTotal so buildTimeSeries can use a single valueField
  const invoicesWithAdjustedTotal = invoices.map(i => ({ ...i, _vatTotal: invoiceValue(i) }));
  const filteredInvoicesAdj = filteredInvoices.map(i => ({ ...i, _vatTotal: invoiceValue(i) }));

  const dailySalesData = buildTimeSeries(
    invoicesWithAdjustedTotal.filter(i => inPeriod(i.invoice_date, range) && ["Paid","Sent","Partial","New","Overdue"].includes(i.status)),
    "invoice_date",
    "_vatTotal"
  );

  // Payment type breakdown from invoice payments
  const paymentTypeTotals = allPayments.reduce((acc, p) => {
    acc[p.payment_type] = (acc[p.payment_type] || 0) + p.amount;
    return acc;
  }, {});
  const payByTypeFromInvoices = Object.entries(paymentTypeTotals)
    .map(([name, value]) => ({ name, value }))
    .filter(d => d.value > 0)
    .sort((a, b) => b.value - a.value);

  // Top sellers from invoice line items
  const invoiceItemCounts = {};
  const invoiceItemRevenue = {};
  filteredInvoices.forEach(inv => {
    (inv.items || []).forEach(item => {
      const key = item.product_id || item.name || item.description;
      if (!key) return;
      invoiceItemCounts[key] = (invoiceItemCounts[key] || 0) + (item.qty || item.quantity || 1);
      invoiceItemRevenue[key] = (invoiceItemRevenue[key] || 0) + ((item.price || item.unit_price || 0) * (item.qty || item.quantity || 1));
    });
  });
  const topSellersFromInvoices = Object.entries(invoiceItemCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 50)
    .map(([key, qty], idx) => {
      const prod = products.find(p => p.id === key);
      return {
        rank: idx + 1,
        id: key,
        name: prod?.name || key,
        sku: prod?.sku || "",
        qty,
        revenue: invoiceItemRevenue[key] || 0
      };
    });

  const last7 = dailySalesData;

  const invByStatus = ["Draft", "Sent", "Paid", "Overdue", "Partial"].map(s => ({
    name: s, value: filteredInvoices.filter(i => i.status === s).length
  })).filter(d => d.value > 0);

  const tickByType = ["Managed Services", "Break/Fix Onsite", "Workshop Repair", "Internal IT", "Projects"].map(currentTicketType).map(t => ({
    name: t.split(" ")[0], count: filteredTickets.filter(tk => tk.ticket_type === t).length
  }));



  const totalRevenue = filteredInvoices.filter(i => ["Paid", "Sent", "Partial", "New", "Overdue"].includes(i.status)).reduce((s, i) => s + invoiceValue(i), 0);
  const prevYearTotalRevenue = prevYearInvoices.filter(i => ["Paid", "Sent", "Partial", "New", "Overdue"].includes(i.status)).reduce((s, i) => s + invoiceValue(i), 0);
  const totalSales = filteredSales.reduce((s, sale) => s + (sale.total || 0), 0);
  const openInvoices = invoices.filter(i => ["Sent", "Overdue", "Partial"].includes(i.status)).reduce((s, i) => s + (invoiceValue(i) - (i.amount_paid || 0)), 0);
  const resolvedTickets = filteredTickets.filter(t => t.resolved_date).length;

  // YoY comparison metrics
  const revenueChange = prevYearTotalRevenue > 0 ? ((totalRevenue - prevYearTotalRevenue) / prevYearTotalRevenue * 100) : 0;
  const revenueChangeFormatted = revenueChange >= 0 ? `+${revenueChange.toFixed(1)}%` : `${revenueChange.toFixed(1)}%`;

  // Financial & Reporting Metrics
  const totalExpenses = filteredExpenses.reduce((s, e) => s + (e.amount || 0), 0);
  const netProfit = totalRevenue - totalExpenses - totalPartsOrderCost;
  const profitMargin = totalRevenue ? ((netProfit / totalRevenue) * 100).toFixed(1) : 0;
  
  // Recurring Revenue (MRR from active contracts)
  const activeContracts = contracts.filter(c => c.status === "Active");
  const mrr = activeContracts.reduce((s, c) => {
    if (c.billing_period === "Monthly") return s + (c.value || 0);
    if (c.billing_period === "Quarterly") return s + (c.value || 0) / 3;
    if (c.billing_period === "Annually") return s + (c.value || 0) / 12;
    return s;
  }, 0);
  const arr = mrr * 12;
  
  // Profitability by Client (revenue minus invoice line item costs and recorded expenses)
  const getInvCogs = (inv) => (inv.items || []).reduce((s, item) => {
    const qty = item.qty || item.quantity || 1;
    const unitCost = resolveUnitCost(item, products.find(p => p.id === item.product_id));
    return s + unitCost * qty;
  }, 0);

  const profitByClient = clients.map(c => {
    const clientInvoices = filteredInvoices.filter(i => i.client_id === c.id && i.status === "Paid");
    const clientRevenue = clientInvoices.reduce((s, i) => s + invoiceValue(i), 0);
    const clientCogs = clientInvoices.reduce((s, i) => s + getInvCogs(i), 0);
    const clientExpenses = filteredExpenses.filter(e => {
      const invoiceWithExpense = filteredInvoices.find(inv => inv.id === e.invoice_id);
      return invoiceWithExpense && invoiceWithExpense.client_id === c.id;
    }).reduce((s, e) => s + (e.amount || 0), 0);
    return {
      id: c.id,
      name: c.company_name,
      revenue: clientRevenue,
      expenses: clientExpenses + clientCogs,
      profit: clientRevenue - clientExpenses - clientCogs
    };
  }).filter(d => d.revenue > 0).sort((a, b) => b.profit - a.profit).slice(0, 5);

  // Financial Forecast (30, 60, 90 days)
  const forecastRevenue = (days) => {
    const avgDailyRevenue = totalRevenue / 7; // Based on last 7 days in sales
    const projectedMonthly = (mrr || totalSales / 12);
    return projectedMonthly * (days / 30);
  };

  const tooltipStyle = { background: "hsl(0 0% 100%)", border: "1px solid hsl(214 32% 85%)", borderRadius: 8, color: "#333" };
  const tickStyle = { fill: "hsl(215 16% 47%)", fontSize: 11 };

  if (loading && tabLoading) return <div className="flex items-center justify-center h-full"><div className="animate-spin h-8 w-8 border-b-2 border-primary rounded-full" /></div>;

  return (
    <div className="p-6 space-y-6 pb-32 printable-report">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><BarChart2 className="h-6 w-6 text-primary" /> Reports</h1>
        <div className="flex items-center gap-3 flex-wrap print:hidden">
          <CompanyScopeSwitch scope={companyScope} setScope={setCompanyScope} />
          <button
            onClick={toggleVat}
            className="text-xs px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted transition-colors font-medium text-muted-foreground"
          >
            {showVatInc ? "Inc. VAT" : "Ex. VAT"}
          </button>
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <input type="checkbox" checked={showYoYComparison} onChange={e => setShowYoYComparison(e.target.checked)} className="rounded" />
            <span>Compare to Last Year</span>
          </label>
          {tabLoading && <div className="animate-spin h-4 w-4 border-b-2 border-primary rounded-full" />}
          <button
            onClick={() => window.print()}
            className="text-xs px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted transition-colors font-medium text-foreground flex items-center gap-1.5 print:hidden"
            title="Print or save as PDF"
          >
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </button>
          <div className="flex gap-1 flex-wrap print:hidden items-center">
            {PERIODS.map(p => (
              <button key={p.value} onClick={() => setPeriod(p.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${period === p.value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"}`}>
                {p.label}
              </button>
            ))}
            {period === "custom" && (
              <div className="flex items-center gap-1.5 ml-1">
                <input type="date" value={customStart} onChange={e => setCustomStart(e.target.value)} className="rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8" />
                <span className="text-xs text-muted-foreground">to</span>
                <input type="date" value={customEnd} onChange={e => setCustomEnd(e.target.value)} className="rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8" />
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
         {[
           { 
             label: `Total Revenue (${showVatInc ? "Inc. VAT" : "Ex. VAT"})`, 
             value: `£${totalRevenue.toFixed(2)}`, 
             subValue: showYoYComparison ? `£${prevYearTotalRevenue.toFixed(2)} (${revenueChangeFormatted})` : null,
             icon: TrendingUp, 
             color: revenueChange >= 0 ? "green" : "red" 
           },
           { label: "Total Expenses", value: `£${totalExpenses.toFixed(2)}`, icon: DollarSign, color: "red" },
           { label: "Net Profit", value: `£${netProfit.toFixed(2)}`, icon: LineChart, color: netProfit >= 0 ? "green" : "red" },
           { label: "Profit Margin", value: `${profitMargin}%`, icon: BarChart2, color: profitMargin >= 20 ? "green" : "yellow" },
           { label: "Outstanding", value: `£${openInvoices.toFixed(2)}`, icon: AlertCircle, color: openInvoices > 0 ? "red" : "green" },
           { label: "Tickets (Open)", value: filteredTickets.filter(t => !t.resolved_date).length, icon: Ticket, color: "blue" },
         ].map(({ label, value, subValue, icon: Icon, color }) => (
           <div key={label} className="bg-card border border-border rounded-xl p-3">
             <div className="flex flex-col">
               <p className="text-muted-foreground text-xs">{label}</p>
               <p className={`text-lg font-bold mt-1 text-${color}-500`}>{value}</p>
               {subValue && <p className={`text-xs mt-0.5 ${subValue.includes('+') ? 'text-green-600' : 'text-red-600'}`}>{subValue}</p>}
             </div>
           </div>
         ))}
       </div>

      <div className="flex gap-1 border-b border-border overflow-x-auto print:hidden">
         {[["overview", "Overview"], ["activity", "📊 Activity"], ["managed", "Managed Client Report"], ["builder", "Report Builder"], ["contracts", "Contract Performance"], ["sales", "Sales - Inv"], ["salespaid", "Sales - Paid"], ["invoices", "Invoices"], ["tickets", "Tickets"], ["ticketvolume", "Ticket Volume"], ["pnl", "💰 P&L"], ["profitability", "Profitability"], ["recurring", "Recurring Revenue"], ["suppliers", "📦 Suppliers"], ["fulfillcost", "🧾 Fulfilment Cost"], ["forecast", "Forecast"], ["expenses", "Expenses"], ["topsellers", "Top Sellers"], ["debtors", "Aged Debtors"], ["writeoffs", "Write-offs"], ["cancelled", "❌ Cancelled Invoices"], ["security", "🔵 Security & Backup"], ["scheduled", "⏰ Scheduled"], ["businesscheck", "🏢 Business Status"]].map(([k, l]) => (
           <button key={k} onClick={() => setTab(k)}
             className={`px-4 py-2 text-sm transition-colors border-b-2 whitespace-nowrap ${tab === k ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{l}</button>
         ))}
       </div>

       {tabLoading && (
         <div className="flex items-center justify-center py-16">
           <div className="animate-spin h-8 w-8 border-b-2 border-primary rounded-full" />
         </div>
       )}

       {!tabLoading && tab === "overview" && (
         <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
           <div className="bg-card border border-border rounded-xl p-4">
             <h3 className="text-sm font-semibold text-foreground mb-4">Quick Summary</h3>
             <div className="space-y-3 text-sm">
               <p className="text-muted-foreground">Select a tab above to view detailed analytics or use the Report Builder to create custom reports from all your data.</p>
               <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-900/50 rounded-lg p-3 mt-4">
                 <p className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-2">Report Builder Features:</p>
                 <ul className="text-xs text-blue-600 dark:text-blue-300 space-y-1">
                   <li>• Create ad-hoc reports from any data source</li>
                   <li>• Customize columns and apply filters</li>
                   <li>• Add headers with company branding</li>
                   <li>• Configure footers with payment details & disclaimers</li>
                   <li>• Save templates for reuse</li>
                   <li>• Export to PDF</li>
                 </ul>
               </div>
             </div>
           </div>
           <div className="bg-card border border-border rounded-xl p-4">
             <h3 className="text-sm font-semibold text-foreground mb-4">Key Metrics</h3>
             <div className="space-y-2 text-sm">
               <div className="flex justify-between"><span className="text-muted-foreground">Total Revenue:</span><span className="font-semibold">£{totalRevenue.toFixed(2)}</span></div>
               <div className="flex justify-between"><span className="text-muted-foreground">Net Profit:</span><span className="font-semibold">£{netProfit.toFixed(2)}</span></div>
               <div className="flex justify-between"><span className="text-muted-foreground">Open Tickets:</span><span className="font-semibold">{tickets.filter(t => !t.resolved_date).length}</span></div>
               <div className="flex justify-between"><span className="text-muted-foreground">Outstanding Invoices:</span><span className="font-semibold">£{openInvoices.toFixed(2)}</span></div>
             </div>
           </div>
         </div>
       )}

       {!tabLoading && tab === "managed" && <ManagedClientReport />}
       {!tabLoading && tab === "activity" && (
         <ActivityReport
           newTickets={activityNewTickets}
           resolvedTickets={activityResolvedTickets}
           newQuotes={activityNewQuotes}
           eposSales={activityEposSales}
           partsOrders={filteredPartsOrders}
           newClients={activityNewClients}
           clientMap={activityClientMap}
           newInvoices={activityNewInvoices}
           payments={activityPayments}
           periodLabel={periodLabel}
         />
       )}
       {!tabLoading && tab === "builder" && <ReportGenerator />}
       {!tabLoading && tab === "contracts" && <ContractPerformanceReport contracts={contracts} products={products} clients={clients} />}

      {!tabLoading && tab === "sales" && (() => {
         // Derive cascading category options (3 levels)
         // Only show top-level categories (no parent_id) in the first dropdown
         const topLevelCategoryIds = new Set(categories.filter(c => !c.parent_id).map(c => c.id));
         const allCategoryOptions = [...new Set(products.map(p => {
           const c = categories.find(c => c.id === p.category_id);
           if (!c) return null;
           // Walk up to find the top-level ancestor
           let cur = c;
           while (cur.parent_id) { cur = categories.find(cc => cc.id === cur.parent_id) || cur; if (!cur.parent_id) break; }
           return topLevelCategoryIds.has(cur.id) ? cur.name : null;
         }).filter(Boolean))].sort();
         // Sub-categories: children of the selected top-level category (from ProductCategory hierarchy)
         const selectedTopCat = salesCategoryFilter ? categories.find(c => c.name === salesCategoryFilter && !c.parent_id) : null;
         const subCategoryEntities = selectedTopCat ? categories.filter(c => c.parent_id === selectedTopCat.id) : [];
         // Also include product sub_category field values for products in the selected top-level category
         const subCatProductsForField = salesCategoryFilter
           ? products.filter(p => {
               let cat = categories.find(c => c.id === p.category_id);
               while (cat) { if (cat.name === salesCategoryFilter) return true; cat = cat.parent_id ? categories.find(c => c.id === cat.parent_id) : null; }
               return false;
             })
           : products;
         // Merge: use ProductCategory children names + product.sub_category values
         const allSubCategoryOptions = [...new Set([
           ...subCategoryEntities.map(c => c.name),
           ...subCatProductsForField.map(p => p.sub_category).filter(Boolean)
         ])].sort();

         // Sub-sub-categories: children of selected sub-category entity OR product.sub_sub_category
         const selectedSubCatEntity = salesSubCategoryFilter ? categories.find(c => c.name === salesSubCategoryFilter) : null;
         const subSubCategoryEntities = selectedSubCatEntity ? categories.filter(c => c.parent_id === selectedSubCatEntity.id) : [];
         const subSubCatProductsForField = salesSubCategoryFilter
           ? subCatProductsForField.filter(p => {
               const cat = categories.find(c => c.id === p.category_id);
               return cat?.name === salesSubCategoryFilter || p.sub_category === salesSubCategoryFilter;
             })
           : subCatProductsForField;
         const allSubSubCategoryOptions = [...new Set([
           ...subSubCategoryEntities.map(c => c.name),
           ...subSubCatProductsForField.map(p => p.sub_sub_category).filter(Boolean)
         ])].sort();

         const allVendorOptions = [...new Set(products.flatMap(p => [p.vendor, p.supplier].filter(Boolean)))].sort();
         const allProductTypeOptions = [...new Set(products.map(p => p.product_type).filter(Boolean))].sort();
         const allClientOptions = clients.filter(c => filteredInvoices.some(i => i.client_id === c.id)).sort((a,b) => a.company_name.localeCompare(b.company_name));

         // Build product options for sales filter
         const salesProductOptions = [];
         const seenSalesProdKeys = new Set();
         filteredInvoices.forEach(inv => {
           (inv.items || []).forEach(item => {
             const prod = products.find(p => p.id === item.product_id);
             const key = item.product_id || item.name || item.description;
             const typeVal = prod?.product_type || item.type || "";
             if (!key || seenSalesProdKeys.has(key)) return;
             seenSalesProdKeys.add(key);
             salesProductOptions.push({ key, label: prod?.name || item.name || item.description || key, type: typeVal });
           });
         });
         salesProductOptions.sort((a, b) => a.label.localeCompare(b.label));

         // Filter invoices by all selected filters
         const salesFilteredInvoices = filteredInvoices.filter(inv => {
           // Client filter
           if (salesClientFilter && inv.client_id !== salesClientFilter) return false;
           // Item-level filters
           const items = inv.items || [];
           if (!salesProductFilter && !salesCategoryFilter && !salesSubCategoryFilter && !salesVendorFilter && !salesProductTypeFilter) return true;
           return items.some(item => {
             const prod = products.find(p => p.id === item.product_id);
             const key = item.product_id || item.name || item.description;
             if (salesProductFilter && key !== salesProductFilter) return false;
             if (salesProductTypeFilter && (prod?.product_type || item.product_type || "") !== salesProductTypeFilter) return false;
             if (salesCategoryFilter) {
                // Match if the product's category or any ancestor matches the selected top-level category name
                let cat = categories.find(c => c.id === prod?.category_id);
                let matched = false;
                while (cat) {
                  if (cat.name === salesCategoryFilter) { matched = true; break; }
                  cat = cat.parent_id ? categories.find(c => c.id === cat.parent_id) : null;
                }
                if (!matched) return false;
              }
             if (salesSubCategoryFilter && (prod?.sub_category || "") !== salesSubCategoryFilter) return false;
             if (salesSubSubCategoryFilter && (prod?.sub_sub_category || "") !== salesSubSubCategoryFilter) return false;
             if (salesVendorFilter && prod?.vendor !== salesVendorFilter && prod?.supplier !== salesVendorFilter) return false;
             return true;
           });
         });

         const clearSalesFilters = () => { setSalesProductFilter(""); setSalesCategoryFilter(""); setSalesSubCategoryFilter(""); setSalesSubSubCategoryFilter(""); setSalesVendorFilter(""); setSalesProductTypeFilter(""); setSalesClientFilter(""); };
         const hasSalesFilters = salesProductFilter || salesCategoryFilter || salesSubCategoryFilter || salesSubSubCategoryFilter || salesVendorFilter || salesProductTypeFilter || salesClientFilter;

         // Rebuild payments for filtered invoices
         const filteredPayments = salesFilteredInvoices.flatMap(inv =>
           (inv.payments || []).map(p => ({
             payment_date: p.payment_date,
             amount: parseFloat(p.amount) || 0,
             payment_type: p.payment_type || "Other",
           }))
         ).filter(p => inPeriod(p.payment_date, range));

         const filteredPayTypeTotals = filteredPayments.reduce((acc, p) => {
           acc[p.payment_type] = (acc[p.payment_type] || 0) + p.amount;
           return acc;
         }, {});
         const filteredPayByType = Object.entries(filteredPayTypeTotals)
           .map(([name, value]) => ({ name, value }))
           .filter(d => d.value > 0)
           .sort((a, b) => b.value - a.value);

         const filteredSalesChartData = buildTimeSeries(
            salesFilteredInvoices.map(i => ({ ...i, _vatTotal: invoiceValue(i) })).filter(i => ["Paid","Sent","Partial","New","Overdue"].includes(i.status)),
            "invoice_date",
            "_vatTotal"
          );

         // Previous year sales data for comparison
          const prevYearSalesChartData = showYoYComparison && prevYearRange ? buildTimeSeries(
            prevYearInvoices.map(i => ({ ...i, _vatTotal: invoiceValue(i) })).filter(i => ["Paid","Sent","Partial","New","Overdue"].includes(i.status)),
            "invoice_date",
            "_vatTotal",
            prevYearRange
          ) : null;

         // Merge current + prev year data into single array for side-by-side bars
         const mergedSalesChartData = prevYearSalesChartData
           ? filteredSalesChartData.map((item, i) => ({
               date: item.date,
               thisYear: item.total,
               lastYear: prevYearSalesChartData[i]?.total ?? 0,
             }))
           : filteredSalesChartData.map(item => ({ date: item.date, thisYear: item.total }));

         const thisYear = new Date().getFullYear();

         // Summary totals for filtered data — match totalRevenue calculation
          const filteredTotal = salesFilteredInvoices.filter(i => ["Paid","Sent","Partial","New","Overdue"].includes(i.status)).reduce((s,i) => s + invoiceValue(i), 0);
           const filteredPaid = salesFilteredInvoices.filter(i => ["Paid","Partial"].includes(i.status)).reduce((s,i) => s + (i.amount_paid||0), 0);

         return (
         <div className="space-y-4">
           {/* Filters Panel */}
           <div className="bg-card border border-border rounded-xl p-4 space-y-3">
             <div className="flex items-center justify-between">
               <h3 className="text-sm font-semibold text-foreground">Filters</h3>
               {hasSalesFilters && <button onClick={clearSalesFilters} className="text-xs text-primary hover:underline">Clear all</button>}
             </div>
             <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2">
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Category</label>
                 <select value={salesCategoryFilter} onChange={e => { setSalesCategoryFilter(e.target.value); setSalesSubCategoryFilter(""); setSalesSubSubCategoryFilter(""); }}
                   className="w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
                   <option value="">All</option>
                   {allCategoryOptions.map(c => <option key={c} value={c}>{c}</option>)}
                 </select>
               </div>
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Sub-Category</label>
                 <select value={salesSubCategoryFilter} onChange={e => { setSalesSubCategoryFilter(e.target.value); setSalesSubSubCategoryFilter(""); }}
                   className={`w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8 ${!salesCategoryFilter && allSubCategoryOptions.length === 0 ? "opacity-50" : ""}`}>
                   <option value="">All</option>
                   {allSubCategoryOptions.map(c => <option key={c} value={c}>{c}</option>)}
                 </select>
               </div>
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Sub-Sub-Category</label>
                 <select value={salesSubSubCategoryFilter} onChange={e => setSalesSubSubCategoryFilter(e.target.value)}
                   className={`w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8 ${!salesSubCategoryFilter && allSubSubCategoryOptions.length === 0 ? "opacity-50" : ""}`}>
                   <option value="">All</option>
                   {allSubSubCategoryOptions.map(c => <option key={c} value={c}>{c}</option>)}
                 </select>
               </div>
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Product Type</label>
                 <select value={salesProductTypeFilter} onChange={e => setSalesProductTypeFilter(e.target.value)}
                   className="w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
                   <option value="">All</option>
                   {allProductTypeOptions.map(t => <option key={t} value={t}>{t}</option>)}
                 </select>
               </div>
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Vendor / Supplier</label>
                 <select value={salesVendorFilter} onChange={e => setSalesVendorFilter(e.target.value)}
                   className="w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
                   <option value="">All</option>
                   {allVendorOptions.map(v => <option key={v} value={v}>{v}</option>)}
                 </select>
               </div>
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Product</label>
                 <select value={salesProductFilter} onChange={e => setSalesProductFilter(e.target.value)}
                   className="w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
                   <option value="">All</option>
                   {salesProductOptions.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
                 </select>
               </div>
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Client</label>
                 <select value={salesClientFilter} onChange={e => setSalesClientFilter(e.target.value)}
                   className="w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
                   <option value="">All</option>
                   {allClientOptions.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                 </select>
               </div>
             </div>
             {hasSalesFilters && (
               <div className="flex gap-4 pt-1 text-xs text-muted-foreground border-t border-border">
                 <span><span className="font-medium text-foreground">{salesFilteredInvoices.length}</span> invoices matched</span>
                 <span>Total: <span className="font-medium text-green-600">£{filteredTotal.toFixed(2)}</span></span>
                 <span>Paid: <span className="font-medium text-primary">£{filteredPaid.toFixed(2)}</span></span>
               </div>
             )}
           </div>
           <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
             <div className="bg-card border border-border rounded-xl p-4">
               <h3 className="text-sm font-semibold text-foreground mb-1">Payments Received</h3>
               <p className="text-xs text-muted-foreground mb-4">
                 Based on invoice payments · {periodLabel}
                 {showYoYComparison && <span className="ml-2 text-blue-600 font-medium">vs same period last year</span>}
               </p>
               {showYoYComparison && (
                 <div className="flex gap-4 mb-3">
                   <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="inline-block w-3 h-3 rounded-sm bg-primary" />{thisYear}</span>
                   <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="inline-block w-3 h-3 rounded-sm bg-primary/40" />{thisYear - 1}</span>
                 </div>
               )}
               <ResponsiveContainer width="100%" height={200}>
                 <BarChart data={mergedSalesChartData}>
                   <XAxis dataKey="date" tick={tickStyle} />
                   <YAxis tick={tickStyle} tickFormatter={v => `£${v}`} />
                   <Tooltip contentStyle={tooltipStyle} formatter={(v, name) => [`£${Number(v).toFixed(2)}`, name === "thisYear" ? thisYear : thisYear - 1]} />
                   <Bar dataKey="thisYear" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} name="thisYear" />
                   {showYoYComparison && <Bar dataKey="lastYear" fill="hsl(var(--primary) / 0.4)" radius={[4, 4, 0, 0]} name="lastYear" />}
                 </BarChart>
               </ResponsiveContainer>
             </div>
             <div className="bg-card border border-border rounded-xl p-4">
               <h3 className="text-sm font-semibold text-foreground mb-1">Payments by Method</h3>
               <p className="text-xs text-muted-foreground mb-4">From invoice payment records</p>
               {filteredPayByType.length === 0 ? (
                 <p className="text-muted-foreground text-sm text-center py-12">No payment data for this period</p>
               ) : (
                 <ResponsiveContainer width="100%" height={200}>
                   <PieChart>
                     <Pie data={filteredPayByType} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                       {filteredPayByType.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                     </Pie>
                     <Tooltip formatter={v => [`£${v.toFixed(2)}`, ""]} />
                   </PieChart>
                 </ResponsiveContainer>
               )}
             </div>
           </div>
         </div>
         );
       })()}

      {!tabLoading && tab === "salespaid" && (() => {
         // Derive cascading category options (3 levels)
         const topLevelCategoryIds = new Set(categories.filter(c => !c.parent_id).map(c => c.id));
         const allCategoryOptions = [...new Set(products.map(p => {
           const c = categories.find(c => c.id === p.category_id);
           if (!c) return null;
           let cur = c;
           while (cur.parent_id) { cur = categories.find(cc => cc.id === cur.parent_id) || cur; if (!cur.parent_id) break; }
           return topLevelCategoryIds.has(cur.id) ? cur.name : null;
         }).filter(Boolean))].sort();
         const selectedTopCat = salesCategoryFilter ? categories.find(c => c.name === salesCategoryFilter && !c.parent_id) : null;
         const subCategoryEntities = selectedTopCat ? categories.filter(c => c.parent_id === selectedTopCat.id) : [];
         const subCatProductsForField = salesCategoryFilter
           ? products.filter(p => {
               let cat = categories.find(c => c.id === p.category_id);
               while (cat) { if (cat.name === salesCategoryFilter) return true; cat = cat.parent_id ? categories.find(c => c.id === cat.parent_id) : null; }
               return false;
             })
           : products;
         const allSubCategoryOptions = [...new Set([
           ...subCategoryEntities.map(c => c.name),
           ...subCatProductsForField.map(p => p.sub_category).filter(Boolean)
         ])].sort();

         const selectedSubCatEntity = salesSubCategoryFilter ? categories.find(c => c.name === salesSubCategoryFilter) : null;
         const subSubCategoryEntities = selectedSubCatEntity ? categories.filter(c => c.parent_id === selectedSubCatEntity.id) : [];
         const subSubCatProductsForField = salesSubCategoryFilter
           ? subCatProductsForField.filter(p => {
               const cat = categories.find(c => c.id === p.category_id);
               return cat?.name === salesSubCategoryFilter || p.sub_category === salesSubCategoryFilter;
             })
           : subCatProductsForField;
         const allSubSubCategoryOptions = [...new Set([
           ...subSubCategoryEntities.map(c => c.name),
           ...subSubCatProductsForField.map(p => p.sub_sub_category).filter(Boolean)
         ])].sort();

         const allVendorOptions = [...new Set(products.flatMap(p => [p.vendor, p.supplier].filter(Boolean)))].sort();
         const allProductTypeOptions = [...new Set(products.map(p => p.product_type).filter(Boolean))].sort();
         const allClientOptions = clients.filter(c => filteredInvoices.some(i => i.client_id === c.id)).sort((a,b) => a.company_name.localeCompare(b.company_name));

         // Build product options for sales filter
         const salesProductOptions = [];
         const seenSalesProdKeys = new Set();
         filteredInvoices.forEach(inv => {
           (inv.items || []).forEach(item => {
             const prod = products.find(p => p.id === item.product_id);
             const key = item.product_id || item.name || item.description;
             const typeVal = prod?.product_type || item.type || "";
             if (!key || seenSalesProdKeys.has(key)) return;
             seenSalesProdKeys.add(key);
             salesProductOptions.push({ key, label: prod?.name || item.name || item.description || key, type: typeVal });
           });
         });
         salesProductOptions.sort((a, b) => a.label.localeCompare(b.label));

         // Filter ALL invoices (not pre-filtered by date) — PAID STATUS ONLY
          // Use payment records to determine if payment fell in the selected period
          const paidInvoicesBase = invoices.filter(inv => {
            if (inv.status !== "Paid") return false;
            // Must have at least one payment in the selected period
            const hasPaymentInRange = (inv.payments || []).some(p => inPeriod(p.payment_date, range));
            // Fallback: if no payment records, check invoice_date in range
            const noPayments = !inv.payments || inv.payments.length === 0;
            if (!hasPaymentInRange && !(noPayments && inPeriod(inv.invoice_date, range))) return false;
            return true;
          });

          const salesFilteredInvoices = paidInvoicesBase.filter(inv => {
            if (salesClientFilter && inv.client_id !== salesClientFilter) return false;
            const items = inv.items || [];
            if (!salesProductFilter && !salesCategoryFilter && !salesSubCategoryFilter && !salesVendorFilter && !salesProductTypeFilter) return true;
            return items.some(item => {
              const prod = products.find(p => p.id === item.product_id);
              const key = item.product_id || item.name || item.description;
              if (salesProductFilter && key !== salesProductFilter) return false;
              if (salesProductTypeFilter && (prod?.product_type || item.product_type || "") !== salesProductTypeFilter) return false;
              if (salesCategoryFilter) {
                 let cat = categories.find(c => c.id === prod?.category_id);
                 let matched = false;
                 while (cat) {
                   if (cat.name === salesCategoryFilter) { matched = true; break; }
                   cat = cat.parent_id ? categories.find(c => c.id === cat.parent_id) : null;
                 }
                 if (!matched) return false;
               }
              if (salesSubCategoryFilter && (prod?.sub_category || "") !== salesSubCategoryFilter) return false;
              if (salesSubSubCategoryFilter && (prod?.sub_sub_category || "") !== salesSubSubCategoryFilter) return false;
              if (salesVendorFilter && prod?.vendor !== salesVendorFilter && prod?.supplier !== salesVendorFilter) return false;
              return true;
            });
          });

         const clearSalesFilters = () => { setSalesProductFilter(""); setSalesCategoryFilter(""); setSalesSubCategoryFilter(""); setSalesSubSubCategoryFilter(""); setSalesVendorFilter(""); setSalesProductTypeFilter(""); setSalesClientFilter(""); };
         const hasSalesFilters = salesProductFilter || salesCategoryFilter || salesSubCategoryFilter || salesSubSubCategoryFilter || salesVendorFilter || salesProductTypeFilter || salesClientFilter;

         // Rebuild payments for filtered invoices
         const filteredPayments = salesFilteredInvoices.flatMap(inv =>
           (inv.payments || []).map(p => ({
             payment_date: p.payment_date,
             amount: parseFloat(p.amount) || 0,
             payment_type: p.payment_type || "Other",
           }))
         ).filter(p => inPeriod(p.payment_date, range));

         const filteredPayTypeTotals = filteredPayments.reduce((acc, p) => {
           acc[p.payment_type] = (acc[p.payment_type] || 0) + p.amount;
           return acc;
         }, {});
         const filteredPayByType = Object.entries(filteredPayTypeTotals)
           .map(([name, value]) => ({ name, value }))
           .filter(d => d.value > 0)
           .sort((a, b) => b.value - a.value);

         // Build chart data bucketed by payment date
         const paidPaymentRows = salesFilteredInvoices.flatMap(inv => {
           const pmts = (inv.payments || []).filter(p => inPeriod(p.payment_date, range));
           if (pmts.length > 0) return pmts.map(p => ({ invoice_date: p.payment_date, _vatTotal: parseFloat(p.amount) || 0 }));
           // fallback: use invoice_date and full value
           return [{ invoice_date: inv.invoice_date, _vatTotal: invoiceValue(inv) }];
         });
         const filteredSalesChartData = buildTimeSeries(paidPaymentRows, "invoice_date", "_vatTotal");

         const prevYearSalesChartData = showYoYComparison && prevYearRange ? buildTimeSeries(
            invoices.filter(i => i.status === "Paid" && inPeriod(i.invoice_date, prevYearRange)).map(i => ({ ...i, _vatTotal: invoiceValue(i) })),
            "invoice_date",
            "_vatTotal",
            prevYearRange
          ) : null;

         const mergedSalesChartData = prevYearSalesChartData
           ? filteredSalesChartData.map((item, i) => ({
               date: item.date,
               thisYear: item.total,
               lastYear: prevYearSalesChartData[i]?.total ?? 0,
             }))
           : filteredSalesChartData.map(item => ({ date: item.date, thisYear: item.total }));

         const thisYear = new Date().getFullYear();

         const filteredTotal = salesFilteredInvoices.reduce((s, i) => {
           const pmts = (i.payments || []).filter(p => inPeriod(p.payment_date, range));
           if (pmts.length > 0) return s + pmts.reduce((a, p) => a + (parseFloat(p.amount) || 0), 0);
           return s + invoiceValue(i);
         }, 0);

         return (
         <div className="space-y-4">
           {/* Filters Panel */}
           <div className="bg-card border border-border rounded-xl p-4 space-y-3">
             <div className="flex items-center justify-between">
               <h3 className="text-sm font-semibold text-foreground">Filters</h3>
               {hasSalesFilters && <button onClick={clearSalesFilters} className="text-xs text-primary hover:underline">Clear all</button>}
             </div>
             <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2">
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Category</label>
                 <select value={salesCategoryFilter} onChange={e => { setSalesCategoryFilter(e.target.value); setSalesSubCategoryFilter(""); setSalesSubSubCategoryFilter(""); }}
                   className="w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
                   <option value="">All</option>
                   {allCategoryOptions.map(c => <option key={c} value={c}>{c}</option>)}
                 </select>
               </div>
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Sub-Category</label>
                 <select value={salesSubCategoryFilter} onChange={e => { setSalesSubCategoryFilter(e.target.value); setSalesSubSubCategoryFilter(""); }}
                   className={`w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8 ${!salesCategoryFilter && allSubCategoryOptions.length === 0 ? "opacity-50" : ""}`}>
                   <option value="">All</option>
                   {allSubCategoryOptions.map(c => <option key={c} value={c}>{c}</option>)}
                 </select>
               </div>
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Sub-Sub-Category</label>
                 <select value={salesSubSubCategoryFilter} onChange={e => setSalesSubSubCategoryFilter(e.target.value)}
                   className={`w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8 ${!salesSubCategoryFilter && allSubSubCategoryOptions.length === 0 ? "opacity-50" : ""}`}>
                   <option value="">All</option>
                   {allSubSubCategoryOptions.map(c => <option key={c} value={c}>{c}</option>)}
                 </select>
               </div>
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Product Type</label>
                 <select value={salesProductTypeFilter} onChange={e => setSalesProductTypeFilter(e.target.value)}
                   className="w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
                   <option value="">All</option>
                   {allProductTypeOptions.map(t => <option key={t} value={t}>{t}</option>)}
                 </select>
               </div>
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Vendor / Supplier</label>
                 <select value={salesVendorFilter} onChange={e => setSalesVendorFilter(e.target.value)}
                   className="w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
                   <option value="">All</option>
                   {allVendorOptions.map(v => <option key={v} value={v}>{v}</option>)}
                 </select>
               </div>
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Product</label>
                 <select value={salesProductFilter} onChange={e => setSalesProductFilter(e.target.value)}
                   className="w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
                   <option value="">All</option>
                   {salesProductOptions.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
                 </select>
               </div>
               <div>
                 <label className="text-xs text-muted-foreground block mb-1">Client</label>
                 <select value={salesClientFilter} onChange={e => setSalesClientFilter(e.target.value)}
                   className="w-full rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1.5 h-8">
                   <option value="">All</option>
                   {allClientOptions.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                 </select>
               </div>
             </div>
             {hasSalesFilters && (
               <div className="flex gap-4 pt-1 text-xs text-muted-foreground border-t border-border">
                 <span><span className="font-medium text-foreground">{salesFilteredInvoices.length}</span> paid invoices matched</span>
                 <span>Total: <span className="font-medium text-green-600">£{filteredTotal.toFixed(2)}</span></span>
               </div>
             )}
           </div>
           <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
             <div className="bg-card border border-border rounded-xl p-4">
               <h3 className="text-sm font-semibold text-foreground mb-1">Paid Invoices</h3>
               <p className="text-xs text-muted-foreground mb-4">
                 Only invoices with status = Paid · {periodLabel}
                 {showYoYComparison && <span className="ml-2 text-blue-600 font-medium">vs same period last year</span>}
               </p>
               {showYoYComparison && (
                 <div className="flex gap-4 mb-3">
                   <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="inline-block w-3 h-3 rounded-sm bg-primary" />{thisYear}</span>
                   <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="inline-block w-3 h-3 rounded-sm bg-primary/40" />{thisYear - 1}</span>
                 </div>
               )}
               <ResponsiveContainer width="100%" height={200}>
                 <BarChart data={mergedSalesChartData}>
                   <XAxis dataKey="date" tick={tickStyle} />
                   <YAxis tick={tickStyle} tickFormatter={v => `£${v}`} />
                   <Tooltip contentStyle={tooltipStyle} formatter={(v, name) => [`£${Number(v).toFixed(2)}`, name === "thisYear" ? thisYear : thisYear - 1]} />
                   <Bar dataKey="thisYear" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} name="thisYear" />
                   {showYoYComparison && <Bar dataKey="lastYear" fill="hsl(var(--primary) / 0.4)" radius={[4, 4, 0, 0]} name="lastYear" />}
                 </BarChart>
               </ResponsiveContainer>
             </div>
             <div className="bg-card border border-border rounded-xl p-4">
               <h3 className="text-sm font-semibold text-foreground mb-1">Payment Methods</h3>
               <p className="text-xs text-muted-foreground mb-4">From paid invoices in this period</p>
               {filteredPayByType.length === 0 ? (
                 <p className="text-muted-foreground text-sm text-center py-12">No payment data for this period</p>
               ) : (
                 <ResponsiveContainer width="100%" height={200}>
                   <PieChart>
                     <Pie data={filteredPayByType} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                       {filteredPayByType.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                     </Pie>
                     <Tooltip formatter={v => [`£${v.toFixed(2)}`, ""]} />
                   </PieChart>
                 </ResponsiveContainer>
               )}
             </div>
           </div>
         </div>
         );
       })()}

      {!tabLoading && tab === "invoices" && (() => {
         // Build unique product list from all invoices for the filter dropdown (use type field like throughout app)
         const invoiceProductOptions = [];
         const seenProductKeys = new Set();
         filteredInvoices.forEach(inv => {
           (inv.items || []).forEach(item => {
             const prod = products.find(p => p.id === item.product_id);
             const key = item.product_id || item.name || item.description;
             const typeVal = prod?.product_type || item.type || "";
             if (!key || seenProductKeys.has(key)) return;
             seenProductKeys.add(key);
             invoiceProductOptions.push({ 
               key, 
               label: prod?.name || item.name || item.description || key,
               type: typeVal
             });
           });
         });
         invoiceProductOptions.sort((a, b) => a.label.localeCompare(b.label));

         // Filter invoices by selected product
         const productFilteredInvoices = invoiceProductFilter
           ? filteredInvoices.filter(inv =>
               (inv.items || []).some(item => {
                 const key = item.product_id || item.name || item.description;
                 return key === invoiceProductFilter;
               })
             )
           : filteredInvoices;

         const productFilteredByStatus = invoiceProductFilter
           ? invoices.filter(i => ["Sent", "Overdue"].includes(i.status) && (i.items || []).some(item => {
               const key = item.product_id || item.name || item.description;
               return key === invoiceProductFilter;
             }))
           : invoices.filter(i => ["Sent", "Overdue"].includes(i.status));

         const filteredInvByStatus = ["Draft", "Sent", "Paid", "Overdue", "Partial"].map(s => ({
           name: s, value: productFilteredInvoices.filter(i => i.status === s).length
         })).filter(d => d.value > 0);

         return (
         <div className="space-y-4">
           <div className="flex items-center gap-3">
             <label className="text-xs text-muted-foreground whitespace-nowrap">Filter by product:</label>
             <select value={invoiceProductFilter} onChange={e => setInvoiceProductFilter(e.target.value)}
               className="rounded-lg bg-muted border border-border text-foreground text-xs px-3 py-1.5 h-8 flex-1 max-w-xs">
               <option value="">All Products</option>
               {invoiceProductOptions.map(p => (
                 <option key={p.key} value={p.key}>
                   {p.label} {p.type ? `(${p.type})` : ""}
                 </option>
               ))}
             </select>
             {invoiceProductFilter && <button onClick={() => setInvoiceProductFilter("")} className="text-xs text-muted-foreground hover:text-foreground underline">Clear</button>}
           </div>
           <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
             <div className="bg-card border border-border rounded-xl p-4">
               <h3 className="text-sm font-semibold text-foreground mb-4">Invoice Status</h3>
               <ResponsiveContainer width="100%" height={200}>
                 <PieChart>
                   <Pie data={filteredInvByStatus} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, value }) => `${name}: ${value}`}>
                     {filteredInvByStatus.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                   </Pie>
                   <Tooltip />
                 </PieChart>
               </ResponsiveContainer>
             </div>
             <div className="bg-card border border-border rounded-xl p-4">
               <h3 className="text-sm font-semibold text-foreground mb-3">Outstanding Invoices</h3>
               <div className="space-y-2 overflow-y-auto max-h-48">
                 {productFilteredByStatus.map(inv => (
                   <div key={inv.id} className="flex justify-between items-center p-2 bg-muted rounded-lg">
                     <div>
                       <p className="text-sm font-medium text-foreground">{inv.invoice_number}</p>
                       <p className="text-xs text-muted-foreground">Due: {inv.due_date || "N/A"}</p>
                     </div>
                     <span className={`text-sm font-bold ${inv.status === "Overdue" ? "text-red-500" : "text-yellow-600"}`}>£{((inv.total || 0) - (inv.amount_paid || 0)).toFixed(2)}</span>
                   </div>
                 ))}
               </div>
             </div>
           </div>
         </div>
         );
       })()}

      {!tabLoading && tab === "tickets" && (
         <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
           <div className="bg-card border border-border rounded-xl p-4">
             <h3 className="text-sm font-semibold text-foreground mb-4">Tickets by Type</h3>
             <ResponsiveContainer width="100%" height={200}>
               <BarChart data={tickByType}>
                 <XAxis dataKey="name" tick={tickStyle} />
                 <YAxis tick={tickStyle} />
                 <Tooltip contentStyle={tooltipStyle} />
                 <Bar dataKey="count" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
               </BarChart>
             </ResponsiveContainer>
           </div>
           <div className="bg-card border border-border rounded-xl p-4">
             <h3 className="text-sm font-semibold text-foreground mb-3">Priority Breakdown</h3>
             <div className="space-y-3">
               {["Critical", "High", "Medium", "Low"].map(p => {
                 const count = tickets.filter(t => t.priority === p).length;
                 const colors = { Critical: "red", High: "orange", Medium: "yellow", Low: "blue" };
                 return (
                   <div key={p}>
                     <div className="flex justify-between text-xs text-muted-foreground mb-1"><span>{p}</span><span>{count}</span></div>
                     <div className="h-1.5 bg-muted rounded-full">
                       <div className={`h-1.5 bg-${colors[p]}-500 rounded-full`} style={{ width: `${tickets.length ? (count / tickets.length) * 100 : 0}%` }} />
                     </div>
                   </div>
                 );
               })}
             </div>
           </div>
         </div>
       )}

      {!tabLoading && tab === "ticketvolume" && <TicketVolumeReport />}

      {!tabLoading && tab === "pnl" && (
        <ProfitAndLossReport invoices={invoices} products={products} showVatInc={showVatInc} partsOrders={partsOrders} expenses={expenses} />
      )}

      {!tabLoading && tab === "profitability" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-card border border-border rounded-xl p-4">
              <h3 className="text-sm font-semibold text-foreground mb-4">Profit by Client (Top 5)</h3>
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={profitByClient} layout="vertical">
                  <XAxis type="number" tick={tickStyle} />
                  <YAxis dataKey="name" type="category" tick={tickStyle} width={100} />
                  <Tooltip contentStyle={tooltipStyle} formatter={v => [`£${v.toFixed(2)}`, ""]} />
                  <Bar dataKey="profit" fill="#10b981" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="bg-card border border-border rounded-xl p-4">
              <h3 className="text-sm font-semibold text-foreground mb-4">Revenue vs Expenses</h3>
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={[{ name: "Total", revenue: totalRevenue, expenses: totalExpenses }]}>
                  <XAxis dataKey="name" tick={tickStyle} />
                  <YAxis tick={tickStyle} tickFormatter={v => `£${v}`} />
                  <Tooltip contentStyle={tooltipStyle} formatter={v => [`£${v.toFixed(2)}`, ""]} />
                  <Bar dataKey="revenue" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" fill="#ef4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-border">
              <h3 className="text-sm font-semibold text-foreground">All Clients by Revenue</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Double-click a row to open the client</p>
            </div>
            <table className="w-full text-sm">
              <thead><tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                <th className="px-4 py-2 text-left">Client</th>
                <th className="px-4 py-2 text-right">Revenue</th>
                <th className="px-4 py-2 text-right">Profit</th>
              </tr></thead>
              <tbody>
                {clients.map(c => {
                  const clientInvoices = filteredInvoices.filter(i => i.client_id === c.id && i.status === "Paid");
                  const rev = clientInvoices.reduce((s, i) => s + invoiceValue(i), 0);
                  const cogs = clientInvoices.reduce((s, i) => s + getInvCogs(i), 0);
                  const profit = rev - cogs;
                  return rev > 0 ? { id: c.id, name: c.company_name, rev, profit } : null;
                }).filter(Boolean).sort((a, b) => b.rev - a.rev).map(c => (
                  <tr key={c.id}
                    className="border-b border-border hover:bg-muted/50 cursor-pointer"
                    onDoubleClick={() => navigate(`/clients/${c.id}`)}>
                    <td className="px-4 py-2.5 font-medium">{c.name}</td>
                    <td className="px-4 py-2.5 text-right text-green-600 font-semibold">£{c.rev.toFixed(2)}</td>
                    <td className={`px-4 py-2.5 text-right font-semibold ${c.profit >= 0 ? "text-green-600" : "text-red-500"}`}>£{c.profit.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!tabLoading && tab === "recurring" && (
        <RecurringRevenueReport contracts={contracts} clients={clients} />
      )}

      {!tabLoading && tab === "suppliers" && (
        <SuppliersReport range={range} periodLabel={periodLabel} />
      )}

      {!tabLoading && tab === "fulfillcost" && (
        <RecurringCostReport />
      )}

      {!tabLoading && tab === "forecast" && (
        <RevenueForecastReport invoices={invoices} contracts={contracts} showVatInc={showVatInc} />
      )}

      {!tabLoading && tab === "topsellers" && (() => {
        // Build category totals from invoice items
        const catTotals = {};
        filteredInvoices.forEach(inv => {
          (inv.items || []).forEach(item => {
            const key = item.product_id || item.name || item.description;
            if (!key) return;
            const prod = products.find(p => p.id === item.product_id);
            const cat = prod ? (prod.category_id || "Uncategorised") : "Uncategorised";
            const catName = categories.find(c => c.id === cat)?.name || "Uncategorised";
            if (!catTotals[catName]) catTotals[catName] = { qty: 0, revenue: 0 };
            catTotals[catName].qty += (item.qty || item.quantity || 1);
            catTotals[catName].revenue += (item.price || item.unit_price || 0) * (item.qty || item.quantity || 1);
          });
        });
        const categorySummary = Object.entries(catTotals)
          .map(([name, d], idx) => ({ rank: idx + 1, name, qty: d.qty, revenue: d.revenue }))
          .sort((a, b) => topSellerSort === "qty" ? b.qty - a.qty : b.revenue - a.revenue)
          .map((item, idx) => ({ ...item, rank: idx + 1 }));

        // Helper: get category name for an aggregation key
        const getCatNameForKey = (key) => {
          const prod = products.find(p => p.id === key);
          if (!prod) return "Uncategorised";
          const catName = categories.find(c => c.id === prod.category_id)?.name;
          return catName || "Uncategorised";
        };

        // Products filtered by selected category (if any)
        // Re-aggregate directly from invoices for accuracy (avoids top-50 slice issues)
        const allItemCounts = {};
        const allItemRevenue = {};
        filteredInvoices.forEach(inv => {
          (inv.items || []).forEach(item => {
            const key = item.product_id || item.name || item.description;
            if (!key) return;
            if (selectedCategory && getCatNameForKey(item.product_id) !== selectedCategory) return;
            allItemCounts[key] = (allItemCounts[key] || 0) + (item.qty || item.quantity || 1);
            allItemRevenue[key] = (allItemRevenue[key] || 0) + ((item.price || item.unit_price || 0) * (item.qty || item.quantity || 1));
          });
        });
        const productsInCat = Object.entries(allItemCounts).map(([key, qty]) => {
          const prod = products.find(p => p.id === key);
          return { id: key, name: prod?.name || key, sku: prod?.sku || "", qty, revenue: allItemRevenue[key] || 0 };
        });

        const sortedTopSellers = [...productsInCat]
          .sort((a, b) => topSellerSort === "qty" ? b.qty - a.qty : b.revenue - a.revenue)
          .map((item, idx) => ({ ...item, rank: idx + 1 }));

        const displayRows = topSellerView === "category" ? categorySummary : sortedTopSellers;

        return (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between flex-wrap gap-2">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-amber-500" />
              {topSellerView === "category" ? "Top Categories" : selectedCategory ? `Products in: ${selectedCategory}` : "Top 50 Best Selling Products"}
            </h3>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex bg-muted rounded-lg p-0.5">
                <button onClick={() => { setTopSellerView("product"); setSelectedCategory(null); }} className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${topSellerView === "product" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>Product</button>
                <button onClick={() => { setTopSellerView("category"); setSelectedCategory(null); }} className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${topSellerView === "category" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>Category</button>
              </div>
              {topSellerView === "product" && (
                <select value={selectedCategory || ""} onChange={e => setSelectedCategory(e.target.value || null)}
                  className="rounded-lg bg-muted border border-border text-foreground text-xs px-2 py-1 h-7">
                  <option value="">All Categories</option>
                  {categorySummary.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              )}
              <div className="flex bg-muted rounded-lg p-0.5">
                <button onClick={() => setTopSellerSort("qty")} className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${topSellerSort === "qty" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>By Qty</button>
                <button onClick={() => setTopSellerSort("revenue")} className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${topSellerSort === "revenue" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>By Revenue</button>
              </div>
              <span className="text-xs text-muted-foreground">{displayRows.length} rows · {periodLabel}</span>
            </div>
          </div>
          {displayRows.length === 0 ? (
            <p className="text-center text-muted-foreground py-12 text-sm">No data for this period</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                  <th className="px-4 py-2 text-left w-10">#</th>
                  <th className="px-4 py-2 text-left">{topSellerView === "category" ? "Category" : "Product"}</th>
                  {topSellerView === "product" && <th className="px-4 py-2 text-left">SKU</th>}
                  <th className={`px-4 py-2 text-right ${topSellerSort === "qty" ? "text-primary font-semibold" : ""}`}>Units Sold</th>
                  <th className={`px-4 py-2 text-right ${topSellerSort === "revenue" ? "text-green-600 font-semibold" : ""}`}>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {displayRows.map(item => (
                  <tr key={item.name} onClick={() => topSellerView === "category" ? (setSelectedCategory(item.name), setTopSellerView("product")) : null}
                    className={`border-b border-border hover:bg-muted/50 transition-colors ${topSellerView === "category" ? "cursor-pointer" : ""}`}>
                    <td className="px-4 py-2.5 text-muted-foreground font-mono text-xs">{item.rank}</td>
                    <td className="px-4 py-2.5 font-medium text-foreground">{item.name}</td>
                    {topSellerView === "product" && <td className="px-4 py-2.5 text-muted-foreground text-xs font-mono">{item.sku || "—"}</td>}
                    <td className="px-4 py-2.5 text-right font-semibold text-primary">{item.qty}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-green-600">£{item.revenue.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {topSellerView === "category" && <p className="text-xs text-muted-foreground px-4 py-2 border-t border-border">Click a category row to drill down into its products</p>}
        </div>
        );
      })()}

      {!tabLoading && tab === "debtors" && <AgedDebtorsReport key={companyScope} range={range} periodLabel={periodLabel} />}

      {!tabLoading && tab === "writeoffs" && <WriteoffReport key={companyScope} />}

      {!tabLoading && tab === "cancelled" && <CancelledInvoicesReport key={companyScope} />}

      {!tabLoading && tab === "security" && <AcronisReport />}

      {!tabLoading && tab === "scheduled" && <ScheduledReportsTab />}

      {!tabLoading && tab === "businesscheck" && <BusinessStatusReport />}

      {!tabLoading && tab === "expenses" && (() => {
        // Calculate parts cost from invoice line items in the period
        const partsLines = [];
        filteredInvoices.forEach(inv => {
          (inv.items || []).forEach(item => {
            const prod = item.product_id ? products.find(p => p.id === item.product_id) : null;
            const unitCost = resolveUnitCost(item, prod);
            if (!unitCost) return;
            const qty = item.qty || item.quantity || 1;
            const lineCost = unitCost * qty;
            if (lineCost > 0) {
              partsLines.push({
                description: prod?.name || item.name || item.description || "Part",
                invoice_number: inv.invoice_number || inv.id,
                qty,
                cost_price: unitCost,
                total: lineCost,
              });
            }
          });
        });
        const totalPartsCost = partsLines.reduce((s, p) => s + p.total, 0);
        const totalExpensesOnly = filteredExpenses.reduce((s, e) => s + (e.amount || 0), 0);
        const grandTotalExpenses = totalExpensesOnly + totalPartsCost + totalPartsOrderCost;

        const expenseCategoryData = ["Materials", "Labor", "Subcontractor", "Travel", "Equipment", "Software", "Other"].map(cat => ({
          name: cat, value: filteredExpenses.filter(e => e.category === cat).reduce((s, e) => s + (e.amount || 0), 0)
        })).filter(d => d.value > 0);
        if (totalPartsCost > 0) expenseCategoryData.push({ name: "Parts on Invoices", value: totalPartsCost });
        if (totalPartsOrderCost > 0) expenseCategoryData.push({ name: "Parts Orders", value: totalPartsOrderCost });

        return (
          <div className="space-y-4">
            {/* Summary cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { label: "Recorded Expenses", value: totalExpensesOnly },
                { label: "Parts on Invoices", value: totalPartsCost },
                { label: "Parts Orders Cost", value: totalPartsOrderCost },
                { label: "Total Expenses", value: grandTotalExpenses },
              ].map(({ label, value }) => (
                <div key={label} className="bg-card border border-border rounded-xl p-3">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="text-lg font-bold text-red-500 mt-1">£{value.toFixed(2)}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-card border border-border rounded-xl p-4">
                <h3 className="text-sm font-semibold text-foreground mb-4">Expenses by Category</h3>
                {expenseCategoryData.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-12">No expenses for this period</p>
                ) : (
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie data={expenseCategoryData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                        {expenseCategoryData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                      </Pie>
                      <Tooltip formatter={v => [`£${v.toFixed(2)}`, ""]} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
              <div className="bg-card border border-border rounded-xl p-4">
                <h3 className="text-sm font-semibold text-foreground mb-3">Recent Expenses</h3>
                <div className="space-y-2 overflow-y-auto max-h-52">
                  {filteredExpenses.sort((a, b) => new Date(b.expense_date) - new Date(a.expense_date)).slice(0, 10).map(e => (
                    <div key={e.id} className="flex justify-between items-center p-2 bg-muted rounded-lg">
                      <div>
                        <p className="text-sm font-medium text-foreground">{e.description || e.category}</p>
                        <p className="text-xs text-muted-foreground">{new Date(e.expense_date).toLocaleDateString("en-GB")}</p>
                      </div>
                      <span className="text-sm font-bold text-red-500">-£{(e.amount || 0).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Parts Orders breakdown table */}
            {filteredPartsOrders.length > 0 && (
              <div className="bg-card border border-border rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-border">
                  <h3 className="text-sm font-semibold text-foreground">Parts Orders — Cost Breakdown</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Received/ordered parts orders in this period (excluding draft & cancelled)</p>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                      <th className="px-4 py-2 text-left">Order #</th>
                      <th className="px-4 py-2 text-left">Supplier</th>
                      <th className="px-4 py-2 text-left">Status</th>
                      <th className="px-4 py-2 text-right">Date</th>
                      <th className="px-4 py-2 text-right">Total Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPartsOrders.sort((a, b) => new Date(b.received_date || b.ordered_date) - new Date(a.received_date || a.ordered_date)).map(po => (
                      <tr key={po.id} className="border-b border-border hover:bg-muted/50">
                        <td className="px-4 py-2.5 font-medium">{po.order_number}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">{po.supplier || "—"}</td>
                        <td className="px-4 py-2.5"><span className="text-xs px-2 py-0.5 rounded-full bg-muted capitalize">{po.status}</span></td>
                        <td className="px-4 py-2.5 text-right text-muted-foreground text-xs">{new Date(po.received_date || po.ordered_date).toLocaleDateString("en-GB")}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-red-500">£{(po.total_cost || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-muted/50 border-t border-border font-semibold text-sm">
                      <td colSpan={4} className="px-4 py-2.5 text-right text-muted-foreground">Total Parts Orders Cost:</td>
                      <td className="px-4 py-2.5 text-right text-red-600">£{totalPartsOrderCost.toFixed(2)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {/* Parts cost breakdown table */}
            {partsLines.length > 0 && (
              <div className="bg-card border border-border rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-border">
                  <h3 className="text-sm font-semibold text-foreground">Parts Used on Invoices — Cost Breakdown</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Based on product cost price × quantity for line items on invoices in this period</p>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                      <th className="px-4 py-2 text-left">Part</th>
                      <th className="px-4 py-2 text-left">Invoice</th>
                      <th className="px-4 py-2 text-right">Qty</th>
                      <th className="px-4 py-2 text-right">Cost Price</th>
                      <th className="px-4 py-2 text-right">Total Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {partsLines.sort((a, b) => b.total - a.total).map((line, i) => (
                      <tr key={i} className="border-b border-border hover:bg-muted/50">
                        <td className="px-4 py-2.5 font-medium">{line.description}</td>
                        <td className="px-4 py-2.5 text-muted-foreground text-xs">{line.invoice_number}</td>
                        <td className="px-4 py-2.5 text-right">{line.qty}</td>
                        <td className="px-4 py-2.5 text-right">£{line.cost_price.toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-red-500">£{line.total.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-muted/50 border-t border-border font-semibold text-sm">
                      <td colSpan={4} className="px-4 py-2.5 text-right text-muted-foreground">Total Parts Cost:</td>
                      <td className="px-4 py-2.5 text-right text-red-600">£{totalPartsCost.toFixed(2)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        );
      })()}
      </div>
      );
      }
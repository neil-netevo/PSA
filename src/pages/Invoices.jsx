import { useMobileFold, FoldBar } from "@/components/layout/MobileFold";
import { useState, useEffect } from "react";
import { showsVat } from "@/lib/vat";
import { useLocation, useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { companyFor, companyHeaderHtml } from "@/lib/company";
import { escapeHtml } from "@/lib/escapeHtml";
import { useRowHeight } from "@/hooks/useRowHeight";
import { useSystemStatuses } from "@/hooks/useSystemStatuses";
import { PoundSterling, Plus, Search, ChevronUp, ChevronDown, Printer, Mail, Download, Upload, Trash2, CreditCard, Wallet, Settings, Trash, MoreVertical, Ticket, Copy, RefreshCw, Package, Loader2, EyeOff } from "lucide-react";
import { useRef } from "react";
import { formatDate } from "@/lib/utils";
import { usePaymentMethods } from "@/hooks/usePaymentMethods";
import { loadFinancialYearConfig, getFinancialYearRanges, DEFAULT_FY_CONFIG } from "@/lib/financialYear";
import RecordPaymentModal from "@/components/invoices/RecordPaymentModal";
import TakePaymentModal from "@/components/invoices/TakePaymentModal";
import ManagePaymentsModal from "@/components/invoices/ManagePaymentsModal";
import ExportModal from "@/components/shared/ExportModal";
import ImportCSVModal from "@/components/shared/ImportCSVModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import InvoiceFormModal from "@/components/invoices/InvoiceFormModal";
import RecurringScheduleFormModal from "@/components/recurring/RecurringScheduleFormModal";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { generateInvoicePDF } from "@/utils/invoicePdf";
import PCPartPickerImportModal from "@/components/invoices/PCPartPickerImportModal";

export default function Invoices() {
  const fold = useMobileFold("invoices");
  const location = useLocation();
  const navigate = useNavigate();
  const { statuses: invoiceStatuses } = useSystemStatuses("Invoice");
  const [invoices, setInvoices] = useState([]);
  const [clients, setClients] = useState([]);
  const [clientMap, setClientMap] = useState({});
  const [products, setProducts] = useState([]);
  const urlParams = new URLSearchParams(window.location.search);

  const _sf = (() => { try { const s = JSON.parse(sessionStorage.getItem("invoices_filters") || "{}"); return s; } catch { return {}; } })();
  // Clear stale default — migrate from old "this_year" default to "last_30_days"
  if (_sf.filterPeriod === "this_year" && !sessionStorage.getItem("invoices_period_migrated")) {
    _sf.filterPeriod = "last_30_days";
    sessionStorage.setItem("invoices_period_migrated", "1");
  }

  const [clientFilter, setClientFilter] = useState(urlParams.get("client_id") || "");
  const [statusFilter, setStatusFilter] = useState(_sf.statusFilter || "All");
  const [sortField, setSortField] = useState(_sf.sortField || "invoice_date");
  const [sortDir, setSortDir] = useState(_sf.sortDir || "desc");
  const [showModal, setShowModal] = useState(false);
  const [editInvoice, setEditInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showExport, setShowExport] = useState(false);
  const [selected, setSelected] = useState([]);
  const [paymentInvoice, setPaymentInvoice] = useState(null);
  const [managePaymentsInvoice, setManagePaymentsInvoice] = useState(null);
  const [recurringInvoice, setRecurringInvoice] = useState(null);
  const [showTakePayment, setShowTakePayment] = useState(false);
  const [selectedPaymentInvoiceId, setSelectedPaymentInvoiceId] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [importKey, setImportKey] = useState(0);
  const [deduping, setDeduping] = useState(false);
  const [selectedPayments, setSelectedPayments] = useState([]);
  const [bulkPmtMethod, setBulkPmtMethod] = useState("");
  const [bulkPmtAction, setBulkPmtAction] = useState(null); // "delete" | "refund" | "method"
  const [showPCPP, setShowPCPP] = useState(false);
  const [view, setView] = useState(_sf.view || "invoices");
  const [hiddenStatuses, setHiddenStatuses] = useState(() => {
    try { return JSON.parse(localStorage.getItem("invoices_hidden_statuses") || "[]"); } catch { return []; }
  });
  const [showHideStatusDropdown, setShowHideStatusDropdown] = useState(false);
  const hideStatusRef = useRef(null);
  // Shared filters
  const [tagFilter, setTagFilter] = useState(_sf.tagFilter || "");
  const [availableInvoiceTags, setAvailableInvoiceTags] = useState([]);
  const [filterPeriod, setFilterPeriod] = useState(_sf.filterPeriod || "last_30_days");
  const [financialYearConfig, setFinancialYearConfig] = useState({ ...DEFAULT_FY_CONFIG });
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 50;
  const [filterMethod, setFilterMethod] = useState(_sf.filterMethod || "all");
  const [filterSearch, setFilterSearch] = useState(_sf.filterSearch || "");
  const [filterDateFrom, setFilterDateFrom] = useState(_sf.filterDateFrom || "");
  const [filterDateTo, setFilterDateTo] = useState(_sf.filterDateTo || "");
  const [filterAmountMin, setFilterAmountMin] = useState(_sf.filterAmountMin || "");
  const [filterAmountMax, setFilterAmountMax] = useState(_sf.filterAmountMax || "");
  const [filterProduct, setFilterProduct] = useState(_sf.filterProduct || "");

  // Reset to page 1 when filters change
  useEffect(() => { setPage(1); }, [statusFilter, filterPeriod, filterMethod, filterSearch, filterDateFrom, filterDateTo, filterAmountMin, filterAmountMax, filterProduct, tagFilter, clientFilter]);

  // Persist invoice filters
  useEffect(() => {
    sessionStorage.setItem("invoices_filters", JSON.stringify({
      statusFilter, sortField, sortDir, view, tagFilter, filterPeriod, filterMethod,
      filterSearch, filterDateFrom, filterDateTo, filterAmountMin, filterAmountMax, filterProduct,
    }));
  }, [statusFilter, sortField, sortDir, view, tagFilter, filterPeriod, filterMethod, filterSearch, filterDateFrom, filterDateTo, filterAmountMin, filterAmountMax, filterProduct]);
  const { py } = useRowHeight();
  const settingsPaymentMethods = usePaymentMethods();

  const INVOICE_FIELD_MAP = {
    "Invoice #": "invoice_number", "invoice_number": "invoice_number",
    "Client": "client_id", "client_id": "client_id",
    "Status": "status", "status": "status",
    "Invoice Date": "invoice_date", "invoice_date": "invoice_date",
    "Due Date": "due_date", "due_date": "due_date",
    "Subtotal": "subtotal", "subtotal": "subtotal",
    "VAT Amount": "vat_amount", "vat_amount": "vat_amount",
    "Total": "total", "total": "total",
    "Amount Paid": "amount_paid", "amount_paid": "amount_paid",
    "Payment Terms": "payment_terms", "payment_terms": "payment_terms",
    "Notes": "notes", "notes": "notes",
    "Source": "source_type", "source_type": "source_type",
  };

  const handleImport = async (rows) => {
    const parseNum = v => v !== undefined && v !== "" ? parseFloat(v) : undefined;
    await base44.entities.Invoice.bulkCreate(rows.map(r => ({
      invoice_number: r.invoice_number || "",
      client_id: r.client_id || "",
      status: r.status || "Draft",
      invoice_date: r.invoice_date || new Date().toISOString().slice(0, 10),
      due_date: r.due_date || "",
      subtotal: parseNum(r.subtotal),
      vat_amount: parseNum(r.vat_amount),
      total: parseNum(r.total),
      amount_paid: parseNum(r.amount_paid),
      payment_terms: r.payment_terms || "",
      notes: r.notes || "",
      source_type: r.source_type || "Manual",
    })));
    load();
  };

  const toggleSelect = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const toggleAll = (filtered) => setSelected(s => s.length === filtered.length ? [] : filtered.map(i => i.id));

  const bulkDelete = async () => {
    if (!confirm(`Delete ${selected.length} invoices?`)) return;
    await Promise.all(selected.map(id => base44.entities.Invoice.delete(id)));
    setSelected([]); load();
  };

  const bulkUpdateStatus = async (status) => {
    await Promise.all(selected.map(id => base44.entities.Invoice.update(id, { status })));
    setSelected([]); load();
  };

  // --- Bulk payment operations ---
  const toggleSelectPayment = (key) => setSelectedPayments(s => s.includes(key) ? s.filter(x => x !== key) : [...s, key]);
  const toggleAllPayments = (list) => setSelectedPayments(s => s.length === list.length ? [] : list.map(p => p._key));

  // Group selected payment rows by invoice, fetch fresh invoice, apply changes, persist.
  const applyBulkPaymentChanges = async (mutateInvoice) => {
    const selectedRows = filteredPayments.filter(p => selectedPayments.includes(p._key));
    if (selectedRows.length === 0) return;
    // Group by invoice_id
    const byInvoice = {};
    for (const row of selectedRows) {
      (byInvoice[row.invoice_id] ||= []).push(row);
    }
    setBulkPmtAction("processing");
    try {
      for (const [invoiceId, rows] of Object.entries(byInvoice)) {
        const inv = await base44.entities.Invoice.get(invoiceId);
        let payments = Array.isArray(inv.payments) ? [...inv.payments] : [];
        const mutateResult = mutateInvoice(inv, payments, rows);
        if (!mutateResult) continue;
        payments = mutateResult.payments;
        const newTotalPaid = Math.round(payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0) * 100) / 100;
        const newStatus = computeInvoiceStatus(inv.total || 0, newTotalPaid, inv.due_date, inv.status);
        await base44.entities.Invoice.update(invoiceId, {
          payments,
          amount_paid: Math.max(0, newTotalPaid),
          status: newStatus,
        });
      }
      setSelectedPayments([]);
      load();
    } finally {
      setBulkPmtAction(null);
    }
  };

  const bulkDeletePayments = () => {
    if (!confirm(`Delete ${selectedPayments.length} payment${selectedPayments.length !== 1 ? "s" : ""}? This will recalculate invoice balances.`)) return;
    applyBulkPaymentChanges((inv, payments, rows) => {
      // For real payments: remove by index. For synthesized: clear amount_paid by removing the synth (no array entry to remove).
      const indicesToRemove = new Set(rows.filter(r => !r._synth).map(r => r._idx));
      let newPayments = payments.filter((_, idx) => !indicesToRemove.has(idx));
      const hasSynth = rows.some(r => r._synth);
      if (hasSynth) {
        // Synthesized payment means invoice has no payments array but amount_paid > 0.
        // "Deleting" it means zeroing amount_paid. Since newPayments is empty, amount_paid will recalc to 0.
        // But we need to make sure we don't accidentally keep other real payments.
      }
      return { payments: newPayments };
    });
  };

  const bulkRefundPayments = () => {
    const refundable = filteredPayments.filter(p => selectedPayments.includes(p._key) && parseFloat(p.amount) > 0);
    if (refundable.length === 0) { alert("No refundable (positive) payments selected."); return; }
    if (!confirm(`Add refund entries for ${refundable.length} payment${refundable.length !== 1 ? "s" : ""}?`)) return;
    applyBulkPaymentChanges((inv, payments, rows) => {
      const newPayments = [...payments];
      for (const row of rows.filter(r => parseFloat(r.amount) > 0)) {
        const refund = {
          payment_type: row.payment_type,
          amount: -(Math.abs(parseFloat(row.amount) || 0)),
          payment_date: new Date().toISOString().split("T")[0],
          reference: `Refund of ${row.reference || row.payment_type}`,
          notes: "Bulk refund",
        };
        if (row._synth) {
          // Convert synthesized payment into real entries: original + refund
          newPayments.push({
            payment_type: row.payment_type,
            amount: parseFloat(row.amount),
            payment_date: row.payment_date,
            reference: row.reference,
            notes: row.notes || "",
          });
        }
        newPayments.push(refund);
      }
      return { payments: newPayments };
    });
  };

  const bulkChangePaymentMethod = (method) => {
    if (!method) { alert("Select a payment method."); return; }
    if (!confirm(`Change method to "${method}" for ${selectedPayments.length} payment${selectedPayments.length !== 1 ? "s" : ""}?`)) return;
    applyBulkPaymentChanges((inv, payments, rows) => {
      const indexMap = new Map(rows.filter(r => !r._synth).map(r => [r._idx, r]));
      const newPayments = payments.map((p, idx) => indexMap.has(idx) ? { ...p, payment_type: method } : p);
      // For synthesized payments, create a real payment entry with the new method
      const synthRows = rows.filter(r => r._synth);
      for (const row of synthRows) {
        newPayments.push({
          payment_type: method,
          amount: parseFloat(row.amount),
          payment_date: row.payment_date,
          reference: row.reference,
          notes: row.notes || "",
        });
      }
      return { payments: newPayments };
    });
    setBulkPmtMethod("");
  };

  // Compute invoice status from total + amount paid (mirrors ManagePaymentsModal logic)
  const computeInvoiceStatus = (total, paid, dueDate, currentStatus) => {
    if (currentStatus === "Cancelled") return currentStatus;
    const roundedTotal = Math.round((total || 0) * 100) / 100;
    const roundedPaid = Math.round((paid || 0) * 100) / 100;
    const balance = Math.round((roundedTotal - roundedPaid) * 100) / 100;
    if (roundedTotal > 0 && balance <= 0) return "Paid";
    if (roundedPaid > 0 && balance > 0) return "Partial";
    if (dueDate && new Date(dueDate) < new Date() && balance > 0) return "Overdue";
    return currentStatus || "Sent";
  };

  const EXPORT_COLUMNS = [
    { key: "invoice_number", label: "Invoice #" }, { key: "client_id", label: "Client" },
    { key: "invoice_date", label: "Date" }, { key: "due_date", label: "Due Date" },
    { key: "subtotal", label: "Subtotal" }, { key: "vat_amount", label: "VAT" },
    { key: "total", label: "Total" }, { key: "amount_paid", label: "Paid" },
    { key: "status", label: "Status" }
  ];

  const load = async (reloadProducts = false) => {
    try {
      // Load clients first, then invoices — stagger to avoid rate limit
      const cl = await base44.entities.Client.list("company_name", 5000);
      setClients(cl);
      const map = {};
      for (const c of cl) map[c.id] = c;
      setClientMap(map);

      const inv = await base44.entities.Invoice.list("-invoice_date", 5000);
      setInvoices(inv);
      setLoading(false);

      const highlightId = new URLSearchParams(location.search).get("highlight");
      if (highlightId) navigate(`/invoices/${highlightId}`);
    } catch (err) {
      console.error("Failed to load invoices:", err);
      setLoading(false);
    }
    // Products only needed for filtering — load once and cache
    if (reloadProducts || products.length === 0) {
      setTimeout(() => {
        base44.entities.Product.list("name", 1000).then(setProducts).catch(() => {});
      }, 500);
    }
  };
  useEffect(() => { load(true); }, []);

  useEffect(() => {
    const handler = (e) => {
      if (hideStatusRef.current && !hideStatusRef.current.contains(e.target)) setShowHideStatusDropdown(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const toggleHideStatus = (status) => {
    setHiddenStatuses(prev => {
      const next = prev.includes(status) ? prev.filter(s => s !== status) : [...prev, status];
      localStorage.setItem("invoices_hidden_statuses", JSON.stringify(next));
      return next;
    });
  };

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "tags_invoice" }).then(r => {
      if (r[0]) { try { setAvailableInvoiceTags(JSON.parse(r[0].value || "[]")); } catch {} }
    }).catch(() => {});
  }, []);

  useEffect(() => { loadFinancialYearConfig(base44).then(setFinancialYearConfig); }, []);

  const getClientName = (id) => {
    const c = clientMap[id];
    if (!c) return "-";
    return c.company_name || [c.first_name, c.last_name].filter(Boolean).join(" ") || "-";
  };
  
  const getProductShortDesc = (productId) => {
    if (!productId) return null;
    return products.find(p => p.id === productId)?.short_description;
  };

  const handleSort = (f) => {
    if (sortField === f) {
      setSortDir(d => d === "asc" ? "desc" : "asc");
    } else {
      setSortField(f);
      // Date fields default to newest first; others default to ascending
      const dateFields = ["invoice_date", "due_date"];
      setSortDir(dateFields.includes(f) ? "desc" : "asc");
    }
  };

  const getPeriodRange = (period) => {
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
    if (period === "today") return [new Date(y, m, d, 0, 0, 0), new Date(y, m, d, 23, 59, 59)];
    if (period === "this_week") {
      const day = now.getDay(); // 0=Sun
      const startOfWeek = new Date(y, m, d - day);
      const endOfWeek = new Date(y, m, d + (6 - day), 23, 59, 59);
      return [startOfWeek, endOfWeek];
    }
    if (period === "last_week") {
      const day = now.getDay(); // 0=Sun
      const startOfLastWeek = new Date(y, m, d - day - 7);
      const endOfLastWeek = new Date(y, m, d - day - 1, 23, 59, 59);
      return [startOfLastWeek, endOfLastWeek];
    }
    if (period === "this_month") return [new Date(y, m, 1), new Date(y, m + 1, 0, 23, 59, 59)];
    if (period === "last_month") return [new Date(y, m - 1, 1), new Date(y, m, 0, 23, 59, 59)];
    if (period === "this_quarter") {
      const q = Math.floor(m / 3);
      return [new Date(y, q * 3, 1), new Date(y, q * 3 + 3, 0, 23, 59, 59)];
    }
    if (period === "last_quarter") {
      const q = Math.floor(m / 3) - 1;
      const qy = q < 0 ? y - 1 : y;
      const qq = ((q % 4) + 4) % 4;
      return [new Date(qy, qq * 3, 1), new Date(qy, qq * 3 + 3, 0, 23, 59, 59)];
    }
    if (period === "last_30_days") return [new Date(y, m, d - 30), new Date(y, m, d, 23, 59, 59)];
    if (period === "this_year") return [new Date(y, 0, 1), new Date(y, 11, 31, 23, 59, 59)];
    if (period === "last_year") return [new Date(y - 1, 0, 1), new Date(y - 1, 11, 31, 23, 59, 59)];
    if (period === "this_financial_year") {
      const { thisFY } = getFinancialYearRanges(now, financialYearConfig);
      return [thisFY.start, thisFY.end];
    }
    if (period === "last_financial_year") {
      const { lastFY } = getFinancialYearRanges(now, financialYearConfig);
      return [lastFY.start, lastFY.end];
    }
    return null;
  };

  const isInPeriod = (dateStr) => {
    if (filterPeriod === "all") return true;
    if (!dateStr) return false;
    const d = new Date(dateStr);
    const range = getPeriodRange(filterPeriod);
    if (!range) return true;
    return d >= range[0] && d <= range[1];
  };

  const isInCustomRange = (dateStr) => {
    if (!dateStr) return true;
    const d = new Date(dateStr);
    if (filterDateFrom && d < new Date(filterDateFrom)) return false;
    if (filterDateTo && d > new Date(filterDateTo + "T23:59:59")) return false;
    return true;
  };

  const clearFilters = () => {
    setFilterPeriod("all"); setFilterMethod("all"); setFilterSearch("");
    setFilterAmountMin(""); setFilterAmountMax(""); setFilterDateFrom(""); setFilterDateTo(""); setFilterProduct(""); setTagFilter("");
  };

  const hasActiveFilters = filterPeriod !== "all" || filterMethod !== "all" || filterSearch || filterAmountMin || filterAmountMax || filterDateFrom || filterDateTo || filterProduct || tagFilter;



  const filtered = invoices
    .filter(i => !clientFilter || i.client_id === clientFilter)
    .filter(i => hiddenStatuses.length === 0 || !hiddenStatuses.some(s => s.toLowerCase().replace(/[-\s]/g, "") === (i.status || "").toLowerCase().replace(/[-\s]/g, "")))
    .filter(i => !tagFilter || (i.tags || []).some(t => t.toLowerCase() === tagFilter.toLowerCase()))
    .filter(i => {
      if (!isInPeriod(i.invoice_date)) return false;
      if (filterPeriod === "custom" && !isInCustomRange(i.invoice_date)) return false;
      if (statusFilter !== "All") {
      if (statusFilter === "Outstanding") {
        const excluded = ["Paid", "Cancelled", "Write-off"];
        if (excluded.includes(i.status)) return false;
        const outstanding = Math.round(((i.total || 0) - (i.amount_paid || 0)) * 100) / 100;
        if (outstanding <= 0) return false;
      } else if (statusFilter === "Overdue") {
        // Overdue = not fully paid AND past due date
        const outstanding = Math.round(((i.total || 0) - (i.amount_paid || 0)) * 100) / 100;
        if (outstanding <= 0) return false;
        if (!i.due_date) return false;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const dueDate = new Date(i.due_date);
        dueDate.setHours(0, 0, 0, 0);
        if (dueDate >= today) return false;
      } else if (i.status !== statusFilter) {
        return false;
      }
      }
      const amt = parseFloat(i.total) || 0;
      if (filterAmountMin !== "" && amt < parseFloat(filterAmountMin)) return false;
      if (filterAmountMax !== "" && amt > parseFloat(filterAmountMax)) return false;
      if (filterSearch) {
        const s = filterSearch.toLowerCase();
        const c = clientMap[i.client_id];
        const clientFullName = c ? [c.first_name, c.last_name].filter(Boolean).join(" ").toLowerCase() : "";
        if (!i.invoice_number?.toLowerCase().includes(s) && !getClientName(i.client_id).toLowerCase().includes(s) && !clientFullName.includes(s) && !i.notes?.toLowerCase().includes(s)) return false;
      }
      if (filterProduct) {
        const fp = filterProduct.toLowerCase();
        const hasProduct = (i.items || []).some(item => {
          const prod = products.find(p => p.id === item.product_id);
          const name = prod?.name || item.name || item.description || "";
          return name.toLowerCase().includes(fp);
        });
        if (!hasProduct) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortField === "client_id") {
        const av = getClientName(a.client_id); const bv = getClientName(b.client_id);
        return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      const numFields = ["total", "subtotal", "vat_amount", "amount_paid"];
      const dateFields = ["invoice_date", "due_date"];
      const av = a[sortField] ?? ""; const bv = b[sortField] ?? "";
      if (numFields.includes(sortField)) {
        return sortDir === "asc" ? (parseFloat(av) || 0) - (parseFloat(bv) || 0) : (parseFloat(bv) || 0) - (parseFloat(av) || 0);
      }
      if (dateFields.includes(sortField)) {
        const ad = new Date(av).getTime() || 0;
        const bd = new Date(bv).getTime() || 0;
        return sortDir === "asc" ? ad - bd : bd - ad;
      }
      return sortDir === "asc" ? String(av).localeCompare(String(bv), undefined, { numeric: true }) : String(bv).localeCompare(String(av), undefined, { numeric: true });
    });

  const SortIcon = ({ field }) => sortField === field
    ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)
    : <ChevronUp className="h-3 w-3 opacity-20" />;

  const statusColors = { Draft: "slate", Sent: "blue", Paid: "green", Overdue: "red", Cancelled: "slate", Partial: "red", "Write-off": "purple" };

  // Derive the displayed status label + colour from the financial state so the
  // badge reflects what's actually owed: unpaid sent invoices show "Outstanding"
  // and partial invoices show "Partial" — both in red. Other statuses unchanged.
  const invoiceStatusDisplay = (inv) => {
    const balance = Math.round(((inv.total || 0) - (inv.amount_paid || 0)) * 100) / 100;
    if (inv.status === "Partial") return { label: "Partial", color: "red" };
    if (inv.status === "Sent" && balance > 0) return { label: "Outstanding", color: "red" };
    return { label: inv.status, color: statusColors[inv.status] || "slate" };
  };

  const printInvoice = async (inv) => {
    const client = clientMap[inv.client_id];
    const w = window.open("", "_blank");   // open first so the pop-up isn't blocked
    const co = await companyFor(inv);
    const e = escapeHtml;
    w.document.write(`<html><head><title>Invoice ${inv.invoice_number}</title>
      <style>body{font-family:Arial,sans-serif;padding:40px;color:#333;position:relative}table{width:100%;border-collapse:collapse}th,td{padding:8px;text-align:left;border-bottom:1px solid #ddd}th{background:#f5f5f5}.total{font-size:18px;font-weight:bold}.desc-note{font-size:12px;color:#666;margin-top:4px}.company-info{font-size:12px;color:#666;line-height:1.4}.paid-stamp{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%) rotate(-45deg);font-size:120px;font-weight:bold;color:rgba(0,128,0,0.15);z-index:-1;white-space:nowrap;pointer-events:none}</style>
    </head><body>${inv.status === "Paid" ? '<div class="paid-stamp">PAID</div>' : ''}
      <div style="display:flex;justify-content:space-between;align-items:start;margin-bottom:30px">
        <div style="flex:1">${co.company_logo_url ? `<img src="${e(co.company_logo_url)}" style="height:60px;margin-bottom:10px"/>` : ""}
        <div class="company-info">${companyHeaderHtml(co)}</div></div>
        <div style="text-align:right"><h1 style="margin:0;color:#2563eb">INVOICE</h1><h2 style="margin:5px 0;color:#2563eb">#${inv.invoice_number}</h2><p style="margin:5px 0">Date: ${formatDate(inv.invoice_date)}</p><p style="margin:5px 0">Due: ${formatDate(inv.due_date)}</p>${inv.client_po_ref ? `<p style="margin:5px 0"><strong>PO Ref:</strong> ${inv.client_po_ref}</p>` : ""}</div>
      </div>
      <div style="margin-bottom:20px;border-top:2px solid #333;padding-top:15px"><strong>Bill To:</strong><br>${client?.company_name || ""}<br>${client?.address_line1 || ""}<br>${client?.city || ""} ${client?.postcode || ""}</div>
      <table><tr><th>Description</th><th>Qty</th><th>Price</th>${showsVat(inv) ? "<th>VAT%</th>" : ""}<th>Total</th></tr>
        ${(inv.items || []).map(item => {
          const shortDesc = item.product_id ? getProductShortDesc(item.product_id) : null;
          const fullDesc = item.name || item.description || "";
          return `<tr><td>${fullDesc}${item.notes ? `<div class="desc-note">${item.notes}</div>` : ""}</td><td>${item.qty || 1}</td><td>£${(item.price || 0).toFixed(2)}</td>${showsVat(inv) ? `<td>${item.vat_rate ?? 20}%</td>` : ""}<td>£${((item.price || 0) * (item.qty || 1)).toFixed(2)}</td></tr>`;
        }).join("")}
      </table>
      <div style="text-align:right;margin-top:20px">
        <p>Subtotal: £${(inv.subtotal || 0).toFixed(2)}</p>
        ${showsVat(inv) ? `<p>VAT: £${(inv.vat_amount || 0).toFixed(2)}</p>` : ""}
        <p class="total">Total: £${(inv.total || 0).toFixed(2)}</p>
        ${inv.amount_paid ? `<p>Paid: £${inv.amount_paid.toFixed(2)}</p><p>Balance: £${((inv.total || 0) - (inv.amount_paid || 0)).toFixed(2)}</p>` : ""}
      </div>
      ${inv.notes ? `<div style="margin-top:30px;padding-top:20px;border-top:1px solid #ddd"><p><strong>Notes:</strong> ${inv.notes}</p></div>` : ""}
      <div style="margin-top:40px;padding-top:20px;border-top:2px solid #333;font-size:11px;line-height:1.6;color:#333">
        <p style="margin:0 0 10px 0"><strong>DISCLAIMER:</strong><br>${co.invoice_disclaimer || "Cleared payment for all hardware is required prior to the placement of any orders."}</p>
        ${(co.bank_name || co.bank_account_number || co.payment_link) ? `<p style="margin:0 0 10px 0"><strong>PAYMENT DETAILS:</strong><br>
        ${co.bank_name ? `Bank Name: ${e(co.bank_name)}<br>` : ""}
        ${co.bank_account_name ? `Account Name: ${e(co.bank_account_name)}<br>` : ""}
        ${co.bank_account_number ? `Account Number: ${e(co.bank_account_number)}<br>` : ""}
        ${co.bank_sort_code ? `Sort Code: ${e(co.bank_sort_code)}<br>` : ""}
        ${co.bank_swift_bic ? `SWIFTBIC: ${e(co.bank_swift_bic)}<br>` : ""}
        ${co.bank_iban ? `IBAN: ${e(co.bank_iban)}<br>` : ""}
        ${co.bank_account_name ? `<br>Cheques made payable to ${e(co.bank_account_name)}<br>` : ""}
        ${co.payment_link ? `or by Direct Debit using GoCardless service click on the link below to setup<br>
        <a href="${e(co.payment_link)}" style="color:#2563eb">${e(co.payment_link)}</a><br>
        You will then set up a direct debit agreement whereby we invoice via GoCardless then if you are happy with the invoice you agree to pay.` : ""}</p>` : ""}
        <p style="margin:0 0 10px 0"><strong>Queries or Corrections:</strong><br>
        ${co.invoice_queries_text || `Any queries or questions to be raised within 5 days of invoice - ${e(co.company_email)}<br>
        All goods remain the property of ${e(co.company_name)} until payment has been received in full`}</p>
      </div>
    </body></html>`);
    w.document.close(); w.print();
  };

  const emailInvoice = async (inv) => {
    try {
      const client = clientMap[inv.client_id];
      if (!client?.email) { alert("Client has no email address"); return; }
      
      const formatUKDate = (dateStr) => {
        if (!dateStr) return "Immediate";
        const d = new Date(dateStr);
        return `${String(d.getDate()).padStart(2,'0')}-${String(d.getMonth()+1).padStart(2,'0')}-${d.getFullYear()}`;
      };

      // Let the backend generate the PDF inline — avoids upload + fetch roundtrip causing 502
      const co = await companyFor(inv);
      await base44.functions.invoke('sendInvoiceEmail', {
        to: client.email,
        from_name: co.company_trading_name,
        subject: `Invoice #${inv.invoice_number} from ${co.company_trading_name}`,
        body: `Dear ${client.contact_name || client.company_name},\n\nPlease find attached your invoice #${inv.invoice_number} for £${(inv.total || 0).toFixed(2)}.\n\nDue date: ${formatUKDate(inv.due_date)}\n\nThank you for your business.\n\n${co.company_trading_name}`,
        invoice_id: inv.id,
        client_id: inv.client_id
      });
      // Mark as emailed (separate from status) and set Sent if not already paid/partially paid
      const emailUpdate = { emailed: true, emailed_at: new Date().toISOString() };
      if (!["Paid", "Partial"].includes(inv.status)) emailUpdate.status = "Sent";
      await base44.entities.Invoice.update(inv.id, emailUpdate);
      setInvoices(prev => prev.map(i => i.id === inv.id ? { ...i, ...emailUpdate } : i));
      alert("Invoice email sent!");
    } catch (error) {
      console.error("Email error:", error);
      alert("Failed to send email: " + (error.message || "Unknown error"));
    }
  };

  // Flatten all payments across all invoices for the "All Payments" view
  const allPayments = invoices
    .filter(inv => !clientFilter || inv.client_id === clientFilter)
    .filter(inv => !filterProduct || (inv.items || []).some(item => {
      const prod = products.find(p => p.id === item.product_id);
      const name = prod?.name || item.name || item.description || "";
      return name.toLowerCase().includes(filterProduct.toLowerCase());
    }))
    .flatMap(inv => {
      const payments = inv.payments || [];
      // If invoice has explicit payment entries, use them
      if (payments.length > 0) {
        return payments.map((p, idx) => ({
          ...p,
          _key: `${inv.id}__${idx}`,
          _idx: idx,
          _synth: false,
          invoice_number: inv.invoice_number,
          invoice_id: inv.id,
          client_name: getClientName(inv.client_id),
          invoice_total: inv.total,
        }));
      }
      // Otherwise synthesize a payment from invoice-level amount_paid (covers EPOS and older invoices)
      if ((inv.amount_paid || 0) > 0 && ["Paid", "Partial"].includes(inv.status)) {
        return [{
          _key: `${inv.id}__synth`,
          _idx: -1,
          _synth: true,
          payment_date: inv.invoice_date,
          amount: inv.amount_paid,
          payment_type: inv.notes?.includes("EPOS") ? (inv.notes.replace("EPOS Sale — ", "") || "EPOS") : "Unknown",
          reference: inv.invoice_number,
          notes: inv.notes || "",
          invoice_number: inv.invoice_number,
          invoice_id: inv.id,
          client_name: getClientName(inv.client_id),
          invoice_total: inv.total,
        }];
      }
      return [];
    })
    .sort((a, b) => (b.payment_date || "").localeCompare(a.payment_date || ""));

  const allPaymentMethods = settingsPaymentMethods;

  const filteredPayments = allPayments.filter(p => {
    if (!isInPeriod(p.payment_date)) return false;
    if (filterPeriod === "custom" && !isInCustomRange(p.payment_date)) return false;
    if (filterMethod !== "all" && p.payment_type !== filterMethod) return false;
    const amt = Math.abs(parseFloat(p.amount) || 0);
    if (filterAmountMin !== "" && amt < parseFloat(filterAmountMin)) return false;
    if (filterAmountMax !== "" && amt > parseFloat(filterAmountMax)) return false;
    if (filterSearch) {
      const s = filterSearch.toLowerCase();
      if (!p.invoice_number?.toLowerCase().includes(s) &&
          !p.client_name?.toLowerCase().includes(s) &&
          !p.reference?.toLowerCase().includes(s) &&
          !p.payment_date?.includes(s) &&
          !String(p.amount)?.includes(s)) return false;
    }
    return true;
  });

  const pmtTotal = filteredPayments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-shrink-0 px-6 pt-6 space-y-4 sticky top-0 z-20 bg-background">
      {fold.compact && (
        <FoldBar fold={fold} icon={PoundSterling} count={view === "invoices" ? filtered.length : filteredPayments.length}
          search={filterSearch} onSearch={setFilterSearch} placeholder={view === "invoices" ? "Search invoices…" : "Search payments…"}
          onNew={() => navigate("/invoices/new")} newTitle="New Invoice" active={hasActiveFilters ? 1 : 0} />
      )}
      {!fold.folded && (
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><PoundSterling className="h-6 w-6 text-primary" /> Invoices</h1>
          <div className="flex bg-muted rounded-lg p-0.5">
            <button onClick={() => { setView("invoices"); setSelectedPayments([]); }} className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${view === "invoices" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>Invoices</button>
            <button onClick={() => { setView("payments"); setSelected([]); }} className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${view === "payments" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>All Payments</button>
          </div>
          {view === "invoices" && (
            <div className="flex gap-6 ml-4 pl-4 border-l border-border text-sm">
              <div>
                <span className="text-muted-foreground">Total Paid</span>
                <p className="text-green-600 font-semibold">£{filtered.reduce((s, i) => s + (i.amount_paid || 0), 0).toFixed(2)}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Outstanding</span>
                <p className="text-yellow-600 font-semibold">£{filtered.filter(i => i.status !== "Write-off" && i.status !== "Cancelled").reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0).toFixed(2)}</p>
              </div>
            </div>
          )}
          {view === "payments" && (
            <div className="flex gap-6 ml-4 pl-4 border-l border-border text-sm">
              <div>
                <span className="text-muted-foreground">Total Paid</span>
                <p className="text-green-600 font-semibold">£{filteredPayments.filter(p => parseFloat(p.amount) > 0).reduce((s, p) => s + (parseFloat(p.amount) || 0), 0).toFixed(2)}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Refunds</span>
                <p className="text-red-500 font-semibold">£{Math.abs(filteredPayments.filter(p => parseFloat(p.amount) < 0).reduce((s, p) => s + (parseFloat(p.amount) || 0), 0)).toFixed(2)}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Net</span>
                <p className="text-primary font-semibold">£{pmtTotal.toFixed(2)}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Transactions</span>
                <p className="text-foreground font-semibold">{filteredPayments.length}</p>
              </div>
            </div>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowExport(true)}><Download className="h-4 w-4 mr-1" /> Export</Button>
          <Button variant="outline" size="sm" onClick={() => { setImportKey(k => k + 1); setShowImport(true); }}><Upload className="h-4 w-4 mr-1" /> Import</Button>
          <Button variant="outline" size="sm" onClick={() => setShowPCPP(true)} className="border-orange-500 text-orange-600 hover:bg-orange-50"><Package className="h-4 w-4 mr-1" /> PCPartPicker</Button>
          <Button variant="outline" size="sm" disabled={deduping} onClick={async () => {
            if (!confirm("This will remove duplicate invoices (keeping the newest of each number) and deduplicate payments. Continue?")) return;
            setDeduping(true);
            try {
              const res = await base44.functions.invoke("deduplicateInvoices", {});
              const { deleted, paymentsDeduped } = res.data;
              alert(`Done! Removed ${deleted} duplicate invoice${deleted !== 1 ? "s" : ""}${paymentsDeduped ? ` and ${paymentsDeduped} duplicate payment${paymentsDeduped !== 1 ? "s" : ""}` : ""}.`);
              load();
            } finally {
              setDeduping(false);
            }
          }}>
            <Copy className="h-4 w-4 mr-1" />{deduping ? "Removing..." : "Remove Duplicates"}
          </Button>
          <Button variant="outline" size="sm" className="border-green-600 text-green-600 hover:bg-green-50" onClick={() => setShowTakePayment(true)}><Wallet className="h-4 w-4 mr-1" /> Take Payment</Button>
          <Button size="sm" className="bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => navigate("/invoices/new")}>
            <Plus className="h-4 w-4 mr-1" /> New Invoice
          </Button>
        </div>
      </div>
      )}

      {selected.length > 0 && (
        <div className="flex items-center gap-3 px-4 py-2 bg-primary/10 border border-primary/30 rounded-lg flex-wrap">
          <span className="text-sm font-medium text-primary">{selected.length} selected</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1">
                <Settings className="h-3.5 w-3.5" /> Change Status
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-44 bg-card z-50" style={{ zIndex: 9999 }}>
              {(invoiceStatuses.length > 0 ? invoiceStatuses.map(s => s.name) : ["Draft", "Sent", "Paid", "Overdue", "Cancelled", "Partial", "Write-off"]).map(status => (
                <DropdownMenuItem key={status} onClick={() => bulkUpdateStatus(status)} className="text-foreground opacity-100">
                  Mark {status}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button size="sm" variant="outline" className="h-7 text-xs text-red-500 border-red-300 hover:bg-red-50" onClick={bulkDelete}><Trash2 className="h-3.5 w-3.5 mr-1" /> Delete</Button>
          <button className="ml-auto text-xs text-muted-foreground hover:text-foreground" onClick={() => setSelected([])}>Clear</button>
        </div>
      )}

      {view === "payments" && selectedPayments.length > 0 && (
        <div className="flex items-center gap-3 px-4 py-2 bg-primary/10 border border-primary/30 rounded-lg flex-wrap">
          <span className="text-sm font-medium text-primary">{selectedPayments.length} payment{selectedPayments.length !== 1 ? "s" : ""} selected</span>
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" disabled={bulkPmtAction === "processing"} onClick={bulkDeletePayments}>
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1 border-orange-300 text-orange-600 hover:bg-orange-50" disabled={bulkPmtAction === "processing"} onClick={bulkRefundPayments}>
            <RefreshCw className="h-3.5 w-3.5" /> Add Refund
          </Button>
          <div className="flex items-center gap-1">
            <select value={bulkPmtMethod} onChange={e => setBulkPmtMethod(e.target.value)}
              className="rounded-md bg-background border border-input text-foreground text-xs h-7 px-2">
              <option value="">Change method…</option>
              {allPaymentMethods.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!bulkPmtMethod || bulkPmtAction === "processing"} onClick={() => bulkChangePaymentMethod(bulkPmtMethod)}>
              Apply
            </Button>
          </div>
          {bulkPmtAction === "processing" && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
          <button className="ml-auto text-xs text-muted-foreground hover:text-foreground" onClick={() => setSelectedPayments([])}>Clear</button>
        </div>
      )}

      {clientFilter && (
        <div className="flex items-center gap-2 px-2 py-1 bg-primary/10 border border-primary/20 rounded-lg text-xs text-primary">
          <span>Filtered by client: <strong>{clients.find(c => c.id === clientFilter)?.company_name || clientFilter}</strong></span>
          <button onClick={() => setClientFilter("")} className="ml-auto text-primary hover:text-primary/80 font-medium">✕ Clear</button>
        </div>
      )}
      {!fold.folded && (
      <div className="space-y-2">
        <div className="flex gap-2 flex-wrap items-center">
          {/* Period */}
           <select value={filterPeriod} onChange={e => { setFilterPeriod(e.target.value); setFilterDateFrom(""); setFilterDateTo(""); }}
             className="rounded-lg bg-muted border border-border text-foreground text-xs px-3 py-1.5 h-9">
             <option value="all">All Time</option>
             <option value="today">Today</option>
             <option value="this_week">This Week</option>
             <option value="last_week">Last Week</option>
             <option value="last_30_days">Last 30 Days</option>
             <option value="this_month">This Month</option>
             <option value="last_month">Last Month</option>
             <option value="this_quarter">This Quarter</option>
             <option value="last_quarter">Last Quarter</option>
             <option value="this_year">This Year</option>
             <option value="last_year">Last Year</option>
             <option value="this_financial_year">This Financial Year</option>
             <option value="last_financial_year">Last Financial Year</option>
             <option value="custom">Custom Range</option>
           </select>
          {/* Method (payments only) */}
          {view === "payments" && (
            <>
              <select value={filterMethod} onChange={e => setFilterMethod(e.target.value)}
                className="rounded-lg bg-muted border border-border text-foreground text-xs px-3 py-1.5 h-9">
                <option value="all">All Methods</option>
                {allPaymentMethods.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </>
          )}
          {/* Product search filter */}
          <Input value={filterProduct} onChange={e => setFilterProduct(e.target.value)}
            placeholder="Filter by product..." className="h-9 text-xs w-48" />
          {/* Tag filter */}
          {availableInvoiceTags.length > 0 && (
            <select value={tagFilter} onChange={e => setTagFilter(e.target.value)} className={`rounded-lg bg-muted border border-border text-foreground text-xs px-3 py-1.5 h-9 ${tagFilter ? "border-primary text-primary" : ""}`}>
              <option value="">All Tags</option>
              {availableInvoiceTags.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
          {/* Amount range */}
          <div className="flex items-center gap-1">
            <Input value={filterAmountMin} onChange={e => setFilterAmountMin(e.target.value)} placeholder="Min £" type="number" className="w-24 h-9 text-xs" />
            <span className="text-muted-foreground text-xs">–</span>
            <Input value={filterAmountMax} onChange={e => setFilterAmountMax(e.target.value)} placeholder="Max £" type="number" className="w-24 h-9 text-xs" />
          </div>
          {/* Status buttons (invoices only) */}
          {view === "invoices" && (
             <div className="flex gap-1 flex-wrap items-center">
                {["All", "Outstanding", ...(() => { const base = invoiceStatuses.length > 0 ? invoiceStatuses.map(s => s.name) : ["Draft", "Sent", "Paid", "Overdue", "Cancelled", "Partial", "Write-off"]; return base.includes("Draft") ? base : ["Draft", ...base]; })()].map(s => (
                 <button key={s} onClick={() => setStatusFilter(s)}
                   className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${statusFilter === s ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"}`}>{s}</button>
               ))}
               {/* Hide statuses dropdown */}
               <div className="relative" ref={hideStatusRef}>
                 <button
                   onClick={() => setShowHideStatusDropdown(v => !v)}
                   className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${hiddenStatuses.length > 0 ? "border-orange-400 bg-orange-50 text-orange-700" : "border-border bg-muted text-muted-foreground hover:text-foreground"}`}
                   title="Hide statuses from list"
                 >
                   <EyeOff className="h-3.5 w-3.5" />
                   {hiddenStatuses.length > 0 ? `Hiding (${hiddenStatuses.length})` : "Hide"}
                 </button>
                 {showHideStatusDropdown && (
                   <div className="absolute left-0 top-full mt-1 z-50 bg-card border border-border rounded-xl shadow-xl min-w-44 py-1">
                     <p className="text-xs text-muted-foreground px-3 pt-2 pb-1 font-medium">Hide from list:</p>
                     {(invoiceStatuses.length > 0 ? invoiceStatuses.map(s => s.name) : ["Draft", "Sent", "Paid", "Overdue", "Cancelled", "Partial", "Write-off"]).map(status => (
                       <label key={status} className="flex items-center gap-2 px-3 py-1.5 hover:bg-muted cursor-pointer text-sm">
                         <input type="checkbox" checked={hiddenStatuses.some(s => s.toLowerCase().replace(/[-\s]/g, "") === status.toLowerCase().replace(/[-\s]/g, ""))} onChange={() => toggleHideStatus(status)} className="rounded" />
                         <span className={hiddenStatuses.includes(status) ? "text-muted-foreground line-through" : "text-foreground"}>{status}</span>
                       </label>
                     ))}
                     {hiddenStatuses.length > 0 && (
                       <button onClick={() => { setHiddenStatuses([]); localStorage.setItem("invoices_hidden_statuses", "[]"); }} className="w-full text-left px-3 py-1.5 text-xs text-red-500 hover:bg-muted border-t border-border mt-1">
                         Show all
                       </button>
                     )}
                   </div>
                 )}
               </div>
             </div>
           )}
          {/* Text search */}
          <div className={`relative flex-1 min-w-48 ${fold.compact ? "hidden" : ""}`}>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input value={filterSearch} onChange={e => setFilterSearch(e.target.value)}
              placeholder={view === "invoices" ? "Search invoice #, client, notes..." : "Search invoice, client, reference, amount, date..."}
              className="pl-9 h-9 text-xs" />
          </div>
          {hasActiveFilters && (
            <button onClick={clearFilters} className="text-xs text-muted-foreground hover:text-foreground px-2 underline whitespace-nowrap">Clear</button>
          )}
        </div>
        {filterPeriod === "custom" && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">From</span>
            <Input type="date" value={filterDateFrom} onChange={e => setFilterDateFrom(e.target.value)} className="w-36 h-8 text-xs" />
            <span className="text-xs text-muted-foreground">To</span>
            <Input type="date" value={filterDateTo} onChange={e => setFilterDateTo(e.target.value)} className="w-36 h-8 text-xs" />
          </div>
        )}
      </div>
      )}
      </div>
      <div className={`flex-1 overflow-auto px-6 pb-6 ${fold.compact ? "pt-1" : "pt-4"}`}>
      {view === "invoices" ? (
      <div className="space-y-2">
      <div className="bg-card border border-border rounded-xl">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-border bg-muted">
              <th className="px-4 py-3 w-10"><input type="checkbox" checked={filtered.length > 0 && selected.length === filtered.length} onChange={() => toggleAll(filtered)} className="rounded" /></th>
              {[["invoice_number", "Invoice #"],
               ["client_id", "Client"], ["invoice_date", "Date"], ["due_date", "Due Date"], ["total", "Total"], ["amount_paid", "Paid"], ["status", "Status"]].map(([f, l]) => (
                <th key={f} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort(f)}>
                  <span className="flex items-center gap-1">{l} <SortIcon field={f} /></span>
                </th>
              ))}
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Emailed</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading ? <tr><td colSpan={9} className="py-16"><div className="flex flex-col items-center gap-3 text-muted-foreground"><Loader2 className="h-7 w-7 animate-spin text-primary" /><span className="text-sm font-medium">Loading invoices and client data.....</span></div></td></tr>
              : filtered.length === 0 ? <tr><td colSpan={9} className="text-center py-12 text-muted-foreground">No invoices found</td></tr>
                : filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(inv => (
                  <tr key={inv.id}
                   onDoubleClick={() => navigate(`/invoices/${inv.id}`)}
                   className={`border-b border-border hover:bg-muted/50 transition-colors cursor-pointer ${selected.includes(inv.id) ? "bg-primary/10 dark:bg-primary/10" : ""}`}>
                     <td className={`px-4 ${py}`} onClick={e => { e.stopPropagation(); toggleSelect(inv.id); }}>
                       <input type="checkbox" checked={selected.includes(inv.id)} onChange={() => toggleSelect(inv.id)} className="rounded" />
                     </td>
                     <td className={`px-4 ${py} font-mono text-xs font-medium text-foreground`}>{inv.invoice_number}</td>
                     <td className={`px-4 ${py} text-foreground`} onClick={e => { e.stopPropagation(); navigate(`/clients/${inv.client_id}`); }}>{getClientName(inv.client_id)}</td>
                    <td className={`px-4 ${py} text-muted-foreground`}>{formatDate(inv.invoice_date)}</td>
                    <td className={`px-4 ${py} text-muted-foreground`}>{formatDate(inv.due_date)}</td>
                    <td className={`px-4 ${py} font-medium text-foreground`}>£{(inv.total || 0).toFixed(2)}</td>
                    <td className={`px-4 ${py} text-green-600`}>{inv.status === "Write-off" ? "-" : `£${(inv.amount_paid || 0).toFixed(2)}`}</td>
                    <td className={`px-4 ${py}`}>
                      {(() => { const d = invoiceStatusDisplay(inv); return <span className={`px-2 py-0.5 rounded text-xs bg-${d.color}-500/20 text-${d.color}-600`}>{d.label}</span>; })()}
                    </td>
                    <td className={`px-4 ${py}`}>
                      {inv.emailed ? (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" title={inv.emailed_at ? `Emailed ${new Date(inv.emailed_at).toLocaleString("en-GB")}` : "Emailed"}>
                          <Mail className="h-2.5 w-2.5" />Yes
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className={`px-4 ${py}`}>
                      <div className="flex gap-1 items-center">
                      {inv.ticket_id && (
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-primary" onClick={async (e) => { 
                          e.stopPropagation(); 
                          try {
                            await base44.entities.Ticket.get(inv.ticket_id);
                            navigate(`/tickets/${inv.ticket_id}`);
                          } catch (err) {
                            if (err.message?.includes("not found")) {
                              alert("This ticket no longer exists.");
                            } else {
                              console.warn("Failed to load ticket:", err);
                            }
                          }
                        }} title="View linked ticket"><Ticket className="h-3.5 w-3.5" /></Button>
                      )}
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => printInvoice(inv)} title="Print"><Printer className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => emailInvoice(inv)} title="Email"><Mail className="h-3.5 w-3.5" /></Button>
                        <DropdownMenu>
                           <DropdownMenuTrigger asChild>
                             <Button variant="ghost" size="icon" className="h-7 w-7"><MoreVertical className="h-3.5 w-3.5 text-foreground" /></Button>
                           </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-44 bg-card z-50" style={{ zIndex: 9999 }}>
                            <DropdownMenuItem onClick={() => navigate(`/invoices/${inv.id}`)} className="text-foreground opacity-100">Edit</DropdownMenuItem>
                            <DropdownMenuItem onClick={async (e) => { e.stopPropagation(); const numRes = await base44.functions.invoke('getNextInvoiceNumber', {}).catch(() => ({ data: {} })); const cloned = { ...inv, id: undefined, invoice_number: numRes.data?.invoice_number || "", status: "Draft", amount_paid: 0, payments: [], payment_audit_log: [] }; setEditInvoice(cloned); setShowModal(true); }} className="text-primary opacity-100">Clone & Edit</DropdownMenuItem>
                            <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setPaymentInvoice(inv); }} className="text-green-600 opacity-100">Record Payment</DropdownMenuItem>
                            <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setManagePaymentsInvoice(inv); }} className="text-primary opacity-100">Manage Payments</DropdownMenuItem>
                            <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setRecurringInvoice(inv); }} className="text-purple-600 opacity-100">Make Recurring</DropdownMenuItem>
                            <DropdownMenuItem onClick={(e) => { e.stopPropagation(); if (confirm(`Delete invoice ${inv.invoice_number}?`)) base44.entities.Invoice.delete(inv.id).then(load); }} className="text-red-500 opacity-100">Delete</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {/* Pagination */}
      {filtered.length > PAGE_SIZE && (
        <div className="flex items-center justify-between px-2 py-1">
          <span className="text-xs text-muted-foreground">
            Showing {Math.min((page - 1) * PAGE_SIZE + 1, filtered.length)}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} invoices
          </span>
          <div className="flex items-center gap-1">
            <button disabled={page === 1} onClick={() => setPage(1)} className="px-2 py-1 rounded text-xs border border-border disabled:opacity-30 hover:bg-muted">«</button>
            <button disabled={page === 1} onClick={() => setPage(p => p - 1)} className="px-2 py-1 rounded text-xs border border-border disabled:opacity-30 hover:bg-muted">‹ Prev</button>
            {Array.from({ length: Math.ceil(filtered.length / PAGE_SIZE) }, (_, i) => i + 1)
              .filter(p => p === 1 || p === Math.ceil(filtered.length / PAGE_SIZE) || Math.abs(p - page) <= 2)
              .reduce((acc, p, idx, arr) => {
                if (idx > 0 && p - arr[idx - 1] > 1) acc.push("...");
                acc.push(p);
                return acc;
              }, [])
              .map((p, i) => p === "..." ? (
                <span key={`ellipsis-${i}`} className="px-1 text-xs text-muted-foreground">…</span>
              ) : (
                <button key={p} onClick={() => setPage(p)} className={`px-2.5 py-1 rounded text-xs border ${page === p ? "bg-primary text-white border-primary" : "border-border hover:bg-muted"}`}>{p}</button>
              ))
            }
            <button disabled={page >= Math.ceil(filtered.length / PAGE_SIZE)} onClick={() => setPage(p => p + 1)} className="px-2 py-1 rounded text-xs border border-border disabled:opacity-30 hover:bg-muted">Next ›</button>
            <button disabled={page >= Math.ceil(filtered.length / PAGE_SIZE)} onClick={() => setPage(Math.ceil(filtered.length / PAGE_SIZE))} className="px-2 py-1 rounded text-xs border border-border disabled:opacity-30 hover:bg-muted">»</button>
          </div>
        </div>
      )}
      </div>
      ) : (
      /* All Payments view */
      <div className="bg-card border border-border rounded-xl">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-border bg-muted">
               <th className="px-4 py-3 w-10"><input type="checkbox" checked={filteredPayments.length > 0 && selectedPayments.length === filteredPayments.length} onChange={() => toggleAllPayments(filteredPayments)} className="rounded" /></th>
               <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Date</th>
               <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Invoice #</th>
               <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Client</th>
               <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Method</th>
               <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Reference</th>
               <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Amount</th>
               <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground" />
             </tr>
           </thead>
          <tbody>
            {loading ? <tr><td colSpan={7} className="py-16"><div className="flex flex-col items-center gap-3 text-muted-foreground"><Loader2 className="h-7 w-7 animate-spin text-primary" /><span className="text-sm font-medium">Loading payment data.....</span></div></td></tr>
              : filteredPayments.length === 0
                ? <tr><td colSpan={7} className="text-center py-12 text-muted-foreground">No payments found</td></tr>
                : filteredPayments.map((p, i) => (
                    <tr key={p._key || i} className={`border-b border-border hover:bg-muted/50 transition-colors ${selectedPayments.includes(p._key) ? "bg-primary/10 dark:bg-primary/10" : ""}`}>
                     <td className={`px-4 ${py}`} onClick={e => { e.stopPropagation(); toggleSelectPayment(p._key); }}>
                       <input type="checkbox" checked={selectedPayments.includes(p._key)} onChange={() => toggleSelectPayment(p._key)} className="rounded" />
                     </td>
                      <td className={`px-4 ${py} text-muted-foreground`}>{formatDate(p.payment_date)}</td>
                      <td className={`px-4 ${py} font-mono text-xs font-medium text-foreground`}>{p.invoice_number}</td>
                      <td className={`px-4 ${py} text-foreground`}>{p.client_name}</td>
                      <td className={`px-4 ${py}`}>
                        <span className="px-2 py-0.5 rounded text-xs bg-muted text-muted-foreground">{p.payment_type}</span>
                      </td>
                      <td className={`px-4 ${py} text-muted-foreground text-xs`}>{p.reference || "-"}</td>
                      <td className={`px-4 ${py} font-semibold ${parseFloat(p.amount) < 0 ? "text-red-500" : "text-green-600"}`}>
                        {parseFloat(p.amount) < 0 ? "-" : "+"}£{Math.abs(parseFloat(p.amount) || 0).toFixed(2)}
                      </td>
                      <td className={`px-4 ${py}`}>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-primary" onClick={() => { setSelectedPaymentInvoiceId(p.invoice_id); setManagePaymentsInvoice(invoices.find(inv => inv.id === p.invoice_id)); }} title="Manage Payment"><Settings className="h-3.5 w-3.5" /></Button>
                      </td>
                    </tr>
                  ))
            }
          </tbody>
          {filteredPayments.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-border bg-muted/50">
                <td colSpan={7} className="px-4 py-2.5 text-xs font-semibold text-muted-foreground text-right">
                  {filteredPayments.length} payment{filteredPayments.length !== 1 ? "s" : ""} — Total:
                </td>
                <td className={`px-4 py-2.5 font-bold text-sm ${pmtTotal < 0 ? "text-red-500" : "text-green-600"}`}>
                  £{pmtTotal.toFixed(2)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      )}
      </div>
      {showExport && (
        <ExportModal
          title="Invoices"
          columns={EXPORT_COLUMNS}
          rows={invoices}
          clients={clients}
          entity={base44.entities.Invoice}
          onClose={() => setShowExport(false)}
          altTitle="Payments"
          altRows={allPayments}
          altColumns={[
            { key: "payment_date", label: "Date" },
            { key: "invoice_number", label: "Invoice #" },
            { key: "client_name", label: "Client" },
            { key: "payment_type", label: "Method" },
            { key: "reference", label: "Reference" },
            { key: "amount", label: "Amount" },
          ]}
        />
      )}
      {showImport && (
        <ImportCSVModal key={importKey} title="Invoices" fieldMap={INVOICE_FIELD_MAP} requiredFields={["invoice_number"]}
          sampleRow={{ invoice_number: "INV-001", client_id: "", status: "Draft", invoice_date: "2024-01-15", due_date: "2024-02-15", subtotal: "100.00", vat_amount: "20.00", total: "120.00", amount_paid: "0", notes: "" }}
          onImport={handleImport} onClose={() => setShowImport(false)} />
      )}
      {showPCPP && (
        <PCPartPickerImportModal
          clients={clients}
          onClose={() => setShowPCPP(false)}
          onImported={(invoiceId) => { setShowPCPP(false); load(); navigate(`/invoices/${invoiceId}`); }}
        />
      )}
      {showModal && <InvoiceFormModal invoice={editInvoice} clients={clients} onClose={() => setShowModal(false)} onSave={() => { setShowModal(false); load(); }} />}
      {paymentInvoice && <RecordPaymentModal invoice={paymentInvoice} clients={clients} onClose={() => setPaymentInvoice(null)} onSave={() => { setPaymentInvoice(null); load(); }} />}
      {managePaymentsInvoice && <ManagePaymentsModal invoice={managePaymentsInvoice} clients={clients} onClose={() => setManagePaymentsInvoice(null)} onSave={() => { setManagePaymentsInvoice(null); load(); }} />}
      {showTakePayment && <TakePaymentModal clients={clients} onClose={() => setShowTakePayment(false)} onSave={() => setShowTakePayment(false)} />}
      {recurringInvoice && (
        <RecurringScheduleFormModal
          schedule={{
            client_id: recurringInvoice.client_id,
            reference_entity_type: "Invoice",
            reference_entity_id: recurringInvoice.id,
            name: `Recurring - ${recurringInvoice.invoice_number || "Invoice"}`,
          }}
          onClose={() => setRecurringInvoice(null)}
          onSave={() => { setRecurringInvoice(null); }}
        />
      )}
    </div>
  );
}
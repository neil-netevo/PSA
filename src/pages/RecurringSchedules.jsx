import { useState, useEffect } from "react";
import { useVat, lineRate } from "@/lib/vat";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { resolveUnitCost } from "@/lib/supplierCost";
import { Plus, RefreshCw, Trash2, ToggleLeft, ToggleRight, Calendar, FileText, ChevronUp, ChevronDown, AlertCircle, Settings2, Ticket, Search, X, Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import RecurringScheduleFormModal from "@/components/recurring/RecurringScheduleFormModal";
import ExportModal from "@/components/shared/ExportModal";
import ImportEntityModal from "@/components/shared/ImportEntityModal";
import InvoiceFormModal from "@/components/invoices/InvoiceFormModal";
import { useAuth } from "@/lib/AuthContext";
import { formatDate } from "@/lib/utils";

const FREQ_COLORS = {
  Daily: "bg-purple-100 text-purple-700",
  Weekly: "bg-blue-100 text-blue-700",
  Monthly: "bg-green-100 text-green-700",
  Annually: "bg-orange-100 text-orange-700",
};

export default function RecurringSchedules() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [schedules, setSchedules] = useState([]);
  const [clients, setClients] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editSchedule, setEditSchedule] = useState(null);
  const [generatingInvoice, setGeneratingInvoice] = useState(null);
  const [newInvoice, setNewInvoice] = useState(null);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [sortField, setSortField] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const [filterType, setFilterType] = useState("all");
  const [filterFrequency, setFilterFrequency] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [deletingScheduleId, setDeletingScheduleId] = useState(null);
  const [statusFilter, setStatusFilter] = useState(() => localStorage.getItem("recurring_status_filter") || "all");
  const [showExport, setShowExport] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const EXPORT_COLUMNS = [
    { key: "name", label: "Schedule" },
    { key: "client_id", label: "Client" },
    { key: "reference_entity_type", label: "Type" },
    { key: "frequency", label: "Frequency" },
    { key: "start_date", label: "Start Date" },
    { key: "next_run_date", label: "Next Run" },
    { key: "last_run_date", label: "Last Run" },
    { key: "is_active", label: "Active" },
  ];
  
  const DEFAULT_COLUMNS = [
    { key: "name", label: "Name", visible: true },
    { key: "client_id", label: "Client", visible: true },
    { key: "reference_entity_type", label: "Type", visible: true },
    { key: "frequency", label: "Frequency", visible: true },
    { key: "amount", label: "Amount", visible: true },
    { key: "start_date", label: "Start Date", visible: true },
    { key: "next_run_date", label: "Next Run", visible: true },
    { key: "last_run_date", label: "Last Run", visible: false },
    { key: "is_active", label: "Status", visible: true },
  ];
  
  const [visibleColumns, setVisibleColumns] = useState(() => {
    const saved = localStorage.getItem(`recurring_columns_${user?.id}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return DEFAULT_COLUMNS.map(col => ({ ...col, visible: parsed.find(c => c.key === col.key)?.visible ?? true }));
      } catch { return DEFAULT_COLUMNS; }
    }
    return DEFAULT_COLUMNS;
  });
  
  const toggleColumn = (key) => {
    const updated = visibleColumns.map(col => col.key === key ? { ...col, visible: !col.visible } : col);
    setVisibleColumns(updated);
    localStorage.setItem(`recurring_columns_${user?.id}`, JSON.stringify(updated));
  };
  
  const resetColumns = () => {
    setVisibleColumns(DEFAULT_COLUMNS);
    localStorage.removeItem(`recurring_columns_${user?.id}`);
  };

  const [invoiceTotals, setInvoiceTotals] = useState({});
  const vat = useVat();
  const [showVatIncRaw, setShowVatInc] = useState(() => localStorage.getItem("recurring_vat_inc") !== "false");
  const showVatInc = showVatIncRaw && vat.on;

  const load = async () => {
    setLoading(true);
    try {
      const data = await base44.entities.RecurringSchedule.list("-created_date");
      setSchedules(data);
      const clientIds = [...new Set(data.map(s => s.client_id).filter(Boolean))];
      const cl = clientIds.length > 0 ? await base44.entities.Client.list() : [];
      setClients(cl);
      const productIds = new Set();
      for (const s of data) {
        for (const item of (s.line_items || [])) {
          if (item.product_id) productIds.add(item.product_id);
        }
      }
      const prod = productIds.size > 0 ? await base44.entities.Product.list() : [];
      setProducts(prod);

      // Load template invoice totals — fetch all at once and filter client-side
      const invoiceSchedules = data.filter(s => s.reference_entity_type === "Invoice" && s.reference_entity_id);
      if (invoiceSchedules.length > 0) {
        const invoiceIds = new Set(invoiceSchedules.map(s => s.reference_entity_id));
        const allInvoices = await base44.entities.Invoice.filter({ is_recurring: true });
        const totalsMap = {};
        for (const inv of allInvoices) {
          if (invoiceIds.has(inv.id)) {
            totalsMap[inv.id] = { subtotal: inv.subtotal || 0, total: inv.total || 0 };
          }
        }
        setInvoiceTotals(totalsMap);
      }
    } finally {
      setLoading(false);
    }
  };

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "—";
  
  // Returns { exVat, incVat } — after applying the schedule-level discount
  const calculateAmounts = (s) => {
    let exVat = 0, incVat = 0;
    let haveLineItems = false;
    if (s.line_items && s.line_items.length > 0) {
      for (const item of s.line_items) {
        const qty = item.quantity || item.qty || 1;
        const unitPrice = item.unit_price || item.sell_price || item.price || 0;
        const lineEx = item.total_price ?? (qty * unitPrice);
        const vatRate = lineRate(item.vat_rate, vat);
        const lineInc = vat.on ? (item.total_price_inc_vat ?? (lineEx * (1 + vatRate / 100))) : lineEx;
        exVat += lineEx;
        incVat += lineInc;
      }
      if (exVat > 0 || incVat > 0) haveLineItems = true;
    }
    // Fall back to template invoice totals
    if (!haveLineItems && s.reference_entity_id && invoiceTotals[s.reference_entity_id]) {
      const t = invoiceTotals[s.reference_entity_id];
      exVat = t.subtotal || 0;
      incVat = t.total || 0;
    }
    // Apply schedule-level discount to get the actual charge
    const discountType = s.discount_type || "none";
    const discountValue = parseFloat(s.discount_value) || 0;
    if (discountType !== "none" && discountValue > 0 && exVat > 0) {
      const discountAmount = discountType === "percentage"
        ? exVat * (discountValue / 100)
        : Math.min(discountValue, exVat);
      const ratio = (exVat - discountAmount) / exVat;
      incVat = incVat * ratio;
      exVat = exVat - discountAmount;
    }
    return { exVat, incVat };
  };

  const calculateAmount = (s) => {
    const { exVat, incVat } = calculateAmounts(s);
    return showVatInc ? incVat : exVat;
  };

  // Total cost (what we pay suppliers) for the products/services in a schedule
  const calculateCostAmount = (s) => {
    if (!s.line_items || s.line_items.length === 0) return 0;
    const exVat = s.line_items.reduce((sum, item) => {
      const qty = item.quantity || item.qty || 1;
      const unitCost = resolveUnitCost(item, products.find(p => p.id === item.product_id), { useLivePrice: s.keep_prices_updated });
      return sum + (unitCost * qty);
    }, 0);
    const incVat = s.line_items.reduce((sum, item) => {
      const qty = item.quantity || item.qty || 1;
      const unitCost = resolveUnitCost(item, products.find(p => p.id === item.product_id), { useLivePrice: s.keep_prices_updated });
      const vatRate = lineRate(item.vat_rate, vat);
      return sum + (unitCost * qty * (1 + vatRate / 100));
    }, 0);
    return showVatInc ? incVat : exVat;
  };

  // Convert a schedule's per-run amount to monthly equivalent
  const toMonthlyAmount = (s) => {
    const amount = calculateAmount(s);
    if (!s.is_active) return 0;
    const interval = s.interval || 1;
    switch (s.frequency) {
      case "Daily":   return amount * (365 / 12) / interval;
      case "Weekly":  return amount * (52 / 12) / interval;
      case "Monthly": return amount / interval;
      case "Annually": return amount / (12 * interval);
      default: return 0;
    }
  };

  const totalMonthly = schedules.filter(s => s.is_active).reduce((sum, s) => sum + toMonthlyAmount(s), 0);
  const totalAnnual = totalMonthly * 12;
  const toMonthlyCost = (s) => {
    const cost = calculateCostAmount(s);
    if (!s.is_active || !cost) return 0;
    const interval = s.interval || 1;
    switch (s.frequency) {
      case "Daily":    return cost * (365 / 12) / interval;
      case "Weekly":   return cost * (52 / 12) / interval;
      case "Monthly":  return cost / interval;
      case "Annually": return cost / (12 * interval);
      default: return 0;
    }
  };
  const totalCostMonthly = schedules.filter(s => s.is_active).reduce((sum, s) => sum + toMonthlyCost(s), 0);
  const totalCostAnnual = totalCostMonthly * 12;

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  const filteredSchedules = schedules.filter(s => {
    if (statusFilter === "active" && !s.is_active) return false;
    if (statusFilter === "paused" && s.is_active) return false;
    if (filterType !== "all" && s.reference_entity_type !== filterType) return false;
    if (filterFrequency !== "all" && s.frequency !== filterFrequency) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const clientName = getClientName(s.client_id).toLowerCase();
      if (!s.name?.toLowerCase().includes(q) && !clientName.includes(q)) return false;
    }
    return true;
  });

  const sortedSchedules = [...filteredSchedules].sort((a, b) => {
    let aVal = a[sortField];
    let bVal = b[sortField];
    if (!aVal) aVal = "";
    if (!bVal) bVal = "";
    if (typeof aVal === "string") aVal = aVal.toLowerCase();
    if (typeof bVal === "string") bVal = bVal.toLowerCase();
    const cmp = aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
    return sortDir === "asc" ? cmp : -cmp;
  });

  const SortHeader = ({ field, label }) => (
    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:bg-muted/70 transition-colors" onClick={() => handleSort(field)}>
      <div className="flex items-center gap-1.5">
        {label}
        {sortField === field && (sortDir === "asc" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />)}
      </div>
    </th>
  );

  useEffect(() => { load(); }, []);

  const toggleActive = async (s) => {
    await base44.entities.RecurringSchedule.update(s.id, { is_active: !s.is_active });
    load();
  };

  const deleteSchedule = async (schedule) => {
    // Check if schedule items contain subscriptions
    const hasSubscription = (schedule.line_items || []).some(item => {
      const text = `${item.description || ""} ${item.short_description || ""}`.toLowerCase();
      return ["subscription", "recurring", "licence", "license", "hosted", "hosting", "support contract", "maintenance", "retainer", "saas", "managed"].some(kw => text.includes(kw));
    });

    if (hasSubscription) {
      setDeleteConfirm(schedule);
    } else {
      if (!confirm("Delete this recurring schedule?")) return;
      await base44.entities.RecurringSchedule.delete(schedule.id);
      load();
    }
  };

  const confirmDelete = async (schedule) => {
    setDeletingScheduleId(schedule.id);
    try {
      // Call backend to remove subscription from integrated app
      await base44.functions.invoke("deleteSubscriptionFromIntegration", {
        schedule_id: schedule.id,
        line_items: schedule.line_items || [],
      });
      // Delete the schedule
      await base44.entities.RecurringSchedule.delete(schedule.id);
      setDeleteConfirm(null);
      load();
    } catch (err) {
      alert(`Error deleting subscription: ${err.message}`);
      setDeletingScheduleId(null);
    }
  };

  const editTemplateInvoice = async (s) => {
    if (s.reference_entity_type !== "Invoice") return;
    let original = null;
    if (s.reference_entity_id) {
      const templates = await base44.entities.Invoice.filter({ id: s.reference_entity_id });
      original = templates[0] || null;
    }
    if (!original) {
      // No template — create a new blank draft linked to this schedule to act as the template
      const res = await base44.functions.invoke("getNextInvoiceNumber", {});
      const blank = await base44.entities.Invoice.create({
        client_id: s.client_id,
        invoice_number: "",
        invoice_date: "",
        due_date: "",
        status: "Draft",
        items: s.line_items || [],
        subtotal: 0,
        vat_amount: 0,
        total: 0,
        amount_paid: 0,
        payments: [],
        payment_audit_log: [],
        is_recurring: true,
        recurring_schedule_id: s.id,
        source_type: "Recurring",
      });
      await base44.entities.RecurringSchedule.update(s.id, { reference_entity_id: blank.id });
      await load();
      setEditingTemplate(blank);
      return;
    }

    // If the original has been paid or has payments, create a clean copy to use as the template
    const needsCopy = original.status === "Paid" || original.status === "Partial" ||
      (original.payments && original.payments.length > 0) || (original.amount_paid && original.amount_paid > 0);

    if (needsCopy) {
      const res = await base44.functions.invoke("getNextInvoiceNumber", {});
      const invoiceNumber = res.data?.invoice_number || `TMPL-${Date.now().toString().slice(-6)}`;
      const copy = await base44.entities.Invoice.create({
        ...original,
        id: undefined,
        invoice_number: "",
        invoice_date: "",
        due_date: "",
        status: "Draft",
        amount_paid: 0,
        payments: [],
        payment_audit_log: [],
        is_recurring: true,
        recurring_schedule_id: s.id,
        source_type: "Recurring",
      });
      // Update the schedule to point to the new clean template
      await base44.entities.RecurringSchedule.update(s.id, { reference_entity_id: copy.id });
      await load();
      setEditingTemplate(copy);
    } else {
      setEditingTemplate({ ...original, invoice_number: "", invoice_date: "", due_date: "" });
    }
  };

  const generateTicketFromSchedule = async (s) => {
    if (s.reference_entity_type !== "Ticket") return;
    const tmpl = s.ticket_template || {};
    if (!tmpl.title) { alert("This schedule has no ticket template configured. Please edit the schedule."); return; }
    setGeneratingInvoice(s.id); // reuse loading state
    try {
      const res = await base44.functions.invoke("getNextTicketNumber", {});
      const ticketNumber = res.data?.ticket_number || `TKT-${Date.now().toString().slice(-6)}`;
      await base44.entities.Ticket.create({
        ticket_number: ticketNumber,
        title: tmpl.title,
        ticket_type: tmpl.ticket_type || "Managed Services",
        priority: tmpl.priority || "Normal",
        description: tmpl.description || "",
        assigned_to: tmpl.assigned_to || "",
        status: "New",
        client_id: s.client_id || "",
        is_recurring: true,
        recurring_schedule_id: s.id,
      });
      await base44.entities.RecurringSchedule.update(s.id, { last_run_date: new Date().toISOString().split("T")[0] });
      load();
      alert(`Ticket "${tmpl.title}" created successfully.`);
    } finally {
      setGeneratingInvoice(null);
    }
  };

  const generateInvoiceFromSchedule = async (s) => {
    if (s.reference_entity_type !== "Invoice") {
      alert("Only Invoice-type schedules can generate invoices here.");
      return;
    }
    setGeneratingInvoice(s.id);
    try {
      // Load the template invoice if one is linked
      let template = null;
      if (s.reference_entity_id) {
        const templates = await base44.entities.Invoice.filter({ id: s.reference_entity_id });
        template = templates[0] || null;
      }
      // Get next invoice number
      const res = await base44.functions.invoke("getNextInvoiceNumber", {});
      const invoiceNumber = res.data?.invoice_number || `INV-${Date.now().toString().slice(-6)}`;
      const today = new Date().toISOString().split("T")[0];

      let created;
      if (template) {
        // Build new invoice from template (strip id, dates, status)
        created = await base44.entities.Invoice.create({
          client_id: template.client_id,
          invoice_number: invoiceNumber,
          invoice_date: today,
          due_date: template.due_date || "",
          status: "Draft",
          // Copied lines take today's VAT setting (an older template may have charged VAT).
          ...(() => {
            const items = (template.items || []).map(i => ({ ...i, vat_rate: lineRate(i.vat_rate, vat) }));
            const lineVat = items.reduce((sum, i) => sum + (Number(i.price ?? i.unit_price) || 0) * (Number(i.qty ?? i.quantity) || 1) * ((i.vat_rate || 0) / 100), 0);
            const rawSub = items.reduce((sum, i) => sum + (Number(i.price ?? i.unit_price) || 0) * (Number(i.qty ?? i.quantity) || 1), 0);
            const subtotal = Number(template.subtotal) || 0; // keeps any invoice-level discount
            const vat_amount = Math.round((rawSub > 0 ? lineVat * (subtotal / rawSub) : 0) * 100) / 100;
            return { items, subtotal, vat_amount, total: Math.round((subtotal + vat_amount) * 100) / 100 };
          })(),
          payment_terms: template.payment_terms || "",
          notes: template.notes || "",
          client_po_ref: template.client_po_ref || "",
          amount_paid: 0,
          payments: [],
          payment_audit_log: [],
          source_type: "Recurring",
          recurring_schedule_id: s.id,
          is_recurring: true,
        });
      } else {
        // No template — create a new invoice from scratch using schedule line items
        const items = s.line_items || [];
        const subtotal = Math.round(items.reduce((sum, i) => sum + (i.price || 0) * (i.qty || 1), 0) * 100) / 100;
        const vat_amount = Math.round(items.reduce((sum, i) => sum + (i.price || 0) * (i.qty || 1) * (lineRate(i.vat_rate, vat) / 100), 0) * 100) / 100;
        const total = Math.round((subtotal + vat_amount) * 100) / 100;
        created = await base44.entities.Invoice.create({
          client_id: s.client_id,
          invoice_number: invoiceNumber,
          invoice_date: today,
          due_date: "",
          status: "Draft",
          items,
          subtotal,
          vat_amount,
          total,
          payment_terms: s.payment_terms || "",
          notes: s.invoice_notes || "",
          amount_paid: 0,
          payments: [],
          payment_audit_log: [],
          source_type: "Recurring",
          recurring_schedule_id: s.id,
          is_recurring: true,
        });
      }
      setNewInvoice(created);
    } finally {
      setGeneratingInvoice(null);
    }
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <RefreshCw className="h-6 w-6 text-primary" /> Recurring Schedules
        </h1>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowImport(true)}><Upload className="h-4 w-4 mr-1" /> Import</Button>
          <Button variant="outline" size="sm" onClick={() => setShowExport(true)}><Download className="h-4 w-4 mr-1" /> Export</Button>
          {vat.on && <button
            onClick={() => {
              const next = !showVatInc;
              setShowVatInc(next);
              localStorage.setItem("recurring_vat_inc", String(next));
            }}
            className="text-xs px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-muted transition-colors font-medium text-muted-foreground"
          >
            {showVatInc ? "Inc. VAT" : "Ex. VAT"}
          </button>}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <Settings2 className="h-4 w-4 mr-1" /> Columns
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground border-b">Visible Columns</div>
              {visibleColumns.map(col => (
                <DropdownMenuItem key={col.key} onClick={(e) => { e.preventDefault(); toggleColumn(col.key); }} className="cursor-pointer">
                  <Checkbox checked={col.visible} className="mr-2" />
                  {col.label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={resetColumns} className="text-xs text-muted-foreground">Reset to Default</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button size="sm" className="bg-primary hover:bg-primary/90"
            onClick={() => { setEditSchedule(null); setShowModal(true); }}>
            <Plus className="h-4 w-4 mr-1" /> New Schedule
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1">Monthly Recurring Revenue</p>
          <p className="text-2xl font-bold text-foreground">£{totalMonthly.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
          <p className="text-xs text-muted-foreground mt-1">After discount{vat.on ? (showVatInc ? " · Inc. VAT" : " · Ex. VAT") : ""}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1">Annual Recurring Revenue</p>
          <p className="text-2xl font-bold text-primary">£{totalAnnual.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
          <p className="text-xs text-muted-foreground mt-1">After discount{vat.on ? (showVatInc ? " · Inc. VAT" : " · Ex. VAT") : ""}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1">Total Product/Service Cost</p>
          <p className="text-2xl font-bold text-foreground">£{totalCostMonthly.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
          <p className="text-xs text-muted-foreground mt-1">Cost price · £{totalCostAnnual.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/yr{vat.on ? (showVatInc ? " · Inc. VAT" : " · Ex. VAT") : ""}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {/* Search box */}
        <div className="relative flex-shrink-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <input
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search schedules or clients..."
            className="pl-8 pr-7 py-1.5 text-xs rounded-lg border border-border bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring w-56"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground font-medium">Status:</span>
          {[["all", "All"], ["active", "Active"], ["paused", "Paused"]].map(([v, l]) => (
            <button key={v} onClick={() => { setStatusFilter(v); localStorage.setItem("recurring_status_filter", v); }}
              className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${statusFilter === v ? "bg-primary text-white border-primary" : "bg-card border-border text-muted-foreground hover:bg-muted"}`}>
              {l}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground font-medium">Type:</span>
          {["all", "Invoice", "Ticket"].map(t => (
            <button key={t} onClick={() => setFilterType(t)}
              className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${filterType === t ? "bg-primary text-white border-primary" : "bg-card border-border text-muted-foreground hover:bg-muted"}`}>
              {t === "all" ? "All" : t}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 ml-4">
          <span className="text-xs text-muted-foreground font-medium">Frequency:</span>
          {["all", "Daily", "Weekly", "Monthly", "Annually"].map(f => (
            <button key={f} onClick={() => setFilterFrequency(f)}
              className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${filterFrequency === f ? "bg-primary text-white border-primary" : "bg-card border-border text-muted-foreground hover:bg-muted"}`}>
              {f === "all" ? "All" : f}
            </button>
          ))}
        </div>
        {(filterType !== "all" || filterFrequency !== "all" || searchQuery) && (
          <button onClick={() => { setFilterType("all"); setFilterFrequency("all"); setSearchQuery(""); setStatusFilter("all"); localStorage.setItem("recurring_status_filter", "all"); }}
            className="ml-auto text-xs text-muted-foreground hover:text-foreground underline">
            Clear filters
          </button>
        )}
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="px-4 py-2 border-b border-border bg-muted/30 flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            Showing <span className="font-semibold text-foreground">{sortedSchedules.length}</span> of <span className="font-semibold text-foreground">{schedules.length}</span> schedules
          </span>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              {visibleColumns.filter(c => c.visible).map(col => (
                <SortHeader key={col.key} field={col.key} label={col.label} />
              ))}
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={visibleColumns.filter(c => c.visible).length + 1} className="text-center py-12 text-muted-foreground">Loading...</td></tr>
            ) : filteredSchedules.length === 0 ? (
              <tr>
                <td colSpan={visibleColumns.filter(c => c.visible).length + 1} className="text-center py-16">
                  <Calendar className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                  <p className="text-muted-foreground">{schedules.length === 0 ? "No recurring schedules yet" : "No schedules match the current filters"}</p>
                  {schedules.length === 0 && (
                    <Button size="sm" className="mt-3 bg-primary hover:bg-primary/90"
                      onClick={() => { setEditSchedule(null); setShowModal(true); }}>
                      <Plus className="h-4 w-4 mr-1" /> Create First Schedule
                    </Button>
                  )}
                </td>
              </tr>
            ) : sortedSchedules.map(s => (
              <tr key={s.id} className="border-b border-border hover:bg-muted/50 cursor-pointer"
                onDoubleClick={() => { setEditSchedule(s); setShowModal(true); }}>
                {visibleColumns.filter(c => c.visible).map(col => {
                  if (col.key === "name") return <td key={col.key} className="px-4 py-3 font-medium text-foreground">{s.name}</td>;
                  if (col.key === "client_id") return <td key={col.key} className="px-4 py-3 text-muted-foreground text-sm cursor-pointer hover:text-primary hover:underline" onClick={() => navigate(`/clients/${s.client_id}`)}>{getClientName(s.client_id)}</td>;
                  if (col.key === "reference_entity_type") return (
                    <td key={col.key} className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${s.reference_entity_type === 'Invoice' ? 'bg-green-100 text-green-700' : 'bg-primary/10 text-primary'}`}>
                        {s.reference_entity_type}
                      </span>
                    </td>
                  );
                  if (col.key === "frequency") return (
                    <td key={col.key} className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${FREQ_COLORS[s.frequency] || 'bg-muted text-muted-foreground'}`}>
                        {s.interval > 1 ? `Every ${s.interval} ` : ''}{s.frequency}
                      </span>
                    </td>
                  );
                  if (col.key === "amount") return (
                    <td key={col.key} className="px-4 py-3 text-foreground font-medium">
                      £{calculateAmount(s).toFixed(2)}
                    </td>
                  );
                  if (col.key === "start_date") return <td key={col.key} className="px-4 py-3 text-muted-foreground">{formatDate(s.start_date)}</td>;
                  if (col.key === "next_run_date") return <td key={col.key} className="px-4 py-3 text-foreground font-medium">{formatDate(s.next_run_date)}</td>;
                  if (col.key === "last_run_date") return <td key={col.key} className="px-4 py-3 text-muted-foreground">{formatDate(s.last_run_date)}</td>;
                  if (col.key === "is_active") return (
                    <td key={col.key} className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${s.is_active ? 'bg-green-100 text-green-700' : 'bg-muted text-muted-foreground'}`}>
                        {s.is_active ? 'Active' : 'Paused'}
                      </span>
                    </td>
                  );
                  return null;
                })}
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" className="h-7 text-xs"
                      onClick={() => { setEditSchedule(s); setShowModal(true); }}>Edit</Button>
                    {s.reference_entity_type === "Invoice" && (
                      <>
                        <Button variant="ghost" size="sm" className="h-7 text-xs text-primary hover:text-primary"
                          onClick={() => editTemplateInvoice(s)}
                          title="Edit the template invoice items">
                          <FileText className="h-3.5 w-3.5 mr-1" />
                          Template
                        </Button>
                        <Button variant="ghost" size="sm" className="h-7 text-xs text-green-600 hover:text-green-700"
                          disabled={generatingInvoice === s.id}
                          onClick={() => generateInvoiceFromSchedule(s)}
                          title="Generate invoice from this template">
                          <FileText className="h-3.5 w-3.5 mr-1" />
                          {generatingInvoice === s.id ? "..." : "Invoice"}
                        </Button>
                      </>
                    )}
                    {s.reference_entity_type === "Ticket" && (
                      <Button variant="ghost" size="sm" className="h-7 text-xs text-orange-600 hover:text-orange-700"
                        disabled={generatingInvoice === s.id}
                        onClick={() => generateTicketFromSchedule(s)}
                        title="Generate ticket from this template">
                        <Ticket className="h-3.5 w-3.5 mr-1" />
                        {generatingInvoice === s.id ? "..." : "Ticket"}
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => toggleActive(s)}>
                      {s.is_active
                        ? <ToggleRight className="h-4 w-4 text-green-500" />
                        : <ToggleLeft className="h-4 w-4 text-muted-foreground" />}
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-600"
                      onClick={() => deleteSchedule(s)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <RecurringScheduleFormModal
          schedule={editSchedule}
          onClose={() => setShowModal(false)}
          onSave={() => { setShowModal(false); load(); }}
        />
      )}
      {newInvoice && (
        <InvoiceFormModal
          invoice={newInvoice}
          clients={clients}
          onClose={() => setNewInvoice(null)}
          onSave={() => { setNewInvoice(null); load(); }}
        />
      )}
      {editingTemplate && (
        <InvoiceFormModal
          invoice={editingTemplate}
          clients={clients}
          isTemplate={true}
          onClose={() => setEditingTemplate(null)}
          onSave={() => { setEditingTemplate(null); load(); }}
        />
      )}

      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                <AlertCircle className="h-5 w-5 text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">Delete Subscription Schedule?</h3>
                <p className="text-sm text-slate-600 mt-1">
                  This recurring schedule contains subscription items. Deleting it will:
                </p>
                <ul className="mt-2 space-y-1 text-sm text-slate-600 ml-4">
                  <li>• Remove the subscription from the integrated application</li>
                  <li>• Delete the recurring schedule and all associated records</li>
                </ul>
                <p className="text-sm text-slate-700 mt-3 font-medium">Schedule: <span className="text-slate-900">{deleteConfirm.name}</span></p>
              </div>
            </div>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => confirmDelete(deleteConfirm)}
                disabled={deletingScheduleId === deleteConfirm.id}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {deletingScheduleId === deleteConfirm.id ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
      {showExport && (
        <ExportModal
          title="Recurring Schedules"
          columns={EXPORT_COLUMNS}
          rows={schedules}
          clients={clients}
          includeAllFields
          entity={base44.entities.RecurringSchedule}
          onClose={() => setShowExport(false)}
        />
      )}
      {showImport && (
        <ImportEntityModal entityName="RecurringSchedule" onClose={() => setShowImport(false)} onDone={() => { setShowImport(false); load(); }} />
      )}
    </div>
  );
}
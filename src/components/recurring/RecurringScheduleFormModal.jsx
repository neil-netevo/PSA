import { useState, useEffect } from "react";
import { useVat, lineRate } from "@/lib/vat";
import { useDraggable } from "@/hooks/useDraggable";
import { base44 } from "@/api/base44Client";
import { X, RefreshCw, Mail, Package, AlertCircle, Trash2, Plus, FileText, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import { productPriceFor } from "@/lib/pricing";
import ProductPickerModal from "@/components/shared/ProductPickerModal";
import { formatDate } from "@/lib/utils";
import { useTicketTypes } from "@/hooks/useTicketTypes";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function calcNextRunDate(startDate, frequency, interval, dayOfMonth) {
  const d = new Date(startDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  while (d <= today) {
    switch (frequency) {
      case 'Daily': d.setDate(d.getDate() + (interval || 1)); break;
      case 'Weekly': d.setDate(d.getDate() + 7 * (interval || 1)); break;
      case 'Monthly':
        d.setMonth(d.getMonth() + (interval || 1));
        if (dayOfMonth) d.setDate(dayOfMonth);
        break;
      case 'Annually': d.setFullYear(d.getFullYear() + (interval || 1)); break;
      default: d.setMonth(d.getMonth() + 1);
    }
  }
  return d.toISOString().split('T')[0];
}

export default function RecurringScheduleFormModal({ schedule, onClose, onSave }) {
  const vatSetting = useVat();
  const { dragHandleProps, modalStyle } = useDraggable();
  const { ticketTypes } = useTicketTypes();
  const [invoices, setInvoices] = useState([]);
  const [clients, setClients] = useState([]);
  const [sourceInvoice, setSourceInvoice] = useState(null);
  const [loadingInvoice, setLoadingInvoice] = useState(false);

  const [form, setForm] = useState({
    name: schedule?.name || "",
    client_id: schedule?.client_id || "",
    contract_id: schedule?.contract_id || "",
    reference_entity_type: schedule?.reference_entity_type || "Invoice",
    reference_entity_id: schedule?.reference_entity_id || "",
    line_items: schedule?.line_items || [],
    invoice_notes: schedule?.invoice_notes || "",
    payment_terms: schedule?.payment_terms || "",
    discount_type: schedule?.discount_type || "none",
    discount_value: schedule?.discount_value || 0,
    keep_prices_updated: schedule?.keep_prices_updated ?? false,
    auto_apply_credit: schedule?.auto_apply_credit ?? false,
    // Ticket-specific fields
    ticket_template: schedule?.ticket_template || {
      title: "",
      ticket_type: "Managed Services",
      priority: "Normal",
      description: "",
      assigned_to: "",
    },
    frequency: schedule?.frequency || "Monthly",
    interval: schedule?.interval || 1,
    start_date: schedule?.start_date || new Date().toISOString().split('T')[0],
    end_date: schedule?.end_date || "",
    day_of_month: schedule?.day_of_month || "",
    day_of_week: schedule?.day_of_week || [],
    is_active: schedule?.is_active !== false,
    send_notification: schedule?.send_notification || false,
    notify_email: schedule?.notify_email || "",
    advance_days: schedule?.advance_days || 0,
    payment_terms: schedule?.payment_terms || ({ 0: "Immediate", 7: "7 Days", 14: "14 Days", 30: "30 Days" }[schedule?.advance_days || 0] || "Immediate"),
  });
  const [saving, setSaving] = useState(false);
  const [selectedClient, setSelectedClient] = useState(null);
  const [showProductPicker, setShowProductPicker] = useState(false);
  const [manualQty, setManualQty] = useState(1);
  const [manualPrice, setManualPrice] = useState(null);
  const [contractWarnings, setContractWarnings] = useState([]);

  useEffect(() => {
    Promise.all([
      base44.entities.Invoice.list("-invoice_date", 500),
      base44.entities.Client.list("company_name", 5000),
    ]).then(([inv, cl]) => {
      setInvoices(inv);
      setClients(cl);
      if (schedule?.client_id) {
        const found = cl.find(c => c.id === schedule.client_id) || null;
        setSelectedClient(found);
        if (!schedule.notify_email && found?.email) {
          setForm(f => ({ ...f, notify_email: found.email }));
        }
      }
      if (schedule?.reference_entity_id && schedule?.reference_entity_type === "Invoice") {
        const existing = inv.find(i => i.id === schedule.reference_entity_id);
        if (existing) {
          setSourceInvoice(existing);
          const snapshot = (existing.items || []).map(item => ({
            description: item.description || item.name || "",
            short_description: item.short_description || "",
            qty: item.qty || item.quantity || 1,
            price: parseFloat(item.price ?? item.unit_price ?? 0) || 0,
            vat_rate: Number.isFinite(parseFloat(item.vat_rate)) ? parseFloat(item.vat_rate) : 20,
            product_id: item.product_id || null,
            product_type: item.product_type || "",
            cost_price: parseFloat(item.cost_price) || 0,
          }));
          setForm(f => ({ ...f, line_items: snapshot }));
        }
      }
    });
  }, []);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const setTicketField = (k, v) => setForm(f => ({ ...f, ticket_template: { ...f.ticket_template, [k]: v } }));

  // Check if any line items have products already covered by an active contract
  useEffect(() => {
    const clientId = form.client_id;
    const productIds = form.line_items.map(i => i.product_id).filter(Boolean);
    if (!clientId || productIds.length === 0) { setContractWarnings([]); return; }
    base44.entities.Contract.filter({ client_id: clientId }).then(clientContracts => {
      const active = clientContracts.filter(c => c.status === "Active" || c.status === "Draft");
      const warnings = [];
      active.forEach(contract => {
        const linked = contract.linked_product_ids || [];
        const overlapping = productIds.filter(pid => linked.includes(pid));
        if (overlapping.length > 0) {
          const matchedItems = form.line_items.filter(i => overlapping.includes(i.product_id));
          warnings.push({
            contractTitle: contract.title,
            contractNumber: contract.contract_number,
            contractStatus: contract.status,
            items: matchedItems.map(i => i.description),
          });
        }
      });
      setContractWarnings(warnings);
    }).catch(() => {});
  }, [form.client_id, form.line_items]);


  const handleAddProduct = (product) => {
    const qty = manualQty || 1;
    const price = manualPrice !== null ? manualPrice : productPriceFor(product, selectedClient); // business price for Business / Both clients
    const newItem = {
      description: product.name,
      short_description: product.short_description || "",
      qty,
      price: parseFloat(price) || 0,
      vat_rate: product.vat_rate ?? 20,
      product_id: product.id,
      product_type: product.product_type || "Physical",
      cost_price: parseFloat(product.cost_price) || 0,
    };
    set('line_items', [...form.line_items, newItem]);
    setShowProductPicker(false);
    setManualQty(1);
    setManualPrice(null);
  };

  const toggleDow = (d) => set('day_of_week', form.day_of_week.includes(d)
    ? form.day_of_week.filter(x => x !== d)
    : [...form.day_of_week, d]);

  const handleInvoiceSelect = async (invoiceId) => {
    set('reference_entity_id', invoiceId);
    if (!invoiceId) { setSourceInvoice(null); set('line_items', []); return; }
    setLoadingInvoice(true);
    const inv = invoices.find(i => i.id === invoiceId) || await base44.entities.Invoice.filter({ id: invoiceId }).then(r => r[0]);
    if (inv) {
      setSourceInvoice(inv);
      const snapshot = (inv.items || []).map(item => ({
        description: item.description || item.name || "",
        short_description: item.short_description || "",
        qty: item.qty || item.quantity || 1,
        price: parseFloat(item.price ?? item.unit_price ?? 0) || 0,
        vat_rate: Number.isFinite(parseFloat(item.vat_rate)) ? parseFloat(item.vat_rate) : 20,
        product_id: item.product_id || null,
        product_type: item.product_type || "",
        cost_price: parseFloat(item.cost_price) || 0,
      }));
      set('line_items', snapshot);
      if (!form.invoice_notes && inv.notes) set('invoice_notes', inv.notes);
      if (!form.payment_terms && inv.payment_terms) set('payment_terms', inv.payment_terms);
    }
    setLoadingInvoice(false);
  };

  const calcTotals = (items, discountType, discountValue) => {
    const subtotal = items.reduce((s, i) => s + (i.price * (i.qty || 1)), 0);
    const discountAmount = discountType === "percentage" ? (subtotal * (parseFloat(discountValue) || 0) / 100) : (discountType === "fixed" ? (parseFloat(discountValue) || 0) : 0);
    const subtotalAfterDiscount = subtotal - discountAmount;
    const rawVat = items.reduce((s, i) => s + (i.price * (i.qty || 1) * lineRate(i.vat_rate, vatSetting) / 100), 0);
    const vat = subtotal > 0 ? rawVat * (subtotalAfterDiscount / subtotal) : 0;
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      discount: Math.round(discountAmount * 100) / 100,
      subtotal_after_discount: Math.round(subtotalAfterDiscount * 100) / 100,
      vat: Math.round(vat * 100) / 100,
      total: Math.round((subtotalAfterDiscount + vat) * 100) / 100
    };
  };

  const totals = calcTotals(form.line_items, form.discount_type, form.discount_value);

  const isTicket = form.reference_entity_type === "Ticket";

  const save = async () => {
    if (!isTicket && !form.line_items.length) {
      alert("No line items — please select a source invoice first.");
      return;
    }
    if (isTicket && !form.ticket_template?.title) {
      alert("Please enter a ticket title.");
      return;
    }
    setSaving(true);
    const next_run_date = calcNextRunDate(form.start_date, form.frequency, form.interval, form.day_of_month);
    const data = {
      ...form,
      interval: Number(form.interval) || 1,
      day_of_month: form.day_of_month ? Number(form.day_of_month) : undefined,
      end_date: form.end_date || undefined,
      next_run_date,
    };
    let result;
    if (schedule?.id) {
      await base44.entities.RecurringSchedule.update(schedule.id, data);
      result = { ...data, id: schedule.id };
    } else {
      result = await base44.entities.RecurringSchedule.create(data);
    }
    setSaving(false);
    onSave(result);
  };

  const clientInvoices = form.client_id
    ? invoices.filter(i => i.client_id === form.client_id)
    : invoices;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div data-draggable-modal className="bg-card border border-border rounded-xl w-full max-w-xl shadow-xl flex flex-col max-h-[92vh]" style={modalStyle}>
        <div className="flex items-center justify-between p-4 border-b border-border cursor-grab" {...dragHandleProps}>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2 select-none">
            <RefreshCw className="h-5 w-5 text-blue-500" />
            {schedule ? "Edit Recurring Schedule" : "New Recurring Schedule"}
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">

          {/* Contract link banner */}
          {form.contract_id && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 text-xs text-blue-700 flex items-center gap-2">
              <FileText className="h-3.5 w-3.5 flex-shrink-0" />
              This recurring schedule is linked to a contract. Line items and billing cycle have been pre-filled from the contract.
            </div>
          )}

          {/* Schedule Name */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Schedule Name</label>
            <Input value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Monthly Maintenance Check" />
          </div>

          {/* Type Selector */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-2 block">Schedule Type</label>
            <div className="flex gap-2">
              <button
                onClick={() => set('reference_entity_type', 'Invoice')}
                className={`flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-medium transition-colors ${!isTicket ? 'bg-blue-50 border-blue-400 text-blue-700 dark:bg-blue-900/20 dark:border-blue-500/60' : 'border-border text-muted-foreground hover:bg-muted'}`}
              >
                <FileText className="h-4 w-4" /> Recurring Invoice
              </button>
              <button
                onClick={() => set('reference_entity_type', 'Ticket')}
                className={`flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-medium transition-colors ${isTicket ? 'bg-orange-50 border-orange-400 text-orange-700 dark:bg-orange-900/20 dark:border-orange-500/60' : 'border-border text-muted-foreground hover:bg-muted'}`}
              >
                <Ticket className="h-4 w-4" /> Recurring Ticket
              </button>
            </div>
          </div>

          {/* Client */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Client (optional)</label>
            <ClientSearchPicker
              excludeProspects
              selectedClient={selectedClient}
              onSelect={c => {
                setSelectedClient(c);
                set('client_id', c?.id || '');
                set('reference_entity_id', '');
                setSourceInvoice(null);
                set('line_items', []);
                if (c?.email && !form.notify_email) set('notify_email', c.email);
              }}
            />
          </div>

          {/* ── INVOICE TYPE FIELDS ── */}
          {!isTicket && (
            <>
              {/* Source Invoice Picker */}
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Source Invoice</label>
                <p className="text-xs text-muted-foreground mb-1.5">Select an existing invoice — its line items will be used as the recurring template.</p>
                <select
                  value={form.reference_entity_id}
                  onChange={e => handleInvoiceSelect(e.target.value)}
                  className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2"
                >
                  <option value="">— Select invoice —</option>
                  {clientInvoices.map(inv => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_number || inv.id.slice(-6)} — {formatDate(inv.invoice_date)} — £{(inv.total || 0).toFixed(2)}
                      {inv.status ? ` (${inv.status})` : ""}
                    </option>
                  ))}
                </select>
                {loadingInvoice && <p className="text-xs text-blue-500 mt-1">Loading invoice...</p>}
              </div>

              {/* Add Product Button */}
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowProductPicker(true)} className="gap-1.5 text-xs">
                  <Plus className="h-3.5 w-3.5" /> Add Product
                </Button>
                <span className="text-xs text-muted-foreground">or select from categories</span>
              </div>

              {showProductPicker && (
                <div className="border border-border rounded-lg p-3 bg-muted/30 space-y-2">
                  <p className="text-xs font-medium text-foreground">Select a product, then set quantity and optional custom price:</p>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="text-xs text-muted-foreground mb-1 block">Quantity</label>
                      <Input type="number" min={1} value={manualQty} onChange={e => setManualQty(parseInt(e.target.value) || 1)} className="h-8 text-sm" />
                    </div>
                    <div className="flex-1">
                      <label className="text-xs text-muted-foreground mb-1 block">Custom Price (optional)</label>
                      <Input type="number" step="0.01" value={manualPrice || ""} onChange={e => setManualPrice(e.target.value ? parseFloat(e.target.value) : null)} placeholder="Uses product price if empty" className="h-8 text-sm" />
                    </div>
                  </div>
                </div>
              )}

              {form.line_items.length > 0 && (
                <div className="border border-border rounded-lg overflow-hidden">
                  <div className="flex items-center justify-between px-3 py-2 bg-muted border-b border-border">
                    <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <Package className="h-3.5 w-3.5 text-blue-500" />
                      Line Items ({form.line_items.length})
                    </span>
                    <span className="text-xs text-muted-foreground">Total: £{totals.total.toFixed(2)}{totals.discount > 0 ? ` (after discount)` : ""}</span>
                  </div>
                  <div className="divide-y divide-border max-h-48 overflow-y-auto">
                    {form.line_items.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between px-3 py-2 text-xs group">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-foreground truncate">{item.description}</p>
                          {item.short_description && <p className="text-muted-foreground truncate">{item.short_description}</p>}
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                          <div className="flex items-center gap-1">
                             <button onClick={() => { const n = [...form.line_items]; n[idx] = { ...item, qty: Math.max(1, (item.qty || 1) - 1) }; set('line_items', n); }} className="h-6 w-6 flex items-center justify-center rounded border border-input bg-background hover:bg-muted text-xs">−</button>
                             <Input type="number" min={1} value={item.qty || 1} onChange={e => { const n = [...form.line_items]; n[idx] = { ...item, qty: parseInt(e.target.value) || 1 }; set('line_items', n); }} className="h-6 w-16 text-xs text-center" />
                             <button onClick={() => { const n = [...form.line_items]; n[idx] = { ...item, qty: (item.qty || 1) + 1 }; set('line_items', n); }} className="h-6 w-6 flex items-center justify-center rounded border border-input bg-background hover:bg-muted text-xs">+</button>
                           </div>
                          <span className="font-medium text-foreground w-16 text-right">£{((item.price || 0) * (item.qty || 1)).toFixed(2)}</span>
                          <button onClick={() => set('line_items', form.line_items.filter((_, i) => i !== idx))} className="text-muted-foreground hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="px-3 py-2 bg-muted/50 border-t border-border space-y-1.5">
                    {/* Discount controls */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground w-20 flex-shrink-0">Discount</span>
                      <select
                        value={form.discount_type}
                        onChange={e => set('discount_type', e.target.value)}
                        className="bg-background border border-input text-foreground text-xs rounded px-2 py-1"
                      >
                        <option value="none">None</option>
                        <option value="percentage">% Percentage</option>
                        <option value="fixed">£ Fixed Amount</option>
                      </select>
                      {form.discount_type !== 'none' && (
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          value={form.discount_value || ""}
                          onChange={e => set('discount_value', parseFloat(e.target.value) || 0)}
                          placeholder={form.discount_type === 'percentage' ? "e.g. 10" : "e.g. 5.00"}
                          className="h-7 w-24 text-xs"
                        />
                      )}
                      {form.discount_type !== 'none' && totals.discount > 0 && (
                        <span className="text-xs text-red-600 ml-auto">−£{totals.discount.toFixed(2)}</span>
                      )}
                    </div>
                    <div className="flex justify-end gap-4 text-xs text-muted-foreground">
                      <span>Subtotal: £{totals.subtotal.toFixed(2)}</span>
                      {totals.discount > 0 && <span className="text-red-600">Discount: −£{totals.discount.toFixed(2)}</span>}
                      {vatSetting.on && <span>VAT: £{totals.vat.toFixed(2)}</span>}
                      <span className="font-bold text-foreground">Total: £{totals.total.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              )}

              {form.line_items.length > 0 && (
                <div className="space-y-2">
                  <div className={`border rounded-lg p-3 space-y-1 ${form.keep_prices_updated ? "border-amber-300 bg-amber-50 dark:bg-amber-900/10 dark:border-amber-700/40" : "border-border bg-muted/30"}`}>
                    <div className="flex items-start gap-2.5">
                      <input type="checkbox" id="keep_prices_updated" checked={form.keep_prices_updated} onChange={e => set('keep_prices_updated', e.target.checked)} className="rounded mt-0.5" />
                      <div>
                        <label htmlFor="keep_prices_updated" className="text-sm font-medium text-foreground cursor-pointer">Keep prices up to date</label>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {form.keep_prices_updated ? "Each generated invoice will use the current product sell price at that time." : `Each generated invoice will use the prices captured now (£${totals.total.toFixed(2)} total).`}
                        </p>
                      </div>
                    </div>
                    {form.keep_prices_updated && (
                      <div className="flex items-start gap-1.5 mt-1">
                        <AlertCircle className="h-3.5 w-3.5 text-amber-600 flex-shrink-0 mt-0.5" />
                        <p className="text-xs text-amber-700 dark:text-amber-400">Price changes in your product catalogue will automatically apply to future invoices from this schedule.</p>
                      </div>
                    )}
                  </div>
                  {form.client_id && (
                    <div className={`border rounded-lg p-3 ${form.auto_apply_credit ? "border-green-300 bg-green-50 dark:bg-green-900/10 dark:border-green-700/40" : "border-border bg-muted/30"}`}>
                      <div className="flex items-start gap-2.5">
                        <input type="checkbox" id="auto_apply_credit" checked={form.auto_apply_credit} onChange={e => set('auto_apply_credit', e.target.checked)} className="rounded mt-0.5" />
                        <div>
                          <label htmlFor="auto_apply_credit" className="text-sm font-medium text-foreground cursor-pointer">Auto-apply account credit</label>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {form.auto_apply_credit ? "Any available client credit will be automatically applied to each generated invoice, reducing the balance due." : "Generated invoices will not automatically use any available account credit."}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* ── TICKET TYPE FIELDS ── */}
          {isTicket && (
            <div className="border border-orange-200 dark:border-orange-700/40 rounded-lg p-4 space-y-3 bg-orange-50/50 dark:bg-orange-900/10">
              <p className="text-xs font-semibold text-orange-700 dark:text-orange-400 flex items-center gap-1.5"><Ticket className="h-3.5 w-3.5" />Ticket Template</p>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Ticket Title *</label>
                <Input value={form.ticket_template.title} onChange={e => setTicketField('title', e.target.value)} placeholder="e.g. Monthly Maintenance Check" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Ticket Type</label>
                  <select value={form.ticket_template.ticket_type} onChange={e => setTicketField('ticket_type', e.target.value)} className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
                    {[...ticketTypes, ...(form.ticket_template.ticket_type && !ticketTypes.includes(form.ticket_template.ticket_type) ? [form.ticket_template.ticket_type] : [])].map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Priority</label>
                  <select value={form.ticket_template.priority} onChange={e => setTicketField('priority', e.target.value)} className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
                    {["Critical", "High", "Normal", "Low"].map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Assigned To</label>
                <Input value={form.ticket_template.assigned_to || ""} onChange={e => setTicketField('assigned_to', e.target.value)} placeholder="e.g. john@company.com" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Description / Instructions</label>
                <textarea value={form.ticket_template.description || ""} onChange={e => setTicketField('description', e.target.value)} rows={3} placeholder="Describe what needs to be done..." className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2 resize-none" />
              </div>
            </div>
          )}

          {/* Contract overlap warnings */}
          {contractWarnings.length > 0 && (
            <div className="border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700/40 rounded-lg p-3 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Contract overlap detected</p>
                  {contractWarnings.map((w, i) => (
                    <div key={i} className="text-xs text-amber-700 dark:text-amber-400">
                      <p>Client already has an <span className="font-semibold">{w.contractStatus}</span> contract <span className="font-semibold">"{w.contractTitle}"</span>{w.contractNumber ? ` (${w.contractNumber})` : ""} covering:</p>
                      <ul className="list-disc list-inside mt-0.5 space-y-0.5">
                        {w.items.map((item, j) => <li key={j}>{item}</li>)}
                      </ul>
                    </div>
                  ))}
                  <p className="text-xs text-amber-600 dark:text-amber-500">You may be creating a duplicate recurring charge. Please review before saving.</p>
                </div>
              </div>
            </div>
          )}

          {/* Frequency */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Frequency</label>
              <select value={form.frequency} onChange={e => set('frequency', e.target.value)} className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
                {["Daily", "Weekly", "Monthly", "Annually"].map(f => <option key={f}>{f}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Every</label>
              <Input type="number" min={1} value={form.interval} onChange={e => set('interval', e.target.value)} />
            </div>
          </div>

          {form.frequency === 'Weekly' && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Day(s) of Week</label>
              <div className="flex gap-1 flex-wrap">
                {DAYS.map((d, i) => (
                  <button key={i} onClick={() => toggleDow(i)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${form.day_of_week.includes(i) ? 'bg-blue-600 text-white' : 'bg-muted text-muted-foreground hover:bg-accent'}`}>
                    {d}
                  </button>
                ))}
              </div>
            </div>
          )}

          {form.frequency === 'Monthly' && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Day of Month</label>
              <Input type="number" min={1} max={31} value={form.day_of_month} onChange={e => set('day_of_month', e.target.value)} placeholder="e.g. 1" />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Start Date</label>
              <div className="flex gap-2">
                <Input type="date" value={form.start_date} onChange={e => set('start_date', e.target.value)} className="flex-1" />
                <Button type="button" variant="outline" size="sm" onClick={() => set('start_date', new Date().toISOString().split('T')[0])} className="text-xs">Today</Button>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">End Date (optional)</label>
              <Input type="date" value={form.end_date} onChange={e => set('end_date', e.target.value)} />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input type="checkbox" id="is_active" checked={form.is_active} onChange={e => set('is_active', e.target.checked)} className="rounded" />
            <label htmlFor="is_active" className="text-sm text-foreground">Active</label>
          </div>

          {!isTicket && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Generate Invoice In Advance</label>
              <select
                value={form.advance_days || 0}
                onChange={e => {
                  const days = parseInt(e.target.value);
                  const termMap = { 0: "Immediate", 7: "7 Days", 14: "14 Days", 30: "30 Days" };
                  set('advance_days', days);
                  set('payment_terms', termMap[days] || "Immediate");
                }}
                className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2"
              >
                <option value={0}>On due date (no advance)</option>
                <option value={7}>1 week in advance</option>
                <option value={14}>2 weeks in advance</option>
                <option value={30}>1 month in advance</option>
              </select>
              {(form.advance_days > 0) && (
                <p className="text-xs text-muted-foreground mt-1">Invoice will be generated {form.advance_days === 7 ? "1 week" : form.advance_days === 14 ? "2 weeks" : "1 month"} before the scheduled run date.</p>
              )}
            </div>
          )}

          {!isTicket && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Payment Terms</label>
              <select
                value={form.payment_terms || "Immediate"}
                onChange={e => set('payment_terms', e.target.value)}
                className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2"
              >
                {["Immediate", "7 Days", "14 Days", "30 Days", "60 Days"].map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
          )}

          {/* Email Notification */}
          <div className="border border-border rounded-lg p-3 space-y-2 bg-muted/30">
            <div className="flex items-center gap-2">
              <input type="checkbox" id="send_notification" checked={form.send_notification} onChange={e => set('send_notification', e.target.checked)} className="rounded" />
              <label htmlFor="send_notification" className="text-sm font-medium text-foreground flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-blue-500" /> Send email notification when {isTicket ? "ticket is created" : "invoice is generated"}
              </label>
            </div>
            {form.send_notification && (
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Notification Email</label>
                <Input type="email" value={form.notify_email} onChange={e => set('notify_email', e.target.value)} placeholder="client@example.com" />
              </div>
            )}
          </div>
        </div>

        <div className="p-4 border-t border-border flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            className="bg-blue-600 hover:bg-blue-700 text-white"
            onClick={save}
            disabled={saving || !form.name || (!isTicket && !form.line_items.length) || (isTicket && !form.ticket_template?.title)}
          >
            {saving ? "Saving..." : "Save Schedule"}
          </Button>
        </div>
      </div>

      {showProductPicker && (
        <ProductPickerModal onSelect={handleAddProduct} onClose={() => setShowProductPicker(false)} />
      )}
    </div>
  );
}
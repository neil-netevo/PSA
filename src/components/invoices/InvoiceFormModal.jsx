import { useState, useEffect, useRef } from "react";
import { useVat, lineRate } from "@/lib/vat";
import { useDraggable } from "@/hooks/useDraggable";
import { useSystemStatuses } from "@/hooks/useSystemStatuses";
import { base44 } from "@/api/base44Client";
import { companyFor, companyKey } from "@/lib/company";
import { X, Plus, Trash2, Package, CreditCard, Mail, Download, RefreshCw, Ticket } from "lucide-react";
import { useNavigate } from "react-router-dom";
import ProductDetailPopup from "@/components/products/ProductDetailPopup";
import RecordPaymentModal from "@/components/invoices/RecordPaymentModal";
import ProductPickerModal from "@/components/shared/ProductPickerModal";
import ProductSearchAdd, { loadCatalogue } from "@/components/invoices/ProductSearchAdd";
import { productPriceFor, isBusinessClient } from "@/lib/pricing";
import RecurringScheduleFormModal from "@/components/recurring/RecurringScheduleFormModal";
import InvoiceEmailModal from "@/components/invoices/InvoiceEmailModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import { generateInvoicePDF } from "@/utils/invoicePdf";
import { itemPrice, itemQty } from "@/utils/invoiceItem";
import TagInput from "@/components/shared/TagInput";
import ReactQuill from "react-quill";

// Ex-VAT line prices are kept to 4 decimals so a VAT-inclusive price adds back up exactly.
const round4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;

export default function InvoiceFormModal({ invoice, clients: initialClients, onClose, onSave, client_id: initialClientId, embedded = false, isTemplate = false }) {
  const { dragHandleProps, modalStyle } = useDraggable();
  const navigate = useNavigate();
  const { statuses: invoiceStatuses } = useSystemStatuses("Invoice");
  const [clients] = useState(initialClients || []);
  const [selectedClient, setSelectedClient] = useState(() => {
    if (!invoice?.client_id && invoice?.client_name) {
      const match = (initialClients || []).find(c => c.company_name === invoice.client_name);
      if (match) return match;
    }
    return (initialClients || []).find(c => c.id === invoice?.client_id) || null;
  });
  const isPaid = isTemplate ? false : invoice?.status?.toLowerCase() === "paid";
  const today = new Date().toISOString().split("T")[0];
  const normaliseItems = (items) => (items || []).map(it => ({
    ...it,
    price: itemPrice(it),
    qty: itemQty(it)
  }));
  const [form, setForm] = useState(invoice ? { ...invoice, items: normaliseItems(invoice.items) } : {
    invoice_number: "",
    client_id: "", client_po_ref: "", invoice_date: today, due_date: "", status: "New",
    payment_terms: "Immediate",
    items: [], payments: [], subtotal: 0, vat_amount: 0, total: 0, amount_paid: 0, notes: "", invoice_email: ""
  });
  const vat = useVat({ invoice_date: form.invoice_date, created_date: form.created_date, issuing_company: form.issuing_company });
  const [saving, setSaving] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [showRecurring, setShowRecurring] = useState(false);
  // New invoices: prices you type or pick include VAT (when the issuing company charges it),
  // so the customer pays the product's price. Lines are still stored ex VAT.
  const [priceIncVat, setPriceIncVat] = useState(!invoice?.id);
  const [productPopup, setProductPopup] = useState(null);
  const [savedInvoiceId, setSavedInvoiceId] = useState(invoice?.id || null);
  const [showRecurringPrompt, setShowRecurringPrompt] = useState(false);
  const [subscriptionTypes, setSubscriptionTypes] = useState([]);
  const [showEmailModal, setShowEmailModal] = useState(false);

  const SUBSCRIPTION_KEYWORDS = ["subscription", "recurring", "monthly", "annual", "licence", "license", "hosted", "hosting", "support contract", "maintenance", "retainer", "saas", "managed"];

  useEffect(() => {
    // Load product types flagged as subscription from settings
    base44.entities.AppSetting.filter({ key: "product_types" }).then(results => {
      if (results[0]) {
        const types = JSON.parse(results[0].value || "[]");
        setSubscriptionTypes(types.filter(t => t.toLowerCase().includes("subscription")));
      }
    }).catch(() => {});
  }, []);

  const hasSubscriptionItems = (items) => {
    return (items || []).some(item => {
      // Check by product_type field matching any subscription type from settings
      if (item.product_type && subscriptionTypes.some(st => st.toLowerCase() === item.product_type.toLowerCase())) return true;
      // Fallback: keyword match on description
      const text = `${item.description || ""} ${item.short_description || ""}`.toLowerCase();
      return SUBSCRIPTION_KEYWORDS.some(kw => text.includes(kw));
    });
  };

  useEffect(() => {
    if (!invoice && !form.invoice_number) {
      base44.functions.invoke('getNextInvoiceNumber', {}).then(res => {
        if (res.data?.invoice_number) {
          setForm(f => ({ ...f, invoice_number: res.data.invoice_number }));
        }
      });
    }

    if (initialClientId && !invoice) {
      const client = initialClients?.find(c => c.id === initialClientId);
      if (client) {
        setSelectedClient(client);
        setForm(f => ({ ...f, client_id: client.id, payment_terms: client.payment_terms || "Immediate" }));
      }
    }
  }, [invoice, initialClientId, initialClients]);

  const applyMarkup = (basePrice, markupPct) => {
    if (!markupPct) return basePrice;
    return Math.round(basePrice * (1 + markupPct / 100) * 100) / 100;
  };

  const calcTotals = (items, discountPct = 0, discountAmt = 0) => {
    const subtotal = Math.round(items.reduce((s, i) => {
      const price = parseFloat(i.price ?? i.unit_price ?? 0) || 0;
      const qty = parseFloat(i.qty || 1) || 1;
      const itemDiscount = parseFloat(i.discount_percent || 0) / 100;
      return s + (price * qty * (1 - itemDiscount));
    }, 0) * 100) / 100;
    // Apply invoice-level discount
    const invDiscountAmt = discountPct > 0
      ? Math.round(subtotal * (discountPct / 100) * 100) / 100
      : Math.round((parseFloat(discountAmt) || 0) * 100) / 100;
    const discountedSubtotal = Math.max(0, subtotal - invDiscountAmt);
    const vat_amount = Math.round(items.reduce((s, i) => {
      const price = parseFloat(i.price ?? i.unit_price ?? 0) || 0;
      const qty = parseFloat(i.qty || 1) || 1;
      const vatRate = lineRate(i.vat_rate, vat);
      const itemDiscount = parseFloat(i.discount_percent || 0) / 100;
      return s + (price * qty * (1 - itemDiscount) * (vatRate / 100));
    }, 0) * 100) / 100;
    // Scale VAT proportionally if invoice discount applied
    const vatScale = subtotal > 0 ? discountedSubtotal / subtotal : 1;
    const discounted_vat = Math.round(vat_amount * vatScale * 100) / 100;
    const total = Math.round((discountedSubtotal + discounted_vat) * 100) / 100;
    return { subtotal: discountedSubtotal, vat_amount: discounted_vat, total, _raw_subtotal: subtotal };
  };

  // New invoices: recalculate when the VAT setting for the invoice date is known or changes.
  // Switching between a company that charges VAT and one that doesn't (e.g. Issued by
  // ClickIT ↔ Netevo) keeps each line's price to the customer the same: £18 stays £18,
  // as £15.00 + £3.00 VAT or as £18.00 with no VAT.
  const prevVat = useRef(vat);
  useEffect(() => {
    const before = prevVat.current;
    prevVat.current = vat;
    if (isPaid || invoice?.id) return;
    setForm(f => {
      if (!f.items?.length) return f;
      let items = f.items;
      if (before.on !== vat.on || before.rate !== vat.rate) {
        items = items.map(it => {
          const price = parseFloat(it.price ?? it.unit_price ?? 0) || 0;
          const gross = price * (1 + lineRate(it.vat_rate, before) / 100);
          return { ...it, price: round4(gross / (1 + lineRate(it.vat_rate, vat) / 100)) };
        });
      }
      return { ...f, items, ...calcTotals(items, f.invoice_discount_percent || 0, f.invoice_discount_amount || 0) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vat.on, vat.rate]);

  // The price a product goes on the invoice at for this client: the business price for
  // Business / Both clients (when the product has one), and on a new invoice that charges VAT
  // the product's price is what the customer pays.
  const linePriceFor = (p, client) => {
    const base = productPriceFor(p, client);
    return !invoice?.id && vat.on ? round4(base / (1 + lineRate(p.vat_rate ?? 20, vat) / 100)) : base;
  };

  // Picking a different client on a new invoice: product lines still at the old client's
  // price move to the new client's price (lines you've changed by hand are left alone).
  const repriceForClient = async (oldClient, newClient) => {
    if (invoice?.id || isPaid || isBusinessClient(oldClient) === isBusinessClient(newClient)) return;
    if (!(form.items || []).some(it => it.product_id)) return;
    const [products] = await loadCatalogue().catch(() => [[]]);
    const byId = new Map(products.map(p => [p.id, p]));
    setForm(f => {
      let changed = false;
      const items = (f.items || []).map(it => {
        const p = it.product_id && byId.get(it.product_id);
        if (!p) return it;
        const was = linePriceFor(p, oldClient), now = linePriceFor(p, newClient);
        if (was === now || Math.abs((parseFloat(it.price) || 0) - was) > 0.0001) return it;
        changed = true;
        return { ...it, price: now };
      });
      return changed ? { ...f, items, ...calcTotals(items, f.invoice_discount_percent || 0, f.invoice_discount_amount || 0) } : f;
    });
  };

  const addProductAsItem = (p) => {
    const newItem = { 
      description: p.name, 
      short_description: p.short_description || "",
      notes: "",
      qty: 1, 
      // On a new invoice that charges VAT, the product's price is what the customer pays.
      price: linePriceFor(p, selectedClient),
      cost_price: Number(p.cost_price) || 0,
      vat_rate: p.vat_rate ?? 20, 
      product_id: p.id,
      product_type: p.product_type || ""
    };
    setForm(f => {
      const items = [...(f.items || []), newItem];
      return { ...f, items, ...calcTotals(items, f.invoice_discount_percent || 0, f.invoice_discount_amount || 0) };
    });
  };

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const addItem = (description = "") => {
    setForm(f => {
      const items = [...(f.items || []), { description: typeof description === "string" ? description : "", qty: 1, price: 0, cost_price: 0, product_id: "", vat_rate: 20, discount_percent: 0 }];
      return { ...f, items, ...calcTotals(items, f.invoice_discount_percent || 0, f.invoice_discount_amount || 0) };
    });
  };

  const updateItem = (idx, field, val) => {
    setForm(f => {
      let newVal = val;
      if (field === "price_ex_vat") { field = "price"; newVal = parseFloat(val) || 0; }
      else if (field === "price") {
        const parsed = val ? parseFloat(val) : 0;
        if (priceIncVat && vat.on) {
          const vatRate = lineRate(f.items[idx]?.vat_rate, vat) / 100;
          newVal = round4(parsed / (1 + vatRate));
        } else {
          newVal = parsed;
        }
      }
      const updatedItem = { ...f.items[idx], [field]: newVal };
      const items = f.items.map((item, i) => i === idx ? updatedItem : item);
      return { ...f, items, ...calcTotals(items, f.invoice_discount_percent || 0, f.invoice_discount_amount || 0) };
    });
  };

  const removeItem = (idx) => {
    setForm(f => {
      const items = f.items.filter((_, i) => i !== idx);
      return { ...f, items, ...calcTotals(items, f.invoice_discount_percent || 0, f.invoice_discount_amount || 0) };
    });
  };

  const computeStatus = (f) => {
    const status = (f.status || "").toLowerCase();
    if (["draft", "cancelled", "write-off", "writeoff"].includes(status)) return f.status;
    const total = parseFloat(f.total) || 0;
    const paid = parseFloat(f.amount_paid) || 0;
    if (total > 0 && paid >= total) return "Paid";
    if (paid > 0 && paid < total) return "Partial";
    if (f.due_date && new Date(f.due_date) < new Date() && paid < total) return "Overdue";
    if ((f.status || "").toLowerCase() === "paid") return "Sent";
    return f.status || "Sent";
  };

  const save = async (andClose = false) => {
    if (saving) return;
    setSaving(true);
    const dataToSave = { ...form, status: computeStatus(form) };
    let savedId = savedInvoiceId || invoice?.id;
    if (savedId) {
      await base44.entities.Invoice.update(savedId, dataToSave);
    } else {
      const created = await base44.entities.Invoice.create(dataToSave);
      savedId = created.id;
    }
    setSavedInvoiceId(savedId);
    setSaving(false);

    // Check for subscription items and prompt if found (only for new invoices or if not already recurring)
    if (!invoice?.is_recurring && hasSubscriptionItems(form.items)) {
      setShowRecurringPrompt(true);
    } else if (andClose) {
      onSave({ id: savedId });
    }
    // If not andClose, just stay open (already saved)
  };

  const downloadPDF = async () => {
    setSaving(true);
    const pdf = await generateInvoicePDF(form, selectedClient);
    pdf.save(`Invoice-${form.invoice_number}.pdf`);
    setSaving(false);
  };

  const sendEmail = async () => {
    const emailAddr = form.invoice_email?.trim() || selectedClient?.email;
    if (!emailAddr) { alert("No email address found. Add to invoice or client record."); return; }
    setSaving(true);
    const invId = invoice?.id;
    if (!invId) {
      alert("Save invoice first before sending email");
      setSaving(false);
      return;
    }
    const pdf = await generateInvoicePDF(form, selectedClient);
    const co = await companyFor(form);
    const pdfBlob = pdf.output('blob');
    const file = new File([pdfBlob], `Invoice-${form.invoice_number}.pdf`, { type: 'application/pdf' });
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    
    const formatUKDate = (dateStr) => {
      if (!dateStr) return "Immediate";
      const d = new Date(dateStr);
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}-${month}-${year}`;
    };
    
    const emailSubject = `Invoice #${form.invoice_number} from ${co.company_trading_name}`;
    const emailBody = `Dear ${selectedClient.company_name},\n\nPlease find attached your invoice #${form.invoice_number} for £${(form.total || 0).toFixed(2)}.\n\nDue date: ${formatUKDate(form.due_date)}\n\nThank you for your business.\n\n${co.company_trading_name}`;
    await base44.functions.invoke('sendInvoiceEmail', {
      to: emailAddr,
      from_name: co.company_trading_name,
      subject: emailSubject,
      body: emailBody,
      pdf_url: file_url
    });
    if (form.client_id) {
      base44.entities.ClientCommsLog.create({
        client_id: form.client_id,
        channel: "Email",
        direction: "Outbound",
        subject: emailSubject,
        body: emailBody,
        sent_at: new Date().toISOString(),
        related_entity_type: "Invoice",
        related_entity_id: invId,
        source: "Auto - Email",
      }).catch(() => {});
    }
    const emailUpdate = { emailed: true, emailed_at: new Date().toISOString() };
    if (form.status === "New") emailUpdate.status = "Sent";
    await base44.entities.Invoice.update(invId, emailUpdate);
    if (emailUpdate.status) setForm(f => ({ ...f, status: "Sent", emailed: true, emailed_at: emailUpdate.emailed_at }));
    setSaving(false);
    alert("Invoice email sent with PDF!");
  };

  const inner = (
    <>
      {showPicker && !isPaid && <ProductPickerModal onSelect={addProductAsItem} onClose={() => setShowPicker(false)} />}
      {productPopup && <ProductDetailPopup productId={productPopup.id} productName={productPopup.name} onClose={() => setProductPopup(null)} />}
      {showPayment && invoice?.id && !isPaid && (
        <RecordPaymentModal invoice={form} clients={clients} onClose={() => setShowPayment(false)}
          onSave={() => { setShowPayment(false); onSave(); }} />
      )}
      {showRecurring && savedInvoiceId && (
        <RecurringScheduleFormModal
          schedule={{
            client_id: form.client_id,
            reference_entity_type: "Invoice",
            reference_entity_id: savedInvoiceId,
            name: `Recurring - ${form.invoice_number || "Invoice"}`,
          }}
          onClose={() => { setShowRecurring(false); onSave(); }}
          onSave={() => { setShowRecurring(false); onSave(); }}
        />
      )}
      {showEmailModal && savedInvoiceId && (
        <InvoiceEmailModal
          invoice={{ ...form, id: savedInvoiceId }}
          client={selectedClient}
          onClose={() => setShowEmailModal(false)}
          onSent={() => {
            setShowEmailModal(false);
            setForm(f => ({ ...f, status: "Sent" }));
            alert("Invoice email sent!");
          }}
        />
      )}

      {showRecurringPrompt && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center flex-shrink-0">
                <RefreshCw className="h-5 w-5 text-orange-600" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">Subscription Items Detected</h3>
                <p className="text-sm text-slate-600 mt-1">
                  This invoice contains items that look like subscriptions or recurring services. Would you like to set up a recurring schedule for this invoice?
                </p>
                <ul className="mt-2 space-y-1">
                  {(form.items || []).filter(item => {
                    const text = `${item.description || ""} ${item.short_description || ""}`.toLowerCase();
                    return SUBSCRIPTION_KEYWORDS.some(kw => text.includes(kw));
                  }).map((item, i) => (
                    <li key={i} className="text-xs text-orange-700 bg-orange-50 px-2 py-1 rounded">
                      {item.description}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => { setShowRecurringPrompt(false); onSave({ id: savedInvoiceId }); }}
                className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                No, skip
              </button>
              <button
                onClick={() => { setShowRecurringPrompt(false); setShowRecurring(true); }}
                className="px-4 py-2 text-sm font-medium text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors flex items-center gap-2"
              >
                <RefreshCw className="h-4 w-4" /> Yes, set up recurring
              </button>
            </div>
          </div>
        </div>
      )}
      <div className={embedded ? "flex flex-col h-full" : "bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col"} style={embedded ? {} : modalStyle} data-draggable-modal={!embedded || undefined}>
        <div className={`flex items-center justify-between p-4 border-b border-slate-200 flex-shrink-0${embedded ? "" : " cursor-grab"}`} {...(embedded ? {} : dragHandleProps)}>
          <h2 className="text-lg font-semibold text-slate-900 select-none">
            {isTemplate ? "Edit Recurring Template" : invoice ? "Edit Invoice" : "New Invoice"}
            {isTemplate && <span className="ml-2 text-xs font-normal text-orange-600 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded">Template — changes apply to future generated invoices</span>}
          </h2>
          <div className="flex items-center gap-2 flex-wrap">
            {!isTemplate && invoice?.id && !isPaid && (
              <Button variant="outline" onClick={() => setShowPayment(true)} className="border-green-600 text-green-600 hover:bg-green-50">
                <CreditCard className="h-4 w-4 mr-1" /> Record Payment
              </Button>
            )}
            {!isTemplate && invoice?.id && (
              <Button variant="outline" onClick={downloadPDF} disabled={saving} className="border-purple-600 text-purple-600 hover:bg-purple-50">
                <Download className="h-4 w-4 mr-1" /> Download PDF
              </Button>
            )}
            {!isTemplate && invoice?.id && !isPaid && (
              <Button variant="outline" onClick={() => setShowEmailModal(true)} className="border-blue-600 text-blue-600 hover:bg-blue-50">
                <Mail className="h-4 w-4 mr-1" /> Send Email
              </Button>
            )}
            {!isTemplate && invoice?.id && (
              <Button variant="outline" onClick={() => setShowRecurring(true)} className="border-orange-500 text-orange-600 hover:bg-orange-50">
                <RefreshCw className="h-4 w-4 mr-1" /> Make Recurring
              </Button>
            )}
            <>
              <Button onClick={() => save(false)} disabled={saving} variant="outline" className="border-blue-500 text-blue-600 hover:bg-blue-50">
                {saving ? "Saving..." : isTemplate ? "Save Template" : "Save"}
              </Button>
              <Button onClick={() => save(true)} disabled={saving} className="bg-blue-600 hover:bg-blue-700">
                {saving ? "Saving..." : "Save & Close"}
              </Button>
            </>
            <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
          </div>
        </div>
        {isPaid && (
          <div className="mx-4 mt-4 px-4 py-3 bg-green-50 border border-green-200 rounded-lg flex items-center gap-2 text-sm text-green-800">
            <CreditCard className="h-4 w-4 flex-shrink-0" />
            This invoice is <strong>Paid</strong> and is locked. To make changes, remove a payment via <em>Manage Payments</em>.
          </div>
        )}
        {(form.ticket_id || form.source_type === "Ticket") && form.ticket_id && (
          <div className="mx-4 mt-3 px-4 py-2.5 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between gap-2 text-sm text-blue-800">
            <div className="flex items-center gap-2">
              <Ticket className="h-4 w-4 flex-shrink-0 text-blue-600" />
              <span>Created from a support ticket</span>
            </div>
            <button
              onClick={async () => {
                try {
                  await base44.entities.Ticket.get(form.ticket_id);
                  onClose();
                  navigate(`/tickets/${form.ticket_id}`);
                } catch (err) {
                  alert("This ticket no longer exists.");
                }
              }}
              className="text-xs font-medium text-blue-700 hover:text-blue-900 bg-blue-100 hover:bg-blue-200 px-3 py-1 rounded-md transition-colors"
            >
              View Ticket →
            </button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Invoice #</label>
              <Input value={form.invoice_number} onChange={e => set("invoice_number", e.target.value)} disabled={isPaid} className="bg-white border-slate-300 text-slate-900 text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Client</label>
              <ClientSearchPicker
                selectedClient={selectedClient}
                onSelect={c => { if (isPaid) return; repriceForClient(selectedClient, c); setSelectedClient(c); set("client_id", c?.id || ""); if (c?.payment_terms) set("payment_terms", c.payment_terms); }}
                disabled={isPaid}
                excludeProspects
              />
            </div>
            <div>
               <label className="text-xs text-slate-500 mb-1 block">Status</label>
               <select value={form.status} onChange={e => set("status", e.target.value)} disabled={isPaid} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2 disabled:opacity-60 disabled:cursor-not-allowed">
                 {invoiceStatuses.length > 0 
                   ? invoiceStatuses.map(s => <option key={s.id}>{s.name}</option>)
                   : ["New", "Sent", "Paid", "Overdue", "Cancelled", "Partial", "Write-off"].map(s => <option key={s}>{s}</option>)
                 }
               </select>
             </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Issued by</label>
              <select value={companyKey(form)} onChange={e => set("issuing_company", e.target.value)} disabled={isPaid}
                title="Which company's letterhead, bank details and VAT this invoice uses"
                className="w-full h-9 rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-2">
                <option value="netevo">Netevo</option>
                <option value="clickit">ClickIT Group Ltd</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Invoice Date</label>
              <Input type="date" value={form.invoice_date} onChange={e => set("invoice_date", e.target.value)} disabled={isPaid} className="bg-white border-slate-300 text-slate-900 text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Due Date</label>
              <Input type="date" value={form.due_date || ""} onChange={e => set("due_date", e.target.value)} disabled={isPaid} className="bg-white border-slate-300 text-slate-900 text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Client PO Ref</label>
              <Input value={form.client_po_ref || ""} onChange={e => set("client_po_ref", e.target.value)} disabled={isPaid} className="bg-white border-slate-300 text-slate-900 text-sm" placeholder="Optional" />
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Payment Terms</label>
              <select value={form.payment_terms || "Immediate"} onChange={e => set("payment_terms", e.target.value)} disabled={isPaid} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2 disabled:opacity-60 disabled:cursor-not-allowed">
                {["Immediate", "7 Days", "14 Days", "30 Days", "60 Days"].map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Amount Paid</label>
              <Input type="number" value={form.amount_paid || 0} onChange={e => set("amount_paid", parseFloat(e.target.value))} disabled={isPaid} className="bg-white border-slate-300 text-slate-900 text-sm" />
            </div>
            <div className="col-span-2 md:col-span-3">
              <label className="text-xs text-slate-500 mb-1 block">Invoice Email Address</label>
              <Input value={form.invoice_email || ""} onChange={e => set("invoice_email", e.target.value)} disabled={isPaid} className="bg-white border-slate-300 text-slate-900 text-sm" placeholder={selectedClient?.email ? `Default: ${selectedClient.email}` : "No default from client"} />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
            <label className="text-sm font-medium text-slate-700">Line Items <span className="text-xs text-slate-400 font-normal">{vat.on ? "(Qty · Price ex-VAT · VAT% · Markup% · Disc%)" : "(Qty · Price · Markup% · Disc%)"}</span></label>
            <div className="flex items-center gap-2 flex-wrap">
              {/* VAT entry mode toggle (only when VAT registered) */}
              {vat.on && <div className="flex items-center rounded-md border border-slate-200 overflow-hidden text-xs">
                <button onClick={() => setPriceIncVat(false)} className={`px-2.5 py-1 transition-colors ${!priceIncVat ? "bg-slate-700 text-white" : "text-slate-500 hover:bg-slate-50"}`}>Ex VAT</button>
                <button onClick={() => setPriceIncVat(true)} className={`px-2.5 py-1 transition-colors ${priceIncVat ? "bg-blue-600 text-white" : "text-slate-500 hover:bg-slate-50"}`}>Inc VAT</button>
              </div>}
              {!isPaid && (
                <>
                  <ProductSearchAdd client={selectedClient} onProduct={addProductAsItem} onManual={addItem} onBrowse={() => setShowPicker(true)} />
                </>
              )}
            </div>
            </div>
            <div className="space-y-2">
            {(form.items || []).map((item, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-start group">
                <div className="col-span-5 space-y-1">
                   <Input value={item.description || ""} onChange={e => updateItem(idx, "description", e.target.value)} placeholder="Product name" disabled={isPaid} className="bg-white border-slate-300 text-slate-900 text-sm h-8"
                      onDoubleClick={() => item.product_id && navigate(`/products/${item.product_id}`)}
                      title={item.product_id ? "Double-click to open product" : ""} />
                   {item.short_description && (
                     <div className="text-xs text-slate-500 px-1 italic">{item.short_description}</div>
                   )}
                   <div className={`invoice-item-note border border-slate-200 rounded text-xs ${isPaid ? "opacity-60 pointer-events-none" : ""}`}>
                     <ReactQuill
                       value={item.notes || ""}
                       onChange={val => updateItem(idx, "notes", val === "<p><br></p>" ? "" : val)}
                       readOnly={isPaid}
                       theme="snow"
                       modules={{
                         toolbar: [
                           ["bold", "italic", "underline", "clean"],
                           [{ list: "bullet" }],
                           [{ indent: "-1" }, { indent: "+1" }],
                         ]
                       }}
                       style={{ fontSize: "12px" }}
                       placeholder="Notes (optional)..."
                     />
                   </div>
                   {(item.notes && item.notes !== "<p><br></p>") && (
                     <label className="flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer mt-1 select-none">
                       <input
                         type="checkbox"
                         checked={!!item.hide_notes_from_pdf}
                         onChange={e => updateItem(idx, "hide_notes_from_pdf", e.target.checked)}
                         disabled={isPaid}
                         className="rounded"
                       />
                       Hide notes from PDF
                     </label>
                   )}
                </div>
                <Input type="number" value={item.qty || 1} onChange={e => updateItem(idx, "qty", parseInt(e.target.value))} disabled={isPaid} className="col-span-1 bg-white border-slate-300 text-slate-900 text-sm h-8" />
                <Input type="number" step="0.01"
                  value={priceIncVat && vat.on
                    ? +(( (parseFloat(item.price ?? item.unit_price ?? 0)) * (1 + (lineRate(item.vat_rate, vat) / 100))).toFixed(2))
                    : (item.price ?? item.unit_price ?? 0)}
                  onChange={e => updateItem(idx, "price", e.target.value)}
                  placeholder={!vat.on ? "Price" : priceIncVat ? "Price inc. VAT" : "Price ex. VAT"}
                  disabled={isPaid} className="col-span-2 bg-white border-slate-300 text-slate-900 text-sm h-8" />
                {vat.on
                  ? <Input type="number" value={item.vat_rate ?? 20} onChange={e => updateItem(idx, "vat_rate", parseFloat(e.target.value))} placeholder="VAT%" disabled={isPaid} className="col-span-1 bg-white border-slate-300 text-slate-900 text-sm h-8" />
                  : <span className="col-span-1" />}
                <div className="col-span-1 relative">
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    value={item.margin_percent || ""}
                    onChange={e => {
                      const pct = parseFloat(e.target.value) || 0;
                      updateItem(idx, "margin_percent", pct);
                      // If cost_price is set, recalculate sell price from markup
                      if (item.cost_price && pct) {
                        updateItem(idx, "price_ex_vat", applyMarkup(parseFloat(item.cost_price), pct));
                      }
                    }}
                    placeholder="Markup%"
                    disabled={isPaid}
                    className="bg-white border-orange-300 text-slate-900 text-sm h-8 pr-5"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span>
                </div>
                <div className="col-span-1 relative">
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={item.discount_percent || ""}
                    onChange={e => updateItem(idx, "discount_percent", parseFloat(e.target.value) || 0)}
                    placeholder="Disc%"
                    disabled={isPaid}
                    className="bg-white border-red-200 text-slate-900 text-sm h-8 pr-5"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span>
                </div>
                <span className="col-span-1 text-green-700 text-sm text-right font-medium">
                  £{(() => {
                    const price = parseFloat(item.price ?? item.unit_price ?? 0) || 0;
                    const qty = parseFloat(item.qty) || 1;
                    const disc = parseFloat(item.discount_percent || 0) / 100;
                    return (Math.round(price * qty * (1 - disc) * 100) / 100).toFixed(2);
                  })()}
                </span>
                {!isPaid && <button onClick={() => removeItem(idx)} className="col-span-1 text-slate-400 hover:text-red-500 flex justify-center"><Trash2 className="h-4 w-4" /></button>}
                {isPaid && <span className="col-span-1" />}
              </div>
            ))}
            </div>
          </div>

          <div className="flex justify-end gap-4 pt-2 border-t border-slate-200">
            <div className="text-right space-y-1">
              <div className="flex gap-8 text-sm text-slate-600"><span>Subtotal</span><span>£{(form.subtotal || 0).toFixed(2)}</span></div>
              {(vat.on || Number(form.vat_amount) > 0) && <div className="flex gap-8 text-sm text-slate-600"><span>VAT</span><span>£{(form.vat_amount || 0).toFixed(2)}</span></div>}
              <div className="flex gap-8 text-lg font-bold text-slate-900"><span>Total</span><span>£{(form.total || 0).toFixed(2)}</span></div>
            </div>
          </div>

          {/* Invoice-level discount */}
          {!isPaid && (
            <div className="flex items-end gap-3 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5">
              <div className="flex-1">
                <label className="text-xs text-red-700 font-medium mb-1 block">Invoice Discount</label>
                <p className="text-xs text-red-600">Apply a discount to the whole invoice — enter % or fixed £ amount, then click Apply.</p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <div className="relative">
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="e.g. 10"
                    id="invoice-discount-pct"
                    className="w-24 text-sm bg-white border-red-300 pr-5"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span>
                </div>
                <span className="text-xs text-slate-400">or</span>
                <div className="relative">
                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">£</span>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    id="invoice-discount-amt"
                    className="w-24 text-sm bg-white border-red-300 pl-5"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const pct = parseFloat(document.getElementById("invoice-discount-pct").value) || 0;
                    const amt = parseFloat(document.getElementById("invoice-discount-amt").value) || 0;
                    setForm(f => {
                      const totals = calcTotals(f.items || [], pct, pct > 0 ? 0 : amt);
                      return { ...f, invoice_discount_percent: pct, invoice_discount_amount: pct > 0 ? 0 : amt, ...totals };
                    });
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors whitespace-nowrap"
                >
                  Apply
                </button>
                {(form.invoice_discount_percent > 0 || form.invoice_discount_amount > 0) && (
                  <button
                    type="button"
                    onClick={() => setForm(f => {
                      const totals = calcTotals(f.items || [], 0, 0);
                      return { ...f, invoice_discount_percent: 0, invoice_discount_amount: 0, ...totals };
                    })}
                    className="px-2 py-1.5 text-xs text-red-600 hover:text-red-800 border border-red-300 rounded-md transition-colors"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}
          {(form.invoice_discount_percent > 0 || form.invoice_discount_amount > 0) && (
            <div className="flex justify-end">
              <span className="text-xs text-red-600 bg-red-50 border border-red-200 px-2 py-1 rounded">
                Invoice discount applied: {form.invoice_discount_percent > 0 ? `${form.invoice_discount_percent}%` : `£${(form.invoice_discount_amount || 0).toFixed(2)}`}
              </span>
            </div>
          )}

          {/* Whole-invoice markup */}
          {!isPaid && (
            <div className="flex items-end gap-3 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
              <div className="flex-1">
                <label className="text-xs text-amber-700 font-medium mb-1 block">Apply Markup % to All Items</label>
                <p className="text-xs text-amber-600">Sets sell price = cost × (1 + markup%). Only applies when you click the button.</p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <Input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="e.g. 20"
                  id="invoice-global-markup"
                  className="w-24 text-sm bg-white border-amber-300"
                />
                <button
                  type="button"
                  onClick={() => {
                    const pct = parseFloat(document.getElementById("invoice-global-markup").value) || 0;
                    if (!pct) return;
                    setForm(f => {
                      const items = (f.items || []).map(item => {
                        const base = parseFloat(item.cost_price || item.price || 0);
                        const newPrice = Math.round(base * (1 + pct / 100) * 100) / 100;
                        return { ...item, price: newPrice, margin_percent: pct };
                      });
                      return { ...f, items, ...calcTotals(items, f.invoice_discount_percent || 0, f.invoice_discount_amount || 0) };
                    });
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-md transition-colors whitespace-nowrap"
                >
                  Apply
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="text-xs text-slate-500 mb-1 block">Tags</label>
            <TagInput entityType="invoice" value={form.tags || []} onChange={v => set("tags", v)} placeholder="Add tags..." />
          </div>
          <div>
            <label className="text-xs text-slate-500 mb-1 block">Notes</label>
            <textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={2} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2 resize-none" />
          </div>
        </div>

      </div>
    </>
  );

  if (embedded) return inner;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      {inner}
    </div>
  );
}
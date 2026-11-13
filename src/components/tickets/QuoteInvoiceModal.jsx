import { useState, useMemo, useEffect } from "react";
import { useVat } from "@/lib/vat";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FileText, Loader2, X, CheckCircle, AlertTriangle, Wrench, Package, CreditCard, SplitSquareHorizontal } from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";

const LABOUR_KEYWORDS = ["labour", "labor", "install", "setup", "configuration", "config", "fitting", "on-site", "onsite", "engineer", "technician time", "service"];

function categoriseItem(item, section) {
  const cat = (section?.category || "").toLowerCase();
  if (cat === "services") return "labour";
  if (["hardware", "software", "networking", "licensing"].includes(cat)) return "parts";
  // Fallback: keyword match on item name
  const text = `${item.name || ""} ${item.description || ""}`.toLowerCase();
  if (LABOUR_KEYWORDS.some(kw => text.includes(kw))) return "labour";
  return "parts";
}

function round2(n) { return Math.round(n * 100) / 100; }

export default function QuoteInvoiceModal({ quote, ticket, client, onClose, onCreated }) {
  // The invoice is new (dated today), so it follows today's VAT setting.
  const vat = useVat();
  const navigate = useNavigate();
  const [paymentOption, setPaymentOption] = useState("full");
  const [split5050, setSplit5050] = useState(false);
  const [creating, setCreating] = useState(false);
  const [existingInvoices, setExistingInvoices] = useState([]);

  // Flatten approved items from quote sections
  const allItems = useMemo(() => {
    const approvedSections = quote.approved_sections || [];
    const hasApproval = approvedSections.length > 0;
    const items = [];
    (quote.sections || []).forEach(section => {
      const sectionApproved = !hasApproval || approvedSections.includes(section.id);
      if (!sectionApproved) return;
      (section.items || []).forEach(item => {
        // If item-level approval exists, respect it
        if (quote.approved_items && quote.approved_items[section.id]) {
          const approvedIds = quote.approved_items[section.id];
          if (Array.isArray(approvedIds) && !approvedIds.includes(item.id)) return;
        }
        items.push({
          id: item.id,
          sectionId: section.id,
          sectionTitle: section.title,
          name: item.name,
          description: item.description || "",
          quantity: item.quantity || 1,
          unit_price: item.unit_price || 0,
          vat_rate: vat.on ? vat.rate : 0,
          cost_price_ex_vat: Number(item.cost_price_ex_vat) || 0,
          product_id: item.product_id || "",
          category: categoriseItem(item, section),
        });
      });
    });
    return items;
  }, [quote, vat.on, vat.rate]);

  // Fetch existing invoices linked to this quote to determine what's already been invoiced
  useEffect(() => {
    base44.entities.Invoice.filter({ quote_id: quote.id }).then(invs => {
      setExistingInvoices(invs.filter(i => i.status !== "Cancelled"));
    }).catch(() => setExistingInvoices([]));
  }, [quote.id]);

  // Determine which item names have already been invoiced
  const invoicedItemNames = useMemo(() => {
    const names = new Set();
    existingInvoices.forEach(inv => {
      (inv.items || []).forEach(it => { if (it.description) names.add(it.description); });
    });
    return names;
  }, [existingInvoices]);

  // Items not yet invoiced — only these are available for new invoices
  const availableItems = useMemo(() => allItems.filter(i => !invoicedItemNames.has(i.name)), [allItems, invoicedItemNames]);
  const alreadyInvoicedItems = useMemo(() => allItems.filter(i => invoicedItemNames.has(i.name)), [allItems, invoicedItemNames]);

  const partsItems = availableItems.filter(i => i.category === "parts");
  const labourItems = availableItems.filter(i => i.category === "labour");

  const calcTotals = (items) => {
    const subtotal = round2(items.reduce((s, i) => s + (i.unit_price || 0) * (i.quantity || 1), 0));
    const vat_amount = round2(items.reduce((s, i) => s + (i.unit_price || 0) * (i.quantity || 1) * (i.vat_rate / 100), 0));
    return { subtotal, vat_amount, total: round2(subtotal + vat_amount) };
  };

  const partsTotals = calcTotals(partsItems);
  const labourTotals = calcTotals(labourItems);
  const fullTotals = calcTotals(allItems);

  // Determine which invoice(s) to create based on payment option
  const invoicePlans = useMemo(() => {
    const plans = [];
    if (paymentOption === "full") {
      plans.push({ label: "Full Payment", items: availableItems, ...fullTotals });
    } else if (paymentOption === "separate") {
      if (partsItems.length > 0) plans.push({ label: "Hardware / Parts", items: partsItems, ...partsTotals });
      if (labourItems.length > 0) plans.push({ label: "Labour & Install", items: labourItems, ...labourTotals });
    } else if (paymentOption === "parts") {
      plans.push({ label: "Parts Only", items: partsItems, ...partsTotals });
    } else if (paymentOption === "labour") {
      if (split5050 && labourItems.length > 0) {
        const halfItems = labourItems.map(i => ({ ...i, unit_price: round2((i.unit_price || 0) / 2) }));
        plans.push({ label: "Labour — 50% Now", items: halfItems, ...calcTotals(halfItems) });
        plans.push({ label: "Labour — 50% Later", items: halfItems, ...calcTotals(halfItems) });
      } else {
        plans.push({ label: "Labour & Install", items: labourItems, ...labourTotals });
      }
    }
    return plans;
  }, [paymentOption, split5050, availableItems, partsItems, labourItems]);

  const canCreate = invoicePlans.every(p => p.items.length > 0);

  const handleCreate = async () => {
    if (!canCreate) {
      toast.error("No items available for the selected payment option");
      return;
    }
    setCreating(true);
    try {
      const createdInvoices = [];
      for (const plan of invoicePlans) {
        // Get next invoice number
        let invoice_number = `INV-${Date.now().toString().slice(-5)}`;
        try {
          const res = await base44.functions.invoke("getNextInvoiceNumber", {});
          if (res?.data?.invoice_number) invoice_number = res.data.invoice_number;
        } catch (_) {}

        const items = plan.items.map(i => ({
          description: i.name,
          qty: i.quantity,
          price: i.unit_price,
          vat_rate: i.vat_rate,
          cost_price: Number(i.cost_price_ex_vat) || 0,
          product_id: i.product_id || "",
        }));

        const invoice = await base44.entities.Invoice.create({
          invoice_number,
          client_id: quote.client_id,
          status: "Draft",
          invoice_date: new Date().toISOString().split("T")[0],
          due_date: "",
          items,
          subtotal: plan.subtotal,
          vat_amount: plan.vat_amount,
          total: plan.total,
          amount_paid: 0,
          source_type: "Quote",
          quote_id: quote.id,
          ticket_id: ticket?.id,
          notes: `${plan.label} — from quote ${quote.quote_number}${ticket ? ` (ticket ${ticket.ticket_id || ticket.id})` : ""}`,
        });
        createdInvoices.push(invoice);
      }

      // Only mark quote as fulfilled when ALL items are now invoiced
      const invoicedInThisRun = new Set();
      invoicePlans.forEach(p => p.items.forEach(i => invoicedInThisRun.add(i.name)));
      const stillRemaining = allItems.filter(i => !invoicedItemNames.has(i.name) && !invoicedInThisRun.has(i.name));
      if (stillRemaining.length === 0) {
        try {
          await base44.entities.Quote.update(quote.id, { status: "fulfilled", invoice_id: createdInvoices[0]?.id });
        } catch (_) {}
      }

      toast.success(`${createdInvoices.length} invoice${createdInvoices.length > 1 ? "s" : ""} created and linked to ticket`);
      if (onCreated) onCreated(createdInvoices);
      onClose();
      if (createdInvoices.length === 1) {
        navigate(`/invoices/${createdInvoices[0].id}`);
      } else {
        navigate(`/invoices?client_id=${quote.client_id}`);
      }
    } catch (err) {
      toast.error("Failed to create invoice(s): " + (err?.message || "Unknown error"));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="keep-light bg-white rounded-2xl w-full max-w-2xl shadow-2xl flex flex-col max-h-[90vh]" style={{ colorScheme: "light" }}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <CreditCard className="w-5 h-5 text-blue-600" />
            <div>
              <h3 className="text-lg font-bold text-slate-900">Create Invoice from Quote</h3>
              <p className="text-xs text-slate-500">Quote {quote.quote_number} · {client?.company_name || "Client"}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {/* Items summary */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
              <div className="flex items-center gap-2 mb-1">
                <Package className="w-4 h-4 text-blue-600" />
                <span className="text-sm font-semibold text-blue-900">Parts</span>
                <span className="text-xs text-blue-600 ml-auto">{partsItems.length} items</span>
              </div>
              <p className="text-lg font-bold text-blue-900">£{partsTotals.total.toFixed(2)}</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
              <div className="flex items-center gap-2 mb-1">
                <Wrench className="w-4 h-4 text-amber-600" />
                <span className="text-sm font-semibold text-amber-900">Labour & Install</span>
                <span className="text-xs text-amber-600 ml-auto">{labourItems.length} items</span>
              </div>
              <p className="text-lg font-bold text-amber-900">£{labourTotals.total.toFixed(2)}</p>
            </div>
          </div>

          {allItems.length === 0 && (
            <div className="text-center py-6 text-slate-400 text-sm flex flex-col items-center gap-2">
              <AlertTriangle className="w-6 h-6" />
              No approved items found in this quote
            </div>
          )}

          {/* Already invoiced items */}
          {alreadyInvoicedItems.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Already Invoiced ({alreadyInvoicedItems.length} items)</p>
              <div className="space-y-1">
                {alreadyInvoicedItems.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-xs text-slate-500">
                    <CheckCircle className="w-3 h-3 text-green-500 flex-shrink-0" />
                    <span className="line-through">{item.name}</span>
                    <span className="ml-auto">£{((item.unit_price || 0) * (item.quantity || 1)).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* All invoiced notice */}
          {allItems.length > 0 && availableItems.length === 0 && (
            <div className="text-center py-4 text-slate-500 text-sm flex flex-col items-center gap-2">
              <CheckCircle className="w-6 h-6 text-green-500" />
              All items from this quote have already been invoiced
            </div>
          )}

          {/* Payment options */}
          <div>
            <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">Payment Option</p>
            <div className="space-y-2">
              <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${paymentOption === "full" ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                <input type="radio" checked={paymentOption === "full"} onChange={() => { setPaymentOption("full"); setSplit5050(false); }} className="mt-1" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-slate-900">Full Payment</p>
                  <p className="text-xs text-slate-500">One invoice for all approved items (parts + labour)</p>
                  <p className="text-xs text-slate-700 mt-1 font-medium">Total: £{fullTotals.total.toFixed(2)}</p>
                </div>
              </label>
              <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${paymentOption === "parts" ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                <input type="radio" checked={paymentOption === "parts"} onChange={() => { setPaymentOption("parts"); setSplit5050(false); }} className="mt-1" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-slate-900">Parts Only</p>
                  <p className="text-xs text-slate-500">One invoice for hardware/software/licensing items</p>
                  <p className="text-xs text-slate-700 mt-1 font-medium">Total: £{partsTotals.total.toFixed(2)}</p>
                </div>
              </label>
              <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${paymentOption === "labour" ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                <input type="radio" checked={paymentOption === "labour"} onChange={() => setPaymentOption("labour")} className="mt-1" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-slate-900">Labour & Install / Setup</p>
                  <p className="text-xs text-slate-500">One invoice for services / labour items</p>
                  <p className="text-xs text-slate-700 mt-1 font-medium">Total: £{labourTotals.total.toFixed(2)}</p>
                </div>
              </label>
              <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${paymentOption === "separate" ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                <input type="radio" checked={paymentOption === "separate"} onChange={() => { setPaymentOption("separate"); setSplit5050(false); }} className="mt-1" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-slate-900">Separate Parts &amp; Labour</p>
                  <p className="text-xs text-slate-500">Two invoices — one for hardware/parts, one for labour &amp; install</p>
                  <p className="text-xs text-slate-700 mt-1 font-medium">Parts: £{partsTotals.total.toFixed(2)} · Labour: £{labourTotals.total.toFixed(2)}</p>
                </div>
              </label>
            </div>
          </div>

          {/* 50/50 split option for labour */}
          {paymentOption === "labour" && labourItems.length > 0 && (
            <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${split5050 ? "border-purple-400 bg-purple-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <input type="checkbox" checked={split5050} onChange={e => setSplit5050(e.target.checked)} className="rounded" />
              <SplitSquareHorizontal className="w-4 h-4 text-purple-600" />
              <div className="flex-1">
                <p className="text-sm font-semibold text-slate-900">Split 50% now, 50% later</p>
                <p className="text-xs text-slate-500">Creates two invoices — 50% payable now, 50% on completion</p>
              </div>
            </label>
          )}

          {/* Invoice preview */}
          {invoicePlans.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Invoices to be created</p>
              {invoicePlans.map((plan, idx) => (
                <div key={idx} className="flex items-center gap-2 p-2 rounded-lg bg-white border border-slate-200">
                  <FileText className="w-4 h-4 text-slate-400 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{plan.label}</p>
                    <p className="text-xs text-slate-500">{plan.items.length} item{plan.items.length !== 1 ? "s" : ""}</p>
                  </div>
                  <span className="text-sm font-semibold text-slate-900">£{plan.total.toFixed(2)}</span>
                </div>
              ))}
              {ticket?.id && (
                <p className="text-xs text-slate-500 flex items-center gap-1 pt-1">
                  <CheckCircle className="w-3 h-3 text-green-500" /> All invoices will be linked to this ticket
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              {invoicePlans.reduce((s, p) => s + p.total, 0) > 0 && (
                <>Combined total: <span className="font-semibold text-slate-700">£{invoicePlans.reduce((s, p) => s + p.total, 0).toFixed(2)}</span></>
              )}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose} disabled={creating} className="text-slate-700 border-slate-300">Cancel</Button>
              <Button onClick={handleCreate} disabled={creating || !canCreate} className="bg-blue-600 hover:bg-blue-700 gap-2">
                {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                Create {invoicePlans.length} Invoice{invoicePlans.length !== 1 ? "s" : ""}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
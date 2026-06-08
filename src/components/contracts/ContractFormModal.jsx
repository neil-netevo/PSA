import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { useDraggable } from "@/hooks/useDraggable";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ClientSearchPicker, { getClientDisplayName } from "@/components/clients/ClientSearchPicker";
import ContractProductPicker from "@/components/contracts/ContractProductPicker";

export default function ContractFormModal({ contract, clients: initialClients, templates, onClose, onSave, embedded = false }) {
  const { dragHandleProps, modalStyle } = useDraggable();
  const [clients] = useState(initialClients || []);
  const [selectedClient, setSelectedClient] = useState(() => (initialClients || []).find(c => c.id === contract?.client_id) || null);
  const [form, setForm] = useState(contract || {
    contract_number: `CON${Date.now().toString().slice(-6)}`,
    client_id: "", title: "", status: "Draft", billing_period: "Monthly",
    value: 0, start_date: "", end_date: "", auto_renew: false, notes: "",
    line_items: [], discount_type: "none", discount_value: 0,
  });
  const [saving, setSaving] = useState(false);
  const [recurringInvoice, setRecurringInvoice] = useState(false);
  const [pickerKey, setPickerKey] = useState(0);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const billingCycleToFrequency = (period) => {
    if (period === "Annually") return { frequency: "Annually", interval: 1 };
    if (period === "Quarterly") return { frequency: "Monthly", interval: 3 };
    return { frequency: "Monthly", interval: 1 }; // Monthly / One-off default
  };

  const calcEndDate = (startDate, period) => {
    if (!startDate || !period) return "";
    const d = new Date(startDate);
    const n = parseInt(period);
    if (isNaN(n)) return "";
    d.setMonth(d.getMonth() + n);
    d.setDate(d.getDate() - 1);
    return d.toISOString().split("T")[0];
  };

  const handlePeriodOrStart = (field, val) => {
    const updated = { ...form, [field]: val };
    const end = calcEndDate(
      field === "start_date" ? val : updated.start_date,
      field === "contract_period" ? val : updated.contract_period
    );
    setForm(f => ({ ...f, [field]: val, ...(end ? { end_date: end } : {}) }));
  };

  const applyTemplate = (templateId) => {
    setSelectedTemplateId(templateId);
    if (!templateId) return;
    const t = templates.find(tmpl => tmpl.id === templateId);
    if (!t) {
      console.warn("Template not found for id:", templateId, "available:", templates.map(x => x.id));
      return;
    }
    const billingPeriod = t.default_billing_period || t.default_billing_cycle;
    setForm(f => ({
      ...f,
      title: t.name || f.title,
      template_id: t.id,
      ...(billingPeriod ? { billing_period: billingPeriod } : {}),
      ...(t.content ? { content: t.content } : {}),
      ...(t.terms ? { notes: t.terms } : {}),
      line_items: Array.isArray(t.line_items) && t.line_items.length ? [...t.line_items] : f.line_items,
      discount_type: t.discount_type || "none",
      discount_value: t.discount_value ?? 0,
    }));
    setPickerKey(k => k + 1);
  };

  const save = async () => {
    setSaving(true);
    let saved;
    if (contract?.id) {
      await base44.entities.Contract.update(contract.id, form);
      saved = { ...form, id: contract.id };
    } else {
      saved = await base44.entities.Contract.create(form);
    }

    if (recurringInvoice && form.client_id && form.value) {
      // Create a template invoice
      const invNumRes = await base44.functions.invoke("getNextInvoiceNumber", {});
      const templateInvoice = await base44.entities.Invoice.create({
        invoice_number: invNumRes.data?.invoice_number || `INV-TMPL`,
        client_id: form.client_id,
        status: "Draft",
        invoice_date: form.start_date || new Date().toISOString().split("T")[0],
        items: [{ description: form.title, qty: 1, price: form.value, vat_rate: 20 }],
        subtotal: form.value,
        vat_amount: Math.round(form.value * 0.2 * 100) / 100,
        total: Math.round(form.value * 1.2 * 100) / 100,
        source_type: "Contract",
        source_id: saved.id,
        contract_id: saved.id,
        is_recurring: true,
        notes: `Auto-generated recurring invoice for contract ${form.contract_number}`,
      });
      const { frequency, interval } = billingCycleToFrequency(form.billing_period);
      const nextRun = form.start_date || new Date().toISOString().split("T")[0];
      await base44.entities.RecurringSchedule.create({
        name: `${form.title} - Recurring Invoice`,
        reference_entity_type: "Invoice",
        reference_entity_id: templateInvoice.id,
        frequency,
        interval,
        start_date: form.start_date || nextRun,
        end_date: form.end_date || "",
        next_run_date: nextRun,
        is_active: true,
      });
    }

    setSaving(false);
    onSave();
  };

  const content = (
      <div className={embedded ? "flex flex-col h-full bg-white" : "bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col"} data-draggable-modal={!embedded || undefined} style={embedded ? {} : modalStyle}>
        <div className="flex items-center justify-between p-4 border-b border-slate-200 flex-shrink-0" {...(embedded ? {} : dragHandleProps)}>
          <h2 className="text-lg font-semibold text-slate-900 select-none">{contract ? "Edit Contract" : "New Contract"}</h2>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={saving || !form.title} className="bg-blue-600 hover:bg-blue-700">
              {saving ? "Saving..." : "Save Contract"}
            </Button>
            <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {templates.length > 0 && (
            <div className="md:col-span-2">
              <label className="text-xs text-slate-500 mb-1 block">Start from Template</label>
              <select value={selectedTemplateId} onChange={e => applyTemplate(e.target.value)} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2">
                <option value="">-- Select a template --</option>
                {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              {selectedTemplateId && <p className="text-xs text-green-600 mt-1">✓ Template applied — title and content populated below.</p>}
            </div>
          )}
          <div>
            <label className="text-xs text-slate-500 mb-1 block">Contract #</label>
            <Input value={form.contract_number} onChange={e => set("contract_number", e.target.value)} className="bg-white border-slate-300 text-slate-900 text-sm" />
          </div>
          <div>
            <label className="text-xs text-slate-500 mb-1 block">Client</label>
            <ClientSearchPicker
              selectedClient={selectedClient}
              onSelect={c => { setSelectedClient(c); set("client_id", c?.id || ""); }}
            />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-500 mb-1 block">Title</label>
            <Input value={form.title} onChange={e => set("title", e.target.value)} className="bg-white border-slate-300 text-slate-900 text-sm" />
          </div>
          <div>
            <label className="text-xs text-slate-500 mb-1 block">Status</label>
            <select value={form.status} onChange={e => set("status", e.target.value)} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2">
              {["Draft", "Active", "Expired", "Cancelled", "Pending Renewal"].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-500 mb-1 block">Billing Cycle</label>
            <select value={form.billing_period || "Monthly"} onChange={e => set("billing_period", e.target.value)} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2">
              {["Monthly", "Quarterly", "Annually", "One-off"].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-500 mb-1 block">Value (£)</label>
            <Input type="number" value={form.value || 0} onChange={e => set("value", parseFloat(e.target.value))} className="bg-white border-slate-300 text-slate-900 text-sm" />
          </div>
          <div>
            <label className="text-xs text-slate-500 mb-1 block">Out of Hours Contact</label>
            <Input value={form.out_of_hours_contact || ""} onChange={e => set("out_of_hours_contact", e.target.value)} className="bg-white border-slate-300 text-slate-900 text-sm" />
          </div>
          <div>
            <label className="text-xs text-slate-500 mb-1 block">Contract Period (months)</label>
            <select value={form.contract_period || ""} onChange={e => handlePeriodOrStart("contract_period", e.target.value)} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2">
              <option value="">-- Select --</option>
              {[1, 3, 6, 12, 24, 36, 48, 60].map(m => <option key={m} value={m}>{m} month{m > 1 ? "s" : ""}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-500 mb-1 block">Start Date</label>
            <Input type="date" value={form.start_date || ""} onChange={e => handlePeriodOrStart("start_date", e.target.value)} className="bg-white border-slate-300 text-slate-900 text-sm" />
          </div>
          <div>
            <label className="text-xs text-slate-500 mb-1 block">End Date <span className="text-slate-400">(auto-calculated)</span></label>
            <Input type="date" value={form.end_date || ""} onChange={e => set("end_date", e.target.value)} className="bg-white border-slate-300 text-slate-900 text-sm" />
          </div>
          {[["signed_date", "Signed Date"], ["next_invoice_date", "Next Invoice Date"]].map(([k, l]) => (
            <div key={k}>
              <label className="text-xs text-slate-500 mb-1 block">{l}</label>
              <Input type="date" value={form[k] || ""} onChange={e => set(k, e.target.value)} className="bg-white border-slate-300 text-slate-900 text-sm" />
            </div>
          ))}
          <div className="md:col-span-2 flex items-center gap-2">
            <input type="checkbox" checked={form.auto_renew || false} onChange={e => set("auto_renew", e.target.checked)} className="rounded" />
            <label className="text-sm text-slate-700">Auto Renew</label>
          </div>
          <div className="md:col-span-2">
            <div className="flex items-center gap-2 mb-2">
              <input type="checkbox" id="recurringInv" checked={recurringInvoice} onChange={e => setRecurringInvoice(e.target.checked)} className="rounded" />
              <label htmlFor="recurringInv" className="text-sm text-slate-700 font-medium">Create Auto Recurring Invoice</label>
            </div>
            {recurringInvoice && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 space-y-2">
                <p className="text-xs text-slate-600">A recurring invoice will be created based on the billing cycle (<span className="font-semibold text-slate-900">{form.billing_period}</span>) using the contract value (<span className="font-semibold text-slate-900">£{(form.value || 0).toFixed(2)} + VAT</span>), starting <span className="font-semibold text-slate-900">{form.start_date || "start date"}</span>.</p>
                {!form.client_id && <p className="text-xs text-amber-600">⚠ Please select a client.</p>}
                {!form.value && <p className="text-xs text-amber-600">⚠ Please set a contract value.</p>}
                {!form.start_date && <p className="text-xs text-amber-600">⚠ Please set a start date.</p>}
              </div>
            )}
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-500 mb-1 block">Linked Products</label>
            <ContractProductPicker
              key={pickerKey}
              lineItems={form.line_items || []}
              discountType={form.discount_type || "none"}
              discountValue={form.discount_value || 0}
              onChange={({ lineItems, discountType, discountValue, totals }) =>
                setForm(f => ({
                  ...f,
                  line_items: lineItems,
                  discount_type: discountType,
                  discount_value: discountValue,
                  value: totals.subtotal_after_discount,
                }))
              }
            />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-500 mb-1 block">Contract Content</label>
            <p className="text-xs text-slate-400 mb-1">Placeholders: {"{{client_name}}"}, {"{{start_date}}"}, {"{{end_date}}"}, {"{{value}}"}</p>
            <textarea value={form.content || ""} onChange={e => set("content", e.target.value)} rows={8} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2 resize-y font-mono" />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-500 mb-1 block">Notes</label>
            <textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={3} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2 resize-none" />
          </div>
        </div>

      </div>
  );

  if (embedded) return content;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      {content}
    </div>
  );
}
import { useState } from "react";
import { vatFor } from "@/lib/vat";
import { base44 } from "@/api/base44Client";
import { useDraggable } from "@/hooks/useDraggable";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import ContractProductPicker from "@/components/contracts/ContractProductPicker";
import RecurringScheduleFormModal from "@/components/recurring/RecurringScheduleFormModal";
import RichTextEditor from "@/components/tickets/RichTextEditor";
import { Loader2, Wand2, Lock, Sparkles } from "lucide-react";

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
  const [pickerKey, setPickerKey] = useState(0);
  const [showRecurringModal, setShowRecurringModal] = useState(false);
  const [savedContract, setSavedContract] = useState(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const [editorKey, setEditorKey] = useState(0);
  const [filling, setFilling] = useState(false);
  const [fillMsg, setFillMsg] = useState("");
  const signed = !!form.signature?.signed_at;

  // Generate the agreement: the chosen template (or the standard agreement) filled in from the
  // products picked below and their service plans, or from the client's managed service.
  const [productsChanged, setProductsChanged] = useState(false);
  const [aiNote, setAiNote] = useState("");
  const [showAi, setShowAi] = useState(false);
  const fill = async (templateId, current, ai = false) => {
    const f = current || form;
    const tid = templateId || selectedTemplateId || f.template_id || undefined;
    if (!f.client_id) { setFillMsg("Choose the client first, then press Generate agreement."); return; }
    const hasText = String(f.content || "").replace(/<[^>]+>/g, "").trim();
    if (hasText && !current && !confirm("Replace the agreement text with a newly generated one? Changes you've made to it will be lost.")) return;
    setFilling(ai ? "ai" : "fill"); setFillMsg(ai ? "The AI is writing the agreement from the products, plans, SLA and prices. This takes up to a minute…" : "");
    try {
      const r = await base44.functions.invoke("contracts", { action: "render", template_id: tid, client_id: f.client_id, ai, instructions: ai ? aiNote : undefined, contract: { ...f, content: undefined, signature: undefined, history: undefined } });
      if (r.data?.error) throw new Error(r.data.error);
      const sg = r.data.suggest || {};
      // Fill in the contract's own fields from the plans where they're still empty.
      setForm(x => ({
        ...x, content: r.data.html, template_id: r.data.template_id || x.template_id,
        title: x.title || sg.title || x.title,
        billing_period: x.billing_period && x.billing_period !== "Monthly" ? x.billing_period : (sg.billing_period || x.billing_period),
        contract_period: x.contract_period || (sg.contract_period ? String(sg.contract_period) : x.contract_period),
        renewal_notice_days: x.renewal_notice_days || sg.renewal_notice_days,
        start_date: x.start_date || sg.start_date, end_date: x.end_date || sg.end_date,
        auto_renew: x.auto_renew || !!sg.auto_renew,
      }));
      setEditorKey(k => k + 1); setProductsChanged(false);
      const pre = r.data.note ? `${r.data.note} ` : "";
      setFillMsg(pre + (ai ? `Written by AI from ${r.data.used?.length ? r.data.used.join(", ") : "the products"}. Read it carefully and correct anything before sending.`
        : r.data.used?.length ? `Generated from ${r.data.used.join(", ")}. Check it and edit anything that needs changing.`
        : "Generated. None of the products picked is a service plan, so the services section lists the products."));
    } catch (e) { setFillMsg(e?.response?.data?.error || e.message); }
    setFilling(false);
  };

  const unlock = async () => {
    if (!confirm("Unlock this signed contract to change it? The signature is kept in the contract's history, the old signing link stops working, and it will need signing again.")) return;
    const r = await base44.functions.invoke("contracts", { action: "unlock", contract_id: contract.id }).catch(e => ({ data: { error: e?.response?.data?.error || e.message } }));
    if (r.data?.error) { alert(r.data.error); return; }
    setForm(f => ({ ...f, signature: null, signed_date: null, status: "Draft" }));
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
    const tmpl = templates.find(x => x.id === templateId);
    if (!tmpl) return;
    // SDK returns entity fields nested under .data
    const t = tmpl.data || tmpl;
    const billingPeriod = t.default_billing_period || t.default_billing_cycle;
    setForm(f => ({
      ...f,
      title: t.name || f.title,
      template_id: templateId,
      ...(billingPeriod ? { billing_period: billingPeriod } : {}),
      ...(t.terms && !t.content ? { notes: t.terms } : {}),
      line_items: Array.isArray(t.line_items) && t.line_items.length ? [...t.line_items] : f.line_items,
      discount_type: t.discount_type || "none",
      discount_value: t.discount_value ?? 0,
    }));
    setPickerKey(k => k + 1);
    if (t.content) {
      if (form.content && !confirm("Replace the agreement text with this template's?")) return;
      if (form.client_id) fill(templateId, { ...form, template_id: templateId });
      else { setForm(f => ({ ...f, content: t.content })); setEditorKey(k => k + 1); setFillMsg("Choose the client, then press Generate agreement to put their details in."); }
    }
  };

  const billingPeriodToFrequency = (period) => {
    if (period === "Annually") return { frequency: "Annually", interval: 1 };
    if (period === "Quarterly") return { frequency: "Monthly", interval: 3 };
    return { frequency: "Monthly", interval: 1 };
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
    setSaving(false);

    // If recurring_billing just got enabled and no schedule exists yet, open the recurring modal
    const wasAlreadyRecurring = contract?.recurring_billing && contract?.recurring_schedule_id;
    if (form.recurring_billing && !wasAlreadyRecurring) {
      setSavedContract(saved);
      setShowRecurringModal(true);
    } else {
      onSave();
    }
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
                {templates.map(t => <option key={t.id} value={t.id}>{t.data?.name || t.name}</option>)}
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
              {["Draft", "Awaiting Signature", "Changes Requested", "Active", "Expired", "Cancelled", "Pending Renewal"].map(s => <option key={s}>{s}</option>)}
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
          <div className="md:col-span-2 flex flex-wrap gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.auto_renew || false} onChange={e => set("auto_renew", e.target.checked)} className="rounded" />
              <span className="text-sm text-slate-700">Auto Renew</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.recurring_billing || false} onChange={e => set("recurring_billing", e.target.checked)} className="rounded" />
              <span className="text-sm text-slate-700">Auto-generate recurring invoices</span>
            </label>
          </div>
          {form.recurring_billing && (
            <div className="md:col-span-2 bg-blue-50 border border-blue-200 rounded-lg p-3">
              <p className="text-xs text-slate-600">
                {form.recurring_schedule_id
                  ? <>✓ Linked to a recurring schedule. Invoices auto-generate on the <span className="font-semibold text-slate-900">{form.billing_period}</span> billing cycle.</>
                  : <>After saving, you'll be prompted to set up a recurring invoice schedule pre-filled with this contract's value (<span className="font-semibold text-slate-900">£{(form.value || 0).toFixed(2)}</span>) and billing cycle (<span className="font-semibold text-slate-900">{form.billing_period}</span>).</>
                }
              </p>
            </div>
          )}
          <div className="md:col-span-2">
            <label className="text-xs text-slate-500 mb-1 block">Linked Products</label>
            <ContractProductPicker
              key={pickerKey}
              client={selectedClient}
              lineItems={form.line_items || []}
              discountType={form.discount_type || "none"}
              discountValue={form.discount_value || 0}
              onChange={({ lineItems, discountType, discountValue, totals }) => {
                const key = (ls) => (ls || []).map(l => `${l.product_id || l.description}:${l.qty}:${l.price}`).join("|");
                if (key(lineItems) !== key(form.line_items)) setProductsChanged(true);
                setForm(f => ({
                  ...f,
                  line_items: lineItems,
                  discount_type: discountType,
                  discount_value: discountValue,
                  value: totals.subtotal_after_discount,
                }));
              }}
            />
          </div>
          <div className="md:col-span-2">
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-xs text-slate-500 block">Agreement (what the client reads and signs)</label>
              {!signed && (
                <div className="flex gap-1.5">
                  <Button type="button" size="sm" variant="outline" className="h-7 text-xs gap-1" disabled={!!filling} onClick={() => fill()}>
                    {filling === "fill" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />} Generate agreement
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-7 text-xs gap-1 border-violet-300 text-violet-700" disabled={!!filling} onClick={() => setShowAi(v => !v)}>
                    {filling === "ai" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />} Write with AI
                  </Button>
                </div>
              )}
            </div>
            {!String(form.content || "").replace(/<[^>]+>/g, "").trim() && !signed && <p className="text-xs text-slate-500 mb-1">Pick the client and the products (above), then Generate agreement: security, remote access, monitoring, reports, reviews and the SLA come from each product's service plan.</p>}
            {productsChanged && form.content && !signed && <p className="text-xs text-amber-700 mb-1">The products have changed since the agreement was generated. Generate it again to update the services and fees.</p>}
            {showAi && !signed && (
              <div className="mb-2 rounded-md border border-violet-200 bg-violet-50/60 p-2 space-y-1.5">
                <p className="text-xs text-slate-600">The AI writes the whole agreement from the client, every product and its cost, and each plan's monitoring, security, remote access, reports, reviews and SLA. Anything you'd like it to include or change?</p>
                <textarea value={aiNote} onChange={e => setAiNote(e.target.value)} rows={2} placeholder="Optional, e.g. 'mention the on-site visit is included', 'keep it short'" className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-xs px-2 py-1.5" />
                <Button type="button" size="sm" className="h-7 text-xs gap-1 bg-violet-600 hover:bg-violet-700" disabled={!!filling} onClick={() => { setShowAi(false); fill(undefined, undefined, true); }}>
                  <Sparkles className="h-3 w-3" /> Write the agreement
                </Button>
              </div>
            )}
            {fillMsg && <p className="text-xs text-slate-500 mb-1">{fillMsg}</p>}
            {signed ? (
              <div className="rounded-md border border-emerald-300 bg-emerald-50/40">
                <p className="text-xs text-emerald-800 px-3 py-2 border-b border-emerald-200 flex items-center gap-1.5"><Lock className="h-3 w-3" />
                  Signed by {form.signature.name} on {new Date(form.signature.signed_at).toLocaleString("en-GB")}. It can't be changed.
                  {contract?.id && <button type="button" className="ml-auto underline" onClick={unlock}>Unlock to change</button>}</p>
                <div className="prose prose-sm max-w-none px-3 py-2 max-h-80 overflow-y-auto text-slate-900" dangerouslySetInnerHTML={{ __html: form.content || "" }} />
              </div>
            ) : (
              <div className="rounded-md border border-slate-300 bg-white max-h-[28rem] overflow-y-auto">
                <RichTextEditor key={editorKey} value={form.content || ""} onChange={v => set("content", v)} placeholder="Choose a template above, or write the agreement here" />
              </div>
            )}
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-500 mb-1 block">Notes</label>
            <textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={3} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2 resize-none" />
          </div>
        </div>

      </div>
  );

  if (showRecurringModal && savedContract) {
    const { frequency, interval } = billingPeriodToFrequency(savedContract.billing_period);
    const prePopulated = {
      name: `${savedContract.title} - Recurring Invoice`,
      client_id: savedContract.client_id,
      reference_entity_type: "Invoice",
      reference_entity_id: "",
      contract_id: savedContract.id,
      line_items: savedContract.line_items?.length
        ? savedContract.line_items
        : [{ description: savedContract.title, qty: 1, price: savedContract.value || 0, vat_rate: vatFor().rate }],
      discount_type: savedContract.discount_type || "none",
      discount_value: savedContract.discount_value || 0,
      frequency,
      interval,
      start_date: savedContract.start_date || new Date().toISOString().split("T")[0],
      end_date: savedContract.end_date || "",
      is_active: true,
    };
    return (
      <RecurringScheduleFormModal
        schedule={prePopulated}
        onClose={() => { setShowRecurringModal(false); onSave(); }}
        onSave={async (createdSchedule) => {
          // Link the recurring schedule back to the contract
          if (createdSchedule?.id) {
            await base44.entities.Contract.update(savedContract.id, {
              recurring_schedule_id: createdSchedule.id,
            });
          }
          setShowRecurringModal(false);
          onSave();
        }}
      />
    );
  }

  if (embedded) return content;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      {content}
    </div>
  );
}
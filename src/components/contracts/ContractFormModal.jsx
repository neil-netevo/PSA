import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ContractFormModal({ contract, clients, templates, onClose, onSave }) {
  const [form, setForm] = useState(contract || {
    contract_number: `CON${Date.now().toString().slice(-6)}`,
    client_id: "", title: "", status: "Draft", billing_cycle: "Monthly",
    value: 0, start_date: "", end_date: "", auto_renew: false, notes: ""
  });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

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
    const t = templates.find(t => t.id === templateId);
    if (!t) return;
    set("title", t.name);
    set("template_id", t.id);
    if (t.default_billing_cycle) set("billing_cycle", t.default_billing_cycle);
    if (t.content) set("content", t.content);
  };

  const save = async () => {
    setSaving(true);
    if (contract?.id) await base44.entities.Contract.update(contract.id, form);
    else await base44.entities.Contract.create(form);
    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-4 border-b border-slate-800">
          <h2 className="text-lg font-semibold text-white">{contract ? "Edit Contract" : "New Contract"}</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {templates.length > 0 && (
            <div className="md:col-span-2">
              <label className="text-xs text-slate-400 mb-1 block">Start from Template</label>
              <select onChange={e => applyTemplate(e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                <option value="">-- No template --</option>
                {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Contract #</label>
            <Input value={form.contract_number} onChange={e => set("contract_number", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Client</label>
            <select value={form.client_id} onChange={e => set("client_id", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
              <option value="">-- Select --</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-400 mb-1 block">Title</label>
            <Input value={form.title} onChange={e => set("title", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Status</label>
            <select value={form.status} onChange={e => set("status", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
              {["Draft", "Active", "Expired", "Cancelled", "Pending Renewal"].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Billing Cycle</label>
            <select value={form.billing_cycle} onChange={e => set("billing_cycle", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
              {["Monthly", "Quarterly", "Annually", "One-off"].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Value (£)</label>
            <Input type="number" value={form.value || 0} onChange={e => set("value", parseFloat(e.target.value))} className="bg-slate-800 border-slate-700 text-white text-sm" />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Out of Hours Contact</label>
            <Input value={form.out_of_hours_contact || ""} onChange={e => set("out_of_hours_contact", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Contract Period (months)</label>
            <select value={form.contract_period || ""} onChange={e => handlePeriodOrStart("contract_period", e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
              <option value="">-- Select --</option>
              {[1, 3, 6, 12, 24, 36, 48, 60].map(m => <option key={m} value={m}>{m} month{m > 1 ? "s" : ""}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Start Date</label>
            <Input type="date" value={form.start_date || ""} onChange={e => handlePeriodOrStart("start_date", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">End Date <span className="text-slate-500">(auto-calculated)</span></label>
            <Input type="date" value={form.end_date || ""} onChange={e => set("end_date", e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
          </div>
          {[["signed_date", "Signed Date"], ["next_invoice_date", "Next Invoice Date"]].map(([k, l]) => (
            <div key={k}>
              <label className="text-xs text-slate-400 mb-1 block">{l}</label>
              <Input type="date" value={form[k] || ""} onChange={e => set(k, e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
            </div>
          ))}
          <div className="md:col-span-2 flex items-center gap-2">
            <input type="checkbox" checked={form.auto_renew || false} onChange={e => set("auto_renew", e.target.checked)} className="rounded" />
            <label className="text-sm text-slate-300">Auto Renew</label>
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-400 mb-1 block">Contract Content</label>
            <p className="text-xs text-slate-500 mb-1">Placeholders: {"{{client_name}}"}, {"{{start_date}}"}, {"{{end_date}}"}, {"{{value}}"}</p>
            <textarea value={form.content || ""} onChange={e => set("content", e.target.value)} rows={8} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2 resize-y font-mono" />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-400 mb-1 block">Notes</label>
            <textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={3} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2 resize-none" />
          </div>
        </div>
        <div className="flex justify-end gap-2 p-4 border-t border-slate-800">
          <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
          <Button onClick={save} disabled={saving || !form.title} className="bg-blue-600 hover:bg-blue-700">
            {saving ? "Saving..." : "Save Contract"}
          </Button>
        </div>
      </div>
    </div>
  );
}
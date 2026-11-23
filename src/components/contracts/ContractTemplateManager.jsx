import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Edit2, X, Save, FileText, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ContractProductPicker from "@/components/contracts/ContractProductPicker";
import RichTextEditor from "@/components/tickets/RichTextEditor";
import { Loader2, ShieldCheck } from "lucide-react";

const PLACEHOLDERS = ["client_name", "client_address", "contract_number", "start_date", "end_date", "term", "plan_name", "coverage", "price_text", "billing_text", "value", "renewal_notice_days", "services", "service_levels", "support_hours", "our_company", "our_legal_name", "our_address", "our_email", "our_phone", "today"];

export default function ContractTemplateManager({ templates, setTemplates }) {
  const [editingId, setEditingId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({});

  const blank = () => ({
    name: "", description: "", content: "", default_billing_period: "Monthly"
  });

  const startCreate = () => { setForm(blank()); setCreating(true); setEditingId(null); };
  const startEdit = (t) => { setForm({ ...t }); setEditingId(t.id); setCreating(false); };
  const cancel = () => { setCreating(false); setEditingId(null); };

  const save = async () => {
    if (!form.name?.trim()) return;
    if (editingId) {
      const updated = await base44.entities.ContractTemplate.update(editingId, form);
      setTemplates(prev => prev.map(t => t.id === editingId ? { ...t, ...form } : t));
    } else {
      const created = await base44.entities.ContractTemplate.create(form);
      setTemplates(prev => [...prev, created]);
    }
    cancel();
  };

  const del = async (id) => {
    if (!confirm("Delete this template?")) return;
    await base44.entities.ContractTemplate.delete(id);
    setTemplates(prev => prev.filter(t => t.id !== id));
  };

  const duplicate = async (t) => {
    const created = await base44.entities.ContractTemplate.create({ ...t, name: `${t.name} (Copy)`, id: undefined });
    setTemplates(prev => [...prev, created]);
  };

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const [seeding, setSeeding] = useState(false);
  const seed = async () => {
    setSeeding(true);
    try {
      const r = await base44.functions.invoke("contracts", { action: "seed_standard" });
      if (r.data?.error) throw new Error(r.data.error);
      const t = r.data.template;
      setTemplates(prev => prev.some(x => x.id === t.id) ? prev.map(x => x.id === t.id ? t : x) : [...prev, t]);
      if (r.data.existed) alert("The standard agreement is already in your templates.");
    } catch (e) { alert(e?.response?.data?.error || e.message); }
    setSeeding(false);
  };

  const isEditing = creating || editingId !== null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Contract Templates</h2>
          <p className="text-sm text-slate-500">Create reusable templates to quickly generate client contracts.</p>
        </div>
        {!isEditing && (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={seed} disabled={seeding} title="Management, monitoring and security, with the plan's SLA">
              {seeding ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <ShieldCheck className="h-4 w-4 mr-1" />} Add standard Managed Services Agreement
            </Button>
            <Button size="sm" onClick={startCreate} className="bg-blue-600 hover:bg-blue-700">
              <Plus className="h-4 w-4 mr-1" /> New Template
            </Button>
          </div>
        )}
      </div>

      {isEditing && (
        <div className="bg-white border border-blue-300 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">{editingId ? "Edit Template" : "New Template"}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="text-xs text-slate-500 mb-1 block">Template Name *</label>
              <Input value={form.name || ""} onChange={e => set("name", e.target.value)} placeholder="e.g. Managed Services — Standard" className="bg-white border-slate-300 text-slate-900 text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Description</label>
              <Input value={form.description || ""} onChange={e => set("description", e.target.value)} placeholder="Brief description..." className="bg-white border-slate-300 text-slate-900 text-sm" />
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Default Billing Cycle</label>
              <select value={form.default_billing_period || form.default_billing_cycle || "Monthly"} onChange={e => set("default_billing_period", e.target.value)} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2">
                {["Monthly", "Quarterly", "Annually", "One-off"].map(v => <option key={v}>{v}</option>)}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="text-xs text-slate-500 mb-1 block">Linked Products</label>
              <ContractProductPicker
                lineItems={form.line_items || []}
                discountType={form.discount_type || "none"}
                discountValue={form.discount_value || 0}
                onChange={({ lineItems, discountType, discountValue }) =>
                  setForm(f => ({ ...f, line_items: lineItems, discount_type: discountType, discount_value: discountValue }))
                }
              />
            </div>
            <div className="md:col-span-2">
              <label className="text-xs text-slate-500 mb-1 block">Agreement text</label>
              <p className="text-xs text-slate-400 mb-2">Placeholders are filled in when a contract is made for a client: {PLACEHOLDERS.map(p => `{{${p}}}`).join(", ")}. {"{{services}}"} and {"{{service_levels}}"} become the plan's services and the SLA, so put each on a line of its own.</p>
              <div className="rounded-md border border-slate-300 bg-white max-h-[32rem] overflow-y-auto">
                <RichTextEditor key={editingId || "new"} value={form.content || ""} onChange={v => set("content", v)} placeholder="Write the agreement here" />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={cancel} className="border-slate-300 text-slate-600">
              <X className="h-4 w-4 mr-1" /> Cancel
            </Button>
            <Button size="sm" onClick={save} disabled={!form.name?.trim()} className="bg-blue-600 hover:bg-blue-700">
              <Save className="h-4 w-4 mr-1" /> Save Template
            </Button>
          </div>
        </div>
      )}

      {templates.length === 0 && !isEditing ? (
        <div className="text-center py-16 bg-slate-50 border border-slate-200 rounded-xl">
          <FileText className="h-12 w-12 mx-auto mb-3 text-slate-300" />
          <p className="text-slate-600 font-medium">No templates yet</p>
          <p className="text-slate-500 text-sm mt-1">Create templates to quickly generate client contracts.</p>
          <Button size="sm" onClick={startCreate} className="mt-4 bg-blue-600 hover:bg-blue-700">
            <Plus className="h-4 w-4 mr-1" /> Create First Template
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {templates.map(raw => { const t = raw.data || raw; return (
            <div key={raw.id} className={`bg-white border rounded-xl p-4 transition-colors ${editingId === raw.id ? "border-blue-300 bg-blue-50/30" : "border-slate-200 hover:border-slate-300"}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <FileText className="h-4 w-4 text-blue-500 flex-shrink-0" />
                      <p className="font-medium text-slate-900">{t.name}</p>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-500 text-xs">{t.default_billing_period || t.default_billing_cycle || "Monthly"}</span>
                    </div>
                    {t.description && <p className="text-sm text-slate-500 ml-6">{t.description}</p>}
                    {t.linked_product_ids?.length > 0 && (
                      <p className="text-xs text-slate-400 ml-6 mt-1">{t.linked_product_ids.length} linked product{t.linked_product_ids.length > 1 ? "s" : ""}</p>
                    )}
                    {t.content && (
                      <p className="text-xs text-slate-400 ml-6 mt-1 truncate">{t.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 120)}…</p>
                    )}
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-blue-500" onClick={() => duplicate(t)} title="Duplicate"><Copy className="h-3.5 w-3.5" /></Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-slate-700" onClick={() => startEdit({ id: raw.id, ...t })}><Edit2 className="h-3.5 w-3.5" /></Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-red-500" onClick={() => del(raw.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                </div>
              </div>
          ); })}
        </div>
      )}
    </div>
  );
}
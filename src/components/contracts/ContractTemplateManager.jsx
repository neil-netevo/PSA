import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Edit2, X, Save, FileText, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ContractProductPicker from "@/components/contracts/ContractProductPicker";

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

  const isEditing = creating || editingId !== null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Contract Templates</h2>
          <p className="text-sm text-slate-500">Create reusable templates to quickly generate client contracts.</p>
        </div>
        {!isEditing && (
          <Button size="sm" onClick={startCreate} className="bg-blue-600 hover:bg-blue-700">
            <Plus className="h-4 w-4 mr-1" /> New Template
          </Button>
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
              <label className="text-xs text-slate-500 mb-1 block">Contract Content</label>
              <p className="text-xs text-slate-400 mb-2">Use placeholders like {"{{client_name}}"}, {"{{start_date}}"}, {"{{end_date}}"}, {"{{value}}"} — these will be filled in when creating a contract.</p>
              <textarea
                value={form.content || ""}
                onChange={e => set("content", e.target.value)}
                rows={14}
                placeholder={"SERVICE AGREEMENT\n\nThis agreement is entered into between ClickIT Services and {{client_name}}.\n\nSERVICES PROVIDED:\n...\n\nTERM:\nThis agreement commences on {{start_date}} and continues until {{end_date}}.\n\nFEES:\nThe monthly fee for the services described herein is £{{value}}.\n\nTERMS AND CONDITIONS:\n..."}
                className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2 resize-none font-mono"
              />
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
                      <p className="text-xs text-slate-400 ml-6 mt-1 truncate font-mono">{t.content.slice(0, 100)}...</p>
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
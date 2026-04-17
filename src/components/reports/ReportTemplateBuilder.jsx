import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Plus, Trash2, Eye, EyeOff, GripVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ENTITY_FIELDS = {
  Invoice: ["invoice_number", "client_id", "status", "invoice_date", "due_date", "subtotal", "vat_amount", "total", "amount_paid", "payment_terms"],
  Contract: ["contract_number", "client_id", "title", "status", "start_date", "end_date", "value", "billing_cycle", "auto_renew"],
  Ticket: ["ticket_number", "title", "ticket_type", "status", "priority", "client_id", "assigned_to", "due_date", "time_spent_minutes"],
  Asset: ["asset_tag", "name", "asset_type", "client_id", "status", "serial_number", "manufacturer", "model", "purchase_date"],
  RMMNode: ["node_id", "name", "client_id", "status", "last_seen", "cpu_usage", "ram_usage", "disk_usage", "alerts_count"],
  Client: ["client_ref", "company_name", "first_name", "last_name", "email", "phone", "status", "client_type"],
  Product: ["product_id", "name", "sku", "category_id", "cost_price", "sell_price", "stock_quantity", "is_active"]
};

export default function ReportTemplateBuilder({ template: initialTemplate, onClose, onSave }) {
  const [template, setTemplate] = useState(initialTemplate || {
    name: "",
    description: "",
    type: "Custom",
    data_source: "",
    columns: [],
    filters: [],
    groupBy: "",
    header: { title: "", subtitle: "", logo_url: "", company_info: "" },
    footer: { payment_details: "", disclaimer: "", footer_text: "" },
    is_standard: false
  });
  const [availableEntities] = useState(["Invoice", "Contract", "Ticket", "Asset", "RMMNode", "Client", "Product"]);
  const [saving, setSaving] = useState(false);

  const handleAddColumn = () => {
    setTemplate(t => ({ ...t, columns: [...(t.columns || []), { field: "", label: "", width: 100, visible: true }] }));
  };

  const updateColumn = (idx, field, value) => {
    setTemplate(t => ({
      ...t,
      columns: t.columns.map((col, i) => i === idx ? { ...col, [field]: value } : col)
    }));
  };

  const removeColumn = (idx) => {
    setTemplate(t => ({ ...t, columns: t.columns.filter((_, i) => i !== idx) }));
  };

  const toggleColumnVisibility = (idx) => {
    updateColumn(idx, "visible", !template.columns[idx].visible);
  };

  const addFieldColumn = (field) => {
    const label = field.replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase());
    setTemplate(t => ({ ...t, columns: [...(t.columns || []), { field, label, width: 100, visible: true }] }));
  };

  const getAvailableFields = () => {
    return template.data_source && ENTITY_FIELDS[template.data_source] ? ENTITY_FIELDS[template.data_source] : [];
  };

  const save = async () => {
    setSaving(true);
    if (initialTemplate?.id) {
      await base44.entities.ReportTemplate.update(initialTemplate.id, template);
    } else {
      await base44.entities.ReportTemplate.create(template);
    }
    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 overflow-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col my-8">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-200 flex-shrink-0">
          <h2 className="text-lg font-semibold text-slate-900">{initialTemplate ? "Edit Template" : "New Report Template"}</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        {/* Content */}
         <div className="flex-1 overflow-y-auto flex gap-4 p-4">
         {/* Main Form */}
         <div className="flex-1 space-y-6">
          {/* Basic Info */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-700">Basic Information</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-500 mb-1 block">Template Name</label>
                <Input value={template.name} onChange={e => setTemplate(t => ({ ...t, name: e.target.value }))} placeholder="e.g. Monthly Invoices" />
              </div>
              <div>
                <label className="text-xs text-slate-500 mb-1 block">Report Type</label>
                <select value={template.type} onChange={e => setTemplate(t => ({ ...t, type: e.target.value }))}
                  className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2">
                  {["Invoices", "Contracts", "Tickets", "Assets", "RMM", "Clients", "Custom"].map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Data Source</label>
              <select value={template.data_source} onChange={e => setTemplate(t => ({ ...t, data_source: e.target.value }))}
                className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2">
                <option value="">Select entity...</option>
                {availableEntities.map(e => <option key={e} value={e}>{e}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Description</label>
              <textarea value={template.description} onChange={e => setTemplate(t => ({ ...t, description: e.target.value }))}
                placeholder="Optional description" rows={2} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2 resize-none" />
            </div>
          </div>

          {/* Columns */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-700">Report Columns</h3>
              <Button variant="outline" size="sm" onClick={handleAddColumn} className="h-7 text-xs"><Plus className="h-3 w-3 mr-1" /> Add Column</Button>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {(template.columns || []).map((col, idx) => (
                <div key={idx} className="flex gap-2 items-end p-2 bg-slate-50 border border-slate-200 rounded-lg">
                  <GripVertical className="h-4 w-4 text-slate-400 flex-shrink-0" />
                  <Input value={col.field} onChange={e => updateColumn(idx, "field", e.target.value)} placeholder="Field name" className="flex-1 h-8 text-xs" />
                  <Input value={col.label} onChange={e => updateColumn(idx, "label", e.target.value)} placeholder="Display label" className="flex-1 h-8 text-xs" />
                  <Input type="number" value={col.width} onChange={e => updateColumn(idx, "width", parseInt(e.target.value))} placeholder="Width" className="w-16 h-8 text-xs" />
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => toggleColumnVisibility(idx)}>
                    {col.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500" onClick={() => removeColumn(idx)}><Trash2 className="h-3 w-3" /></Button>
                </div>
              ))}
            </div>
          </div>

          {/* Header Configuration */}
          <div className="space-y-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
            <h3 className="text-sm font-semibold text-slate-700">Report Header</h3>
            <Input value={template.header.title} onChange={e => setTemplate(t => ({ ...t, header: { ...t.header, title: e.target.value } }))} placeholder="Report Title" className="h-8 text-xs" />
            <Input value={template.header.subtitle} onChange={e => setTemplate(t => ({ ...t, header: { ...t.header, subtitle: e.target.value } }))} placeholder="Subtitle (optional)" className="h-8 text-xs" />
            <Input value={template.header.logo_url} onChange={e => setTemplate(t => ({ ...t, header: { ...t.header, logo_url: e.target.value } }))} placeholder="Logo URL (optional)" className="h-8 text-xs" />
            <textarea value={template.header.company_info} onChange={e => setTemplate(t => ({ ...t, header: { ...t.header, company_info: e.target.value } }))}
              placeholder="Company info text" rows={2} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-xs px-3 py-2 resize-none" />
          </div>

          {/* Footer Configuration */}
          <div className="space-y-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
            <h3 className="text-sm font-semibold text-slate-700">Report Footer</h3>
            <textarea value={template.footer.payment_details} onChange={e => setTemplate(t => ({ ...t, footer: { ...t.footer, payment_details: e.target.value } }))}
              placeholder="Payment details (e.g. bank info, payment terms)" rows={2} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-xs px-3 py-2 resize-none" />
            <textarea value={template.footer.disclaimer} onChange={e => setTemplate(t => ({ ...t, footer: { ...t.footer, disclaimer: e.target.value } }))}
              placeholder="Legal disclaimer" rows={2} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-xs px-3 py-2 resize-none" />
            <textarea value={template.footer.footer_text} onChange={e => setTemplate(t => ({ ...t, footer: { ...t.footer, footer_text: e.target.value } }))}
              placeholder="General footer text" rows={1} className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-xs px-3 py-2 resize-none" />
          </div>
          </div>

          {/* Fields Sidebar */}
          <div className="w-56 border-l border-slate-200 pl-4 pr-2 overflow-y-auto">
          <div className="space-y-3 sticky top-0">
            <h3 className="text-sm font-semibold text-slate-700">Available Fields</h3>
            {!template.data_source ? (
              <p className="text-xs text-slate-500">Select a data source above</p>
            ) : (
              <div className="space-y-1 max-h-96 overflow-y-auto">
                {getAvailableFields().map(field => (
                  <div
                    key={field}
                    onDoubleClick={() => addFieldColumn(field)}
                    className="text-xs p-2 bg-slate-50 border border-slate-200 rounded cursor-pointer hover:bg-blue-50 hover:border-blue-300 transition-colors"
                    title="Double-click to add"
                  >
                    {field.replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase())}
                  </div>
                ))}
              </div>
            )}
          </div>
          </div>
          </div>

          {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 p-4 border-t border-slate-200 flex-shrink-0">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700">
            {saving ? "Saving..." : "Save Template"}
          </Button>
        </div>
      </div>
    </div>
  );
}
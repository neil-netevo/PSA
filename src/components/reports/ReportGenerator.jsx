import { useState, useEffect, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { Download, Eye, Settings, Copy, Trash2, Calendar } from "lucide-react";
import { Button } from "@/components/ui/button";
import ReportTemplateBuilder from "@/components/reports/ReportTemplateBuilder";
import { fetchAll } from "@/lib/fetchAll";
import { formatDate } from "@/lib/utils";

const DATE_FIELDS = {
  Invoice: ["invoice_date", "due_date", "created_date"],
  Contract: ["start_date", "end_date", "created_date"],
  Ticket: ["created_date", "due_date", "resolved_date"],
  Asset: ["purchase_date", "warranty_expiry", "created_date"],
  RMMNode: ["last_seen", "created_date"],
  Client: ["created_date"],
  Product: ["last_ordered_date", "created_date"],
};

export default function ReportGenerator() {
  const [templates, setTemplates] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [reportData, setReportData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [dateField, setDateField] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  useEffect(() => {
    loadTemplates();
  }, []);

  const loadTemplates = async () => {
    const tmpl = await base44.entities.ReportTemplate.list("-created_date");
    setTemplates(tmpl);
    setLoading(false);
  };

  const generateReport = async (template) => {
    setLoading(true);
    try {
      const entity = base44.entities[template.data_source];
      if (!entity) {
        alert("Invalid data source");
        setLoading(false);
        return;
      }
      let data = await fetchAll(template.data_source, "-updated_date");
      
      // Apply filters if any
      if (template.filters && template.filters.length > 0) {
        data = data.filter(item => {
          return template.filters.every(f => {
            const itemValue = item[f.field];
            if (f.operator === "equals") return itemValue === f.value;
            if (f.operator === "contains") return String(itemValue).includes(f.value);
            if (f.operator === "gt") return itemValue > f.value;
            return true;
          });
        });
      }

      setReportData(data);
      setSelectedTemplate(template);
    } catch (err) {
      console.error("Error generating report:", err);
      alert("Failed to generate report");
    }
    setLoading(false);
  };

  // Clear the date field when switching to a template whose entity doesn't have it
  useEffect(() => {
    if (selectedTemplate && dateField && !(DATE_FIELDS[selectedTemplate.data_source] || []).includes(dateField)) {
      setDateField("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTemplate]);

  // Derive the date-filtered dataset in memory — no refetch when the range changes
  const validDateField = dateField && selectedTemplate && (DATE_FIELDS[selectedTemplate.data_source] || []).includes(dateField);
  const filteredReportData = useMemo(() => {
    if (!validDateField || (!dateFrom && !dateTo)) return reportData;
    const fromD = dateFrom ? new Date(dateFrom + "T00:00:00") : null;
    const toD = dateTo ? new Date(dateTo + "T23:59:59") : null;
    return reportData.filter(item => {
      const val = item[dateField];
      if (!val) return false;
      const d = new Date(val);
      if (fromD && d < fromD) return false;
      if (toD && d > toD) return false;
      return true;
    });
  }, [reportData, validDateField, dateField, dateFrom, dateTo]);

  const exportToPDF = () => {
    if (!selectedTemplate || !filteredReportData.length) return;
    
    const w = window.open("", "_blank");
    w.document.write(`
      <html><head><title>${selectedTemplate.header.title}</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 20px; color: #333; }
        .header { margin-bottom: 30px; border-bottom: 2px solid #ddd; padding-bottom: 20px; }
        .header h1 { margin: 0; color: #1f2937; }
        .header .subtitle { color: #666; margin-top: 5px; }
        .company-info { font-size: 12px; color: #666; margin-top: 10px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 30px; }
        th { background: #f5f5f5; padding: 10px; text-align: left; font-weight: bold; border-bottom: 1px solid #ddd; }
        td { padding: 8px; border-bottom: 1px solid #eee; }
        .footer { margin-top: 30px; border-top: 2px solid #ddd; padding-top: 20px; font-size: 12px; }
        .payment-details { background: #f9f9f9; padding: 10px; border: 1px solid #ddd; margin-bottom: 10px; }
        .disclaimer { color: #666; font-size: 11px; margin-bottom: 10px; }
      </style>
      </head><body>
        <div class="header">
          ${selectedTemplate.header.logo_url ? `<img src="${selectedTemplate.header.logo_url}" style="max-width: 200px; margin-bottom: 10px;">` : ''}
          <h1>${selectedTemplate.header.title}</h1>
          ${selectedTemplate.header.subtitle ? `<div class="subtitle">${selectedTemplate.header.subtitle}</div>` : ''}
          ${dateField && (dateFrom || dateTo) ? `<div class="subtitle" style="margin-top:5px;">Date range: ${dateField.replace(/_/g, " ")} from ${dateFrom ? formatDate(dateFrom) : "start"} to ${dateTo ? formatDate(dateTo) : "now"}</div>` : ''}
          ${selectedTemplate.header.company_info ? `<div class="company-info">${selectedTemplate.header.company_info}</div>` : ''}
        </div>
        <table>
          <thead><tr>
            ${selectedTemplate.columns.filter(c => c.visible).map(col => `<th style="width: ${col.width}px">${col.label}</th>`).join('')}
          </tr></thead>
          <tbody>
            ${filteredReportData.map(row => `<tr>
              ${selectedTemplate.columns.filter(c => c.visible).map(col => `<td>${row[col.field] || '-'}</td>`).join('')}
            </tr>`).join('')}
          </tbody>
        </table>
        <div class="footer">
          ${selectedTemplate.footer.payment_details ? `<div class="payment-details"><strong>Payment Details:</strong><br>${selectedTemplate.footer.payment_details}</div>` : ''}
          ${selectedTemplate.footer.disclaimer ? `<div class="disclaimer"><strong>Disclaimer:</strong> ${selectedTemplate.footer.disclaimer}</div>` : ''}
          ${selectedTemplate.footer.footer_text ? `<p>${selectedTemplate.footer.footer_text}</p>` : ''}
          <p style="color: #999; margin-top: 15px;">Generated on ${new Date().toLocaleDateString("en-GB")}</p>
        </div>
      </body></html>
    `);
    w.document.close();
    w.print();
  };

  const deleteTemplate = async (id) => {
    if (!confirm("Delete this template?")) return;
    await base44.entities.ReportTemplate.delete(id);
    loadTemplates();
    if (selectedTemplate?.id === id) {
      setSelectedTemplate(null);
      setReportData([]);
    }
  };

  const cloneTemplate = async (template) => {
    const newTemplate = { ...template };
    delete newTemplate.id;
    newTemplate.name = `${template.name} (Copy)`;
    await base44.entities.ReportTemplate.create(newTemplate);
    loadTemplates();
  };

  if (loading && templates.length === 0) {
    return <div className="flex items-center justify-center h-full"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500" /></div>;
  }

  return (
    <div className="p-6 space-y-6 h-full overflow-auto">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground">Report Builder</h1>
        <Button onClick={() => { setEditingTemplate(null); setShowBuilder(true); }} className="bg-blue-600 hover:bg-blue-700">
          + New Template
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Templates List */}
        <div className="lg:col-span-1">
          <div className="bg-card border border-border rounded-xl p-4 space-y-2">
            <h2 className="text-sm font-semibold text-foreground mb-3">Templates</h2>
            {templates.length === 0 ? (
              <p className="text-xs text-muted-foreground">No templates yet. Create one to get started.</p>
            ) : (
              templates.map(t => (
                <button key={t.id}
                  onClick={() => generateReport(t)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${selectedTemplate?.id === t.id ? "bg-blue-50 border-blue-500" : "bg-muted border-border hover:border-blue-500"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{t.name}</p>
                      <p className="text-xs text-muted-foreground">{t.type}</p>
                    </div>
                    <div className="flex gap-1 flex-shrink-0">
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); setEditingTemplate(t); setShowBuilder(true); }}><Settings className="h-3 w-3" /></Button>
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); cloneTemplate(t); }}><Copy className="h-3 w-3" /></Button>
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-red-500" onClick={(e) => { e.stopPropagation(); deleteTemplate(t.id); }}><Trash2 className="h-3 w-3" /></Button>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Report Preview */}
        <div className="lg:col-span-2">
          {selectedTemplate ? (
            <div className="bg-card border border-border rounded-xl p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-foreground">{selectedTemplate.header.title}</h2>
                  <p className="text-xs text-muted-foreground">{filteredReportData.length} records{validDateField && (dateFrom || dateTo) ? " in range" : ""}</p>
                </div>
                <Button onClick={exportToPDF} className="gap-2"><Download className="h-4 w-4" /> Export PDF</Button>
              </div>

              {/* Custom date range filter */}
              <div className="flex items-center gap-2 flex-wrap bg-muted/50 border border-border rounded-lg p-3">
                <Calendar className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                <span className="text-xs font-medium text-foreground">Date Range:</span>
                <select value={dateField} onChange={e => setDateField(e.target.value)}
                  className="rounded-lg bg-background border border-border text-foreground text-xs px-2 py-1.5 h-8">
                  <option value="">No date filter</option>
                  {(DATE_FIELDS[selectedTemplate.data_source] || []).map(f => <option key={f} value={f}>{f.replace(/_/g, " ")}</option>)}
                </select>
                <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} disabled={!dateField} className="rounded-lg bg-background border border-border text-foreground text-xs px-2 py-1.5 h-8 disabled:opacity-50" />
                <span className="text-xs text-muted-foreground">to</span>
                <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} disabled={!dateField} className="rounded-lg bg-background border border-border text-foreground text-xs px-2 py-1.5 h-8 disabled:opacity-50" />
                {(dateFrom || dateTo) && (
                  <button onClick={() => { setDateFrom(""); setDateTo(""); }} className="text-xs text-muted-foreground hover:text-foreground underline ml-1">Clear</button>
                )}
                {validDateField && (dateFrom || dateTo) && (
                  <span className="text-xs text-muted-foreground ml-auto">{filteredReportData.length} records in range</span>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-muted border-b border-border">
                      {selectedTemplate.columns.filter(c => c.visible).map(col => (
                        <th key={col.field} className="px-3 py-2 text-left font-medium text-muted-foreground text-xs">{col.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReportData.slice(0, 20).map((row, idx) => (
                      <tr key={idx} className="border-b border-border hover:bg-muted/50">
                        {selectedTemplate.columns.filter(c => c.visible).map(col => (
                          <td key={col.field} className="px-3 py-2 text-foreground text-xs">{row[col.field] || '-'}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredReportData.length > 20 && <p className="text-xs text-muted-foreground text-center">Showing 20 of {filteredReportData.length} records (PDF export includes all)</p>}
            </div>
          ) : (
            <div className="bg-card border border-border rounded-xl p-12 flex flex-col items-center justify-center text-center text-muted-foreground">
              <Eye className="h-8 w-8 mb-2 opacity-50" />
              <p>Select a template to preview the report</p>
            </div>
          )}
        </div>
      </div>

      {showBuilder && (
        <ReportTemplateBuilder
          template={editingTemplate}
          onClose={() => { setShowBuilder(false); setEditingTemplate(null); }}
          onSave={() => { setShowBuilder(false); setEditingTemplate(null); loadTemplates(); }}
        />
      )}
    </div>
  );
}
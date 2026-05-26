import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X, Send, FileText, Plus, Edit, Trash2 } from "lucide-react";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";

export default function RMMTemplateManager() {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [contentType, setContentType] = useState("html");
  const [form, setForm] = useState({
    name: "",
    subject: "",
    body_html: "",
    body_text: "",
    instructions: "",
    attachment_file_url: ""
  });
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  const loadTemplates = async () => {
    const data = await base44.entities.RMMTemplate.list();
    setTemplates(data);
    setLoading(false);
  };

  useEffect(() => {
    loadTemplates();
  }, []);

  const handleSave = async () => {
    if (!form.name || !form.subject) {
      alert("Please fill in required fields");
      return;
    }
    const dataToSave = {
      ...form,
      content_type: contentType
    };
    if (editingTemplate) {
      await base44.entities.RMMTemplate.update(editingTemplate.id, dataToSave);
    } else {
      await base44.entities.RMMTemplate.create(dataToSave);
    }
    setShowForm(false);
    setEditingTemplate(null);
    setForm({ name: "", subject: "", body_html: "", body_text: "", instructions: "", attachment_file_url: "" });
    setContentType("html");
    setFile(null);
    loadTemplates();
  };

  const handleEdit = (template) => {
    setEditingTemplate(template);
    setContentType((template.content_type || "html"));
    setForm({
      name: template.name || "",
      subject: template.subject || "",
      body_html: template.body_html || "",
      body_text: template.body_text || "",
      instructions: template.instructions || "",
      attachment_file_url: template.attachment_file_url || ""
    });
    setShowForm(true);
  };

  const handleDelete = async (id) => {
    if (!confirm("Delete this template?")) return;
    await base44.entities.RMMTemplate.delete(id);
    loadTemplates();
  };

  const handleFileUpload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setForm(f => ({ ...f, attachment_file_url: file_url }));
      alert("File uploaded successfully");
    } catch (error) {
      alert("Upload failed: " + error.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-4">
        <div className="flex items-center justify-between p-6 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
              <FileText className="h-5 w-5 text-blue-500" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-slate-900">RMM Installation Templates</h2>
              <p className="text-sm text-slate-500">Manage email templates for NetLock RMM installation</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Configure email templates for NetLock RMM installation instructions</span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {!showForm ? (
            <>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-medium text-slate-900">Templates</h3>
                <Button onClick={() => { setEditingTemplate(null); setForm({ name: "", subject: "", body_html: "", instructions: "", attachment_file_url: "" }); setShowForm(true); }}>
                  <Plus className="h-4 w-4 mr-2" /> New Template
                </Button>
              </div>
              {loading ? (
                <div className="text-center py-12 text-slate-500">Loading...</div>
              ) : templates.length === 0 ? (
                <div className="text-center py-12 text-slate-500">
                  <FileText className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p>No templates yet. Create your first RMM installation template.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {templates.map(t => (
                    <div key={t.id} className="border border-slate-200 rounded-lg p-4 hover:bg-slate-50 transition-colors">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <h4 className="font-medium text-slate-900">{t.name}</h4>
                          <p className="text-sm text-slate-500 mt-1">{t.subject}</p>
                          {t.attachment_file_url && (
                            <div className="flex items-center gap-2 mt-2 text-xs text-blue-600">
                              <FileText className="h-3 w-3" />
                              <span>Has attachment</span>
                            </div>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <Button variant="outline" size="sm" onClick={() => handleEdit(t)}>
                            <Edit className="h-3 w-3" />
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => handleDelete(t.id)}>
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <h3 className="text-lg font-medium text-slate-900 mb-4">
                {editingTemplate ? "Edit Template" : "New Template"}
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium text-slate-700 mb-1 block">Template Name</label>
                  <Input
                    value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    placeholder="e.g., NetLock RMM Installation Guide"
                    className="bg-white"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-slate-700 mb-1 block">Email Subject</label>
                  <Input
                    value={form.subject}
                    onChange={e => setForm(f => ({ ...f, subject: e.target.value }))}
                    placeholder="e.g., Important: Security Software Installation Required"
                    className="bg-white"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-slate-700 mb-1 block">Content Type</label>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="contentType"
                        checked={contentType === "html"}
                        onChange={() => setContentType("html")}
                      />
                      HTML
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="contentType"
                        checked={contentType === "text"}
                        onChange={() => setContentType("text")}
                      />
                      Plain Text
                    </label>
                  </div>
                </div>
                {contentType === "html" ? (
                  <div>
                    <label className="text-sm font-medium text-slate-700 mb-1 block">Email Body (HTML)</label>
                    <textarea
                      value={form.body_html}
                      onChange={e => setForm(f => ({ ...f, body_html: e.target.value }))}
                      placeholder="<p>Dear Client,</p><p>We require you to install our security monitoring software...</p>"
                      rows={6}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="text-sm font-medium text-slate-700 mb-1 block">Email Body (Plain Text)</label>
                    <textarea
                      value={form.body_text}
                      onChange={e => setForm(f => ({ ...f, body_text: e.target.value }))}
                      placeholder="Dear Client,\n\nWe require you to install our security monitoring software..."
                      rows={6}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                )}
                <div>
                  <label className="text-sm font-medium text-slate-700 mb-1 block">Installation Instructions</label>
                  <textarea
                    value={form.instructions}
                    onChange={e => setForm(f => ({ ...f, instructions: e.target.value }))}
                    placeholder="Step-by-step installation instructions..."
                    rows={8}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-slate-700 mb-1 block">Attachment File</label>
                  <div className="flex items-center gap-2">
                    <Input
                      type="file"
                      onChange={e => setFile(e.target.files[0])}
                      className="bg-white"
                    />
                    <Button onClick={handleFileUpload} disabled={!file || uploading}>
                      {uploading ? "Uploading..." : "Upload"}
                    </Button>
                  </div>
                  {form.attachment_file_url && (
                    <p className="text-xs text-green-600 mt-2">✓ File uploaded: {form.attachment_file_url.split('/').pop()}</p>
                  )}
                </div>
              </div>
              <div className="flex gap-2 justify-end mt-6">
                <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
                <Button onClick={handleSave}>Save Template</Button>
              </div>
            </div>
          )}
        </div>
    </div>
  );
}
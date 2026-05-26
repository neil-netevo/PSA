import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X, Send, FileText, Mail } from "lucide-react";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";

export default function SendRMMInstructionsModal({ onClose, preselectedClient }) {
  const [templates, setTemplates] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [selectedClient, setSelectedClient] = useState(preselectedClient || null);
  const [sending, setSending] = useState(false);
  const [customMessage, setCustomMessage] = useState("");

  useEffect(() => {
    base44.entities.RMMTemplate.filter({ is_active: true }).then(setTemplates);
  }, []);

  const handleSend = async () => {
    if (!selectedClient) {
      alert("Please select a client");
      return;
    }
    if (!selectedTemplate) {
      alert("Please select a template");
      return;
    }

    setSending(true);
    try {
      await base44.functions.invoke('sendRMMInstructions', {
        client_id: selectedClient.id,
        template_id: selectedTemplate.id,
        custom_message: customMessage
      });
      alert("Instructions sent successfully!");
      onClose();
    } catch (error) {
      alert("Failed to send: " + error.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full">
        <div className="flex items-center justify-between p-6 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-green-500/10 flex items-center justify-center">
              <Mail className="h-5 w-5 text-green-500" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-slate-900">Send RMM Installation Instructions</h2>
              <p className="text-sm text-slate-500">Email installation guide to client</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <label className="text-sm font-medium text-slate-700 mb-1 block">Select Client</label>
            <ClientSearchPicker
              selectedClient={selectedClient}
              onSelect={setSelectedClient}
            />
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700 mb-1 block">Select Template</label>
            <select
              value={selectedTemplate?.id || ""}
              onChange={e => {
                const t = templates.find(tmpl => tmpl.id === e.target.value);
                setSelectedTemplate(t || null);
              }}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">— Choose a template —</option>
              {templates.map(t => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>

          {selectedTemplate && (
            <div className="bg-slate-50 rounded-lg p-4 space-y-3">
              <div>
                <h4 className="text-sm font-medium text-slate-900 mb-1">Subject:</h4>
                <p className="text-sm text-slate-600">{selectedTemplate.subject}</p>
              </div>
              {selectedTemplate.instructions && (
                <div>
                  <h4 className="text-sm font-medium text-slate-900 mb-1">Instructions:</h4>
                  <pre className="text-xs text-slate-600 whitespace-pre-wrap bg-white p-3 rounded border border-slate-200">
                    {selectedTemplate.instructions}
                  </pre>
                </div>
              )}
              {selectedTemplate.attachment_file_url && (
                <div className="flex items-center gap-2 text-sm text-blue-600">
                  <FileText className="h-4 w-4" />
                  <span>Attachment: {selectedTemplate.attachment_file_url.split('/').pop()}</span>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="text-sm font-medium text-slate-700 mb-1 block">Custom Message (Optional)</label>
            <textarea
              value={customMessage}
              onChange={e => setCustomMessage(e.target.value)}
              placeholder="Add a personal note..."
              rows={3}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex gap-2 justify-end pt-4">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={handleSend} disabled={!selectedClient || !selectedTemplate || sending}>
              {sending ? "Sending..." : "Send Instructions"}
              <Send className="h-4 w-4 ml-2" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
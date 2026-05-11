import { useState, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { X, Send, CheckCircle, AlertCircle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function getClientDisplayName(c) {
  return c.company_name || `${c.first_name || ""} ${c.last_name || ""}`.trim() || c.email;
}

export default function SendCampaignModal({ templates, clients, preSelectedTemplate, onClose, onSent }) {
  const [templateId, setTemplateId] = useState(preSelectedTemplate?.id || "");
  const [selectedClientIds, setSelectedClientIds] = useState([]);
  const [clientSearch, setClientSearch] = useState("");
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState(null);

  const activeTemplates = templates.filter(t => t.is_active);
  const selectedTemplate = templates.find(t => t.id === templateId);

  const filteredClients = useMemo(() => {
    const q = clientSearch.toLowerCase();
    return clients.filter(c =>
      !q || getClientDisplayName(c).toLowerCase().includes(q) || c.email?.toLowerCase().includes(q)
    ).filter(c => c.email); // only clients with email
  }, [clients, clientSearch]);

  const toggleClient = (id) => {
    setSelectedClientIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const selectAll = () => setSelectedClientIds(filteredClients.map(c => c.id));
  const clearAll = () => setSelectedClientIds([]);

  const handleSend = async () => {
    if (!templateId || selectedClientIds.length === 0) return;
    setSending(true);
    const res = await Promise.all(
      selectedClientIds.map(client_id =>
        base44.functions.invoke("sendCampaignEmail", { action: "send", template_id: templateId, client_id, trigger_type: "manual" })
          .then(r => ({ client_id, ...r.data }))
      )
    );
    setResults(res);
    setSending(false);
  };

  if (results) {
    const sentOk = results.filter(r => r.success);
    const failed = results.filter(r => !r.success);
    return (
      <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
        <div className="bg-card border border-border rounded-xl w-full max-w-md p-6 space-y-4">
          <h2 className="font-semibold text-lg text-foreground">Campaign Sent</h2>
          {sentOk.length > 0 && (
            <div className="flex items-center gap-2 text-emerald-600 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
              <CheckCircle className="h-4 w-4 flex-shrink-0" />
              <span className="text-sm font-medium">{sentOk.length} email{sentOk.length !== 1 ? "s" : ""} sent successfully</span>
            </div>
          )}
          {failed.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-1">
              <div className="flex items-center gap-2 text-red-600"><AlertCircle className="h-4 w-4" /><span className="text-sm font-medium">{failed.length} failed</span></div>
              {failed.map((f, i) => {
                const cl = clients.find(c => c.id === f.client_id);
                return <p key={i} className="text-xs text-red-500 pl-6">{getClientDisplayName(cl || {})} — {f.error}</p>;
              })}
            </div>
          )}
          <div className="flex gap-2 justify-end pt-1">
            <Button variant="outline" onClick={onClose}>Close</Button>
            <Button className="bg-blue-600 hover:bg-blue-700" onClick={onSent}>Done</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <h2 className="font-semibold text-foreground text-lg">Send Campaign</h2>
          <div className="flex gap-2 items-center">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button
              className="bg-blue-600 hover:bg-blue-700 gap-1.5"
              disabled={!templateId || selectedClientIds.length === 0 || sending}
              onClick={handleSend}
            >
              {sending ? (
                <><div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Sending…</>
              ) : (
                <><Send className="h-3.5 w-3.5" /> Send to {selectedClientIds.length || "…"}</>
              )}
            </Button>
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Template selector */}
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block font-medium">Select Template</label>
            <select value={templateId} onChange={e => setTemplateId(e.target.value)}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              <option value="">— Choose a template —</option>
              {activeTemplates.map(t => <option key={t.id} value={t.id}>{t.name} ({t.campaign_type})</option>)}
            </select>
            {selectedTemplate && (
              <p className="text-xs text-muted-foreground mt-1.5 truncate">Subject: {selectedTemplate.subject}</p>
            )}
          </div>

          {/* Client selector */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs text-muted-foreground font-medium">Select Recipients <span className="text-muted-foreground/60">(only clients with email)</span></label>
              <div className="flex gap-2">
                <button onClick={selectAll} className="text-xs text-blue-500 hover:underline">Select all ({filteredClients.length})</button>
                <span className="text-muted-foreground/40">·</span>
                <button onClick={clearAll} className="text-xs text-muted-foreground hover:underline">Clear</button>
              </div>
            </div>
            <div className="relative mb-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={clientSearch}
                onChange={e => setClientSearch(e.target.value)}
                placeholder="Search clients…"
                className="pl-8 h-8 text-sm"
              />
            </div>
            <div className="border border-border rounded-lg max-h-64 overflow-y-auto divide-y divide-border">
              {filteredClients.length === 0 ? (
                <p className="text-center py-6 text-xs text-muted-foreground">No clients with email addresses found</p>
              ) : (
                filteredClients.map(c => (
                  <label key={c.id} className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-muted/50 transition-colors">
                    <input type="checkbox" checked={selectedClientIds.includes(c.id)} onChange={() => toggleClient(c.id)} className="rounded flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm text-foreground font-medium truncate">{getClientDisplayName(c)}</p>
                      <p className="text-xs text-muted-foreground truncate">{c.email}</p>
                    </div>
                  </label>
                ))
              )}
            </div>
            {selectedClientIds.length > 0 && (
              <p className="text-xs text-muted-foreground mt-1.5">{selectedClientIds.length} recipient{selectedClientIds.length !== 1 ? "s" : ""} selected</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
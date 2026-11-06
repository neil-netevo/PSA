import { useState, useMemo, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Send, MessageSquare, CheckCircle, AlertCircle, Phone, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

const PLACEHOLDERS = [
  { token: "{{ticket_number}}", label: "Ticket #" },
  { token: "{{ticket_title}}", label: "Ticket Title" },
  { token: "{{ticket_status}}", label: "Status" },
  { token: "{{client_name}}", label: "Client Name" },
  { token: "{{client_first_name}}", label: "First Name" },
  { token: "{{due_date}}", label: "Due Date" },
  { token: "{{assigned_to}}", label: "Assigned To" },
];

export default function BulkSMSModal({ tickets, clients, onClose }) {
  const [message, setMessage] = useState("");
  const [templates, setTemplates] = useState([]);
  const [templateId, setTemplateId] = useState("");
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState(null);

  useEffect(() => {
    base44.entities.SMSTemplate.filter({ template_type: "general", is_active: true })
      .then(setTemplates).catch(() => {});
  }, []);

  const recipients = useMemo(() => {
    return tickets.map(t => {
      const client = clients.find(c => c.id === t.client_id);
      const phone = client?.mobile || client?.phone || "";
      return {
        ticket_id: t.id,
        ticket_number: t.ticket_number || "",
        title: t.title || "",
        client_id: t.client_id,
        client_name: client?.company_name || `${client?.first_name || ""} ${client?.last_name || ""}`.trim() || "Unknown",
        phone,
        hasPhone: !!phone,
      };
    });
  }, [tickets, clients]);

  const sendable = recipients.filter(r => r.hasPhone);
  const noPhone = recipients.filter(r => !r.hasPhone);

  const applyTemplate = (id) => {
    setTemplateId(id);
    if (!id) { setMessage(""); return; }
    const tpl = templates.find(t => t.id === id);
    if (tpl) setMessage(tpl.body || "");
  };

  const insertPlaceholder = (token) => {
    setMessage(prev => (prev || "") + token);
  };

  const handleSend = async () => {
    if (!message.trim() || sendable.length === 0) return;
    setSending(true);
    setProgress(0);
    const res = [];
    for (let i = 0; i < sendable.length; i++) {
      const r = sendable[i];
      try {
        const invokeRes = await base44.functions.invoke("sendTicketSMS", {
          bulk: true,
          to: r.phone,
          message: message.trim(),
          ticket_id: r.ticket_id,
          client_id: r.client_id,
        });
        const data = invokeRes?.data || invokeRes;
        if (data?.success || data?.sid) {
          res.push({ ...r, ok: true });
        } else {
          res.push({ ...r, ok: false, error: data?.error || "Unknown error" });
        }
      } catch (err) {
        res.push({ ...r, ok: false, error: err.message || "Request failed" });
      }
      setProgress(i + 1);
      // Small delay between sends to avoid rate limits
      if (i < sendable.length - 1) await new Promise(resolve => setTimeout(resolve, 300));
    }
    setResults(res);
    setSending(false);
  };

  const sentOk = results?.filter(r => r.ok) || [];
  const failed = results?.filter(r => !r.ok) || [];

  if (results) {
    return (
      <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
        <div className="bg-card border border-border rounded-xl w-full max-w-lg p-6 space-y-4">
          <h2 className="font-semibold text-lg text-foreground flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-primary" /> Bulk SMS Complete
          </h2>
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-center">
              <div className="text-2xl font-bold text-emerald-600">{sentOk.length}</div>
              <div className="text-xs text-emerald-700">Sent</div>
            </div>
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-center">
              <div className="text-2xl font-bold text-red-600">{failed.length}</div>
              <div className="text-xs text-red-700">Failed</div>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-center">
              <div className="text-2xl font-bold text-amber-600">{noPhone.length}</div>
              <div className="text-xs text-amber-700">No Phone</div>
            </div>
          </div>
          {failed.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-1 max-h-48 overflow-y-auto">
              {failed.map((f, i) => (
                <div key={i} className="flex items-start gap-2 text-xs text-red-600">
                  <AlertCircle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
                  <span><strong>{f.client_name}</strong> (#{f.ticket_number}) — {f.error}</span>
                </div>
              ))}
            </div>
          )}
          {noPhone.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1 max-h-32 overflow-y-auto">
              <p className="text-xs font-medium text-amber-700 mb-1">Skipped (no phone number on client):</p>
              {noPhone.map((r, i) => (
                <div key={i} className="text-xs text-amber-600 pl-1">{r.client_name} (#{r.ticket_number})</div>
              ))}
            </div>
          )}
          <div className="flex gap-2 justify-end pt-1">
            <Button onClick={onClose}>Done</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <h2 className="font-semibold text-foreground text-lg flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-primary" /> Bulk SMS to Selected Tickets
          </h2>
          <div className="flex gap-2 items-center">
            <Button
              className="bg-blue-600 hover:bg-blue-700 gap-1.5"
              disabled={!message.trim() || sendable.length === 0 || sending}
              onClick={handleSend}
            >
              {sending ? (
                <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Sending {progress}/{sendable.length}…</>
              ) : (
                <><Send className="h-3.5 w-3.5" /> Send to {sendable.length}</>
              )}
            </Button>
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Summary */}
          <div className="flex gap-3 flex-wrap text-xs">
            <span className="px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 font-medium">
              {recipients.length} ticket{recipients.length !== 1 ? "s" : ""} selected
            </span>
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium">
              {sendable.length} with phone
            </span>
            {noPhone.length > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 font-medium">
                {noPhone.length} no phone (skipped)
              </span>
            )}
          </div>

          {/* Template selector */}
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block font-medium">Use Template (optional)</label>
            <select
              value={templateId}
              onChange={e => applyTemplate(e.target.value)}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2"
            >
              <option value="">— Compose from scratch —</option>
              {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>

          {/* Message composer */}
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block font-medium">Message</label>
            <textarea
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Type your SMS message… Use placeholders to personalise per ticket."
              rows={5}
              className="w-full bg-background border border-input text-foreground text-sm rounded-md px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {PLACEHOLDERS.map(p => (
                <button
                  key={p.token}
                  type="button"
                  onClick={() => insertPlaceholder(p.token)}
                  className="text-xs px-2 py-1 rounded-md bg-muted border border-border text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                  title={`Insert ${p.label}`}
                >
                  {p.label} <code className="text-[10px] text-primary">{p.token}</code>
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              The ticket reference (e.g. <code className="text-primary">Ticket Ref #12345</code>) is automatically prepended for reply matching.
            </p>
          </div>

          {/* Recipient list */}
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block font-medium">Recipients</label>
            <div className="border border-border rounded-lg max-h-56 overflow-y-auto divide-y divide-border">
              {recipients.map(r => (
                <div key={r.ticket_id} className={`flex items-center gap-3 px-3 py-2 ${r.hasPhone ? "" : "opacity-60"}`}>
                  {r.hasPhone ? (
                    <Phone className="h-3.5 w-3.5 text-emerald-500 flex-shrink-0" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5 text-amber-500 flex-shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-foreground font-medium truncate">{r.client_name}</p>
                    <p className="text-xs text-muted-foreground truncate">#{r.ticket_number} — {r.title}</p>
                  </div>
                  <span className={`text-xs flex-shrink-0 ${r.hasPhone ? "text-muted-foreground" : "text-amber-600 font-medium"}`}>
                    {r.hasPhone ? r.phone : "No phone"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {sending && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-center gap-2">
              <Loader2 className="h-4 w-4 text-blue-600 animate-spin" />
              <span className="text-sm text-blue-700">Sending… {progress} of {sendable.length}</span>
              <div className="flex-1 bg-blue-100 rounded-full h-1.5 ml-2 overflow-hidden">
                <div className="bg-blue-600 h-full transition-all" style={{ width: `${(progress / sendable.length) * 100}%` }} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
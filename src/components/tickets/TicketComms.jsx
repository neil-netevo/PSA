import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Lock, Globe, MessageSquare, Mail, Send, Trash2, CheckCircle, AlertCircle, ChevronDown, Phone, PhoneIncoming, PhoneOutgoing } from "lucide-react";
import { Button } from "@/components/ui/button";
import EmailAttachments from "@/components/shared/EmailAttachments";

const TYPE_CONFIG = {
  private: { label: "Private Note", icon: Lock,          color: "text-slate-600",  bg: "bg-slate-100 border-slate-300",   badge: "bg-slate-200 text-slate-700",   text: "text-slate-900" },
  public:  { label: "Public Note",  icon: Globe,         color: "text-blue-600",   bg: "bg-blue-50 border-blue-300",      badge: "bg-blue-100 text-blue-800",     text: "text-blue-900" },
  call:    { label: "Phone Call",   icon: Phone,         color: "text-green-600",  bg: "bg-green-50 border-green-300",    badge: "bg-green-100 text-green-800",   text: "text-green-900" },
};

export default function TicketComms({ ticketId, ticket, client, onSendNote, onPendingChange }) {
  const [notes, setNotes] = useState([]);
  const [content, setContent] = useState("");
  const [noteType, setNoteType] = useState("private");
  const [workflowStatus, setWorkflowStatus] = useState("");
  const [workflowSteps, setWorkflowSteps] = useState([]);
  const [sendNotification, setSendNotification] = useState("both");
  const [sendAsSMS, setSendAsSMS] = useState(false);
  const [sendAsEmail, setSendAsEmail] = useState(false);
  const [recipient, setRecipient] = useState({ name: "", address: "" });
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(ticketId ? true : false);
  const [saving, setSaving] = useState(false);
  const [user, setUser] = useState(null);
  const [typeOpen, setTypeOpen] = useState(false);
  const [emailSubject, setEmailSubject] = useState("");
  const [smsTemplates, setSmsTemplates] = useState([]);
  const [emailTemplates, setEmailTemplates] = useState([]);
  const [manualRecipient, setManualRecipient] = useState(false);
  const [attachments, setAttachments] = useState([]);

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
    if (ticketId) {
      base44.entities.TicketNote.filter({ ticket_id: ticketId }, "-created_date")
        .then(n => { setNotes(n); setLoading(false); });
    } else {
      setLoading(false);
    }
    // Load templates
    base44.entities.SMSTemplate.filter({ template_type: "ticket_status", is_active: true }).then(setSmsTemplates).catch(() => {});
    base44.entities.EmailTemplate.filter({ template_type: "ticket_status", is_active: true }).then(setEmailTemplates).catch(() => {});
  }, [ticketId]);

  useEffect(() => {
    if (!ticket?.ticket_type) return;
    base44.entities.WorkflowTemplate.filter({ ticket_type: ticket.ticket_type, is_active: true })
      .then(workflows => {
        const steps = (workflows[0]?.steps || []).map(s => s.name).filter(Boolean);
        setWorkflowSteps(steps);
      }).catch(() => {});
  }, [ticket?.ticket_type]);

  useEffect(() => {
    if (client?.id) {
      base44.entities.ClientContact.filter({ client_id: client.id })
        .then(setContacts).catch(() => {});
    }
  }, [client?.id]);

  const send = async () => {
    if (!content.trim()) return;
    setSaving(true);

    const noteData = {
      ticket_id: ticketId || "pending",
      content: content.trim(),
      note_type: noteType,
      is_public: noteType === "public",
      author_name: user?.full_name || user?.email || "Unknown",
      recipient_name: (sendAsSMS || sendAsEmail) ? recipient.name : "",
      recipient_address: (sendAsSMS || sendAsEmail) ? recipient.address : "",
      send_status: "pending",
      workflow_status: workflowStatus || null,
      send_notification: sendNotification
    };

    let note;
    if (ticketId) {
      note = await base44.entities.TicketNote.create(noteData);
    } else {
      // Create note object temporarily without saving to DB
      note = { ...noteData, id: "temp_" + Date.now() };
      if (onSendNote) {
        onSendNote(note);
      }
    }

    // Trigger notification ONLY if not already handled by direct SMS/Email send below
    // (prevents duplication: sendTicketStatusNotification also sends SMS/email internally)
    if (noteType !== "private" && sendNotification !== "none" && ticketId && !sendAsSMS && !sendAsEmail) {
      await base44.functions.invoke("sendTicketStatusNotification", {
        ticket_id: ticketId,
        note_id: note.id,
        workflow_status: workflowStatus,
        send_notification: sendNotification,
        content: content.trim(),
        client_id: client?.id || null,
      }).catch(err => console.error("Notification failed:", err));
    }

    // Send via backend if SMS or Email (never for private notes)
    let sendResult = null;
    if (noteType !== "private" && sendAsSMS && recipient.address) {
      sendResult = await base44.functions.invoke("sendTicketSMS", {
        to: recipient.address, message: content.trim(), ticket_id: ticketId || null, note_id: note.id,
        client_id: client?.id || null,
      });
    } else if (noteType !== "private" && sendAsEmail && recipient.address) {
      sendResult = await base44.functions.invoke("sendTicketEmail", {
        to: recipient.address, subject: emailSubject, body: content.trim(), ticket_id: ticketId || null, note_id: note.id,
        client_id: client?.id || null,
        attachment_urls: attachments.map(a => a.url),
      });
    } else if (noteType !== "private" && !sendAsSMS && !sendAsEmail && !ticketId && client?.id) {
      // Public note with no ticket — log to ClientCommsLog directly
      await base44.entities.ClientCommsLog.create({
        client_id: client.id,
        channel: "Other",
        direction: "Outbound",
        subject: "Note",
        body: content.trim(),
        sent_at: new Date().toISOString(),
        related_entity_type: "None",
        sent_by: user?.full_name || user?.email || "",
        source: "Manual",
      }).catch(() => {});
    }

    // Update note with send status
    const updateData = { send_status: "sent" };
    if (sendResult?.data?.error) {
      updateData.send_status = "failed";
      updateData.send_error = sendResult.data.error;
    }
    if ((sendAsSMS || sendAsEmail) && ticketId) {
      await base44.entities.TicketNote.update(note.id, updateData);
      note.send_status = updateData.send_status;
      note.send_error = updateData.send_error;
    }

    setNotes(prev => [{ ...note, ...updateData }, ...prev]);
    setContent("");
    setWorkflowStatus("");
    setSendNotification("both");
    setSendAsSMS(false);
    setSendAsEmail(false);
    setEmailSubject("");
    setManualRecipient(false);
    setAttachments([]);
    setSaving(false);
    if (onPendingChange) onPendingChange(false, "", false, false, { name: "", address: "" });
  };

  const deleteNote = async (id) => {
    await base44.entities.TicketNote.delete(id);
    setNotes(prev => prev.filter(n => n.id !== id));
  };

  const substituteVars = (text) => (text || "")
    .replace(/\{\{ticket_number\}\}/g, ticket?.ticket_number || "")
    .replace(/\{\{ticket_ref\}\}/g, ticket?.ticket_number ? `#${ticket.ticket_number} - ${ticket.title || ""}` : ticket?.title || "")
    .replace(/\{\{ticket_title\}\}/g, ticket?.title || "")
    .replace(/\{\{ticket_status\}\}/g, workflowStatus || ticket?.status || "")
    .replace(/\{\{ticket_priority\}\}/g, ticket?.priority || "")
    .replace(/\{\{due_date\}\}/g, ticket?.due_date ? new Date(ticket.due_date).toLocaleDateString("en-GB") : "")
    .replace(/\{\{client_name\}\}/g, client?.company_name || "")
    .replace(/\{\{contact_name\}\}/g, client?.first_name ? `${client.first_name} ${client.last_name || ""}`.trim() : client?.company_name || "")
    .replace(/\{\{assigned_to\}\}/g, ticket?.assigned_to || "");

  const ensureTicketRefPrefix = (text) => {
    const prefix = ticket?.ticket_number ? `Ticket Ref #${ticket.ticket_number}: ` : "";
    if (!prefix) return text;
    if (!text) return prefix;
    if (text.startsWith("Ticket Ref #")) return text;
    return prefix + text;
  };

  const applyTemplateForStatus = (status, isSMS, isEmail) => {
    if (!status) return null;
    let body = null;
    let subject = null;
    if (isSMS) {
      const tpl = smsTemplates.find(t => t.trigger_status === status);
      if (tpl) body = substituteVars(tpl.body);
    }
    if (isEmail) {
      const tpl = emailTemplates.find(t => t.trigger_status === status);
      if (tpl) {
        body = substituteVars(tpl.body);
        if (tpl.subject) subject = substituteVars(tpl.subject);
      }
    }
    return { body, subject };
  };



  const cfg = TYPE_CONFIG[noteType];
  const TypeIcon = cfg.icon;

  const allRecipientOptions = [
    ...(client?.mobile ? [{ label: `${client.company_name} (Mobile: ${client.mobile})`, address: client.mobile, type: "sms" }] : []),
    ...(client?.phone ? [{ label: `${client.company_name} (Phone: ${client.phone})`, address: client.phone, type: "sms" }] : []),
    ...(client?.email ? [{ label: `${client.company_name} (Email: ${client.email})`, address: client.email, type: "email" }] : []),
    ...contacts.map(c => ([
      c.mobile ? { label: `${c.first_name} ${c.last_name} (Mobile: ${c.mobile})`, address: c.mobile, type: "sms" } : null,
      c.email ? { label: `${c.first_name} ${c.last_name} (Email: ${c.email})`, address: c.email, type: "email" } : null,
    ])).flat().filter(Boolean),
  ];

  const recipientOptions = allRecipientOptions.filter(o => o.type === noteType);

  return (
    <div className="space-y-4">
      {/* Composer */}
      <div className="bg-white border border-border rounded-lg overflow-hidden shadow-sm">
        {/* Type selector bar */}
        <div className="flex items-center gap-0 border-b border-border bg-muted/50">
          {Object.entries(TYPE_CONFIG).map(([k, v]) => {
            const Icon = v.icon;
            return (
              <button key={k} onClick={() => { setNoteType(k); if (k === "private") { setSendAsSMS(false); setSendAsEmail(false); } }}
                className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors ${
                  noteType === k ? `border-current ${v.color}` : "border-transparent text-muted-foreground hover:text-foreground"
                }`}>
                <Icon className="h-3.5 w-3.5" /> {v.label}
              </button>
            );
          })}
          {workflowSteps.length > 0 && (
            <select
              value={workflowStatus}
              onChange={e => {
                const status = e.target.value;
                setWorkflowStatus(status);
                if (sendAsSMS || sendAsEmail) {
                  const tpl = applyTemplateForStatus(status, sendAsSMS, sendAsEmail);
                  if (tpl?.subject) setEmailSubject(`Ticket Ref #${ticket?.ticket_number || ""}: ${tpl.subject}`);
                  setContent(prev => ensureTicketRefPrefix(tpl?.body ?? prev));
                }
              }}
              className="mx-2 bg-background border border-input text-foreground text-xs rounded px-2 py-1.5">
              <option value="">Status...</option>
              {workflowSteps.map(step => (
                <option key={step} value={step}>{step}</option>
              ))}
            </select>
          )}
          {noteType !== "private" && (
            <div className="ml-auto flex items-center gap-2 px-3 py-2.5 border-l border-border">
              <label className="flex items-center gap-1.5 text-xs cursor-pointer text-muted-foreground hover:text-foreground">
                <input type="checkbox" checked={sendAsSMS} onChange={e => { setSendAsSMS(e.target.checked); if (e.target.checked && client) { setRecipient({ name: client.company_name, address: client.mobile || client.phone || "" }); const tpl = applyTemplateForStatus(workflowStatus, true, false); setContent(prev => ensureTicketRefPrefix(tpl?.body ?? prev)); } }} className="h-3.5 w-3.5 rounded border border-input" />
                <MessageSquare className="h-3.5 w-3.5" /> SMS
              </label>
              <label className="flex items-center gap-1.5 text-xs cursor-pointer text-muted-foreground hover:text-foreground">
                <input type="checkbox" checked={sendAsEmail} onChange={e => { setSendAsEmail(e.target.checked); if (e.target.checked && client) { setRecipient({ name: client.company_name, address: client.email || "" }); const tpl = applyTemplateForStatus(workflowStatus, false, true); const baseSubject = tpl?.subject || ticket?.title || ""; setEmailSubject(`Ticket Ref #${ticket?.ticket_number || ""}: ${baseSubject}`); setContent(prev => ensureTicketRefPrefix(tpl?.body ?? prev)); } }} className="h-3.5 w-3.5 rounded border border-input" />
                <Mail className="h-3.5 w-3.5" /> Email
              </label>
            </div>
          )}
        </div>

        <div className="p-3 space-y-2">

          {/* Email subject */}
          {sendAsEmail && (
            <input
              value={emailSubject}
              onChange={e => setEmailSubject(e.target.value)}
              placeholder="Subject..."
              className="w-full bg-background border border-input text-foreground text-sm rounded-md px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
            />
          )}

          {/* Recipient selector for SMS / Email */}
          {(sendAsSMS || sendAsEmail) && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground whitespace-nowrap">To:</span>
              {recipientOptions.length > 0 && !manualRecipient ? (
                <select
                  value={recipient.address}
                  onChange={e => {
                    if (e.target.value === "__manual__") { setManualRecipient(true); setRecipient({ name: "", address: "" }); return; }
                    const opt = recipientOptions.find(o => o.address === e.target.value);
                    if (opt) setRecipient({ name: opt.label.split(" (")[0], address: opt.address });
                  }}
                  className="flex-1 bg-background border border-input text-foreground text-xs rounded px-2 py-1.5">
                  <option value="">-- Select recipient --</option>
                  {recipientOptions.map((o, i) => <option key={i} value={o.address}>{o.label}</option>)}
                  <option value="__manual__">✎ Enter manually...</option>
                </select>
              ) : (
                <div className="flex-1 flex items-center gap-1">
                  <input
                    value={recipient.address}
                    onChange={e => setRecipient(r => ({ ...r, address: e.target.value }))}
                    placeholder={sendAsSMS ? "Phone number..." : "Email address..."}
                    className="flex-1 bg-background border border-input text-foreground text-xs rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                  {recipientOptions.length > 0 && (
                    <button type="button" onClick={() => { setManualRecipient(false); setRecipient({ name: "", address: "" }); }}
                      className="text-xs text-muted-foreground hover:text-foreground whitespace-nowrap px-2 py-1.5 border border-input rounded">
                      Contacts
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <textarea
            value={content}
            onChange={e => { setContent(e.target.value); if (onPendingChange) onPendingChange(!!e.target.value.trim(), e.target.value.trim(), sendAsSMS, sendAsEmail, recipient); }}
            placeholder={noteType === "sms" ? "Type SMS message..." : noteType === "email" ? "Type email body..." : "Add a note..."}
            rows={4}
            className="w-full bg-background border border-input text-foreground text-sm rounded-md px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
          />

          {sendAsEmail && (
            <EmailAttachments value={attachments} onChange={setAttachments} compact />
          )}

          <div className="flex items-center justify-end">
            <Button size="sm" onClick={send} disabled={saving || !content.trim() || ((sendAsSMS || sendAsEmail) && !recipient.address)}
              className={`h-8 text-xs gap-1.5 ${
                sendAsSMS || sendAsEmail ? "bg-blue-600 hover:bg-blue-700" :
                noteType === "public" ? "bg-blue-600 hover:bg-blue-700" :
                "bg-slate-600 hover:bg-slate-500"
              }`}>
              <Send className="h-3.5 w-3.5" />
              {saving ? "Sending..." : sendAsSMS ? "Send SMS & Note" : sendAsEmail ? "Send Email & Note" : noteType === "public" ? "Post Public Note" : "Add Private Note"}
            </Button>
          </div>
        </div>
      </div>

      {/* Comms log */}
      {loading ? (
        <div className="text-center text-muted-foreground text-sm py-6">Loading...</div>
      ) : notes.length === 0 ? (
        <div className="text-center text-muted-foreground text-sm py-6">No communications yet.</div>
      ) : (
        <div className="space-y-2">
          {notes.map(note => {
            const t = note.note_type || (note.is_public ? "public" : "private");
            const c = TYPE_CONFIG[t] || TYPE_CONFIG.private;
            const isCall = t === "call";
            const isOutbound = isCall && note.content?.toLowerCase().includes("outbound");
            const CallDirIcon = isCall ? (isOutbound ? PhoneOutgoing : PhoneIncoming) : c.icon;
            const Icon = isCall ? CallDirIcon : c.icon;
            const isSent = note.send_status === "sent";
            return (
              <div key={note.id} className={`rounded-lg border p-3 space-y-1.5 ${c.bg}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${c.badge}`}>
                      <Icon className="h-3 w-3" /> {isCall ? (isOutbound ? "Outbound Call" : "Inbound Call") : c.label}
                    </span>
                    {note.workflow_status && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                        {note.workflow_status}
                      </span>
                    )}
                    {!isCall && note.note_type !== "private" && note.send_notification && note.send_notification !== "none" && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-800">
                        {note.send_notification === "both" ? "📱📧" : note.send_notification === "sms" ? "📱" : "📧"}
                      </span>
                    )}
                    {!isCall && note.note_type !== "private" && note.recipient_address && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-800">
                        {note.recipient_address.includes("@") ? "📧 Email" : "📱 SMS"}
                      </span>
                    )}
                    <span className="text-xs font-medium text-foreground">{note.author_name}</span>
                    <span className="text-xs text-muted-foreground">·</span>
                    <span className="text-xs text-muted-foreground">{new Date(note.created_date).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                    {note.send_status === "sent" && <CheckCircle className="h-3.5 w-3.5 text-green-600" />}
                    {note.send_status === "failed" && (
                      <span className="flex items-center gap-1 text-xs text-red-600">
                        <AlertCircle className="h-3.5 w-3.5" /> {note.send_error || "Failed"}
                      </span>
                    )}
                  </div>
                  <button onClick={() => deleteNote(note.id)} className="text-muted-foreground hover:text-red-500 flex-shrink-0">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className={`text-sm whitespace-pre-wrap font-medium ${c.text}`}>{note.content}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
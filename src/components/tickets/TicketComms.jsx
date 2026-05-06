import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Lock, Globe, MessageSquare, Mail, Send, Trash2, CheckCircle, AlertCircle, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";

const TYPE_CONFIG = {
  private: { label: "Private Note", icon: Lock,          color: "text-slate-600",  bg: "bg-slate-100 border-slate-300",   badge: "bg-slate-200 text-slate-700",   text: "text-slate-900" },
  public:  { label: "Public Note",  icon: Globe,         color: "text-blue-600",   bg: "bg-blue-50 border-blue-300",      badge: "bg-blue-100 text-blue-800",     text: "text-blue-900" },
  sms:     { label: "SMS",          icon: MessageSquare, color: "text-amber-600",  bg: "bg-amber-50 border-amber-300",    badge: "bg-amber-100 text-amber-800",   text: "text-amber-900" },
  email:   { label: "Email",        icon: Mail,          color: "text-purple-600", bg: "bg-purple-50 border-purple-300",  badge: "bg-purple-100 text-purple-800", text: "text-purple-900" },
};

export default function TicketComms({ ticketId, ticket, client, onSendNote }) {
  const [notes, setNotes] = useState([]);
  const [content, setContent] = useState("");
  const [noteType, setNoteType] = useState("private");
  const [workflowStatus, setWorkflowStatus] = useState("");
  const [sendNotification, setSendNotification] = useState("both");
  const [recipient, setRecipient] = useState({ name: "", address: "" });
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(ticketId ? true : false);
  const [saving, setSaving] = useState(false);
  const [user, setUser] = useState(null);
  const [typeOpen, setTypeOpen] = useState(false);
  const [emailSubject, setEmailSubject] = useState("");

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
    if (ticketId) {
      base44.entities.TicketNote.filter({ ticket_id: ticketId }, "-created_date")
        .then(n => { setNotes(n); setLoading(false); });
    } else {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    if (client?.id) {
      base44.entities.ClientContact.filter({ client_id: client.id })
        .then(setContacts).catch(() => {});
    }
    // Default recipient when switching type
    if (noteType === "sms" && client) {
      setRecipient({ name: client.company_name, address: client.mobile || client.phone || "" });
    } else if (noteType === "email" && client) {
      setRecipient({ name: client.company_name, address: client.email || "" });
      setEmailSubject(`Re: Ticket ${ticket?.ticket_number || ""} - ${ticket?.title || ""}`);
    }
  }, [noteType, client]);

  const send = async () => {
    if (!content.trim()) return;
    setSaving(true);

    const noteData = {
      ticket_id: ticketId || "pending",
      content: content.trim(),
      note_type: noteType,
      is_public: noteType === "public" || noteType === "sms" || noteType === "email",
      author_name: user?.full_name || user?.email || "Unknown",
      recipient_name: (noteType === "sms" || noteType === "email") ? recipient.name : "",
      recipient_address: (noteType === "sms" || noteType === "email") ? recipient.address : "",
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

    // Trigger notification if needed
    if (sendNotification !== "none" && ticketId) {
      await base44.functions.invoke("sendTicketStatusNotification", {
        ticket_id: ticketId,
        note_id: note.id,
        workflow_status: workflowStatus,
        send_notification: sendNotification,
        content: content.trim()
      }).catch(err => console.error("Notification failed:", err));
    }

    // Send via backend if SMS or Email
    let sendResult = null;
    if (noteType === "sms" && recipient.address) {
      sendResult = await base44.functions.invoke("sendTicketSMS", {
        to: recipient.address, message: content.trim(), ticket_id: ticketId || null, note_id: note.id
      });
    } else if (noteType === "email" && recipient.address) {
      sendResult = await base44.functions.invoke("sendTicketEmail", {
        to: recipient.address, subject: emailSubject, body: content.trim(), ticket_id: ticketId || null, note_id: note.id
      });
    }

    // Update note with send status
    const updateData = { send_status: "sent" };
    if (sendResult?.data?.error) {
      updateData.send_status = "failed";
      updateData.send_error = sendResult.data.error;
    }
    if ((noteType === "sms" || noteType === "email") && ticketId) {
      await base44.entities.TicketNote.update(note.id, updateData);
      note.send_status = updateData.send_status;
      note.send_error = updateData.send_error;
    }

    setNotes(prev => [{ ...note, ...updateData }, ...prev]);
    setContent("");
    setWorkflowStatus("");
    setSendNotification("both");
    setSaving(false);
  };

  const deleteNote = async (id) => {
    await base44.entities.TicketNote.delete(id);
    setNotes(prev => prev.filter(n => n.id !== id));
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
              <button key={k} onClick={() => setNoteType(k)}
                className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors ${
                  noteType === k ? `border-current ${v.color}` : "border-transparent text-muted-foreground hover:text-foreground"
                }`}>
                <Icon className="h-3.5 w-3.5" /> {v.label}
              </button>
            );
          })}
        </div>

        <div className="p-3 space-y-2">
          {/* Workflow Status & Notification */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Workflow Status</label>
              <select
                value={workflowStatus}
                onChange={e => setWorkflowStatus(e.target.value)}
                className="w-full bg-background border border-input text-foreground text-xs rounded px-2 py-1.5">
                <option value="">Select status...</option>
                <option value="booked_in">Booked In</option>
                <option value="diagnosis">Diagnosis</option>
                <option value="awaiting_parts">Awaiting Parts</option>
                <option value="repair_in_progress">Repair In Progress</option>
                <option value="ready_for_collection">Ready for Collection</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Notify Client</label>
              <select
                value={sendNotification}
                onChange={e => setSendNotification(e.target.value)}
                className="w-full bg-background border border-input text-foreground text-xs rounded px-2 py-1.5">
                <option value="none">No Notification</option>
                <option value="sms">SMS Only</option>
                <option value="email">Email Only</option>
                <option value="both">SMS & Email</option>
              </select>
            </div>
          </div>

          {/* Email subject */}
          {noteType === "email" && (
            <input
              value={emailSubject}
              onChange={e => setEmailSubject(e.target.value)}
              placeholder="Subject..."
              className="w-full bg-background border border-input text-foreground text-sm rounded-md px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
            />
          )}

          {/* Recipient selector for SMS / Email */}
          {(noteType === "sms" || noteType === "email") && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground whitespace-nowrap">To:</span>
              {recipientOptions.length > 0 ? (
                <select
                  value={recipient.address}
                  onChange={e => {
                    const opt = recipientOptions.find(o => o.address === e.target.value);
                    if (opt) setRecipient({ name: opt.label.split(" (")[0], address: opt.address });
                  }}
                  className="flex-1 bg-background border border-input text-foreground text-xs rounded px-2 py-1.5">
                  <option value="">-- Select recipient --</option>
                  {recipientOptions.map((o, i) => <option key={i} value={o.address}>{o.label}</option>)}
                </select>
              ) : (
                <input
                  value={recipient.address}
                  onChange={e => setRecipient(r => ({ ...r, address: e.target.value }))}
                  placeholder={noteType === "sms" ? "Phone number..." : "Email address..."}
                  className="flex-1 bg-background border border-input text-foreground text-xs rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
                />
              )}
              {recipient.address && (
                <input
                  value={recipient.address}
                  onChange={e => setRecipient(r => ({ ...r, address: e.target.value }))}
                  className="w-40 bg-background border border-input text-foreground text-xs rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
                />
              )}
            </div>
          )}

          <textarea
            value={content}
            onChange={e => setContent(e.target.value)}
            placeholder={noteType === "sms" ? "Type SMS message..." : noteType === "email" ? "Type email body..." : "Add a note..."}
            rows={4}
            className="w-full bg-background border border-input text-foreground text-sm rounded-md px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
          />

          <div className="flex items-center justify-end">
            <Button size="sm" onClick={send} disabled={saving || !content.trim() || ((noteType === "sms" || noteType === "email") && !recipient.address)}
              className={`h-8 text-xs gap-1.5 ${
                noteType === "sms" ? "bg-amber-600 hover:bg-amber-700" :
                noteType === "email" ? "bg-purple-600 hover:bg-purple-700" :
                noteType === "public" ? "bg-blue-600 hover:bg-blue-700" :
                "bg-slate-600 hover:bg-slate-500"
              }`}>
              <Send className="h-3.5 w-3.5" />
              {saving ? "Sending..." : noteType === "sms" ? "Send SMS" : noteType === "email" ? "Send Email" : noteType === "public" ? "Post Public Note" : "Add Private Note"}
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
            const Icon = c.icon;
            return (
              <div key={note.id} className={`rounded-lg border p-3 space-y-1.5 ${c.bg}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${c.badge}`}>
                      <Icon className="h-3 w-3" /> {c.label}
                    </span>
                    {note.workflow_status && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                        {note.workflow_status.replace(/_/g, " ").toUpperCase()}
                      </span>
                    )}
                    {note.send_notification && note.send_notification !== "none" && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-800">
                        {note.send_notification === "both" ? "📱📧" : note.send_notification === "sms" ? "📱" : "📧"}
                      </span>
                    )}
                    {(note.recipient_name || note.recipient_address) && (
                      <span className="text-xs text-muted-foreground">→ {note.recipient_name || note.recipient_address}{note.recipient_address && note.recipient_name ? ` (${note.recipient_address})` : ""}</span>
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
import { myAssigneeName } from "@/lib/assignee";
import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Mail, Phone, MessageSquare, Users, FileText, Plus, ArrowDownLeft, ArrowUpRight, X, PlayCircle, Clock, UserPlus, ChevronDown, ChevronUp, Pencil, TicketCheck, Send, Trash2, RotateCw, AlertTriangle } from "lucide-react";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import EmailAttachments from "@/components/shared/EmailAttachments";
import MultiRecipientPicker from "@/components/shared/MultiRecipientPicker";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import { AddVoicemailButton, VoicemailPlayer, VoicemailListenButton } from "@/components/voicemail/Voicemail";
import { Voicemail as VoicemailIcon } from "lucide-react";

const CHANNEL_ICONS = {
  Email: Mail,
  SMS: MessageSquare,
  "Phone Call": Phone,
  Letter: FileText,
  "In Person": Users,
  Voicemail: VoicemailIcon,
  Other: FileText,
};

const CHANNEL_COLORS = {
  Email: "text-blue-600 bg-blue-50 border-blue-200",
  SMS: "text-green-600 bg-green-50 border-green-200",
  "Phone Call": "text-orange-600 bg-orange-50 border-orange-200",
  Letter: "text-purple-600 bg-purple-50 border-purple-200",
  "In Person": "text-teal-600 bg-teal-50 border-teal-200",
  Voicemail: "text-rose-600 bg-rose-50 border-rose-200",
  Other: "text-slate-600 bg-slate-50 border-slate-200",
};

const sel = "w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2";

/* ── Reassign Panel ── */
function ReassignPanel({ log, onDone }) {
  const [selectedClient, setSelectedClient] = useState(null);
  const [openTickets, setOpenTickets] = useState([]);
  const [selectedTicketId, setSelectedTicketId] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadingTickets, setLoadingTickets] = useState(false);

  const handleClientSelect = async (client) => {
    setSelectedClient(client);
    setSelectedTicketId("");
    if (!client) { setOpenTickets([]); return; }
    setLoadingTickets(true);
    try {
      const tickets = await base44.entities.Ticket.filter({ client_id: client.id });
      setOpenTickets(tickets.filter(t => !['Closed', 'Resolved', 'Cancelled', 'Complete', 'Completed'].includes(t.status)));
    } catch {}
    setLoadingTickets(false);
  };

  const save = async () => {
    if (!selectedClient) return;
    setSaving(true);
    await base44.entities.ClientCommsLog.update(log.id, {
      client_id: selectedClient.id,
      related_entity_type: selectedTicketId ? 'Ticket' : log.related_entity_type,
      related_entity_id: selectedTicketId || log.related_entity_id,
    });
    if (selectedTicketId) {
      await base44.entities.TicketNote.create({
        ticket_id: selectedTicketId,
        content: `📧 Reassigned inbound email:\nSubject: ${log.subject || ''}\n\n${log.body || ''}`,
        note_type: 'inbound_email',
        is_internal: false,
        author: log.contact_name || 'Reassigned',
      });
    }
    setSaving(false);
    onDone();
  };

  return (
    <div className="mt-3 pt-3 border-t border-border space-y-3">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
        <UserPlus className="h-3.5 w-3.5" /> Reassign to Client
      </p>

      <ClientSearchPicker selectedClient={selectedClient} onSelect={handleClientSelect} />

      {selectedClient && (
        loadingTickets ? (
          <p className="text-xs text-muted-foreground italic">Loading open tickets...</p>
        ) : openTickets.length > 0 ? (
          <div>
            <p className="text-xs text-muted-foreground mb-1">Link to open ticket (optional):</p>
            <select value={selectedTicketId} onChange={e => setSelectedTicketId(e.target.value)}
              className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
              <option value="">— No ticket, just reassign client —</option>
              {openTickets.map(t => (
                <option key={t.id} value={t.id}>#{t.ticket_number} — {t.title} ({t.status})</option>
              ))}
            </select>
          </div>
        ) : (
          <p className="text-xs text-amber-600 italic">No open tickets for this client.</p>
        )
      )}

      <div className="flex gap-2">
        <Button size="sm" className="h-7 text-xs bg-blue-600 hover:bg-blue-700" disabled={!selectedClient || saving} onClick={save}>
          {saving ? "Saving..." : "Reassign"}
        </Button>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onDone}>Cancel</Button>
      </div>
    </div>
  );
}

/** Who a sent email/text went to: the recipient field, or for older texts the "SMS to …" subject. */
function recipientsOf(log) {
  const raw = log.recipient || (log.channel === "SMS" ? String(log.subject || "").replace(/^SMS to\s*/i, "") : "");
  return raw.split(/[,;]\s*/).map((v) => v.trim()).filter(Boolean);
}

const isFailedSend = (log) => log.direction === "Outbound" && (log.channel === "Email" || log.channel === "SMS") && log.delivery_status === "failed";

/* ── Log form ── */
function LogForm({ clientId, client, onSave, onCancel, resendOf = null }) {
  const [form, setForm] = useState({
    channel: resendOf?.channel || "Email",
    direction: "Outbound",
    subject: resendOf ? (resendOf.channel === "SMS" ? "" : resendOf.subject || "") : "",
    body: resendOf?.body || "",
    contact_name: resendOf?.contact_name || "",
    sent_at: new Date().toISOString().slice(0, 16),
    related_entity_type: "None",
    related_entity_id: "",
    source: "Manual",
    recipient: "",
  });
  const [recipients, setRecipients] = useState(() => resendOf ? recipientsOf(resendOf) : []);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState(() => (resendOf?.attachment_urls || []).map((url) => ({ url, name: decodeURIComponent(String(url).split("/").pop()?.split("?")[0] || "attachment") })));
  // When resending, keep the failed message's recipients (to correct them) instead of the client's defaults.
  const keepRecipients = useRef(!!resendOf && recipientsOf(resendOf).length > 0);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Pre-fill recipients from the client record when the channel changes (or the client loads).
  // Mobile and phone are often the same number: list it once, or removing one chip removes both.
  useEffect(() => {
    if (!client) return;
    if (keepRecipients.current) { keepRecipients.current = false; return; }
    const digits = (v) => String(v || "").replace(/\D/g, "").replace(/^44/, "0");
    if (form.channel === "Email") setRecipients(client.email ? [client.email.trim()] : []);
    else if (form.channel === "SMS") {
      const seen = new Set();
      setRecipients([client.mobile, client.phone].map((v) => String(v || "").trim()).filter((v) => v && !seen.has(digits(v)) && seen.add(digits(v))));
    }
  }, [form.channel, client?.id]);

  const isSendable = (form.channel === "Email" || form.channel === "SMS") && form.direction === "Outbound";

  // Quiet hours: show that a message would be held until they end, with the option to send it now.
  const [quiet, setQuiet] = useState(null);
  const [sendNow, setSendNow] = useState(false);
  useEffect(() => {
    const check = () => base44.functions.invoke("quietHoursStatus", {}).then((r) => setQuiet(r?.data || null)).catch(() => {});
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, []);
  const inQuiet = !!quiet?.quiet;
  const holdUntil = quiet?.send_after ? new Date(quiet.send_after).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

  const save = async () => {
    if (!form.subject && !form.body) return alert("Please enter a subject or message.");
    if (isSendable && !window.confirm(`This only adds a note to the log. Nothing is sent to the client.\n\nTo send the ${form.channel === "Email" ? "email" : "text"}, cancel and use "Send ${form.channel === "Email" ? "Email" : "SMS"} & Log".`)) return;
    setSaving(true);
    await base44.entities.ClientCommsLog.create({ ...form, recipient: recipients.join(", "), client_id: clientId, sent_at: new Date(form.sent_at).toISOString() });
    setSaving(false);
    onSave();
  };

  const canSend = isSendable && recipients.length > 0 && (!!form.subject || !!form.body);

  const sendAndLog = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      let res;
      if (form.channel === "Email") {
        res = await base44.functions.invoke("sendTicketEmail", {
          to: recipients,
          subject: form.subject || "(no subject)",
          body: form.body || "",
          client_id: clientId,
          attachment_urls: attachments.map(a => a.url),
          ...(resendOf ? { retry_of: resendOf.id } : {}),
          ...(inQuiet && sendNow ? { _skip_quiet_hours: true } : {}),
        });
      } else {
        res = await base44.functions.invoke("sendTicketSMS", {
          to: recipients,
          message: form.body || form.subject || "",
          client_id: clientId,
          ...(resendOf ? { retry_of: resendOf.id } : {}),
          ...(inQuiet && sendNow ? { _skip_quiet_hours: true } : {}),
        });
      }
      const data = res?.data || res;
      if (data?.queued) {
        alert(`Message queued for sending after quiet hours (will send ${new Date(data.send_after).toLocaleString("en-GB")}).`);
      } else if (data?.error) {
        alert(`Send failed: ${data.error}`);
        return;
      }
    } catch (e) {
      alert(`Send failed: ${e.message || e}`);
      return;
    } finally {
      setSending(false);
    }
    setAttachments([]);
    onSave();
  };

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">{resendOf ? `Resend failed ${resendOf.channel === "SMS" ? "text" : "email"}` : "Log Communication"}</h3>
        <button onClick={onCancel} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Channel</label>
          <select value={form.channel} onChange={e => set("channel", e.target.value)} className={sel}>
            {["Email", "SMS", "Phone Call", "Letter", "In Person", "Other"].map(v => <option key={v}>{v}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Direction</label>
          <select value={form.direction} onChange={e => set("direction", e.target.value)} className={sel}>
            <option>Outbound</option>
            <option>Inbound</option>
          </select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Date & Time</label>
          <input type="datetime-local" value={form.sent_at} onChange={e => set("sent_at", e.target.value)}
            className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2" />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Contact Name</label>
          <Input value={form.contact_name} onChange={e => set("contact_name", e.target.value)} placeholder="Who did you speak to?" className="text-sm" />
        </div>
        </div>
        {(form.channel === "Email" || form.channel === "SMS") && form.direction === "Outbound" && (
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">
              Send To {form.channel === "Email" ? "(email address)" : "(mobile number)"} — one or more
            </label>
            <MultiRecipientPicker
              channel={form.channel === "Email" ? "email" : "sms"}
              value={recipients}
              onChange={setRecipients}
              client={client}
            />
          </div>
        )}
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Subject / Summary</label>
          <Input value={form.subject} onChange={e => set("subject", e.target.value)} placeholder="Brief summary..." className="text-sm" />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Notes / Message</label>
          <textarea value={form.body} onChange={e => set("body", e.target.value)} rows={3} placeholder="Full details..."
            className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
        </div>
        {form.channel === "Email" && form.direction === "Outbound" && (
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Attachments</label>
            <EmailAttachments value={attachments} onChange={setAttachments} />
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onCancel}>Cancel</Button>
          {isSendable ? (
            <>
              <Button variant="outline" size="sm" onClick={save} disabled={saving || sending} title="Adds a note to the log without sending anything">
                {saving ? "Saving..." : "Log only (don't send)"}
              </Button>
              <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white gap-1" onClick={sendAndLog} disabled={!canSend || saving || sending}
                title={!recipients.length ? `Add ${form.channel === "Email" ? "an email address" : "a mobile number"} above first` : ""}>
                <Send className="h-3.5 w-3.5" />
                {sending ? "Sending..." : inQuiet && !sendNow ? `Send at ${quiet.until} & Log` : `Send ${form.channel === "Email" ? "Email" : "SMS"}${inQuiet ? " now" : ""} & Log`}
              </Button>
            </>
          ) : (
            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={save} disabled={saving || sending}>
              {saving ? "Saving..." : "Save Log"}
            </Button>
          )}
        </div>
        {isSendable && inQuiet && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2 text-xs flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-1.5 font-medium"><Clock className="h-3.5 w-3.5" /> Quiet hours ({quiet.from}–{quiet.until})</span>
            <span className="flex-1 min-w-[12rem]">{sendNow ? `This ${form.channel === "Email" ? "email" : "text"} will go now.` : `This ${form.channel === "Email" ? "email" : "text"} will be held and sent ${holdUntil}.`}</span>
            <label className="flex items-center gap-1.5 cursor-pointer font-medium">
              <input type="checkbox" checked={sendNow} onChange={(e) => setSendNow(e.target.checked)} className="h-3.5 w-3.5 accent-amber-600" />
              Send now anyway
            </label>
          </div>
        )}
        {isSendable && !recipients.length && (
          <p className="text-xs text-amber-700 text-right">Add {form.channel === "Email" ? "an email address" : "a mobile number"} under "Send To" to send it.</p>
        )}
        </div>
        );
        }

/* ── Edit Panel ── */
function EditPanel({ log, onDone }) {
  const [subject, setSubject] = useState(log.subject || "");
  const [body, setBody] = useState(log.body || "");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    await base44.entities.ClientCommsLog.update(log.id, { subject, body });
    setSaving(false);
    onDone();
  };

  return (
    <div className="mt-3 pt-3 border-t border-border space-y-2">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
        <Pencil className="h-3.5 w-3.5" /> Edit Content
      </p>
      <div>
        <label className="text-xs text-muted-foreground mb-1 block">Subject</label>
        <Input value={subject} onChange={e => setSubject(e.target.value)} className="text-sm" />
      </div>
      <div>
        <label className="text-xs text-muted-foreground mb-1 block">Body</label>
        <textarea value={body} onChange={e => setBody(e.target.value)} rows={8}
          className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-y font-mono text-xs" />
      </div>
      <div className="flex gap-2">
        <Button size="sm" className="h-7 text-xs bg-blue-600 hover:bg-blue-700" disabled={saving} onClick={save}>
          {saving ? "Saving..." : "Save"}
        </Button>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onDone}>Cancel</Button>
      </div>
    </div>
  );
}

export default function ClientCommsLogTab({ clientId, client }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const isUnknownClient = client?.company_name === "Unknown Client";
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [resendOf, setResendOf] = useState(null);
  const [quietNow, setQuietNow] = useState(null);
  useEffect(() => {
    const check = () => base44.functions.invoke("quietHoursStatus", {}).then((r) => setQuietNow(r?.data || null)).catch(() => {});
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, []);
  const [channelFilter, setChannelFilter] = useState("All");
  const [expandedBody, setExpandedBody] = useState({});
  const [reassigningId, setReassigningId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [creatingTicketId, setCreatingTicketId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const load = async (retryCount = 0) => {
    setLoading(true);
    try {
      const data = await base44.entities.ClientCommsLog.filter({ client_id: clientId }, "-sent_at", 200);
      setLogs(data);
    } catch (e) {
      // Retry on rate limit with exponential backoff (max 3 retries)
      if (retryCount < 3 && (e.message?.includes('Rate limit') || e.status === 429)) {
        const delay = Math.min(2000 * Math.pow(2, retryCount), 16000);
        setTimeout(() => load(retryCount + 1), delay);
        return;
      }
      console.error("ClientCommsLog load failed:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Delay load to avoid rate limiting alongside other ClientDetail fetches
    const t = setTimeout(() => { load(); }, 6000);
    return () => clearTimeout(t);
  }, [clientId]);

  // Live: new messages, delivery updates (Waiting → Delivered / Failed) and deletions appear without a refresh.
  const [fresh, setFresh] = useState({});
  useEffect(() => {
    const byTime = (a, b) => new Date(b.sent_at || b.created_date || 0) - new Date(a.sent_at || a.created_date || 0);
    const unsub = base44.entities.ClientCommsLog.subscribe((event) => {
      const rec = event?.data;
      const id = event?.id || rec?.id;
      if (!id) return;
      const mine = rec?.client_id === clientId || event?.old_data?.client_id === clientId;
      setLogs((prev) => {
        const had = prev.some((l) => l.id === id);
        if (event.type === "delete" || (had && rec && rec.client_id !== clientId)) return prev.filter((l) => l.id !== id);
        if (!mine || !rec) return prev;
        if (had) return prev.map((l) => (l.id === id ? { ...l, ...rec, id } : l));
        return [{ ...rec, id }, ...prev].sort(byTime);
      });
      if (event.type === "create" && rec?.client_id === clientId) {
        setFresh((f) => ({ ...f, [id]: true }));
        setTimeout(() => setFresh((f) => { const n = { ...f }; delete n[id]; return n; }), 6000);
      }
    });
    return () => { try { unsub?.(); } catch { /* already closed */ } };
  }, [clientId]);

  const createTicketFromComms = async (log) => {
    setCreatingTicketId(log.id);
    try {
      const numRes = await base44.functions.invoke("getNextTicketNumber", {});
      const ticket_number = numRes.data?.ticket_number || String(Date.now());

      const ticket = await base44.entities.Ticket.create({
        assigned_to: await myAssigneeName(),
        client_id: log.client_id || clientId,
        ticket_number,
        title: log.subject || `${log.channel} from ${log.contact_name || "client"}`,
        description: log.body || "",
        ticket_type: "Managed Services",
        status: "New",
        priority: "Normal",
        source: log.channel === "SMS" ? "SMS" : "Email",
      });

      // Add the comms body as a note
      await base44.entities.TicketNote.create({
        ticket_id: ticket.id,
        content: `📧 Created from ${log.channel}:\n\n${log.body || ""}`,
        note_type: "public",
        is_public: true,
        author_name: log.contact_name || "Client",
      });

      navigate(`/tickets/${ticket.id}`);
    } finally {
      setCreatingTicketId(null);
    }
  };

  const deleteLog = async (logId) => {
    if (!confirm("Delete this communication entry? This cannot be undone.")) return;
    setDeletingId(logId);
    try {
      await base44.entities.ClientCommsLog.delete(logId);
      setLogs(prev => prev.filter(l => l.id !== logId));
    } catch (e) {
      alert("Failed to delete: " + (e.message || e));
    } finally {
      setDeletingId(null);
    }
  };

  const bulkDeleteUnknown = async () => {
    if (!confirm(`Delete ALL ${logs.length} communications for Unknown Client? This cannot be undone.`)) return;
    setBulkDeleting(true);
    try {
      await base44.entities.ClientCommsLog.deleteMany({ client_id: clientId });
      setLogs([]);
    } catch (e) {
      alert("Failed to bulk delete: " + (e.message || e));
    } finally {
      setBulkDeleting(false);
    }
  };

  const filtered = channelFilter === "All" ? logs : channelFilter === "Failed" ? logs.filter(l => isFailedSend(l) && !l.resent_at) : logs.filter(l => l.channel === channelFilter);
  const failedCount = logs.filter(l => isFailedSend(l) && !l.resent_at).length;

  const fmt = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) + " " +
      d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  };

  const isAutoEmail = (log) => log.source?.startsWith('Auto - Email') || log.direction === 'Inbound';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          {["All", "Email", "SMS", "Phone Call", "Voicemail", "Letter", "In Person", "Other"].map(ch => (
            <button key={ch} onClick={() => setChannelFilter(ch)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${channelFilter === ch ? "bg-blue-600 text-white border-blue-600" : "bg-background text-muted-foreground border-border hover:border-blue-300 hover:text-blue-600"}`}>
              {ch}
            </button>
          ))}
          {(failedCount > 0 || channelFilter === "Failed") && (
            <button onClick={() => setChannelFilter(channelFilter === "Failed" ? "All" : "Failed")}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors flex items-center gap-1 ${channelFilter === "Failed" ? "bg-red-600 text-white border-red-600" : "bg-red-50 text-red-700 border-red-200 hover:border-red-400"}`}>
              <AlertTriangle className="h-3 w-3" /> Failed ({failedCount})
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && isUnknownClient && logs.length > 0 && (
            <Button size="sm" variant="destructive" className="gap-1" onClick={bulkDeleteUnknown} disabled={bulkDeleting}>
              <Trash2 className="h-3.5 w-3.5" />
              {bulkDeleting ? "Deleting..." : "Delete All"}
            </Button>
          )}
          {quietNow?.quiet && (
            <span title={`Emails and texts sent now are held until ${new Date(quietNow.send_after).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })}, unless you tick "Send now anyway".`}
              className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full border bg-amber-50 text-amber-800 border-amber-300">
              <Clock className="h-3 w-3" /> Quiet hours until {quietNow.until}
            </span>
          )}
          <AddVoicemailButton clientId={clientId} client={client} onAdded={() => load()} />
          <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white gap-1" onClick={() => { setResendOf(null); setShowForm(true); }}>
            <Plus className="h-3.5 w-3.5" /> Log Communication
          </Button>
        </div>
      </div>

      {showForm && (
        <div id="comms-log-form">
        <LogForm key={resendOf?.id || "new"} clientId={clientId} client={client} resendOf={resendOf}
          onSave={() => { setShowForm(false); setResendOf(null); load(); }} onCancel={() => { setShowForm(false); setResendOf(null); }} />
        </div>
      )}

      {loading && <div className="text-center py-10 text-muted-foreground text-sm">Loading...</div>}

      {!loading && filtered.length === 0 && (
        <div className="text-center py-12 text-muted-foreground">
          <MessageSquare className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm">No communications logged yet.</p>
          <p className="text-xs mt-1">Emails and SMS sent from this app are recorded automatically.</p>
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <div className="space-y-2">
          {filtered.map(log => {
            const Icon = CHANNEL_ICONS[log.channel] || FileText;
            const color = CHANNEL_COLORS[log.channel] || CHANNEL_COLORS.Other;
            const isExpanded = expandedBody[log.id];
            const isReassigning = reassigningId === log.id;
            const isEditing = editingId === log.id;
            const bodyLong = log.body && log.body.length > 200;
            const canMakeTicket = log.channel === "Email" || log.channel === "SMS";

            return (
              <div key={log.id} className={`bg-card border rounded-lg p-4 hover:bg-muted/30 transition-colors duration-1000 ${fresh[log.id] ? "border-blue-400 ring-2 ring-blue-400/30" : "border-border"}`}>
                <div className="flex items-start gap-3">
                  <div className={`flex-shrink-0 w-8 h-8 rounded-lg border flex items-center justify-center ${color}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${color}`}>
                        {log.direction === "Inbound" ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                        {log.direction}
                      </span>
                      <span className="text-xs font-semibold text-foreground">{log.channel}</span>
                      {(log.channel === "SMS" || log.channel === "Email") && log.direction === "Outbound" && log.delivery_status && log.delivery_status !== "failed" && (
                        <span title={log.delivery_status === "failed" ? log.delivery_error : log.delivery_status === "waiting" ? "Handed to the business mobile; it changes once the phone sends it" : ""}
                          className={`text-[11px] px-1.5 py-0.5 rounded border ${log.delivery_status === "delivered" || log.delivery_status === "sent" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : log.delivery_status === "failed" ? "bg-red-50 text-red-700 border-red-200" : "bg-amber-50 text-amber-700 border-amber-200"}`}>
                          {{ waiting: "Waiting for the phone", sent: "Sent", delivered: "Delivered", failed: "Failed" }[log.delivery_status]}
                        </span>
                      )}
                      {isFailedSend(log) && (
                        <span className={`text-[11px] px-1.5 py-0.5 rounded border ${log.resent_at ? "bg-slate-100 text-slate-600 border-slate-300" : "bg-red-50 text-red-700 border-red-200"}`}>
                          {log.resent_at ? "Failed · resent" : "Failed"}
                        </span>
                      )}
                      {log.retry_of && <span className="text-[11px] px-1.5 py-0.5 rounded border bg-blue-50 text-blue-700 border-blue-200">Resend</span>}
                      {log.source === "Manual" && log.direction === "Outbound" && (log.channel === "SMS" || log.channel === "Email") && (
                        <span title="Added with Save Log: this was recorded as a note and never sent to the client" className="text-[11px] px-1.5 py-0.5 rounded border bg-slate-100 text-slate-600 border-slate-300">Logged only, not sent</span>
                      )}
                      {log.contact_name && <span className="text-xs text-muted-foreground">· {log.contact_name}</span>}
                      {log.source && log.source !== "Manual" && (
                        <span className={`text-xs px-1.5 py-0.5 rounded border ${log.source.includes('unmatched') ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-purple-50 text-purple-600 border-purple-200'}`}>
                          {log.source}
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground ml-auto">{fmt(log.sent_at)}</span>
                    </div>
                    {log.subject && <p className="text-sm font-medium text-foreground mt-1">{log.subject}</p>}
                    {log.recipient && (log.channel === "Email") && <p className="text-xs text-muted-foreground">To: {log.recipient}</p>}
                    {isFailedSend(log) && (
                      <div className={`mt-1.5 rounded-md border px-2.5 py-1.5 text-xs flex items-start gap-2 ${log.resent_at ? "border-border text-muted-foreground" : "border-red-200 bg-red-50 text-red-700"}`}>
                        <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                        <span className="flex-1">
                          {log.resent_at ? `Resent ${fmt(log.resent_at)}${log.resent_by ? ` by ${log.resent_by}` : ""}. ` : "Not delivered. "}
                          {log.delivery_error && <>Reason: {log.delivery_error}</>}
                        </span>
                        {!log.resent_at && (
                          <button onClick={() => { setResendOf(log); setShowForm(true); setTimeout(() => document.getElementById("comms-log-form")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); }}
                            className="shrink-0 inline-flex items-center gap-1 font-medium text-red-700 hover:underline">
                            <RotateCw className="h-3 w-3" /> Resend
                          </button>
                        )}
                      </div>
                    )}
                    {log.body && (
                      <div className="mt-0.5">
                        <p className={`text-sm text-muted-foreground whitespace-pre-wrap ${!isExpanded && bodyLong ? "line-clamp-3" : ""}`}>
                          {log.body}
                        </p>
                        {bodyLong && (
                          <button onClick={() => setExpandedBody(s => ({ ...s, [log.id]: !s[log.id] }))}
                            className="text-xs text-blue-600 hover:underline flex items-center gap-0.5 mt-0.5">
                            {isExpanded ? <><ChevronUp className="h-3 w-3" /> Show less</> : <><ChevronDown className="h-3 w-3" /> Show more</>}
                          </button>
                        )}
                      </div>
                    )}
                    {log.channel === "Voicemail" && !log.voicemail_file_uri && (
                      <VoicemailListenButton text={log.body} logId={log.id} clearedAt={log.voicemail_cleared_at} clearedBy={log.voicemail_cleared_by}
                        onChange={(patch) => setLogs(prev => prev.map(l => l.id === log.id ? { ...l, ...patch } : l))} />
                    )}
                    {log.voicemail_file_uri && (
                      <VoicemailPlayer logId={log.id} transcriptStatus={log.transcript_status}
                        onTranscribed={(text) => setLogs(prev => prev.map(l => l.id === log.id ? { ...l, transcript: text, transcript_status: "done", body: text } : l))} />
                    )}
                    {log.voicemail_file_uri && log.transcript_status === "failed" && log.transcript_error && (
                      <p className="text-xs text-amber-600 mt-1">Not transcribed: {log.transcript_error}</p>
                    )}
                    {log.sent_by && <p className="text-xs text-muted-foreground mt-1">By: {log.sent_by}</p>}
                    {(log.recording_url || log.call_duration > 0) && (
                      <div className="flex items-center gap-3 mt-2 pt-2 border-t border-border">
                        {log.call_duration > 0 && (
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {Math.floor(log.call_duration / 60)}m {log.call_duration % 60}s
                          </span>
                        )}
                        {log.recording_url && (
                          <a href={log.recording_url} target="_blank" rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-800 bg-blue-50 border border-blue-200 rounded-md px-2.5 py-1 hover:bg-blue-100 transition-colors">
                            <PlayCircle className="h-3.5 w-3.5" /> Play Recording
                          </a>
                        )}
                      </div>
                    )}

                    {/* Action buttons */}
                    {!isReassigning && !isEditing && (
                      <div className="flex flex-wrap items-center gap-3 mt-2">
                        {isAutoEmail(log) && (
                          <button onClick={() => setReassigningId(log.id)}
                            className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                            <UserPlus className="h-3 w-3" /> Reassign
                          </button>
                        )}
                        {isFailedSend(log) && (
                          <button onClick={() => { setResendOf(log); setShowForm(true); setTimeout(() => document.getElementById("comms-log-form")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); }}
                            className="text-xs text-red-600 hover:underline flex items-center gap-1">
                            <RotateCw className="h-3 w-3" /> {log.resent_at ? "Resend again" : "Resend"}
                          </button>
                        )}
                        <button onClick={() => { setEditingId(log.id); setReassigningId(null); }}
                          className="text-xs text-amber-600 hover:underline flex items-center gap-1">
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        {canMakeTicket && (
                          <button
                            onClick={() => createTicketFromComms(log)}
                            disabled={creatingTicketId === log.id}
                            className="text-xs text-green-600 hover:underline flex items-center gap-1 disabled:opacity-50">
                            <TicketCheck className="h-3 w-3" />
                            {creatingTicketId === log.id ? "Creating..." : "New Ticket"}
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            onClick={() => deleteLog(log.id)}
                            disabled={deletingId === log.id}
                            className="text-xs text-red-600 hover:underline flex items-center gap-1 disabled:opacity-50">
                            <Trash2 className="h-3 w-3" />
                            {deletingId === log.id ? "Deleting..." : "Delete"}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Inline reassign panel */}
                    {isReassigning && (
                      <ReassignPanel
                        log={log}
                        onDone={() => { setReassigningId(null); load(); }}
                      />
                    )}

                    {/* Inline edit panel */}
                    {isEditing && (
                      <EditPanel
                        log={log}
                        onDone={() => { setEditingId(null); load(); }}
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
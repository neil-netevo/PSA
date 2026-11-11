import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Save, Moon, MessageSquare, Mail, Trash2, RefreshCw, Clock, Send, Pencil, X, Check } from "lucide-react";

export default function QuietHoursSettings() {
  const [enabled, setEnabled] = useState(false);
  const [quietFrom, setQuietFrom] = useState("22:00");
  const [quietUntil, setQuietUntil] = useState("06:00");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [existingRecords, setExistingRecords] = useState({});
  const [queue, setQueue] = useState([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [channelFilter, setChannelFilter] = useState("all");
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);

  const loadQueue = async () => {
    setLoadingQueue(true);
    try {
      // Pending, plus ones that failed in the last 7 days (so a failure is never silent).
      const filter = { status: { $in: ["pending", "failed"] }, ...(channelFilter === "all" ? {} : { channel: channelFilter }) };
      const msgs = await base44.entities.ScheduledMessage.filter(filter, "send_after", 200);
      const weekAgo = Date.now() - 7 * 864e5;
      setQueue(msgs.filter(m => m.status === "pending" || new Date(m.updated_date || m.send_after).getTime() > weekAgo));
    } catch {
      setQueue([]);
    }
    setLoadingQueue(false);
  };

  useEffect(() => {
    base44.entities.AppSetting.filter({ category: "quiet_hours" }).then(settings => {
      const map = {};
      settings.forEach(s => { map[s.key] = s; });
      setExistingRecords(map);
      setEnabled(map["quiet_hours_enabled"]?.value === "true");
      if (map["quiet_hours_from"]?.value) setQuietFrom(map["quiet_hours_from"].value);
      if (map["quiet_hours_until"]?.value) setQuietUntil(map["quiet_hours_until"].value);
    }).catch(() => {});
    loadQueue();
  }, []);

  useEffect(() => { loadQueue(); }, [channelFilter]);

  const cancelQueued = async (id) => {
    if (!confirm("Cancel this queued message? It will not be sent.")) return;
    await base44.entities.ScheduledMessage.delete(id);
    loadQueue();
  };

  const sendNow = async (msg) => {
    if (!confirm("Send this queued message now?")) return;
    try {
      const { _target_function: fn, ...payload } = msg.payload || {};
      const target = fn || (msg.channel === "email" ? "sendTicketEmail" : "sendTicketSMS");
      // _skip_quiet_hours: send now rather than queue it again.
      const res = await base44.functions.invoke(target, { ...payload, _skip_quiet_hours: true });
      if (res?.data?.success === false || res?.data?.queued) throw new Error(res.data.error || "it was queued again");
      await base44.entities.ScheduledMessage.update(msg.id, { status: "sent", sent_at: new Date().toISOString(), error: null });
    } catch (err) {
      const reason = err?.response?.data?.error || err.message || "unknown error";
      await base44.entities.ScheduledMessage.update(msg.id, { status: "failed", error: reason }).catch(() => {});
      alert("Failed to send: " + reason);
    }
    loadQueue();
  };

  const formatLondon = (iso) => {
    if (!iso) return "—";
    return new Date(iso).toLocaleString("en-GB", {
      timeZone: "Europe/London", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
    });
  };

  const previewMessage = (msg) => {
    const p = msg.payload || {};
    if (msg.channel === "email") {
      const subj = p.subject ? `Subject: ${p.subject}` : "";
      const bdy = p.body || "";
      return [subj, bdy].filter(Boolean).join("\n");
    }
    return p.message || p.body || p.content || p.text || JSON.stringify(p).slice(0, 120);
  };

  const previewRecipient = (msg) => {
    const p = msg.payload || {};
    return p.to || p.phone || p.recipient || p.mobile || "—";
  };

  const startEdit = (msg) => {
    const p = msg.payload || {};
    setEditingId(msg.id);
    setEditForm({
      to: p.to || "",
      subject: p.subject || "",
      message: p.message || p.body || "",
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm({});
  };

  const saveEdit = async (msg) => {
    setSavingEdit(true);
    try {
      const p = { ...(msg.payload || {}) };
      if (editForm.to !== undefined) p.to = editForm.to;
      if (msg.channel === "email") {
        p.subject = editForm.subject;
        p.body = editForm.message;
      } else {
        p.message = editForm.message;
      }
      await base44.entities.ScheduledMessage.update(msg.id, { payload: p });
      setEditingId(null);
      setEditForm({});
      loadQueue();
    } catch (err) {
      alert("Failed to save: " + (err.message || "unknown error"));
    }
    setSavingEdit(false);
  };

  const upsert = async (key, value) => {
    if (existingRecords[key]) {
      await base44.entities.AppSetting.update(existingRecords[key].id, { value });
    } else {
      const created = await base44.entities.AppSetting.create({ key, value, category: "quiet_hours" });
      setExistingRecords(prev => ({ ...prev, [key]: created }));
    }
  };

  const handleSave = async () => {
    setSaving(true);
    await upsert("quiet_hours_enabled", String(enabled));
    await upsert("quiet_hours_from", quietFrom);
    await upsert("quiet_hours_until", quietUntil);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="max-w-lg space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground mb-1 flex items-center gap-2">
          <Moon className="h-5 w-5 text-primary" /> Quiet Hours
        </h2>
        <p className="text-sm text-muted-foreground mb-5">
          When enabled, emails and SMS sent outside working hours are queued and automatically delivered at the start of the next working morning.
        </p>
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-5">
        {/* Toggle */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-foreground">Enable Quiet Hours</p>
            <p className="text-xs text-muted-foreground mt-0.5">Queue messages sent after the quiet-hours start time</p>
          </div>
          <button
            onClick={() => setEnabled(e => !e)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${enabled ? "bg-primary" : "bg-muted"}`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-6" : "translate-x-1"}`} />
          </button>
        </div>

        {enabled && (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Quiet from</label>
              <Input type="time" value={quietFrom} onChange={e => setQuietFrom(e.target.value)} className="bg-background" />
              <p className="text-xs text-muted-foreground mt-1">Messages sent at or after this time are queued</p>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Send from (next working day)</label>
              <Input type="time" value={quietUntil} onChange={e => setQuietUntil(e.target.value)} className="bg-background" />
              <p className="text-xs text-muted-foreground mt-1">Queued messages are released at this time</p>
            </div>
          </div>
        )}

        {enabled && (
          <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
            <p className="text-xs text-blue-700 dark:text-blue-300">
              <strong>How it works:</strong> Any email or SMS triggered after <strong>{quietFrom}</strong> will be queued. 
              A background job runs every 5 minutes and dispatches queued messages once the clock reaches <strong>{quietUntil}</strong> the next working day.
            </p>
          </div>
        )}
      </div>

      <Button onClick={handleSave} disabled={saving} className="gap-1.5">
        <Save className="h-4 w-4" />
        {saving ? "Saving..." : saved ? "Saved ✓" : "Save Quiet Hours"}
      </Button>

      {/* Queued Messages */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-border flex-wrap gap-2">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Clock className="h-4 w-4 text-primary" /> Queued Messages
            <span className="text-xs font-normal text-muted-foreground">({queue.filter(m => m.status === "pending").length} pending{queue.some(m => m.status === "failed") ? `, ${queue.filter(m => m.status === "failed").length} failed` : ""})</span>
          </h3>
          <div className="flex items-center gap-2">
            <div className="flex border border-border rounded-md overflow-hidden">
              {["sms", "email", "all"].map(ch => (
                <button key={ch} onClick={() => setChannelFilter(ch)}
                  className={`px-3 py-1 text-xs capitalize transition-colors ${channelFilter === ch ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-muted"}`}>
                  {ch === "sms" ? "SMS" : ch === "email" ? "Email" : "All"}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={loadQueue} disabled={loadingQueue} className="gap-1.5">
              <RefreshCw className={`h-3.5 w-3.5 ${loadingQueue ? "animate-spin" : ""}`} /> Refresh
            </Button>
          </div>
        </div>

        {queue.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            {loadingQueue ? "Loading..." : "No queued messages."}
          </p>
        ) : (
          <div className="divide-y divide-border max-h-96 overflow-y-auto">
            {queue.map(msg => (
              <div key={msg.id} className="p-3 hover:bg-muted/40">
                {editingId === msg.id ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      {msg.channel === "sms"
                        ? <MessageSquare className="h-4 w-4 text-green-600" />
                        : <Mail className="h-4 w-4 text-blue-600" />}
                      <span className="text-xs font-medium text-muted-foreground">Editing queued {msg.channel === "sms" ? "SMS" : "Email"}</span>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-muted-foreground block mb-1">Recipient</label>
                      <Input
                        value={editForm.to || ""}
                        onChange={e => setEditForm(f => ({ ...f, to: e.target.value }))}
                        className="h-8 text-sm"
                        placeholder={msg.channel === "sms" ? "Phone number" : "Email address"}
                      />
                    </div>
                    {msg.channel === "email" && (
                      <div>
                        <label className="text-xs font-medium text-muted-foreground block mb-1">Subject</label>
                        <Input
                          value={editForm.subject || ""}
                          onChange={e => setEditForm(f => ({ ...f, subject: e.target.value }))}
                          className="h-8 text-sm"
                        />
                      </div>
                    )}
                    <div>
                      <label className="text-xs font-medium text-muted-foreground block mb-1">{msg.channel === "sms" ? "Message" : "Body"}</label>
                      <textarea
                        value={editForm.message || ""}
                        onChange={e => setEditForm(f => ({ ...f, message: e.target.value }))}
                        rows={5}
                        className="w-full bg-background border border-input text-foreground text-sm rounded-md px-3 py-2 resize-y focus:outline-none focus:ring-1 focus:ring-ring"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Button size="sm" onClick={() => saveEdit(msg)} disabled={savingEdit} className="gap-1.5 h-7 text-xs">
                        {savingEdit ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                        {savingEdit ? "Saving..." : "Save"}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={cancelEdit} className="h-7 text-xs gap-1.5">
                        <X className="h-3 w-3" /> Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 mt-0.5">
                      {msg.channel === "sms"
                        ? <MessageSquare className="h-4 w-4 text-green-600" />
                        : <Mail className="h-4 w-4 text-blue-600" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-sm font-medium text-foreground">{previewRecipient(msg)}</span>
                        <span className="text-xs text-muted-foreground">· queued by {msg.queued_by || "system"}</span>
                      </div>
                      <p className="text-sm text-muted-foreground line-clamp-2 break-words">{previewMessage(msg)}</p>
                      {msg.status === "failed" ? (
                        <p className="text-xs text-red-600 mt-1 break-words">Failed: {msg.error || "unknown error"}</p>
                      ) : (
                        <p className={`text-xs mt-1 flex items-center gap-1 ${new Date(msg.send_after) < Date.now() - 15 * 60000 ? "text-red-600" : "text-amber-600"}`}>
                          <Clock className="h-3 w-3" /> Sends after {formatLondon(msg.send_after)}
                          {new Date(msg.send_after) < Date.now() - 15 * 60000 && " — overdue, check the server's scheduler"}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => sendNow(msg)} title="Send now">
                        <Send className="h-3 w-3" /> {msg.status === "failed" ? "Retry" : "Send"}
                      </Button>
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-blue-500" onClick={() => startEdit(msg)} title="Edit">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-red-500" onClick={() => cancelQueued(msg.id)} title="Cancel">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Mail, Phone, MessageSquare, Users, FileText, Plus, ArrowDownLeft, ArrowUpRight, X, PlayCircle, Clock, UserPlus, ChevronDown, ChevronUp, Search } from "lucide-react";

const CHANNEL_ICONS = {
  Email: Mail,
  SMS: MessageSquare,
  "Phone Call": Phone,
  Letter: FileText,
  "In Person": Users,
  Other: FileText,
};

const CHANNEL_COLORS = {
  Email: "text-blue-600 bg-blue-50 border-blue-200",
  SMS: "text-green-600 bg-green-50 border-green-200",
  "Phone Call": "text-orange-600 bg-orange-50 border-orange-200",
  Letter: "text-purple-600 bg-purple-50 border-purple-200",
  "In Person": "text-teal-600 bg-teal-50 border-teal-200",
  Other: "text-slate-600 bg-slate-50 border-slate-200",
};

const sel = "w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2";

/* ── Reassign Panel ── */
function ReassignPanel({ log, onDone }) {
  const [allClients, setAllClients] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedClient, setSelectedClient] = useState(null);
  const [openTickets, setOpenTickets] = useState([]);
  const [selectedTicketId, setSelectedTicketId] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [showNewClient, setShowNewClient] = useState(false);
  const [newClientName, setNewClientName] = useState("");
  const [newClientEmail, setNewClientEmail] = useState("");
  const [newClientPhone, setNewClientPhone] = useState("");
  const [creatingClient, setCreatingClient] = useState(false);

  useEffect(() => {
    base44.entities.Client.list('company_name', 2000).then(setAllClients).catch(() => {});
  }, []);

  const results = search.trim()
    ? allClients.filter(c => {
        const q = search.toLowerCase();
        return (
          c.company_name?.toLowerCase().includes(q) ||
          c.first_name?.toLowerCase().includes(q) ||
          c.last_name?.toLowerCase().includes(q) ||
          c.email?.toLowerCase().includes(q) ||
          c.phone?.includes(q) ||
          c.mobile?.includes(q)
        );
      }).slice(0, 8)
    : [];

  const selectClient = async (client) => {
    setSelectedClient(client);
    setSearch(client.company_name);
    setSelectedTicketId("");
    setLoadingTickets(true);
    try {
      const tickets = await base44.entities.Ticket.filter({ client_id: client.id });
      const open = tickets.filter(t => !['Closed', 'Resolved', 'Cancelled', 'Complete', 'Completed'].includes(t.status));
      setOpenTickets(open);
    } catch {}
    setLoadingTickets(false);
  };

  const createNewClient = async () => {
    if (!newClientName.trim()) return;
    setCreatingClient(true);
    const client = await base44.entities.Client.create({
      company_name: newClientName.trim(),
      email: newClientEmail.trim() || undefined,
      phone: newClientPhone.trim() || undefined,
      client_type: 'Retail',
      status: 'Active',
    });
    setAllClients(prev => [...prev, client]);
    await selectClient(client);
    setShowNewClient(false);
    setCreatingClient(false);
  };

  const save = async () => {
    if (!selectedClient) return;
    setSaving(true);
    const updates = {
      client_id: selectedClient.id,
      related_entity_type: selectedTicketId ? 'Ticket' : log.related_entity_type,
      related_entity_id: selectedTicketId || log.related_entity_id,
    };
    await base44.entities.ClientCommsLog.update(log.id, updates);

    // If a ticket was selected, also add a ticket note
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

      {/* Client search */}
      <div className="relative">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <input
            value={search}
            onChange={e => { setSearch(e.target.value); setSelectedClient(null); }}
            placeholder="Search clients by name, email, phone..."
            className="w-full rounded-md bg-background border border-input text-foreground text-xs pl-8 pr-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
        {results.length > 0 && !selectedClient && (
          <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-md shadow-lg z-50 max-h-48 overflow-y-auto">
            {results.map(c => (
              <button key={c.id} onClick={() => selectClient(c)}
                className="w-full text-left px-3 py-2 hover:bg-muted border-b border-border last:border-0 transition-colors">
                <p className="text-xs font-medium text-foreground">{c.company_name}</p>
                <p className="text-[10px] text-muted-foreground">
                  {[c.first_name, c.last_name].filter(Boolean).join(' ')}
                  {c.email ? ` · ${c.email}` : ''}
                  {c.phone ? ` · ${c.phone}` : ''}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Add new client */}
      <button onClick={() => setShowNewClient(v => !v)}
        className="text-xs text-blue-600 hover:underline flex items-center gap-1">
        <Plus className="h-3 w-3" /> Create new client
      </button>

      {showNewClient && (
        <div className="bg-muted/40 rounded-lg p-3 space-y-2 border border-border">
          <p className="text-xs font-medium text-foreground">New Client Details</p>
          <input value={newClientName} onChange={e => setNewClientName(e.target.value)} placeholder="Company / Name *"
            className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring" />
          <input value={newClientEmail} onChange={e => setNewClientEmail(e.target.value)} placeholder="Email"
            className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring" />
          <input value={newClientPhone} onChange={e => setNewClientPhone(e.target.value)} placeholder="Phone"
            className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring" />
          <Button size="sm" className="h-7 text-xs bg-green-600 hover:bg-green-700" onClick={createNewClient} disabled={creatingClient || !newClientName.trim()}>
            {creatingClient ? "Creating..." : "Create & Select"}
          </Button>
        </div>
      )}

      {/* Ticket picker — shown once a client is selected */}
      {selectedClient && (
        <div>
          <p className="text-xs text-muted-foreground mb-1.5">
            Selected: <strong className="text-foreground">{selectedClient.company_name}</strong>
          </p>
          {loadingTickets ? (
            <p className="text-xs text-muted-foreground italic">Loading open tickets...</p>
          ) : openTickets.length > 0 ? (
            <div>
              <p className="text-xs text-muted-foreground mb-1">Link to open ticket (optional):</p>
              <select value={selectedTicketId} onChange={e => setSelectedTicketId(e.target.value)}
                className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                <option value="">— No ticket, just reassign client —</option>
                {openTickets.map(t => (
                  <option key={t.id} value={t.id}>
                    #{t.ticket_number} — {t.title} ({t.status})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <p className="text-xs text-amber-600 italic">No open tickets for this client.</p>
          )}
        </div>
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

/* ── Log form ── */
function LogForm({ clientId, onSave, onCancel }) {
  const [form, setForm] = useState({
    channel: "Email",
    direction: "Outbound",
    subject: "",
    body: "",
    contact_name: "",
    sent_at: new Date().toISOString().slice(0, 16),
    related_entity_type: "None",
    related_entity_id: "",
    source: "Manual",
  });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.subject && !form.body) return alert("Please enter a subject or message.");
    setSaving(true);
    await base44.entities.ClientCommsLog.create({ ...form, client_id: clientId, sent_at: new Date(form.sent_at).toISOString() });
    setSaving(false);
    onSave();
  };

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">Log Communication</h3>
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
      <div>
        <label className="text-xs text-muted-foreground mb-1 block">Subject / Summary</label>
        <Input value={form.subject} onChange={e => set("subject", e.target.value)} placeholder="Brief summary..." className="text-sm" />
      </div>
      <div>
        <label className="text-xs text-muted-foreground mb-1 block">Notes / Message</label>
        <textarea value={form.body} onChange={e => set("body", e.target.value)} rows={3} placeholder="Full details..."
          className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onCancel}>Cancel</Button>
        <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={save} disabled={saving}>
          {saving ? "Saving..." : "Save Log"}
        </Button>
      </div>
    </div>
  );
}

export default function ClientCommsLogTab({ clientId }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [channelFilter, setChannelFilter] = useState("All");
  const [expandedBody, setExpandedBody] = useState({});
  const [reassigningId, setReassigningId] = useState(null);

  const load = async () => {
    setLoading(true);
    const data = await base44.entities.ClientCommsLog.filter({ client_id: clientId }, "-sent_at", 200);
    setLogs(data);
    setLoading(false);
  };

  useEffect(() => { load(); }, [clientId]);

  const filtered = channelFilter === "All" ? logs : logs.filter(l => l.channel === channelFilter);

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
          {["All", "Email", "SMS", "Phone Call", "Letter", "In Person", "Other"].map(ch => (
            <button key={ch} onClick={() => setChannelFilter(ch)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${channelFilter === ch ? "bg-blue-600 text-white border-blue-600" : "bg-background text-muted-foreground border-border hover:border-blue-300 hover:text-blue-600"}`}>
              {ch}
            </button>
          ))}
        </div>
        <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white gap-1" onClick={() => setShowForm(true)}>
          <Plus className="h-3.5 w-3.5" /> Log Communication
        </Button>
      </div>

      {showForm && (
        <LogForm clientId={clientId} onSave={() => { setShowForm(false); load(); }} onCancel={() => setShowForm(false)} />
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
            const bodyLong = log.body && log.body.length > 200;

            return (
              <div key={log.id} className="bg-card border border-border rounded-lg p-4 hover:bg-muted/30 transition-colors">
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
                      {log.contact_name && <span className="text-xs text-muted-foreground">· {log.contact_name}</span>}
                      {log.source && log.source !== "Manual" && (
                        <span className={`text-xs px-1.5 py-0.5 rounded border ${log.source.includes('unmatched') ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-purple-50 text-purple-600 border-purple-200'}`}>
                          {log.source}
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground ml-auto">{fmt(log.sent_at)}</span>
                    </div>
                    {log.subject && <p className="text-sm font-medium text-foreground mt-1">{log.subject}</p>}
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

                    {/* Reassign button — always shown for inbound auto-emails */}
                    {isAutoEmail(log) && !isReassigning && (
                      <button onClick={() => setReassigningId(log.id)}
                        className="mt-2 text-xs text-blue-600 hover:underline flex items-center gap-1">
                        <UserPlus className="h-3 w-3" /> Reassign to different client / ticket
                      </button>
                    )}

                    {/* Inline reassign panel */}
                    {isReassigning && (
                      <ReassignPanel
                        log={log}
                        onDone={() => { setReassigningId(null); load(); }}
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
import { useState, useEffect } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ArrowLeft, User, Phone, Mail, MapPin, FileText, Shield, Monitor,
  CheckCircle2, Wifi, ShieldCheck, Database, Wrench, Settings2, Globe,
  AlertTriangle, Clock, Save, Loader2, Zap, ChevronRight,
  CheckCircle, Circle, Info, ClipboardList, AlertCircle,
  Lock, MessageSquare, Mail as MailIcon, Send, Trash2, ExternalLink
} from "lucide-react";

const WORKSHOP_STATUSES = ["Awaiting Device", "In Diagnosis", "Awaiting Parts", "Repair in Progress", "QC Testing", "Ready for Collection"];
const RMM_STATUSES = ["New", "Assigned", "Waiting on Client", "Escalated", "Resolved"];
const PRIORITY_COLORS = { Critical: "red", High: "orange", Medium: "yellow", Low: "blue" };

const SERVICE_ICONS = [
  { key: "is_monitored",     label: "RMM",     icon: Wifi,        color: "text-blue-400" },
  { key: "managed_security", label: "Security", icon: ShieldCheck, color: "text-red-400" },
  { key: "managed_backup",   label: "Backup",   icon: Database,    color: "text-green-400" },
  { key: "auto_patching",    label: "Patching", icon: Wrench,      color: "text-orange-400" },
  { key: "managed_scripts",  label: "Scripts",  icon: Settings2,   color: "text-purple-400" },
  { key: "managed_policies", label: "Policies", icon: Globe,       color: "text-cyan-400" },
];

const TYPE_CONFIG = {
  private: { label: "Private", icon: Lock, color: "text-slate-400", bg: "bg-slate-800/60 border-slate-700", badge: "bg-slate-700 text-slate-300" },
  public:  { label: "Public",  icon: Globe, color: "text-blue-400", bg: "bg-blue-900/20 border-blue-700/30", badge: "bg-blue-600/30 text-blue-300" },
  sms:     { label: "SMS",     icon: MessageSquare, color: "text-amber-400", bg: "bg-amber-900/20 border-amber-700/30", badge: "bg-amber-600/30 text-amber-300" },
  email:   { label: "Email",   icon: MailIcon, color: "text-purple-400", bg: "bg-purple-900/20 border-purple-700/30", badge: "bg-purple-600/30 text-purple-300" },
};

/* ─── Left Sidebar ─────────────────────────────── */
function ClientPanel({ client, contracts, assets, slaPolicy, ticketPriority }) {
  if (!client) return (
    <div className="text-xs text-slate-500 p-3 bg-slate-800 rounded-lg">No client linked.</div>
  );

  const priorityKey = { Critical: "resolution_time_critical", High: "resolution_time_high", Medium: "resolution_time_medium", Low: "resolution_time_low" };
  const responseKey = { Critical: "response_time_critical", High: "response_time_high", Medium: "response_time_medium", Low: "response_time_low" };
  const resolutionHrs = slaPolicy?.[priorityKey[ticketPriority] || "resolution_time_medium"];
  const responseHrs = slaPolicy?.[responseKey[ticketPriority] || "response_time_medium"];

  return (
    <div className="space-y-3">
      {/* Client Info */}
      <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 space-y-2">
        <div className="flex items-center gap-2 border-b border-slate-700 pb-2 mb-2">
          <User className="h-4 w-4 text-blue-400" />
          <Link to={`/clients/${client.id}`} className="text-sm font-semibold text-white hover:text-blue-400 truncate">{client.company_name}</Link>
          {client.client_type && <span className="ml-auto text-xs px-1.5 py-0.5 rounded bg-slate-700 text-slate-300">{client.client_type}</span>}
        </div>
        {(client.first_name || client.last_name) && (
          <div className="flex items-center gap-1.5 text-xs text-slate-300">
            <User className="h-3 w-3 text-slate-500" />
            {client.first_name} {client.last_name}
          </div>
        )}
        {client.phone && (
          <div className="flex items-center gap-1.5 text-xs text-slate-300">
            <Phone className="h-3 w-3 text-slate-500" /> {client.phone}
          </div>
        )}
        {client.mobile && (
          <div className="flex items-center gap-1.5 text-xs text-slate-300">
            <Phone className="h-3 w-3 text-slate-500" /> {client.mobile} <span className="text-slate-500">(mobile)</span>
          </div>
        )}
        {client.email && (
          <div className="flex items-center gap-1.5 text-xs text-slate-300">
            <Mail className="h-3 w-3 text-slate-500" /> {client.email}
          </div>
        )}
        {(client.address_line1 || client.city) && (
          <div className="flex items-start gap-1.5 text-xs text-slate-400">
            <MapPin className="h-3 w-3 text-slate-500 mt-0.5 flex-shrink-0" />
            <span>{[client.address_line1, client.city, client.postcode].filter(Boolean).join(", ")}</span>
          </div>
        )}
        {client.notes && <p className="text-xs text-slate-500 border-t border-slate-700 pt-2 mt-1">{client.notes}</p>}
      </div>

      {/* Contracts */}
      {contracts.length > 0 && (
        <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-1">
            <FileText className="h-3.5 w-3.5 text-blue-400" /> Active Contracts
          </div>
          {contracts.map(c => (
            <div key={c.id} className="bg-slate-700/50 rounded px-2 py-1.5">
              <p className="text-xs font-medium text-white">{c.title}</p>
              <div className="flex items-center justify-between mt-0.5">
                {c.billing_cycle && <span className="text-xs text-slate-400">{c.billing_cycle}</span>}
                {c.end_date && (
                  <span className={`text-xs ${new Date(c.end_date) < new Date() ? "text-red-400" : "text-slate-400"}`}>
                    Exp {new Date(c.end_date).toLocaleDateString("en-GB")}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SLA */}
      {slaPolicy && (
        <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-1">
            <Shield className="h-3.5 w-3.5 text-purple-400" /> SLA: {slaPolicy.name}
          </div>
          <div className="grid grid-cols-2 gap-1 text-xs">
            <div className="bg-slate-700/50 rounded px-2 py-1">
              <span className="text-slate-400 block">Response</span>
              <span className="text-white font-medium">{responseHrs ? `${responseHrs}h` : "—"}</span>
            </div>
            <div className="bg-slate-700/50 rounded px-2 py-1">
              <span className="text-slate-400 block">Resolution</span>
              <span className="text-white font-medium">{resolutionHrs ? `${resolutionHrs}h` : "—"}</span>
            </div>
          </div>
        </div>
      )}

      {/* Managed Devices */}
      {assets.length > 0 && (
        <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-1">
            <Monitor className="h-3.5 w-3.5 text-cyan-400" /> Devices ({assets.length})
          </div>
          <div className="space-y-1.5">
            {assets.map(a => (
              <div key={a.id} className={`rounded px-2 py-1.5 border ${a.is_monitored ? "bg-blue-500/10 border-blue-500/20" : "bg-slate-700/40 border-slate-600"}`}>
                <div className="flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white truncate">{a.name}</p>
                    <p className="text-xs text-slate-500">{a.asset_type}</p>
                  </div>
                  <div className="flex items-center gap-1 ml-1 flex-shrink-0">
                    {SERVICE_ICONS.filter(s => a[s.key]).map(s => (
                      <span key={s.key} title={s.label} className={s.color}>
                        <s.icon className="h-3 w-3" />
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Workflow Panel ─────────────────────────────── */
function WorkflowPanel({ ticketType, currentStep, onStepChange }) {
  const [workflow, setWorkflow] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!ticketType) { setLoading(false); return; }
    base44.entities.WorkflowTemplate.filter({ ticket_type: ticketType, is_active: true })
      .then(ws => { setWorkflow(ws[0] || null); setLoading(false); });
  }, [ticketType]);

  if (loading) return <div className="text-slate-400 text-xs">Loading workflow...</div>;
  if (!workflow?.steps?.length) return (
    <div className="text-slate-400 text-xs bg-slate-800 rounded-lg p-3">No workflow configured for this ticket type.</div>
  );

  const steps = workflow.steps;
  const currentIdx = steps.findIndex(s => s.name === currentStep);

  return (
    <div className="space-y-1.5">
      <p className="text-xs text-slate-400 mb-2">Workflow: <span className="text-slate-300 font-medium">{workflow.name}</span></p>
      {steps.map((step, idx) => {
        const isDone = idx < currentIdx;
        const isCurrent = idx === currentIdx;
        const hasDetails = step.description || step.required_actions?.length || step.notes;
        return (
          <div key={idx} className={`rounded-lg border text-sm ${isCurrent ? "bg-blue-600/20 border-blue-500/40" : isDone ? "bg-green-600/10 border-green-500/20" : "bg-slate-800 border-slate-700"}`}>
            <button onClick={() => onStepChange(step.name)} className="w-full flex items-center gap-2 px-3 py-2 text-left">
              {isDone ? <CheckCircle className="h-4 w-4 text-green-500 flex-shrink-0" /> :
               isCurrent ? <ChevronRight className="h-4 w-4 text-blue-400 flex-shrink-0" /> :
               <Circle className="h-4 w-4 text-slate-600 flex-shrink-0" />}
              <span className={`flex-1 text-xs font-medium ${isCurrent ? "text-blue-300" : isDone ? "text-green-400" : "text-slate-400"}`}>{step.name}</span>
              <span className="text-xs text-slate-600">#{idx + 1}</span>
            </button>
            {(isCurrent || isDone) && hasDetails && (
              <div className="px-3 pb-3 pt-1 border-t border-white/5 space-y-1.5">
                {step.description && <p className="text-xs text-slate-300 flex items-start gap-1.5"><Info className="h-3.5 w-3.5 text-slate-400 flex-shrink-0 mt-0.5" />{step.description}</p>}
                {step.required_actions?.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-slate-400 mb-1 flex items-center gap-1"><ClipboardList className="h-3.5 w-3.5" />Actions</p>
                    <ul className="space-y-0.5 ml-4">
                      {step.required_actions.map((a, i) => <li key={i} className="text-xs text-slate-300 list-disc">{a}</li>)}
                    </ul>
                  </div>
                )}
                {step.notes && <p className="text-xs text-yellow-400/80 bg-yellow-500/10 rounded px-2 py-1 flex items-start gap-1.5"><AlertCircle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />{step.notes}</p>}
              </div>
            )}
          </div>
        );
      })}
      <div className="flex gap-2 pt-1">
        {currentIdx > 0 && (
          <Button size="sm" variant="outline" className="h-7 text-xs border-slate-600 text-slate-300"
            onClick={() => onStepChange(steps[currentIdx - 1].name)}>← Prev</Button>
        )}
        {currentIdx >= 0 && currentIdx < steps.length - 1 && (
          <Button size="sm" className="h-7 text-xs bg-blue-600 hover:bg-blue-700"
            onClick={() => onStepChange(steps[currentIdx + 1].name)}>Next →</Button>
        )}
      </div>
    </div>
  );
}

/* ─── AI Panel ─────────────────────────────── */
function AIPanel({ ticket }) {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const analyse = async () => {
    setLoading(true);
    const res = await base44.integrations.Core.InvokeLLM({
      prompt: `You are an expert IT support technician. Analyse this ticket and provide a concise diagnosis and recommended resolution steps.
Ticket Type: ${ticket.ticket_type}
Priority: ${ticket.priority}
Title: ${ticket.title}
Description: ${ticket.description || "No description"}
Current Status: ${ticket.status}`,
      response_json_schema: {
        type: "object",
        properties: {
          diagnosis: { type: "string" },
          recommended_steps: { type: "array", items: { type: "string" } },
          estimated_time: { type: "string" },
          escalate: { type: "boolean" },
          escalation_reason: { type: "string" }
        }
      }
    });
    setResult(res);
    setLoading(false);
  };

  return (
    <div className="space-y-3">
      {!result && !loading && (
        <Button size="sm" onClick={analyse} className="bg-purple-600 hover:bg-purple-700 gap-1.5 text-xs">
          <Zap className="h-3.5 w-3.5" /> Get AI Recommendation
        </Button>
      )}
      {loading && (
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Analysing ticket...
        </div>
      )}
      {result && (
        <div className="space-y-3">
          <div className="bg-slate-800 border border-purple-500/30 rounded-lg p-3 space-y-2">
            <p className="text-xs font-semibold text-purple-300 flex items-center gap-1.5"><Zap className="h-3.5 w-3.5" />AI Diagnosis</p>
            <p className="text-xs text-slate-300">{result.diagnosis}</p>
          </div>
          {result.recommended_steps?.length > 0 && (
            <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 space-y-1.5">
              <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5"><ClipboardList className="h-3.5 w-3.5 text-blue-400" />Recommended Steps</p>
              <ol className="space-y-1 ml-4">
                {result.recommended_steps.map((s, i) => (
                  <li key={i} className="text-xs text-slate-300 list-decimal">{s}</li>
                ))}
              </ol>
            </div>
          )}
          {result.estimated_time && (
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Clock className="h-3.5 w-3.5" /> Estimated time: <span className="text-white font-medium">{result.estimated_time}</span>
            </div>
          )}
          {result.escalate && (
            <div className="flex items-start gap-1.5 text-xs text-red-300 bg-red-500/10 border border-red-500/20 rounded px-2 py-1.5">
              <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" /> <span><strong>Escalation recommended:</strong> {result.escalation_reason}</span>
            </div>
          )}
          <Button size="sm" variant="outline" onClick={analyse} className="h-7 text-xs border-slate-600 text-slate-300">Re-analyse</Button>
        </div>
      )}
    </div>
  );
}

/* ─── Comms / Logs Panel ─────────────────────────────── */
function CommsPanel({ ticketId, ticket, client }) {
  const [notes, setNotes] = useState([]);
  const [content, setContent] = useState("");
  const [noteType, setNoteType] = useState("private");
  const [recipient, setRecipient] = useState({ name: "", address: "" });
  const [emailSubject, setEmailSubject] = useState("");
  const [contacts, setContacts] = useState([]);
  const [saving, setSaving] = useState(false);
  const [user, setUser] = useState(null);

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
    if (ticketId) base44.entities.TicketNote.filter({ ticket_id: ticketId }, "-created_date").then(setNotes);
  }, [ticketId]);

  useEffect(() => {
    if (client?.id) base44.entities.ClientContact.filter({ client_id: client.id }).then(setContacts).catch(() => {});
    if (noteType === "sms" && client) setRecipient({ name: client.company_name, address: client.mobile || client.phone || "" });
    else if (noteType === "email" && client) {
      setRecipient({ name: client.company_name, address: client.email || "" });
      setEmailSubject(`Re: Ticket ${ticket?.ticket_number || ""} - ${ticket?.title || ""}`);
    }
  }, [noteType, client]);

  const allRecipientOptions = [
    ...(client?.mobile ? [{ label: `${client.company_name} (${client.mobile})`, address: client.mobile, type: "sms" }] : []),
    ...(client?.phone ? [{ label: `${client.company_name} (${client.phone})`, address: client.phone, type: "sms" }] : []),
    ...(client?.email ? [{ label: `${client.company_name} (${client.email})`, address: client.email, type: "email" }] : []),
    ...contacts.flatMap(c => [
      c.mobile ? { label: `${c.first_name} ${c.last_name} (${c.mobile})`, address: c.mobile, type: "sms" } : null,
      c.email ? { label: `${c.first_name} ${c.last_name} (${c.email})`, address: c.email, type: "email" } : null,
    ]).filter(Boolean),
  ];
  const recipientOptions = allRecipientOptions.filter(o => o.type === noteType);

  const send = async () => {
    if (!content.trim()) return;
    setSaving(true);
    const noteData = {
      ticket_id: ticketId,
      content: content.trim(),
      note_type: noteType,
      is_public: noteType !== "private",
      author_name: user?.full_name || user?.email || "Unknown",
      recipient_name: (noteType === "sms" || noteType === "email") ? recipient.name : "",
      recipient_address: (noteType === "sms" || noteType === "email") ? recipient.address : "",
      send_status: "pending",
    };
    const note = await base44.entities.TicketNote.create(noteData);
    if (noteType === "sms" && recipient.address) {
      const r = await base44.functions.invoke("sendTicketSMS", { to: recipient.address, message: content.trim(), ticket_id: ticketId });
      await base44.entities.TicketNote.update(note.id, { send_status: r.data?.error ? "failed" : "sent", send_error: r.data?.error });
      note.send_status = r.data?.error ? "failed" : "sent";
    } else if (noteType === "email" && recipient.address) {
      const r = await base44.functions.invoke("sendTicketEmail", { to: recipient.address, subject: emailSubject, body: content.trim(), ticket_id: ticketId });
      await base44.entities.TicketNote.update(note.id, { send_status: r.data?.error ? "failed" : "sent", send_error: r.data?.error });
      note.send_status = r.data?.error ? "failed" : "sent";
    } else {
      note.send_status = "sent";
    }
    setNotes(prev => [note, ...prev]);
    setContent("");
    setSaving(false);
  };

  const cfg = TYPE_CONFIG[noteType];
  const TypeIcon = cfg.icon;

  return (
    <div className="space-y-3">
      {/* Composer */}
      <div className="bg-slate-800 border border-slate-700 rounded-lg overflow-hidden">
        <div className="flex border-b border-slate-700 bg-slate-900/50">
          {Object.entries(TYPE_CONFIG).map(([k, v]) => {
            const Icon = v.icon;
            return (
              <button key={k} onClick={() => setNoteType(k)}
                className={`flex items-center gap-1 px-3 py-2 text-xs font-medium border-b-2 transition-colors ${noteType === k ? `border-current ${v.color}` : "border-transparent text-slate-500 hover:text-slate-300"}`}>
                <Icon className="h-3 w-3" /> {v.label}
              </button>
            );
          })}
        </div>
        <div className="p-3 space-y-2">
          {noteType === "email" && (
            <input value={emailSubject} onChange={e => setEmailSubject(e.target.value)} placeholder="Subject..."
              className="w-full bg-slate-900 border border-slate-600 text-white text-xs rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-500" />
          )}
          {(noteType === "sms" || noteType === "email") && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">To:</span>
              {recipientOptions.length > 0 ? (
                <select value={recipient.address} onChange={e => { const o = recipientOptions.find(o => o.address === e.target.value); if (o) setRecipient({ name: o.label.split(" (")[0], address: o.address }); }}
                  className="flex-1 bg-slate-900 border border-slate-600 text-white text-xs rounded px-2 py-1.5">
                  <option value="">-- Select --</option>
                  {recipientOptions.map((o, i) => <option key={i} value={o.address}>{o.label}</option>)}
                </select>
              ) : (
                <input value={recipient.address} onChange={e => setRecipient(r => ({ ...r, address: e.target.value }))}
                  placeholder={noteType === "sms" ? "Phone..." : "Email..."}
                  className="flex-1 bg-slate-900 border border-slate-600 text-white text-xs rounded px-2 py-1.5" />
              )}
            </div>
          )}
          <textarea value={content} onChange={e => setContent(e.target.value)}
            placeholder={noteType === "sms" ? "SMS message..." : noteType === "email" ? "Email body..." : "Add a note..."}
            rows={3}
            className="w-full bg-slate-900 border border-slate-600 text-white text-sm rounded px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-blue-500" />
          <div className="flex justify-end">
            <Button size="sm" onClick={send} disabled={saving || !content.trim() || ((noteType === "sms" || noteType === "email") && !recipient.address)}
              className={`h-7 text-xs gap-1 ${noteType === "sms" ? "bg-amber-600 hover:bg-amber-700" : noteType === "email" ? "bg-purple-600 hover:bg-purple-700" : noteType === "public" ? "bg-blue-600 hover:bg-blue-700" : "bg-slate-600 hover:bg-slate-500"}`}>
              <Send className="h-3.5 w-3.5" />
              {saving ? "Sending..." : noteType === "sms" ? "Send SMS" : noteType === "email" ? "Send Email" : noteType === "public" ? "Post Public" : "Add Note"}
            </Button>
          </div>
        </div>
      </div>

      {/* Log */}
      {notes.length === 0 ? (
        <div className="text-center text-slate-500 text-xs py-4">No communications yet.</div>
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
                    {note.recipient_name && <span className="text-xs text-slate-400">→ {note.recipient_name}</span>}
                    <span className="text-xs text-slate-400">{note.author_name}</span>
                    <span className="text-xs text-slate-500">{new Date(note.created_date).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                    {note.send_status === "sent" && <CheckCircle2 className="h-3.5 w-3.5 text-green-400" />}
                    {note.send_status === "failed" && <span className="text-xs text-red-400 flex items-center gap-1"><AlertCircle className="h-3 w-3" />{note.send_error || "Failed"}</span>}
                  </div>
                  <button onClick={async () => { await base44.entities.TicketNote.delete(note.id); setNotes(prev => prev.filter(n => n.id !== note.id)); }}
                    className="text-slate-600 hover:text-red-400 flex-shrink-0">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="text-xs text-slate-200 whitespace-pre-wrap">{note.content}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ─── Main Page ─────────────────────────────── */
export default function TicketDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [ticket, setTicket] = useState(null);
  const [client, setClient] = useState(null);
  const [contracts, setContracts] = useState([]);
  const [assets, setAssets] = useState([]);
  const [slaPolicy, setSlaPolicy] = useState(null);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState("workflow");

  useEffect(() => {
    Promise.all([
      base44.entities.Ticket.filter({ id }),
      base44.entities.Client.list()
    ]).then(async ([tickets, allClients]) => {
      const t = tickets[0];
      setTicket(t);
      setClients(allClients);
      if (t?.client_id) {
        const c = allClients.find(cl => cl.id === t.client_id);
        setClient(c || null);
        if (c) {
          const [conts, ass] = await Promise.all([
            base44.entities.Contract.filter({ client_id: c.id }),
            base44.entities.Asset.filter({ client_id: c.id }),
          ]);
          const active = conts.filter(x => x.status === "Active");
          setContracts(active);
          setAssets(ass);
          const withSLA = active.find(x => x.sla_policy_id);
          if (withSLA) {
            const policies = await base44.entities.SLAPolicy.filter({ id: withSLA.sla_policy_id });
            if (policies[0]) setSlaPolicy(policies[0]);
          }
        }
      }
      setLoading(false);
    });
  }, [id]);

  const save = async () => {
    if (!ticket) return;
    setSaving(true);
    await base44.entities.Ticket.update(ticket.id, ticket);
    setSaving(false);
  };

  const set = (k, v) => setTicket(t => ({ ...t, [k]: v }));

  if (loading) return (
    <div className="flex items-center justify-center h-full">
      <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
    </div>
  );
  if (!ticket) return (
    <div className="p-6 text-slate-400">Ticket not found.</div>
  );

  const statuses = ticket.ticket_type === "Workshop Repair" ? WORKSHOP_STATUSES : RMM_STATUSES;
  const pc = PRIORITY_COLORS[ticket.priority] || "slate";
  const isSLABreached = ticket.sla_due_date && new Date(ticket.sla_due_date) < new Date() && !["Resolved", "Closed", "Ready for Collection"].includes(ticket.status);

  const TABS = [["workflow", "Workflow"], ["ai", "AI Assist"], ["comms", "Comms & Logs"]];

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-card flex-shrink-0">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate("/tickets")} className="h-8 w-8 p-0">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-muted-foreground">#{ticket.ticket_number || ticket.id?.slice(0, 6)}</span>
              <span className={`px-2 py-0.5 rounded text-xs bg-${pc}-500/20 text-${pc}-600`}>{ticket.priority}</span>
              <span className="px-2 py-0.5 rounded text-xs bg-muted text-muted-foreground">{ticket.ticket_type}</span>
              {isSLABreached && <span className="flex items-center gap-1 text-xs text-red-500"><AlertTriangle className="h-3.5 w-3.5" />SLA Breached</span>}
            </div>
            <h1 className="text-sm font-semibold text-foreground mt-0.5">{ticket.title}</h1>
          </div>
        </div>
        <Button onClick={save} disabled={saving} size="sm" className="bg-blue-600 hover:bg-blue-700 gap-1.5">
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          {saving ? "Saving..." : "Save"}
        </Button>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar */}
        <div className="w-64 flex-shrink-0 border-r border-border bg-slate-900 overflow-y-auto p-3">
          <ClientPanel client={client} contracts={contracts} assets={assets} slaPolicy={slaPolicy} ticketPriority={ticket.priority} />
        </div>

        {/* Main Content */}
        <div className="flex-1 overflow-y-auto">
          {/* Ticket Fields */}
          <div className="border-b border-border bg-card px-4 py-3 grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Status</label>
              <select value={ticket.status} onChange={e => set("status", e.target.value)}
                className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2 py-1.5">
                {statuses.map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Priority</label>
              <select value={ticket.priority} onChange={e => set("priority", e.target.value)}
                className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2 py-1.5">
                {["Critical", "High", "Medium", "Low"].map(p => <option key={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Assigned To</label>
              <Input value={ticket.assigned_to || ""} onChange={e => set("assigned_to", e.target.value)}
                className="h-7 text-xs" />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Due Date</label>
              <Input type="datetime-local" value={ticket.due_date || ""} onChange={e => set("due_date", e.target.value)}
                className="h-7 text-xs" />
            </div>
            <div className="col-span-2 md:col-span-4">
              <label className="text-xs text-muted-foreground mb-1 block">Description</label>
              <textarea value={ticket.description || ""} onChange={e => set("description", e.target.value)}
                rows={3} className="w-full rounded-md bg-background border border-input text-foreground text-xs px-3 py-2 resize-none" />
            </div>
          </div>

          {/* Tabs */}
          <div className="border-b border-border bg-card px-4 flex gap-0">
            {TABS.map(([k, l]) => (
              <button key={k} onClick={() => setActiveTab(k)}
                className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors ${activeTab === k ? "border-blue-500 text-blue-500" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
                {l}
              </button>
            ))}
          </div>

          <div className="p-4">
            {activeTab === "workflow" && (
              <WorkflowPanel ticketType={ticket.ticket_type} currentStep={ticket.workflow_step}
                onStepChange={step => set("workflow_step", step)} />
            )}
            {activeTab === "ai" && <AIPanel ticket={ticket} />}
            {activeTab === "comms" && (
              <CommsPanel ticketId={ticket.id} ticket={ticket} client={client} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
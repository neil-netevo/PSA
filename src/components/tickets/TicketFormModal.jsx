import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Link } from "react-router-dom";
import {
  X, Save, Loader2, User, Phone, Mail, MapPin,
  Wifi, ShieldCheck, Database, Wrench, Settings2, Globe,
  ClipboardList, Zap, MessageSquare, CheckCircle, ChevronRight, Circle,
  Info, AlertCircle, Clock, Send, Trash2, Lock, Mail as MailIcon,
  CheckCircle2, AlertTriangle, Package, FileText, Briefcase,
  Eye, EyeOff, Plus, Copy, KeyRound, Printer, ChevronDown
} from "lucide-react";
import PartsSection from "@/components/tickets/PartsSection";
import AssignToField from "@/components/tickets/AssignToField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import AssetPickerField from "@/components/tickets/AssetPickerField";
import AccessoriesField from "@/components/tickets/AccessoriesField";

const WORKSHOP_STATUSES = ["New", "Awaiting Device", "In Diagnosis", "Awaiting Parts", "Repair in Progress", "QC Testing", "Ready for Collection"];
const RMM_STATUSES = ["New", "Assigned", "Waiting on Client", "Escalated", "Resolved"];
const TICKET_TYPES = ["Managed Services", "Break/Fix Onsite", "Workshop Repair", "Internal IT", "Projects", "Onboarding"];

const SERVICE_ICONS = [
  { key: "is_monitored",     label: "RMM",      icon: Wifi,        color: "text-blue-400" },
  { key: "managed_security", label: "Security",  icon: ShieldCheck, color: "text-red-400" },
  { key: "managed_backup",   label: "Backup",    icon: Database,    color: "text-green-400" },
  { key: "auto_patching",    label: "Patching",  icon: Wrench,      color: "text-orange-400" },
  { key: "managed_scripts",  label: "Scripts",   icon: Settings2,   color: "text-purple-400" },
  { key: "managed_policies", label: "Policies",  icon: Globe,       color: "text-cyan-400" },
];

const TYPE_CONFIG = {
  private: { label: "Private Note", icon: Lock,          color: "text-slate-400", bg: "bg-slate-50 border-slate-200 dark:bg-slate-800/60 dark:border-slate-700", badge: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300" },
  public:  { label: "Public Note",  icon: Globe,         color: "text-blue-500",  bg: "bg-blue-50 border-blue-200 dark:bg-blue-900/20 dark:border-blue-700/30",   badge: "bg-blue-100 text-blue-700 dark:bg-blue-600/30 dark:text-blue-300" },
  sms:     { label: "SMS",          icon: MessageSquare, color: "text-amber-500", bg: "bg-amber-50 border-amber-200 dark:bg-amber-900/20 dark:border-amber-700/30", badge: "bg-amber-100 text-amber-700 dark:bg-amber-600/30 dark:text-amber-300" },
  email:   { label: "Email",        icon: MailIcon,      color: "text-purple-500",bg: "bg-purple-50 border-purple-200 dark:bg-purple-900/20 dark:border-purple-700/30", badge: "bg-purple-100 text-purple-700 dark:bg-purple-600/30 dark:text-purple-300" },
};

function SectionHeading({ icon: Icon, title, color = "text-foreground" }) {
  return (
    <div className="flex items-center gap-2 mb-3 pb-2 border-b border-border">
      <Icon className={`h-4 w-4 ${color}`} />
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
    </div>
  );
}

function ClientSidebar({ client, contracts, assets, slaPolicy, ticketPriority }) {
  const priorityKey = { Critical: "resolution_time_critical", High: "resolution_time_high", Medium: "resolution_time_medium", Low: "resolution_time_low" };
  const responseKey = { Critical: "response_time_critical", High: "response_time_high", Medium: "response_time_medium", Low: "response_time_low" };
  const resolutionHrs = slaPolicy?.[priorityKey[ticketPriority]];
  const responseHrs = slaPolicy?.[responseKey[ticketPriority]];
  const [availableCredit, setAvailableCredit] = useState(0);
  const [outstandingBalance, setOutstandingBalance] = useState(0);

  useEffect(() => {
    if (!client?.id) { setAvailableCredit(0); setOutstandingBalance(0); return; }
    Promise.all([
      base44.entities.ClientCredit.filter({ client_id: client.id, status: "Available" }),
      base44.entities.ClientCredit.filter({ client_id: client.id, status: "Partially Used" }),
      base44.entities.Invoice.filter({ client_id: client.id }),
    ]).then(([av, pa, invs]) => {
      const total = [...av, ...pa].reduce((sum, c) => sum + ((c.amount || 0) - (c.amount_used || 0)), 0);
      setAvailableCredit(total);
      const outstanding = invs
        .filter(i => i.status !== "Paid" && i.status !== "Cancelled")
        .reduce((sum, i) => sum + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0);
      setOutstandingBalance(outstanding);
    }).catch(() => {});
  }, [client?.id]);

  if (!client) return (
    <div className="p-4">
      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Customer</p>
      <p className="text-xs text-muted-foreground">Select a client to see details.</p>
    </div>
  );

  return (
    <div className="space-y-0 divide-y divide-border">
      <div className="p-4">
        <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Customer</p>
        <div className="space-y-1.5">
          <p className="text-sm font-semibold text-foreground">{client.company_name}</p>
          {(client.first_name || client.last_name) && (
            <div className="flex items-center gap-1.5 text-xs text-foreground">
              <User className="h-3 w-3 text-muted-foreground" />{client.first_name} {client.last_name}
            </div>
          )}
          {client.phone && (
            <a href={`tel:${client.phone}`} className="flex items-center gap-1.5 text-xs text-foreground hover:text-blue-500">
              <Phone className="h-3 w-3 text-muted-foreground" />{client.phone}
            </a>
          )}
          {client.mobile && (
            <a href={`tel:${client.mobile}`} className="flex items-center gap-1.5 text-xs text-foreground hover:text-blue-500">
              <Phone className="h-3 w-3 text-muted-foreground" />{client.mobile} <span className="text-muted-foreground">(mob)</span>
            </a>
          )}
          {client.email && (
            <a href={`mailto:${client.email}`} className="flex items-center gap-1.5 text-xs text-blue-500 hover:underline">
              <Mail className="h-3 w-3" />{client.email}
            </a>
          )}
          {(client.address_line1 || client.city) && (
            <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <MapPin className="h-3 w-3 mt-0.5 flex-shrink-0" />
              <span>{[client.address_line1, client.city, client.postcode].filter(Boolean).join(", ")}</span>
            </div>
          )}
          {client.client_type && (
            <span className="inline-block mt-1 text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{client.client_type}</span>
          )}
          {client.notes && <p className="text-xs text-muted-foreground pt-1 border-t border-border mt-1">{client.notes}</p>}
        </div>
      </div>

      {contracts.length > 0 && (
        <div className="p-4">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Contracts</p>
          <div className="space-y-2">
            {contracts.map(c => (
              <div key={c.id} className="rounded-lg bg-muted px-3 py-2">
                <div className="flex items-start justify-between gap-1">
                  <p className="text-xs font-medium text-foreground leading-tight">{c.title}</p>
                  <span className="text-xs px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 flex-shrink-0">Active</span>
                </div>
                {c.billing_cycle && <span className="text-xs text-muted-foreground">{c.billing_cycle}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {slaPolicy && (
        <div className="p-4">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">SLA Policy</p>
          <p className="text-xs font-medium text-foreground mb-2">{slaPolicy.name}</p>
          <div className="grid grid-cols-2 gap-1.5">
            <div className="bg-muted rounded px-2 py-1.5 text-center">
              <p className="text-[10px] text-muted-foreground">Response</p>
              <p className="text-xs font-bold text-foreground">{responseHrs ? `${responseHrs}h` : "—"}</p>
            </div>
            <div className="bg-muted rounded px-2 py-1.5 text-center">
              <p className="text-[10px] text-muted-foreground">Resolution</p>
              <p className="text-xs font-bold text-foreground">{resolutionHrs ? `${resolutionHrs}h` : "—"}</p>
            </div>
          </div>
        </div>
      )}

      {(availableCredit > 0 || outstandingBalance > 0) && (
        <div className="p-4">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Financial</p>
          <div className="space-y-1.5">
            {outstandingBalance > 0 && (
              <div className="bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-500/30 rounded-lg px-3 py-2">
                <p className="text-[10px] text-orange-700 dark:text-orange-400 font-medium">Outstanding</p>
                <p className="text-sm font-bold text-orange-700 dark:text-orange-300">£{outstandingBalance.toFixed(2)}</p>
              </div>
            )}
            {availableCredit > 0 && (
              <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-500/30 rounded-lg px-3 py-2">
                <p className="text-[10px] text-green-700 dark:text-green-400 font-medium">Available Credit</p>
                <p className="text-sm font-bold text-green-700 dark:text-green-300">£{availableCredit.toFixed(2)}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {assets.length > 0 && (
        <div className="p-4">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">Devices ({assets.length})</p>
          <div className="space-y-1.5">
            {assets.map(a => (
              <div key={a.id} className={`rounded-lg border px-2.5 py-2 ${a.is_monitored ? "bg-blue-50 border-blue-200 dark:bg-blue-500/10 dark:border-blue-500/20" : "bg-muted border-border"}`}>
                <div className="flex items-center justify-between gap-1">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground truncate">{a.name}</p>
                    <p className="text-[10px] text-muted-foreground">{a.asset_type}</p>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {SERVICE_ICONS.filter(s => a[s.key]).map(s => (
                      <span key={s.key} title={s.label} className={s.color}><s.icon className="h-3 w-3" /></span>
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

function WorkflowSection({ ticketType, currentStep, onStepChange }) {
  const [workflow, setWorkflow] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!ticketType) { setLoading(false); return; }
    base44.entities.WorkflowTemplate.filter({ ticket_type: ticketType, is_active: true })
      .then(ws => { setWorkflow(ws[0] || null); setLoading(false); });
  }, [ticketType]);

  if (loading) return <p className="text-xs text-muted-foreground">Loading workflow...</p>;
  if (!workflow?.steps?.length) return (
    <p className="text-xs text-muted-foreground bg-muted rounded-lg p-3">No workflow configured for this ticket type.</p>
  );

  const steps = workflow.steps;
  const currentIdx = steps.findIndex(s => s.name === currentStep);

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground mb-3">Workflow: <span className="font-medium text-foreground">{workflow.name}</span></p>
      {steps.map((step, idx) => {
        const isDone = idx < currentIdx;
        const isCurrent = idx === currentIdx;
        const hasDetails = step.description || step.required_actions?.length || step.notes;
        return (
          <div key={idx} className={`rounded-lg border transition-colors ${isCurrent ? "bg-blue-50 border-blue-200 dark:bg-blue-600/15 dark:border-blue-500/40" : isDone ? "bg-green-50 border-green-200 dark:bg-green-600/10 dark:border-green-500/20" : "bg-card border-border"}`}>
            <button onClick={() => onStepChange(step.name)} className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left">
              {isDone ? <CheckCircle className="h-4 w-4 text-green-500 flex-shrink-0" /> :
               isCurrent ? <ChevronRight className="h-4 w-4 text-blue-500 flex-shrink-0" /> :
               <Circle className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
              <span className={`flex-1 text-sm font-medium ${isCurrent ? "text-blue-600 dark:text-blue-300" : isDone ? "text-green-600 dark:text-green-400" : "text-muted-foreground"}`}>{step.name}</span>
              <span className="text-xs text-muted-foreground">Step {idx + 1}</span>
            </button>
            {(isCurrent || isDone) && hasDetails && (
              <div className="px-3 pb-3 pt-0.5 border-t border-inherit space-y-1.5">
                {step.description && <p className="text-xs text-foreground flex items-start gap-1.5 mt-2"><Info className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0 mt-0.5" />{step.description}</p>}
                {step.required_actions?.length > 0 && (
                  <div className="mt-1">
                    <p className="text-xs font-semibold text-muted-foreground mb-1 flex items-center gap-1"><ClipboardList className="h-3.5 w-3.5" />Required Actions</p>
                    <ul className="ml-4 space-y-0.5">{step.required_actions.map((a, i) => <li key={i} className="text-xs text-foreground list-disc">{a}</li>)}</ul>
                  </div>
                )}
                {step.notes && <p className="text-xs text-amber-600 bg-amber-50 dark:bg-amber-500/10 dark:text-amber-400 rounded px-2 py-1 flex items-start gap-1.5 mt-1"><AlertCircle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />{step.notes}</p>}
              </div>
            )}
          </div>
        );
      })}
      <div className="flex gap-2 pt-1">
        {currentIdx > 0 && (
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onStepChange(steps[currentIdx - 1].name)}>← Previous</Button>
        )}
        {currentIdx >= 0 && currentIdx < steps.length - 1 && (
          <Button size="sm" className="h-7 text-xs bg-blue-600 hover:bg-blue-700" onClick={() => onStepChange(steps[currentIdx + 1].name)}>Next Step →</Button>
        )}
      </div>
    </div>
  );
}

function AISection({ ticket }) {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const analyse = async () => {
    setLoading(true);
    const res = await base44.integrations.Core.InvokeLLM({
      prompt: `You are an expert IT support technician. Analyse this support ticket and provide a concise diagnosis and resolution steps.
Ticket Type: ${ticket.ticket_type}
Priority: ${ticket.priority}
Title: ${ticket.title}
Description: ${ticket.description || "No description provided"}`,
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

  if (!result && !loading) return (
    <Button size="sm" onClick={analyse} className="bg-purple-600 hover:bg-purple-700 gap-1.5 text-xs">
      <Zap className="h-3.5 w-3.5" /> Analyse with AI
    </Button>
  );

  if (loading) return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground py-3">
      <Loader2 className="h-4 w-4 animate-spin text-purple-500" /> Analysing ticket...
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-500/30 rounded-lg p-3">
        <p className="text-xs font-semibold text-purple-600 dark:text-purple-300 mb-1 flex items-center gap-1.5"><Zap className="h-3.5 w-3.5" />Diagnosis</p>
        <p className="text-sm text-foreground">{result.diagnosis}</p>
      </div>
      {result.recommended_steps?.length > 0 && (
        <div className="border border-border rounded-lg p-3">
          <p className="text-xs font-semibold text-foreground mb-2 flex items-center gap-1.5"><ClipboardList className="h-3.5 w-3.5 text-blue-500" />Recommended Steps</p>
          <ol className="space-y-1.5 ml-4">
            {result.recommended_steps.map((s, i) => <li key={i} className="text-sm text-foreground list-decimal">{s}</li>)}
          </ol>
        </div>
      )}
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        {result.estimated_time && <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Est. {result.estimated_time}</span>}
        {result.escalate && (
          <span className="flex items-center gap-1 text-red-500 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 rounded px-2 py-1">
            <AlertTriangle className="h-3.5 w-3.5" /> Escalate: {result.escalation_reason}
          </span>
        )}
      </div>
      <Button size="sm" variant="outline" onClick={analyse} className="h-7 text-xs">Re-analyse</Button>
    </div>
  );
}


function CommsSection({ ticketId, ticket, client }) {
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

  const allOptions = [
    ...(client?.mobile ? [{ label: `${client.company_name} (${client.mobile})`, address: client.mobile, type: "sms" }] : []),
    ...(client?.phone ? [{ label: `${client.company_name} (${client.phone})`, address: client.phone, type: "sms" }] : []),
    ...(client?.email ? [{ label: `${client.company_name} (${client.email})`, address: client.email, type: "email" }] : []),
    ...contacts.flatMap(c => [
      c.mobile ? { label: `${c.first_name} ${c.last_name} (${c.mobile})`, address: c.mobile, type: "sms" } : null,
      c.email ? { label: `${c.first_name} ${c.last_name} (${c.email})`, address: c.email, type: "email" } : null,
    ]).filter(Boolean),
  ];
  const recipientOptions = allOptions.filter(o => o.type === noteType);

  const send = async () => {
    if (!content.trim() || !ticketId) return;
    setSaving(true);
    const noteData = {
      ticket_id: ticketId, content: content.trim(), note_type: noteType,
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
    } else { note.send_status = "sent"; }
    setNotes(prev => [note, ...prev]);
    setContent("");
    setSaving(false);
  };

  const cfg = TYPE_CONFIG[noteType];

  return (
    <div className="space-y-4">
      {!ticketId && (
        <p className="text-xs text-muted-foreground bg-muted rounded-lg p-3">Save the ticket first to add communications.</p>
      )}
      {ticketId && (
        <>
          <div className="border border-border rounded-lg overflow-hidden bg-card">
            <div className="flex border-b border-border bg-muted/50">
              {Object.entries(TYPE_CONFIG).map(([k, v]) => {
                const Icon = v.icon;
                return (
                  <button key={k} onClick={() => setNoteType(k)}
                    className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors ${noteType === k ? `border-current ${v.color}` : "border-transparent text-muted-foreground hover:text-foreground"}`}>
                    <Icon className="h-3.5 w-3.5" /> {v.label}
                  </button>
                );
              })}
            </div>
            <div className="p-3 space-y-2">
              {noteType === "email" && (
                <input value={emailSubject} onChange={e => setEmailSubject(e.target.value)} placeholder="Subject..."
                  className="w-full bg-background border border-input text-foreground text-xs rounded-md px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring" />
              )}
              {(noteType === "sms" || noteType === "email") && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground whitespace-nowrap">To:</span>
                  {recipientOptions.length > 0 ? (
                    <select value={recipient.address}
                      onChange={e => { const o = recipientOptions.find(o => o.address === e.target.value); if (o) setRecipient({ name: o.label.split(" (")[0], address: o.address }); }}
                      className="flex-1 bg-background border border-input text-foreground text-xs rounded-md px-2 py-1.5">
                      <option value="">-- Select recipient --</option>
                      {recipientOptions.map((o, i) => <option key={i} value={o.address}>{o.label}</option>)}
                    </select>
                  ) : (
                    <input value={recipient.address} onChange={e => setRecipient(r => ({ ...r, address: e.target.value }))}
                      placeholder={noteType === "sms" ? "Phone number..." : "Email address..."}
                      className="flex-1 bg-background border border-input text-foreground text-xs rounded-md px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring" />
                  )}
                </div>
              )}
              <textarea value={content} onChange={e => setContent(e.target.value)}
                placeholder={noteType === "sms" ? "SMS message..." : noteType === "email" ? "Email body..." : "Add a note..."}
                rows={4}
                className="w-full bg-background border border-input text-foreground text-sm rounded-md px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
              <div className="flex justify-end">
                <Button size="sm" onClick={send}
                  disabled={saving || !content.trim() || ((noteType === "sms" || noteType === "email") && !recipient.address)}
                  className={`gap-1.5 text-xs ${noteType === "sms" ? "bg-amber-600 hover:bg-amber-700" : noteType === "email" ? "bg-purple-600 hover:bg-purple-700" : noteType === "public" ? "bg-blue-600 hover:bg-blue-700" : "bg-slate-600 hover:bg-slate-500"}`}>
                  <Send className="h-3.5 w-3.5" />
                  {saving ? "Sending..." : noteType === "sms" ? "Send SMS" : noteType === "email" ? "Send Email" : noteType === "public" ? "Post Public Note" : "Add Note"}
                </Button>
              </div>
            </div>
          </div>

          {notes.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-6">No notes yet.</p>
          ) : (
            <div className="space-y-2">
              {notes.map(note => {
                const t = note.note_type || (note.is_public ? "public" : "private");
                const c = TYPE_CONFIG[t] || TYPE_CONFIG.private;
                const Icon = c.icon;
                return (
                  <div key={note.id} className={`rounded-lg border p-3 space-y-2 ${c.bg}`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${c.badge}`}>
                          <Icon className="h-3 w-3" /> {c.label}
                        </span>
                        {note.recipient_name && <span className="text-xs text-muted-foreground">→ {note.recipient_name}</span>}
                        <span className="text-xs font-medium text-foreground">{note.author_name}</span>
                        <span className="text-xs text-muted-foreground">{new Date(note.created_date).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                        {note.send_status === "sent" && <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />}
                        {note.send_status === "failed" && <span className="text-xs text-red-500 flex items-center gap-1"><AlertCircle className="h-3 w-3" />{note.send_error || "Failed"}</span>}
                      </div>
                      <button onClick={async () => { await base44.entities.TicketNote.delete(note.id); setNotes(prev => prev.filter(n => n.id !== note.id)); }}
                        className="text-muted-foreground hover:text-red-500 transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="text-sm text-foreground whitespace-pre-wrap">{note.content}</p>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const ASSET_CRED_TYPES = ["Windows Login", "BIOS/PIN", "Bitlocker Key", "Login", "SSH Key", "Other"];

function DevicePasswordsSection({ assetId, clientId }) {
  const [credentials, setCredentials] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ name: "", credential_type: "Windows Login", username: "", encrypted_password: "", notes: "" });
  const [editCred, setEditCred] = useState(null);
  const [showPassIds, setShowPassIds] = useState({});
  const [saving, setSaving] = useState(false);

  const load = () => {
    if (!assetId) return;
    base44.entities.SecureCredential.filter({ asset_id: assetId }).then(setCredentials);
  };

  useEffect(() => { load(); }, [assetId]);

  const openAdd = () => { setForm({ name: "", credential_type: "Windows Login", username: "", encrypted_password: "", notes: "" }); setEditCred(null); setShowModal(true); };
  const openEdit = (c) => { setForm({ name: c.name, credential_type: c.credential_type, username: c.username || "", encrypted_password: c.encrypted_password || "", notes: c.notes || "" }); setEditCred(c); setShowModal(true); };

  const save = async () => {
    setSaving(true);
    const data = { ...form, asset_id: assetId, client_id: clientId };
    if (editCred?.id) await base44.entities.SecureCredential.update(editCred.id, data);
    else await base44.entities.SecureCredential.create(data);
    setSaving(false);
    setShowModal(false);
    load();
  };

  const deleteCred = async (id) => {
    if (!confirm("Delete this credential?")) return;
    await base44.entities.SecureCredential.delete(id);
    load();
  };

  if (!assetId) return (
    <p className="text-xs text-muted-foreground bg-muted rounded-lg p-3">Select or save an asset/device first to manage its passwords.</p>
  );

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={openAdd} className="gap-1.5 text-xs h-7">
          <Plus className="h-3 w-3" /> Add Password
        </Button>
      </div>

      {credentials.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-4">No passwords stored for this device.</p>
      ) : (
        <div className="space-y-2">
          {credentials.map(c => (
            <div key={c.id} className="bg-muted border border-border rounded-lg px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-medium text-foreground">{c.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-background text-muted-foreground text-[10px] border border-border">{c.credential_type}</span>
                  </div>
                  {c.username && <p className="text-[10px] text-muted-foreground mt-0.5 font-mono">User: {c.username}</p>}
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="font-mono text-xs text-foreground">{showPassIds[c.id] ? c.encrypted_password : "••••••••"}</span>
                    <button onClick={() => setShowPassIds(p => ({ ...p, [c.id]: !p[c.id] }))} className="text-muted-foreground hover:text-foreground">
                      {showPassIds[c.id] ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    </button>
                    <button onClick={() => navigator.clipboard.writeText(c.encrypted_password)} className="text-muted-foreground hover:text-foreground">
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <button onClick={() => openEdit(c)} className="h-6 w-6 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-background">
                    <Wrench className="h-3 w-3" />
                  </button>
                  <button onClick={() => deleteCred(c.id)} className="h-6 w-6 flex items-center justify-center rounded text-red-400 hover:text-red-600">
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
          <div className="bg-card border border-border rounded-xl w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
                <Lock className="h-4 w-4 text-blue-500" />
                {editCred ? "Edit Password" : "Add Device Password"}
              </h2>
              <button onClick={() => setShowModal(false)} className="text-muted-foreground hover:text-foreground">✕</button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Name *</label>
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Windows Admin" className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Type</label>
                <select value={form.credential_type} onChange={e => setForm(f => ({ ...f, credential_type: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {ASSET_CRED_TYPES.map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Username</label>
                <input value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} placeholder="e.g. Administrator" className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Password / Key</label>
                <input value={form.encrypted_password} onChange={e => setForm(f => ({ ...f, encrypted_password: e.target.value }))} placeholder="Password or recovery key" className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
                <input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Optional" className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring" />
              </div>
            </div>
            <div className="flex justify-end gap-2 p-4 border-t border-border">
              <Button variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
              <Button onClick={save} disabled={saving || !form.name} className="bg-blue-600 hover:bg-blue-700">
                {saving ? "Saving..." : "Save"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TicketFormModal({ ticket, clients, onClose, onSave }) {
  const getDefault3WorkingDays = () => {
    const d = new Date();
    let added = 0;
    while (added < 3) {
      d.setDate(d.getDate() + 1);
      const day = d.getDay();
      if (day !== 0 && day !== 6) added++;
    }
    d.setHours(17, 0, 0, 0);
    return d.toISOString().slice(0, 16);
  };

  const [form, setForm] = useState(ticket || {
    title: "", description: "", ticket_type: "Workshop Repair", status: "New",
    priority: "Normal", client_id: "", assigned_to: "", workflow_step: "",
    due_date: getDefault3WorkingDays()
  });
  const [saving, setSaving] = useState(false);
  const [showPrintMenu, setShowPrintMenu] = useState(false);

  const handlePrint = async (type) => {
    setShowPrintMenu(false);
    const { printWithSettings } = await import("@/utils/printWithSettings.js");
    const ticketData = { ...form };

    // Fetch asset if linked
    let asset = null;
    if (ticketData.asset_id) {
      const assets = await base44.entities.Asset.filter({ id: ticketData.asset_id });
      asset = assets[0] || null;
    }

    if (type === "receipt") {
      const { generateTicketReceiptHtml } = await import("@/utils/labelPrinting.js");
      const html = generateTicketReceiptHtml(ticketData, client, asset);
      await printWithSettings(html, "receipts");
    } else if (type === "label") {
      const { generateTicketLabel, generateBarcodeUrl, printLabel } = await import("@/utils/labelPrinting.js");
      const barcodeUrl = `https://barcodeapi.org/api/128/${encodeURIComponent(ticketData.ticket_number || "")}`;
      const html = await generateTicketLabel(ticketData, client, barcodeUrl);
      await printLabel(html);
    } else if (type === "intake") {
      const ticketNum = ticketData.ticket_number || "N/A";
      const dateStr = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
      const accessories = ticketData.custom_fields?.accessories_info || {};
      const barcodeUrl = `https://barcodeapi.org/api/128/${encodeURIComponent(ticketNum)}`;
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
      <style>
        @page { size: A4; margin: 20mm; }
        body { font-family: Arial, sans-serif; font-size: 12px; color: #000; }
        h1 { font-size: 22px; border-bottom: 2px solid #000; padding-bottom: 6px; }
        h2 { font-size: 14px; border-bottom: 1px solid #ccc; margin-top: 16px; }
        .row { display: flex; gap: 20px; margin: 6px 0; }
        .field { flex: 1; }
        .label { font-size: 10px; color: #555; margin-bottom: 2px; }
        .val { border-bottom: 1px solid #999; min-height: 18px; padding: 2px 0; }
        .sig-box { border: 1px solid #000; height: 60px; margin-top: 8px; }
        .barcode { text-align: right; }
        .barcode img { height: 40px; }
        .terms { font-size: 9px; color: #555; margin-top: 16px; border-top: 1px solid #ccc; padding-top: 8px; }
      </style></head><body>
        <div style="display:flex;justify-content:space-between;align-items:flex-start">
          <div><h1>Workshop Intake Form</h1><div style="font-size:11px">Click IT Group Ltd · 11 Brook Square, Rugeley, WS15 2DU · +44 1 889 579 990</div></div>
          <div class="barcode"><img src="${barcodeUrl}" alt="${ticketNum}"/><div style="font-size:10px;font-weight:bold">#${ticketNum}</div></div>
        </div>
        <div style="margin-top:4px;font-size:11px">Date: ${dateStr}</div>

        <h2>Customer Details</h2>
        <div class="row">
          <div class="field"><div class="label">Name</div><div class="val">${client?.company_name || ""}</div></div>
          <div class="field"><div class="label">Phone</div><div class="val">${client?.mobile || client?.phone || ""}</div></div>
        </div>
        <div class="row">
          <div class="field"><div class="label">Email</div><div class="val">${client?.email || ""}</div></div>
          <div class="field"><div class="label">Address</div><div class="val">${[client?.address_line1, client?.city, client?.postcode].filter(Boolean).join(", ")}</div></div>
        </div>

        <h2>Device Details</h2>
        <div class="row">
          <div class="field"><div class="label">Manufacturer</div><div class="val">${asset?.manufacturer || ""}</div></div>
          <div class="field"><div class="label">Model</div><div class="val">${asset?.model || ""}</div></div>
        </div>
        <div class="row">
          <div class="field"><div class="label">Serial Number</div><div class="val">${asset?.serial_number || ""}</div></div>
          <div class="field"><div class="label">Type</div><div class="val">${asset?.asset_type || ""}</div></div>
        </div>

        <h2>Issue Description</h2>
        <div style="border:1px solid #ccc;min-height:60px;padding:6px;margin:4px 0">${ticketData.description || ""}</div>

        <h2>Items Left with Device</h2>
        <div class="row">
          <div class="field"><div class="label">Bag / Case</div><div class="val">${(accessories.bags || []).join(", ") || "None"}</div></div>
          <div class="field"><div class="label">Accessories</div><div class="val">${(accessories.accessories || []).join(", ") || "None"}</div></div>
        </div>
        ${accessories.notes ? `<div class="field"><div class="label">Notes</div><div class="val">${accessories.notes}</div></div>` : ""}

        <h2>Customer Authorisation</h2>
        <p style="font-size:11px">I authorise Click IT Group Ltd to carry out the necessary work on my device. I agree to the standard terms and conditions.</p>
        <div class="row" style="margin-top:12px">
          <div class="field"><div class="label">Signature</div><div class="sig-box"></div></div>
          <div class="field"><div class="label">Date</div><div class="sig-box"></div></div>
        </div>
        <div class="terms">Click IT Group Ltd standard terms apply. We accept no liability for data loss. Please ensure all data is backed up before leaving your device. Items not collected after 90 days may be disposed of.</div>
      </body></html>`;
      await printWithSettings(html, "receipts");
    } else if (type === "diagnosis") {
      const ticketNum = ticketData.ticket_number || "N/A";
      const barcodeUrl = `https://barcodeapi.org/api/128/${encodeURIComponent(ticketNum)}`;
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
      <style>
        @page { size: A4; margin: 20mm; }
        body { font-family: Arial, sans-serif; font-size: 12px; color: #000; }
        h1 { font-size: 20px; border-bottom: 2px solid #000; padding-bottom: 6px; }
        h2 { font-size: 13px; border-bottom: 1px solid #ccc; margin-top: 14px; }
        .row { display: flex; gap: 16px; margin: 5px 0; }
        .field { flex: 1; }
        .label { font-size: 10px; color: #555; }
        .val { font-weight: bold; }
        .box { border: 1px solid #ccc; min-height: 80px; padding: 6px; margin: 4px 0; }
        .lines div { border-bottom: 1px solid #ddd; min-height: 24px; }
        .barcode { text-align: right; }
        .barcode img { height: 36px; }
      </style></head><body>
        <div style="display:flex;justify-content:space-between;align-items:flex-start">
          <div><h1>Diagnosis Sheet</h1><div style="font-size:11px">Click IT Group Ltd · Ticket #${ticketNum}</div></div>
          <div class="barcode"><img src="${barcodeUrl}" alt="${ticketNum}"/></div>
        </div>

        <div class="row">
          <div class="field"><div class="label">Customer</div><div class="val">${client?.company_name || ""}</div></div>
          <div class="field"><div class="label">Technician</div><div class="val">${ticketData.assigned_to || ""}</div></div>
          <div class="field"><div class="label">Date</div><div class="val">${new Date().toLocaleDateString("en-GB")}</div></div>
        </div>
        <div class="row">
          <div class="field"><div class="label">Device</div><div class="val">${asset ? `${asset.manufacturer || ""} ${asset.model || ""}`.trim() : ""}</div></div>
          <div class="field"><div class="label">Serial</div><div class="val">${asset?.serial_number || ""}</div></div>
        </div>

        <h2>Reported Issue</h2>
        <div class="box">${ticketData.description || ""}</div>

        <h2>Diagnosis Findings</h2>
        <div class="box lines"><div></div><div></div><div></div></div>

        <h2>Parts Required</h2>
        <div class="box lines"><div></div><div></div></div>

        <h2>Work Carried Out</h2>
        <div class="box lines"><div></div><div></div><div></div></div>

        <div class="row" style="margin-top:20px">
          <div class="field"><div class="label">Technician Signature</div><div style="border-bottom:1px solid #000;min-height:40px;margin-top:4px"></div></div>
          <div class="field"><div class="label">Date Completed</div><div style="border-bottom:1px solid #000;min-height:40px;margin-top:4px"></div></div>
        </div>
      </body></html>`;
      await printWithSettings(html, "diagnosis");
    }
  };

  // Auto-assign to current user on new ticket
  useEffect(() => {
    if (!ticket) {
      base44.auth.me().then(me => {
        const name = me?.full_name || me?.email || "";
        if (name) setForm(f => ({ ...f, assigned_to: f.assigned_to || name }));
      }).catch(() => {});
    }
  }, []);
  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [client, setClient] = useState(() => clients?.find(c => c.id === ticket?.client_id) || null);
  const [contracts, setContracts] = useState([]);
  const [assets, setAssets] = useState([]);
  const [slaPolicy, setSlaPolicy] = useState(null);
  const [newAssetData, setNewAssetData] = useState(null); // pending new asset to create on save

  const handleAssetChange = (assetId, newAsset) => {
    set("asset_id", assetId || "");
    setNewAssetData(newAsset || null);
  };

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSelectClient = (c) => {
    setClient(c || null);
    set("client_id", c?.id || "");
  };

  // Load client data when client_id changes
  useEffect(() => {
    const clientId = form.client_id;
    if (!clientId) { setClient(null); setContracts([]); setAssets([]); setSlaPolicy(null); return; }
    const c = clients.find(cl => cl.id === clientId) || client;
    setClient(c || null);
    if (c) {
      Promise.all([
        base44.entities.Contract.filter({ client_id: c.id }),
        base44.entities.Asset.filter({ client_id: c.id }),
      ]).then(async ([conts, ass]) => {
        const active = conts.filter(x => x.status === "Active");
        setContracts(active);
        setAssets(ass);
        const withSLA = active.find(x => x.sla_policy_id);
        if (withSLA) {
          const policies = await base44.entities.SLAPolicy.filter({ id: withSLA.sla_policy_id });
          if (policies[0]) setSlaPolicy(policies[0]);
        }
      });
    }
  }, [form.client_id]);

  // Sync status when ticket type changes (new tickets stay "New", existing tickets reset only if invalid)
  const statuses = form.ticket_type === "Workshop Repair" ? WORKSHOP_STATUSES : RMM_STATUSES;
  useEffect(() => {
    if (!ticket && !statuses.includes(form.status)) {
      set("status", "New");
    } else if (ticket && !statuses.includes(form.status)) {
      set("status", statuses[0]);
    }
  }, [form.ticket_type]);

  const getNextTicketNumber = async () => {
    const settings = await base44.entities.AppSetting.filter({ key: "ticket_counter" });
    let counter = 1;
    if (settings.length > 0) {
      counter = (parseInt(settings[0].value) || 0) + 1;
      await base44.entities.AppSetting.update(settings[0].id, { value: String(counter) });
    } else {
      // First ever ticket — seed from existing max
      const existing = await base44.entities.Ticket.list("-created_date", 500);
      const maxNum = existing.reduce((max, t) => {
        const n = parseInt((t.ticket_number || "").replace(/\D/g, "")) || 0;
        return Math.max(max, n);
      }, 0);
      counter = maxNum + 1;
      await base44.entities.AppSetting.create({ key: "ticket_counter", value: String(counter) });
    }
    return String(counter).padStart(4, "0");
  };

  const save = async () => {
    setSaving(true);
    const data = { ...form };
    if (!data.ticket_number) data.ticket_number = await getNextTicketNumber();

    // Calculate stock adjustments
    const oldParts = ticket?.parts || [];
    const newParts = form.parts || [];

    // Build qty maps by product_id
    const oldQtyMap = {};
    oldParts.forEach(p => { if (p.product_id) oldQtyMap[p.product_id] = (oldQtyMap[p.product_id] || 0) + (parseFloat(p.qty) || 0); });
    const newQtyMap = {};
    newParts.forEach(p => { if (p.product_id) newQtyMap[p.product_id] = (newQtyMap[p.product_id] || 0) + (parseFloat(p.qty) || 0); });

    // Collect all affected product IDs
    const allProductIds = new Set([...Object.keys(oldQtyMap), ...Object.keys(newQtyMap)]);

    // Create new asset if provided
    if (newAssetData?.name && data.client_id) {
      const createdAsset = await base44.entities.Asset.create({
        ...newAssetData,
        client_id: data.client_id,
        status: "Active",
      });
      data.asset_id = createdAsset.id;
      setNewAssetData(null);
    }

    if (ticket?.id) await base44.entities.Ticket.update(ticket.id, data);
    else await base44.entities.Ticket.create(data);

    // Adjust stock for each affected product
    for (const productId of allProductIds) {
      const oldQty = oldQtyMap[productId] || 0;
      const newQty = newQtyMap[productId] || 0;
      const diff = newQty - oldQty; // positive = more used, negative = returned
      if (diff !== 0) {
        const products = await base44.entities.Product.filter({ id: productId });
        if (products[0] && products[0].maintain_stock !== false) {
          const currentStock = parseFloat(products[0].stock_quantity) || 0;
          await base44.entities.Product.update(productId, { stock_quantity: Math.max(0, currentStock - diff) });
        }
      }
    }

    setSaving(false);
    onSave();
  };

  const createInvoice = async () => {
    if (!form.client_id) { alert("Please select a client first."); return; }
    const parts = form.parts || [];
    if (parts.length === 0) { alert("Add at least one part or service before creating an invoice."); return; }
    setCreatingInvoice(true);
    // Save ticket first to get an id
    let ticketId = ticket?.id;
    if (!ticketId) {
      const data = { ...form };
      if (!data.ticket_number) data.ticket_number = await getNextTicketNumber();
      const created = await base44.entities.Ticket.create(data);
      ticketId = created.id;
    } else {
      await base44.entities.Ticket.update(ticketId, { ...form });
    }
    const subtotal = parts.reduce((s, r) => s + (parseFloat(r.qty)||0) * (parseFloat(r.unit_price)||0), 0);
    const vatAmount = parts.reduce((s, r) => s + (parseFloat(r.qty)||0) * (parseFloat(r.unit_price)||0) * ((parseFloat(r.vat_rate)||0)/100), 0);
    const items = parts.map(r => ({
      description: r.name,
      quantity: parseFloat(r.qty) || 1,
      unit_price: parseFloat(r.unit_price) || 0,
      vat_rate: parseFloat(r.vat_rate) || 0,
      total: (parseFloat(r.qty)||0) * (parseFloat(r.unit_price)||0),
    }));
    await base44.entities.Invoice.create({
      invoice_number: `INV${Date.now().toString().slice(-6)}`,
      client_id: form.client_id,
      status: "Draft",
      invoice_date: new Date().toISOString().split("T")[0],
      items,
      subtotal,
      vat_amount: vatAmount,
      total: subtotal + vatAmount,
      source_type: "Ticket",
      source_id: ticketId,
      ticket_id: ticketId,
    });
    setCreatingInvoice(false);
    alert("Invoice created as Draft — view it in the Invoices section.");
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-background border border-border rounded-xl w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-border bg-card flex-shrink-0">
          <h2 className="text-base font-semibold text-foreground">{ticket ? "Edit Ticket" : "New Ticket"}</h2>
          <div className="flex items-center gap-2">
            <Button onClick={createInvoice} disabled={creatingInvoice || saving} size="sm" variant="outline" className="gap-1.5 border-green-500 text-green-600 hover:bg-green-50">
              {creatingInvoice ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
              {creatingInvoice ? "Creating..." : "Create Invoice"}
            </Button>

            {/* Print dropdown */}
            <div className="relative">
              <Button size="sm" variant="outline" onClick={() => setShowPrintMenu(p => !p)} className="gap-1.5">
                <Printer className="h-3.5 w-3.5" /> Print <ChevronDown className="h-3 w-3" />
              </Button>
              {showPrintMenu && (
                <div className="absolute right-0 top-full mt-1 bg-card border border-border rounded-lg shadow-lg z-50 min-w-[160px] py-1" onMouseLeave={() => setShowPrintMenu(false)}>
                  {[
                    { key: "receipt", label: "Ticket Receipt" },
                    { key: "label",   label: "Ticket Label" },
                    { key: "intake",  label: "Intake Form" },
                    { key: "diagnosis", label: "Diagnosis Sheet" },
                  ].map(opt => (
                    <button key={opt.key} onClick={() => handlePrint(opt.key)}
                      className="w-full text-left px-4 py-2 text-sm text-foreground hover:bg-muted transition-colors">
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <Button onClick={save} disabled={saving || !form.title} size="sm" className="bg-blue-600 hover:bg-blue-700 gap-1.5">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {saving ? "Saving..." : "Save Ticket"}
            </Button>
            <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
          </div>
        </div>

        {/* Body: sidebar + main */}
        <div className="flex flex-1 overflow-hidden">

          {/* Left sidebar */}
          <div className="w-56 flex-shrink-0 border-r border-border bg-card overflow-y-auto">
            <ClientSidebar client={client} contracts={contracts} assets={assets} slaPolicy={slaPolicy} ticketPriority={form.priority} />
          </div>

          {/* Main scrollable content */}
          <div className="flex-1 overflow-y-auto">

            {/* Details */}
            <div className="border-b border-border bg-card px-5 py-4">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-4">
                <div className="col-span-2 md:col-span-3">
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Title *</label>
                  <Input value={form.title} onChange={e => set("title", e.target.value)} placeholder="Brief description of the issue" className="bg-background" />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Client</label>
                  <ClientSearchPicker selectedClient={client} onSelect={handleSelectClient} />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Asset / Device</label>
                  <AssetPickerField clientId={form.client_id} assetId={form.asset_id} onAssetChange={handleAssetChange} />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Ticket Type</label>
                  <select value={form.ticket_type} onChange={e => set("ticket_type", e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                    {TICKET_TYPES.map(v => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Status</label>
                  <select value={form.status} onChange={e => set("status", e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                    {statuses.map(v => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Priority</label>
                  <select value={form.priority} onChange={e => set("priority", e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                    {["Critical", "High", "Normal", "Medium", "Low"].map(v => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Assigned To</label>
                  <AssignToField value={form.assigned_to} onChange={v => set("assigned_to", v)} />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Due Date</label>
                  <Input type="datetime-local" value={form.due_date || ""} onChange={e => set("due_date", e.target.value)} className="bg-background h-8 text-sm" />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Description / Issue Details</label>
                <textarea value={form.description || ""} onChange={e => set("description", e.target.value)}
                  rows={4} placeholder="Describe the issue..."
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
              </div>
            </div>

            {/* Device Passwords (Workshop Repair & Managed Services) */}
            {(form.ticket_type === "Workshop Repair" || form.ticket_type === "Managed Services") && (
              <div className="border-b border-border px-5 py-5 bg-background">
                <SectionHeading icon={KeyRound} title="Device Passwords" color="text-blue-500" />
                <DevicePasswordsSection assetId={form.asset_id} clientId={form.client_id} />
              </div>
            )}

            {/* Accessories (Workshop only) */}
            {form.ticket_type === "Workshop Repair" && (
              <div className="border-b border-border px-5 py-5 bg-background">
                <SectionHeading icon={Briefcase} title="Items Left with Device" color="text-amber-500" />
                <AccessoriesField
                  value={form.custom_fields?.accessories_info || {}}
                  onChange={v => set("custom_fields", { ...(form.custom_fields || {}), accessories_info: v })}
                />
              </div>
            )}

            {/* Workflow */}
            <div className="border-b border-border px-5 py-5 bg-background">
              <SectionHeading icon={ClipboardList} title="Workflow" color="text-blue-500" />
              <WorkflowSection ticketType={form.ticket_type} currentStep={form.workflow_step}
                onStepChange={step => { set("workflow_step", step); set("status", step); }} />
            </div>

            {/* AI */}
            <div className="border-b border-border px-5 py-5 bg-background">
              <SectionHeading icon={Zap} title="AI Recommendations" color="text-purple-500" />
              <AISection ticket={form} />
            </div>

            {/* Parts & Services */}
            <div className="border-b border-border px-5 py-5 bg-background">
              <SectionHeading icon={Package} title="Parts & Services" color="text-orange-500" />
              <PartsSection parts={form.parts || []} onChange={parts => set("parts", parts)} />
            </div>

            {/* Comms */}
            <div className="px-5 py-5 bg-background">
              <SectionHeading icon={MessageSquare} title="Communications & Notes" color="text-green-500" />
              <CommsSection ticketId={ticket?.id} ticket={form} client={client} />
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
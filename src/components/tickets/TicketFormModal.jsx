import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Link } from "react-router-dom";
import {
  X, Save, Loader2, User, Phone, Mail, MapPin,
  Wifi, ShieldCheck, Database, Wrench, Settings2, Globe,
  ClipboardList, Zap, MessageSquare, CheckCircle, ChevronRight, Circle,
  Info, AlertCircle, Clock, Send, Trash2, Lock, Mail as MailIcon,
  CheckCircle2, AlertTriangle, Plus, Package, FileText
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const WORKSHOP_STATUSES = ["Awaiting Device", "In Diagnosis", "Awaiting Parts", "Repair in Progress", "QC Testing", "Ready for Collection"];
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

function PartsSection({ parts, onChange }) {
  const addRow = () => onChange([...parts, { name: "", qty: 1, unit_price: 0, vat_rate: 20 }]);
  const update = (i, field, value) => {
    const updated = parts.map((r, idx) => idx === i ? { ...r, [field]: value } : r);
    onChange(updated);
  };
  const remove = (i) => onChange(parts.filter((_, idx) => idx !== i));

  const subtotal = parts.reduce((s, r) => s + (parseFloat(r.qty) || 0) * (parseFloat(r.unit_price) || 0), 0);
  const vatTotal = parts.reduce((s, r) => s + (parseFloat(r.qty) || 0) * (parseFloat(r.unit_price) || 0) * ((parseFloat(r.vat_rate) || 0) / 100), 0);

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-2">Description</th>
              <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-2 w-16">Qty</th>
              <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-2 w-24">Unit Price</th>
              <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-2 w-20">VAT %</th>
              <th className="text-left text-xs font-medium text-muted-foreground pb-2 w-20">Total</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody className="space-y-1">
            {parts.map((row, i) => {
              const lineTotal = (parseFloat(row.qty) || 0) * (parseFloat(row.unit_price) || 0);
              return (
                <tr key={i} className="border-b border-border/50">
                  <td className="pr-2 py-1.5">
                    <input value={row.name} onChange={e => update(i, "name", e.target.value)} placeholder="Part or service name"
                      className="w-full bg-background border border-input rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                  </td>
                  <td className="pr-2 py-1.5">
                    <input type="number" min="0" value={row.qty} onChange={e => update(i, "qty", e.target.value)}
                      className="w-full bg-background border border-input rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                  </td>
                  <td className="pr-2 py-1.5">
                    <input type="number" min="0" step="0.01" value={row.unit_price} onChange={e => update(i, "unit_price", e.target.value)}
                      className="w-full bg-background border border-input rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                  </td>
                  <td className="pr-2 py-1.5">
                    <select value={row.vat_rate} onChange={e => update(i, "vat_rate", parseFloat(e.target.value))}
                      className="w-full bg-background border border-input rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                      <option value={0}>0%</option>
                      <option value={5}>5%</option>
                      <option value={20}>20%</option>
                    </select>
                  </td>
                  <td className="py-1.5 text-sm text-foreground font-medium">£{lineTotal.toFixed(2)}</td>
                  <td className="py-1.5 pl-1">
                    <button onClick={() => remove(i)} className="text-muted-foreground hover:text-red-500 transition-colors">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Button size="sm" variant="outline" onClick={addRow} className="gap-1 text-xs h-7">
        <Plus className="h-3.5 w-3.5" /> Add Line
      </Button>

      {parts.length > 0 && (
        <div className="flex justify-end gap-6 text-sm border-t border-border pt-3">
          <span className="text-muted-foreground">Subtotal: <span className="font-medium text-foreground">£{subtotal.toFixed(2)}</span></span>
          <span className="text-muted-foreground">VAT: <span className="font-medium text-foreground">£{vatTotal.toFixed(2)}</span></span>
          <span className="text-muted-foreground">Total: <span className="font-bold text-foreground">£{(subtotal + vatTotal).toFixed(2)}</span></span>
        </div>
      )}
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

export default function TicketFormModal({ ticket, clients, onClose, onSave }) {
  const [form, setForm] = useState(ticket || {
    title: "", description: "", ticket_type: "Break/Fix Onsite", status: "New",
    priority: "Medium", client_id: "", assigned_to: "", workflow_step: ""
  });
  const [saving, setSaving] = useState(false);
  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [client, setClient] = useState(null);
  const [contracts, setContracts] = useState([]);
  const [assets, setAssets] = useState([]);
  const [slaPolicy, setSlaPolicy] = useState(null);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Load client data when client_id changes
  useEffect(() => {
    const clientId = form.client_id;
    if (!clientId) { setClient(null); setContracts([]); setAssets([]); setSlaPolicy(null); return; }
    const c = clients.find(cl => cl.id === clientId);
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

  // Sync status when ticket type changes
  const statuses = form.ticket_type === "Workshop Repair" ? WORKSHOP_STATUSES : RMM_STATUSES;
  useEffect(() => {
    if (!statuses.includes(form.status)) set("status", statuses[0]);
  }, [form.ticket_type]);

  const save = async () => {
    setSaving(true);
    const data = { ...form };
    if (!data.ticket_number) data.ticket_number = `TK${Date.now().toString().slice(-6)}`;
    if (ticket?.id) await base44.entities.Ticket.update(ticket.id, data);
    else await base44.entities.Ticket.create(data);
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
      if (!data.ticket_number) data.ticket_number = `TK${Date.now().toString().slice(-6)}`;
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
                  <select value={form.client_id} onChange={e => set("client_id", e.target.value)}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring">
                    <option value="">-- Select Client --</option>
                    {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                  </select>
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
                    {["Critical", "High", "Medium", "Low"].map(v => <option key={v}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Assigned To</label>
                  <Input value={form.assigned_to || ""} onChange={e => set("assigned_to", e.target.value)} placeholder="Technician name" className="bg-background h-8 text-sm" />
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
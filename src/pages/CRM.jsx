import { generateQuoteNumber } from "@/lib/quoteNumber";
import { useState, useEffect } from "react";
import { vatFor } from "@/lib/vat";
import { base44 } from "@/api/base44Client";
import { Link, useNavigate } from "react-router-dom";
import {
  Phone, Mail, MessageSquare, Video, Users, Plus, CheckCircle2,
  Clock, AlertTriangle, Calendar, Building2, Bell, FileText, Loader2, Trash2, Target, Handshake, FileSignature
} from "lucide-react";
import { isProspect, stageClass, scoreBand, bandClass } from "@/lib/prospects";
import { Button } from "@/components/ui/button";
import CRMTaskFormModal from "@/components/crm/CRMTaskFormModal";
import CallLogSidebar from "@/components/crm/CallLogSidebar";
import CallListTab from "@/components/crm/CallListTab";
import RepliesToApproveTab from "@/components/crm/RepliesToApproveTab";
import ContractFormModal from "@/components/contracts/ContractFormModal";
import { formatDate } from "@/lib/utils";

// Same service map as ITHealthCheckAdmin
const QUOTE_SERVICE_MAP = {
  mfa: { name: "Multi-Factor Authentication Setup", description: "Configuration and rollout of MFA across all user accounts", price: 299 },
  antivirus: { name: "Business Endpoint Protection", description: "Deployment of business-grade endpoint security across all devices", price: 149 },
  email_filtering: { name: "Advanced Email Filtering", description: "Setup and configuration of advanced email filtering and spam protection", price: 199 },
  cyber_essentials: { name: "Cyber Essentials Certification Support", description: "Guided support through the Cyber Essentials certification process", price: 799 },
  backs_up: { name: "Managed Backup Solution", description: "Implementation of automated daily backup with monitoring", price: 49 },
  backup_location: { name: "Offsite / Cloud Backup", description: "Migration of backups to secure offsite or cloud storage", price: 99 },
  restore_test: { name: "Backup Restore Testing & Report", description: "Quarterly backup restore test and written report", price: 149 },
  m365_backup: { name: "Microsoft 365 Backup", description: "Third-party backup solution for Microsoft 365 (Exchange, OneDrive, SharePoint, Teams)", price: 79 },
  ransomware_protection: { name: "Immutable Backup Protection", description: "Implementation of air-gapped or immutable backup strategy to protect against ransomware", price: 299 },
  business_continuity: { name: "Business Continuity Plan", description: "Creation of a documented and tested BCDR plan tailored to your business", price: 599 },
  password_policy: { name: "Password Manager Deployment", description: "Business password manager deployment and staff training", price: 199 },
  dedicated_it: { name: "Managed IT Support (Monthly)", description: "Proactive managed IT support including monitoring, patching and helpdesk", price: 299 },
  staff_training: { name: "Cybersecurity Awareness Training", description: "Staff cybersecurity awareness training programme (all staff)", price: 249 },
  software_updates: { name: "Automated Patch Management", description: "Setup of automated security patching across all managed devices", price: 99 },
  cyber_insurance: { name: "Cyber Insurance Consultation", description: "Assessment of cyber risk profile and recommendation of appropriate cover", price: 149 },
  sensitive_data: { name: "GDPR Data Audit", description: "Audit of data handling practices and GDPR compliance review", price: 499 },
  regulatory: { name: "Compliance Gap Assessment", description: "Assessment of regulatory compliance gaps with remediation roadmap", price: 699 },
};

const WORKING_DAYS_AHEAD = 5;

function addWorkingDays(date, days) {
  const d = new Date(date);
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) added++;
  }
  return d;
}

function isWithinWorkingDays(dateStr, days) {
  if (!dateStr) return false;
  const target = new Date(dateStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const limit = addWorkingDays(today, days);
  return target >= today && target <= limit;
}

function isOverdue(dateStr) {
  if (!dateStr) return false;
  return new Date(dateStr) < new Date(new Date().setHours(0, 0, 0, 0));
}

const methodIcon = (m) => {
  if (m === "Email") return <Mail className="h-3.5 w-3.5" />;
  if (m === "SMS") return <MessageSquare className="h-3.5 w-3.5" />;
  if (m === "Video Call") return <Video className="h-3.5 w-3.5" />;
  return <Phone className="h-3.5 w-3.5" />;
};

const priorityColor = { High: "text-red-600 bg-red-50 border-red-200", Medium: "text-yellow-700 bg-yellow-50 border-yellow-200", Low: "text-green-700 bg-green-50 border-green-200" };
const typeColor = {
  "Contract Renewal": "bg-purple-100 text-purple-700",
  "Trial End": "bg-orange-100 text-orange-700",
  "Onboarding": "bg-blue-100 text-blue-700",
  "Review": "bg-cyan-100 text-cyan-700",
  "Follow-up": "bg-slate-100 text-slate-600",
  "Milestone": "bg-green-100 text-green-700",
  "Custom": "bg-gray-100 text-gray-600",
  "Not Won": "bg-red-100 text-red-700",
};

export default function CRM() {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState([]);
  const [clients, setClients] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [contractTemplates, setContractTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editTask, setEditTask] = useState(null);
  const [activeTab, setActiveTab] = useState(() => new URLSearchParams(window.location.search).get("tab") || "upcoming");
  const [assistantCounts, setAssistantCounts] = useState({ calls: 0, replies: 0 }); // Spec 7 tabs
  const [filterType, setFilterType] = useState("");
  const [autoTriggered, setAutoTriggered] = useState([]);
  const [editContract, setEditContract] = useState(null);
  const [creatingQuote, setCreatingQuote] = useState(null); // task id being processed
  const [createdQuotes, setCreatedQuotes] = useState({}); // taskId -> quoteId
  const [salesSummary, setSalesSummary] = useState(null); // meetings this month / proposals out
  const [showSalesCards, setShowSalesCards] = useState(() => localStorage.getItem("crm_sales_cards") !== "0");

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    setLoading(true);
    const [t, c, co, ct] = await Promise.all([
      base44.entities.CRMTask.list("-due_date"),
      base44.entities.Client.filter({ archived: false }),
      base44.entities.Contract.list("-end_date"),
      base44.entities.ContractTemplate.list(),
    ]);
    base44.functions.invoke("prospects", { action: "summary" }).then(r => setSalesSummary(r.data)).catch(() => setSalesSummary(null));
    base44.functions.invoke("salesAssistant", { action: "approvals" }).then(r => setAssistantCounts(c => ({ ...c, replies: r.data.replies.length + r.data.opening_lines.length }))).catch(() => {});
    base44.functions.invoke("salesAssistant", { action: "call_list" }).then(r => setAssistantCounts(c => ({ ...c, calls: r.data.items.filter(i => !i.outcome).length }))).catch(() => {});
    setTasks(t);
    setClients(c);
    const prospectIds = new Set(c.filter(isProspect).map(x => x.id));
    setContracts(co);
    setContractTemplates(ct);
    // Generate auto-alerts from contracts ending within 5 working days
    const today = new Date(); today.setHours(0,0,0,0);
    const triggered = co.filter(con => {
      if (!con.end_date || con.status === "Cancelled" || con.status === "Expired") return false;
      if (prospectIds.has(con.client_id)) return false; // no renewal alerts for prospects
      return isWithinWorkingDays(con.end_date, WORKING_DAYS_AHEAD) || isOverdue(con.end_date);
    }).map(con => ({
      _auto: true,
      id: `auto_${con.id}`,
      contract_id: con.id,
      client_id: con.client_id,
      title: `Contract Ending: ${con.title}`,
      task_type: "Contract Renewal",
      due_date: con.end_date,
      status: "Pending",
      priority: isOverdue(con.end_date) ? "High" : "Medium",
      contact_method: "Phone Call",
      notes: `Contract #${con.contract_number} ends on ${formatDate(con.end_date)}. Value: £${(con.value || 0).toFixed(2)}`
    }));
    setAutoTriggered(triggered);
    setLoading(false);
  };

  const clientMap = Object.fromEntries(clients.map(c => [c.id, c]));
  const contractMap = Object.fromEntries(contracts.map(c => [c.id, c]));

  const allTasks = [...autoTriggered.filter(a => !tasks.some(t => t.related_entity_id === a.contract_id && t.task_type === "Contract Renewal")), ...tasks];

  const upcoming = allTasks.filter(t => t.status !== "Completed" && t.status !== "Cancelled" && (isWithinWorkingDays(t.due_date, WORKING_DAYS_AHEAD) || isOverdue(t.due_date)));
  const active = allTasks.filter(t => t.status === "Pending" || t.status === "In Progress");
  const completed = tasks.filter(t => t.status === "Completed");
  const prospectTasks = tasks.filter(t => isProspect(clientMap[t.client_id]) && t.status !== "Completed" && t.status !== "Cancelled");

  const filtered = (list) => filterType ? list.filter(t => t.task_type === filterType) : list;

  const tabList = [
    { key: "upcoming", label: "Action Required", count: upcoming.length, color: "text-red-600" },
    { key: "active", label: "All Active", count: active.length, color: "text-blue-600" },
    { key: "prospects", label: "Prospects", count: prospectTasks.length, color: "text-violet-700" },
    { key: "completed", label: "Completed", count: completed.length, color: "text-green-700" },
    { key: "calls", label: "Call list", count: assistantCounts.calls, color: "text-emerald-700" },
    { key: "replies", label: "Replies to approve", count: assistantCounts.replies, color: "text-violet-700" },
  ];
  const assistantTab = activeTab === "calls" || activeTab === "replies";

  const currentList = filtered(activeTab === "upcoming" ? upcoming : activeTab === "active" ? active : activeTab === "prospects" ? prospectTasks : completed);

  const extractHealthCheckId = (notes) => {
    const match = (notes || "").match(/\[health_check_id:([^\]]+)\]/);
    return match ? match[1] : null;
  };

  const extractReportScheduleId = (notes) => {
    const match = (notes || "").match(/\[report_schedule_id:([^\]]+)\]/);
    return match ? match[1] : null;
  };

  const cleanNotes = (notes) => (notes || "")
    .replace(/\[report_schedule_id:[^\]]+\]/g, "")
    .replace(/\[health_check_id:[^\]]+\]/g, "")
    .trim();

  const handleCreateQuoteFromHealthCheck = async (task) => {
    setCreatingQuote(task.id);
    try {
      // Try embedded ID first, fall back to finding by client
      let submission;
      const hcId = extractHealthCheckId(task.notes);
      if (hcId) {
        submission = await base44.entities.ITHealthCheck.get(hcId);
      } else {
        // Find the most recent health check for this client
        const all = await base44.entities.ITHealthCheck.list("-submitted_at", 500);
        const client = clientMap[task.client_id];
        submission = all.find(s =>
          s.linked_client_id === task.client_id ||
          (client && (s.email?.toLowerCase() === client.email?.toLowerCase() || s.company_name?.toLowerCase() === client.company_name?.toLowerCase()))
        );
        if (!submission) { setCreatingQuote(null); return; }
      }
      const { contact_name, company_name, score, rating, highest_risk_flags, answers } = submission;
      const riskKeys = answers ? Object.entries(answers).filter(([, v]) => Number(v) === 0).map(([k]) => k) : [];
      const suggestedServices = riskKeys.filter(k => QUOTE_SERVICE_MAP[k]).map(k => QUOTE_SERVICE_MAP[k]);

      const today = new Date().toISOString().split("T")[0];
      const validUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
      const d = new Date();
      const quoteNumber = generateQuoteNumber();

      const vatRate = vatFor().rate; // 0 unless VAT registered
      const k = 1 + vatRate / 100;
      const items = suggestedServices.map((svc, i) => ({
        id: `item_${i}`,
        name: svc.name,
        description: svc.description,
        quantity: 1,
        unit_price: svc.price,
        unit_price_inc_vat: parseFloat((svc.price * k).toFixed(2)),
        total_price: svc.price,
        total_price_inc_vat: parseFloat((svc.price * k).toFixed(2)),
        margin_percent: 0,
      }));

      const sectionTotal = items.reduce((s, i) => s + i.total_price, 0);
      const sectionTotalIncVat = parseFloat((sectionTotal * k).toFixed(2));
      const sections = [{
        id: "sec_1",
        title: "IT Health Check Recommendations",
        description: `Based on the IT Health Check (Score: ${score}/50 — ${rating}), the following services are recommended to address highest-risk areas.`,
        items,
        section_total: sectionTotal,
        section_total_inc_vat: sectionTotalIncVat,
        layout: "lines",
        is_optional: false,
      }];

      const subtotal = sectionTotal;
      const vatAmount = parseFloat((subtotal * vatRate / 100).toFixed(2));
      const total = parseFloat((subtotal + vatAmount).toFixed(2));

      const quote = await base44.entities.Quote.create({
        quote_number: quoteNumber,
        client_id: task.client_id,
        title: `IT Health Check Remediation — ${company_name}`,
        status: "draft",
        quote_date: today,
        valid_until: validUntil,
        intro_text: `Dear ${contact_name},\n\nThank you for completing our IT Health Check. Based on your responses, we have prepared this proposal to address the key risks identified.\n\nYour IT health score was ${score}/50 (${rating}). The services below are recommended to improve your security posture and IT resilience.`,
        sections,
        subtotal,
        vat_rate: vatRate,
        vat_amount: vatAmount,
        total,
        notes: `Generated from IT Health Check submission. Original risk flags: ${(highest_risk_flags || []).join("; ")}`,
      });

      await base44.entities.ITHealthCheck.update(hcId, { linked_quote_id: quote.id });
      setCreatedQuotes(prev => ({ ...prev, [task.id]: quote.id }));
    } catch (e) {
      console.error("Failed to create quote from health check:", e);
    }
    setCreatingQuote(null);
  };

  const handleComplete = async (task) => {
    if (task._auto) {
      await base44.entities.CRMTask.create({ ...task, _auto: undefined, id: undefined, status: "Completed", completed_date: new Date().toISOString().split("T")[0], related_entity_type: "Contract", related_entity_id: task.contract_id });
    } else {
      await base44.entities.CRMTask.update(task.id, { status: "Completed", completed_date: new Date().toISOString().split("T")[0] });
    }
    loadData();
  };

  const handleDelete = async (task) => {
    if (!window.confirm("Delete this CRM task? This cannot be undone.")) return;
    if (task._auto) {
      // Auto tasks aren't persisted — just dismiss by creating a cancelled record
      await base44.entities.CRMTask.create({ ...task, _auto: undefined, id: undefined, status: "Cancelled", related_entity_type: "Contract", related_entity_id: task.contract_id });
    } else {
      await base44.entities.CRMTask.delete(task.id);
    }
    loadData();
  };

  return (
    <div className="flex h-full overflow-hidden pb-[38px]">
      <div className="flex flex-col flex-1 overflow-hidden">
      <div className="flex-shrink-0 px-6 pt-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Users className="h-6 w-6 text-primary" /> CRM</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Client communication pipeline & contact schedule</p>
        </div>
        <Button onClick={() => { setEditTask(null); setShowModal(true); }} className="bg-primary hover:bg-primary/90">
          <Plus className="h-4 w-4 mr-1" /> New Task
        </Button>
      </div>

      {/* Summary Cards */}
      <div className={`grid grid-cols-2 ${showSalesCards ? "md:grid-cols-3 xl:grid-cols-6" : "md:grid-cols-4"} gap-4`}>
        {[
          { label: "Action Required", value: upcoming.length, icon: AlertTriangle, color: "text-red-600", bg: "bg-red-50" },
          { label: "Active Tasks", value: active.length, icon: Clock, color: "text-blue-600", bg: "bg-blue-50" },
          { label: "Due This Week", value: allTasks.filter(t => isWithinWorkingDays(t.due_date, 5) && t.status !== "Completed").length, icon: Calendar, color: "text-yellow-700", bg: "bg-yellow-50" },
          { label: "Completed", value: completed.length, icon: CheckCircle2, color: "text-green-700", bg: "bg-green-50" },
          ...(showSalesCards ? [
            { label: "Meetings this month", value: salesSummary?.meetings_this_month ?? "–", icon: Handshake, color: "text-violet-700", bg: "bg-violet-50", title: "Prospects that moved to Meeting booked this calendar month" },
            { label: "Proposals out", value: salesSummary?.proposals_out ?? "–", icon: FileSignature, color: "text-amber-700", bg: "bg-amber-50", title: "Prospects at Proposal sent now" },
          ] : []),
        ].map(({ label, value, icon: Icon, color, bg, title }) => (
          <div key={label} title={title} className={`rounded-xl border border-border p-4 ${bg} flex items-center gap-3`}>
            <Icon className={`h-6 w-6 ${color}`} />
            <div><div className={`text-2xl font-bold ${color}`}>{value}</div><div className="text-xs text-muted-foreground">{label}</div></div>
          </div>
        ))}
      </div>

      {/* Tabs + Filter */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex flex-wrap gap-1 bg-muted rounded-lg p-1">
          {tabList.map(({ key, label, count, color }) => (
            <button key={key} onClick={() => setActiveTab(key)}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${activeTab === key ? "bg-card shadow text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              {label} {count > 0 && <span className={`ml-1 text-xs font-bold ${color}`}>{count}</span>}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => { const v = !showSalesCards; setShowSalesCards(v); localStorage.setItem("crm_sales_cards", v ? "1" : "0"); }}
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1" title="Show or hide the sales cards">
            <Target className="h-3.5 w-3.5" /> {showSalesCards ? "Hide" : "Show"} sales cards
          </button>
          {!assistantTab && <select value={filterType} onChange={e => setFilterType(e.target.value)}
            className="rounded-md bg-card border border-border text-foreground text-sm px-3 py-1.5">
            <option value="">All Types</option>
            {["Contract Renewal", "Trial End", "Onboarding", "Review", "Follow-up", "Milestone", "Not Won", "Custom"].map(t => <option key={t}>{t}</option>)}
          </select>}
        </div>
      </div>
      </div>
      <div className="flex-1 overflow-auto px-6 pb-6 pt-4">
      {/* Task List (or the sales assistant's Call list / Replies to approve) */}
      {activeTab === "calls" ? (
        <CallListTab onCount={n => setAssistantCounts(c => ({ ...c, calls: n }))} />
      ) : activeTab === "replies" ? (
        <RepliesToApproveTab onCount={n => setAssistantCounts(c => ({ ...c, replies: n }))} />
      ) : loading ? (
        <div className="text-center py-12 text-muted-foreground">Loading...</div>
      ) : currentList.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <CheckCircle2 className="h-12 w-12 mx-auto mb-3 opacity-30" />
          <p>No tasks here.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {currentList.map(task => {
            const client = clientMap[task.client_id];
            const overdue = isOverdue(task.due_date);
            const linkedContract = task.contract_id ? contractMap[task.contract_id] : (task.related_entity_type === "Contract" && task.related_entity_id ? contractMap[task.related_entity_id] : null);
            return (
              <div key={task.id} className={`bg-card border rounded-xl p-4 hover:border-primary/50 transition-colors ${overdue && task.status !== "Completed" ? "border-red-500/40" : "border-border"}`}>
                <div className="flex items-start gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      {task._auto && <span className="text-xs bg-orange-100 text-orange-700 border border-orange-200 rounded px-1.5 py-0.5 flex items-center gap-1"><Bell className="h-3 w-3" /> Auto</span>}
                      <span className={`text-xs rounded px-2 py-0.5 ${typeColor[task.task_type] || typeColor["Custom"]}`}>{task.task_type}</span>
                      <span className={`text-xs border rounded px-2 py-0.5 ${priorityColor[task.priority] || priorityColor["Medium"]}`}>{task.priority}</span>
                      <span className="text-xs text-muted-foreground flex items-center gap-1">{methodIcon(task.contact_method)} {task.contact_method}</span>
                    </div>
                    <p className="text-sm font-medium text-foreground">{task.title}</p>
                    {client && (
                      <div className="flex items-center gap-2 flex-wrap mt-0.5">
                        <Link to={`/clients/${client.id}`} className="text-xs text-primary hover:underline flex items-center gap-1">
                          <Building2 className="h-3 w-3" /> {client.company_name}
                        </Link>
                        {isProspect(client) && (
                          <>
                            <span className={`text-[11px] rounded px-1.5 py-0.5 ${stageClass[client.sales_stage] || "bg-slate-100 text-slate-700"}`}>Prospect · {client.sales_stage || "Targeted"}</span>
                            {scoreBand(client.lead_score) && <span className={`text-[11px] border rounded px-1.5 py-0.5 ${bandClass[scoreBand(client.lead_score)]}`}>{scoreBand(client.lead_score)} {client.lead_score}</span>}
                          </>
                        )}
                      </div>
                    )}
                    {task.notes && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{cleanNotes(task.notes)}</p>}
                    {task.outcome && <p className="text-xs text-green-700 mt-1 italic">✓ {task.outcome}</p>}
                  </div>
                  <div className="flex flex-col items-end gap-2 flex-shrink-0">
                    <span className={`text-xs font-medium ${overdue && task.status !== "Completed" ? "text-red-600" : "text-muted-foreground"}`}>
                      {overdue && task.status !== "Completed" ? "⚠ " : ""}{formatDate(task.due_date)}
                    </span>
                    {task.assigned_to && <span className="text-xs text-muted-foreground">👤 {task.assigned_to}</span>}
                    {task.status !== "Completed" && task.status !== "Cancelled" && (
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="outline" className="h-7 text-xs"
                          onClick={() => { setEditTask(task._auto ? { ...task, _auto: undefined, id: undefined, related_entity_type: "Contract", related_entity_id: task.contract_id } : task); setShowModal(true); }}>
                          Edit
                        </Button>
                        <Button size="sm" className="h-7 text-xs bg-primary hover:bg-primary/90" onClick={() => handleComplete(task)}>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 text-xs text-red-600 border-red-200 hover:bg-red-50" onClick={() => handleDelete(task)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                    {task.status === "Completed" && (
                      <Button size="sm" variant="outline" className="h-7 text-xs text-red-600 border-red-200 hover:bg-red-50" onClick={() => handleDelete(task)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Report Schedule link */}
                {extractReportScheduleId(task.notes) && (
                  <div className="mt-3 pt-3 border-t border-border flex items-center gap-2">
                    <Link
                      to="/reports"
                      className="inline-flex items-center gap-1.5 text-xs bg-cyan-50 text-cyan-700 border border-cyan-200 rounded-md px-2.5 py-1 hover:bg-cyan-100 transition-colors font-medium"
                    >
                      <FileText className="h-3 w-3" /> View Report →
                    </Link>
                  </div>
                )}

                {/* Health Check Quote button */}
                {(extractHealthCheckId(task.notes) || (task.auto_triggered && task.task_type === "Follow-up")) && (
                  <div className="mt-3 pt-3 border-t border-border flex items-center gap-2">
                    {createdQuotes[task.id] ? (
                      <Link
                        to={`/quote/${createdQuotes[task.id]}`}
                        className="inline-flex items-center gap-1.5 text-xs bg-blue-50 text-blue-700 border border-blue-200 rounded-md px-2.5 py-1 hover:bg-blue-100 transition-colors font-medium"
                      >
                        <FileText className="h-3 w-3" /> View Created Quote →
                      </Link>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs border-blue-200 text-blue-700 hover:bg-blue-50"
                        onClick={() => handleCreateQuoteFromHealthCheck(task)}
                        disabled={creatingQuote === task.id}
                      >
                        {creatingQuote === task.id
                          ? <><Loader2 className="h-3 w-3 animate-spin mr-1" /> Creating Quote...</>
                          : <><FileText className="h-3 w-3 mr-1" /> Create Quote from Health Check</>
                        }
                      </Button>
                    )}
                  </div>
                )}

                {/* Client quick-actions + Contract button */}
                {(client || linkedContract) && (
                  <div className="mt-3 pt-3 border-t border-border flex items-center gap-2 flex-wrap">
                    {client?.phone && (
                      <a href={`tel:${client.phone}`} className="inline-flex items-center gap-1.5 text-xs bg-green-50 text-green-700 border border-green-200 rounded-md px-2.5 py-1 hover:bg-green-100 transition-colors">
                        <Phone className="h-3 w-3" /> {client.phone}
                      </a>
                    )}
                    {client?.mobile && client.mobile !== client.phone && (
                      <a href={`tel:${client.mobile}`} className="inline-flex items-center gap-1.5 text-xs bg-green-50 text-green-700 border border-green-200 rounded-md px-2.5 py-1 hover:bg-green-100 transition-colors">
                        <Phone className="h-3 w-3" /> {client.mobile}
                      </a>
                    )}
                    {client?.email && (
                      <a href={`mailto:${client.email}`} className="inline-flex items-center gap-1.5 text-xs bg-blue-50 text-blue-700 border border-blue-200 rounded-md px-2.5 py-1 hover:bg-blue-100 transition-colors">
                        <Mail className="h-3 w-3" /> {client.email}
                      </a>
                    )}
                    {linkedContract && (
                      <button
                        onClick={() => setEditContract(linkedContract)}
                        className="inline-flex items-center gap-1.5 text-xs bg-purple-50 text-purple-700 border border-purple-200 rounded-md px-2.5 py-1 hover:bg-purple-100 transition-colors ml-auto">
                        <FileText className="h-3 w-3" /> {linkedContract.title || `Contract #${linkedContract.contract_number}`} · {linkedContract.status}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      </div>
      {showModal && (
        <CRMTaskFormModal
          task={editTask}
          clients={clients}
          onClose={() => { setShowModal(false); setEditTask(null); }}
          onSave={() => { setShowModal(false); setEditTask(null); loadData(); }}
        />
      )}
      {editContract && (
        <ContractFormModal
          contract={editContract}
          clients={clients}
          templates={contractTemplates}
          onClose={() => setEditContract(null)}
          onSave={() => { setEditContract(null); loadData(); }}
        />
      )}
      </div>

      {/* Call Log Sidebar */}
      <div className="w-72 flex-shrink-0 overflow-hidden">
        <CallLogSidebar clients={clients} />
      </div>
    </div>
  );
}
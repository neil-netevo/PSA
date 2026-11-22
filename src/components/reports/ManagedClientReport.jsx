import { useState } from "react";
import { base44 } from "@/api/base44Client";
import {
  FileText, Loader2, Send, ChevronDown, ChevronRight, Shield,
  Server, Receipt, Ticket, Cpu, AlertCircle, CheckCircle2, RefreshCw,
  Building2, Wifi, WifiOff, AlertTriangle, Pencil, Download, X, Check, ShieldCheck
} from "lucide-react";
import { Button } from "@/components/ui/button";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import { generateManagedReportPdf } from "@/utils/managedReportPdf";

const REPORT_PERIODS = [
  { label: "1 Day",        value: "1d" },
  { label: "Last Week",    value: "lastweek" },
  { label: "1 Week",       value: "1w" },
  { label: "Last Month",   value: "lastmonth" },
  { label: "1 Month",      value: "1m" },
  { label: "This Quarter", value: "quarter" },
  { label: "6 Months",     value: "6m" },
  { label: "1 Year",       value: "1y" },
  { label: "Last Year",    value: "lastyear" },
  { label: "Custom",       value: "custom" },
];

function toDateStr(d) { return d.toISOString().split("T")[0]; }

function getPeriodDates(value) {
  const now = new Date();
  const start = new Date();
  switch (value) {
    case "1d":       start.setDate(now.getDate() - 1); break;
    case "1w":       start.setDate(now.getDate() - 7); break;
    case "1m":       start.setMonth(now.getMonth() - 1); break;
    case "quarter":  start.setMonth(Math.floor(now.getMonth() / 3) * 3); start.setDate(1); start.setHours(0,0,0,0); break;
    case "6m":       start.setMonth(now.getMonth() - 6); break;
    case "1y":       start.setFullYear(now.getFullYear() - 1); break;
    case "lastweek": {
      const day = now.getDay();
      const diffToMonday = day === 0 ? 6 : day - 1;
      const thisMonday = new Date(now); thisMonday.setDate(now.getDate() - diffToMonday); thisMonday.setHours(0,0,0,0);
      const lastMonday = new Date(thisMonday); lastMonday.setDate(thisMonday.getDate() - 7);
      const lastSunday = new Date(thisMonday); lastSunday.setDate(thisMonday.getDate() - 1);
      return { from: toDateStr(lastMonday), to: toDateStr(lastSunday) };
    }
    case "lastmonth": {
      const firstOfPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lastOfPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: toDateStr(firstOfPrevMonth), to: toDateStr(lastOfPrevMonth) };
    }
    case "lastyear":
      return {
        from: toDateStr(new Date(now.getFullYear() - 1, 0, 1)),
        to:   toDateStr(new Date(now.getFullYear() - 1, 11, 31)),
      };
    default:         start.setMonth(now.getMonth() - 1);
  }
  return { from: toDateStr(start), to: toDateStr(now) };
}

const PRIORITY_COLOR = {
  Critical: "text-red-600 bg-red-50 border-red-200",
  High: "text-orange-600 bg-orange-50 border-orange-200",
  Medium: "text-blue-600 bg-blue-50 border-blue-200",
  Low: "text-green-600 bg-green-50 border-green-200",
};

function HealthBadge({ score }) {
  if (score == null) return null;
  const color = score >= 80 ? "text-green-700 bg-green-100" : score >= 60 ? "text-amber-700 bg-amber-100" : "text-red-700 bg-red-100";
  return <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${color}`}>{score}/100</span>;
}

function Section({ icon: SectionIcon, title, description, children }) {
  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-border bg-muted/30">
        <div className="flex items-center gap-2">
          <SectionIcon className="h-4 w-4 text-blue-500" />
          <h3 className="font-semibold text-sm text-foreground">{title}</h3>
        </div>
        {description && <p className="text-xs text-muted-foreground mt-1">{description}</p>}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

function MetricGrid({ metrics }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {metrics.map(({ label, value, color }) => (
        <div key={label} className="bg-muted rounded-lg p-3">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className={`text-xl font-bold mt-0.5 ${color || "text-foreground"}`}>{value}</p>
        </div>
      ))}
    </div>
  );
}

function DeviceCard({ device, aiReview, devIdx, editedOverview, editedRecs, onOverviewChange, onRecChange }) {
  const [expanded, setExpanded] = useState(false);
  const usageColor = (v) => v == null ? "" : v >= 90 ? "text-red-600" : v >= 75 ? "text-amber-600" : "text-green-600";
  const overview = editedOverview ?? aiReview?.overview;
  const recs = editedRecs ?? aiReview?.recommendations;

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/50 transition-colors text-left"
      >
        <div className="flex items-center gap-3">
          <Server className="h-4 w-4 text-blue-400 flex-shrink-0" />
          <div>
            <p className="font-medium text-sm text-foreground">{device.name}</p>
            <p className="text-xs text-muted-foreground">{[device.asset_type, device.manufacturer, device.model].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {device.rmm_status === "Online" ? <Wifi className="h-3 w-3 text-green-500" /> : device.rmm_status === "Offline" ? <WifiOff className="h-3 w-3 text-red-400" /> : null}
          {device.alerts_count > 0 && <span className="text-xs bg-red-100 text-red-600 px-1.5 py-0.5 rounded-full font-medium">{device.alerts_count} alerts</span>}
          {(device.security_status || device.webroot_status) === "INFECTED" && <span className="text-xs bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full font-bold">INFECTED</span>}
          {aiReview && <HealthBadge score={aiReview.health_score} />}
          {aiReview && <span className={`text-xs border px-2 py-0.5 rounded-full font-medium ${PRIORITY_COLOR[aiReview.priority] || ""}`}>{aiReview.priority}</span>}
          {expanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
        </div>
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-0 space-y-3 border-t border-border bg-muted/10">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
            {device.cpu_usage != null && <div className="bg-card rounded-lg p-2 text-center"><p className="text-xs text-muted-foreground">CPU</p><p className={`font-bold text-sm ${usageColor(device.cpu_usage)}`}>{device.cpu_usage}%</p></div>}
            {device.ram_usage != null && <div className="bg-card rounded-lg p-2 text-center"><p className="text-xs text-muted-foreground">RAM</p><p className={`font-bold text-sm ${usageColor(device.ram_usage)}`}>{device.ram_usage}%</p></div>}
            {device.disk_usage != null && <div className="bg-card rounded-lg p-2 text-center"><p className="text-xs text-muted-foreground">Disk</p><p className={`font-bold text-sm ${usageColor(device.disk_usage)}`}>{device.disk_usage}%</p></div>}
            {device.open_tickets > 0 && <div className="bg-card rounded-lg p-2 text-center"><p className="text-xs text-muted-foreground">Open Tickets</p><p className="font-bold text-sm text-amber-600">{device.open_tickets}</p></div>}
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
            {device.os && <p>OS: <span className="text-foreground">{device.os} {device.os_version}</span></p>}
            {device.purchase_date && <p>Purchased: <span className="text-foreground">{new Date(device.purchase_date).toLocaleDateString("en-GB")}</span></p>}
            {device.warranty_expiry && <p>Warranty: <span className={`font-medium ${new Date(device.warranty_expiry) < new Date() ? "text-red-600" : "text-green-600"}`}>{new Date(device.warranty_expiry).toLocaleDateString("en-GB")}</span></p>}
            {device.serial_number && <p>Serial: <span className="text-foreground font-mono">{device.serial_number}</span></p>}
            {device.last_seen && <p>Last Seen: <span className="text-foreground">{new Date(device.last_seen).toLocaleString("en-GB")}</span></p>}
          </div>

          {device.managed_backup === false && <p className="text-xs text-amber-600 flex items-center gap-1"><AlertTriangle className="h-3 w-3" /> No managed backup configured</p>}
          {device.auto_patching === false && <p className="text-xs text-amber-600 flex items-center gap-1"><AlertTriangle className="h-3 w-3" /> Auto-patching not enabled</p>}

          {aiReview && (
            <div className="bg-blue-50 border border-blue-100 rounded-lg p-3">
              <p className="text-xs font-semibold text-blue-800 mb-1 flex items-center gap-1.5"><Cpu className="h-3 w-3" /> AI Analysis <span className="text-blue-400 font-normal">(hover to edit)</span></p>
              <div className="mb-2">
                <EditableText value={overview} onChange={onOverviewChange} multiline className="text-xs text-blue-700" />
              </div>
              {recs?.length > 0 && (
                <ul className="space-y-1">
                  {recs.map((r, i) => (
                    <li key={i} className="text-xs text-blue-800 flex items-start gap-1.5">
                      <span className="text-blue-400 mt-0.5 flex-shrink-0">•</span>
                      <EditableText value={r} onChange={val => onRecChange(i, val)} className="text-xs text-blue-800" />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Inline editable text field
function EditableText({ value, onChange, multiline = false, className = "" }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const save = () => { onChange(draft); setEditing(false); };
  const cancel = () => { setDraft(value); setEditing(false); };

  if (editing) {
    return (
      <div className="space-y-1">
        {multiline
          ? <textarea className={`w-full text-sm border border-blue-300 rounded-lg px-3 py-2 bg-white resize-none focus:outline-none focus:ring-2 focus:ring-blue-400 ${className}`} rows={4} value={draft} onChange={e => setDraft(e.target.value)} autoFocus />
          : <input className={`w-full text-sm border border-blue-300 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-blue-400 ${className}`} value={draft} onChange={e => setDraft(e.target.value)} autoFocus />
        }
        <div className="flex gap-1.5">
          <button onClick={save} className="flex items-center gap-1 text-xs bg-blue-600 text-white px-2 py-1 rounded hover:bg-blue-700"><Check className="h-3 w-3" /> Save</button>
          <button onClick={cancel} className="flex items-center gap-1 text-xs bg-muted text-muted-foreground px-2 py-1 rounded hover:bg-accent"><X className="h-3 w-3" /> Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div className="group relative">
      <span className={className}>{value}</span>
      <button onClick={() => { setDraft(value); setEditing(true); }} className="ml-1.5 opacity-0 group-hover:opacity-100 transition-opacity text-blue-400 hover:text-blue-600">
        <Pencil className="h-3 w-3 inline" />
      </button>
    </div>
  );
}

export default function ManagedClientReport() {
  const [selectedClient, setSelectedClient] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [report, setReport] = useState(null);
  const [edits, setEdits] = useState({});
  const [activePeriod, setActivePeriod] = useState("1m");
  const [customFrom, setCustomFrom] = useState(() => toDateStr(new Date(Date.now() - 30 * 86400000)));
  const [customTo, setCustomTo] = useState(() => toDateStr(new Date()));

  const selectedClientId = selectedClient?.id;

  const getDateRange = () => {
    if (activePeriod === "custom") return { from: customFrom, to: customTo };
    return getPeriodDates(activePeriod);
  };

  const getPeriodLabel = () => {
    if (activePeriod === "custom") return `${customFrom} to ${customTo}`;
    return REPORT_PERIODS.find(p => p.value === activePeriod)?.label || activePeriod;
  };

  const generate = async (sendEmail = false) => {
    if (!selectedClientId) return;
    sendEmail ? setSending(true) : setLoading(true);
    setReport(null);
    setEdits({});
    const { from, to } = getDateRange();
    try {
      const res = await base44.functions.invoke('generateManagedReport', {
        client_id: selectedClientId,
        send_email: sendEmail,
        date_from: from,
        date_to: to,
      });
      setReport(res.data.data);
      if (sendEmail) alert('Report emailed to client successfully');
    } catch (e) {
      alert('Failed to generate report: ' + e.message);
    }
    sendEmail ? setSending(false) : setLoading(false);
  };

  const updateDeviceOverview = (idx, val) => setEdits(e => ({ ...e, device_overviews: { ...(e.device_overviews || {}), [idx]: val } }));
  const updateDeviceRec = (devIdx, recIdx, val) => setEdits(e => {
    const recs = { ...(e.device_recommendations || {}) };
    const base = recs[devIdx] ?? report.ai_review?.device_reviews?.[devIdx]?.recommendations ?? [];
    recs[devIdx] = base.map((r, i) => i === recIdx ? val : r);
    return { ...e, device_recommendations: recs };
  });
  const updateSummary = (val) => setEdits(e => ({ ...e, executive_summary: val }));

  const downloadPdf = () => generateManagedReportPdf(report, edits);



  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <FileText className="h-5 w-5 text-blue-500" />
          <div>
            <h2 className="font-semibold text-base">Managed Services Client Report</h2>
            <p className="text-xs text-muted-foreground">Comprehensive review pulling from contracts, invoices, support tickets, RMM monitoring and ThreatDown security — with AI-generated device analysis.</p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex-1 min-w-64">
            <label className="text-xs font-medium text-muted-foreground block mb-1">Select Client</label>
            <ClientSearchPicker
              selectedClient={selectedClient}
              onSelect={c => { setSelectedClient(c); setReport(null); }}
              placeholder="Search clients by name, email or phone..."
            />
          </div>

          {/* Period selector */}
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1.5">Report Period</label>
            <div className="flex flex-wrap gap-1.5">
              {REPORT_PERIODS.map(p => (
                <button
                  key={p.value}
                  onClick={() => setActivePeriod(p.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                    activePeriod === p.value
                      ? "bg-blue-600 text-white border-blue-600"
                      : "bg-muted text-muted-foreground border-border hover:bg-accent hover:text-foreground"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {activePeriod === "custom" && (
              <div className="flex gap-3 mt-2">
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">From</label>
                  <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)}
                    className="text-sm border border-border rounded-lg px-3 py-1.5 bg-background" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">To</label>
                  <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)}
                    className="text-sm border border-border rounded-lg px-3 py-1.5 bg-background" />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex gap-3 flex-wrap items-center mt-3">
          <Button onClick={() => generate(false)} disabled={!selectedClientId || loading || sending} className="gap-2 bg-blue-600 hover:bg-blue-700">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {loading ? "Generating..." : report ? "Regenerate" : "Generate Report"}
          </Button>
          {report && (
            <Button onClick={() => generate(true)} disabled={sending || !selectedClient?.email} variant="outline" className="gap-2">
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {sending ? "Sending..." : "Email to Client"}
            </Button>
          )}
          {report && (
            <Button onClick={downloadPdf} variant="outline" className="gap-2">
              <Download className="h-4 w-4" /> Download PDF
            </Button>
          )}
        </div>
        {report && !selectedClient?.email && <p className="text-xs text-amber-600 mt-2 flex items-center gap-1"><AlertCircle className="h-3 w-3" /> Client has no email address on file</p>}
        {!report && activePeriod !== "custom" && selectedClientId && (
          <p className="text-xs text-muted-foreground mt-2">Period: {(() => { const { from, to } = getPeriodDates(activePeriod); return `${from} → ${to}`; })()}</p>
        )}
      </div>

      {/* Report Output */}
      {report && (
        <div className="space-y-4">
          {/* Header */}
          <div className="bg-gradient-to-r from-slate-800 to-blue-900 text-white rounded-xl p-6">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-blue-300 text-xs font-medium uppercase tracking-wider">Monthly Managed Services Review</p>
                <h2 className="text-2xl font-bold mt-1">{report.client.name}</h2>
                <p className="text-slate-300 text-sm mt-1">Generated {report.report_date} · Period: {report.period}</p>
                {report.client.address && <p className="text-slate-400 text-xs mt-1">{report.client.address}</p>}
              </div>
              {report.ai_review?.overall_health_score != null && (
                <div className={`text-center px-5 py-3 rounded-xl ${report.ai_review.overall_health_score >= 80 ? "bg-green-500/20 text-green-300" : report.ai_review.overall_health_score >= 60 ? "bg-amber-500/20 text-amber-300" : "bg-red-500/20 text-red-300"}`}>
                  <p className="text-3xl font-bold">{report.ai_review.overall_health_score}</p>
                  <p className="text-xs opacity-80">Health Score</p>
                </div>
              )}
            </div>
          </div>

          {/* Executive Summary */}
          {report.ai_review?.executive_summary && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-5">
              <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                AI Executive Summary <span className="text-blue-400 font-normal normal-case">(hover to edit)</span>
              </p>
              <EditableText
                value={edits.executive_summary ?? report.ai_review.executive_summary}
                onChange={updateSummary}
                multiline
                className="text-sm text-blue-800 leading-relaxed"
              />
            </div>
          )}

          {/* Contracts */}
          <Section icon={Building2} title="Contract & Services" description="Your active managed services agreements and the scope of IT support we provide.">
            {report.contracts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No active contracts found.</p>
            ) : (
              <div className="space-y-3">
                {report.contracts.map((c, i) => (
                  <div key={i} className="flex items-center justify-between bg-muted rounded-lg px-4 py-3">
                    <div>
                      <p className="font-medium text-sm">{c.title}</p>
                      <p className="text-xs text-muted-foreground">{c.billing_cycle} · Expires {c.end_date || "N/A"}</p>
                      {c.services?.length > 0 && <p className="text-xs text-muted-foreground mt-0.5">Services: {c.services.map(s=>s.name||s).join(", ")}</p>}
                    </div>
                    <p className="font-bold text-blue-600">£{(c.value||0).toFixed(2)}</p>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* Financials */}
          <Section icon={Receipt} title="Financial Summary (Last 12 Months)" description="A summary of your invoices and payments over the past year with us.">
            <MetricGrid metrics={[
              { label: "Total Billed", value: `£${(report.financials.total_billed_12m||0).toFixed(0)}` },
              { label: "Total Paid", value: `£${(report.financials.total_paid_12m||0).toFixed(0)}`, color: "text-green-600" },
              { label: "Outstanding", value: `£${(report.financials.outstanding||0).toFixed(0)}`, color: report.financials.outstanding > 0 ? "text-red-600" : "text-green-600" },
            ]} />
            {report.financials.overdue_count > 0 && (
              <div className="flex items-center gap-2 mt-3 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                {report.financials.overdue_count} overdue invoice(s) — please contact us to arrange payment.
              </div>
            )}
            {report.financials.recent_payments?.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-medium text-muted-foreground mb-2">Recent Payments</p>
                <div className="space-y-1.5">
                  {report.financials.recent_payments.map((p, i) => (
                    <div key={i} className="flex justify-between text-xs bg-muted rounded px-3 py-2">
                      <span className="text-muted-foreground">{p.payment_date ? new Date(p.payment_date).toLocaleDateString("en-GB") : "—"} · {p.invoice_number} · {p.payment_type}</span>
                      <span className="font-semibold text-green-600">£{parseFloat(p.amount||0).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Section>

          {/* Support */}
          <Section icon={Ticket} title="Support Activity (Last 30 Days)" description="Support tickets represent issues, maintenance tasks, and requests we've handled. Open tickets are items currently being worked on.">
            <MetricGrid metrics={[
              { label: "Open Tickets", value: report.support.open_tickets, color: report.support.open_tickets > 0 ? "text-amber-600" : "text-green-600" },
              { label: "Raised (30d)", value: report.support.tickets_last_30d },
              { label: "Resolved (30d)", value: report.support.resolved_last_30d, color: "text-green-600" },
            ]} />
            {report.support.critical_open > 0 && (
              <div className="flex items-center gap-2 mt-3 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                {report.support.critical_open} CRITICAL ticket(s) open — please contact us immediately.
              </div>
            )}
            {report.support.open_ticket_list?.length > 0 && (
              <div className="mt-4 space-y-1.5">
                {report.support.open_ticket_list.map((t, i) => (
                  <div key={i} className="flex items-center justify-between text-xs bg-muted rounded px-3 py-2">
                    <span className="font-mono text-muted-foreground">#{t.number}</span>
                    <span className="flex-1 mx-3 text-foreground truncate">{t.title}</span>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${t.priority === "Critical" ? "bg-red-100 text-red-600" : t.priority === "High" ? "bg-orange-100 text-orange-600" : "bg-blue-100 text-blue-600"}`}>{t.priority}</span>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* Security */}
          {report.security && (
            <Section icon={Shield} title="Security Overview" description="ThreatDown provides real-time protection against malware and other threats on your managed devices. An active threat means something was found that has not been removed yet.">
              {report.security.active_infection && (
                <div className="flex items-start gap-3 p-3 bg-red-100 border border-red-400 rounded-lg mb-4">
                  <AlertCircle className="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-sm text-red-800">Active Threat</p>
                    <p className="text-xs text-red-700">{report.security.infected_devices ?? report.security.pcs_infected_24h} device(s) have a threat that has not been removed yet. Please contact us urgently.</p>
                  </div>
                </div>
              )}
              <MetricGrid metrics={[
                { label: "Protected Devices", value: report.security.total_managed },
                { label: "Threats Stopped (30d)", value: report.security.threats_30d ?? report.security.pcs_infected_24h ?? 0 },
                { label: "Status", value: report.security.active_infection ? "Action Needed" : "Protected", color: report.security.active_infection ? "text-red-600" : "text-green-600" },
              ]} />
              {report.security.endpoints?.length > 0 && (
                <div className="mt-4 space-y-1.5">
                  {report.security.endpoints.map((ep, i) => (
                    <div key={i} className="flex items-center justify-between text-xs bg-muted rounded px-3 py-2">
                      <span className="font-medium text-foreground">{ep.name}</span>
                      <span className="text-muted-foreground">{ep.os}</span>
                      {ep.infected
                        ? <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-600 font-bold">INFECTED</span>
                        : <span className="px-2 py-0.5 rounded-full bg-green-100 text-green-600 flex items-center gap-1"><CheckCircle2 className="h-3 w-3" />Clean</span>}
                    </div>
                  ))}
                </div>
              )}
            </Section>
          )}

          {/* Patching */}
          {report.patching && (
            <Section icon={ShieldCheck} title="Patch Management" description="Windows and software update status across all NetLock-managed devices in your environment.">
              {report.patching.critical_pending > 0 && (
                <div className="flex items-start gap-3 p-3 bg-red-100 border border-red-400 rounded-lg mb-4">
                  <AlertCircle className="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-sm text-red-800">Critical Patches Pending</p>
                    <p className="text-xs text-red-700">{report.patching.critical_pending} critical/important update{report.patching.critical_pending !== 1 ? "s" : ""} are outstanding — these should be applied promptly to reduce security risk.</p>
                  </div>
                </div>
              )}
              <MetricGrid metrics={[
                { label: "Updates Pending", value: report.patching.pending, color: report.patching.pending > 0 ? "text-amber-600" : "text-green-600" },
                { label: "Critical / Important", value: report.patching.critical_pending, color: report.patching.critical_pending > 0 ? "text-red-600" : "text-green-600" },
                { label: "Failed Updates", value: report.patching.failed, color: report.patching.failed > 0 ? "text-red-600" : "text-green-600" },
                { label: "Installed (All Time)", value: report.patching.installed, color: "text-green-600" },
                { label: "Devices with Pending", value: report.patching.devices_with_pending },
                { label: "Total Devices", value: report.patching.total_devices },
              ]} />
              {report.patching.devices_needing_patches?.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs font-medium text-muted-foreground mb-2">Devices Requiring Attention</p>
                  <div className="space-y-1.5">
                    {report.patching.devices_needing_patches.map((d, i) => (
                      <div key={i} className="flex items-center justify-between text-xs bg-muted rounded px-3 py-2">
                        <span className="font-medium text-foreground">{d.device_name}</span>
                        <div className="flex items-center gap-2">
                          {d.critical_count > 0 && <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-600 font-medium">{d.critical_count} critical</span>}
                          {d.pending_count > 0 && <span className="px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700">{d.pending_count} pending</span>}
                          {d.failed_count > 0 && <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-600">{d.failed_count} failed</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Section>
          )}

          {/* Devices */}
          {report.devices?.length > 0 && (
            <Section icon={Server} title={`Device Health & AI Analysis (${report.devices.length} device${report.devices.length !== 1 ? "s" : ""})`} description="Each managed device has been reviewed using real-time metrics and AI analysis. Expand each device to see recommendations.">
              <div className="space-y-2">
                {report.devices.map((device, i) => {
                  const aiReview = report.ai_review?.device_reviews?.find(r =>
                    r.device_name?.toLowerCase() === (device.name || "").toLowerCase()
                  );
                  const devIdx = report.ai_review?.device_reviews?.findIndex(r =>
                    r.device_name?.toLowerCase() === (device.name || "").toLowerCase()
                  );
                  return (
                    <DeviceCard
                      key={device.id || i}
                      device={device}
                      aiReview={aiReview}
                      devIdx={devIdx}
                      editedOverview={edits.device_overviews?.[devIdx]}
                      editedRecs={edits.device_recommendations?.[devIdx]}
                      onOverviewChange={val => updateDeviceOverview(devIdx, val)}
                      onRecChange={(recIdx, val) => updateDeviceRec(devIdx, recIdx, val)}
                    />
                  );
                })}
              </div>
            </Section>
          )}
        </div>
      )}
    </div>
  );
}
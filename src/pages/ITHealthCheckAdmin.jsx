import { generateQuoteNumber } from "@/lib/quoteNumber";
import { useState, useEffect } from "react";
import { vatFor } from "@/lib/vat";
import { base44 } from "@/api/base44Client";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, TrendingUp, Users, AlertTriangle, CheckCircle, UserPlus, FileText, ClipboardList, ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import CeSubmissionDetail from "@/components/healthcheck/CeSubmissionDetail";
import PriceListModal from "@/components/healthcheck/PriceListModal";

const bandColor = { Good: "text-green-400", Fair: "text-amber-400", "At Risk": "text-red-400", "Likely to pass": "text-green-400", Close: "text-amber-400", "Not ready yet": "text-red-400" };
const bandBg = { Good: "bg-green-400/10 border-green-400/30 text-green-400", Fair: "bg-amber-400/10 border-amber-400/30 text-amber-400", "At Risk": "bg-red-400/10 border-red-400/30 text-red-400",
  "Likely to pass": "bg-green-400/10 border-green-400/30 text-green-400", Close: "bg-amber-400/10 border-amber-400/30 text-amber-400", "Not ready yet": "bg-red-400/10 border-red-400/30 text-red-400" };
const isCe = (s) => s.check_type === "cyber-essentials";

// Recommendations that map to suggested services for a quote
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

export default function ITHealthCheckAdmin() {
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [kind, setKind] = useState("all"); // all | it | ce
  const [prices, setPrices] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    base44.entities.ITHealthCheck.list("-submitted_at", 200).then(async (data) => {
      setSubmissions(data);
      setLoading(false);
      // ?id=… opens one submission (links from pipeline tasks).
      const id = new URLSearchParams(window.location.search).get("id");
      if (id) setSelected(data.find(s => s.id === id) || (await base44.entities.ITHealthCheck.filter({ id }))[0] || null);
    });
  }, []);

  const all = submissions;
  const shown = kind === "all" ? all : all.filter(s => (kind === "ce") === isCe(s));
  const itOnes = shown.filter(s => !isCe(s));
  const avg = itOnes.length ? Math.round(itOnes.reduce((s, x) => s + (x.score || 0), 0) / itOnes.length) : 0;
  const atRisk = shown.filter((s) => s.rating === "At Risk" || s.rating === "Not ready yet").length;
  const good = shown.filter((s) => s.rating === "Good" || s.rating === "Likely to pass").length;

  if (selected) {
    return isCe(selected) ? <CeSubmissionDetail submission={selected} onBack={() => setSelected(null)} /> : <SubmissionDetail submission={selected} onBack={() => setSelected(null)} />;
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">Health Check — Submissions</h1>
        <p className="text-muted-foreground text-sm mt-1">Public IT Health Check (/it-health-check) and Cyber Essentials Readiness Check (/cyber-essentials-check) submissions, newest first.</p>
        <div className="flex items-center gap-1 mt-3 flex-wrap">
          {[["all", "All"], ["it", "IT Health Check"], ["ce", "Cyber Essentials"]].map(([k, l]) => (
            <button key={k} onClick={() => setKind(k)} className={`text-xs px-2.5 py-1 rounded ${kind === k ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{l}</button>
          ))}
          {["admin", "manager"].includes(user?.role) && <Button size="sm" variant="outline" className="h-7 text-xs ml-auto" onClick={() => setPrices(true)}>Cyber Essentials booking link and prices</Button>}
        </div>
        {prices && <PriceListModal onClose={() => setPrices(false)} />}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {[
          { label: "Total Leads", value: shown.length, icon: <Users className="h-4 w-4" />, color: "text-primary" },
          { label: "Avg IT score", value: itOnes.length ? `${avg}/50` : "—", icon: <TrendingUp className="h-4 w-4" />, color: "text-blue-500" },
          { label: "At Risk / Not ready", value: atRisk, icon: <AlertTriangle className="h-4 w-4" />, color: "text-red-500" },
          { label: "Good / Likely to pass", value: good, icon: <CheckCircle className="h-4 w-4" />, color: "text-green-500" },
        ].map((s) => (
          <div key={s.label} className="bg-card border border-border rounded-xl p-4">
            <div className={`${s.color} mb-2`}>{s.icon}</div>
            <div className="text-2xl font-bold text-foreground">{s.value}</div>
            <div className="text-xs text-muted-foreground">{s.label}</div>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-32">
          <div className="animate-spin h-6 w-6 border-b-2 border-primary rounded-full" />
        </div>
      ) : shown.length === 0 ? (
        <div className="bg-card border border-border rounded-xl p-12 text-center">
          <p className="text-muted-foreground">No submissions yet. Share your health check link to get started.</p>
          <p className="text-xs text-muted-foreground mt-2 font-mono">/it-health-check</p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted border-b border-border">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Date</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Check</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Company</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Contact</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Email</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Phone</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Score</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Rating</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.id} className="border-b border-border hover:bg-muted/40 cursor-pointer transition-colors" onClick={() => setSelected(s)}>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {s.submitted_at ? new Date(s.submitted_at).toLocaleString("en-GB") : new Date(s.created_date).toLocaleString("en-GB")}
                  </td>
                  <td className="px-4 py-3 text-xs">{isCe(s) ? <span className="text-cyan-600 font-medium">Cyber Essentials</span> : "IT Health Check"}</td>
                  <td className="px-4 py-3 font-medium text-foreground">{s.company_name}</td>
                  <td className="px-4 py-3 text-sm">{s.contact_name}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{s.email}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{s.phone || "—"}</td>
                  <td className="px-4 py-3 font-bold text-sm">
                    <span className={bandColor[s.rating] || "text-foreground"}>{s.score}</span>
                    <span className="text-muted-foreground font-normal">/{s.max_score || (isCe(s) ? 26 : 50)}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-1 rounded-full border font-medium ${bandBg[s.rating] || ""}`}>{s.rating}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function SubmissionDetail({ submission, onBack }) {
  const navigate = useNavigate();
  const { contact_name, company_name, email, phone, score, rating, recommendations, highest_risk_flags, answers, submitted_at } = submission;
  const bandColors = { Good: "#22C55E", Fair: "#F59E0B", "At Risk": "#EF4444" };
  const color = bandColors[rating] || "#F59E0B";

  const [busy, setBusy] = useState(null); // 'client' | 'quote' | 'crm'
  const [linkedClientId, setLinkedClientId] = useState(submission.linked_client_id || null);
  const [linkedQuoteId, setLinkedQuoteId] = useState(submission.linked_quote_id || null);
  const [linkedCrmId, setLinkedCrmId] = useState(submission.linked_crm_id || null);
  const [msg, setMsg] = useState(null);

  // Determine which answer keys scored 0 (at risk) — these map to quote line items
  const riskKeys = answers ? Object.entries(answers).filter(([, v]) => Number(v) === 0).map(([k]) => k) : [];
  const suggestedServices = riskKeys.filter(k => QUOTE_SERVICE_MAP[k]).map(k => QUOTE_SERVICE_MAP[k]);

  const handleCreateClient = async () => {
    setBusy("client");
    setMsg(null);
    try {
      // Check if a client already exists by email or company name
      const allClients = await base44.entities.Client.filter({ archived: false }, "-created_date", 5000);
      const emailMatch = email ? allClients.find(c => c.email?.toLowerCase() === email.toLowerCase()) : null;
      const nameMatch = !emailMatch && company_name ? allClients.find(c => c.company_name?.toLowerCase() === company_name.toLowerCase()) : null;
      const existing = emailMatch || nameMatch;

      if (existing) {
        await base44.entities.ITHealthCheck.update(submission.id, { linked_client_id: existing.id });
        setLinkedClientId(existing.id);
        setMsg({ type: "success", text: `Linked to existing client "${existing.company_name}" (matched by ${emailMatch ? "email" : "company name"}).` });
      } else {
        const nameParts = contact_name.trim().split(" ");
        const first_name = nameParts[0] || "";
        const last_name = nameParts.slice(1).join(" ") || "";
        const client = await base44.entities.Client.create({
          company_name,
          first_name,
          last_name,
          email,
          mobile: phone || "",
          client_type: "Prospect",
          status: "Prospect",
          client_category: "Business",
          legal_form: "Unknown",
          lead_source: "Health Check",
          sales_stage: "Engaged",
          notes: `Lead from IT Health Check. Score: ${score}/50 — ${rating}`,
        });
        await base44.entities.ITHealthCheck.update(submission.id, { linked_client_id: client.id });
        setLinkedClientId(client.id);
        setMsg({ type: "success", text: `Client "${company_name}" created successfully.` });
      }
    } catch (e) {
      setMsg({ type: "error", text: e.message });
    }
    setBusy(null);
  };

  const handleCreateQuote = async () => {
    if (!linkedClientId) { setMsg({ type: "error", text: "Please create a client first." }); return; }
    setBusy("quote");
    setMsg(null);
    try {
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
        description: `Based on your IT Health Check (Score: ${score}/50 — ${rating}), we recommend the following services to address your highest-risk areas.`,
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
        client_id: linkedClientId,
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

      await base44.entities.ITHealthCheck.update(submission.id, { linked_quote_id: quote.id });
      setLinkedQuoteId(quote.id);
      setMsg({ type: "success", text: `Quote created with ${items.length} recommended service(s).` });
    } catch (e) {
      setMsg({ type: "error", text: e.message });
    }
    setBusy(null);
  };

  const handleCreateCrmTask = async () => {
    if (!linkedClientId) { setMsg({ type: "error", text: "Please create a client first." }); return; }
    setBusy("crm");
    setMsg(null);
    try {
      const due = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
      const task = await base44.entities.CRMTask.create({
          client_id: linkedClientId,
          title: `IT Health Check Follow-up — ${company_name} (${rating} ${score}/50)`,
          task_type: "Follow-up",
          contact_method: "Email",
          status: "Pending",
          priority: rating === "At Risk" ? "High" : rating === "Fair" ? "Medium" : "Low",
          due_date: due,
          notes: `Lead from IT Health Check.\nContact: ${contact_name}\nEmail: ${email}\nPhone: ${phone || "—"}\nScore: ${score}/50 — ${rating}\n\nTop risks:\n${(highest_risk_flags || []).join("\n")}\n\n[health_check_id:${submission.id}]`,
          ...(linkedQuoteId ? { related_entity_type: "Quote", related_entity_id: linkedQuoteId } : {}),
          auto_triggered: true,
        });
      await base44.entities.ITHealthCheck.update(submission.id, { linked_crm_id: task.id });
      setLinkedCrmId(task.id);
      setMsg({ type: "success", text: "CRM follow-up task created." });
    } catch (e) {
      setMsg({ type: "error", text: e.message });
    }
    setBusy(null);
  };

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <button onClick={onBack} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors">
        <ArrowLeft className="h-4 w-4" /> Back to submissions
      </button>

      <div className="space-y-5">
        {/* Header */}
        <div className="bg-card border border-border rounded-xl p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-xl font-bold text-foreground">{company_name}</h2>
              <p className="text-muted-foreground text-sm">{contact_name} · {email} {phone ? `· ${phone}` : ""}</p>
              <p className="text-xs text-muted-foreground mt-1">{submitted_at ? new Date(submitted_at).toLocaleString("en-GB") : ""}</p>
            </div>
            <div className="text-right">
              <div className="text-4xl font-black" style={{ color }}>{score}<span className="text-lg font-light text-muted-foreground">/50</span></div>
              <span className={`text-xs px-2 py-1 rounded-full border font-medium ${bandBg[rating] || ""}`}>{rating}</span>
            </div>
          </div>
        </div>

        {/* Actions panel */}
        <div className="bg-card border border-border rounded-xl p-5">
          <h3 className="text-sm font-semibold text-foreground mb-4">⚡ Actions</h3>

          {msg && (
            <div className={`mb-4 text-sm px-4 py-2.5 rounded-lg ${msg.type === "success" ? "bg-green-500/10 text-green-400 border border-green-500/20" : "bg-red-500/10 text-red-400 border border-red-500/20"}`}>
              {msg.text}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Create Client */}
            <div className="border border-border rounded-lg p-3 flex flex-col gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <UserPlus className="h-4 w-4 text-primary" /> Client
              </div>
              {linkedClientId ? (
                <Link to={`/clients/${linkedClientId}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                  <ExternalLink className="h-3 w-3" /> View Client →
                </Link>
              ) : (
                <Button size="sm" variant="outline" className="w-full text-xs" onClick={handleCreateClient} disabled={!!busy}>
                  {busy === "client" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Create Client"}
                </Button>
              )}
            </div>

            {/* Create Quote */}
            <div className="border border-border rounded-lg p-3 flex flex-col gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <FileText className="h-4 w-4 text-blue-500" /> Quote
              </div>
              {linkedQuoteId ? (
                <Link to={`/quote/${linkedQuoteId}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                  <ExternalLink className="h-3 w-3" /> View Quote →
                </Link>
              ) : (
                <Button size="sm" variant="outline" className="w-full text-xs" onClick={handleCreateQuote} disabled={!!busy || !linkedClientId}>
                  {busy === "quote" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : suggestedServices.length > 0 ? `Create Quote (${suggestedServices.length} items)` : "Create Quote"}
                </Button>
              )}
              {!linkedClientId && <p className="text-xs text-muted-foreground">Create client first</p>}
            </div>

            {/* Create CRM Task */}
            <div className="border border-border rounded-lg p-3 flex flex-col gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <ClipboardList className="h-4 w-4 text-yellow-500" /> CRM Task
              </div>
              {linkedCrmId ? (
                <Link to="/crm" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                  <ExternalLink className="h-3 w-3" /> View in CRM →
                </Link>
              ) : (
                <Button size="sm" variant="outline" className="w-full text-xs" onClick={handleCreateCrmTask} disabled={!!busy || !linkedClientId}>
                  {busy === "crm" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Create CRM Task"}
                </Button>
              )}
              {!linkedClientId && <p className="text-xs text-muted-foreground">Create client first</p>}
            </div>
          </div>

          {/* Suggested quote services preview */}
          {suggestedServices.length > 0 && !linkedQuoteId && (
            <div className="mt-4 pt-4 border-t border-border">
              <p className="text-xs text-muted-foreground mb-2">Services that will be included in the quote ({suggestedServices.length}):</p>
              <div className="space-y-1">
                {suggestedServices.map((s, i) => (
                  <div key={i} className="flex items-center justify-between text-xs">
                    <span className="text-foreground">{s.name}</span>
                    <span className="text-muted-foreground">£{s.price.toFixed(2)}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between text-xs font-semibold border-t border-border pt-1 mt-1">
                  <span className="text-foreground">Total{vatFor().on ? " (ex VAT)" : ""}</span>
                  <span className="text-foreground">£{suggestedServices.reduce((s, x) => s + x.price, 0).toFixed(2)}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Risk flags */}
        {highest_risk_flags?.length > 0 && (
          <div className="bg-red-500/5 border border-red-500/20 rounded-xl p-4">
            <h3 className="text-sm font-semibold text-red-400 mb-3">🚩 Highest Risk Flags</h3>
            <ul className="space-y-1.5">
              {highest_risk_flags.map((f, i) => (
                <li key={i} className="text-sm text-red-300 flex gap-2"><span>✕</span>{f}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Recommendations */}
        {recommendations?.length > 0 && (
          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="text-sm font-semibold text-foreground mb-3">💡 Recommendations Sent</h3>
            <ul className="space-y-2">
              {recommendations.map((r, i) => (
                <li key={i} className="text-sm text-muted-foreground flex gap-2 leading-relaxed"><span className="text-primary mt-0.5 shrink-0">→</span>{r}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Full answers */}
        {answers && (
          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="text-sm font-semibold text-foreground mb-3">📋 Full Answer Breakdown</h3>
            <div className="space-y-1">
              {Object.entries(answers).map(([key, val]) => {
                const v = Number(val);
                const scoreColor = v === 0 ? "text-red-400 bg-red-500/10" : v === 1 ? "text-amber-400 bg-amber-500/10" : "text-green-400 bg-green-500/10";
                const scoreLabel = v === 0 ? "At Risk" : v === 1 ? "Fair" : "Good";
                return (
                  <div key={key} className="flex items-center justify-between py-1.5 border-b border-border/50 last:border-0">
                    <span className="text-xs text-muted-foreground capitalize">{key.replace(/_/g, " ")}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${scoreColor}`}>{scoreLabel} ({v})</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
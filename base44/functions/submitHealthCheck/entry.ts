import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { escapeHtml } from '../../shared/urlValidation.ts';

const RECOMMENDATIONS_MAP = {
  mfa: "Enable Multi-Factor Authentication (MFA) immediately — it blocks over 99% of account takeover attacks and takes less than an hour to set up.",
  antivirus: "Deploy business-grade endpoint protection across all devices. Consumer antivirus is not sufficient for business environments.",
  phishing_history: "Conduct an urgent security review and implement phishing simulation training for all staff to prevent future incidents.",
  email_filtering: "Implement advanced email filtering (such as Microsoft Defender or Proofpoint) to block phishing, spam, and malicious attachments.",
  cyber_essentials: "Work towards Cyber Essentials certification — it's a government-backed scheme that demonstrates a baseline of cyber security and can reduce your insurance premiums.",
  backs_up: "Implement a 3-2-1 backup strategy urgently: 3 copies of data, on 2 different media, with 1 offsite. Data loss without backups can be catastrophic.",
  backup_location: "Move your backups offsite or to a cloud location. On-site-only backups are lost in the event of fire, flood, or ransomware.",
  restore_test: "Test your backup restore process quarterly. A backup you've never tested is not a backup you can rely on.",
  m365_backup: "Add a third-party backup for your Microsoft 365 or Google Workspace data. Microsoft and Google do not provide full backup protection by default.",
  ransomware_protection: "Implement immutable (air-gapped) backups to protect against ransomware — standard backups can be encrypted by ransomware too.",
  cyber_insurance: "Consider cyber liability insurance — the average UK SME data breach costs £3,230 and cyber insurance can cover recovery costs, legal fees, and reputational damage.",
  business_continuity: "Create a Business Continuity and Disaster Recovery (BCDR) plan. Without one, a significant incident could take your business weeks to recover from.",
  password_policy: "Enforce a password policy and deploy a business password manager. Weak or reused passwords are the #1 cause of data breaches.",
  dedicated_it: "Engage a Managed IT Services Provider (MSP) to proactively manage and monitor your IT — reactive support is always more expensive than prevention.",
  staff_training: "Introduce regular cybersecurity awareness training for all staff. Human error is responsible for over 80% of cyber incidents.",
  software_updates: "Set all devices to receive automatic security patches. Unpatched systems are a leading cause of ransomware infections.",
  recent_outage: "Review your IT resilience and SLA arrangements. Frequent outages indicate systemic issues that a managed service provider can resolve proactively.",
  sensitive_data: "Undertake a GDPR data audit to ensure you are handling sensitive data lawfully. Fines for non-compliance can be significant.",
  regulatory: "Engage a compliance specialist or IT provider to assess and close your regulatory gaps before an audit or incident forces the issue.",
};

const RISK_LABELS = {
  mfa: "No Multi-Factor Authentication in place",
  antivirus: "No business-grade antivirus / endpoint protection",
  phishing_history: "Previous phishing attack or data breach",
  email_filtering: "No email filtering in place",
  cyber_essentials: "Not Cyber Essentials certified",
  backs_up: "No regular data backup",
  backup_location: "Backups stored on-site only",
  restore_test: "Backup restore never tested",
  m365_backup: "No backup for Microsoft 365 / Google Workspace",
  ransomware_protection: "No ransomware / immutable backup protection",
  cyber_insurance: "No cyber liability insurance",
  business_continuity: "No Business Continuity / DR plan",
  password_policy: "No enforced password policy",
  dedicated_it: "No dedicated IT support or managed provider",
  staff_training: "No cybersecurity training for staff",
  software_updates: "Devices not regularly patched or updated",
  recent_outage: "Significant IT outage in last 12 months",
  sensitive_data: "Sensitive data stored without proper compliance",
  regulatory: "Regulatory compliance gaps identified",
};

function scoreAnswers(answers) {
  return Object.values(answers).reduce((sum, val) => sum + (Number(val) || 0), 0);
}

function getRating(score) {
  if (score >= 40) return "Good";
  if (score >= 25) return "Fair";
  return "At Risk";
}

function getRecsAndFlags(answers) {
  // Sort by score ascending (lowest = highest risk)
  const sorted = Object.entries(answers)
    .filter(([key]) => RECOMMENDATIONS_MAP[key])
    .sort(([, a], [, b]) => Number(a) - Number(b));

  const highRiskKeys = sorted.filter(([, v]) => Number(v) === 0).map(([k]) => k);
  const medRiskKeys = sorted.filter(([, v]) => Number(v) === 1).map(([k]) => k);

  // Top 3 risk flags (prioritise 0-score)
  const flagKeys = [...highRiskKeys, ...medRiskKeys].slice(0, 3);
  const highest_risk_flags = flagKeys
    .filter((k) => RISK_LABELS[k])
    .map((k) => RISK_LABELS[k]);

  // Recommendations: all 0-score first, then 1-score, max 8
  const recKeys = [...highRiskKeys, ...medRiskKeys].slice(0, 8);
  const recommendations = recKeys
    .filter((k) => RECOMMENDATIONS_MAP[k])
    .map((k) => RECOMMENDATIONS_MAP[k]);

  return { recommendations, highest_risk_flags };
}

function buildUserEmailHtml({ contact_name, company_name, score, rating, recommendations, highest_risk_flags }) {
  const bandColors = { Good: "#22C55E", Fair: "#F59E0B", "At Risk": "#EF4444" };
  const color = bandColors[rating] || "#F59E0B";
  const safeName = escapeHtml(contact_name);
  const safeCompany = escapeHtml(company_name);
  const recsHtml = recommendations.map(r => `<li style="margin-bottom:8px;">${r}</li>`).join("");
  const flagsHtml = highest_risk_flags.map(f => `<li style="margin-bottom:6px;color:#EF4444;">${f}</li>`).join("");

  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#0A2A35;font-family:Arial,sans-serif;">
  <div style="max-width:600px;margin:0 auto;padding:40px 20px;">
    <div style="background:#0A2A35;padding:20px 0;text-align:center;border-bottom:2px solid #00BCD4;margin-bottom:30px;">
      <h1 style="color:#00BCD4;margin:0;font-size:22px;font-weight:700;">ClickIT Group Ltd</h1>
      <p style="color:rgba(255,255,255,0.5);margin:4px 0 0;font-size:13px;">IT Health Check Results</p>
    </div>
    <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:16px;padding:32px;text-align:center;margin-bottom:24px;">
      <p style="color:rgba(255,255,255,0.6);font-size:13px;margin-bottom:8px;">Hi ${safeName}, your IT Health Score for ${safeCompany} is:</p>
      <div style="font-size:72px;font-weight:900;color:${color};line-height:1;">${score}<span style="font-size:28px;font-weight:300;color:rgba(255,255,255,0.4);"> / 50</span></div>
      <div style="display:inline-block;margin-top:12px;padding:6px 18px;border-radius:20px;background:rgba(255,255,255,0.08);color:${color};font-weight:700;font-size:14px;">${rating}</div>
    </div>
    ${highest_risk_flags.length ? `
    <div style="background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.2);border-radius:12px;padding:20px;margin-bottom:20px;">
      <h3 style="color:#FCA5A5;font-size:14px;margin:0 0 12px;">🚩 Highest Risk Areas</h3>
      <ul style="color:#FCA5A5;font-size:13px;padding-left:20px;margin:0;">${flagsHtml}</ul>
    </div>` : ""}
    ${recommendations.length ? `
    <div style="background:rgba(0,188,212,0.07);border:1px solid rgba(0,188,212,0.2);border-radius:12px;padding:20px;margin-bottom:24px;">
      <h3 style="color:#00BCD4;font-size:14px;margin:0 0 12px;">💡 Your Recommendations</h3>
      <ul style="color:rgba(255,255,255,0.8);font-size:13px;padding-left:20px;margin:0;">${recsHtml}</ul>
    </div>` : ""}
    <div style="text-align:center;padding:24px;background:rgba(0,188,212,0.08);border:1px solid rgba(0,188,212,0.25);border-radius:16px;">
      <p style="color:white;font-size:16px;font-weight:700;margin:0 0 8px;">Want to fix these gaps?</p>
      <p style="color:rgba(255,255,255,0.6);font-size:13px;margin:0 0 16px;">Book a free 30-minute consultation with our IT specialists.</p>
      <a href="mailto:help@clickitservice.co.uk?subject=IT Health Check - Free Consultation Request" style="display:inline-block;background:#00BCD4;color:#0A2A35;font-weight:700;font-size:14px;padding:12px 28px;border-radius:10px;text-decoration:none;">Book a Free Consultation →</a>
    </div>
    <p style="color:rgba(255,255,255,0.25);font-size:11px;text-align:center;margin-top:24px;">ClickIT Group Ltd · Rugeley, Staffordshire · help@clickitservice.co.uk</p>
  </div>
</body>
</html>`;
}

function buildStaffEmailHtml({ contact_name, company_name, email, phone, score, rating, answers, recommendations, highest_risk_flags }) {
  const bandColors = { Good: "#22C55E", Fair: "#F59E0B", "At Risk": "#EF4444" };
  const color = bandColors[rating] || "#F59E0B";
  const safeName = escapeHtml(contact_name);
  const safeCompany = escapeHtml(company_name);
  const safeEmail = escapeHtml(email);
  const safePhone = escapeHtml(phone);
  const answersRows = Object.entries(answers).map(([k, v]) =>
    `<tr><td style="padding:6px 10px;border-bottom:1px solid #eee;font-size:12px;color:#333;">${escapeHtml(k)}</td><td style="padding:6px 10px;border-bottom:1px solid #eee;font-size:12px;font-weight:600;color:${Number(v) === 0 ? '#EF4444' : Number(v) === 1 ? '#F59E0B' : '#22C55E'}">${Number(v) === 0 ? '0 (Risk)' : Number(v) === 1 ? '1 (Fair)' : '2 (Good)'}</td></tr>`
  ).join("");
  const flagsHtml = highest_risk_flags.map(f => `<li style="margin-bottom:6px;color:#dc2626;font-weight:600;">${f}</li>`).join("");
  const recsHtml = recommendations.map(r => `<li style="margin-bottom:6px;">${r}</li>`).join("");

  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:24px;background:#f9fafb;font-family:Arial,sans-serif;">
  <div style="max-width:640px;margin:0 auto;background:white;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">
    <div style="background:#0A2A35;padding:20px 24px;">
      <h1 style="color:#00BCD4;margin:0;font-size:18px;">New IT Health Check Submission</h1>
      <p style="color:rgba(255,255,255,0.6);margin:4px 0 0;font-size:13px;">${new Date().toLocaleString('en-GB')}</p>
    </div>
    <div style="padding:24px;">
      <table style="width:100%;margin-bottom:20px;border-collapse:collapse;">
        <tr><td style="padding:6px 0;font-size:13px;color:#6b7280;width:120px;">Name</td><td style="font-size:13px;font-weight:600;color:#111;">${safeName}</td></tr>
        <tr><td style="padding:6px 0;font-size:13px;color:#6b7280;">Company</td><td style="font-size:13px;font-weight:600;color:#111;">${safeCompany}</td></tr>
        <tr><td style="padding:6px 0;font-size:13px;color:#6b7280;">Email</td><td style="font-size:13px;font-weight:600;color:#111;">${safeEmail}</td></tr>
        <tr><td style="padding:6px 0;font-size:13px;color:#6b7280;">Phone</td><td style="font-size:13px;font-weight:600;color:#111;">${safePhone || '—'}</td></tr>
        <tr><td style="padding:6px 0;font-size:13px;color:#6b7280;">Score</td><td style="font-size:20px;font-weight:900;color:${color};">${score} / 50 — ${rating}</td></tr>
      </table>
      <div style="background:#fff5f5;border:1px solid #fecaca;border-radius:8px;padding:16px;margin-bottom:16px;">
        <h3 style="color:#dc2626;margin:0 0 10px;font-size:14px;">🚩 Top Risk Flags</h3>
        <ul style="padding-left:18px;margin:0;font-size:13px;">${flagsHtml}</ul>
      </div>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:16px;margin-bottom:20px;">
        <h3 style="color:#15803d;margin:0 0 10px;font-size:14px;">💡 Recommendations Sent to Client</h3>
        <ul style="padding-left:18px;margin:0;font-size:13px;color:#374151;">${recsHtml}</ul>
      </div>
      <h3 style="font-size:14px;color:#374151;margin-bottom:8px;">Full Answer Breakdown</h3>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
        <thead><tr style="background:#f9fafb;"><th style="padding:8px 10px;text-align:left;font-size:12px;color:#6b7280;border-bottom:1px solid #e5e7eb;">Question Key</th><th style="padding:8px 10px;text-align:left;font-size:12px;color:#6b7280;border-bottom:1px solid #e5e7eb;">Score</th></tr></thead>
        <tbody>${answersRows}</tbody>
      </table>
    </div>
  </div>
</body>
</html>`;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();

    const { contact_name, company_name, email, phone, answers } = body;

    // Basic validation
    if (!contact_name || !company_name || !email || !answers) {
      return Response.json({ error: "Missing required fields" }, { status: 400 });
    }
    if (!email.includes("@")) {
      return Response.json({ error: "Invalid email" }, { status: 400 });
    }

    const score = scoreAnswers(answers);
    const rating = getRating(score);
    const { recommendations, highest_risk_flags } = getRecsAndFlags(answers);
    const submitted_at = new Date().toISOString();

    // Store submission
    const submission = await base44.asServiceRole.entities.ITHealthCheck.create({
      contact_name,
      company_name,
      email,
      phone: phone || "",
      answers,
      score,
      rating,
      recommendations,
      highest_risk_flags,
      submitted_at,
    });

    // Create CRM task for follow-up — find Unknown Client as placeholder
    try {
      const dueDateStr = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
      const unknownClients = await base44.asServiceRole.entities.Client.filter({ company_name: "Unknown Client" }, "-created_date", 10);
      const placeholderClientId = unknownClients?.[0]?.id;
      if (placeholderClientId) {
        await base44.asServiceRole.entities.CRMTask.create({
          client_id: placeholderClientId,
          title: `IT Health Check Follow-up — ${company_name} (${rating} ${score}/50)`,
          task_type: "Follow-up",
          contact_method: "Email",
          status: "Pending",
          priority: rating === "At Risk" ? "High" : rating === "Fair" ? "Medium" : "Low",
          due_date: dueDateStr,
          notes: `Lead from IT Health Check.\nContact: ${contact_name}\nEmail: ${email}\nPhone: ${phone || "—"}\nScore: ${score}/50 — ${rating}\n\nTop risks:\n${highest_risk_flags.join("\n")}\n\n[health_check_id:${submission.id}]`,
          auto_triggered: true,
        });
      }
    } catch (crmErr) {
      console.error("CRM task creation failed (non-fatal):", crmErr.message);
    }

    // Send email to submitter
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("RESEND_FROM_EMAIL") || "noreply@clickitservice.co.uk";

    if (resendKey) {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail,
          to: email,
          subject: `Your IT Health Check Results — ${rating} (${score}/50)`,
          html: buildUserEmailHtml({ contact_name, company_name, score, rating, recommendations, highest_risk_flags }),
        }),
      });

      // Send staff notification
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail,
          to: "help@clickitservice.co.uk",
          subject: `New IT Health Check: ${company_name} — ${rating} (${score}/50)`,
          html: buildStaffEmailHtml({ contact_name, company_name, email, phone, score, rating, answers, recommendations, highest_risk_flags }),
        }),
      });
    }

    return Response.json({ score, rating, recommendations, highest_risk_flags, contact_name, company_name, submitted_at, id: submission.id });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
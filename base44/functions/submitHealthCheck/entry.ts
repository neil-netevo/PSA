import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { escapeHtml } from '../../shared/urlValidation.ts';
import { companyFor } from '../../shared/company.ts';
import { healthCheckLead } from '../../shared/prospects.ts';
import { stopEnrollments } from '../../shared/sequences.ts';
import { CE_CHECK, publicDefinition, scoreItCheck, submitCeCheck } from '../../shared/healthChecks.ts';

// Company details for this request (set at the top of the handler).
let CO: any = {};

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
      <h1 style="color:#00BCD4;margin:0;font-size:22px;font-weight:700;">${escapeHtml(CO.company_name || "")}</h1>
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
      <a href="mailto:${CO.company_support_email}?subject=IT Health Check - Free Consultation Request" style="display:inline-block;background:#00BCD4;color:#0A2A35;font-weight:700;font-size:14px;padding:12px 28px;border-radius:10px;text-decoration:none;">Book a Free Consultation →</a>
    </div>
    <p style="color:rgba(255,255,255,0.25);font-size:11px;text-align:center;margin-top:24px;">${escapeHtml([CO.company_name, CO.address_one_line, CO.company_support_email].filter(Boolean).join(" · "))}</p>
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
    CO = await companyFor(base44);
    const body = await req.json();

    // The form for a data-driven check (no prices).
    if (body?.action === 'definition') {
      const def = publicDefinition(String(body.check || ''));
      if (!def) return Response.json({ error: 'Unknown check' }, { status: 404 });
      return Response.json({ ...def, cta: await ctaFor(base44) });
    }
    if (body?.check === CE_CHECK.id) return await submitCyberEssentials(base44, body);

    const { contact_name, company_name, email, phone, answers } = body;

    // Basic validation
    if (!contact_name || !company_name || !email || !answers) {
      return Response.json({ error: "Missing required fields" }, { status: 400 });
    }
    if (!email.includes("@")) {
      return Response.json({ error: "Invalid email" }, { status: 400 });
    }

    const { score, rating, recommendations, highest_risk_flags } = scoreItCheck(answers);
    const submitted_at = new Date().toISOString();

    // Store submission
    const submission = await base44.asServiceRole.entities.ITHealthCheck.create({
      contact_name,
      company_name,
      email,
      phone: phone || "",
      check_type: "it",
      answers,
      score,
      max_score: 50,
      rating,
      recommendations,
      highest_risk_flags,
      submitted_at,
    });

    // Link the submission to a client: an existing one (matched by email, then company name) or a
    // new prospect. Falls back to the "Unknown Client" placeholder only if that fails.
    let lead: any = null;
    try {
      lead = await healthCheckLead(base44.asServiceRole.entities, { contact_name, company_name, email, phone, score, rating },
        (c) => stopEnrollments(base44.asServiceRole.entities, c.id, 'Health Check', { by: 'health check' }));
      await base44.asServiceRole.entities.ITHealthCheck.update(submission.id, { linked_client_id: lead.client.id });
    } catch (leadErr) {
      console.error("Health check prospect link failed (non-fatal):", leadErr.message);
    }

    // CRM follow-up task
    try {
      const dueDateStr = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
      let taskClientId = lead?.client?.id;
      if (!taskClientId) {
        const unknownClients = await base44.asServiceRole.entities.Client.filter({ company_name: "Unknown Client" }, "-created_date", 10);
        taskClientId = unknownClients?.[0]?.id;
      }
      if (taskClientId) {
        const leadLine = lead ? (lead.created ? "New prospect created from this Health Check." : `Matched existing ${lead.client.status === "Prospect" ? "prospect" : "client"} by ${lead.matched_by}${lead.stage_moved ? "; sales stage moved to Engaged" : ""}.`) : "";
        const task = await base44.asServiceRole.entities.CRMTask.create({
          client_id: taskClientId,
          title: `IT Health Check Follow-up — ${company_name} (${rating} ${score}/50)`,
          task_type: "Follow-up",
          contact_method: "Email",
          status: "Pending",
          priority: rating === "At Risk" ? "High" : rating === "Fair" ? "Medium" : "Low",
          due_date: dueDateStr,
          notes: `Lead from IT Health Check.${leadLine ? ` ${leadLine}` : ""}\nContact: ${contact_name}\nEmail: ${email}\nPhone: ${phone || "—"}\nScore: ${score}/50 — ${rating}\n\nTop risks:\n${highest_risk_flags.join("\n")}\n\n[health_check_id:${submission.id}]`,
          auto_triggered: true,
        });
        await base44.asServiceRole.entities.ITHealthCheck.update(submission.id, { linked_crm_id: task.id }).catch(() => {});
      }
    } catch (crmErr) {
      console.error("CRM task creation failed (non-fatal):", crmErr.message);
    }

    // Send email to submitter
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = `${CO.company_trading_name} <${Deno.env.get("RESEND_FROM_EMAIL") || CO.company_email}>`;

    if (resendKey) {
      // Send staff notification only — do not email the submitter's address
      // (it is user-controlled and would be an open email relay).
      // Results are returned in the JSON response for on-screen display.
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail,
          to: CO.company_support_email,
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

// ── Cyber Essentials Readiness Check ────────────────────────────────────────
async function ctaFor(base44: any) {
  const [row] = await base44.asServiceRole.entities.AppSetting.filter({ key: 'consultation_booking_url' }).catch(() => []);
  const url = String(row?.value || '').trim();
  return {
    text: 'Book a free 30 minute call with Netevo to go through your results.',
    booking_url: /^https:\/\//.test(url) ? url : null,
    phone: CO.company_phone || null,
    email: CO.company_sales_email || CO.company_email || null,
  };
}

async function submitCyberEssentials(base44: any, body: any) {
  const sr = base44.asServiceRole;
  if (String(body?.website || '').trim()) return Response.json({ error: 'Something went wrong' }, { status: 400 }); // honeypot
  let out;
  try { out = await submitCeCheck(sr.entities, body); }
  catch (e) { return Response.json({ error: (e as Error).message }, { status: 400 }); }
  const { submission, result, about, lead, task } = out;
  const cta = await ctaFor(base44);
  const resendKey = Deno.env.get('RESEND_API_KEY');
  const from = `${CO.company_trading_name} <${Deno.env.get('RESEND_FROM_EMAIL') || CO.company_email}>`;
  let emailed = false;
  if (resendKey) {
    // The visitor asked for their results, so they get them (a service email, not marketing). The
    // content is fixed apart from their own escaped name; limits stop it being used to spam others.
    const since = new Date(Date.now() - 86400_000).toISOString();
    const recent = await sr.entities.ITHealthCheck.filter({ email: about.email, submitted_at: { $gte: since } }, '-submitted_at', 10).catch(() => []);
    const hour = await sr.entities.ITHealthCheck.filter({ check_type: CE_CHECK.id, submitted_at: { $gte: new Date(Date.now() - 3600_000).toISOString() } }, '-submitted_at', 100).catch(() => []);
    if (recent.length <= 3 && hour.length <= 40) {
      const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: about.email, reply_to: cta.email || undefined, subject: `Your Cyber Essentials Readiness Check: ${result.band}`, html: ceVisitorHtml(about, result, cta) }) }).catch(() => null);
      emailed = !!r?.ok;
    } else console.warn(`CE check: visitor email skipped for ${about.email} (rate limit)`);
    // Test submissions (Resend's test addresses) don't notify staff.
    if (!/@resend\.dev$/i.test(about.email)) await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: CO.company_support_email, subject: `New Cyber Essentials check: ${about.company_name} — ${result.band}${about.asked_for_ce === 'Yes' ? ' (asked for CE)' : ''}`,
        html: ceStaffHtml(about, result, lead, task) }) }).catch(() => null);
  }
  return Response.json({ id: submission.id, check: CE_CHECK.id, band: result.band, score: result.score, max: result.max,
    areas: result.areas.map((a: any) => ({ id: a.id, title: a.title, status: a.status, line: a.line })), fund_note: CE_CHECK.fund_note, cta, emailed,
    contact_name: about.contact_name, company_name: about.company_name });
}

const BAND_COLOUR: Record<string, string> = { 'Likely to pass': '#16A34A', Close: '#D97706', 'Not ready yet': '#DC2626' };
const STATUS_ICON: Record<string, string> = { ok: '✅', partly: '🟠', gaps: '❌' };

function ceVisitorHtml(about: any, result: any, cta: any) {
  const colour = BAND_COLOUR[result.band] || '#D97706';
  const areas = result.areas.map((a: any) => `<tr><td style="padding:10px 12px;border-bottom:1px solid #eee;font-size:14px;vertical-align:top;width:28px;">${STATUS_ICON[a.status]}</td><td style="padding:10px 12px;border-bottom:1px solid #eee;font-size:14px;color:#111;"><b>${escapeHtml(a.title)}</b><br><span style="color:#4b5563;">${escapeHtml(a.line)}</span></td></tr>`).join('');
  const book = cta.booking_url ? `<a href="${escapeHtml(cta.booking_url)}" style="display:inline-block;background:#00BCD4;color:#0A2A35;font-weight:700;padding:12px 24px;border-radius:10px;text-decoration:none;">Book your free call →</a>`
    : `<p style="margin:0;font-size:15px;"><b>Call ${escapeHtml(cta.phone || '')}</b>${cta.email ? ` or email <a href="mailto:${escapeHtml(cta.email)}">${escapeHtml(cta.email)}</a>` : ''}</p>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:24px;background:#f3f4f6;font-family:Arial,sans-serif;">
<div style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">
  <div style="background:#0A2A35;padding:20px 24px;"><h1 style="color:#00BCD4;margin:0;font-size:18px;">${escapeHtml(CO.company_name || '')}</h1><p style="color:rgba(255,255,255,.7);margin:4px 0 0;font-size:13px;">Cyber Essentials Readiness Check</p></div>
  <div style="padding:24px;">
    <p style="font-size:14px;color:#374151;">Hi ${escapeHtml(about.contact_name)}, here are the results for ${escapeHtml(about.company_name)}.</p>
    <div style="text-align:center;padding:18px;border-radius:12px;background:#f9fafb;margin:16px 0;"><div style="font-size:26px;font-weight:800;color:${colour};">${escapeHtml(result.band)}</div><div style="font-size:13px;color:#6b7280;margin-top:4px;">${result.score} out of ${result.max}</div></div>
    <table style="width:100%;border-collapse:collapse;">${areas}</table>
    <p style="font-size:13px;color:#374151;background:#ecfeff;border:1px solid #a5f3fc;border-radius:8px;padding:12px;margin:20px 0;">${escapeHtml(CE_CHECK.fund_note)}</p>
    <div style="text-align:center;padding:18px;border-radius:12px;border:1px solid #a5f3fc;"><p style="font-size:15px;font-weight:700;color:#111;margin:0 0 12px;">${escapeHtml(cta.text)}</p>${book}</div>
  </div>
  <p style="color:#9ca3af;font-size:11px;text-align:center;padding:0 24px 20px;">You're getting this because you asked for your results on our website. ${escapeHtml([CO.company_name, CO.address_one_line].filter(Boolean).join(' · '))}</p>
</div></body></html>`;
}

function ceStaffHtml(about: any, result: any, lead: any, task: any) {
  const rows = [['Company', about.company_name], ['Contact', about.contact_name], ['Email', about.email], ['Phone', about.phone || '—'], ['Postcode', about.postcode || '—'],
    ['Staff / computers', `${about.staff_count} / ${about.computer_count ?? '?'}`], ['Company type', about.company_type], ['Asked for Cyber Essentials', about.asked_for_ce],
    ['IT today', about.it_provider || '—'], ['Marketing opt-in', about.marketing_opt_in ? 'Yes' : 'No'], ['Result', `${result.band} (${result.score}/${result.max})`],
    ['Client', lead.created ? 'New prospect' : `Matched by ${lead.matched_by}`], ['Task priority', task.priority]]
    .map(([k, v]) => `<tr><td style="padding:5px 0;font-size:13px;color:#6b7280;width:190px;">${escapeHtml(k)}</td><td style="font-size:13px;font-weight:600;color:#111;">${escapeHtml(String(v))}</td></tr>`).join('');
  const areas = result.areas.map((a: any) => `<li style="margin-bottom:6px;">${STATUS_ICON[a.status]} <b>${escapeHtml(a.title)}</b>: ${escapeHtml(a.line)}</li>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:24px;background:#f9fafb;font-family:Arial,sans-serif;">
<div style="max-width:640px;margin:0 auto;background:#fff;border-radius:12px;border:1px solid #e5e7eb;padding:24px;">
<h2 style="margin:0 0 12px;font-size:17px;">New Cyber Essentials Readiness Check</h2><table style="width:100%;border-collapse:collapse;">${rows}</table>
<ul style="padding-left:18px;font-size:13px;color:#374151;margin-top:16px;">${areas}</ul></div></body></html>`;
}

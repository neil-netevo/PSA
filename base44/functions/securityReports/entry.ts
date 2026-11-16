import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { encodeBase64 } from 'https://deno.land/std@0.208.0/encoding/base64.ts';
import { companyFor } from '../../shared/company.ts';
import { loggedRun } from '../../shared/securityJobs.ts';
import {
  buildReportData, draftText, getPilotClientIds, getTheme, lastMonth, saveSetting, PILOT_SETTING, THEME_SETTING,
} from '../../shared/securityReport.ts';
import { buildSecurityReportPdf } from '../../shared/securityReportPdf.ts';

// Monthly Executive Security & Performance Reports (admin only).
//   monthly   "Security Report Drafts" 06:00 on the 1st: a draft per pilot client for last month
//   list / get / generate / update / pdf / approve / send / delete / settings / saveSettings
// Nothing is ever sent automatically: send needs a reviewed report and an admin pressing Send.

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const strip = (r: any) => { const { data, ...rest } = r; return { ...rest, score: data?.score?.score ?? null, rating: data?.score?.rating ?? null }; };
const splitEmails = (v: unknown) => String(v ?? '').split(/[;,\s]+/).map((x) => x.trim()).filter(Boolean);
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

async function generate(b: any, client: any, period: string, by: string) {
  const s = b.asServiceRole.entities;
  const [existing] = await s.SecurityReport.filter({ client_id: client.id, period });
  if (existing?.status === 'sent') throw new Error(`The ${period} report for ${client.company_name} has already been sent`);
  const co = await companyFor(b);
  const data = await buildReportData(b, client, period);
  let text: any = { summary_text: '', key_messages: [], recommendations: [] }, ai_error = '';
  try { text = await draftText(b, data, co.company_name || 'Netevo'); }
  catch (e) { ai_error = (e as Error).message?.slice(0, 500) || 'AI drafting failed'; }
  const row = {
    client_id: client.id, client_name: client.company_name, period, status: 'draft', data, ...text, ai_error,
    recipients: existing?.recipients || client.security_report_recipients || client.email || '',
    generated_at: new Date().toISOString(), generated_by: by, reviewed_by: '', reviewed_at: null,
  };
  return existing ? await s.SecurityReport.update(existing.id, row) : await s.SecurityReport.create(row);
}

async function renderPdf(b: any, report: any) {
  const [co, theme] = await Promise.all([companyFor(b), getTheme(b)]);
  const bytes = await buildSecurityReportPdf(report, co, theme);
  const safe = (report.client_name || 'Client').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return { bytes, filename: `Security-Report-${safe}-${report.period}.pdf`, co };
}

async function monthly(b: any) {
  const s = b.asServiceRole.entities;
  const period = lastMonth();
  const ids = await getPilotClientIds(b);
  let created = 0, skipped = 0;
  const errors: string[] = [];
  for (const id of ids) {
    try {
      const client = await s.Client.get(id).catch(() => null);
      if (!client) { errors.push(`${id}: client not found`); continue; }
      const [existing] = await s.SecurityReport.filter({ client_id: id, period });
      if (existing) { skipped++; continue; } // never overwrite a draft someone may be editing
      await generate(b, client, period, 'schedule');
      created++;
    } catch (e) { errors.push(`${id}: ${(e as Error).message}`); }
  }
  if (errors.length && !created && !skipped) throw new Error(errors.join('; '));
  return { period, pilot_clients: ids.length, drafts_created: created, already_there: skipped, errors };
}

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const s = b.asServiceRole.entities;
  const who = user.full_name || user.email || 'admin';

  try {
    switch (body.action) {
      case 'monthly': {
        const r = await loggedRun(b, 'security.reports', body.trigger === 'schedule' ? 'schedule' : 'manual', true, () => monthly(b));
        return Response.json({ success: r.ok, ...r });
      }
      case 'list': {
        const rows = await s.SecurityReport.list('-period', 500);
        return Response.json({ success: true, reports: rows.map(strip) });
      }
      case 'get': {
        const r = await s.SecurityReport.get(body.id);
        return Response.json({ success: true, report: r });
      }
      case 'generate': {
        const period = body.period || lastMonth();
        if (!PERIOD.test(period)) return Response.json({ success: false, error: 'Period must be YYYY-MM' }, { status: 400 });
        const client = await s.Client.get(body.client_id).catch(() => null);
        if (!client) return Response.json({ success: false, error: 'Client not found' }, { status: 404 });
        const r = await generate(b, client, period, who);
        return Response.json({ success: true, report: r });
      }
      case 'update': {
        const r = await s.SecurityReport.get(body.id);
        if (r.status === 'sent') return Response.json({ success: false, error: 'This report has been sent and can no longer be changed' }, { status: 409 });
        const patch: any = {};
        if (typeof body.summary_text === 'string') patch.summary_text = body.summary_text.slice(0, 8000);
        if (Array.isArray(body.key_messages)) patch.key_messages = body.key_messages.map(String).map((x: string) => x.slice(0, 400)).slice(0, 3);
        if (Array.isArray(body.recommendations)) {
          patch.recommendations = body.recommendations.slice(0, 8).map((x: any) => ({
            title: String(x?.title ?? '').slice(0, 200), detail: String(x?.detail ?? '').slice(0, 1500),
            priority: String(x?.priority ?? 'Medium'), effort: String(x?.effort ?? 'Medium'), cost: String(x?.cost ?? '').slice(0, 120),
          }));
        }
        if (typeof body.recipients === 'string') patch.recipients = body.recipients.slice(0, 1000);
        // A change to the wording of an approved report needs approving again (recipients don't).
        const same = (k: string) => !(k in patch) || JSON.stringify(patch[k]) === JSON.stringify(r[k] ?? (k === 'summary_text' ? '' : []));
        const textChanged = !(same('summary_text') && same('key_messages') && same('recommendations'));
        if (r.status === 'reviewed' && textChanged) Object.assign(patch, { status: 'draft', reviewed_by: '', reviewed_at: null });
        return Response.json({ success: true, report: await s.SecurityReport.update(r.id, patch) });
      }
      case 'pdf': {
        const r = await s.SecurityReport.get(body.id);
        if (r.status === 'sent' && r.pdf_file_uri) {
          const { signed_url } = await b.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: r.pdf_file_uri, expires_in: 300 });
          return Response.json({ success: true, url: signed_url, filename: `${r.period}.pdf` });
        }
        const { bytes, filename } = await renderPdf(b, r);
        return Response.json({ success: true, filename, base64: encodeBase64(bytes) });
      }
      case 'approve': {
        const r = await s.SecurityReport.get(body.id);
        if (r.status !== 'draft') return Response.json({ success: false, error: `Report is ${r.status}` }, { status: 409 });
        if (!r.summary_text?.trim() || !(r.key_messages || []).length) {
          return Response.json({ success: false, error: 'Add a summary and key messages before approving' }, { status: 400 });
        }
        return Response.json({ success: true, report: await s.SecurityReport.update(r.id, { status: 'reviewed', reviewed_by: who, reviewed_at: new Date().toISOString() }) });
      }
      case 'send': {
        const r = await s.SecurityReport.get(body.id);
        if (r.status !== 'reviewed') return Response.json({ success: false, error: 'Approve the report before sending it' }, { status: 409 });
        const to = splitEmails(typeof body.recipients === 'string' ? body.recipients : r.recipients);
        const bad = to.filter((e) => !EMAIL.test(e));
        if (!to.length || bad.length) return Response.json({ success: false, error: bad.length ? `Not a valid email: ${bad.join(', ')}` : 'Add at least one recipient' }, { status: 400 });
        const apiKey = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('RESEND_FROM_EMAIL');
        if (!apiKey || !from) return Response.json({ success: false, error: 'Email is not configured (RESEND_API_KEY / RESEND_FROM_EMAIL)' }, { status: 503 });

        const { bytes, filename, co } = await renderPdf(b, r);
        const subject = `${r.data?.period_label || r.period} Security & Performance Report - ${r.client_name}`;
        const html = `<div style="font-family:Arial,sans-serif;max-width:600px;color:#0f172a;line-height:1.5">
<p>Hello,</p>
<p>Please find attached your Executive Security &amp; Performance Report for ${esc(r.data?.period_label || r.period)}.</p>
${(r.key_messages || []).length ? `<p><strong>Key points this month:</strong></p><ul>${r.key_messages.map((k: string) => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}
<p>If you have any questions or would like to go through it together, just reply to this email.</p>
<p>Kind regards,<br>${esc(co.company_name || '')}</p></div>`;
        const fromAddr = from.includes('<') ? from.replace(/^.*<|>.*$/g, '') : from;
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: `${(co.company_name || 'Netevo').replace(/[<>"]/g, '')} <${fromAddr}>`, to, subject, html,
            ...(co.company_email ? { reply_to: co.company_email } : {}),
            attachments: [{ filename, content: encodeBase64(bytes) }],
          }),
        });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) {
          await s.SecurityReport.update(r.id, { send_error: String(out?.message || res.status).slice(0, 500) });
          return Response.json({ success: false, error: `Email failed: ${out?.message || res.status}` }, { status: 502 });
        }
        // Keep the exact PDF that was sent.
        let pdf_file_uri = '';
        try {
          const up = await b.asServiceRole.integrations.Core.UploadPrivateFile({ file: new File([bytes], filename, { type: 'application/pdf' }) });
          pdf_file_uri = up?.file_uri || '';
        } catch (e) { console.error('[securityReports] could not store sent PDF', (e as Error).message); }
        const now = new Date().toISOString();
        const updated = await s.SecurityReport.update(r.id, { status: 'sent', sent_at: now, sent_to: to, sent_by: who, send_error: '', recipients: to.join(', '), pdf_file_uri });
        await s.Client.update(r.client_id, { security_report_recipients: to.join(', ') }).catch(() => {});
        await s.ClientCommsLog.create({
          client_id: r.client_id, channel: 'Email', direction: 'Outbound', subject,
          body: `Security report for ${r.period} sent to ${to.join(', ')} (PDF attached).`, sent_at: now, sent_by: who,
          related_entity_type: 'SecurityReport', related_entity_id: r.id, source: 'Auto - Email',
        }).catch(() => {});
        return Response.json({ success: true, report: strip(updated), email_id: out.id });
      }
      case 'delete': {
        const r = await s.SecurityReport.get(body.id);
        if (r.status === 'sent') return Response.json({ success: false, error: 'Sent reports are kept' }, { status: 409 });
        await s.SecurityReport.delete(r.id);
        return Response.json({ success: true });
      }
      case 'settings': {
        const [pilot, theme] = await Promise.all([getPilotClientIds(b), getTheme(b)]);
        return Response.json({ success: true, pilot_client_ids: pilot, theme });
      }
      case 'saveSettings': {
        if (Array.isArray(body.pilot_client_ids)) await saveSetting(b, PILOT_SETTING, body.pilot_client_ids.filter((x: unknown) => typeof x === 'string'));
        if (body.theme && typeof body.theme === 'object') {
          const hex = (x: unknown) => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : undefined);
          await saveSetting(b, THEME_SETTING, { primary: hex(body.theme.primary), secondary: hex(body.theme.secondary), accent: hex(body.theme.accent) });
        }
        return Response.json({ success: true });
      }
    }
    return Response.json({ success: false, error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    console.error('[securityReports]', e);
    return Response.json({ success: false, error: (e as Error).message }, { status: 500 });
  }
});

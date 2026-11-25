// Client documents (staff): reports and letters kept against a client, shown in the client's
// Documents section. A draft can be edited; Finalise freezes it and stores the exact PDF so it
// can be looked at later; Send emails that PDF (finalising first) and logs it on the client.
//
// actions: list | get | update | reopen | finalise | pdf | send | delete
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { encodeBase64 } from 'https://deno.land/std@0.208.0/encoding/base64.ts';
import { companyFor } from '../../shared/company.ts';
import { getTheme } from '../../shared/securityReport.ts';
import { buildClientDocPdf } from '../../shared/clientDocPdf.ts';

const STAFF = ['admin', 'manager', 'technician'];
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const splitEmails = (v: unknown) => String(v ?? '').split(/[;,\s]+/).map((x) => x.trim()).filter(Boolean);
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const str = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').slice(0, n);
const brief = (d: any) => { const { content, ...rest } = d; return { ...rest, summary: String(content?.summary || '').slice(0, 300), rating: content?.rating || null }; };

/** Keep only the fields the PDF uses, at sensible sizes. */
function tidyContent(c: any) {
  const items = (a: any) => (Array.isArray(a) ? a : []).slice(0, 30).map((i: any) => ({ title: str(i?.title, 300), detail: str(i?.detail, 3000), tag: str(i?.tag, 30) }));
  return {
    title: str(c?.title, 160), subtitle: str(c?.subtitle, 200), period_label: str(c?.period_label, 120),
    rating: c?.rating?.level ? { level: ['good', 'fair', 'poor', 'critical'].includes(c.rating.level) ? c.rating.level : 'fair', label: str(c.rating.label, 40), note: str(c.rating.note, 600) } : null,
    summary: str(c?.summary, 6000),
    stats: (Array.isArray(c?.stats) ? c.stats : []).slice(0, 12).map((s: any) => ({ label: str(s?.label, 60), value: str(s?.value, 40) })).filter((s: any) => s.label),
    sections: (Array.isArray(c?.sections) ? c.sections : []).slice(0, 15).map((s: any) => ({ heading: str(s?.heading, 120), text: str(s?.text, 6000), items: items(s?.items) })),
    closing: str(c?.closing, 3000),
  };
}

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user || !STAFF.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const s = b.asServiceRole.entities;
  const who = user.full_name || user.email || 'staff';
  const need = async () => {
    const [d] = body.id ? await s.ClientDocument.filter({ id: body.id }) : [];
    if (!d) throw new Error('Document not found');
    return d;
  };
  const render = async (d: any) => {
    const [co, theme] = await Promise.all([companyFor(b, d), getTheme(b)]);
    const bytes = await buildClientDocPdf(d.content || {}, co, theme, d.client_name || '');
    const day = String(d.finalised_at || d.created_date || new Date().toISOString()).slice(0, 10);
    const safe = `${d.content?.title || d.title}-${d.client_name || ''}`.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return { bytes, filename: `${safe}-${day}.pdf`, co };
  };
  const finalise = async (d: any) => {
    const now = new Date().toISOString();
    const { bytes, filename } = await render({ ...d, finalised_at: now });
    const up = await b.asServiceRole.integrations.Core.UploadPrivateFile({ file: new File([bytes], filename, { type: 'application/pdf' }) });
    if (!up?.file_uri) throw new Error('Could not store the PDF');
    return { doc: await s.ClientDocument.update(d.id, { status: 'final', pdf_file_uri: up.file_uri, finalised_by: who, finalised_at: now }), bytes, filename };
  };

  try {
    switch (body.action) {
      case 'list': {
        if (!body.client_id) throw new Error('client_id is needed');
        const rows = await s.ClientDocument.filter({ client_id: body.client_id }, '-created_date', 500);
        return Response.json({ documents: rows.map(brief) });
      }
      case 'get':
        return Response.json({ document: await need() });
      case 'update': {
        const d = await need();
        if (d.status !== 'draft') throw new Error('This document is final. Reopen it to make changes.');
        const patch: any = {};
        if (body.content) { patch.content = tidyContent(body.content); patch.title = patch.content.title || d.title; }
        if (typeof body.title === 'string' && body.title.trim()) patch.title = str(body.title, 160);
        if (typeof body.recipients === 'string') patch.recipients = str(body.recipients, 1000);
        return Response.json({ document: await s.ClientDocument.update(d.id, patch) });
      }
      case 'reopen': {
        const d = await need();
        if (d.status === 'sent') throw new Error('A document that has been emailed is kept as sent. Make a new report instead.');
        return Response.json({ document: await s.ClientDocument.update(d.id, { status: 'draft', pdf_file_uri: '', finalised_by: '', finalised_at: null }) });
      }
      case 'finalise': {
        const d = await need();
        if (d.status !== 'draft') return Response.json({ document: d });
        return Response.json({ document: (await finalise(d)).doc });
      }
      case 'pdf': {
        const d = await need();
        if (d.status !== 'draft' && d.pdf_file_uri) {
          const { signed_url } = await b.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: d.pdf_file_uri, expires_in: 300 });
          return Response.json({ url: signed_url });
        }
        const { bytes, filename } = await render(d);
        return Response.json({ filename, base64: encodeBase64(bytes) });
      }
      case 'send': {
        let d = await need();
        const to = splitEmails(typeof body.recipients === 'string' ? body.recipients : d.recipients);
        const bad = to.filter((e) => !EMAIL.test(e));
        if (!to.length || bad.length) throw new Error(bad.length ? `Not a valid email: ${bad.join(', ')}` : 'Add at least one recipient');
        const apiKey = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('RESEND_FROM_EMAIL');
        if (!apiKey || !from) throw new Error('Email is not configured (RESEND_API_KEY / RESEND_FROM_EMAIL)');

        // Send exactly the stored PDF; a draft is finalised first.
        let bytes: Uint8Array, filename: string;
        if (d.status === 'draft' || !d.pdf_file_uri) ({ doc: d, bytes, filename } = await finalise(d));
        else {
          const { signed_url } = await b.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: d.pdf_file_uri, expires_in: 300 });
          const r = await fetch(signed_url);
          if (!r.ok) throw new Error('Could not read the stored PDF');
          bytes = new Uint8Array(await r.arrayBuffer());
          filename = (await render(d)).filename;
        }
        const co = await companyFor(b, d);
        const c = d.content || {};
        const subject = str(body.subject, 200) || `${c.title || d.title} - ${d.client_name}`;
        const note = str(body.message, 4000).trim();
        const html = `<div style="font-family:Arial,sans-serif;max-width:600px;color:#0f172a;line-height:1.5">
${note ? note.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('') : `<p>Hello,</p>
<p>Please find attached your ${esc(c.title || d.title)}${c.period_label ? ` for ${esc(c.period_label)}` : ''}.</p>
${c.summary ? `<p>${esc(c.summary.split(/\n+/)[0])}</p>` : ''}
<p>If you have any questions or would like to go through it together, just reply to this email.</p>
<p>Kind regards,<br>${esc(co.company_name || '')}</p>`}</div>`;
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
          await s.ClientDocument.update(d.id, { send_error: String(out?.message || res.status).slice(0, 500) });
          throw new Error(`Email failed: ${out?.message || res.status}`);
        }
        const now = new Date().toISOString();
        const updated = await s.ClientDocument.update(d.id, {
          status: 'sent', sent_at: now, sent_to: to, sent_by: who, send_error: '', recipients: to.join(', '),
          send_log: [...(d.send_log || []), { at: now, to, by: who, subject, email_id: out.id }].slice(-50),
        });
        await s.ClientCommsLog.create({
          client_id: d.client_id, channel: 'Email', direction: 'Outbound', subject,
          body: `${d.title} sent to ${to.join(', ')} (PDF attached).`, sent_at: now, sent_by: who,
          related_entity_type: 'ClientDocument', related_entity_id: d.id, source: 'Auto - Email',
        }).catch(() => {});
        return Response.json({ document: updated, email_id: out.id });
      }
      case 'delete': {
        const d = await need();
        if (d.status !== 'draft' && user.role !== 'admin') throw new Error('Only an admin can delete a final or sent document');
        await s.ClientDocument.delete(d.id);
        return Response.json({ ok: true });
      }
      default:
        return Response.json({ error: 'Unknown action' }, { status: 400 });
    }
  } catch (e) {
    return Response.json({ error: String((e as Error)?.message || e).slice(0, 400) }, { status: 400 });
  }
});

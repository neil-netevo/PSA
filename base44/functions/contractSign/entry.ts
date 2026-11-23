// Public: the client's contract page (/portal/contract/<token>), like quote approval: the link
// plus an access code opens it, the client approves each section (or asks for a change with a
// note), then signs. The token is long and random and is replaced if a signed contract is unlocked.
//
// actions: get | sign | request_changes      (all need { token, code })
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor, companyFrom } from '../../shared/company.ts';
import { publicBase } from '../../shared/campaign.ts';
import { contractSections, hasAgreementText, sha256 } from '../../shared/contractDoc.ts';

const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clientName = (c: any) => c?.company_name || [c?.first_name, c?.last_name].filter(Boolean).join(' ') || '';
const MAX_TRIES = 8;          // wrong codes before the link is locked for a while
const LOCK_MINUTES = 30;

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const db = b.asServiceRole.entities;
  const body = await req.json().catch(() => ({}));
  const token = String(body.token || '');
  if (token.length < 20) return Response.json({ error: 'This link is not valid' }, { status: 404 });
  const [c] = await db.Contract.filter({ sign_token: token }).catch(() => []);
  if (!c) return Response.json({ error: 'This link is not valid any more. Please ask us for a new one.' }, { status: 404 });
  const now = new Date().toISOString();
  if (!hasAgreementText(c.content) && !c.signature) return Response.json({ error: "This agreement isn't ready yet. We'll send it to you when it is." }, { status: 404 });

  // ── The access code (contracts made before codes existed open with the link alone) ──
  if (c.access_code) {
    if (c.code_locked_until && Date.parse(c.code_locked_until) > Date.now()) {
      return Response.json({ error: 'Too many wrong codes. Please try again later, or contact us.', need_code: true }, { status: 429 });
    }
    const code = String(body.code || '').replace(/\D/g, '');
    if (!code) return Response.json({ need_code: true }, { status: 401 });
    if (code !== String(c.access_code)) {
      const fails = (Number(c.code_failures) || 0) + 1;
      await db.Contract.update(c.id, fails >= MAX_TRIES
        ? { code_failures: 0, code_locked_until: new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() }
        : { code_failures: fails }).catch(() => {});
      return Response.json({ error: 'That code is not right. Check the email we sent you.', need_code: true }, { status: 403 });
    }
    if (c.code_failures) await db.Contract.update(c.id, { code_failures: 0 }).catch(() => {});
  }

  const co: any = await companyFor(b);
  const [client] = c.client_id ? await db.Client.filter({ id: c.client_id }).catch(() => []) : [];
  const staff = async () => (await db.User.list('-created_date', 200).catch(() => [])).filter((u: any) => !u.disabled && ['admin', 'manager'].includes(u.role));
  const notify = async (title: string, message: string) => {
    for (const u of await staff()) {
      await db.Notification.create({ user_email: u.email, type: 'info', is_read: false, title, message, link: '/contracts', entity_type: 'Contract', entity_id: c.id }).catch(() => {});
    }
  };

  const view = (x: any) => ({
    contract_number: x.contract_number, title: x.title, status: x.status, content: x.content || '',
    start_date: x.start_date, end_date: x.end_date, client_name: clientName(client),
    signature: x.signature ? { name: x.signature.name, position: x.signature.position, image: x.signature.image, signed_at: x.signature.signed_at } : null,
    section_approvals: x.section_approvals || {},
    company: { name: co.company_trading_name, legal_name: co.company_name, logo: co.company_logo_url || '', phone: co.company_phone || '', email: co.company_email || '', address: co.address_one_line || '', reg: co.company_reg_number || '' },
    can_sign: !x.signature && !['Cancelled', 'Expired'].includes(x.status),
  });

  /** The client's answers, one per section of the agreement as it is now. */
  const readSections = () => {
    const secs = contractSections(c.content || '');
    const given = new Map((Array.isArray(body.sections) ? body.sections : []).map((s: any) => [String(s.id), s]));
    const out: Record<string, { title: string; approved: boolean; note: string }> = {};
    for (const s of secs) {
      const g: any = given.get(s.id) || {};
      out[s.id] = { title: s.title, approved: g.approved === true, note: String(g.note || '').trim().slice(0, 2000) };
    }
    return { secs, out };
  };
  const checkText = async () => !body.content_sha256 || body.content_sha256 === await sha256(c.content || '');

  try {
    if (body.action === 'get') {
      if (!c.signature && !body.staff_print) {
        const first = !c.viewed_at;
        const upd: any = { history: [...(c.history || []), { at: now, event: 'viewed' }].slice(-50) };
        if (first) upd.viewed_at = now;
        await db.Contract.update(c.id, upd).catch(() => {});
        if (first) await notify('Contract opened', `${clientName(client) || 'The client'} opened ${c.title} (${c.contract_number})`);
      }
      return Response.json({ success: true, contract: view(c) });
    }

    if (body.action === 'request_changes') {
      if (c.signature) return Response.json({ error: 'This agreement has already been signed' }, { status: 409 });
      if (!await checkText()) return Response.json({ error: 'The agreement was changed while you had it open. Please reload the page.' }, { status: 409 });
      const name = String(body.name || '').trim().slice(0, 120);
      if (name.length < 2) return Response.json({ error: 'Type your name' }, { status: 400 });
      const { out } = readSections();
      const asks = Object.values(out).filter((s) => !s.approved && s.note);
      if (!asks.length) return Response.json({ error: 'Add a note to the section you want changed' }, { status: 400 });
      await db.Contract.update(c.id, {
        status: 'Changes Requested', section_approvals: out, changes_requested_at: now, changes_requested_by: name,
        history: [...(c.history || []), { at: now, event: 'changes_requested', name, notes: asks.map((a) => `${a.title}: ${a.note}`) }].slice(-50),
      });
      await notify('Contract changes requested', `${name} asked for changes to ${c.title} (${c.contract_number}): ${asks.map((a) => `${a.title}: ${a.note}`).join('; ').slice(0, 400)}`);
      return Response.json({ success: true, contract: view({ ...c, status: 'Changes Requested', section_approvals: out }) });
    }

    if (body.action === 'sign') {
      if (c.signature) return Response.json({ error: 'This agreement has already been signed', contract: view(c) }, { status: 409 });
      if (['Cancelled', 'Expired'].includes(c.status)) return Response.json({ error: `This agreement is ${c.status.toLowerCase()} and can't be signed` }, { status: 400 });
      const name = String(body.name || '').trim().slice(0, 120);
      const position = String(body.position || '').trim().slice(0, 120);
      const image = String(body.image || '');
      if (name.length < 2) return Response.json({ error: 'Type your full name' }, { status: 400 });
      if (body.agree !== true) return Response.json({ error: 'Tick the box to confirm you agree' }, { status: 400 });
      if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > 400_000) return Response.json({ error: 'Draw your signature in the box' }, { status: 400 });
      // What was signed: the exact text, so it can be shown later that it hasn't changed.
      if (!await checkText()) return Response.json({ error: 'The agreement was changed while you had it open. Please reload the page and read it again.' }, { status: 409 });
      const { secs, out } = readSections();
      const notYet = secs.filter((s) => !out[s.id].approved);
      if (notYet.length) return Response.json({ error: `Approve every section first (${notYet.map((s) => s.title).join(', ')})` }, { status: 400 });
      const h = req.headers;
      const signature = {
        name, position, image, signed_at: now,
        ip: (h.get('cf-connecting-ip') || h.get('x-forwarded-for') || h.get('x-real-ip') || '').split(',')[0].trim(),
        user_agent: (h.get('user-agent') || '').slice(0, 300),
        content_sha256: await sha256(c.content || ''),
        in_person: body.in_person === true,
        sections_approved: secs.length,
      };
      await db.Contract.update(c.id, {
        signature, signed_date: now.slice(0, 10), status: 'Active', section_approvals: out,
        history: [...(c.history || []), { at: now, event: 'signed', name }].slice(-50),
      });
      const signed = { ...c, signature, status: 'Active', section_approvals: out };
      await notify('Contract signed', `${name} approved and signed ${c.title} (${c.contract_number})`);

      // The client's copy.
      const to = String(body.email || c.sent_to || client?.email || '').trim();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
        const url = `${publicBase()}/portal/contract/${token}`;
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: companyFrom(co, Deno.env.get('RESEND_FROM_EMAIL')), to: [to], reply_to: co.company_email || undefined,
            subject: `Signed: ${c.title} (${c.contract_number})`,
            html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1f2937;line-height:1.5"><p>Thank you, ${esc(name)}. Your agreement with ${esc(co.company_trading_name)} is signed.</p><p><a href="${url}">View or print your signed copy</a>${c.access_code ? ` (access code ${esc(c.access_code)})` : ''}</p><p>${esc(co.company_trading_name)}</p></div>`,
            text: `Thank you, ${name}. Your agreement with ${co.company_trading_name} is signed.\n\nView or print your signed copy: ${url}${c.access_code ? `\nAccess code: ${c.access_code}` : ''}`,
          }),
        }).catch(() => {});
      }
      return Response.json({ success: true, contract: view(signed) });
    }

    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});

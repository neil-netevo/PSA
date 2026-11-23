// Public: the client's contract signing page (/portal/contract/<token>) reads and signs through
// this. The token in the link is the only key, so it's long and random, and is replaced if a
// signed contract is unlocked to change it.
//
// actions: get | sign
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor, companyFrom } from '../../shared/company.ts';
import { publicBase } from '../../shared/campaign.ts';
import { sha256 } from '../../shared/contractDoc.ts';

const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clientName = (c: any) => c?.company_name || [c?.first_name, c?.last_name].filter(Boolean).join(' ') || '';

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const db = b.asServiceRole.entities;
  const body = await req.json().catch(() => ({}));
  const token = String(body.token || '');
  if (token.length < 20) return Response.json({ error: 'This link is not valid' }, { status: 404 });
  const [c] = await db.Contract.filter({ sign_token: token }).catch(() => []);
  if (!c) return Response.json({ error: 'This link is not valid any more. Please ask us for a new one.' }, { status: 404 });
  const now = new Date().toISOString();
  const co: any = await companyFor(b);
  const [client] = c.client_id ? await db.Client.filter({ id: c.client_id }).catch(() => []) : [];

  const view = (x: any) => ({
    contract_number: x.contract_number, title: x.title, status: x.status, content: x.content || '',
    start_date: x.start_date, end_date: x.end_date, client_name: clientName(client),
    signature: x.signature ? { name: x.signature.name, position: x.signature.position, image: x.signature.image, signed_at: x.signature.signed_at } : null,
    company: { name: co.company_trading_name, legal_name: co.company_name, logo: co.company_logo_url || '', phone: co.company_phone || '', email: co.company_email || '', address: co.address_one_line || '', reg: co.company_reg_number || '' },
    can_sign: !x.signature && !['Cancelled', 'Expired'].includes(x.status),
  });

  try {
    if (body.action === 'get') {
      if (!c.signature && !body.staff_print) {
        const upd: any = { history: [...(c.history || []), { at: now, event: 'viewed' }].slice(-50) };
        if (!c.viewed_at) upd.viewed_at = now;
        await db.Contract.update(c.id, upd).catch(() => {});
      }
      return Response.json({ success: true, contract: view(c) });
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
      if (body.content_sha256 && body.content_sha256 !== await sha256(c.content || '')) {
        return Response.json({ error: 'The agreement was changed while you had it open. Please reload the page and read it again.' }, { status: 409 });
      }
      const h = req.headers;
      const signature = {
        name, position, image, signed_at: now,
        ip: (h.get('cf-connecting-ip') || h.get('x-forwarded-for') || h.get('x-real-ip') || '').split(',')[0].trim(),
        user_agent: (h.get('user-agent') || '').slice(0, 300),
        content_sha256: await sha256(c.content || ''),
        in_person: body.in_person === true,
      };
      await db.Contract.update(c.id, {
        signature, signed_date: now.slice(0, 10), status: 'Active',
        history: [...(c.history || []), { at: now, event: 'signed', name }].slice(-50),
      });
      const signed = { ...c, signature, status: 'Active' };

      // Tell the team, and send the client their copy.
      const staff = (await db.User.list('-created_date', 200).catch(() => [])).filter((u: any) => !u.disabled && ['admin', 'manager'].includes(u.role));
      for (const u of staff) {
        await db.Notification.create({ user_email: u.email, type: 'info', is_read: false, title: 'Contract signed',
          message: `${name} signed ${c.title} (${c.contract_number})`, link: '/contracts', entity_type: 'Contract' }).catch(() => {});
      }
      const to = String(body.email || c.sent_to || client?.email || '').trim();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
        const url = `${publicBase()}/portal/contract/${token}`;
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: companyFrom(co, Deno.env.get('RESEND_FROM_EMAIL')), to: [to], reply_to: co.company_email || undefined,
            subject: `Signed: ${c.title} (${c.contract_number})`,
            html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1f2937;line-height:1.5"><p>Thank you, ${esc(name)}. Your agreement with ${esc(co.company_trading_name)} is signed.</p><p><a href="${url}">View or print your signed copy</a></p><p>${esc(co.company_trading_name)}</p></div>`,
            text: `Thank you, ${name}. Your agreement with ${co.company_trading_name} is signed.\n\nView or print your signed copy: ${url}`,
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
